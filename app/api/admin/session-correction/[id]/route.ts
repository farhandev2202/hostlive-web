import {requireAdmin,ok,fail,readJson} from '@/lib/http';
import {getPool,inTransaction,type RowDataPacket} from '@/lib/db';
import {mapSession} from '@/lib/mappers';
import {withLiveMutation} from '@/lib/live-mutation';
import {finalReportMonths} from '@/lib/report-lock';
import {jakartaDate,WIB_OFFSET_MS} from '@/lib/time';
import {writeAudit} from '@/lib/audit';
import {isValidId,hasManualSalesMetrics} from '@/lib/validate';
import {prepareSessionCorrection,applySessionCorrection,CorrectionError} from '@/lib/session-correction-db';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(req:Request,ctx:{params:Promise<{id:string}>}){
 const auth=await requireAdmin();if(auth.error)return auth.error;
 const {id}=await ctx.params,body=await readJson(req);
 if(!isValidId(id)||hasManualSalesMetrics(body)||!['preview','apply','changeHost'].includes(String(body.action)))return fail('Permintaan koreksi tidak valid.',400);
 return withLiveMutation(async()=>{
  const conn=await getPool().getConnection();
  try{
   await conn.beginTransaction();
   const plan=await prepareSessionCorrection(conn,id,body);
   if(body.action==='preview'){await conn.rollback();return ok({preview:plan.preview,key:plan.key})}
   if(body.action!=='changeHost'&&body.key!==plan.key){await conn.rollback();return fail('Data berubah sejak pratinjau. Periksa dampak ulang sebelum menyimpan.',409)}
   const preview=await applySessionCorrection(conn,plan,auth.user);
   const [rows]=await conn.query<RowDataPacket[]>('SELECT * FROM sessions WHERE id=?',[id]);
   const session=rows.length?mapSession(rows[0]):null;
   if(!session||session.hostId!==plan.next.hostId||session.hostName!==plan.next.hostName||session.ownerUid!==plan.next.ownerUid)throw new CorrectionError('Hasil simpan tidak sesuai. Koreksi dibatalkan.',500);
   await conn.commit();return ok({preview,session});
  }catch(e){await conn.rollback();if(e instanceof CorrectionError)return fail(e.message,e.status);console.error('Session correction failed:',e instanceof Error?e.name:'unknown');return fail('Koreksi sesi gagal. Tidak ada perubahan yang disimpan.',500)}finally{conn.release()}
 });
}

export async function DELETE(req:Request,ctx:{params:Promise<{id:string}>}){
 const auth=await requireAdmin();if(auth.error)return auth.error;
 const {id}=await ctx.params;
 const body=await readJson(req);
 const reason=typeof body.reason==='string'?body.reason.trim():'';
 if(!isValidId(id)||body.confirm!==true||reason.length<5||reason.length>300)return fail('Konfirmasi penghapusan dan isi alasan 5?300 karakter.',400);

 return withLiveMutation(async()=>{
  try{
   return await inTransaction(async conn=>{
    const [[row]]=await conn.execute<RowDataPacket[]>('SELECT * FROM sessions WHERE id=? FOR UPDATE',[id]);
    if(!row)return fail('Sesi tidak ditemukan.',404);
    const session=mapSession(row);
    if(session.status!=='selesai'||session.endedAt===null||session.coverOf)return fail('Hanya sesi utama yang sudah selesai bisa dihapus.',409);
    const [backups]=await conn.execute<RowDataPacket[]>('SELECT id FROM sessions WHERE cover_of=? LIMIT 1 FOR UPDATE',[id]);
    if(backups.length)return fail('Sesi memiliki riwayat backup dan tidak dapat dihapus.',409);
    const [adjustments]=await conn.execute<RowDataPacket[]>('SELECT order_id FROM order_adjustments WHERE session_id=? LIMIT 1 FOR UPDATE',[id]);
    if(adjustments.length)return fail('Sesi memiliki riwayat penyesuaian order dan tidak dapat dihapus.',409);
    if(session.startedAt!==body.expectedStartedAt||session.endedAt!==body.expectedEndedAt||session.hostId!==body.expectedHostId||session.studioId!==body.expectedStudioId)return fail('Sesi sudah berubah. Muat ulang sebelum menghapus.',409);

    const [orders]=await conn.execute<RowDataPacket[]>('SELECT order_id,order_date,session_id FROM tiktok_orders WHERE session_id=? OR actual_session_id=? FOR UPDATE',[id,id]);
    if(orders.some(order=>order.session_id!==id))return fail('Sesi tercatat sebagai pelaksana order pada sesi lain. Periksa atribusi lebih dahulu.',409);
    const months=[session.date.slice(0,7),jakartaDate(new Date(session.endedAt-1+WIB_OFFSET_MS)).slice(0,7),...orders.map(order=>String(order.order_date).slice(0,7))];
    if((await finalReportMonths(months,conn)).length)return fail('Laporan bulan telah final. Buka kembali sebelum menghapus sesi.',409);
    if(orders.length){
     await conn.execute('UPDATE tiktok_orders SET session_id=NULL,actual_session_id=NULL,actual_host_id=NULL WHERE session_id=?',[id]);
    }
    await writeAudit({
     actor:auth.user,action:'session.delete',entityType:'session',entityId:id,
     summary:'Hapus sesi '+session.hostName+' ? '+session.studioName+' ? '+session.date,
     before:{session,orderIds:orders.map(order=>String(order.order_id))},
     after:{reason,releasedOrders:orders.length},
    },conn);
    await conn.execute('DELETE FROM sessions WHERE id=?',[id]);
    return ok({releasedOrders:orders.length});
   });
  }catch(error){
   console.error('Session deletion failed:',error instanceof Error?error.name:'unknown');
   return fail('Sesi gagal dihapus. Perubahan dibatalkan.',500);
  }
 });
}

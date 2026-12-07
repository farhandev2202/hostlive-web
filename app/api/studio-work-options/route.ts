import {requireUser,ok,fail,readJson} from '@/lib/http';
import {loadStudio,loadHostById} from '@/lib/queries';
import {getPool,type RowDataPacket} from '@/lib/db';
import {withLiveMutation} from '@/lib/live-mutation';
import {isValidId} from '@/lib/validate';
import {jakartaDate,jakartaMinutes} from '@/lib/time';
import {campaignDay,chooseWorkOperation,workSelectionKey} from '@/lib/studio-work-options';
import {primaryAllowed} from '@/lib/studio-config';
import {mapSession} from '@/lib/mappers';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(req:Request){
 const a=await requireUser();if(a.error)return a.error;
 const b=await readJson(req);
 if(!isValidId(b.studioId)||!isValidId(b.optionId)||typeof b.expectedKey!=='string'||b.expectedKey.length>30000||typeof b.date!=='string')return fail('Pilihan jam kerja tidak valid.');
 const id=String(b.studioId);
 return withLiveMutation(async()=>{
  const today=jakartaDate();
  if(b.date!==today)return fail('Tanggal sudah berubah. Muat ulang.',409);
  const studio=await loadStudio(id),actor=await loadHostById(a.user.id);
  if(!actor?.active||actor.archived||!studio?.active||studio.archived||actor.role==='host'&&!primaryAllowed(studio,actor.id))return fail('Akses studio ditolak.',403);
  if(campaignDay(studio,today))return fail('Hari ini menggunakan aturan campaign/24 jam.',409);
  if(!studio.workRules||!studio.dailyOperation)return fail('Studio belum mempunyai opsi jam kerja.',409);
  const option=studio.workRules.options.find(o=>o.id===b.optionId);
  if(!option)return fail('Opsi tidak tersedia.',404);
  const hostId=actor.role==='admin'&&option.duration===null?b.hostId:actor.id;
  if(!isValidId(hostId))return fail('Pilih host untuk sesi sendiri.');
  const conn=await getPool().getConnection();
  try{
   await conn.beginTransaction();
   if(option.duration===null){
    const [h]=await conn.query<RowDataPacket[]>("SELECT id FROM hosts WHERE id=? AND role='host' AND active=1 AND archived=0 FOR UPDATE",[hostId]);
    if(!h.length||!primaryAllowed(studio,String(hostId))){await conn.rollback();return fail('Host tidak diizinkan di studio ini.',403)}
   }
   const [locked]=await conn.query<RowDataPacket[]>("SELECT month FROM month_report_status WHERE month=? AND status='final' FOR UPDATE",[today.slice(0,7)]);
   if(locked.length){await conn.rollback();return fail('Laporan bulan sudah final.',409)}
   const [rows]=await conn.query<RowDataPacket[]>("SELECT * FROM sessions WHERE studio_id=? AND (date=? OR status IN ('berjalan','menunggu_hasil')) FOR UPDATE",[id,today]);
   if(rows.some(s=>s.status==='berjalan'||s.status==='menunggu_hasil')){await conn.rollback();return fail('Selesaikan sesi dan input viewers sebelum mengubah jam kerja.',409)}
   const op=studio.dailyOperation,decision=chooseWorkOperation({rules:studio.workRules,operation:op,date:today,optionId:String(b.optionId),hostId:String(hostId),admin:actor.role==='admin',expectedKey:b.expectedKey as string,now:jakartaMinutes(),sessions:rows.filter(s=>!s.cover_of).map(mapSession)});
   if(!decision.ok){await conn.rollback();return fail(decision.err,409)}
   if(decision.unchanged){await conn.rollback();return ok({unchanged:true})}
   const [history]=await conn.query<RowDataPacket[]>('SELECT id FROM studio_daily_modes WHERE studio_id=? AND date=? FOR UPDATE',[id,today]);
   if(history.length>=24){await conn.rollback();return fail('Batas perubahan jam kerja hari ini tercapai.',409)}
   const save=async(r:typeof decision.revision)=>conn.execute('INSERT INTO studio_daily_modes(studio_id,date,effective_min,revision_json,actor_id,created_at) VALUES(?,?,?,?,?,?)',[id,today,r.effective,JSON.stringify(r),actor.id,Date.now()]);
   if(!history.length&&op.revisions.length)await save(op.revisions[0]);
   await save(decision.revision);
   await conn.execute('INSERT INTO audit_log(at,actor_id,actor_name,action,entity_type,entity_id,summary,before_json,after_json) VALUES(?,?,?,?,?,?,?,?,?)',[Date.now(),actor.id,actor.name,'studio.workOptions.select','studio',id,'Pilih jam kerja '+studio.name,JSON.stringify(op.revisions.at(-1)),JSON.stringify({date:today,...decision.revision})]);
   await conn.commit();return ok({revision:decision.revision});
  }catch{await conn.rollback();return fail('Gagal mengubah jam kerja.',500)}finally{conn.release()}
 });
}

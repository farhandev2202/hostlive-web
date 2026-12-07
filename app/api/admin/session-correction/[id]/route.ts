import {requireAdmin,ok,fail,readJson} from '@/lib/http';
import {getPool} from '@/lib/db';
import {withLiveMutation} from '@/lib/live-mutation';
import {isValidId,hasManualSalesMetrics} from '@/lib/validate';
import {prepareSessionCorrection,applySessionCorrection,CorrectionError} from '@/lib/session-correction-db';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(req:Request,ctx:{params:Promise<{id:string}>}){
 const auth=await requireAdmin();if(auth.error)return auth.error;
 const {id}=await ctx.params,body=await readJson(req);
 if(!isValidId(id)||hasManualSalesMetrics(body)||!['preview','apply'].includes(String(body.action)))return fail('Permintaan koreksi tidak valid.',400);
 return withLiveMutation(async()=>{
  const conn=await getPool().getConnection();
  try{
   await conn.beginTransaction();
   const plan=await prepareSessionCorrection(conn,id,body);
   if(body.action==='preview'){await conn.rollback();return ok({preview:plan.preview,key:plan.key})}
   if(body.key!==plan.key){await conn.rollback();return fail('Data berubah sejak pratinjau. Periksa dampak ulang sebelum menyimpan.',409)}
   const preview=await applySessionCorrection(conn,plan,auth.user);
   await conn.commit();return ok({preview});
  }catch(e){await conn.rollback();if(e instanceof CorrectionError)return fail(e.message,e.status);console.error('Session correction failed:',e instanceof Error?e.name:'unknown');return fail('Koreksi sesi gagal. Tidak ada perubahan yang disimpan.',500)}finally{conn.release()}
 });
}

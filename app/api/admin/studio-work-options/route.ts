import {requireAdmin,ok,fail,readJson} from '@/lib/http';
import {loadStudio} from '@/lib/queries';
import {getPool,query,type RowDataPacket} from '@/lib/db';
import {studioVersions} from '@/lib/studio-work-db';
import {parseWorkRules,workSelectionKey} from '@/lib/studio-work-options';
import {primaryAllowed} from '@/lib/studio-config';
import {jakartaDate} from '@/lib/time';
import {isValidId} from '@/lib/validate';
import {withLiveMutation} from '@/lib/live-mutation';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req:Request){
 const a=await requireAdmin();if(a.error)return a.error;
 const id=new URL(req.url).searchParams.get('studioId');if(!isValidId(id))return fail('Studio tidak valid.');
 const studio=await loadStudio(id);if(!studio)return fail('Studio tidak ditemukan.',404);
 const versions=await studioVersions(id);
 const hosts=(await query<RowDataPacket>("SELECT id,name FROM hosts WHERE role='host' AND active=1 AND archived=0 ORDER BY name")).filter(h=>primaryAllowed(studio,String(h.id))).map(h=>({id:String(h.id),name:String(h.name)}));
 const history=await query<RowDataPacket>('SELECT d.date,d.effective_min,d.revision_json,h.name AS actor FROM studio_daily_modes d LEFT JOIN hosts h ON h.id=d.actor_id WHERE d.studio_id=? ORDER BY d.date DESC,d.effective_min DESC,d.id DESC LIMIT 30',[id]);
 return ok({today:jakartaDate(),versions,hosts,current:studio.workRules&&studio.dailyOperation?{rules:studio.workRules,key:workSelectionKey(studio.dailyOperation),revision:studio.dailyOperation.revisions.at(-1)}:null,history:history.map(r=>({date:String(r.date),effective:Number(r.effective_min),revision:typeof r.revision_json==='string'?JSON.parse(r.revision_json):r.revision_json,actor:String(r.actor??'Akun lama')}))});
}
export async function POST(req:Request){
 const a=await requireAdmin();if(a.error)return a.error;
 const b=await readJson(req),rules=parseWorkRules(b.rules);
 if(!isValidId(b.studioId)||!rules||typeof b.expected!=='string'||b.expected.length>30000)return fail('Opsi jam kerja tidak valid. Pastikan satu default, nama unik, dan durasi sesuai rentang jam.');
 const id=String(b.studioId);
 return withLiveMutation(async()=>{
  const studio=await loadStudio(id);if(!studio||studio.archived)return fail('Studio tidak tersedia.',404);
  const versions=await studioVersions(id),last=versions.at(-1);
  if(JSON.stringify(last??null)!==b.expected)return fail('Pengaturan berubah. Muat ulang.',409);
  if(JSON.stringify(last?.rules)===JSON.stringify(rules))return ok({effectiveDate:last?.effectiveDate,unchanged:true});
  const today=jakartaDate(),tomorrow=new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10);
  const conn=await getPool().getConnection();
  try{
   await conn.beginTransaction();
   const [used]=await conn.query<RowDataPacket[]>("SELECT id FROM sessions WHERE studio_id=? AND (date=? OR status IN ('berjalan','menunggu_hasil')) LIMIT 1 FOR UPDATE",[id,today]);
   const [history]=await conn.query<RowDataPacket[]>('SELECT id FROM studio_daily_modes WHERE studio_id=? AND date=? LIMIT 1 FOR UPDATE',[id,today]);
   const effectiveDate=used.length||history.length||last?.effectiveDate===tomorrow?tomorrow:today;
   await conn.execute('INSERT INTO studio_work_rules(studio_id,effective_date,rules_json,actor_id,created_at) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE rules_json=VALUES(rules_json),actor_id=VALUES(actor_id),created_at=VALUES(created_at)',[id,effectiveDate,JSON.stringify(rules),a.user.id,Date.now()]);
   await conn.execute('INSERT INTO audit_log(at,actor_id,actor_name,action,entity_type,entity_id,summary,before_json,after_json) VALUES(?,?,?,?,?,?,?,?,?)',[Date.now(),a.user.id,a.user.name,'studio.workOptions.save','studio',id,'Opsi jam kerja '+studio.name,JSON.stringify(last??null),JSON.stringify({effectiveDate,rules})]);
   await conn.commit();return ok({effectiveDate});
  }catch{await conn.rollback();return fail('Gagal menyimpan opsi jam kerja.',500)}finally{conn.release()}
 });
}

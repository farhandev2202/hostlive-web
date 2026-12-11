import type {PoolConnection,RowDataPacket} from 'mysql2/promise';
import {mapSession,mapStudio} from './mappers';
import {operationFor,decodeRevision} from './studio-adaptive-db';
import {decodeRules} from './studio-work-db';
import {sessionWorkChoices,validChoiceSlot} from './session-work-plan';
import {primaryAllowed} from './studio-config';
import {findCorrectionConflict,correctionKey,parseSessionCorrection,planCorrectionOrders,type CorrectionOrder} from './session-correction';
import type {Host,Session} from './types';
import {isDuplicateKey} from './db';
import {isValidId} from './validate';
import {jakartaDate,WIB_OFFSET_MS,hhmm} from './time';

export class CorrectionError extends Error{constructor(message:string,public status=409){super(message)}}
type OrderRow=CorrectionOrder&{gmv:string;commission:string;paymentStatus:string;adjustmentMonth:string|null};
export async function prepareSessionCorrection(conn:PoolConnection,id:string,body:Record<string,unknown>){
 const [rows]=await conn.query<RowDataPacket[]>('SELECT * FROM sessions WHERE id=? FOR UPDATE',[id]);
 if(!rows.length)throw new CorrectionError('Sesi tidak ditemukan.',404);
 const before=mapSession(rows[0]);
 if(before.status!=='selesai'||before.coverOf||before.endedAt===null)throw new CorrectionError('Hanya sesi utama yang sudah selesai dapat dikoreksi.');
 const quick=body.action==='changeHost';
 if(quick&&(!isValidId(body.hostId)||!isValidId(body.expectedHostId)))throw new CorrectionError('Host tidak valid.',400);
 if(quick&&body.expectedHostId!==before.hostId)throw new CorrectionError('Host sesi sudah berubah. Muat ulang sebelum mengedit.');
 const reason=typeof body.reason==='string'?body.reason.trim():'';
 if(quick&&reason.length>300)throw new CorrectionError('Alasan maksimal 300 karakter.',400);
 const input=quick?{hostId:String(body.hostId),studioId:before.studioId,slotStart:before.slotStart,slotEnd:before.slotEnd,startedAt:before.startedAt,endedAt:before.endedAt,reason:reason||'Koreksi host sesi'}:parseSessionCorrection(body,before.date,Date.now());
 if(!input)throw new CorrectionError('Periksa host, studio, jam, waktu aktual dan alasan perubahan (5–300 karakter).',400);
 const next:Session={...before,...input,ownerUid:input.hostId===before.hostId?before.ownerUid:input.hostId,verified:false};

 const [backup]=await conn.query<RowDataPacket[]>('SELECT id FROM sessions WHERE cover_of=? LIMIT 1 FOR UPDATE',[id]);
 if(backup.length)throw new CorrectionError('Sesi memiliki riwayat backup. Koreksi struktur diblokir agar kepemilikan dan durasi backup tetap konsisten.');
 const [hosts]=await conn.query<RowDataPacket[]>("SELECT id,name,initials,role,active,archived FROM hosts WHERE id=? FOR UPDATE",[next.hostId]);
 const [studios]=await conn.query<RowDataPacket[]>('SELECT * FROM studios WHERE id=? FOR UPDATE',[next.studioId]);
 if(!hosts.length||hosts[0].role!=='host'||next.hostId!==before.hostId&&(!hosts[0].active||hosts[0].archived))throw new CorrectionError('Pilih host aktif yang valid.',400);
 if(!studios.length||next.studioId!==before.studioId&&(!studios[0].active||studios[0].archived))throw new CorrectionError('Pilih studio aktif yang valid.',400);
 if((next.hostId!==before.hostId||next.studioId!==before.studioId)&&!primaryAllowed(mapStudio(studios[0]),next.hostId))throw new CorrectionError('Host tidak diizinkan di studio tujuan.',403);
 const modern=!quick&&body.duration!==undefined;
 if(modern)next.flexible=body.duration===1440;
 const workKey=quick||modern?undefined:body.workChoice;
 let workChoice:import('./session-work-plan').SessionWorkChoice|undefined;
 if(workKey!==undefined&&workKey!==''){
  if(typeof workKey!=='string'||workKey.length>1000)throw new CorrectionError('Opsi jam kerja tidak valid.',400);
  const [versions]=await conn.query<RowDataPacket[]>('SELECT effective_date,rules_json FROM studio_work_rules WHERE studio_id=? AND effective_date<=? ORDER BY effective_date DESC LIMIT 1',[next.studioId,before.date]);
  const [revisions]=await conn.query<RowDataPacket[]>('SELECT effective_min,revision_json FROM studio_daily_modes WHERE studio_id=? AND date=? ORDER BY effective_min,id',[next.studioId,before.date]);
  const base=mapStudio(studios[0]),rules=versions.length?decodeRules(versions[0]).rules:undefined;
  const operation=operationFor(base,before.date,rules,revisions.map(decodeRevision));
  workChoice=sessionWorkChoices({...base,workRules:rules,dailyOperation:operation},before.date).find(c=>c.key===workKey);
  if(!workChoice||!validChoiceSlot(workChoice,next.slotStart,next.slotEnd))throw new CorrectionError('Jam sesi tidak sesuai opsi jam kerja. Muat ulang pilihan.');
  next.flexible=workChoice.duration===null;
 }
 if(!modern&&!workChoice&&(next.studioId!==before.studioId||next.slotStart!==before.slotStart||next.slotEnd!==before.slotEnd))throw new CorrectionError('Pilih opsi jam kerja untuk perubahan studio atau slot.',400);
 if(before.hostId===next.hostId&&before.studioId===next.studioId&&before.slotStart===next.slotStart&&before.slotEnd===next.slotEnd&&before.startedAt===next.startedAt&&before.endedAt===next.endedAt&&!!before.flexible===!!next.flexible)throw new CorrectionError('Tidak ada perubahan sesi.',400);
 if(next.hostId!==before.hostId){next.hostName=String(hosts[0].name);next.hostInitials=String(hosts[0].initials)}
 if(next.studioId!==before.studioId)next.studioName=String(studios[0].name);
 const [nearby]=await conn.query<RowDataPacket[]>("SELECT * FROM sessions WHERE id<>? AND (host_id=? OR (studio_id=? AND cover_of IS NULL)) AND (date=? OR (started_at<? AND (ended_at>? OR ended_at IS NULL))) FOR UPDATE",[id,next.hostId,next.studioId,next.date,next.endedAt,next.startedAt]);
 const conflict=findCorrectionConflict(next,nearby.map(mapSession),before,modern);
 if(conflict){
  const other=conflict.session;
  const resource=conflict.resource==='host'?'Host '+next.hostName:'Studio '+next.studioName;
  throw new CorrectionError(resource+' bertabrakan dengan sesi '+other.hostName+' di '+other.studioName+' ('+other.date+', '+hhmm(other.slotStart)+'–'+hhmm(other.slotEnd)+' WIB). Periksa jam slot dan waktu live aktual.');
 }
 const [orders]=await conn.query<RowDataPacket[]>(`SELECT t.order_id,t.studio_id,t.session_id,t.order_at,t.order_date,CAST(t.gmv AS CHAR) AS gmv,CAST(t.commission AS CHAR) AS commission,t.payment_status,a.detected_month
 FROM tiktok_orders t LEFT JOIN order_adjustments a ON a.order_id=t.order_id
 WHERE t.session_id=? OR (t.studio_id=? AND t.order_at>=? AND t.order_at<?)
 ORDER BY t.order_id LIMIT 10001 FOR UPDATE`,[id,next.studioId,next.startedAt,next.endedAt]);
 if(orders.length>10000)throw new CorrectionError('Terlalu banyak order untuk koreksi satu sesi; hubungi pengelola.');
 const source:OrderRow[]=orders.map(o=>({id:String(o.order_id),studioId:String(o.studio_id),sessionId:o.session_id==null?null:String(o.session_id),orderAt:Number(o.order_at),orderDate:String(o.order_date),gmv:String(o.gmv),commission:String(o.commission),paymentStatus:String(o.payment_status),adjustmentMonth:o.detected_month==null?null:String(o.detected_month)}));
 const planned=planCorrectionOrders(before,next,source);
 const original=source.filter(o=>o.sessionId===id),attached=planned.filter(o=>o.sessionId===id);
 const changes=planned.filter((o,i)=>o.sessionId!==source[i].sessionId);
 const touched=source.filter((o,i)=>o.sessionId===id||planned[i].sessionId===id);
 const months=[...new Set([before.date.slice(0,7),...([before.startedAt,before.endedAt,next.startedAt,next.endedAt] as number[]).map(ms=>jakartaDate(new Date(ms+WIB_OFFSET_MS)).slice(0,7)),...touched.flatMap(o=>[o.orderDate.slice(0,7),...(o.adjustmentMonth?[o.adjustmentMonth]:[])])])];
 const [locked]=await conn.query<RowDataPacket[]>("SELECT month FROM month_report_status WHERE status='final' AND month IN ("+months.map(()=>'?').join(',')+") FOR UPDATE",months);
 if(locked.length)throw new CorrectionError('Laporan bulan '+locked.map(x=>x.month).join(', ')+' sudah final. Buka kembali sebelum koreksi.');
 const unchangedAttribution=before.studioId===next.studioId&&before.startedAt===next.startedAt&&before.endedAt===next.endedAt;
 if(!unchangedAttribution&&!original.length&&[before.gmv,before.commission,before.closings].some(n=>n!==null&&n!==0))throw new CorrectionError('Sesi memiliki hasil lama tanpa order sumber. Perlu rekonsiliasi sebelum koreksi.');
 const sum=(list:OrderRow[])=>{
  const valid=list.filter(o=>o.paymentStatus.toLowerCase()!=='tidak memenuhi syarat');
  return {gmv:valid.reduce((n,o)=>n+BigInt(o.gmv),0n).toString(),commission:valid.reduce((n,o)=>n+BigInt(o.commission),0n).toString(),closings:valid.length};
 };
 const totals=!unchangedAttribution&&(original.length||attached.length)?sum(attached):{gmv:rows[0].gmv==null?null:String(rows[0].gmv),commission:rows[0].commission==null?null:String(rows[0].commission),closings:before.closings};
 const preview={before:{hostName:before.hostName,studioName:before.studioName,slotStart:before.slotStart,slotEnd:before.slotEnd,startedAt:before.startedAt,endedAt:before.endedAt,gmv:before.gmv,commission:before.commission,closings:before.closings,verified:before.verified},after:{hostName:next.hostName,studioName:next.studioName,slotStart:next.slotStart,slotEnd:next.slotEnd,startedAt:next.startedAt,endedAt:next.endedAt,...totals},linked:attached.length,added:changes.filter(o=>o.sessionId===id).length,unlinked:changes.filter(o=>o.sessionId===null).length,preservedOther:source.filter(o=>o.sessionId!==null&&o.sessionId!==id).length};
 const key=correctionKey([before,input,workChoice,next.hostName,next.hostInitials,next.studioName,source,preview]);
 return {before,next,input,workChoice,source,planned,changes,totals,preview,key};
}
export async function applySessionCorrection(conn:PoolConnection,plan:Awaited<ReturnType<typeof prepareSessionCorrection>>,actor:Host){
 const {before,next,input,workChoice,planned,source,changes,totals,preview}=plan;
 try{
 await conn.execute('UPDATE sessions SET host_id=?,owner_uid=?,host_name=?,host_initials=?,studio_id=?,studio_name=?,slot_start=?,slot_end=?,flexible_session=?,started_at=?,ended_at=?,gmv=?,commission=?,closings=?,verified=0 WHERE id=?',[next.hostId,next.ownerUid,next.hostName,next.hostInitials,next.studioId,next.studioName,next.slotStart,next.slotEnd,next.flexible?1:0,next.startedAt,next.endedAt,totals.gmv,totals.commission,totals.closings,before.id]);
 }catch(e){if(isDuplicateKey(e))throw new CorrectionError('Slot sesi sudah digunakan.');throw e}
 // Only changed links are written. No imported order amounts, studio or timestamps are rewritten.
 for(const o of changes)await conn.execute('UPDATE tiktok_orders SET session_id=?, actual_session_id=NULL, actual_host_id=NULL WHERE order_id=?',[o.sessionId,o.id]);
 if(next.hostId!==before.hostId){
  await conn.execute('UPDATE tiktok_orders SET actual_host_id=? WHERE session_id=? AND actual_session_id=?',[next.hostId,before.id,before.id]);
 }
 const touched=planned.filter((o,i)=>o.sessionId===before.id||source[i].sessionId===before.id);
 for(const o of touched)await conn.execute('UPDATE order_adjustments SET session_id=?,host_id=? WHERE order_id=?',[o.sessionId,o.sessionId===before.id?next.hostId:null,o.id]);
 await conn.execute('INSERT INTO audit_log (at,actor_id,actor_name,action,entity_type,entity_id,summary,before_json,after_json) VALUES (?,?,?,?,?,?,?,?,?)',[Date.now(),actor.id,actor.name,'session.correct','session',before.id,'Koreksi sesi '+before.hostName,JSON.stringify({...before,orderLinks:source.filter(o=>o.sessionId===before.id).map(o=>o.id)}),JSON.stringify({...next,...totals,reason:input.reason,workChoice,impact:preview,changedOrders:changes.map(o=>({id:o.id,sessionId:o.sessionId}))})]);
 return preview;
}

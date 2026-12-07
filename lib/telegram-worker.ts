import {randomUUID} from 'node:crypto';
import type {PoolConnection} from 'mysql2/promise';
import {getPool,query,execute,type RowDataPacket} from './db';
import {config,decryptToken,consumePairing,preferences,settingsFrom,hash} from './telegram-db';
import {telegram,TelegramError} from './telegram-api';
import {parseStartCommand,startReply,reminder,formatReport,reportFingerprint,type DailyReport,type ReminderSession,type Settings,type Preferences} from './telegram-host';

type Config=Awaited<ReturnType<typeof config>>;
const n=(v:unknown)=>Number(v??0);
function session(r:RowDataPacket):ReminderSession{return {id:String(r.id),date:String(r.date),slotEnd:n(r.slot_end),status:String(r.status),endedAt:r.ended_at===null?null:n(r.ended_at),coverOf:r.cover_of?String(r.cover_of):null,viewers:r.viewers===null?null:n(r.viewers)}}
const allowed=(s:Settings,p:Preferences,kind:keyof Preferences)=>s.enabled&&s[kind]&&p[kind];
async function enqueue(conn:PoolConnection,hostId:string,linkId:string,kind:keyof Preferences,subject:string,dedup:string,body:string,now:number,fingerprint:string|null=null){
 await conn.execute(`INSERT INTO telegram_outbox(id,host_id,link_id,kind,subject,dedup_key,body,fingerprint,due_at,created_at)
 VALUES(?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE id=id`,[randomUUID(),hostId,linkId,kind,subject,hash(dedup),body,fingerprint,now,now]);
}
async function reminders(conn:PoolConnection,c:Config,now:number){
 const [rows]=await conn.query<RowDataPacket[]>(`SELECT s.*,l.link_id,l.preferences_json
 FROM sessions s JOIN telegram_links l ON l.host_id=s.host_id AND l.bot_id=? JOIN hosts h ON h.id=s.host_id
 WHERE s.status IN ('berjalan','menunggu_hasil') AND h.role='host' AND h.active=1 AND h.archived=0
 AND s.started_at>? AND NOT EXISTS(SELECT 1 FROM sessions b WHERE b.cover_of=s.id AND b.status='berjalan')`,[c.botId,now-86400000]);
 for(const row of rows){
  const r=reminder(session(row),now,c.settings);if(!r||!allowed(c.settings,preferences(row.preferences_json),r.kind))continue;
  const body=r.kind==='stop'?'⏳ Sesi live akan berakhir dalam '+r.minutes+' menit. Siap-siap stop live.':r.kind==='overtime'?'⚠️ Sesi live melebihi batas waktu '+r.minutes+' menit. Silakan stop live.':'📝 Live sudah berhenti '+r.minutes+' menit. Silakan isi viewers di dashboard.';
  await enqueue(conn,String(row.host_id),String(row.link_id),r.kind,String(row.id),[row.link_id,row.id,r.kind,r.bucket].join(':'),body+'\nStudio: '+String(row.studio_name)+'\nTanggal: '+String(row.date),now);
 }
}
export async function dailyReport(conn:PoolConnection,hostId:string,date:string):Promise<DailyReport>{
 const [sessions]=await conn.query<RowDataPacket[]>(`SELECT COUNT(*) AS sessions,COALESCE(SUM(GREATEST(0,COALESCE(ended_at,started_at)-started_at)),0) AS duration,COALESCE(SUM(CASE WHEN cover_of IS NULL THEN viewers ELSE 0 END),0) AS viewers
 FROM sessions WHERE host_id=? AND date=? AND status='selesai'`,[hostId,date]);
 // Same owner-session attribution as the host order page, with studio/link verification.
 const [orders]=await conn.query<RowDataPacket[]>(`SELECT COALESCE(SUM(CASE WHEN LOWER(TRIM(t.payment_status))<>'tidak memenuhi syarat' THEN t.gmv ELSE 0 END),0) AS gmv,
 COALESCE(SUM(LOWER(TRIM(t.payment_status))<>'tidak memenuhi syarat'),0) AS valid,COALESCE(SUM(LOWER(TRIM(t.payment_status))='tidak memenuhi syarat'),0) AS tms
 FROM tiktok_orders t JOIN sessions s ON s.id=t.session_id AND s.studio_id=t.studio_id AND s.cover_of IS NULL
 WHERE s.host_id=? AND t.order_date=?`,[hostId,date]);
 return {date,sessions:n(sessions[0].sessions),minutes:Math.floor(n(sessions[0].duration)/60000),viewers:n(sessions[0].viewers),gmv:String(orders[0].gmv??'0'),valid:n(orders[0].valid),tms:n(orders[0].tms)};
}
export async function processImportDate(conn:PoolConnection,c:Config,now:number){
 if(!c.settings.enabled||!c.settings.daily)return;
 await conn.beginTransaction();
 try{
  const [dates]=await conn.query<RowDataPacket[]>('SELECT report_date FROM telegram_import_dates ORDER BY updated_at,report_date LIMIT 1 FOR UPDATE');
  if(!dates.length){await conn.commit();return}
  const date=String(dates[0].report_date);
  const [hosts]=await conn.query<RowDataPacket[]>(`SELECT h.id,l.link_id,l.preferences_json FROM hosts h JOIN telegram_links l ON l.host_id=h.id AND l.bot_id=?
  WHERE h.role='host' AND h.active=1 AND h.archived=0`,[c.botId]);
  for(const h of hosts){
   if(!preferences(h.preferences_json).daily)continue;
   const report=await dailyReport(conn,String(h.id),date);
   const fp=hash(reportFingerprint(report));
   const [previous]=await conn.query<RowDataPacket[]>(`SELECT id,fingerprint,status FROM telegram_outbox
   WHERE host_id=? AND link_id=? AND kind='daily' AND subject=? ORDER BY created_at DESC,id DESC LIMIT 1`,[h.id,h.link_id,date]);
   if(previous[0]?.fingerprint===fp)continue;
   // All linked active hosts opting in receive the affected date, even with zero activity.
   await conn.execute("UPDATE telegram_outbox SET status='cancelled' WHERE host_id=? AND link_id=? AND kind='daily' AND subject=? AND status IN ('pending','failed')",[h.id,h.link_id,date]);
   await enqueue(conn,String(h.id),String(h.link_id),'daily',date,randomUUID(),formatReport(report),now,fp);
  }
  await conn.execute('DELETE FROM telegram_import_dates WHERE report_date=?',[date]);
  await conn.commit();
 }catch(e){await conn.rollback();throw e}
}
async function poll(conn:PoolConnection,c:Config,token:string){
 const updates=await telegram<{update_id:number;message?:unknown}[]>(token,'getUpdates',{offset:c.offset,timeout:0,limit:50,allowed_updates:['message']});
 for(const update of updates){
  if(!Number.isSafeInteger(update.update_id)||update.update_id<c.offset)continue;
  const pair=parseStartCommand(update.message);
  await conn.beginTransaction();
  let linked=false;
  try{
   // A token replacement must not let updates for the old bot create new links.
   const [current]=await conn.query<RowDataPacket[]>('SELECT bot_id FROM telegram_settings WHERE id=1 FOR UPDATE');
   if(current[0]?.bot_id!==c.botId){await conn.rollback();return}
   if(pair?.code)linked=await consumePairing(conn,c.botId!,pair.chatId,pair.code);
   await conn.execute('UPDATE telegram_settings SET update_offset=GREATEST(update_offset,?) WHERE id=1 AND bot_id=?',[update.update_id+1,c.botId]);
   await conn.commit();
  }catch(e){await conn.rollback();throw e}
  if(pair){try{await telegram(token,'sendMessage',{chat_id:pair.chatId,text:startReply(!!pair.code,linked)})}catch(error){console.warn('Telegram start reply failed:',error instanceof TelegramError?error.code:'network')}}
 }
}
export async function drain(conn:PoolConnection,c:Config,token:string,now:number){
 const [jobs]=await conn.query<RowDataPacket[]>("SELECT * FROM telegram_outbox WHERE status='pending' AND due_at<=? ORDER BY due_at,created_at,id LIMIT 20",[now]);
 for(const job of jobs){
  // Recheck active role, current recipient, current settings and reminder condition immediately before delivery.
  const [targets]=await conn.query<RowDataPacket[]>(`SELECT l.chat_id,l.preferences_json,s.settings_json,s.bot_id
  FROM telegram_links l JOIN hosts h ON h.id=l.host_id JOIN telegram_settings s ON s.id=1 AND s.bot_id=l.bot_id
  WHERE l.host_id=? AND l.link_id=? AND l.bot_id=? AND h.role='host' AND h.active=1 AND h.archived=0`,[job.host_id,job.link_id,c.botId]);
  const target=targets[0],kind=String(job.kind) as keyof Preferences;
  let valid=!!target&&allowed(settingsFrom(target.settings_json),preferences(target.preferences_json),kind);
  if(valid&&kind!=='daily'){
   const [rows]=await conn.query<RowDataPacket[]>("SELECT * FROM sessions s WHERE id=? AND host_id=? AND NOT EXISTS(SELECT 1 FROM sessions b WHERE b.cover_of=s.id AND b.status='berjalan')",[job.subject,job.host_id]);
   const r=rows[0]?reminder(session(rows[0]),Date.now(),settingsFrom(target.settings_json)):null;
   valid=!!r&&r.kind===kind&&hash([job.link_id,job.subject,kind,r.bucket].join(':'))===job.dedup_key;
  }
  if(valid&&kind==='daily'){
   const [unprocessed]=await conn.query<RowDataPacket[]>('SELECT report_date FROM telegram_import_dates WHERE report_date=?',[job.subject]);
   if(unprocessed.length)continue;
   const [latest]=await conn.query<RowDataPacket[]>("SELECT id FROM telegram_outbox WHERE host_id=? AND link_id=? AND kind='daily' AND subject=? ORDER BY created_at DESC,id DESC LIMIT 1",[job.host_id,job.link_id,job.subject]);
   valid=latest[0]?.id===job.id;
  }
  if(!valid){await conn.execute("UPDATE telegram_outbox SET status='cancelled' WHERE id=? AND status='pending'",[job.id]);continue}
  // Check a manual cancellation or disconnect that occurred after the batch read.
  const [still]=await conn.query<RowDataPacket[]>("SELECT id FROM telegram_outbox WHERE id=? AND status='pending'",[job.id]);
  if(!still.length)continue;
  try{
   await telegram(token,'sendMessage',{chat_id:String(target.chat_id),text:String(job.body)});
   await conn.execute("UPDATE telegram_outbox SET status='sent',attempts=attempts+1,sent_at=?,last_error=NULL WHERE id=?",[Date.now(),job.id]);
  }catch(error){
   const code=error instanceof TelegramError?error.code:0,attempts=n(job.attempts)+1;
   const delay=error instanceof TelegramError&&error.retryAfter?error.retryAfter*1000:Math.min(3600000,30000*2**Math.min(attempts,6));
   const failed=attempts>=5||code===400||code===403;
   await conn.execute("UPDATE telegram_outbox SET status=?,attempts=?,due_at=?,last_error=? WHERE id=? AND status='pending'",[failed?'failed':'pending',attempts,Date.now()+delay,'Telegram error '+code,job.id]);
   if(code===429||code===401||code===409)break;
  }
  await new Promise(resolve=>setTimeout(resolve,100));
 }
}
export async function tick(){
 const conn=await getPool().getConnection(),lock='hostlive:telegram:'+hash(process.env.DB_NAME||'hostlive').slice(0,32);
 let acquired=false;
 try{
  const [rows]=await conn.query<RowDataPacket[]>('SELECT GET_LOCK(?,0) AS acquired',[lock]);acquired=n(rows[0]?.acquired)===1;if(!acquired)return;
  const c=await config();
  if(!c.tokenEnc||!c.botId)return;
  const token=decryptToken(c.tokenEnc);
  await poll(conn,c,token);
  if(c.settings.enabled){await reminders(conn,c,Date.now());await processImportDate(conn,c,Date.now());await drain(conn,c,token,Date.now())}
  await execute('UPDATE telegram_settings SET heartbeat_at=?,worker_error=NULL WHERE id=1 AND bot_id=?',[Date.now(),c.botId]);
  await conn.execute('DELETE FROM telegram_pairings WHERE expires_at<?',[Date.now()]);
 }catch(error){
  // Never log URLs, token material, Telegram response payloads, Chat IDs or message bodies.
  const message=error instanceof TelegramError?'Telegram API '+error.code:'Worker error — cek konfigurasi/database';
  await execute('UPDATE telegram_settings SET worker_error=? WHERE id=1',[message]).catch(()=>{});
  console.error(message);
 }finally{
  let reusable=true;if(acquired){try{await conn.query('SELECT RELEASE_LOCK(?)',[lock])}catch{reusable=false}}
  if(reusable)conn.release();else conn.destroy();
 }
}

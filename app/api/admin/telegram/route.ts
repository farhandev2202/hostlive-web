import {requireAdmin,ok,fail,readJson} from '@/lib/http';
import {query,execute,getPool,type RowDataPacket} from '@/lib/db';
import {config,encryptToken,decryptToken,hasEncryptionKey,preferences,createPairing,disconnect} from '@/lib/telegram-db';
import {botIdentity,validToken} from '@/lib/telegram-api';
import {parseSettings,parsePreferences} from '@/lib/telegram-host';
import {writeAudit} from '@/lib/audit';
import {isValidId} from '@/lib/validate';
export const runtime='nodejs';
export const dynamic='force-dynamic';

export async function GET(){
 const auth=await requireAdmin();if(auth.error)return auth.error;
 try{
  const c=await config();
  const hosts=await query<RowDataPacket>(`SELECT h.id,h.name,h.active,h.archived,l.chat_id,l.linked_at,l.preferences_json,l.bot_id
    FROM hosts h LEFT JOIN telegram_links l ON l.host_id=h.id WHERE h.role='host' ORDER BY h.archived,h.active DESC,h.name`);
  const history=await query<RowDataPacket>(`SELECT o.id,o.kind,o.subject,o.status,o.attempts,o.created_at,o.sent_at,o.last_error,h.name
    FROM telegram_outbox o LEFT JOIN hosts h ON h.id=o.host_id ORDER BY o.created_at DESC,o.id LIMIT 100`);
  const totals=await query<RowDataPacket>('SELECT status,COUNT(*) AS n FROM telegram_outbox GROUP BY status');
  return ok({settings:c.settings,configured:!!c.tokenEnc,keyReady:hasEncryptionKey(),username:c.username,heartbeat:c.heartbeat,error:c.error,
   hosts:hosts.map(h=>({id:String(h.id),name:String(h.name),active:!!h.active&&!h.archived,chatId:h.bot_id===c.botId&&h.chat_id?String(h.chat_id):null,linkedAt:h.bot_id===c.botId&&h.linked_at?Number(h.linked_at):null,preferences:preferences(h.preferences_json)})),
   history:history.map(h=>({id:String(h.id),kind:String(h.kind),subject:String(h.subject),status:String(h.status),attempts:Number(h.attempts),createdAt:Number(h.created_at),sentAt:h.sent_at===null?null:Number(h.sent_at),error:h.last_error?String(h.last_error):null,name:String(h.name??'Akun tidak tersedia')})),totals:Object.fromEntries(totals.map(t=>[t.status,Number(t.n)]))});
 }catch{return fail('Pengaturan Telegram tidak tersedia. Periksa migrasi database.',500)}
}
export async function POST(req:Request){
 const auth=await requireAdmin();if(auth.error)return auth.error;
 const body=await readJson(req),action=body.action;
 try{
  const c=await config(),now=Date.now();
  if(action==='test'){
   const token=body.token===undefined?(c.tokenEnc?decryptToken(c.tokenEnc):null):body.token;
   if(!validToken(token))return fail('Masukkan token bot yang valid.');
   const bot=await botIdentity(token);return ok({username:bot.username});
  }
  if(action==='save'){
   const s=parseSettings(body.settings);if(!s)return fail('Pengaturan notifikasi tidak valid.');
   let token=c.tokenEnc,botId=c.botId,username=c.username,offset=c.offset,heartbeat=c.heartbeat,workerError=c.error;
   if(body.token!==undefined&&body.token!==''){
    if(!validToken(body.token))return fail('Token tidak valid.');
    if(!hasEncryptionKey())return fail('Kunci enkripsi Telegram belum dikonfigurasi di server.',409);
    const bot=await botIdentity(body.token);token=encryptToken(body.token);botId=bot.id;username=bot.username;
    if(bot.id!==c.botId){offset=0;heartbeat=null;workerError=null}
   }
   if(s.enabled&&(!token||!hasEncryptionKey()))return fail('Konfigurasi token dan kunci enkripsi dahulu.',409);
   const conn=await getPool().getConnection();try{await conn.beginTransaction();
   const [current]=await conn.query<RowDataPacket[]>('SELECT token_enc,bot_id FROM telegram_settings WHERE id=1 FOR UPDATE');
   if((current[0]?.token_enc??null)!==c.tokenEnc){await conn.rollback();return fail('Konfigurasi bot berubah. Muat ulang dahulu.',409)}
   await conn.execute(`INSERT INTO telegram_settings(id,settings_json,token_enc,bot_id,bot_username,update_offset,heartbeat_at,worker_error,updated_at)
    VALUES(1,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE settings_json=VALUES(settings_json),token_enc=VALUES(token_enc),
    update_offset=IF(bot_id <=> VALUES(bot_id),GREATEST(update_offset,VALUES(update_offset)),VALUES(update_offset)),heartbeat_at=IF(bot_id <=> VALUES(bot_id),heartbeat_at,VALUES(heartbeat_at)),worker_error=IF(bot_id <=> VALUES(bot_id),worker_error,VALUES(worker_error)),bot_id=VALUES(bot_id),bot_username=VALUES(bot_username),updated_at=VALUES(updated_at)`,
    [JSON.stringify(s),token,botId,username,offset,heartbeat,workerError,now]);
   await conn.commit();}catch(e){await conn.rollback();throw e}finally{conn.release()}
   await writeAudit({actor:auth.user,action:'telegram.settings',entityType:'telegram',entityId:'host-bot',summary:'Pengaturan Telegram Host diubah',after:{settings:s,bot:username,tokenChanged:!!body.token}});
   return ok({username});
  }
  if(action==='preferences'||action==='disconnect'||action==='pair'){
   if(!isValidId(body.hostId))return fail('Host tidak valid.');
   const hostId=String(body.hostId);
   const [host]=await query<RowDataPacket>("SELECT id,active,archived FROM hosts WHERE id=? AND role='host'",[hostId]);
   if(!host)return fail('Host tidak ditemukan.',404);
   if(action==='disconnect')await disconnect(hostId);
   else if(action==='preferences'){
    const prefs=parsePreferences(body.preferences);if(!prefs)return fail('Preferensi tidak valid.');
    const result=await execute('UPDATE telegram_links SET preferences_json=? WHERE host_id=? AND bot_id=?',[JSON.stringify(prefs),hostId,c.botId]);
    if(!result.affectedRows)return fail('Host belum terhubung.',409);
   }else{
    if(!host.active||host.archived||!c.botId||!c.username||!c.tokenEnc)return fail('Host atau bot belum siap.',409);
    if(typeof body.chatId!=='string'||!/^[1-9]\d{0,15}$/.test(body.chatId)||!Number.isSafeInteger(Number(body.chatId)))return fail('Chat ID privat tidak valid.');
    const code=await createPairing(hostId,c.botId,body.chatId);
    await writeAudit({actor:auth.user,action:'telegram.pair',entityType:'telegram',entityId:hostId,summary:'Tautan verifikasi Chat ID dibuat'});
    return ok({url:'https://t.me/'+c.username+'?start='+code});
   }
   await writeAudit({actor:auth.user,action:'telegram.'+action,entityType:'telegram',entityId:hostId,summary:'Koneksi Telegram Host diperbarui'});
   return ok();
  }
  if(action==='retry'){
   if(typeof body.id!=='string'||!(/^[a-f0-9-]{36}$/i.test(body.id)))return fail('ID tidak valid.');
   const result=await execute("UPDATE telegram_outbox SET status='pending',attempts=0,due_at=?,last_error=NULL WHERE id=? AND status='failed' AND kind='daily'",[now,body.id]);
   if(!result.affectedRows)return fail('Hanya laporan harian gagal yang bisa dicoba kembali.',409);
   return ok();
  }
  return fail('Aksi tidak valid.');
 }catch{return fail('Operasi Telegram gagal. Periksa token, kunci server, koneksi atau database.',400)}
}

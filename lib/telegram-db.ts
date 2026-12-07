import {createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
import {execute,query,getPool,type RowDataPacket} from './db';
import type {PoolConnection} from 'mysql2/promise';
import {defaults,defaultPreferences,parseSettings,parsePreferences,type Settings,type Preferences} from './telegram-host';
export const telegramSchema=[
 `CREATE TABLE IF NOT EXISTS telegram_settings (
 id TINYINT PRIMARY KEY, settings_json JSON NOT NULL, token_enc TEXT NULL, bot_id VARCHAR(32) NULL, bot_username VARCHAR(64) NULL,
 update_offset BIGINT NOT NULL DEFAULT 0, heartbeat_at BIGINT NULL, worker_error VARCHAR(120) NULL, updated_at BIGINT NOT NULL
 ) ENGINE=InnoDB`,
 `CREATE TABLE IF NOT EXISTS telegram_links (
 host_id VARCHAR(64) PRIMARY KEY, bot_id VARCHAR(32) NOT NULL, chat_id VARCHAR(32) NOT NULL, link_id CHAR(36) NOT NULL,
 preferences_json JSON NOT NULL, linked_at BIGINT NOT NULL, UNIQUE KEY uniq_telegram_chat (bot_id,chat_id)
 ) ENGINE=InnoDB`,
 `CREATE TABLE IF NOT EXISTS telegram_pairings (
 host_id VARCHAR(64) PRIMARY KEY, bot_id VARCHAR(32) NOT NULL, code_hash CHAR(64) NOT NULL UNIQUE, expires_at BIGINT NOT NULL,
 expected_chat_id VARCHAR(32) NULL
 ) ENGINE=InnoDB`,
 `CREATE TABLE IF NOT EXISTS telegram_import_dates (
 report_date CHAR(10) PRIMARY KEY, updated_at BIGINT NOT NULL
 ) ENGINE=InnoDB`,
 `CREATE TABLE IF NOT EXISTS telegram_outbox (
 id CHAR(36) PRIMARY KEY, host_id VARCHAR(64) NOT NULL, link_id CHAR(36) NOT NULL, kind ENUM('stop','overtime','viewers','daily') NOT NULL,
 subject VARCHAR(64) NOT NULL, dedup_key CHAR(64) NOT NULL UNIQUE, fingerprint CHAR(64) NULL, body TEXT NOT NULL,
 status ENUM('pending','sent','failed','cancelled') NOT NULL DEFAULT 'pending', attempts INT NOT NULL DEFAULT 0,
 due_at BIGINT NOT NULL, created_at BIGINT NOT NULL, sent_at BIGINT NULL, last_error VARCHAR(120) NULL,
 KEY idx_telegram_due(status,due_at),KEY idx_telegram_host_subject(host_id,kind,subject,created_at)
 ) ENGINE=InnoDB`
];
export async function ensureTelegramTables(){for(const sql of telegramSchema)await execute(sql)}
export const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
function key(){const raw=process.env.TELEGRAM_ENCRYPTION_KEY||'';if(!/^[a-f0-9]{64}$/i.test(raw))throw Error('TELEGRAM_ENCRYPTION_KEY belum dikonfigurasi.');return Buffer.from(raw,'hex')}
export const hasEncryptionKey=()=>/^[a-f0-9]{64}$/i.test(process.env.TELEGRAM_ENCRYPTION_KEY||'');
export function encryptToken(token:string){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key(),iv);return Buffer.concat([iv,c.update(token,'utf8'),c.final(),c.getAuthTag()]).toString('base64')}
export function decryptToken(encoded:string){const b=Buffer.from(encoded,'base64'),c=createDecipheriv('aes-256-gcm',key(),b.subarray(0,12));c.setAuthTag(b.subarray(-16));return Buffer.concat([c.update(b.subarray(12,-16)),c.final()]).toString('utf8')}
function json(v:unknown):unknown{try{return typeof v==='string'?JSON.parse(v):v}catch{return null}}
export function preferences(v:unknown):Preferences{return parsePreferences(json(v))??defaultPreferences}
export function settingsFrom(v:unknown):Settings{return parseSettings(json(v))??defaults}
export async function config(){
 const [row]=await query<RowDataPacket>('SELECT * FROM telegram_settings WHERE id=1');
 return {settings:settingsFrom(row?.settings_json),tokenEnc:row?.token_enc?String(row.token_enc):null,botId:row?.bot_id?String(row.bot_id):null,username:row?.bot_username?String(row.bot_username):null,offset:Number(row?.update_offset??0),heartbeat:row?.heartbeat_at==null?null:Number(row.heartbeat_at),error:row?.worker_error?String(row.worker_error):null};
}
export async function createPairing(hostId:string,botId:string,expectedChatId:string|null=null){
 const code=randomBytes(32).toString('base64url');
 await execute('INSERT INTO telegram_pairings(host_id,bot_id,code_hash,expires_at,expected_chat_id) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE bot_id=VALUES(bot_id),code_hash=VALUES(code_hash),expires_at=VALUES(expires_at),expected_chat_id=VALUES(expected_chat_id)',[hostId,botId,hash(code),Date.now()+10*60000,expectedChatId]);
 return code;
}
export async function consumePairing(conn:PoolConnection,botId:string,chatId:string,code:string,now=Date.now()){
 const [rows]=await conn.query<RowDataPacket[]>(`SELECT p.host_id,p.expected_chat_id FROM telegram_pairings p JOIN hosts h ON h.id=p.host_id WHERE p.code_hash=? AND p.bot_id=? AND p.expires_at>? AND h.active=1 AND h.archived=0 AND h.role='host' FOR UPDATE`,[hash(code),botId,now]);
 const row=rows[0];if(!row||(row.expected_chat_id!==null&&String(row.expected_chat_id)!==chatId))return false;
 const [taken]=await conn.query<RowDataPacket[]>('SELECT host_id FROM telegram_links WHERE bot_id=? AND chat_id=? FOR UPDATE',[botId,chatId]);
 if(taken.length&&taken[0].host_id!==row.host_id)return false;
 const [old]=await conn.query<RowDataPacket[]>('SELECT preferences_json FROM telegram_links WHERE host_id=? FOR UPDATE',[row.host_id]);
 await conn.execute('INSERT INTO telegram_links(host_id,bot_id,chat_id,link_id,preferences_json,linked_at) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE bot_id=VALUES(bot_id),chat_id=VALUES(chat_id),link_id=VALUES(link_id),linked_at=VALUES(linked_at)',[row.host_id,botId,chatId,randomUUID(),JSON.stringify(preferences(old[0]?.preferences_json)),now]);
 await conn.execute('DELETE FROM telegram_pairings WHERE host_id=?',[row.host_id]);
 return true;
}
export async function disconnect(hostId:string){
 const conn=await getPool().getConnection();try{await conn.beginTransaction();await conn.execute('DELETE FROM telegram_pairings WHERE host_id=?',[hostId]);await conn.execute('DELETE FROM telegram_links WHERE host_id=?',[hostId]);await conn.execute("UPDATE telegram_outbox SET status='cancelled' WHERE host_id=? AND status='pending'",[hostId]);await conn.commit()}catch(e){await conn.rollback();throw e}finally{conn.release()}
}
export async function queueImportDates(conn:PoolConnection,dates:string[],now:number){
 if(!dates.length)return;
 const [rows]=await conn.query<RowDataPacket[]>('SELECT settings_json FROM telegram_settings WHERE id=1');
 const s=settingsFrom(rows[0]?.settings_json);
 if(!s.enabled||!s.daily)return;
 for(const date of new Set(dates))await conn.execute('INSERT INTO telegram_import_dates(report_date,updated_at) VALUES(?,?) ON DUPLICATE KEY UPDATE updated_at=VALUES(updated_at)',[date,now]);
}

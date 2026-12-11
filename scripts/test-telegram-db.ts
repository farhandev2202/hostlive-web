import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import {randomBytes} from 'node:crypto';
import {getPool,type RowDataPacket} from '../lib/db';
import {consumePairing,hash,queueImportDates,encryptToken,decryptToken,telegramSchema} from '../lib/telegram-db';
import {dailyReport,processImportDate,drain} from '../lib/telegram-worker';
import {defaults,defaultPreferences} from '../lib/telegram-host';

async function test(){
 const conn=await getPool().getConnection();
 const tables=['hosts','sessions','tiktok_orders','telegram_settings','telegram_links','telegram_pairings','telegram_import_dates','telegram_outbox'];
 const now=Date.parse('2001-01-16T09:00:00+07:00'),date='2001-01-15',at=Date.parse(date+'T08:00:00+07:00');
 const botId='123456',settings={...defaults,enabled:true},cfg={settings,tokenEnc:null,botId,username:'fixture_bot',offset:0,heartbeat:null,error:null};
 const key=process.env.TELEGRAM_ENCRYPTION_KEY;
 try{
  // Temporary tables shadow the real tables only on this connection; no real rows are changed.
  await conn.query("CREATE TEMPORARY TABLE hosts (id VARCHAR(64) PRIMARY KEY,username VARCHAR(64),password_hash VARCHAR(255),name VARCHAR(60),initials VARCHAR(4),role VARCHAR(16),active TINYINT,archived TINYINT,created_at BIGINT,updated_at BIGINT) ENGINE=InnoDB");
  await conn.query("CREATE TEMPORARY TABLE sessions (id VARCHAR(64) PRIMARY KEY,host_id VARCHAR(64),owner_uid VARCHAR(64),host_name VARCHAR(60),host_initials VARCHAR(4),studio_id VARCHAR(64),studio_name VARCHAR(40),date CHAR(10),slot_start INT,slot_end INT,started_at BIGINT,ended_at BIGINT,viewers BIGINT,cover_of VARCHAR(64) NULL,status VARCHAR(32)) ENGINE=InnoDB");
  await conn.query("CREATE TEMPORARY TABLE tiktok_orders (order_id VARCHAR(64) PRIMARY KEY,studio_id VARCHAR(64),session_id VARCHAR(64),actual_session_id VARCHAR(64),actual_host_id VARCHAR(64),order_at BIGINT,order_date CHAR(10),slot_start INT,store_name VARCHAR(120),product_name VARCHAR(255),payment_status VARCHAR(64),raw_gmv BIGINT,gmv BIGINT,commission BIGINT,imported_at BIGINT) ENGINE=InnoDB");
  for(const ddl of telegramSchema)await conn.query(ddl.replace('CREATE TABLE IF NOT EXISTS','CREATE TEMPORARY TABLE'));
  for(const [id,role,active] of [['host-a','host',1],['host-b','host',1],['host-c','host',0],['admin-fixture','admin',1]] as const){
   await conn.execute('INSERT INTO hosts(id,username,password_hash,name,initials,role,active,archived,created_at,updated_at) VALUES(?,?,?,?,?,?,?,0,?,?)',[id,id,'not-a-password-hash',id,'T',role,active,now,now]);
  }
  await conn.execute('INSERT INTO telegram_settings(id,settings_json,bot_id,bot_username,updated_at) VALUES(1,?,?,?,?)',[JSON.stringify(settings),botId,cfg.username,now]);
  const codeA='A'.repeat(43),codeB='B'.repeat(43),codeC='C'.repeat(43),codeAdmin='D'.repeat(43);
  for(const [host,code,expected] of [['host-a',codeA,'1001'],['host-b',codeB,null],['host-c',codeC,null],['admin-fixture',codeAdmin,null]] as const)
   await conn.execute('INSERT INTO telegram_pairings(host_id,bot_id,code_hash,expires_at,expected_chat_id) VALUES(?,?,?,?,?)',[host,botId,hash(code),now+600000,expected]);
  await conn.beginTransaction();
  assert.equal(await consumePairing(conn,botId,'9999',codeA,now),false);
  assert.equal(await consumePairing(conn,botId,'1001',codeA,now),true);
  assert.equal(await consumePairing(conn,botId,'1001',codeA,now),false);
  assert.equal(await consumePairing(conn,botId,'1001',codeB,now),false);
  assert.equal(await consumePairing(conn,botId,'1002',codeB,now),true);
  assert.equal(await consumePairing(conn,botId,'1003',codeC,now),false);
  assert.equal(await consumePairing(conn,botId,'1004',codeAdmin,now),false);
  await conn.commit();
  for(const [id,host,slot] of [['sa','host-a',480],['sb','host-b',540]] as const)
   await conn.execute("INSERT INTO sessions(id,host_id,owner_uid,host_name,host_initials,studio_id,studio_name,date,slot_start,slot_end,started_at,ended_at,viewers,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'selesai')",[id,host,host,host,'T','studio1','Studio 1',date,slot,slot+60,at+(slot-480)*60000,at+(slot-420)*60000,200]);
  for(const [id,sid,status,gmv] of [['a1','sa','Sudah dibayar',200000],['a2','sa','Tidak Memenuhi Syarat',0],['b1','sb','Sudah dibayar',300000],['unknown',null,'Sudah dibayar',999999]] as const)
   await conn.execute('INSERT INTO tiktok_orders(order_id,studio_id,session_id,order_at,order_date,slot_start,store_name,product_name,payment_status,raw_gmv,gmv,commission,imported_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',[id,'studio1',sid,at,date,480,'Store','Product',status,gmv,gmv,777777,now]);
  assert.deepEqual(await dailyReport(conn,'host-a',date),{date,sessions:1,minutes:60,viewers:200,gmv:'200000',valid:1,tms:1});
  assert.equal((await dailyReport(conn,'host-b',date)).gmv,'300000');
  await conn.beginTransaction();await queueImportDates(conn,[date,date],now);await conn.rollback();
  const [empty]=await conn.query<RowDataPacket[]>('SELECT COUNT(*) AS n FROM telegram_import_dates');assert.equal(Number(empty[0].n),0);
  await conn.beginTransaction();await queueImportDates(conn,[date,date],now);await conn.commit();
  await processImportDate(conn,cfg,now);
  const [jobs]=await conn.query<RowDataPacket[]>('SELECT host_id,body,status FROM telegram_outbox ORDER BY host_id');
  assert.equal(jobs.length,2);assert.equal(jobs[0].host_id,'host-a');assert.ok(String(jobs[0].body).includes('200.000'));assert.ok(!String(jobs[0].body).includes('300.000'));assert.ok(!String(jobs[0].body).includes('777.777'));assert.ok(String(jobs[1].body).includes('300.000'));
  await queueImportDates(conn,[date],now+1000);await processImportDate(conn,cfg,now+1000);
  const [same]=await conn.query<RowDataPacket[]>('SELECT COUNT(*) AS n FROM telegram_outbox');assert.equal(Number(same[0].n),2);
  await conn.execute('UPDATE tiktok_orders SET gmv=250000 WHERE order_id=?',['a1']);
  await queueImportDates(conn,[date],now+2000);await processImportDate(conn,cfg,now+2000);
  const [changed]=await conn.query<RowDataPacket[]>('SELECT host_id,status,body FROM telegram_outbox ORDER BY created_at,host_id');
  assert.equal(changed.length,3);assert.equal(changed[0].status,'cancelled');assert.ok(String(changed[2].body).includes('250.000'));assert.equal(changed[2].host_id,'host-a');
  // Stub transport: no real network call is allowed during integration tests.
  const originalFetch=globalThis.fetch, delivered:{chat_id:string;text:string}[]=[];
  try{
   globalThis.fetch=async (_url,init)=>{delivered.push(JSON.parse(String(init?.body)));return new Response(JSON.stringify({ok:true,result:{message_id:1}}),{status:200})};
   await conn.execute("UPDATE hosts SET active=0 WHERE id=?",['host-b']);
   await drain(conn,cfg,'123456:fixture-not-a-real-token-123456',now+3000);
   assert.equal(delivered.length,1);assert.equal(delivered[0].chat_id,'1001');assert.ok(delivered[0].text.includes('250.000'));
   const [states]=await conn.query<RowDataPacket[]>("SELECT host_id,status FROM telegram_outbox ORDER BY created_at,host_id");
   assert.equal(states[1].status,'cancelled');assert.equal(states[2].status,'sent');
  }finally{globalThis.fetch=originalFetch}
  process.env.TELEGRAM_ENCRYPTION_KEY='a'.repeat(64);
  const fake='123456:fixture-not-a-real-token-123456';
  const encrypted=encryptToken(fake);assert.notEqual(encrypted,fake);assert.equal(decryptToken(encrypted),fake);
  assert.notEqual(encryptToken(fake),encrypted);
  process.env.TELEGRAM_ENCRYPTION_KEY='b'.repeat(64);assert.throws(()=>decryptToken(encrypted));
  console.log('PASS: temporary MySQL fixtures — verified private pairing, unique Chat ID, active host role, LIVE-only own report, committed import events, dedup and updated snapshot, encrypted token authentication. No real rows or Telegram messages.');
 }finally{
  if(key===undefined)delete process.env.TELEGRAM_ENCRYPTION_KEY;else process.env.TELEGRAM_ENCRYPTION_KEY=key;
  await conn.rollback();for(const table of tables)await conn.query('DROP TEMPORARY TABLE IF EXISTS '+table);conn.release();
 }
}
async function main(){
 if(process.env.NODE_ENV==='production'||!['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST||'127.0.0.1')||process.env.DB_NAME!=='hostlive')throw Error('Local hostlive only.');
 if(!process.argv.includes('--isolated')){try{await test()}finally{await getPool().end()}return}
 // Explicit isolated mode never connects to or creates the actual hostlive database.
 const db='hostlive_telegram_test_'+randomBytes(8).toString('hex');
 const control=await mysql.createConnection({host:process.env.DB_HOST||'127.0.0.1',port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||''});
 let created=false;
 try{
  await control.query('CREATE DATABASE '+db+' CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci');created=true;
  process.env.DB_NAME=db;
  try{await test()}finally{await getPool().end()}
 }finally{
  try{if(created){await control.query('DROP DATABASE '+db);console.log('Disposable test schema removed.')}}finally{await control.end();process.env.DB_NAME='hostlive'}
 }
}
main().catch(e=>{console.error('Telegram DB test failed:',e instanceof Error?e.message:'unknown');process.exitCode=1});

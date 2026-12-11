import assert from 'node:assert/strict';
import {getPool,query,type RowDataPacket} from '../lib/db';
import {prepareSessionCorrection,applySessionCorrection,CorrectionError} from '../lib/session-correction-db';
import type {Host} from '../lib/types';
import {sessionWorkChoices} from '../lib/session-work-plan';
async function main(){
 if(process.env.NODE_ENV==='production'||!['localhost','127.0.0.1','::1'].includes(process.env.DB_HOST||'127.0.0.1')||process.env.DB_NAME!=='hostlive')throw Error('Local hostlive only.');
 const [db]=await query<RowDataPacket>('SELECT DATABASE() AS db');assert.equal(db.db,'hostlive');
 const conn=await getPool().getConnection();
 const definitions={
 studio_work_rules:'studio_id VARCHAR(64),effective_date CHAR(10),rules_json JSON',
 studio_daily_modes:'id BIGINT AUTO_INCREMENT PRIMARY KEY,studio_id VARCHAR(64),date CHAR(10),effective_min INT,revision_json JSON',
 hosts:'id VARCHAR(64) PRIMARY KEY,name VARCHAR(60),initials VARCHAR(4),role VARCHAR(10),active INT,archived INT',
 studios:'id VARCHAR(64) PRIMARY KEY,name VARCHAR(40),active INT,archived INT,allowed_hosts_json JSON,config_json JSON,open_hour INT,close_hour INT,dates_24h_json JSON,sort_order INT',
 sessions:'id VARCHAR(64) PRIMARY KEY,host_id VARCHAR(64),owner_uid VARCHAR(64),host_name VARCHAR(60),host_initials VARCHAR(4),studio_id VARCHAR(64),studio_name VARCHAR(40),date CHAR(10),slot_start INT,slot_end INT,flexible_session INT,started_at BIGINT,ended_at BIGINT NULL,viewers BIGINT,gmv BIGINT,commission BIGINT,closings BIGINT,status VARCHAR(30),verified INT,cover_of VARCHAR(64) NULL,covers_host_name VARCHAR(60) NULL,note VARCHAR(500) NULL',
 tiktok_orders:'order_id VARCHAR(64) PRIMARY KEY,studio_id VARCHAR(64),session_id VARCHAR(64) NULL,actual_session_id VARCHAR(64) NULL,actual_host_id VARCHAR(64) NULL,order_at BIGINT,order_date CHAR(10),gmv BIGINT,commission BIGINT,payment_status VARCHAR(64)',
 order_adjustments:'order_id VARCHAR(64) PRIMARY KEY,session_id VARCHAR(64) NULL,host_id VARCHAR(64) NULL,detected_month CHAR(7)',
 month_report_status:'month CHAR(7) PRIMARY KEY,status VARCHAR(20)',
 audit_log:'id BIGINT AUTO_INCREMENT PRIMARY KEY,at BIGINT,actor_id VARCHAR(64),actor_name VARCHAR(60),action VARCHAR(100),entity_type VARCHAR(30),entity_id VARCHAR(64),summary VARCHAR(255),before_json JSON,after_json JSON'
 };
 const created:string[]=[];
 try{
  for(const [table,ddl] of Object.entries(definitions)){
   await conn.query('CREATE TEMPORARY TABLE `'+table+'` ('+ddl+') ENGINE=InnoDB');created.push(table);
   const [r]=await conn.query<RowDataPacket[]>('SHOW CREATE TABLE `'+table+'`');assert.match(String(Object.values(r[0])[1]),/CREATE TEMPORARY TABLE/i);
  }
  const date='2001-01-01',day=Date.parse(date+'T00:00:00+07:00'),at=(m:number)=>day+m*60000;
  await conn.execute("INSERT INTO hosts VALUES ('host-a','A','A','host',1,0),('host-b','B','B','host',1,0)");
  await conn.execute("INSERT INTO studios VALUES ('studio-a','Studio A',1,0,NULL,NULL,6,22,NULL,1)");
  await conn.execute("INSERT INTO sessions VALUES ('session-a','host-a','host-a','A','A','studio-a','Studio A',?,480,540,0,?,?,10,120,12,2,'selesai',1,NULL,NULL,NULL)",[date,at(480),at(540)]);
  for(const [id,session,min,gmv,status] of [['keep','session-a',520,100,'paid'],['old','session-a',490,20,'paid'],['new',null,530,50,'paid'],['tms',null,535,0,'Tidak memenuhi syarat'],['other','other-session',525,999,'paid'],['boundary',null,540,70,'paid']] as const)await conn.execute('INSERT INTO tiktok_orders (order_id,studio_id,session_id,order_at,order_date,gmv,commission,payment_status) VALUES (?,?,?,?,?,?,?,?)',[id,'studio-a',session,at(min),date,gmv,Math.floor(gmv/10),status]);
  await conn.execute("INSERT INTO order_adjustments VALUES ('old','session-a','host-a','2001-02'),('keep','session-a','host-a','2001-02')");
  const input={hostId:'host-b',studioId:'studio-a',slotStart:480,slotEnd:540,startedAt:at(480),endedAt:at(540),reason:'Salah host'};
  const actor={id:'admin-a',name:'Admin'} as Host;
  // Quick host transfer derives the original schedule on the server and preserves totals.
  await conn.beginTransaction();
  const quick=await prepareSessionCorrection(conn,'session-a',{action:'changeHost',hostId:'host-b',expectedHostId:'host-a'});
  assert.equal(quick.next.startedAt,at(480));assert.equal(quick.next.endedAt,at(540));assert.equal(quick.next.slotStart,480);
  await applySessionCorrection(conn,quick,actor);
  const [saved]=await conn.query<RowDataPacket[]>("SELECT host_id,host_name,host_initials,owner_uid,gmv,commission,viewers,started_at,ended_at FROM sessions WHERE id='session-a'");
  assert.equal(saved[0].host_id,'host-b');assert.equal(saved[0].host_name,'B');assert.equal(saved[0].host_initials,'B');assert.equal(saved[0].owner_uid,'host-b');assert.equal(Number(saved[0].gmv),120);assert.equal(Number(saved[0].commission),12);assert.equal(Number(saved[0].viewers),10);assert.equal(Number(saved[0].started_at),at(480));assert.equal(Number(saved[0].ended_at),at(540));
  await conn.rollback();
  await conn.beginTransaction();await assert.rejects(()=>prepareSessionCorrection(conn,'session-a',{action:'changeHost',hostId:'host-b',expectedHostId:'other'}),(e:unknown)=>e instanceof CorrectionError&&e.message.includes('berubah'));await conn.rollback();
  await conn.beginTransaction();await conn.execute("UPDATE sessions SET gmv=777,commission=77,closings=3 WHERE id='session-a'");await conn.execute("UPDATE tiktok_orders SET session_id=NULL WHERE session_id='session-a'");const legacy=await prepareSessionCorrection(conn,'session-a',{action:'changeHost',hostId:'host-b',expectedHostId:'host-a'});await applySessionCorrection(conn,legacy,actor);const [legacySaved]=await conn.query<RowDataPacket[]>("SELECT host_name,gmv,commission,closings FROM sessions WHERE id='session-a'");assert.equal(legacySaved[0].host_name,'B');assert.equal(Number(legacySaved[0].gmv),777);assert.equal(Number(legacySaved[0].commission),77);assert.equal(Number(legacySaved[0].closings),3);await conn.rollback();
  // Existing same-studio overlap (early start in following slot) must not prevent changing the owner.
  await conn.execute("INSERT INTO sessions VALUES ('adjacent','host-c','host-c','C','C','studio-a','Studio A',?,540,600,0,?,?,0,NULL,NULL,NULL,'selesai',0,NULL,NULL,NULL)",[date,at(539),at(600)]);
  await conn.beginTransaction();
  const hostOnly=await prepareSessionCorrection(conn,'session-a',input);
  assert.equal(hostOnly.preview.linked,2);assert.equal(hostOnly.preview.added,0);assert.equal(hostOnly.preview.unlinked,0);
  await applySessionCorrection(conn,hostOnly,actor);
  const [h]=await conn.query<RowDataPacket[]>("SELECT host_id,owner_uid,gmv,verified FROM sessions WHERE id='session-a'");
  assert.equal(h[0].host_id,'host-b');assert.equal(h[0].owner_uid,'host-b');assert.equal(Number(h[0].gmv),120);assert.equal(Number(h[0].verified),0);
  await conn.rollback();
  await conn.execute("UPDATE sessions SET host_id='host-b' WHERE id='adjacent'");
  await conn.beginTransaction();await assert.rejects(()=>prepareSessionCorrection(conn,'session-a',input),(e:unknown)=>e instanceof CorrectionError&&e.message.includes('Host B'));await conn.rollback();
  await conn.execute("DELETE FROM sessions WHERE id='adjacent'");
  await conn.beginTransaction();
  const changed=await prepareSessionCorrection(conn,'session-a',{...input,startedAt:at(500)});
  assert.equal(changed.preview.added,2);assert.equal(changed.preview.unlinked,1);assert.equal(changed.preview.preservedOther,1);assert.equal(changed.totals.gmv,'150');assert.equal(changed.totals.closings,2);
  await applySessionCorrection(conn,changed,actor);
  const [links]=await conn.query<RowDataPacket[]>('SELECT order_id,session_id FROM tiktok_orders ORDER BY order_id');
  const m=new Map(links.map(r=>[r.order_id,r.session_id]));
  assert.equal(m.get('old'),null);assert.equal(m.get('new'),'session-a');assert.equal(m.get('other'),'other-session');assert.equal(m.get('boundary'),null);
  const [adjust]=await conn.query<RowDataPacket[]>('SELECT * FROM order_adjustments ORDER BY order_id');
  assert.equal(adjust[0].host_id,'host-b');assert.equal(adjust[1].host_id,null);
  const [audit]=await conn.query<RowDataPacket[]>('SELECT COUNT(*) AS n FROM audit_log');assert.equal(Number(audit[0].n),1);
  await conn.rollback();
  // Selected historical work option is validated on the same transaction connection.
  const option={id:'short',name:'Middle',open:480,close:1020,duration:null,hostCount:1,hostSelectable:true};
  await conn.execute('INSERT INTO studio_work_rules VALUES (?,?,?)',['studio-a',date,JSON.stringify({defaultId:'short',options:[option]})]);
  const workChoice=sessionWorkChoices({id:'studio-a',openHour:6,closeHour:22,dates24h:[],allowedHostIds:null,workRules:{defaultId:'short',options:[option]}},date)[0].key;
  await conn.beginTransaction();
  const selected=await prepareSessionCorrection(conn,'session-a',{...input,workChoice,slotEnd:600});
  assert.equal(selected.next.flexible,true);await applySessionCorrection(conn,selected,actor);
  const [updated]=await conn.query<RowDataPacket[]>("SELECT flexible_session,slot_end FROM sessions WHERE id='session-a'");assert.equal(Number(updated[0].flexible_session),1);assert.equal(Number(updated[0].slot_end),600);await conn.rollback();
  await conn.beginTransaction();await assert.rejects(()=>prepareSessionCorrection(conn,'session-a',{...input,workChoice:'invalid'}),(e:unknown)=>e instanceof CorrectionError&&e.message.includes('opsi jam kerja'));await conn.rollback();
  await conn.execute("INSERT INTO month_report_status VALUES ('2001-02','final')");
  await conn.beginTransaction();await assert.rejects(()=>prepareSessionCorrection(conn,'session-a',input),(e:unknown)=>e instanceof CorrectionError&&e.message.includes('final'));await conn.rollback();
  await conn.execute("INSERT INTO sessions VALUES ('backup','host-b','host-a','B','B','studio-a','Studio A',?,480,540,0,?,?,0,NULL,NULL,NULL,'selesai',0,'session-a','A',NULL)",[date,at(480),at(540)]);
  await conn.beginTransaction();await assert.rejects(()=>prepareSessionCorrection(conn,'session-a',input),(e:unknown)=>e instanceof CorrectionError&&e.message.includes('backup'));await conn.rollback();
  console.log('PASS: transactional host transfer, exact order totals, unmatched review, other order preservation, adjustment attribution, audit, rollback, final month and backup protection.');
 }finally{await conn.rollback();for(const t of created.reverse())await conn.query('DROP TEMPORARY TABLE IF EXISTS `'+t+'`');conn.release()}
}
main().catch(e=>{console.error('Correction DB test failed:',e instanceof Error?e.message:'unknown');process.exitCode=1}).finally(()=>getPool().end());

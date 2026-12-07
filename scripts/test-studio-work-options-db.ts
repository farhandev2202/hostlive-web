import assert from 'node:assert/strict';
import {getPool,query,type RowDataPacket} from '../lib/db';
import {decodeRevision,operationFor,attachDailyOperations,attachDailyCalendar} from '../lib/studio-adaptive-db';
import {decodeRules,versionFor} from '../lib/studio-work-db';
import {defaultWorkOperation,workRevision,chooseWorkOperation,workSelectionKey} from '../lib/studio-work-options';
import {adaptivePlan,availableAdaptivePlan} from '../lib/studio-adaptive';
import {mapStudio} from '../lib/mappers';
async function main(){
 if(process.env.NODE_ENV==='production'||!['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST||'127.0.0.1')||process.env.DB_NAME!=='hostlive')throw Error('Local hostlive only.');
 const [db]=await query<RowDataPacket>('SELECT DATABASE() AS db');assert.equal(db.db,'hostlive');
 const [counts]=await query<RowDataPacket>('SELECT (SELECT COUNT(*) FROM sessions) AS sessions,(SELECT COUNT(*) FROM studio_daily_modes) AS history');
 const conn=await getPool().getConnection();
 const date='2001-01-01',next='2001-01-02';
 const single={id:'single',name:'Sendiri',open:360,close:1020,duration:null,hostCount:1,hostSelectable:true};
 const rotation={id:'rotation',name:'Berdua',open:480,close:1080,duration:60,hostCount:2,hostSelectable:true};
 const rules={defaultId:'rotation',options:[single,rotation]},studio={id:'fixture',openHour:6,closeHour:22,allowedHostIds:null,dates24h:[]};
 try{
  await conn.query('CREATE TEMPORARY TABLE fixture_work_rules LIKE studio_work_rules');
  await conn.query('CREATE TEMPORARY TABLE fixture_daily_modes LIKE studio_daily_modes');
  await conn.execute('INSERT INTO fixture_work_rules(studio_id,effective_date,rules_json,actor_id,created_at) VALUES(?,?,?,?,?),(?,?,?,?,?)',['fixture',date,JSON.stringify(rules),'test',1,'fixture',next,JSON.stringify({...rules,defaultId:'single'}),'test',2]);
  const [v]=await conn.query<RowDataPacket[]>('SELECT * FROM fixture_work_rules ORDER BY effective_date');
  const versions=v.map(decodeRules);
  assert.equal(versionFor(versions,date)?.rules.defaultId,'rotation');assert.equal(versionFor(versions,next)?.rules.defaultId,'single');
  const def=defaultWorkOperation(rules,date);
  const choice=chooseWorkOperation({rules,operation:def,date,optionId:'single',hostId:'host-a',admin:false,expectedKey:workSelectionKey(def),now:660,sessions:[]});
  assert.ok(choice.ok);if(!choice.ok)throw Error('fixture decision');
  for(const r of [def.revisions[0],choice.revision])await conn.execute('INSERT INTO fixture_daily_modes(studio_id,date,effective_min,revision_json,actor_id,created_at) VALUES(?,?,?,?,?,?)',['fixture',date,r.effective,JSON.stringify(r),'test',1]);
  const [history]=await conn.query<RowDataPacket[]>('SELECT * FROM fixture_daily_modes ORDER BY effective_min,id');
  const op=operationFor(studio,date,versionFor(versions,date)?.rules,history.map(decodeRevision))!;
  assert.deepEqual(availableAdaptivePlan(op,date,[]).map(p=>[p.start,p.end,p.hostId]),[[660,1020,'host-a']]);
  assert.equal(adaptivePlan(operationFor(studio,next,versionFor(versions,next)?.rules,[])!,next)[0].end,1020);
  assert.equal(operationFor({...studio,dates24h:[date]},date,rules,history.map(decodeRevision)),undefined);
  assert.equal(chooseWorkOperation({rules,operation:op,date,optionId:'rotation',hostId:'host-b',admin:false,expectedKey:workSelectionKey(def),now:660,sessions:[]}).ok,false);
 }finally{
  await conn.query('DROP TEMPORARY TABLE IF EXISTS fixture_daily_modes');await conn.query('DROP TEMPORARY TABLE IF EXISTS fixture_work_rules');conn.release();
 }
 const studios=(await query<RowDataPacket>('SELECT * FROM studios')).map(mapStudio);
 const today=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
 const loaded=await attachDailyOperations(studios,today);assert.equal(loaded.length,studios.length);
 await attachDailyCalendar(studios,today.slice(0,7));
 const [after]=await query<RowDataPacket>('SELECT (SELECT COUNT(*) FROM sessions) AS sessions,(SELECT COUNT(*) FROM studio_daily_modes) AS history');
 assert.deepEqual(after,counts);
 console.log('PASS: real MySQL temporary-table fixtures, immutable version/date selection, snapshot roundtrip, default reset, stale-write protection, campaign precedence, existing session/history counts unchanged.');
}
main().catch(e=>{console.error('Work options DB test failed:',e instanceof Error?e.message:'unknown');process.exitCode=1}).finally(()=>getPool().end());

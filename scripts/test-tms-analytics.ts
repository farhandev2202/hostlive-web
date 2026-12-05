/** Read-only test: node --env-file=.env.local --import tsx scripts/test-tms-analytics.ts */
import assert from 'node:assert/strict';
import { buildAnalyticsQuery, loadTmsAnalytics, previousMonth } from '../lib/tms-analytics';
import { buildOrderQuery } from '../lib/admin-orders';
import { getPool, type RowDataPacket } from '../lib/db';

const base=Date.parse('2026-12-04T08:00:00+07:00'), ts=(m:number)=>base+m*60000;
const f={month:'2026-12',studioId:'',hostId:'',attribution:''};
const fixtures=[
  ['a','main',15,'s1','tidak memenuhi syarat',1000,0],
  ['b','main',22,'s1','tidak memenuhi syarat',2000,0],
  ['c','main',23,'s1','sudah dibayar',3000,3000],
  ['d','main',55,'s1','sudah dibayar',4000,4000],
  ['e',null,65,'s1','tidak memenuhi syarat',5000,0],
  ['f','main',16,'s1','sudah dibayar',6000,6000],
] as const;
const orders=fixtures.map(([id,session,m,studio,status,raw,gmv])=>
  "SELECT '"+id+"' AS order_id,'"+studio+"' AS studio_id,"+(session?"'"+session+"'":"NULL")+" AS session_id,"+ts(m)+" AS order_at,'2026-12-04' AS order_date,"+(m>=60?540:480)+" AS slot_start,'store' AS store_name,'product' AS product_name,'"+status+"' AS payment_status,"+raw+" AS raw_gmv,"+gmv+" AS gmv").join(' UNION ALL ');
const sessions=[['main','h1','Main',null,10,50],['cover1','h2','Backup','main',20,30]] as const;
const sessionSql=sessions.map(([id,h,n,c,start,end])=>"SELECT '"+id+"' AS id,'"+h+"' AS host_id,'"+n+"' AS host_name,'s1' AS studio_id,"+(c?"'"+c+"'":"NULL")+" AS cover_of,480 AS slot_start,540 AS slot_end,"+ts(start)+" AS started_at,"+ts(end)+" AS ended_at,'2026-12-04' AS date,'selesai' AS status").join(' UNION ALL ');
function fixture(sql:string){
  return sql.replace('WITH candidates AS (','WITH fixture_orders AS ('+orders+'), fixture_sessions AS ('+sessionSql+'), fixture_studios AS (SELECT \'s1\' AS id,\'Studio 1\' AS name), candidates AS (')
    .replaceAll('FROM tiktok_orders t','FROM fixture_orders t').replaceAll('FROM sessions b','FROM fixture_sessions b').replaceAll('JOIN sessions s','JOIN fixture_sessions s').replaceAll('JOIN sessions b','JOIN fixture_sessions b').replaceAll('JOIN studios st','JOIN fixture_studios st');
}
async function main(){
  const pool=getPool();
  try{
    const q=buildAnalyticsQuery(f,ts(180));
    const [tot]=await pool.query<RowDataPacket[]>(fixture(q.totals),q.params);
    assert.equal(Number(tot[0].orders),6);assert.equal(Number(tot[0].tms),3);assert.equal(Number(tot[0].tms_raw),8000);assert.equal(Number(tot[0].valid_gmv),13000);
    assert.equal(Number(tot[0].slot_orders),1);assert.equal(Number(tot[0].unknown_orders),2);
    const [rows]=await pool.query<RowDataPacket[]>(fixture(q.breakdown),q.params);
    for(const dim of ['host','studio','product','hour','day','host_hour','attribution']){
      const g=rows.filter(r=>r.dim===dim);
      assert.equal(g.reduce((s,r)=>s+Number(r.orders),0),6,dim);assert.equal(g.reduce((s,r)=>s+Number(r.tms),0),3,dim);
    }
    const h=rows.find(r=>r.dim==='host'&&r.group_key==='h2')!;
    assert.equal(Number(h.orders),2);assert.equal(Number(h.tms),1);
    const hr=rows.find(r=>r.dim==='hour'&&r.group_key==='9')!;
    assert.equal(Number(hr.orders),1);assert.equal(Number(hr.tms),1);
    const confirmed=buildAnalyticsQuery({...f,attribution:'confirmed'},ts(180));
    const [ct]=await pool.query<RowDataPacket[]>(fixture(confirmed.totals),confirmed.params);
    assert.equal(Number(ct[0].orders),4);assert.equal(Number(ct[0].tms),2);
    const host=buildAnalyticsQuery({...f,hostId:'h2'},ts(180));
    const [ht]=await pool.query<RowDataPacket[]>(fixture(host.totals),host.params);
    assert.equal(Number(ht[0].orders),2);assert.equal(Number(ht[0].tms),1);
    const drill=buildOrderQuery({...f,mode:'tms',hour:8,hostId:'h2',search:'',date:'',page:1,size:25},ts(180));
    const [dr]=await pool.query<RowDataPacket[]>(fixture(drill.cte+' SELECT order_id FROM attributed'+drill.filter),drill.params);
    assert.deepEqual(dr.map(r=>r.order_id),['b']);
    assert.equal(previousMonth('2026-01'),'2025-12');
    console.log('Fixtures PASS: denominator, GMV, seven dimensions, backup, WIB hour, confirmed/host filters, drilldown, prior month');
    const actual=await loadTmsAnalytics(f);
    assert.equal(actual.groups.day.length,31);assert.equal(actual.groups.hour.length,24);
    console.log('Local MySQL PASS: '+JSON.stringify({totals:actual.totals,prior:actual.previous,days:actual.groups.day.length,hours:actual.groups.hour.length}));
  } finally {await pool.end();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});

/** Read-only SQL fixtures: node --env-file=.env.local --import tsx scripts/test-sales-analytics.ts */
import assert from 'node:assert/strict';
import { buildSalesQuery, loadSalesAnalytics, type SalesFilters } from '../lib/sales-analytics';
import { buildOrderQuery } from '../lib/admin-orders';
import { getPool, type RowDataPacket } from '../lib/db';

const start=Date.parse('2026-12-04T08:00:00+07:00'),ts=(m:number)=>start+m*60000;
const f:SalesFilters={month:'2026-12',mode:'all',from:'2026-12-03',to:'2026-12-05',studioId:'',hostId:'',basis:'owner',attribution:'',date:'',search:'',page:1,size:25,sort:'gmv',dimension:'product'};
const fixtures=[
 ['a','main',15,'A','sudah dibayar',1000,1000],
 ['b','main',22,'A','tidak memenuhi syarat',2000,0],
 ['c','main',23,'A','sudah dibayar',3000,3000],
 ['d','main',55,'A','sudah dibayar',4000,4000],
 ['e',null,65,'A','tidak memenuhi syarat',5000,0],
 ['f','main',16,'B','sudah dibayar',6000,6000],
 ['g','main',-1440,'A','sudah dibayar',7000,7000],
] as const;
const orders=fixtures.map(([id,session,m,store,status,raw,gmv])=>"SELECT '"+id+"' AS order_id,'s1' AS studio_id,"+(session?"'"+session+"'":"NULL")+" AS session_id,"+ts(m)+" AS order_at,'"+(m<0?'2026-12-03':'2026-12-04')+"' AS order_date,"+(m>=60?540:480)+" AS slot_start,'"+store+"' AS store_name,'Produk sama' AS product_name,'"+status+"' AS payment_status,"+raw+" AS raw_gmv,"+gmv+" AS gmv,1 AS qty,100 AS commission").join(' UNION ALL ');
const sessions=[['main','h1','Main',null,10,50],['cover1','h2','Backup','main',20,30]] as const;
const sessionSql=sessions.map(([id,h,n,c,a,b])=>"SELECT '"+id+"' AS id,'"+h+"' AS host_id,'"+n+"' AS host_name,'s1' AS studio_id,"+(c?"'"+c+"'":"NULL")+" AS cover_of,480 AS slot_start,540 AS slot_end,"+ts(a)+" AS started_at,"+ts(b)+" AS ended_at,'2026-12-04' AS date,'selesai' AS status").join(' UNION ALL ');
function fixture(sql:string){return sql.replace('WITH candidates AS (','WITH fixture_orders AS ('+orders+'), fixture_sessions AS ('+sessionSql+'), fixture_studios AS (SELECT \'s1\' AS id,\'Studio 1\' AS name), candidates AS (').replaceAll('FROM tiktok_orders t','FROM fixture_orders t').replaceAll('FROM sessions b','FROM fixture_sessions b').replaceAll('JOIN sessions s','JOIN fixture_sessions s').replaceAll('JOIN sessions b','JOIN fixture_sessions b').replaceAll('JOIN studios st','JOIN fixture_studios st');}
async function main(){
 const pool=getPool();
 try{
 const q=buildSalesQuery(f,ts(180));const [t]=await pool.query<RowDataPacket[]>(fixture(q.totals),q.params);assert.equal(Number(t[0].orders),7);assert.equal(Number(t[0].tms),2);assert.equal(Number(t[0].gmv),21000);assert.equal(Number(t[0].commission),500);
 const [products]=await pool.query<RowDataPacket[]>(fixture(q.groups),[...q.params,25,0]);assert.equal(products.length,2);assert.equal(Number(products.find(r=>r.k1==='A')!.orders),6);
 const product={...f,product:'Produk sama',store:'A'};
 const h=buildSalesQuery({...product,dimension:'history'},ts(180));
 const [history]=await pool.query<RowDataPacket[]>(fixture(h.groups),[...h.params,25,0]);
 assert.equal(history.reduce((s,r)=>s+Number(r.orders),0),6);
 const backup=history.find(r=>r.k5==='backup')!;assert.equal(backup.k3,'h1');assert.equal(backup.k4,'h2');assert.equal(Number(backup.orders),2);assert.equal(Number(backup.tms),1);
 assert.ok(history.some(r=>r.k0==='2026-12-03'));assert.ok(history.some(r=>r.k5==='unmatched'));
 const drill=buildOrderQuery({...product,date:String(backup.k0),hour:Number(backup.k1),ownerId:String(backup.k3),actualHostId:String(backup.k4),sessionId:String(backup.k6),attribution:String(backup.k5)},ts(180));
 const [dr]=await pool.query<RowDataPacket[]>(fixture(drill.cte+' SELECT order_id FROM attributed'+drill.filter+' ORDER BY order_id'),drill.params);assert.deepEqual(dr.map(r=>r.order_id),['b','c']);
 for(const basis of ['owner','actual'] as const){const q=buildSalesQuery({...product,dimension:'product_host',basis,hostId:'h2'},ts(180));const [r]=await pool.query<RowDataPacket[]>(fixture(q.totals),q.params);assert.equal(Number(r[0].orders),basis==='owner'?0:2);}
 const [tr]=await pool.query<RowDataPacket[]>(fixture(q.trend),q.params);assert.equal(tr.length,2);
 const local=await loadSalesAnalytics(f);console.log('PASS: totals, TMS exclusion, store separation, date and hour, backup and owner, exact drilldown, basis filter, trend, local database. Local order count:',local.totals.orders);
 }finally{await pool.end();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});

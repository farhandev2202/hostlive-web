import assert from 'node:assert/strict';
import { getPool,type RowDataPacket } from '../lib/db';
import { businessOrdersSql } from '../lib/business-orders';
import { buildOrderQuery,loadAdminOrders,type OrderFilters } from '../lib/admin-orders';
import { buildSalesQuery,loadSalesAnalytics } from '../lib/sales-analytics';
import { buildAnalyticsQuery,loadTmsAnalytics } from '../lib/tms-analytics';
import { loadSupplierSales } from '../lib/supplier-sales-db';
import { jakartaDate } from '../lib/time';

const at=Date.parse('2026-11-01T08:00:00+07:00');
const legacy=(id:string,gmv:number)=>"SELECT '"+id+"' AS order_id,'s1' AS studio_id,NULL AS session_id,"+at+" AS order_at,'2026-11-01' AS order_date,480 AS slot_start,'Store A' AS store_name,'Product' AS product_name,'sudah dibayar' AS payment_status,"+gmv+" AS raw_gmv,"+gmv+" AS gmv,100 AS commission,'actual' AS commission_source,1 AS qty,0 AS returned_qty,0 AS imported_at";
const finance=(key:string,id:string,sku:string,source:string,status:string,raw:number,actual:number|null,estimate:number,qty:number|null)=>"SELECT '"+key+"' AS line_key,'"+id+"' AS order_id,'"+sku+"' AS sku_id,'"+source+"' AS source,'Store A' AS store_name,'Product' AS product_name,"+(status==='tms'?"'tidak memenuhi syarat'":"'sudah dibayar'")+" AS payment_status,'"+status+"' AS finance_status,'2026-11-01' AS order_date,"+at+" AS order_at,"+raw+" AS raw_gmv,"+(actual===null?'NULL':actual)+" AS actual,"+estimate+" AS estimate,"+(qty===null?'NULL':qty)+" AS qty,0 AS returned_qty,0 AS imported_at";
const fixtures="fixture_live AS ("+[legacy('overlap',1000),legacy('legacy',500)].join(' UNION ALL ')+"), fixture_finance AS ("+[
 finance('a','overlap','sku1','live','paid',1000,0,100,1),
 finance('b','video','sku1','video','pending',2000,null,200,2),
 finance('c','video','sku2','video','pending',3000,null,300,null),
 finance('d','showcase','sku1','showcase','paid',4000,400,0,4),
 finance('e','tms','sku1','showcase','tms',9000,null,900,1)
].join(' UNION ALL ')+"), fixture_sessions AS (SELECT 's1' AS studio_id,'sess' AS id,'h1' AS host_id,'Host' AS host_name,NULL AS cover_of,480 AS slot_start,540 AS slot_end,"+at+" AS started_at,"+(at+3600000)+" AS ended_at,'2026-11-01' AS date,'selesai' AS status), fixture_studios AS (SELECT 's1' AS id,'Studio' AS name)";
const substitute=(sql:string)=>sql.replaceAll('affiliate_finance_orders','fixture_finance').replaceAll('tiktok_orders','fixture_live').replaceAll('FROM sessions b','FROM fixture_sessions b').replaceAll('JOIN sessions s','JOIN fixture_sessions s').replaceAll('JOIN sessions b','JOIN fixture_sessions b').replaceAll('JOIN studios st','JOIN fixture_studios st');
const fixtureQuery=(sql:string)=>substitute(sql.replace('WITH candidates AS (','WITH '+fixtures+', candidates AS ('));
const f:OrderFilters={source:'all',month:'2026-11',mode:'all',studioId:'',hostId:'',attribution:'',search:'',date:'',page:1,size:25};
async function main(){
 if(process.env.NODE_ENV==='production'||!['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST||'127.0.0.1')||process.env.DB_NAME!=='hostlive')throw Error('Local database only.');
 const pool=getPool();
 try{
  const [rows]=await pool.query<RowDataPacket[]>('WITH '+fixtures+' SELECT * FROM ('+substitute(businessOrdersSql)+') b');
  assert.equal(rows.length,6);
  assert.equal(rows.filter(r=>r.order_id==='overlap').length,1);
  assert.equal(rows.filter(r=>r.order_id==='video').length,2);
  assert.equal(rows.filter(r=>r.legacy).length,1);
  assert.equal(rows.reduce((s,r)=>s+Number(r.gmv),0),10500);
  assert.equal(rows.reduce((s,r)=>s+Number(r.commission),0),1000);
  assert.equal(rows.find(r=>r.line_key==='a')?.commission,0);
  assert.equal(rows.find(r=>r.line_key==='c')?.qty,null);
  assert.ok(rows.filter(r=>r.source!=='live').every(r=>r.session_id===null&&r.studio_id===''));
  const sales=buildSalesQuery({...f,dimension:'overview',sort:'gmv'});
  const [tot]=await pool.query<RowDataPacket[]>(fixtureQuery(sales.totals),sales.params);
  assert.equal(Number(tot[0].orders),6);assert.equal(Number(tot[0].tms),1);assert.equal(Number(tot[0].gmv),10500);
  const [groups]=await pool.query<RowDataPacket[]>(fixtureQuery(sales.groups),[...sales.params,25,0]);
  assert.equal(groups.length,3);
  const [video]=await pool.query<RowDataPacket[]>(fixtureQuery(buildOrderQuery({...f,source:'video'}).cte+' SELECT source,attribution,attributed_host_id FROM attributed'),buildOrderQuery({...f,source:'video'}).params);
  assert.equal(video.length,2);assert.ok(video.every(r=>r.attribution==='not_applicable'&&r.attributed_host_id===null));
  const scoped=buildOrderQuery({...f,hostId:'__unknown__'});
  const [host]=await pool.query<RowDataPacket[]>(fixtureQuery(scoped.cte+' SELECT source FROM attributed'+scoped.filter),scoped.params);
  assert.equal(host.length,2);assert.ok(host.every(r=>r.source==='live'));
  const tms=buildAnalyticsQuery(f);
  const [tm]=await pool.query<RowDataPacket[]>(fixtureQuery(tms.totals),tms.params);
  assert.equal(Number(tm[0].orders),6);assert.equal(Number(tm[0].non_live),4);assert.equal(Number(tm[0].tms),1);
  const [tg]=await pool.query<RowDataPacket[]>(fixtureQuery(tms.breakdown),tms.params);
  assert.equal(tg.filter(r=>r.dim==='source').reduce((s,r)=>s+Number(r.orders),0),6);
  assert.equal(tg.filter(r=>r.dim==='host').reduce((s,r)=>s+Number(r.orders),0),2);
  const actual=await loadSalesAnalytics({...f,dimension:'overview',sort:'gmv'});
  const orders=await loadAdminOrders(f);
  const actualTms=await loadTmsAnalytics(f);
  const conn=await pool.getConnection();try{const suppliers=await loadSupplierSales(conn,'month',f.month,jakartaDate());assert.equal(suppliers.current.gmv,actual.totals.gmv);assert.equal(suppliers.current.orders,actual.totals.orders)}finally{conn.release()}
  assert.equal(actual.totals.orders,orders.totals.total);assert.equal(actual.totals.gmv,orders.totals.validGmv);assert.equal(actual.totals.orders,actualTms.totals.orders);
  console.log('PASS: mixed content SQL, duplicate LIVE suppression, multi-SKU, zero paid commission, unknown qty, TMS, LIVE host restriction and actual cross-page totals.');
  console.log(JSON.stringify({actualOrders:actual.totals.orders,gmv:actual.totals.gmv,sources:actual.rows.map(r=>({source:r.key,orders:r.orders,gmv:r.gmv}))}));
 }finally{await pool.end()}
}
main().catch(e=>{console.error(e instanceof Error?e.message:e);process.exitCode=1});

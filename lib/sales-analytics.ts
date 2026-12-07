import { getPool, type RowDataPacket } from './db';
import { buildOrderQuery, type OrderFilters } from './admin-orders';

export type Dimension='overview'|'host'|'product'|'store'|'studio'|'tms'|'history'|'product_host';
export type SalesFilters=OrderFilters & {dimension:Dimension; sort:'gmv'|'orders'|'tms'|'date'};
const valid="LOWER(TRIM(payment_status)) <> 'tidak memenuhi syarat'";
const metricSql=`COUNT(*) AS orders, SUM(NOT(${valid})) AS tms,
 COALESCE(SUM(CASE WHEN ${valid} THEN gmv ELSE 0 END),0) AS gmv,
 COALESCE(SUM(CASE WHEN ${valid} THEN commission ELSE 0 END),0) AS commission,
 COALESCE(SUM(CASE WHEN ${valid} THEN qty ELSE 0 END),0) AS qty,
 COALESCE(SUM(CASE WHEN NOT(${valid}) THEN raw_gmv ELSE 0 END),0) AS tms_raw,
 COUNT(DISTINCT view_host_id) AS hosts, COALESCE(SUM(attribution='slot'),0) AS slot_orders,
 COALESCE(SUM(source='live' AND attributed_host_id IS NULL),0) AS unknown_orders`;
const n=(x:unknown)=>Number(x||0);
function metrics(r?:RowDataPacket){return {orders:n(r?.orders),tms:n(r?.tms),gmv:n(r?.gmv),commission:n(r?.commission),qty:n(r?.qty),tmsRaw:n(r?.tms_raw),hosts:n(r?.hosts),slotOrders:n(r?.slot_orders),unknown:n(r?.unknown_orders)};}
export function buildSalesQuery(f:SalesFilters,now=Date.now()){
 const hostView=['host','studio','tms','product_host','history'].includes(f.dimension);
 const {cte,params,filter}=buildOrderQuery({...f,source:hostView?undefined:f.source,mode:'all'},now);
 const owner=f.basis==='owner';
 const base=cte+`, scoped AS (
  SELECT attributed.*, CASE WHEN valid_link=1 THEN owner_id END AS valid_owner_id,
  CASE WHEN valid_link=1 THEN owner_name END AS valid_owner_name,
  ${owner?'CASE WHEN valid_link=1 THEN owner_id END':'attributed_host_id'} AS view_host_id,
  ${owner?'CASE WHEN valid_link=1 THEN owner_name END':'attributed_host_name'} AS view_host_name,
  FLOOR(MOD(order_at+25200000,86400000)/3600000) AS hour_wib
  FROM attributed${filter}
 )`;
 const bin=(s:string)=>'CONVERT(('+s+') USING utf8mb4) COLLATE utf8mb4_bin';
 const empty="''";
 const dim=f.dimension;
 let keys:string[];
 if(dim==='overview'&&f.source!==undefined)keys=['source',empty,empty,empty,empty,empty,empty];
 else if(dim==='history')keys=['order_date','CAST(hour_wib AS CHAR)','studio_id',"COALESCE(valid_owner_id,'__unknown__')","COALESCE(attributed_host_id,'__unknown__')",'attribution',"COALESCE(session_id,'')"];
 else if(dim==='product')keys=['product_name','store_name',empty,empty,empty,empty,empty];
 else if(dim==='studio')keys=['studio_id',empty,empty,empty,empty,empty,empty];
 else if(dim==='store')keys=['store_name',empty,empty,empty,empty,empty,empty];
 else keys=["COALESCE(view_host_id,'__unknown__')",empty,empty,empty,empty,empty,empty];
 const grouped=base+`, keyed AS (
 SELECT scoped.*, ${keys.map((s,i)=>bin(s)+' AS k'+i).join(',')}
 FROM scoped
 ), grouped AS (
 SELECT k0,k1,k2,k3,k4,k5,k6,
 MAX(${bin("COALESCE(view_host_name,'Belum dipastikan')")}) AS host_name,
 MAX(${bin("COALESCE(valid_owner_name,'Belum dipastikan')")}) AS owner_name,
 MAX(${bin("COALESCE(attributed_host_name,'Belum dipastikan')")}) AS actual_name,
 MAX(${bin("COALESCE(studio_name,studio_id)")}) AS studio_name,
 MIN(order_at) AS first_at, MAX(order_at) AS last_at,
 MIN(session_start) AS session_start, MAX(session_end) AS session_end,
 ${metricSql}
 FROM keyed GROUP BY k0,k1,k2,k3,k4,k5,k6
 )`;
 const sort=dim==='history'?'k0 DESC, CAST(k1 AS UNSIGNED) DESC, first_at DESC':f.sort==='tms'||dim==='tms'?'tms DESC,gmv DESC':f.sort==='orders'?'orders DESC,gmv DESC':'gmv DESC,orders DESC';
 return {params,totals:base+' SELECT '+metricSql+' FROM scoped',trend:base+' SELECT order_date AS date,'+metricSql+' FROM scoped GROUP BY order_date ORDER BY order_date',
 groups:grouped+' SELECT * FROM grouped ORDER BY '+sort+',k0,k1,k2,k3,k4,k5,k6 LIMIT ? OFFSET ?',count:grouped+' SELECT COUNT(*) AS total FROM grouped'};
}
export async function loadSalesAnalytics(f:SalesFilters){
 const q=buildSalesQuery(f),conn=await getPool().getConnection();
 try{
  await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
  await conn.query('START TRANSACTION READ ONLY');
  const [t]=await conn.query<RowDataPacket[]>(q.totals,q.params);
  const [trend]=await conn.query<RowDataPacket[]>(q.trend,q.params);
  const [count]=await conn.query<RowDataPacket[]>(q.count,q.params);
  const total=n(count[0]?.total),page=Math.min(f.page,Math.max(1,Math.ceil(total/f.size)));
  const [groups]=await conn.query<RowDataPacket[]>(q.groups,[...q.params,f.size,(page-1)*f.size]);
  await conn.commit();
  return {totals:metrics(t[0]),trend:trend.map(r=>({date:String(r.date),...metrics(r)})),total,page,size:f.size,
    rows:groups.map(r=>({key:String(r.k0),secondary:String(r.k1),studioId:String(r.k2),ownerId:String(r.k3),actualId:String(r.k4),attribution:String(r.k5),sessionId:String(r.k6),hostName:String(r.host_name),ownerName:String(r.owner_name),actualName:String(r.actual_name),studioName:String(r.studio_name),firstAt:n(r.first_at),lastAt:n(r.last_at),sessionStart:r.session_start==null?null:n(r.session_start),sessionEnd:r.session_end==null?null:n(r.session_end),...metrics(r)}))};
 }catch(e){await conn.rollback();throw e;}finally{conn.release();}
}

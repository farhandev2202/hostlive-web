import { getPool, type RowDataPacket } from './db';
import { buildOrderQuery, type OrderFilters } from './admin-orders';

export type AnalyticsFilters = Pick<OrderFilters, 'month'|'studioId'|'hostId'|'attribution'|'source'>;
export type Metrics = { orders:number; tms:number; tmsRaw:number; validGmv:number; slotOrders:number; unknown:number; backupOrders:number; nonLive:number };
export type Breakdown = Metrics & { key:string; secondary:string; name:string; totalGroups:number };
export type Dimension = 'host'|'studio'|'product'|'hour'|'day'|'host_hour'|'attribution'|'source';
const metricSql = `COUNT(*) AS orders,
  COALESCE(SUM(LOWER(TRIM(payment_status))='tidak memenuhi syarat'),0) AS tms,
  COALESCE(SUM(CASE WHEN LOWER(TRIM(payment_status))='tidak memenuhi syarat' THEN raw_gmv ELSE 0 END),0) AS tms_raw,
  COALESCE(SUM(CASE WHEN LOWER(TRIM(payment_status))<>'tidak memenuhi syarat' THEN gmv ELSE 0 END),0) AS valid_gmv,
  COALESCE(SUM(attribution='slot'),0) AS slot_orders,
  COALESCE(SUM(source='live' AND attributed_host_id IS NULL),0) AS unknown_orders,
  COALESCE(SUM(source<>'live'),0) AS non_live,
  COALESCE(SUM(attribution='backup'),0) AS backup_orders`;
const dimensions: Dimension[] = ['host','studio','product','hour','day','host_hour','attribution','source'];
const metrics = (r?:RowDataPacket):Metrics => ({orders:Number(r?.orders||0),tms:Number(r?.tms||0),tmsRaw:Number(r?.tms_raw||0),validGmv:Number(r?.valid_gmv||0),slotOrders:Number(r?.slot_orders||0),unknown:Number(r?.unknown_orders||0),backupOrders:Number(r?.backup_orders||0),nonLive:Number(r?.non_live||0)});
export function previousMonth(month:string) {
  const [y,m]=month.split('-').map(Number);
  return m===1?String(y-1)+'-12':String(y)+'-'+String(m-1).padStart(2,'0');
}
export function buildAnalyticsQuery(f:AnalyticsFilters,now=Date.now()) {
  const {cte,params,filter}=buildOrderQuery({...f,mode:'all',search:'',date:'',page:1,size:25},now);
  const base=cte+`, scoped AS (
    SELECT attributed.*, FLOOR(MOD(order_at+25200000,86400000)/3600000) AS hour_wib FROM attributed${filter}
  )`;
  // All dimensions use the same all-order population, not the paginated TMS list.
  const breakdown=base+`, expanded AS (
    SELECT scoped.*, d.dim,
      CONVERT((CASE d.dim WHEN 'host' THEN COALESCE(attributed_host_id,'__unknown__')
        WHEN 'host_hour' THEN COALESCE(attributed_host_id,'__unknown__')
        WHEN 'source' THEN source WHEN 'studio' THEN studio_id WHEN 'product' THEN product_name
        WHEN 'hour' THEN CAST(hour_wib AS CHAR) WHEN 'day' THEN order_date
        ELSE attribution END) USING utf8mb4) COLLATE utf8mb4_bin AS group_key,
      CONVERT((CASE d.dim WHEN 'product' THEN store_name WHEN 'host_hour' THEN CAST(hour_wib AS CHAR) ELSE '' END) USING utf8mb4) COLLATE utf8mb4_bin AS secondary_key,
      CONVERT((CASE d.dim WHEN 'host' THEN COALESCE(attributed_host_name,'Belum dipastikan')
        WHEN 'host_hour' THEN COALESCE(attributed_host_name,'Belum dipastikan')
        WHEN 'source' THEN source WHEN 'studio' THEN COALESCE(studio_name,studio_id) WHEN 'product' THEN product_name
        WHEN 'hour' THEN CAST(hour_wib AS CHAR) WHEN 'day' THEN order_date ELSE attribution END) USING utf8mb4) COLLATE utf8mb4_bin AS group_name
    FROM scoped CROSS JOIN (SELECT 'host' AS dim UNION ALL SELECT 'studio' UNION ALL SELECT 'product'
      UNION ALL SELECT 'hour' UNION ALL SELECT 'day' UNION ALL SELECT 'host_hour' UNION ALL SELECT 'attribution' UNION ALL SELECT 'source') d
    WHERE source='live' OR d.dim NOT IN ('host','host_hour','studio','attribution')
  ), grouped AS (
    SELECT dim, group_key, secondary_key, MAX(group_name COLLATE utf8mb4_bin) AS name, ${metricSql}
    FROM expanded GROUP BY dim, group_key, secondary_key
  ), ranked AS (
    SELECT grouped.*, COUNT(*) OVER(PARTITION BY dim) AS total_groups,
      ROW_NUMBER() OVER(PARTITION BY dim ORDER BY tms DESC,tms_raw DESC,orders DESC,group_key,secondary_key) AS row_num
    FROM grouped
  )
  SELECT * FROM ranked WHERE (dim='product' AND row_num<=20) OR (dim='host_hour' AND row_num<=40) OR dim NOT IN ('product','host_hour')
  ORDER BY dim,row_num`;
  return {params, totals:base+' SELECT '+metricSql+' FROM scoped',breakdown};
}
export async function loadTmsAnalytics(f:AnalyticsFilters) {
  const now=Date.now(), current=buildAnalyticsQuery(f,now);
  const priorMonth=previousMonth(f.month);
  const prior=buildAnalyticsQuery({...f,month:priorMonth},now);
  const conn=await getPool().getConnection();
  try {
    await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conn.query('START TRANSACTION READ ONLY');
    const [t]=await conn.query<RowDataPacket[]>(current.totals,current.params);
    const [p]=await conn.query<RowDataPacket[]>(prior.totals,prior.params);
    const [rows]=await conn.query<RowDataPacket[]>(current.breakdown,current.params);
    await conn.commit();
    const groups=Object.fromEntries(dimensions.map(d=>[d,[]])) as unknown as Record<Dimension,Breakdown[]>;
    for(const r of rows) {
      const dim=r.dim as Dimension;
      groups[dim].push({...metrics(r),key:String(r.group_key),secondary:String(r.secondary_key),name:String(r.name),totalGroups:Number(r.total_groups)});
    }
    const [y,m]=f.month.split('-').map(Number);
    const days=new Date(Date.UTC(y,m,0)).getUTCDate();
    const fill=(dim:'day'|'hour',keys:string[])=>{
      const map=new Map(groups[dim].map(r=>[r.key,r]));
      groups[dim]=keys.map(key=>map.get(key)||{...metrics(),key,secondary:'',name:key,totalGroups:keys.length});
    };
    fill('day',Array.from({length:days},(_,i)=>f.month+'-'+String(i+1).padStart(2,'0')));
    fill('hour',Array.from({length:24},(_,i)=>String(i)));
    return {month:f.month,previousMonth:priorMonth,totals:metrics(t[0]),previous:metrics(p[0]),groups};
  } catch(e) { await conn.rollback(); throw e; } finally {conn.release();}
}

import {buildOrderQuery} from './admin-orders';
import {query,type RowDataPacket} from './db';
export type OrderSummary={gmv:number;ownerGmv:number;actualGmv:number;primaryGmv:number;backupGmv:number;unknownGmv:number;orders:number;unmatchedOrders:number;actualOrders:number};
export async function loadOrderSummary(month:string,hostId?:string):Promise<OrderSummary>{
 const {cte,params}=buildOrderQuery({month,mode:'all',studioId:'',hostId:'',attribution:'',search:'',date:'',page:1,size:1});
 const owner=hostId?'valid_link=1 AND owner_id=?':'valid_link=1';
 const actual=hostId?'attributed_host_id=?':'attributed_host_id IS NOT NULL';
 const [r]=await query<RowDataPacket>(cte+`, valid AS (
 SELECT * FROM attributed WHERE LOWER(TRIM(payment_status))<>'tidak memenuhi syarat'
 ) SELECT COALESCE(SUM(gmv),0) AS total,
 COALESCE(SUM(CASE WHEN ${owner} THEN gmv ELSE 0 END),0) AS owner_gmv,
 COALESCE(SUM(CASE WHEN ${actual} THEN gmv ELSE 0 END),0) AS actual_gmv,
 COALESCE(SUM(CASE WHEN attribution='actual' AND ${actual} THEN gmv ELSE 0 END),0) AS primary_gmv,
 COALESCE(SUM(CASE WHEN attribution='backup' AND ${actual} THEN gmv ELSE 0 END),0) AS backup_gmv,
 COALESCE(SUM(CASE WHEN attributed_host_id IS NULL THEN gmv ELSE 0 END),0) AS unknown_gmv,
 COUNT(*) AS orders, COALESCE(SUM(attributed_host_id IS NULL),0) AS unknown_orders,
 COALESCE(SUM(${actual}),0) AS actual_orders FROM valid`,[...params,...(hostId?Array(5).fill(hostId):[])]);
 const n=(v:unknown)=>Number(v||0);
 // Only own contributions leave the server for a host.
 return {gmv:hostId?0:n(r.total),ownerGmv:n(r.owner_gmv),actualGmv:n(r.actual_gmv),primaryGmv:n(r.primary_gmv),backupGmv:n(r.backup_gmv),unknownGmv:hostId?0:n(r.unknown_gmv),orders:hostId?0:n(r.orders),unmatchedOrders:hostId?0:n(r.unknown_orders),actualOrders:n(r.actual_orders)};
}

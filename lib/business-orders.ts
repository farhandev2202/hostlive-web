import { type ContentScope, isLiveContext } from './content-source';

// Finance ledger is authoritative at order + SKU grain. Old LIVE orders without
// a finance record are retained once; never add both ledgers for the same order.
export const businessOrdersSql = `
 SELECT f.line_key, f.order_id, f.sku_id, f.source,
   COALESCE(t.studio_id,'') AS studio_id,t.session_id,
   f.order_at,f.order_date,FLOOR(MOD(f.order_at+25200000,86400000)/3600000)*60 AS slot_start,
   f.store_name,f.product_name,f.payment_status,f.raw_gmv,
   CASE WHEN f.finance_status='tms' THEN 0 ELSE f.raw_gmv END AS gmv,
   CASE WHEN f.finance_status='paid' THEN COALESCE(f.actual,0) WHEN f.finance_status='pending' THEN f.estimate ELSE 0 END AS commission,
   CASE WHEN f.finance_status='paid' THEN 'actual' WHEN f.finance_status='pending' THEN 'estimated' ELSE 'none' END AS commission_source,
   COALESCE(f.qty,CASE WHEN NOT EXISTS(SELECT 1 FROM affiliate_finance_orders x WHERE x.order_id=f.order_id AND x.line_key<>f.line_key) THEN t.qty END) AS qty,
   COALESCE(f.returned_qty,CASE WHEN NOT EXISTS(SELECT 1 FROM affiliate_finance_orders x WHERE x.order_id=f.order_id AND x.line_key<>f.line_key) THEN t.returned_qty END) AS returned_qty,
   f.imported_at,0 AS legacy
 FROM affiliate_finance_orders f
 LEFT JOIN tiktok_orders t ON f.source='live' AND t.order_id=f.order_id AND t.order_at=f.order_at
 UNION ALL
 SELECT CONCAT('legacy:',t.order_id),t.order_id,'','live',t.studio_id,t.session_id,
   t.order_at,t.order_date,t.slot_start,t.store_name,t.product_name,t.payment_status,t.raw_gmv,
   t.gmv,t.commission,t.commission_source,t.qty,t.returned_qty,t.imported_at,1
 FROM tiktok_orders t
 WHERE NOT EXISTS (SELECT 1 FROM affiliate_finance_orders f WHERE f.order_id=t.order_id)`;
export const liveOrdersSql = "SELECT t.*,CONCAT('legacy:',t.order_id) AS line_key,'' AS sku_id,'live' AS source,1 AS legacy FROM tiktok_orders t";

export function salesPopulation(f:{source?:ContentScope;hostId?:string;studioId?:string;ownerId?:string;actualHostId?:string;sessionId?:string;attribution?:string}) {
  const operational=f.source===undefined||isLiveContext(f);
  return {sql:operational?liveOrdersSql:businessOrdersSql,source:operational?'live':f.source??'all',operational};
}

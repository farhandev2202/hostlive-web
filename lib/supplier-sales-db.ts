import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { periodPlan } from './business-periods';
import { businessOrdersSql } from './business-orders';
import type { ContentScope } from './content-source';
import { summarizeSupplierSales,type StoreDay,type SupplierSalesPeriod } from './supplier-sales';

export async function loadSupplierSales(conn:PoolConnection,kind:SupplierSalesPeriod,month:string,today:string,store?:string,source:ContentScope='all'){
  const plan=periodPlan(kind,month,today);
  if(plan.current.future)throw Error('Periode belum dimulai.');
    const valid="LOWER(TRIM(payment_status)) <> 'tidak memenuhi syarat'";
    const sourceSql=source==='all'?'':' AND source=?';const sourceParams=source==='all'?[]:[source];
    const [rows]=await conn.query<RowDataPacket[]>(`SELECT CONVERT(TRIM(store_name) USING utf8mb4) COLLATE utf8mb4_bin AS store,order_date AS date,
      COUNT(*) AS orders, SUM(NOT(${valid})) AS tms, SUM(${valid}) AS validOrders,
      COALESCE(SUM(CASE WHEN ${valid} THEN gmv ELSE 0 END),0) AS gmv,
      COALESCE(SUM(CASE WHEN ${valid} THEN commission ELSE 0 END),0) AS commission,
      COALESCE(SUM(CASE WHEN ${valid} THEN qty ELSE 0 END),0) AS qty
      FROM (${businessOrdersSql}) t WHERE order_date BETWEEN ? AND ?${sourceSql} GROUP BY store,order_date`,[plan.from,plan.to,...sourceParams]);
    const [masters]=await conn.query<RowDataPacket[]>('SELECT id,name FROM suppliers');
    const days:StoreDay[]=rows.map(r=>({store:String(r.store),date:String(r.date),orders:Number(r.orders),tms:Number(r.tms),validOrders:Number(r.validOrders),gmv:Number(r.gmv),commission:Number(r.commission),qty:Number(r.qty),unknownGmv:0}));
    const report=summarizeSupplierSales(days,masters.map(r=>({id:String(r.id),name:String(r.name)})),kind,month,today,store);
    const [products]=await conn.query<RowDataPacket[]>(`SELECT CONVERT(product_name USING utf8mb4) COLLATE utf8mb4_bin AS product,CONVERT(TRIM(store_name) USING utf8mb4) COLLATE utf8mb4_bin AS store,COUNT(*) AS orders,SUM(gmv) AS gmv,SUM(qty) AS qty
      FROM (${businessOrdersSql}) t WHERE order_date BETWEEN ? AND ?${sourceSql} AND ${valid}${store===undefined?'':' AND BINARY TRIM(store_name)=BINARY ?'}
      GROUP BY product,store ORDER BY gmv DESC,orders DESC,store,product LIMIT 10`,[plan.current.from,plan.current.to,...sourceParams,...(store===undefined?[]:[store])]);
    return {...report,products:products.map(r=>({product:String(r.product),store:String(r.store),orders:Number(r.orders),gmv:Number(r.gmv),qty:Number(r.qty)}))};
}

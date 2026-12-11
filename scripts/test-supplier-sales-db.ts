import assert from 'node:assert/strict';
import { getPool,type RowDataPacket } from '../lib/db';
import { businessOrdersSql } from '../lib/business-orders';
import { loadSupplierSales } from '../lib/supplier-sales-db';
import { jakartaDate,jakartaMonth } from '../lib/time';

async function main(){
  if(process.env.NODE_ENV==='production'||!['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST||'127.0.0.1')||process.env.DB_NAME!=='hostlive')throw Error('Local hostlive database only.');
  const conn=await getPool().getConnection();
  try{
    await conn.query('START TRANSACTION READ ONLY');
    const [months]=await conn.query<RowDataPacket[]>('SELECT MAX(order_date) AS date FROM tiktok_orders');
    const month=months[0].date?String(months[0].date).slice(0,7):jakartaMonth();
    const today = jakartaDate();
    for (const source of ['all', 'live', 'video'] as const) {
      const report = await loadSupplierSales(conn, 'month', month, today, undefined, source);
      const { from, to } = report.plan.current;
      const [raw] = await conn.query<RowDataPacket[]>(`SELECT COUNT(*) AS orders,
        COUNT(DISTINCT BINARY TRIM(store_name)) AS stores,
        COALESCE(SUM(CASE WHEN LOWER(TRIM(payment_status)) <> 'tidak memenuhi syarat' THEN gmv ELSE 0 END),0) AS gmv,
        COALESCE(SUM(CASE WHEN LOWER(TRIM(payment_status)) <> 'tidak memenuhi syarat' THEN commission ELSE 0 END),0) AS commission
        FROM (${businessOrdersSql}) orders
        WHERE order_date BETWEEN ? AND ? AND (? = 'all' OR source = ?)`, [from, to, source, source]);
      assert.equal(report.current.orders, Number(raw[0].orders), source);
      assert.equal(report.current.gmv, Number(raw[0].gmv), source);
      assert.equal(report.current.commission, Number(raw[0].commission), source);
      assert.equal(report.rankedCount, Number(raw[0].stores), source);
      assert.equal(report.stores.reduce((total, store) => total + store.current.gmv, 0), report.current.gmv);
      assert.equal(report.trend.reduce((total, item) => total + item.gmv, 0), report.current.gmv);
      const top = report.stores.find((store) => store.current.hasData && store.name);
      if (top) {
        const selected = await loadSupplierSales(conn, 'month', month, today, top.name, source);
        assert.equal(selected.trend.reduce((total, item) => total + item.gmv, 0), top.current.gmv);
        assert.ok(selected.products.every((item) => item.store === top.name));
      }
      console.log(JSON.stringify({ check: 'PASS', month, source, orders: report.current.orders }));
    }
    await conn.commit();
  }finally{await conn.rollback();conn.release()}
}
main().catch(e=>{console.error('Supplier sales test failed:',e instanceof Error?e.message:'Unknown error');process.exitCode=1}).finally(()=>getPool().end());

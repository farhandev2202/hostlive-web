import { createHash } from 'node:crypto';
import type { PoolConnection } from 'mysql2/promise';
import { execute,query,type RowDataPacket } from './db';

export type FinanceOrder = { key:string; orderId:string; skuId:string; contentId:string; source:'live'|'video'|'showcase'|'other'; affiliate:string; store:string; product:string; paymentStatus:string; status:'paid'|'pending'|'tms'|'review'; orderDate:string; orderAt:number; settledDate:string|null; settledAt:number|null; estimate:number; actual:number|null; rawGmv:number; qty?:number|null; returnedQty?:number|null };
export const financeDdl = [
`CREATE TABLE IF NOT EXISTS affiliate_finance_orders (
 line_key CHAR(64) PRIMARY KEY, order_id VARCHAR(64) NOT NULL, sku_id VARCHAR(64) NOT NULL,
 content_id VARCHAR(100) NOT NULL, source ENUM('live','video','showcase','other') NOT NULL,
 affiliate VARCHAR(160) NOT NULL, store_name VARCHAR(120) NOT NULL, product_name VARCHAR(255) NOT NULL,
 payment_status VARCHAR(64) NOT NULL, finance_status ENUM('paid','pending','tms','review') NOT NULL,
 order_date CHAR(10) NOT NULL, order_at BIGINT NOT NULL, settled_date CHAR(10) NULL, settled_at BIGINT NULL,
 estimate BIGINT NOT NULL, actual BIGINT NULL, raw_gmv BIGINT NOT NULL, imported_at BIGINT NOT NULL,
 qty INT NULL, returned_qty INT NULL,
 KEY idx_fin_order_date(order_date), KEY idx_fin_settled(settled_date), KEY idx_fin_order(order_id)
) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS affiliate_withdrawals (
 id CHAR(36) PRIMARY KEY, reference_no VARCHAR(120) NOT NULL UNIQUE, requested_date CHAR(10) NOT NULL,
 received_date CHAR(10) NULL, amount BIGINT NOT NULL, fee BIGINT NOT NULL, destination VARCHAR(120) NOT NULL,
 status ENUM('pending','received','failed') NOT NULL, note VARCHAR(500) NOT NULL,
 actor_id VARCHAR(64) NOT NULL, actor_name VARCHAR(60) NOT NULL, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
 KEY idx_fin_withdraw_date(requested_date), KEY idx_fin_received(received_date)
) ENGINE=InnoDB`,
`CREATE TABLE IF NOT EXISTS affiliate_opening_balance (
 id TINYINT PRIMARY KEY, start_date CHAR(10) NOT NULL, amount BIGINT NOT NULL, updated_at BIGINT NOT NULL
) ENGINE=InnoDB`];
let ready:Promise<void>|undefined;
export function ensureFinanceTables(){
 if(!ready)ready=(async()=>{
  for(const sql of financeDdl)await execute(sql);
  const rows=await query<RowDataPacket>("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='affiliate_finance_orders' AND COLUMN_NAME='settled_at'");
  if(!rows.length){try{await execute('ALTER TABLE affiliate_finance_orders ADD COLUMN settled_at BIGINT NULL AFTER settled_date');}catch(e){if((e as {code?:string}).code!=='ER_DUP_FIELDNAME')throw e;}}
  for(const col of ['qty','returned_qty'] as const){const found=await query<RowDataPacket>("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='affiliate_finance_orders' AND COLUMN_NAME=?",[col]);if(!found.length){try{await execute('ALTER TABLE affiliate_finance_orders ADD COLUMN '+col+' INT NULL')}catch(e){if((e as {code?:string}).code!=='ER_DUP_FIELDNAME')throw e}}}
 })().catch(e=>{ready=undefined;throw e;});
 return ready;
}
export function financeKey(orderId:string,skuId:string){return createHash('sha256').update(JSON.stringify([orderId,skuId])).digest('hex');}
export function financeStatus(status:string,actual:number|null,settled:string|null):FinanceOrder['status']{
 const s=status.trim().toLowerCase();
 if(s==='tidak memenuhi syarat')return 'tms';
 if(s==='sudah dibayar')return actual!==null&&settled?'paid':'review';
 if(['awaitingpayment','dalam proses','belum dibayar'].includes(s))return 'pending';
 return 'review';
}
export async function upsertFinanceOrders(conn:PoolConnection,rows:FinanceOrder[],now:number){
 for(let i=0;i<rows.length;i+=200){
 const batch=rows.slice(i,i+200);
 await conn.query(`INSERT INTO affiliate_finance_orders
 (line_key,order_id,sku_id,content_id,source,affiliate,store_name,product_name,payment_status,finance_status,order_date,order_at,settled_date,settled_at,estimate,actual,raw_gmv,imported_at,qty,returned_qty)
 VALUES ${batch.map(()=>'(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').join(',')}
 ON DUPLICATE KEY UPDATE content_id=VALUES(content_id),source=VALUES(source),affiliate=VALUES(affiliate),store_name=VALUES(store_name),product_name=VALUES(product_name),payment_status=VALUES(payment_status),finance_status=VALUES(finance_status),order_date=VALUES(order_date),order_at=VALUES(order_at),settled_date=VALUES(settled_date),settled_at=VALUES(settled_at),estimate=VALUES(estimate),actual=VALUES(actual),raw_gmv=VALUES(raw_gmv),imported_at=VALUES(imported_at),qty=COALESCE(VALUES(qty),qty),returned_qty=COALESCE(VALUES(returned_qty),returned_qty)`,
 batch.flatMap(o=>[o.key,o.orderId,o.skuId,o.contentId,o.source,o.affiliate,o.store,o.product,o.paymentStatus,o.status,o.orderDate,o.orderAt,o.settledDate,o.settledAt,o.estimate,o.actual,o.rawGmv,now,o.qty??null,o.returnedQty??null]));
 }
}

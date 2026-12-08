import {execute} from './db';
import type {PoolConnection,RowDataPacket} from 'mysql2/promise';
import {mapPositionAnchor} from './asset-finance-db';
import {calculatePosition,type PositionAnchor} from './financial-position';
import {cashTotals,directionFor,cashKinds,type CashKind,type CashMovement,type CashAnchor} from './cashbook';
export const cashbookSchema=`CREATE TABLE IF NOT EXISTS cashbook_entries (
 id CHAR(36) PRIMARY KEY, entry_date CHAR(10) NOT NULL, kind VARCHAR(32) NOT NULL,
 amount BIGINT NOT NULL, description VARCHAR(300) NOT NULL, asset_id CHAR(36) NULL UNIQUE,
 created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
 KEY idx_cashbook_date(entry_date),
 CONSTRAINT fk_cashbook_asset FOREIGN KEY(asset_id) REFERENCES fixed_assets(id) ON DELETE RESTRICT,
 CONSTRAINT chk_cashbook_amount CHECK(amount BETWEEN 1 AND 1000000000000)
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`;
export async function ensureCashbook(){await execute(cashbookSchema)}
const union=`SELECT id,received_date AS entry_date,'withdrawal' AS source,'in' AS direction,CAST(amount-fee AS CHAR) AS amount,CONCAT('Pencairan TikTok — ',reference_no) AS description,'withdrawal' AS kind,NULL AS updated_at FROM affiliate_withdrawals WHERE status='received'
 UNION ALL SELECT id,expense_date,'expense','out',CAST(amount AS CHAR),description,'expense',NULL FROM operating_expenses
 UNION ALL SELECT id,entry_date,IF(asset_id IS NULL,'manual','asset'),IF(kind IN ('repayment','draw','otherOut','assetPurchase'),'out','in'),CAST(amount AS CHAR),description,kind,updated_at FROM cashbook_entries`;
export async function positionAnchorFor(conn:PoolConnection,date:string):Promise<PositionAnchor|null>{
 const [rows]=await conn.query<RowDataPacket[]>('SELECT * FROM balance_sheet_snapshots WHERE snapshot_date<=? ORDER BY snapshot_date DESC LIMIT 1',[date]);
 if(!rows.length)return null;
 return mapPositionAnchor(rows[0]);
}
export async function cashPosition(conn:PoolConnection,date:string){
 const base=await positionAnchorFor(conn,date);
 const anchor=base?{date:base.date,amount:String(base.cashBank)}:null;
 const lower=anchor?'entry_date>? AND ':'';
 const [rows]=await conn.query<RowDataPacket[]>(`SELECT CAST(COALESCE(SUM(CASE WHEN direction='in' THEN CAST(amount AS DECIMAL(30,0)) ELSE -CAST(amount AS DECIMAL(30,0)) END),0) AS CHAR) AS net FROM (${union}) flows WHERE ${lower}entry_date<=?`,anchor?[anchor.date,date]:[date]);
 return {anchor,estimated:(BigInt(anchor?.amount??'0')+BigInt(rows[0].net)).toString()};
}
export async function loadPosition(conn:PoolConnection,date:string,tiktok:string|null,fixedAssets:string){
 const base=await positionAnchorFor(conn,date);
 const cash=await cashPosition(conn,date);
 const lower=base?'entry_date>? AND ':'';
 const [rows]=await conn.query<RowDataPacket[]>(`SELECT CAST(COALESCE(SUM(CASE WHEN kind='loan' THEN amount ELSE -amount END),0) AS CHAR) AS delta FROM cashbook_entries WHERE asset_id IS NULL AND kind IN ('loan','repayment') AND ${lower}entry_date<=?`,base?[base.date,date]:[date]);
 const change=String(rows[0].delta);
 return {base,position:calculatePosition(base,cash.estimated,tiktok,fixedAssets,change)};
}
export async function loadCashbook(conn:PoolConnection,from:string,to:string){
 const [rows]=await conn.query<RowDataPacket[]>(`SELECT * FROM (${union}) flows WHERE entry_date BETWEEN ? AND ? ORDER BY entry_date DESC,source,id`,[from,to]);
 const movements:CashMovement[]=rows.map(r=>({id:String(r.id),date:String(r.entry_date),direction:r.direction,amount:String(r.amount),description:String(r.description),source:r.source,kind:String(r.kind),updatedAt:r.updated_at===null?null:Number(r.updated_at)}));
 return {from,to,movements,totals:cashTotals(movements),...(await cashPosition(conn,to))};
}
export async function syncAssetPayment(conn:PoolConnection,assetId:string,asset:{name:string;cost:number;acquiredDate:string},paid:boolean,now:number){
 if(!paid){await conn.execute('DELETE FROM cashbook_entries WHERE asset_id=?',[assetId]);return}
 await conn.execute("INSERT INTO cashbook_entries(id,entry_date,kind,amount,description,asset_id,created_at,updated_at) VALUES(?,?,'assetPurchase',?,?,?,?,?) ON DUPLICATE KEY UPDATE entry_date=VALUES(entry_date),amount=VALUES(amount),description=VALUES(description),updated_at=VALUES(updated_at)",[assetId,asset.acquiredDate,asset.cost,('Beli aset — '+asset.name).slice(0,300),assetId,now,now]);
}

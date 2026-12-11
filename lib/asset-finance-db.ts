import {execute,query} from './db';
import {loadTikTokBalance,loadPendingCommission} from './tiktok-balance-db';
import type {PoolConnection,RowDataPacket} from 'mysql2/promise';
import {parsePosition,type PositionAnchor} from './financial-position';
import {assetTotals,calculateBalance,parseAsset,parseBalance,balanceKeys,type AssetRecord,type BalanceRecord} from './asset-finance';

export const assetSchema=[
 `CREATE TABLE IF NOT EXISTS fixed_assets (
 id CHAR(36) PRIMARY KEY, name VARCHAR(120) NOT NULL, category VARCHAR(32) NOT NULL, location VARCHAR(120) NOT NULL,
 supplier_sample_id CHAR(36) NULL UNIQUE,
 acquired_date CHAR(10) NOT NULL, quantity INT UNSIGNED NOT NULL, cost BIGINT NOT NULL, residual BIGINT NOT NULL,
 life_months SMALLINT UNSIGNED NOT NULL, disposed_date CHAR(10) NULL, note VARCHAR(500) NOT NULL,
 created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL,
 KEY idx_fixed_assets_date(acquired_date,disposed_date),
 CONSTRAINT chk_fixed_asset_cost CHECK(cost BETWEEN 1 AND 1000000000000 AND residual BETWEEN 0 AND cost AND quantity BETWEEN 1 AND 100000 AND life_months<=600),
 CONSTRAINT chk_fixed_asset_date CHECK(disposed_date IS NULL OR disposed_date>=acquired_date)
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
 `CREATE TABLE IF NOT EXISTS balance_sheet_snapshots (
 snapshot_date CHAR(10) PRIMARY KEY, balances_json JSON NOT NULL, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`
];
export async function ensureAssetFinanceTables(){for(const sql of assetSchema)await execute(sql);
 const rows=await query<RowDataPacket>("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='fixed_assets' AND COLUMN_NAME='supplier_sample_id'");
 if(!rows.length)await execute('ALTER TABLE fixed_assets ADD COLUMN supplier_sample_id CHAR(36) NULL UNIQUE');
}
export function mapAsset(r:RowDataPacket):AssetRecord & {sampleId:string|null}{
 const a=parseAsset({name:r.name,category:r.category,location:r.location,acquiredDate:r.acquired_date,quantity:Number(r.quantity),cost:Number(r.cost),residual:Number(r.residual),lifeMonths:Number(r.life_months),disposedDate:r.disposed_date,note:r.note},'2099-12-31');
 if(!a)throw Error('Invalid stored asset');
 return {...a,id:String(r.id),updatedAt:Number(r.updated_at),sampleId:r.supplier_sample_id??null};
}
export function snapshotJson(r:RowDataPacket):Record<string,unknown>{
 const raw=typeof r.balances_json==='string'?JSON.parse(r.balances_json):r.balances_json;
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid balance snapshot');
 return raw;
}
export function mapPositionAnchor(r:RowDataPacket):PositionAnchor{
 const raw=snapshotJson(r),date=String(r.snapshot_date);
 if(raw.position!==undefined){
  if(!raw.position||typeof raw.position!=='object'||Array.isArray(raw.position))throw Error('Invalid position anchor');
  const p=parsePosition({...raw.position,date},'2099-12-31');
  if(!p)throw Error('Invalid position anchor');
  return {...p,updatedAt:Number(r.updated_at),legacy:false};
 }
 const b=mapBalance(r);
 return {date,cashBank:b.cash+b.bank,debt:b.shortDebt+b.longDebt,otherAssets:b.receivables+b.otherCurrent+b.otherNonCurrent,note:b.note,updatedAt:b.updatedAt,legacy:true};
}
export function mapBalance(r:RowDataPacket):BalanceRecord{
 const raw=snapshotJson(r);
 const b=parseBalance({...raw,date:String(r.snapshot_date)},'2099-12-31');
 if(!b)throw Error('Invalid stored balance');
 return {...b,updatedAt:Number(r.updated_at)};
}
export async function loadAssetFinance(conn:PoolConnection,date:string){
 const [rows]=await conn.query<RowDataPacket[]>('SELECT * FROM fixed_assets WHERE acquired_date<=? ORDER BY acquired_date DESC,name,id',[date]);
 const assets=rows.map(mapAsset),totals=assetTotals(assets,date);
 const [snapshots]=await conn.query<RowDataPacket[]>('SELECT * FROM balance_sheet_snapshots WHERE snapshot_date=?',[date]);
 const exactAnchor=snapshots.length?mapPositionAnchor(snapshots[0]):null;
 const balance=exactAnchor?.legacy?mapBalance(snapshots[0]):null;
 const [dates]=await conn.query<RowDataPacket[]>('SELECT snapshot_date FROM balance_sheet_snapshots ORDER BY snapshot_date DESC LIMIT 120');
 const tiktok=await loadTikTokBalance(conn,date);
 const pendingCommission=await loadPendingCommission(conn,date);
 return {date,assets,totals,balance,exactAnchor,report:balance?calculateBalance(balance,totals.bookValue):null,snapshotDates:dates.map(r=>String(r.snapshot_date)),pendingCommission,tiktokDetails:tiktok,tiktokEstimate:tiktok?.estimate??null,tiktokAssumedOpening:tiktok?.assumedOpening??false};
}
export function balanceJson(b:BalanceRecord|Omit<BalanceRecord,'updatedAt'>){
 return JSON.stringify({...Object.fromEntries(balanceKeys.map(k=>[k,b[k]])),note:b.note});
}

import {getPool,query,type RowDataPacket} from '../lib/db';
import {ensureAssetFinanceTables} from '../lib/asset-finance-db';
import {ensureCashbook} from '../lib/cashbook-db';
async function main(){
 if(process.env.NODE_ENV==='production'||!['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST||'127.0.0.1')||process.env.DB_NAME!=='hostlive')throw Error('Local hostlive only.');
 const [db]=await query<RowDataPacket>('SELECT DATABASE() AS db,VERSION() AS version');if(db.db!=='hostlive'||!String(db.version).startsWith('8.'))throw Error('Unexpected database.');
 await ensureAssetFinanceTables();await ensureCashbook();
 const [r]=await query<RowDataPacket>("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('fixed_assets','balance_sheet_snapshots','cashbook_entries')");
 if(Number(r.n)!==3)throw Error('Migration verification failed.');
 console.log('PASS: three additive finance tables ready. No business rows inserted.');
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Migration failed');process.exitCode=1}).finally(()=>getPool().end());

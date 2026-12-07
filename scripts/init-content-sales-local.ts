import { getPool,query,type RowDataPacket } from '../lib/db';
import { ensureFinanceTables } from '../lib/finance-import';
async function main(){
 if(process.env.NODE_ENV==='production'||!['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST||'127.0.0.1')||process.env.DB_NAME!=='hostlive')throw Error('Local hostlive database only.');
 const [db]=await query<RowDataPacket>('SELECT DATABASE() AS db');if(db.db!=='hostlive')throw Error('Unexpected database.');
 await ensureFinanceTables();
 const cols=await query<RowDataPacket>("SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='affiliate_finance_orders' AND COLUMN_NAME IN ('qty','returned_qty')");
 if(cols.length!==2)throw Error('Schema incomplete');
 console.log('Verified finance quantity columns (nullable).');
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Initialization failed');process.exitCode=1}).finally(()=>getPool().end());

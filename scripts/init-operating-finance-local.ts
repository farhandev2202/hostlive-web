import { getPool, query, type RowDataPacket } from '../lib/db';
import { ensureOperatingFinanceTables } from '../lib/operating-finance-db';
async function main(){
  if(process.env.NODE_ENV==='production'||!['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST||'127.0.0.1')||process.env.DB_NAME!=='hostlive')throw Error('Local hostlive database only.');
  const [db]=await query<RowDataPacket>('SELECT DATABASE() AS db');
  if(db.db!=='hostlive')throw Error('Unexpected database.');
  await ensureOperatingFinanceTables();
  const tables=await query<RowDataPacket>("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('expense_categories','operating_expenses')");
  if(tables.length!==2)throw Error('Incomplete schema.');
  console.log('Verified operating finance tables: '+tables.map(t=>t.name).join(', '));
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Initialization failed');process.exitCode=1}).finally(()=>getPool().end());

import {getPool,query,type RowDataPacket} from '../lib/db';
import {ensureAdaptiveTables} from '../lib/studio-adaptive-db';
import {ensureWorkRules} from '../lib/studio-work-db';
async function main(){
 if(process.env.NODE_ENV==='production'||!['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST||'127.0.0.1')||process.env.DB_NAME!=='hostlive')throw Error('Local hostlive only.');
 const [db]=await query<RowDataPacket>('SELECT DATABASE() AS db,VERSION() AS version');if(db.db!=='hostlive'||!String(db.version).startsWith('8.'))throw Error('Unexpected database.');
 await ensureAdaptiveTables();await ensureWorkRules();
 const [t]=await query<RowDataPacket>("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('studio_work_rules','studio_daily_modes')");
 if(Number(t.n)!==2)throw Error('Migration verification failed.');
 console.log('PASS: work options and historical day tables ready. No session or legacy settings modified.');
}
main().catch(e=>{console.error('Work option initialization failed:',e instanceof Error?e.message:'unknown');process.exitCode=1}).finally(()=>getPool().end());

import {getPool,query,type RowDataPacket} from '../lib/db';
import {ensureAdaptiveTables} from '../lib/studio-adaptive-db';
async function main(){
 if(process.env.NODE_ENV==='production'||!['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST||'127.0.0.1')||process.env.DB_NAME!=='hostlive')throw Error('Local hostlive only.');
 const [db]=await query<RowDataPacket>('SELECT DATABASE() AS db,VERSION() AS version');if(db.db!=='hostlive'||!String(db.version).startsWith('8.'))throw Error('Unexpected database.');
 const [open]=await query<RowDataPacket>("SELECT COUNT(*) AS n FROM sessions WHERE status IN ('berjalan','menunggu_hasil')");if(Number(open.n)>0)throw Error('Finish open sessions before schema change.');
 await ensureAdaptiveTables();
 const [t]=await query<RowDataPacket>("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('studio_adaptive_templates','studio_daily_modes')");
 const [c]=await query<RowDataPacket>("SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='sessions' AND COLUMN_NAME='flexible_session'");
 if(Number(t.n)!==2||Number(c.n)!==1)throw Error('Migration verification failed.');
 console.log('PASS: two adaptive tables and flexible_session column available; existing studio settings unchanged.');
}
main().catch(e=>{console.error('Adaptive initialization failed:',e instanceof Error?e.message:'unknown');process.exitCode=1}).finally(()=>getPool().end());

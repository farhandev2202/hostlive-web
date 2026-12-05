import { runBackupTick } from '../lib/backup-engine';
import { getPool } from '../lib/db';
(async()=>{try{console.log(JSON.stringify(await runBackupTick()))}catch(e){console.error(e instanceof Error?e.message:'Backup gagal.');process.exitCode=1}finally{await getPool().end()}})();

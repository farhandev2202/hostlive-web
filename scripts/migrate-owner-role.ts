/** Owner role: check by default; apply only after a verified local encrypted backup. */
import { getPool, query, execute, type RowDataPacket } from '../lib/db';
import { makeBackup, verifyArchive } from '../lib/backup-engine';
import { archivePath, readConfig, withBackupLock } from '../lib/backup-store';
const target = "enum('host','admin','owner')";
async function main() {
 const db = process.env.DB_NAME;
 if (!db || !/^[a-zA-Z0-9_]{1,48}$/.test(db)) throw Error('Set DB_NAME explicitly.');
 const [identity] = await query<RowDataPacket>('SELECT DATABASE() AS db');
 if (identity.db !== db) throw Error('Unexpected database.');
 const [col] = await query<RowDataPacket>("SHOW COLUMNS FROM hosts LIKE 'role'");
 if (!col) throw Error('Role column missing.');
 console.log('Role schema:', col.Type);
 if (col.Type === target) { console.log('Owner role schema already active.'); return; }
 if (col.Type !== "enum('host','admin')") throw Error('Unexpected role column; review manually.');
 if (!process.argv.includes('--apply')) return;
 if (process.env.HOSTLIVE_MAINTENANCE !== '1' || process.env.HOSTLIVE_CONFIRM_DB !== db) throw Error('Explicit maintenance and database confirmation required.');
 const [open] = await query<RowDataPacket>("SELECT COUNT(*) AS n FROM sessions WHERE status IN ('berjalan','menunggu_hasil')");
 if (Number(open.n)>0) throw Error('Finish open live sessions first.');
 await withBackupLock(async()=>{
  const config=await readConfig();
  const entry=await makeBackup('manual',{...config,drive:false});
  await verifyArchive(archivePath(entry.id),entry);
  console.log('Verified encrypted local backup:',entry.id);
  await execute("ALTER TABLE hosts MODIFY COLUMN role ENUM('host','admin','owner') NOT NULL DEFAULT 'host'");
  const [after]=await query<RowDataPacket>("SHOW COLUMNS FROM hosts LIKE 'role'");
  if(after.Type!==target)throw Error('Schema verification failed.');
  console.log('Owner role schema activated:',after.Type);
 });
}
main().catch(e=>{console.error('Owner migration stopped:',e instanceof Error?e.message:'unknown error');process.exitCode=1}).finally(()=>getPool().end());

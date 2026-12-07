/** Check by default; apply only in maintenance after verifying a local encrypted backup. */
import { getPool, query, execute, type RowDataPacket } from '../lib/db';
import { makeBackup, verifyArchive } from '../lib/backup-engine';
import { archivePath, readConfig, withBackupLock } from '../lib/backup-store';

const target = "enum('host','admin')";
const legacy = "enum('host','admin','owner')";

async function main() {
  const db = process.env.DB_NAME;
  if (!db || !/^[a-zA-Z0-9_]{1,48}$/.test(db)) throw Error('Set DB_NAME explicitly.');
  const [identity] = await query<RowDataPacket>('SELECT DATABASE() AS db');
  if (identity?.db !== db) throw Error('Unexpected database.');
  const [column] = await query<RowDataPacket>("SHOW COLUMNS FROM hosts LIKE 'role'");
  if (!column || ![target, legacy].includes(column.Type)) throw Error('Unexpected role schema; review manually.');
  const counts = await query<RowDataPacket>('SELECT role, COUNT(*) AS count FROM hosts GROUP BY role');
  const [open] = await query<RowDataPacket>("SELECT COUNT(*) AS n FROM sessions WHERE status IN ('berjalan','menunggu_hasil')");
  console.log(JSON.stringify({mode: process.argv.includes('--apply') ? 'apply' : 'check', database: db, local: ['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST || '127.0.0.1'), roleSchema: column.Type, counts: counts.map(r => ({role:r.role,count:Number(r.count)})), openSessions: Number(open.n)}));
  if (column.Type === target || !process.argv.includes('--apply')) return;
  if (process.env.HOSTLIVE_MAINTENANCE !== '1' || process.env.HOSTLIVE_CONFIRM_DB !== db) throw Error('Explicit maintenance and database confirmation required.');
  if (Number(open.n) > 0) throw Error('Finish open live sessions first.');
  const [admin] = await query<RowDataPacket>("SELECT COUNT(*) AS n FROM hosts WHERE active=1 AND archived=0 AND role IN ('admin','owner')");
  if (!Number(admin.n)) throw Error('No active administrator would remain.');

  await withBackupLock(async () => {
    const config = await readConfig();
    const entry = await makeBackup('manual', {...config, drive:false});
    await verifyArchive(archivePath(entry.id), entry);
    console.log('Verified encrypted local backup:', entry.id);
    const conn = await getPool().getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute("DELETE a FROM auth_sessions a JOIN hosts h ON h.id=a.host_id WHERE h.role='owner'");
      await conn.execute("DELETE c FROM login_challenges c JOIN hosts h ON h.id=c.host_id WHERE h.role='owner'");
      await conn.execute("INSERT INTO audit_log (at,actor_id,actor_name,action,entity_type,entity_id,summary,before_json,after_json) SELECT ?, 'migration', 'System migration', 'host.roleMigration', 'host', id, 'Role migrated to Admin', JSON_OBJECT('role','owner'), JSON_OBJECT('role','admin') FROM hosts WHERE role='owner'", [Date.now()]);
      const [result] = await conn.execute<import('mysql2/promise').ResultSetHeader>("UPDATE hosts SET role='admin', updated_at=? WHERE role='owner'", [Date.now()]);
      await conn.commit();
      console.log('Accounts converted without deletion:', result.affectedRows);
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally { conn.release(); }

    // MySQL DDL implicitly commits; this is safe to retry if narrowing fails.
    await execute("ALTER TABLE hosts MODIFY COLUMN role ENUM('host','admin') NOT NULL DEFAULT 'host'");
    const [after] = await query<RowDataPacket>("SHOW COLUMNS FROM hosts LIKE 'role'");
    if (after.Type !== target) throw Error('Schema verification failed.');
    console.log('Verified role schema:', after.Type);
  });
}
main().catch(e => { console.error('Account role migration stopped:', e instanceof Error ? e.message : 'unknown error'); process.exitCode = 1; }).finally(() => getPool().end());

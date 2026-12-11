/** Default is read-only. Apply requires maintenance and a fresh verified backup. */
import {getPool,query,execute,type RowDataPacket} from '../lib/db';
import {ensureStudioConfig} from '../lib/studio-config-db';
import {ensureTiktokOrdersTable} from '../lib/tiktok-import';
import {ensureFinanceTables} from '../lib/finance-import';
import {ensureHostCenterTables} from '../lib/host-center-db';
import {ensureSupplierTables} from '../lib/supplier-db';
import {ensureMonthReportTable} from '../lib/month-report-db';
import {ensureOperatingFinanceTables} from '../lib/operating-finance-db';
import {ensureTelegramTables} from '../lib/telegram-db';
import {ensureAdaptiveTables} from '../lib/studio-adaptive-db';
import {ensureWorkRules} from '../lib/studio-work-db';
import {ensureAssetFinanceTables} from '../lib/asset-finance-db';
import {ensureCashbook} from '../lib/cashbook-db';
import {makeBackup,verifyArchive} from '../lib/backup-engine';
import {readConfig,withBackupLock,archivePath} from '../lib/backup-store';
import path from 'node:path';
import { checkSchemaReadiness } from '../lib/schema-readiness';
const VERSION='2026-12-11-bank-and-sample-assets-v13';
async function main(){
 const db=process.env.DB_NAME;
 if(!db||!/^[a-zA-Z0-9_]{1,48}$/.test(db))throw Error('Set DB_NAME explicitly.');
 const [identity]=await query<RowDataPacket>('SELECT DATABASE() AS db');
 if(identity.db!==db)throw Error('Unexpected database.');
 const tables=await query<RowDataPacket>("SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()");
 for(const t of ['hosts','studios','sessions','auth_sessions','audit_log'])if(!tables.some(r=>r.name===t&&r.engine==='InnoDB'))throw Error('Missing core table '+t+'. Initialize or recover the database separately.');
 const [open]=await query<RowDataPacket>("SELECT COUNT(*) AS n FROM sessions WHERE status IN ('berjalan','menunggu_hasil')");
 const cols=await query<RowDataPacket>("SELECT TABLE_NAME AS tbl,COLUMN_NAME AS col FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()");
 const required=[['hosts','archived'],['hosts','totp_secret'],['hosts','totp_enabled_at'],['hosts','totp_recovery_json'],['auth_sessions','last_seen_at']];
 for(const [tbl,col] of required)if(!cols.some(r=>r.tbl===tbl&&r.col===col))throw Error('Legacy core migration required: '+tbl+'.'+col);
 console.log(JSON.stringify({mode:process.argv.includes('--apply')?'apply':'check',database:db,version:VERSION,tables:tables.length,openSessions:Number(open.n)}));
 if(!process.argv.includes('--apply')){
  const missing=await checkSchemaReadiness();
  console.log(JSON.stringify({ready:missing.length===0,missing}));
  return;
 }
 if(process.env.HOSTLIVE_MAINTENANCE!=='1'||process.env.HOSTLIVE_CONFIRM_DB!==db)throw Error('Explicit maintenance and database confirmation required.');
 if(Number(open.n)>0)throw Error('Finish open sessions first.');
 if(process.env.NODE_ENV==='production'&&(!process.env.BACKUP_DIR||!path.isAbsolute(process.env.BACKUP_DIR)))throw Error('Production requires persistent absolute BACKUP_DIR.');
 await withBackupLock(async()=>{
  const c=await readConfig();const e=await makeBackup('manual',c);await verifyArchive(archivePath(e.id),e);
  if(c.drive&&!e.cloudId)throw Error('Configured Drive backup failed; migration stopped.');
  console.log('Verified backup: '+e.id);
  // Additive, idempotent migrations only. MySQL DDL is not transactional.
  await ensureStudioConfig();await ensureTiktokOrdersTable();
  const actualSession=await query<RowDataPacket>("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tiktok_orders' AND COLUMN_NAME='actual_session_id'");
  if(!actualSession.length)await execute("ALTER TABLE tiktok_orders ADD COLUMN actual_session_id VARCHAR(64) NULL AFTER session_id, ADD COLUMN actual_host_id VARCHAR(64) NULL AFTER actual_session_id");
  await ensureFinanceTables();await ensureHostCenterTables();await ensureSupplierTables();
  await ensureMonthReportTable();await ensureOperatingFinanceTables();await ensureTelegramTables();await ensureAdaptiveTables();await ensureWorkRules();await ensureAssetFinanceTables();await ensureCashbook();
  const missing=await checkSchemaReadiness();
  if(missing.length)throw Error('Schema prerequisites missing: '+missing.join(', '));
  await execute("CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(120) PRIMARY KEY,applied_at BIGINT NOT NULL,backup_id VARCHAR(80) NOT NULL) ENGINE=InnoDB");
  await execute('INSERT IGNORE INTO schema_migrations(version,applied_at,backup_id) VALUES (?,?,?)',[VERSION,Date.now(),e.id]);
  console.log('Migration recorded: '+VERSION);
 });
}
main().catch(e=>{console.error('Migration stopped:',e instanceof Error?e.message:'unknown error');process.exitCode=1}).finally(()=>getPool().end());

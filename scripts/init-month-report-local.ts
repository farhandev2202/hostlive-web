import { getPool, query, type RowDataPacket } from '../lib/db';
import { ensureMonthReportTable } from '../lib/month-report-db';
import { isValidMonth } from '../lib/time';
import assert from 'node:assert/strict';

async function main() {
  if (process.env.NODE_ENV === 'production' || !['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST || '127.0.0.1') || process.env.DB_NAME !== 'hostlive')
    throw Error('Local hostlive database only. Use the maintenance migration for production.');
  const [identity] = await query<RowDataPacket>('SELECT DATABASE() AS db');
  assert.equal(identity.db,'hostlive');
  const month = process.argv[2];
  if (!isValidMonth(month ?? '')) throw Error('Pass a valid month (YYYY-MM).');
  if (process.argv.includes('--apply')) await ensureMonthReportTable();
  // Same query used by PATCH /api/sessions/[id] before saving results.
  const locked = await query<RowDataPacket>("SELECT month FROM month_report_status WHERE month=? AND status='final'",[month]);
  console.log(JSON.stringify({check:'PASS',month,finalized:locked.length>0}));
}
main().catch(e=>{console.error('Month report check failed:',e instanceof Error?e.message:'Unknown error');process.exitCode=1;}).finally(()=>getPool().end());

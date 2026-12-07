import { getPool, query, type RowDataPacket } from '../lib/db';
import { ensureSupplierTables } from '../lib/supplier-db';

async function main() {
  if (process.env.NODE_ENV === 'production' || !['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST || '127.0.0.1') || process.env.DB_NAME !== 'hostlive')
    throw Error('Local hostlive database only. Use the maintenance migration for production.');
  const [identity] = await query<RowDataPacket>('SELECT DATABASE() AS db');
  if (identity.db !== 'hostlive') throw Error('Unexpected database');
  await ensureSupplierTables();
  const tables = await query<RowDataPacket>("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('suppliers','supplier_samples')");
  if (tables.length !== 2) throw Error('Supplier schema incomplete');
  console.log('Verified supplier tables:', tables.map(t => t.name).join(', '));
}
main().catch(e => { console.error('Supplier initialization failed:', e instanceof Error ? e.message : 'Unknown error'); process.exitCode=1; }).finally(()=>getPool().end());

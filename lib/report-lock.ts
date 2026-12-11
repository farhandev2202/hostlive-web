import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { query } from './db';

export async function finalReportMonths(months: string[], connection?: PoolConnection): Promise<string[]> {
  const unique = [...new Set(months)];
  if (!unique.length) return [];
  const sql = `SELECT month FROM month_report_status
    WHERE status = 'final' AND month IN (${unique.map(() => '?').join(',')})`;
  const rows = connection
    ? (await connection.execute<RowDataPacket[]>(sql + ' FOR UPDATE', unique))[0]
    : await query<RowDataPacket>(sql, unique);
  return rows.map((row) => String(row.month));
}

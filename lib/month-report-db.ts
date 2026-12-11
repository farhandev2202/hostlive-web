import { execute, query, type RowDataPacket } from './db';

// Shared by database setup and maintenance migration.
export const monthReportTableSql = `CREATE TABLE IF NOT EXISTS month_report_status (
  month CHAR(7) PRIMARY KEY,
  status ENUM('draft','final') NOT NULL DEFAULT 'draft',
  note VARCHAR(500) NULL,
  finalized_by VARCHAR(160) NULL,
  finalized_at BIGINT NULL,
  updated_at BIGINT NOT NULL,
  snapshot_json JSON NULL
) ENGINE=InnoDB`;

export async function ensureMonthReportTable(): Promise<void> {
  await execute(monthReportTableSql);
  const columns = await query<RowDataPacket>(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'month_report_status' AND COLUMN_NAME = 'snapshot_json'`,
  );
  if (!columns.length) await execute('ALTER TABLE month_report_status ADD COLUMN snapshot_json JSON NULL');
}

import { execute } from './db';

// Shared by database setup and maintenance migration.
export const monthReportTableSql = `CREATE TABLE IF NOT EXISTS month_report_status (
  month CHAR(7) PRIMARY KEY,
  status ENUM('draft','final') NOT NULL DEFAULT 'draft',
  note VARCHAR(500) NULL,
  finalized_by VARCHAR(160) NULL,
  finalized_at BIGINT NULL,
  updated_at BIGINT NOT NULL
) ENGINE=InnoDB`;

export async function ensureMonthReportTable(): Promise<void> {
  await execute(monthReportTableSql);
}

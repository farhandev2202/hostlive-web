import { query, type RowDataPacket } from './db';

const requiredTables = [
  'hosts', 'studios', 'sessions', 'auth_sessions',
  'login_challenges', 'audit_log', 'host_targets', 'tiktok_orders',
  'order_adjustments', 'affiliate_finance_orders', 'affiliate_withdrawals', 'affiliate_opening_balance',
  'host_avatars', 'host_schedules', 'suppliers', 'supplier_samples',
  'month_report_status', 'expense_categories', 'operating_expenses', 'telegram_settings',
  'telegram_links', 'telegram_pairings', 'telegram_import_dates', 'telegram_outbox',
  'studio_daily_modes', 'studio_work_rules', 'fixed_assets', 'balance_sheet_snapshots',
  'cashbook_entries',
];

const requiredColumns: Record<string, string[]> = {
  hosts: ['archived', 'totp_secret', 'totp_enabled_at', 'totp_recovery_json'],
  auth_sessions: ['last_seen_at'],
  studios: ['archived', 'config_json', 'campaigns_json'],
  sessions: ['flexible_session'],
  fixed_assets: ['supplier_sample_id'],
  month_report_status: ['snapshot_json'],
  tiktok_orders: ['store_name', 'raw_gmv', 'actual_session_id', 'actual_host_id'],
  affiliate_finance_orders: ['settled_at', 'qty', 'returned_qty'],
  supplier_samples: ['unit_price', 'ownership', 'due_date', 'returned_date', 'rental_fee', 'terms'],
};

export async function checkSchemaReadiness() {
  const [tables, columns] = await Promise.all([
    query<RowDataPacket>(
      `SELECT TABLE_NAME AS name FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' AND ENGINE = 'InnoDB'`,
    ),
    query<RowDataPacket>(
      'SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()',
    ),
  ]);
  const presentTables = new Set(tables.map((row) => String(row.name)));
  const presentColumns = new Set(columns.map((row) => `${row.tableName}.${row.columnName}`));
  return [
    ...requiredTables.filter((table) => !presentTables.has(table)),
    ...Object.entries(requiredColumns).flatMap(([table, names]) =>
      names.map((name) => `${table}.${name}`).filter((column) => !presentColumns.has(column))),
  ];
}

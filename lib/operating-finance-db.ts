import { execute } from './db';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { calculateProfit, type ProfitReport } from './operating-finance';

export const expenseCategorySql = `CREATE TABLE IF NOT EXISTS expense_categories (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`;
export const operatingExpenseSql = `CREATE TABLE IF NOT EXISTS operating_expenses (
  id CHAR(36) PRIMARY KEY,
  category_id CHAR(36) NOT NULL,
  expense_date CHAR(10) NOT NULL,
  description VARCHAR(300) NOT NULL,
  amount BIGINT NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  KEY idx_expense_date (expense_date),
  KEY idx_expense_category (category_id),
  CONSTRAINT fk_expense_category FOREIGN KEY (category_id) REFERENCES expense_categories(id) ON DELETE RESTRICT,
  CONSTRAINT chk_expense_amount CHECK (amount BETWEEN 1 AND 1000000000000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`;

export async function ensureOperatingFinanceTables() {
  await execute(expenseCategorySql);
  await execute(operatingExpenseSql);
}
const rupiah = (value: unknown) => String(value ?? '0');

export async function loadProfitReport(conn: PoolConnection, from: string, to: string): Promise<ProfitReport> {
  const [commissions] = await conn.query<RowDataPacket[]>(`SELECT
    COALESCE(SUM(CASE WHEN finance_status='paid' AND settled_date BETWEEN ? AND ? THEN actual ELSE 0 END),0) AS paid,
    COALESCE(SUM(CASE WHEN finance_status='pending' AND order_date BETWEEN ? AND ? THEN estimate ELSE 0 END),0) AS pending,
    COUNT(CASE WHEN finance_status='paid' AND settled_date BETWEEN ? AND ? THEN 1 END) AS paid_count,
    COUNT(CASE WHEN finance_status='pending' AND order_date BETWEEN ? AND ? THEN 1 END) AS pending_count,
    MAX(imported_at) AS last_import FROM affiliate_finance_orders`,[from,to,from,to,from,to,from,to]);
  const [sourceRows] = await conn.query<RowDataPacket[]>(`SELECT source,COALESCE(SUM(CASE WHEN finance_status='paid' AND settled_date BETWEEN ? AND ? THEN actual ELSE 0 END),0) AS paid,COALESCE(SUM(CASE WHEN finance_status='pending' AND order_date BETWEEN ? AND ? THEN estimate ELSE 0 END),0) AS pending,COUNT(*) AS records FROM affiliate_finance_orders WHERE order_date BETWEEN ? AND ? OR (finance_status='paid' AND settled_date BETWEEN ? AND ?) GROUP BY source`,[from,to,from,to,from,to,from,to]);
  const [withdrawals] = await conn.query<RowDataPacket[]>(`SELECT COALESCE(SUM(amount),0) AS gross,
    COALESCE(SUM(fee),0) AS fees FROM affiliate_withdrawals WHERE status='received' AND received_date BETWEEN ? AND ?`,[from,to]);
  const [groups] = await conn.query<RowDataPacket[]>(`SELECT c.id,c.name,SUM(e.amount) AS amount,COUNT(*) AS count
    FROM operating_expenses e JOIN expense_categories c ON c.id=e.category_id
    WHERE e.expense_date BETWEEN ? AND ? GROUP BY c.id,c.name ORDER BY amount DESC,c.name`,[from,to]);
  const categories = groups.map(row=>({id:String(row.id),name:String(row.name),amount:rupiah(row.amount),count:Number(row.count)}));
  const c = commissions[0],w = withdrawals[0];
  return {
    ...calculateProfit({paid:rupiah(c.paid),pending:rupiah(c.pending),
      expenses:categories.reduce((sum,row)=>sum+BigInt(row.amount),BigInt(0)).toString(),
      withdrawalGross:rupiah(w.gross),withdrawalFees:rupiah(w.fees)}),
    paidCount:Number(c.paid_count),pendingCount:Number(c.pending_count),
    expenseCount:categories.reduce((sum,row)=>sum+row.count,0),
    lastImport:c.last_import===null?null:Number(c.last_import),categories,sources:sourceRows.map(row=>({source:String(row.source),paid:rupiah(row.paid),pending:rupiah(row.pending),records:Number(row.records)})),
  };
}

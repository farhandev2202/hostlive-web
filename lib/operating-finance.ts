import { isValidDate, isValidMonth, jakartaDate } from './time';

export type ExpenseCategory = { id: string; name: string; active: boolean };
export type Expense = { id: string; categoryId: string; categoryName: string; date: string; description: string; amount: number };
export type ExpenseInput = Pick<Expense, 'categoryId' | 'date' | 'description' | 'amount'>;
export type ProfitInput = { paid: string; pending: string; expenses: string; withdrawalGross: string; withdrawalFees: string };
export type ProfitReport = ProfitInput & { sources: {source:string;paid:string;pending:string;records:number}[]; withdrawalNet: string; netProfit: string; paidCount: number; pendingCount: number; expenseCount: number; lastImport: number | null; categories: {id: string; name: string; amount: string; count: number}[] };
type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export const isExpenseId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function parseCategoryName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  return name.length >= 1 && name.length <= 80 ? name : null;
}
export function parseExpense(body: Record<string, unknown>, today = jakartaDate()): Parsed<ExpenseInput> {
  const { categoryId, date, amount } = body;
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (!isExpenseId(categoryId)) return {ok:false,error:'Pilih kategori pengeluaran.'};
  if (typeof date !== 'string' || !isValidDate(date) || date < '2000-01-01' || date > today)
    return {ok:false,error:'Tanggal pengeluaran tidak valid atau di masa depan.'};
  if (!description || description.length > 300) return {ok:false,error:'Keterangan wajib diisi (maksimal 300 karakter).'};
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 1 || amount > 1e12)
    return {ok:false,error:'Nominal harus rupiah bulat antara 1 dan 1 triliun.'};
  return {ok:true,value:{categoryId,date,description,amount}};
}
export function financeRange(month: string, today = jakartaDate()) {
  if (!isValidMonth(month) || Number(month.slice(0,4)) > 2099 || month > today.slice(0,7)) return null;
  const [year,m] = month.split('-').map(Number);
  const end = month+'-'+String(new Date(Date.UTC(year,m,0)).getUTCDate()).padStart(2,'0');
  return { from: month+'-01', to: end < today ? end : today };
}
/** Withdrawal principal is a transfer, not an expense. Pending is not realized income. */
export function calculateProfit(input: ProfitInput) {
  const { paid, expenses, withdrawalGross, withdrawalFees } = input;
  return {
    ...input,
    withdrawalNet: (BigInt(withdrawalGross)-BigInt(withdrawalFees)).toString(),
    netProfit: (BigInt(paid)-BigInt(expenses)-BigInt(withdrawalFees)).toString(),
  };
}

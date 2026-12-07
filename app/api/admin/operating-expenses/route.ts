import { randomUUID } from 'node:crypto';
import { getPool, isDuplicateKey, type RowDataPacket } from '@/lib/db';
import { requireAdmin, ok, fail, readJson } from '@/lib/http';
import { jakartaMonth } from '@/lib/time';
import { financeRange, isExpenseId, parseCategoryName, parseExpense } from '@/lib/operating-finance';
import { loadProfitReport } from '@/lib/operating-finance-db';
import type { PoolConnection } from 'mysql2/promise';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const params = new URL(req.url).searchParams;
  const range = financeRange(params.get('month') || jakartaMonth());
  if (!range) return fail('Periode tidak valid.',400);
  const conn = await getPool().getConnection();
  try {
    await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conn.query('START TRANSACTION READ ONLY');
    const [categories] = await conn.query<RowDataPacket[]>('SELECT id,name,active FROM expense_categories ORDER BY active DESC,name,id');
    const [expenses] = await conn.query<RowDataPacket[]>(`SELECT e.id,e.category_id AS categoryId,c.name AS categoryName,
      e.expense_date AS date,e.description,e.amount FROM operating_expenses e JOIN expense_categories c ON c.id=e.category_id
      WHERE e.expense_date BETWEEN ? AND ? ORDER BY e.expense_date DESC,e.created_at DESC,e.id`,[range.from,range.to]);
    const report = await loadProfitReport(conn,range.from,range.to);
    await conn.commit();
    return ok({ range, categories:categories.map(r=>({id:r.id,name:r.name,active:Boolean(r.active)})),
      expenses:expenses.map(r=>({id:r.id,categoryId:r.categoryId,categoryName:r.categoryName,date:r.date,description:r.description,amount:Number(r.amount)})),report });
  } catch (error) {
    await conn.rollback();
    console.error('Operating finance read failed',error);
    return fail('Gagal memuat biaya operasional dan laba rugi. Periksa migrasi database.',500);
  } finally { conn.release(); }
}

class InputError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
async function audit(conn: PoolConnection, actor:{id:string;name:string}, action:string,id:string,before:unknown,after:unknown) {
  await conn.execute('INSERT INTO audit_log (at,actor_id,actor_name,action,entity_type,entity_id,summary,before_json,after_json) VALUES (?,?,?,?,?,?,?,?,?)',
    [Date.now(),actor.id,actor.name,action,'finance',id,action,before===null?null:JSON.stringify(before),after===null?null:JSON.stringify(after)]);
}

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const body = await readJson(req), action = body.action;
  const now = Date.now();
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    if (action === 'category.create' || action === 'category.update') {
      const name = parseCategoryName(body.name);
      if (!name) throw new InputError('Nama kategori wajib diisi (maksimal 80 karakter).');
      const id = action === 'category.create' ? randomUUID() : body.id;
      if (!isExpenseId(id)) throw new InputError('ID kategori tidak valid.');
      if (action === 'category.create') {
        await conn.execute('INSERT INTO expense_categories (id,name,created_at,updated_at) VALUES (?,?,?,?)',[id,name,now,now]);
        await audit(conn,auth.user,'expense.category.create',id,null,{name});
      } else {
        if (typeof body.active !== 'boolean') throw new InputError('Status kategori tidak valid.');
        const [old] = await conn.query<RowDataPacket[]>('SELECT id,name,active FROM expense_categories WHERE id=? FOR UPDATE',[id]);
        if (!old.length) throw new InputError('Kategori tidak ditemukan.',404);
        await conn.execute('UPDATE expense_categories SET name=?,active=?,updated_at=? WHERE id=?',[name,body.active?1:0,now,id]);
        await audit(conn,auth.user,'expense.category.update',id,old[0],{name,active:body.active});
      }
    } else if (action === 'expense.create' || action === 'expense.update') {
      const parsed = parseExpense(body);
      if (!parsed.ok) throw new InputError(parsed.error);
      const id = action === 'expense.create' ? randomUUID() : body.id;
      if (!isExpenseId(id)) throw new InputError('ID pengeluaran tidak valid.');
      const {categoryId,date,description,amount} = parsed.value;
      let before: RowDataPacket | null = null;
      if (action === 'expense.update') {
        const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM operating_expenses WHERE id=? FOR UPDATE',[id]);
        if (!rows.length) throw new InputError('Pengeluaran tidak ditemukan.',404);
        before=rows[0];
      }
      const [categories] = await conn.query<RowDataPacket[]>('SELECT id,active FROM expense_categories WHERE id=? FOR UPDATE',[categoryId]);
      if (!categories.length || (!categories[0].active && before?.category_id !== categoryId))
        throw new InputError('Pilih kategori aktif.',409);
      if (before) await conn.execute('UPDATE operating_expenses SET category_id=?,expense_date=?,description=?,amount=?,updated_at=? WHERE id=?',[categoryId,date,description,amount,now,id]);
      else await conn.execute('INSERT INTO operating_expenses (id,category_id,expense_date,description,amount,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',[id,categoryId,date,description,amount,now,now]);
      await audit(conn,auth.user,action,id,before,parsed.value);
    } else if (action === 'expense.delete') {
      if (!isExpenseId(body.id)) throw new InputError('ID pengeluaran tidak valid.');
      const [old] = await conn.query<RowDataPacket[]>('SELECT * FROM operating_expenses WHERE id=? FOR UPDATE',[body.id]);
      if (!old.length) throw new InputError('Pengeluaran tidak ditemukan.',404);
      await conn.execute('DELETE FROM operating_expenses WHERE id=?',[body.id]);
      await audit(conn,auth.user,action,body.id,old[0],null);
    } else throw new InputError('Aksi tidak valid.');
    await conn.commit();
    return ok();
  } catch (error) {
    await conn.rollback();
    if (error instanceof InputError) return fail(error.message,error.status);
    if (isDuplicateKey(error)) return fail('Nama kategori sudah digunakan.',409);
    console.error('Operating finance mutation failed',error);
    return fail('Gagal menyimpan perubahan.',500);
  } finally {conn.release();}
}

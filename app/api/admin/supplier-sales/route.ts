import { requireAdmin,ok,fail } from '@/lib/http';
import { isContentScope } from '@/lib/content-source';
import { getPool } from '@/lib/db';
import { periodPlan } from '@/lib/business-periods';
import { isValidMonth,jakartaMonth,jakartaDate } from '@/lib/time';
import type { SupplierSalesPeriod } from '@/lib/supplier-sales';
import { loadSupplierSales } from '@/lib/supplier-sales-db';
export const runtime='nodejs';
export const dynamic='force-dynamic';

export async function GET(req:Request) {
  const auth=await requireAdmin();if(auth.error)return auth.error;
  const q=new URL(req.url).searchParams,month=q.get('month')||jakartaMonth(),kind=q.get('kind')||'month',store=q.get('store')??undefined,today=jakartaDate();
  const source=q.get('source')??'all';if(!isContentScope(source))return fail('Jenis konten tidak valid.',400);
  if(!isValidMonth(month)||!['month','quarter','year'].includes(kind)||(store!==undefined&&store.length>120))return fail('Filter supplier tidak valid.',400);
  let plan:ReturnType<typeof periodPlan>;
  try{plan=periodPlan(kind as SupplierSalesPeriod,month,today);if(plan.current.future)return fail('Periode belum dimulai.',400)}catch{return fail('Periode tidak valid.',400)}
  const conn=await getPool().getConnection();
  try{
    await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conn.query('START TRANSACTION READ ONLY');
    const report=await loadSupplierSales(conn,kind as SupplierSalesPeriod,month,today,store,source);
    await conn.commit();
    return ok(report);
  }catch(error){await conn.rollback();console.error('Supplier sales failed',error);return fail('Gagal memuat penjualan supplier.',500)}finally{conn.release()}
}

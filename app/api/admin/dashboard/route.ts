import type { RowDataPacket } from 'mysql2/promise';
import { requireAdmin, ok, fail } from '@/lib/http';
import {loadOrderSummary} from '@/lib/order-summary';
import {businessOrdersSql} from '@/lib/business-orders';
import { query } from '@/lib/db';
import type { DashboardOverview } from '@/features/dashboard/overview';
import { jakartaMonth, isValidMonth } from '@/lib/time';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const month = new URL(req.url).searchParams.get('month') || jakartaMonth();
  if (!isValidMonth(month)) return fail('Bulan tidak valid.', 400);
  try {
    const [row] = await query<RowDataPacket>(
      'SELECT COUNT(*) AS total FROM tiktok_orders WHERE session_id IS NULL AND order_date LIKE ?',
      [month + '%'],
    );
    const sales=await loadOrderSummary(month);
    // Sales are LIVE orders; finance covers all content sources on order date.
    // Independent failures must not hide the operational dashboard.
    const [trend, finalIncome, business] = await Promise.all([
      query<RowDataPacket>(
        `SELECT order_date AS date, COALESCE(SUM(gmv),0) AS gmv FROM (${businessOrdersSql}) b WHERE order_date LIKE ? AND LOWER(TRIM(payment_status)) <> 'tidak memenuhi syarat' GROUP BY order_date ORDER BY order_date`,
        [month + '%'],
      ).then(rows => rows.map(r => ({ date: String(r.date), gmv: Number(r.gmv) })))
        .catch(() => null),
      query<RowDataPacket>(
        "SELECT COUNT(*) AS entries, COALESCE(SUM(CASE WHEN finance_status='paid' THEN actual ELSE 0 END),0) AS income FROM affiliate_finance_orders WHERE order_date LIKE ?",
        [month + '%'],
      ).then(([r]) => Number(r?.entries) > 0 ? Number(r.income) : null)
        .catch(() => null),
      query<RowDataPacket>(`SELECT COALESCE(SUM(gmv),0) AS gmv,COUNT(*) AS orders FROM (${businessOrdersSql}) b WHERE order_date LIKE ? AND LOWER(TRIM(payment_status)) <> 'tidak memenuhi syarat'`,[month+'%']).then(([r])=>({gmv:Number(r.gmv),orders:Number(r.orders)})).catch(()=>null),
    ]);
    const overview: DashboardOverview = { trend, finalIncome, business };
    return ok({ month, unmatchedOrders: Number(row?.total ?? 0), sales, overview });
  } catch {
    return fail('Gagal memuat jumlah order luar jam.', 500);
  }
}

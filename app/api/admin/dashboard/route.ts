import type { RowDataPacket } from 'mysql2/promise';
import { requireAdmin, ok, fail } from '@/lib/http';
import {loadOrderSummary} from '@/lib/order-summary';
import { query } from '@/lib/db';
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
    return ok({ month, unmatchedOrders: Number(row?.total ?? 0),sales });
  } catch {
    return fail('Gagal memuat jumlah order luar jam.', 500);
  }
}

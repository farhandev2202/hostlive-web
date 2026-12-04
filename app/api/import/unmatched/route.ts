import type { RowDataPacket } from 'mysql2/promise';
import { requireAdmin, ok, fail, readJson } from '@/lib/http';
import { getPool, query } from '@/lib/db';
import { jakartaMonth, isValidMonth } from '@/lib/time';
import { isValidId } from '@/lib/validate';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;

  const url = new URL(req.url);
  const month = url.searchParams.get('month') || jakartaMonth();
  if (!isValidMonth(month)) return fail('Bulan tidak valid.', 400);

  const studioId = url.searchParams.get('studioId') || '';
  if (studioId && !isValidId(studioId)) return fail('Studio tidak valid.', 400);

  try {
    const params: unknown[] = [`${month}%`];
    let studioClause = '';
    if (studioId) {
      studioClause = ' AND t.studio_id = ?';
      params.push(studioId);
    }

    const rows = await query<RowDataPacket>(
      `SELECT
         t.order_id, t.studio_id, st.name AS studio_name,
         t.order_at, t.order_date, t.slot_start,
         t.store_name, t.product_name, t.payment_status,
         t.gmv, t.commission, t.commission_source, t.qty, t.returned_qty, t.imported_at
       FROM tiktok_orders t
       LEFT JOIN studios st ON st.id = t.studio_id
       WHERE t.session_id IS NULL AND t.order_date LIKE ?${studioClause}
       ORDER BY t.order_at DESC
       LIMIT 500`,
      params,
    );

    const sessionParams: unknown[] = [`${month}%`];
    let sessionStudioClause = '';
    if (studioId) {
      sessionStudioClause = ' AND studio_id = ?';
      sessionParams.push(studioId);
    }

    const sessionRows = await query<RowDataPacket>(
      `SELECT id, host_name, studio_id, studio_name, date, slot_start, slot_end, status, verified
       FROM sessions
       WHERE cover_of IS NULL AND date LIKE ?${sessionStudioClause}
       ORDER BY date DESC, slot_start DESC`,
      sessionParams,
    );

    return ok({
      orders: rows.map((row) => ({
        orderId: String(row.order_id),
        studioId: String(row.studio_id),
        studioName: String(row.studio_name || row.studio_id),
        orderAt: Number(row.order_at),
        orderDate: String(row.order_date),
        slotStart: Number(row.slot_start),
        storeName: String(row.store_name || '-'),
        productName: String(row.product_name || '-'),
        paymentStatus: String(row.payment_status || ''),
        gmv: Number(row.gmv || 0),
        commission: Number(row.commission || 0),
        commissionSource: String(row.commission_source || 'none'),
        qty: Number(row.qty || 1),
        returnedQty: Number(row.returned_qty || 0),
        importedAt: Number(row.imported_at),
      })),
      candidateSessions: sessionRows.map((s) => ({
        id: String(s.id),
        hostName: String(s.host_name),
        studioId: String(s.studio_id),
        studioName: String(s.studio_name),
        date: String(s.date),
        slotStart: Number(s.slot_start),
        slotEnd: Number(s.slot_end),
        status: String(s.status),
        verified: Boolean(s.verified),
      })),
    });
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && (err as { code?: string }).code === 'ER_NO_SUCH_TABLE') {
      return ok({ orders: [], candidateSessions: [] });
    }
    return fail('Gagal memuat order luar jam.', 500);
  }
}

export async function PATCH(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;

  const body = await readJson(req);
  const orderId = String(body.orderId ?? '').trim();
  const sessionId = String(body.sessionId ?? '').trim();

  if (!orderId) return fail('Order ID wajib diisi.', 400);
  if (!isValidId(sessionId)) return fail('Sesi tujuan tidak valid.', 400);

  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();

    const [orderRows] = await conn.query<RowDataPacket[]>(
      'SELECT order_id, studio_id, session_id, gmv, payment_status FROM tiktok_orders WHERE order_id = ? LIMIT 1',
      [orderId],
    );
    if (!orderRows.length) {
      await conn.rollback();
      return fail('Order tidak ditemukan.', 404);
    }

    const [sessRows] = await conn.query<RowDataPacket[]>(
      'SELECT id, host_name, studio_id, date, status, verified, cover_of FROM sessions WHERE id = ? LIMIT 1',
      [sessionId],
    );
    if (!sessRows.length || sessRows[0].cover_of !== null) {
      await conn.rollback();
      return fail('Sesi utama tidak ditemukan.', 404);
    }
    if (sessRows[0].status === 'berjalan') {
      await conn.rollback();
      return fail('Tidak bisa assign ke sesi yang masih berjalan.', 409);
    }

    await conn.execute('UPDATE tiktok_orders SET session_id = ? WHERE order_id = ?', [sessionId, orderId]);

    const [aggRows] = await conn.query<RowDataPacket[]>(
      `SELECT
         COALESCE(SUM(CASE WHEN LOWER(payment_status) <> 'tidak memenuhi syarat' THEN gmv ELSE 0 END), 0) AS total_gmv,
         COALESCE(SUM(CASE WHEN LOWER(payment_status) <> 'tidak memenuhi syarat' THEN commission ELSE 0 END), 0) AS total_commission,
         SUM(CASE WHEN LOWER(payment_status) <> 'tidak memenuhi syarat' THEN 1 ELSE 0 END) AS total_closings
       FROM tiktok_orders
       WHERE session_id = ?`,
      [sessionId],
    );

    const agg = aggRows[0];
    await conn.execute(
      `UPDATE sessions
       SET gmv = ?,
           commission = ?,
           closings = ?,
           viewers = COALESCE(viewers, 0),
           status = 'selesai',
           ended_at = COALESCE(ended_at, ?)
       WHERE id = ?`,
      [
        Number(agg?.total_gmv || 0),
        Number(agg?.total_commission || 0),
        Number(agg?.total_closings || 0),
        Date.now(),
        sessionId,
      ],
    );

    await conn.commit();

    await writeAudit({
      actor: r.user,
      action: 'session.assignOrder',
      entityType: 'session',
      entityId: sessionId,
      summary: `Assign order luar jam ${orderId} ke sesi ${sessRows[0].host_name} (${sessRows[0].date})`,
      after: { orderId, sessionId },
    });

    return ok({ orderId, sessionId });
  } catch (err) {
    await conn.rollback();
    const msg = err instanceof Error ? err.message : 'Gagal assign order.';
    return fail(msg, 500);
  } finally {
    conn.release();
  }
}

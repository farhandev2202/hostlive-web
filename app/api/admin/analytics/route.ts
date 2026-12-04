import type { RowDataPacket } from 'mysql2/promise';
import { requireAdmin, ok, fail } from '@/lib/http';
import { query } from '@/lib/db';
import { isValidId } from '@/lib/validate';
import { ensureTiktokOrdersTable } from '@/lib/tiktok-import';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EXCLUDED_STATUS = 'tidak memenuhi syarat';

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysInclusive(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}

function readRange(url: URL): { from: string; to: string } | { error: string } {
  const from = url.searchParams.get('from') || '';
  const to = url.searchParams.get('to') || '';
  if (!DATE_RE.test(from) || !DATE_RE.test(to) || from > to) {
    return { error: 'Rentang tanggal tidak valid (format YYYY-MM-DD, from <= to).' };
  }
  return { from, to };
}

export async function GET(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;

  const url = new URL(req.url);
  const range = readRange(url);
  if ('error' in range) return fail(String(range.error), 400);
  const { from, to } = range;

  const mode = url.searchParams.get('mode') || 'hosts';
  const studioIdRaw = url.searchParams.get('studioId') || '';
  const studioId = studioIdRaw && isValidId(studioIdRaw) ? studioIdRaw : null;
  const hostIdRaw = url.searchParams.get('hostId') || '';
  const hostId = hostIdRaw && isValidId(hostIdRaw) ? hostIdRaw : null;

  await ensureTiktokOrdersTable();

  try {
    if (mode === 'trend') {
      if (!hostId) return fail('hostId wajib untuk mode trend.', 400);
      const rows = await query<RowDataPacket>(
        `SELECT
           t.order_date,
           COALESCE(SUM(t.gmv), 0) AS gmv,
           COALESCE(SUM(t.commission), 0) AS commission,
           COUNT(*) AS orders,
           COALESCE(SUM(t.qty), 0) AS qty
         FROM tiktok_orders t
         INNER JOIN sessions s ON s.id = t.session_id
         WHERE s.host_id = ?
           AND s.date BETWEEN ? AND ?
           AND t.order_date BETWEEN ? AND ?
           AND LOWER(t.payment_status) <> ?
         GROUP BY t.order_date
         ORDER BY t.order_date ASC`,
        [hostId, from, to, from, to, EXCLUDED_STATUS],
      );
      const map = new Map<string, { gmv: number; commission: number; orders: number; qty: number }>();
      for (const row of rows) {
        map.set(String(row.order_date), {
          gmv: Number(row.gmv || 0),
          commission: Number(row.commission || 0),
          orders: Number(row.orders || 0),
          qty: Number(row.qty || 0),
        });
      }
      const total = daysInclusive(from, to);
      const points = Array.from({ length: total }, (_, i) => {
        const date = shiftDate(from, i);
        const v = map.get(date) || { gmv: 0, commission: 0, orders: 0, qty: 0 };
        return { date, ...v };
      });
      return ok({ from, to, hostId, points });
    }

    if (mode === 'products') {
      const rows = await query<RowDataPacket>(
        `
        SELECT
          s.host_id,
          h.name AS host_name,
          t.product_name,
          t.store_name,
          COUNT(*) AS orders,
          COALESCE(SUM(t.qty), 0) AS qty,
          COALESCE(SUM(t.gmv), 0) AS gmv,
          COALESCE(SUM(t.commission), 0) AS commission
        FROM tiktok_orders t
        INNER JOIN sessions s ON s.id = t.session_id
        INNER JOIN hosts h ON h.id = s.host_id
        WHERE s.date BETWEEN ? AND ?
          AND t.order_date BETWEEN ? AND ?
          AND LOWER(t.payment_status) <> ?
          ${studioId ? 'AND s.studio_id = ?' : ''}
          ${hostId ? 'AND s.host_id = ?' : ''}
        GROUP BY s.host_id, h.name, t.product_name, t.store_name
        ORDER BY gmv DESC
        LIMIT 5000
      `,
        [from, to, from, to, EXCLUDED_STATUS, ...(studioId ? [studioId] : []), ...(hostId ? [hostId] : [])],
      );

      const products = rows.map((row) => ({
        hostId: String(row.host_id),
        hostName: String(row.host_name),
        productName: String(row.product_name),
        storeName: String(row.store_name || ''),
        orders: Number(row.orders || 0),
        qty: Number(row.qty || 0),
        gmv: Number(row.gmv || 0),
        commission: Number(row.commission || 0),
      }));
      return ok({ from, to, products });
    }

    // Default: peringkat semua host berdasarkan GMV order valid.
    let studioFilter = '';
    if (studioId) {
      studioFilter = 'AND s.studio_id = ?';
    }

    const hostRows = await query<RowDataPacket>(
      `SELECT
         h.id,
         h.name,
         h.active,
         h.archived,
         COALESCE(COUNT(DISTINCT s.id), 0) AS sessions,
         COALESCE(SUM(CASE WHEN LOWER(t.payment_status) <> ? THEN 1 ELSE 0 END), 0) AS orders,
         COALESCE(SUM(CASE WHEN LOWER(t.payment_status) <> ? THEN t.qty ELSE 0 END), 0) AS qty,
         COALESCE(SUM(CASE WHEN LOWER(t.payment_status) <> ? THEN t.gmv ELSE 0 END), 0) AS gmv,
         COALESCE(SUM(CASE WHEN LOWER(t.payment_status) <> ? THEN t.commission ELSE 0 END), 0) AS commission
       FROM hosts h
       LEFT JOIN sessions s
         ON s.host_id = h.id
        AND s.cover_of IS NULL
        AND s.date BETWEEN ? AND ?
        ${studioFilter}
       LEFT JOIN tiktok_orders t
         ON t.session_id = s.id
        AND t.order_date BETWEEN ? AND ?
       WHERE h.role = 'host' AND h.archived = 0
       GROUP BY h.id, h.name, h.active, h.archived
       ORDER BY gmv DESC, h.name ASC`,
      [
        EXCLUDED_STATUS, EXCLUDED_STATUS, EXCLUDED_STATUS, EXCLUDED_STATUS,
        from, to,
        ...(studioId ? [studioId] : []),
        from, to,
      ],
    );

    const span = daysInclusive(from, to);
    const prevTo = shiftDate(from, -1);
    const prevFrom = shiftDate(prevTo, -(span - 1));

    const prevRows = await query<RowDataPacket>(
      `SELECT
         s.host_id,
         COALESCE(SUM(CASE WHEN LOWER(t.payment_status) <> ? THEN t.gmv ELSE 0 END), 0) AS gmv,
         COALESCE(COUNT(DISTINCT s.id), 0) AS sessions
       FROM sessions s
       LEFT JOIN tiktok_orders t
         ON t.session_id = s.id
        AND t.order_date BETWEEN ? AND ?
       WHERE s.date BETWEEN ? AND ?
         AND s.cover_of IS NULL
         ${studioId ? 'AND s.studio_id = ?' : ''}
       GROUP BY s.host_id`,
      [
        EXCLUDED_STATUS,
        prevFrom, prevTo,
        prevFrom, prevTo,
        ...(studioId ? [studioId] : []),
      ],
    );
    const prevMap = new Map<string, { gmv: number; sessions: number }>();
    for (const row of prevRows) {
      prevMap.set(String(row.host_id), {
        gmv: Number(row.gmv || 0),
        sessions: Number(row.sessions || 0),
      });
    }
    const prevRanking = [...prevRows]
      .map((row) => ({ id: String(row.host_id), gmv: Number(row.gmv || 0) }))
      .sort((a, b) => b.gmv - a.gmv);
    const prevRankMap = new Map(prevRanking.map((row, index) => [row.id, index + 1]));

    const hosts = hostRows.map((row, index) => {
      const id = String(row.id);
      const prevGmv = prevMap.get(id)?.gmv || 0;
      const gmv = Number(row.gmv || 0);
      const rank = index + 1;
      const prevRank = prevRankMap.get(id) || 0;
      const gmvDeltaPct = prevGmv > 0
        ? ((gmv - prevGmv) / prevGmv) * 100
        : (gmv > 0 ? 100 : 0);
      return {
        rank,
        prevRank,
        rankDelta: prevRank > 0 ? prevRank - rank : 0,
        hostId: id,
        hostName: String(row.name),
        active: Boolean(row.active),
        sessions: Number(row.sessions || 0),
        prevSessions: prevMap.get(id)?.sessions || 0,
        orders: Number(row.orders || 0),
        qty: Number(row.qty || 0),
        gmv,
        prevGmv,
        gmvDeltaPct,
        commission: Number(row.commission || 0),
      };
    });

    const totals = hosts.reduce(
      (acc, h) => ({
        gmv: acc.gmv + h.gmv,
        prevGmv: acc.prevGmv + h.prevGmv,
        commission: acc.commission + h.commission,
        orders: acc.orders + h.orders,
        sessions: acc.sessions + h.sessions,
      }),
      { gmv: 0, prevGmv: 0, commission: 0, orders: 0, sessions: 0 },
    );

    const unmatchedParams: unknown[] = [from, to];
    let unmatchedSql = `
      SELECT COUNT(*) AS c, COALESCE(SUM(gmv), 0) AS gmv
      FROM tiktok_orders
      WHERE session_id IS NULL
        AND order_date BETWEEN ? AND ?
        AND LOWER(payment_status) <> ?
    `;
    unmatchedParams.push(EXCLUDED_STATUS);
    if (studioId) {
      unmatchedSql += ' AND studio_id = ?';
      unmatchedParams.push(studioId);
    }
    const [unmatchedRow] = await query<RowDataPacket>(unmatchedSql, unmatchedParams);
    const unmatched = {
      orders: Number(unmatchedRow?.c || 0),
      gmv: Number(unmatchedRow?.gmv || 0),
    };

    return ok({ from, to, prevFrom, prevTo, hosts, totals, unmatched });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal memuat analitik.';
    return fail(message, 500);
  }
}

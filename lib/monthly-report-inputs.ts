import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { mapHost, mapSession } from './mappers';
import { jakartaDate } from './time';

const EXCLUDED_STATUS = 'tidak memenuhi syarat';

function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

async function loadProductStore(connection: PoolConnection, month: string) {
  const [[products], [stores]] = await Promise.all([
    connection.execute<RowDataPacket[]>(
      `SELECT t.product_name, t.store_name, COUNT(*) AS orders,
              COALESCE(SUM(t.qty), 0) AS qty, COALESCE(SUM(t.gmv), 0) AS gmv,
              COALESCE(SUM(t.commission), 0) AS commission,
              COUNT(DISTINCT s.host_id) AS hosts
       FROM tiktok_orders t
       INNER JOIN sessions s ON s.id = t.session_id
       WHERE s.date LIKE ? AND s.status = 'selesai' AND s.cover_of IS NULL AND LOWER(t.payment_status) <> ?
       GROUP BY t.product_name, t.store_name
       ORDER BY gmv DESC
       LIMIT 300`,
      [`${month}%`, EXCLUDED_STATUS],
    ),
    connection.execute<RowDataPacket[]>(
      `SELECT t.store_name, COUNT(*) AS orders, COALESCE(SUM(t.qty), 0) AS qty,
              COALESCE(SUM(t.gmv), 0) AS gmv, COALESCE(SUM(t.commission), 0) AS commission,
              COUNT(DISTINCT s.host_id) AS hosts
       FROM tiktok_orders t
       INNER JOIN sessions s ON s.id = t.session_id
       WHERE s.date LIKE ? AND s.status = 'selesai' AND s.cover_of IS NULL AND LOWER(t.payment_status) <> ?
       GROUP BY t.store_name
       ORDER BY gmv DESC`,
      [`${month}%`, EXCLUDED_STATUS],
    ),
  ]);
  return { products, stores };
}

export async function loadMonthlyReportInputs(connection: PoolConnection, month: string) {
  const prevMonth = previousMonth(month);
  const [[sessionRows], [hostRows], [targets], { products, stores }] = await Promise.all([
    connection.execute<RowDataPacket[]>(
      'SELECT * FROM sessions WHERE date LIKE ? OR date LIKE ? ORDER BY started_at DESC',
      [month + '%', prevMonth + '%'],
    ),
    connection.execute<RowDataPacket[]>(
      'SELECT id, username, email, name, initials, role, active, archived, created_at, updated_at FROM hosts ORDER BY role, name',
    ),
    connection.execute<RowDataPacket[]>('SELECT * FROM host_targets WHERE month = ?', [month]),
    loadProductStore(connection, month),
  ]);
  const [performerTransfers] = await connection.execute<RowDataPacket[]>(
    `SELECT s.date, s.host_id AS ownerId, t.actual_host_id AS performerId,
      SUM(t.gmv) AS gmv, SUM(t.commission) AS commission, COUNT(*) AS closings
     FROM tiktok_orders t
     JOIN sessions s ON s.id=t.session_id AND s.status='selesai'
     WHERE t.actual_host_id<>s.host_id AND LOWER(t.payment_status)<>'tidak memenuhi syarat'
       AND (s.date LIKE ? OR s.date LIKE ?)
     GROUP BY s.date,s.host_id,t.actual_host_id`, [month+'%',prevMonth+'%'],
  );
  const sessions = sessionRows.map(mapSession);
  const [[qualityRows], [adjustmentRows], [[unmatchedRow]]] = await Promise.all([
    connection.execute<RowDataPacket[]>(
      `SELECT
         SUM(CASE WHEN status = 'selesai' AND verified = 0 AND cover_of IS NULL THEN 1 ELSE 0 END) AS unverified,
         SUM(CASE WHEN status = 'selesai' AND cover_of IS NULL AND (gmv IS NULL OR viewers IS NULL) THEN 1 ELSE 0 END) AS no_result
       FROM sessions
       WHERE date LIKE ?`,
      [`${month}%`],
    ),
    connection.execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS c, COALESCE(SUM(gap_gmv), 0) AS gap
       FROM order_adjustments
       WHERE detected_month = ?`,
      [month],
    ),
    connection.execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS c, COALESCE(SUM(gmv), 0) AS gmv
       FROM tiktok_orders
       WHERE session_id IS NULL AND order_date LIKE ? AND LOWER(payment_status) <> ?`,
      [`${month}%`, EXCLUDED_STATUS],
    ),
  ]);

  const quality = {
    unverifiedSessions: Number(qualityRows[0]?.unverified || 0),
    sessionsWithoutResult: Number(qualityRows[0]?.no_result || 0),
    unmatchedOrders: Number(unmatchedRow?.c || 0),
    unmatchedGmv: Number(unmatchedRow?.gmv || 0),
    adjustments: Number(adjustmentRows[0]?.c || 0),
    adjustmentsGap: Number(adjustmentRows[0]?.gap || 0),
  };

  return {
    asOf: jakartaDate(),
    prevMonth,
    all: sessions.filter((session) => session.date.startsWith(month)),
    previousAll: sessions.filter((session) => session.date.startsWith(prevMonth)),
    hosts: hostRows.map(mapHost),
    targets,
    products,
    stores,
    quality,
    performerTransfers,
  };
}

type MonthlyReportInputs = Awaited<ReturnType<typeof loadMonthlyReportInputs>>;

export function readMonthlyReportSnapshot(status: RowDataPacket | undefined): MonthlyReportInputs | null {
  if (status?.status !== 'final' || status.snapshot_json == null) return null;
  return typeof status.snapshot_json === 'string' ? JSON.parse(status.snapshot_json) : status.snapshot_json;
}

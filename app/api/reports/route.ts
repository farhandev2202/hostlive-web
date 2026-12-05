import ExcelJS from 'exceljs';
import type { RowDataPacket } from 'mysql2/promise';
import { requireUser, ok, fail } from '@/lib/http';
import { query } from '@/lib/db';
import { loadHosts, loadSessionsByMonth } from '@/lib/queries';
import {
  aggregate,
  backupLeaderboard,
  buildMonthlyReportCsv,
  dailyAggregate,
  dailySeries,
  studioBreakdown,
} from '@/lib/reports';
import { isValidMonth } from '@/lib/validate';
import { jakartaDate } from '@/lib/time';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EXCLUDED_STATUS = 'tidak memenuhi syarat';

function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function weeklySeries(daily: Array<{ gmv: number; sessions: number; commission: number; date: string }>) {
  const buckets = [0, 1, 2, 3, 4].map((i) => ({ week: `W${i + 1}`, gmv: 0, sessions: 0, commission: 0 }));
  for (const day of daily) {
    const dayNum = Number(day.date.slice(8, 10));
    const idx = Math.min(4, Math.floor((dayNum - 1) / 7));
    buckets[idx].gmv += day.gmv;
    buckets[idx].sessions += day.sessions;
    buckets[idx].commission += day.commission;
  }
  return buckets.filter((b) => b.gmv > 0 || b.sessions > 0);
}

async function loadProductStore(month: string) {
  const [products, stores] = await Promise.all([
    query<RowDataPacket>(
      `SELECT t.product_name, t.store_name, COUNT(*) AS orders,
              COALESCE(SUM(t.qty), 0) AS qty, COALESCE(SUM(t.gmv), 0) AS gmv,
              COALESCE(SUM(t.commission), 0) AS commission,
              COUNT(DISTINCT s.host_id) AS hosts
       FROM tiktok_orders t
       INNER JOIN sessions s ON s.id = t.session_id
       WHERE s.date LIKE ? AND t.order_date LIKE ? AND LOWER(t.payment_status) <> ?
       GROUP BY t.product_name, t.store_name
       ORDER BY gmv DESC
       LIMIT 300`,
      [`${month}%`, `${month}%`, EXCLUDED_STATUS],
    ),
    query<RowDataPacket>(
      `SELECT t.store_name, COUNT(*) AS orders, COALESCE(SUM(t.qty), 0) AS qty,
              COALESCE(SUM(t.gmv), 0) AS gmv, COALESCE(SUM(t.commission), 0) AS commission,
              COUNT(DISTINCT s.host_id) AS hosts
       FROM tiktok_orders t
       INNER JOIN sessions s ON s.id = t.session_id
       WHERE s.date LIKE ? AND t.order_date LIKE ? AND LOWER(t.payment_status) <> ?
       GROUP BY t.store_name
       ORDER BY gmv DESC`,
      [`${month}%`, `${month}%`, EXCLUDED_STATUS],
    ),
  ]);
  return { products, stores };
}

export async function GET(req: Request) {
  const r = await requireUser();
  if (r.error) return r.error;
  const url = new URL(req.url);
  const month = url.searchParams.get('month') || '';
  if (!isValidMonth(month)) return fail('Bulan tidak valid.', 400);
  const format = url.searchParams.get('format');

  const prevMonth = previousMonth(month);
  const [all, previousAll, hosts, targets, statusRows] = await Promise.all([
    loadSessionsByMonth(month),
    loadSessionsByMonth(prevMonth),
    loadHosts(),
    query<RowDataPacket>('SELECT * FROM host_targets WHERE month = ?', [month]),
    query<RowDataPacket>('SELECT * FROM month_report_status WHERE month = ? LIMIT 1', [month]),
  ]);
  const hostList = hosts.filter((h) => h.role === 'host');

  const perHost = hostList
    .map((host) => ({ host, agg: aggregate(all, undefined, undefined, host.id) }))
    .sort((x, y) => y.agg.gmv - x.agg.gmv || x.host.name.localeCompare(y.host.name));

  const previousPerHost = hostList.map((host) => ({
    host,
    agg: aggregate(previousAll, undefined, undefined, host.id),
  }));

  const totals = aggregate(all);
  const previousTotals = aggregate(previousAll);
  const dailyTrend = dailySeries(all, month);
  const previousDaily = dailySeries(previousAll, prevMonth);
  const targetTotal = targets.reduce((acc, t) => acc + Number(t.target_gmv || 0), 0);
  const targetSessions = targets.reduce((acc, t) => acc + Number(t.target_sessions || 0), 0);

  if (format === 'csv') {
    if ((r.user.role !== 'admin' && r.user.role !== 'owner')) return fail('Akses ditolak.', 403);
    const csv = buildMonthlyReportCsv(month, perHost);
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="rekap-hostlive-${month}.csv"`,
      },
    });
  }

  if (format === 'xlsx') {
    if ((r.user.role !== 'admin' && r.user.role !== 'owner')) return fail('Akses ditolak.', 403);
    const { products, stores } = await loadProductStore(month);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Hostlive';
    workbook.created = new Date();

    const addSheet = (name: string, headers: string[], rows: (string | number)[][]) => {
      const sheet = workbook.addWorksheet(name);
      sheet.addRow(headers);
      sheet.getRow(1).font = { bold: true };
      sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF9' } };
      for (const row of rows) sheet.addRow(row);
      sheet.columns.forEach((col) => { col.width = 18; });
      return sheet;
    };

    addSheet(
      'Ringkasan',
      ['Metrik', 'Bulan Ini', 'Bulan Sebelumnya', 'Delta'],
      [
        ['Bulan', month, prevMonth, ''],
        ['GMV', totals.gmv, previousTotals.gmv, totals.gmv - previousTotals.gmv],
        ['Komisi', totals.commission, previousTotals.commission, totals.commission - previousTotals.commission],
        ['Sesi Utama', totals.sessions, previousTotals.sessions, totals.sessions - previousTotals.sessions],
        ['Closing', totals.closings, previousTotals.closings, totals.closings - previousTotals.closings],
        ['Target GMV', targetTotal, '', ''],
        ['Capaian Target (%)', targetTotal > 0 ? ((totals.gmv / targetTotal) * 100).toFixed(1) : '0', '', ''],
      ],
    );

    addSheet(
      'Per Host',
      ['Host', 'Status', 'Sesi', 'Backup', 'Jam Utama', 'Jam Backup', 'Viewers', 'GMV', 'Komisi', 'Closing', 'Terverifikasi', 'Target GMV', 'Capaian (%)'],
      perHost.map(({ host, agg }) => {
        const target = Number(targets.find((t) => String(t.host_id) === host.id)?.target_gmv || 0);
        return [
          host.name,
          host.active ? 'Aktif' : 'Nonaktif',
          agg.sessions,
          agg.backupSessions,
          Number((agg.minutes / 60).toFixed(1)),
          Number((agg.backupMinutes / 60).toFixed(1)),
          agg.viewers,
          agg.gmv,
          agg.commission,
          agg.closings,
          agg.verified,
          target,
          target > 0 ? Number(((agg.gmv / target) * 100).toFixed(1)) : 0,
        ];
      }),
    );

    addSheet(
      'Harian',
      ['Tanggal', 'GMV', 'Komisi', 'Sesi', 'Closing'],
      dailyTrend.map((d) => [d.date, d.gmv, d.commission, d.sessions, d.closings]),
    );

    addSheet(
      'Produk',
      ['Produk', 'Toko', 'Host', 'Order', 'Qty', 'GMV', 'Komisi'],
      products.map((p) => [
        String(p.product_name),
        String(p.store_name || ''),
        Number(p.hosts || 0),
        Number(p.orders || 0),
        Number(p.qty || 0),
        Number(p.gmv || 0),
        Number(p.commission || 0),
      ]),
    );

    addSheet(
      'Toko',
      ['Toko', 'Host', 'Order', 'Qty', 'GMV', 'Komisi'],
      stores.map((st) => [
        String(st.store_name || ''),
        Number(st.hosts || 0),
        Number(st.orders || 0),
        Number(st.qty || 0),
        Number(st.gmv || 0),
        Number(st.commission || 0),
      ]),
    );

    addSheet(
      'Target',
      ['Host', 'Target GMV', 'Target Sesi'],
      targets.map((t) => {
        const host = hosts.find((h) => h.id === String(t.host_id));
        return [host?.name || String(t.host_id), Number(t.target_gmv || 0), Number(t.target_sessions || 0)];
      }),
    );

    const buffer = await workbook.xlsx.writeBuffer();
    return new Response(buffer as ArrayBuffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="rekap-hostlive-${month}.xlsx"`,
      },
    });
  }

  if ((r.user.role !== 'admin' && r.user.role !== 'owner')) {
    return ok({
      month,
      leaderboard: backupLeaderboard(all, month),
      dailyTrend,
      studioBreakdown: studioBreakdown(all, month),
      mine: {
        totals: aggregate(all, undefined, undefined, r.user.id),
        daily: dailyAggregate(all, r.user.id, month),
      },
    });
  }

  const todayJakarta = jakartaDate();
  const isCurrentMonth = todayJakarta.startsWith(month);
  const elapsedDays = isCurrentMonth ? Number(todayJakarta.slice(8, 10)) : daysInMonth(month);
  const totalDays = daysInMonth(month);
  const projectedGmv = elapsedDays > 0 ? Math.round((totals.gmv / elapsedDays) * totalDays) : 0;

  const activeDays = dailyTrend.filter((d) => d.sessions > 0 || d.gmv > 0);
  const bestDay = activeDays.length ? activeDays.reduce((a, b) => (b.gmv > a.gmv ? b : a)) : null;
  const worstDay = activeDays.length ? activeDays.reduce((a, b) => (b.gmv < a.gmv ? b : a)) : null;

  const growth = perHost
    .map(({ host, agg }) => {
      const prev = previousPerHost.find((p) => p.host.id === host.id)?.agg.gmv || 0;
      const delta = agg.gmv - prev;
      const pct = prev > 0 ? (delta / prev) * 100 : (agg.gmv > 0 ? 100 : 0);
      return { name: host.name, current: agg.gmv, previous: prev, delta, pct };
    })
    .sort((a, b) => b.pct - a.pct);

  const gmvPerHour = perHost
    .filter(({ agg }) => agg.minutes > 0)
    .map(({ host, agg }) => ({
      name: host.name,
      value: Math.round(agg.gmv / (agg.minutes / 60)),
      minutes: agg.minutes,
    }))
    .sort((a, b) => b.value - a.value);

  const { products, stores } = await loadProductStore(month);

  const [qualityRows, adjustmentRows] = await Promise.all([
    query<RowDataPacket>(
      `SELECT
         SUM(CASE WHEN status = 'selesai' AND verified = 0 AND cover_of IS NULL THEN 1 ELSE 0 END) AS unverified,
         SUM(CASE WHEN status = 'selesai' AND cover_of IS NULL AND (gmv IS NULL OR viewers IS NULL) THEN 1 ELSE 0 END) AS no_result
       FROM sessions
       WHERE date LIKE ?`,
      [`${month}%`],
    ),
    query<RowDataPacket>(
      `SELECT COUNT(*) AS c, COALESCE(SUM(gap_gmv), 0) AS gap
       FROM order_adjustments
       WHERE detected_month = ?`,
      [month],
    ),
  ]);

  const [unmatchedRow] = await Promise.all([
    query<RowDataPacket>(
      `SELECT COUNT(*) AS c, COALESCE(SUM(gmv), 0) AS gmv
       FROM tiktok_orders
       WHERE session_id IS NULL AND order_date LIKE ? AND LOWER(payment_status) <> ?`,
      [`${month}%`, EXCLUDED_STATUS],
    ),
  ]).then((res) => res[0]);

  const quality = {
    unverifiedSessions: Number(qualityRows[0]?.unverified || 0),
    sessionsWithoutResult: Number(qualityRows[0]?.no_result || 0),
    unmatchedOrders: Number(unmatchedRow?.c || 0),
    unmatchedGmv: Number(unmatchedRow?.gmv || 0),
    adjustments: Number(adjustmentRows[0]?.c || 0),
    adjustmentsGap: Number(adjustmentRows[0]?.gap || 0),
  };

  const statusRow = statusRows[0];

  return ok({
    month,
    totals,
    perHost,
    targets,
    previous: {
      month: prevMonth,
      totals: previousTotals,
      dailyTrend: previousDaily,
      perHost: previousPerHost.map(({ host, agg }) => ({ hostId: host.id, gmv: agg.gmv })),
    },
    targetSummary: {
      targetGmv: targetTotal,
      targetSessions,
      achievedGmv: totals.gmv,
      achievementPct: targetTotal > 0 ? (totals.gmv / targetTotal) * 100 : 0,
      hostsWithTarget: targets.length,
      hostsBelowTarget: perHost.filter(({ host, agg }) => {
        const target = Number(targets.find((t) => String(t.host_id) === host.id)?.target_gmv || 0);
        return target > 0 && agg.gmv < target;
      }).length,
      hostsWithoutTarget: hostList.length - targets.length,
    },
    leaderboard: backupLeaderboard(all, month),
    dailyTrend,
    studioBreakdown: studioBreakdown(all, month),
    weekly: weeklySeries(dailyTrend),
    quality,
    topProducts: products.slice(0, 5).map((p) => ({
      productName: String(p.product_name),
      storeName: String(p.store_name || ''),
      orders: Number(p.orders || 0),
      qty: Number(p.qty || 0),
      gmv: Number(p.gmv || 0),
      commission: Number(p.commission || 0),
      hosts: Number(p.hosts || 0),
    })),
    topStores: stores.slice(0, 5).map((s) => ({
      storeName: String(s.store_name || ''),
      orders: Number(s.orders || 0),
      qty: Number(s.qty || 0),
      gmv: Number(s.gmv || 0),
      commission: Number(s.commission || 0),
      hosts: Number(s.hosts || 0),
    })),
    insights: {
      bestDay,
      worstDay,
      projectedGmv,
      elapsedDays,
      totalDays,
      topGrowth: growth[0] || null,
      topDecline: growth[growth.length - 1] || null,
      gmvPerHour: gmvPerHour[0] || null,
    },
    status: statusRow
      ? {
          status: String(statusRow.status),
          note: statusRow.note || null,
          finalizedBy: statusRow.finalized_by || null,
          finalizedAt: statusRow.finalized_at ? Number(statusRow.finalized_at) : null,
        }
      : { status: 'draft', note: null, finalizedBy: null, finalizedAt: null },
    mine: null,
  });
}

import ExcelJS from 'exceljs';
import type { RowDataPacket } from 'mysql2/promise';
import { requireUser, ok, fail } from '@/lib/http';
import { inTransaction } from '@/lib/db';
import { loadMonthlyReportInputs, readMonthlyReportSnapshot } from '@/lib/monthly-report-inputs';
import { mapSession } from '@/lib/mappers';
import {
  aggregate,
  backupLeaderboard,
  buildHostMonthlyReport,
  buildMonthlyReportCsv,
  dailySeries,
  studioBreakdown,
} from '@/lib/reports';
import { isValidMonth } from '@/lib/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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

export async function GET(req: Request) {
  const r = await requireUser();
  if (r.error) return r.error;
  const url = new URL(req.url);
  const month = url.searchParams.get('month') || '';
  if (!isValidMonth(month)) return fail('Bulan tidak valid.', 400);
  const format = url.searchParams.get('format');
  if (r.user.role !== 'admin') {
    if (format === 'csv' || format === 'xlsx') return fail('Akses ditolak.', 403);
    const sessions = await inTransaction(async (connection) => {
      const [statuses] = await connection.execute<RowDataPacket[]>(
        'SELECT status, snapshot_json FROM month_report_status WHERE month = ?', [month],
      );
      const snapshot = readMonthlyReportSnapshot(statuses[0]);
      if (snapshot) return snapshot.all;
      const [rows] = await connection.execute<RowDataPacket[]>(
        'SELECT * FROM sessions WHERE date LIKE ? ORDER BY started_at DESC', [month + '%'],
      );
      return rows.map(mapSession);
    });
    return ok(buildHostMonthlyReport(sessions, month, r.user.id));
  }

  const { report, statusRow } = await inTransaction(async (connection) => {
    const [[statusRow]] = await connection.execute<RowDataPacket[]>('SELECT * FROM month_report_status WHERE month = ?', [month]);
    const report = readMonthlyReportSnapshot(statusRow) ?? await loadMonthlyReportInputs(connection, month);
    return { report, statusRow };
  });
  const { all, previousAll, hosts, targets, prevMonth, products, stores, quality } = report;
  const hostList = hosts.filter((h) => h.role === 'host');

  const hostAggregate = (sessions: typeof all, period: string, id: string) => {
    const totals = aggregate(sessions, undefined, undefined, id);
    for (const row of report.performerTransfers ?? []) {
      if (!String(row.date).startsWith(period)) continue;
      const multiplier = row.performerId === id ? 1 : row.ownerId === id ? -1 : 0;
      totals.gmv += multiplier * Number(row.gmv);
      totals.commission += multiplier * Number(row.commission);
      totals.closings += multiplier * Number(row.closings);
    }
    return totals;
  };
  const perHost = hostList
    .map((host) => ({ host, agg: hostAggregate(all, month, host.id) }))
    .sort((x, y) => y.agg.gmv - x.agg.gmv || x.host.name.localeCompare(y.host.name));

  const previousPerHost = hostList.map((host) => ({
    host,
    agg: hostAggregate(previousAll, prevMonth, host.id),
  }));

  const totals = aggregate(all);
  const previousTotals = aggregate(previousAll);
  const dailyTrend = dailySeries(all, month);
  const previousDaily = dailySeries(previousAll, prevMonth);
  const targetTotal = targets.reduce((acc, t) => acc + Number(t.target_gmv || 0), 0);
  const targetSessions = targets.reduce((acc, t) => acc + Number(t.target_sessions || 0), 0);

  if (format === 'csv') {
    const csv = buildMonthlyReportCsv(month, perHost);
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="rekap-hostlive-${month}.csv"`,
      },
    });
  }

  if (format === 'xlsx') {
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

  const todayJakarta = report.asOf;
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

import type { Aggregate, Session } from './types';
import { fmtDate } from './time';

const emptyAgg = (): Aggregate => ({
  sessions: 0, minutes: 0, viewers: 0, gmv: 0, commission: 0, closings: 0,
  verified: 0, backupSessions: 0, backupMinutes: 0,
});

/** Durasi efektif (PRD 8): sesi utama dikurangi durasi backup selesai, min 0. */
export function effectiveMs(s: Session, all: Session[]): number {
  if (!s.endedAt) return 0;
  const bruto = Math.max(0, s.endedAt - s.startedAt);
  if (s.coverOf) return bruto;
  const ranges=all.filter(c=>c.coverOf===s.id&&c.status==='selesai'&&c.endedAt!=null).map(c=>[Math.max(s.startedAt,c.startedAt),Math.min(s.endedAt!,c.endedAt!)]).filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0]);
  let covered=0,cursor=s.startedAt;
  for(const [start,end] of ranges){covered+=Math.max(0,end-Math.max(start,cursor));cursor=Math.max(cursor,end);}

  return Math.max(0, bruto - covered);
}

/** Hanya sesi selesai dengan date di rentang inklusif. */
export function aggregate(all: Session[], from?: string, to?: string, hostId?: string): Aggregate {
  const a = emptyAgg();
  let msMain = 0;
  let msBackup = 0;
  for (const s of all) {
    if (s.status !== 'selesai') continue;
    if (from && s.date < from) continue;
    if (to && s.date > to) continue;
    if (hostId && s.hostId !== hostId) continue;
    if (s.coverOf) {
      a.backupSessions++;
      msBackup += (s.endedAt || s.startedAt) - s.startedAt;
      continue;
    }
    a.sessions++;
    msMain += effectiveMs(s, all);
    a.viewers += s.viewers || 0;
    a.gmv += s.gmv || 0;
    a.commission += s.commission || 0;
    a.closings += s.closings || 0;
    if (s.verified) a.verified++;
  }
  a.minutes = Math.round(msMain / 60000);
  a.backupMinutes = Math.round(msBackup / 60000);
  return a;
}

/** Agregat harian per host: hanya tanggal yang punya sesi selesai, urut turun. */
export function dailyAggregate(sessions: Session[], hostId: string, month: string) {
  const byDate = new Map<string, Session[]>();
  for (const s of sessions) {
    if (s.hostId !== hostId || s.status !== 'selesai') continue;
    if (!s.date.startsWith(month)) continue;
    const arr = byDate.get(s.date) || [];
    arr.push(s);
    byDate.set(s.date, arr);
  }
  return [...byDate.keys()].sort().reverse().map((date) => ({ date, agg: aggregate(sessions, date, date, hostId) }));
}

/** Leaderboard backup: 5 teratas per kategori, urut jumlah turun lalu nama. */
export function backupLeaderboard(sessions: Session[], month: string) {
  const covering = new Map<string, { name: string; count: number; minutes: number }>();
  const covered = new Map<string, { name: string; count: number; minutes: number }>();
  for (const s of sessions) {
    if (!s.coverOf || s.status !== 'selesai' || !s.endedAt) continue;
    if (!s.date.startsWith(month)) continue;
    const mins = Math.round((s.endedAt - s.startedAt) / 60000);
    const a = covering.get(s.hostName) || { name: s.hostName, count: 0, minutes: 0 };
    a.count++;
    a.minutes += mins;
    covering.set(s.hostName, a);
    const parent = sessions.find((p) => p.id === s.coverOf);
    const cname = parent ? parent.hostName : s.coversHostName;
    if (cname) {
      const b = covered.get(cname) || { name: cname, count: 0, minutes: 0 };
      b.count++;
      b.minutes += mins;
      covered.set(cname, b);
    }
  }
  const top = (m: Map<string, { name: string; count: number; minutes: number }>) =>
    [...m.values()].sort((x, y) => y.count - x.count || x.name.localeCompare(y.name)).slice(0, 5);
  return { covering: top(covering), covered: top(covered) };
}


/** Tren harian GMV/komisi/sesi utama (hanya sesi selesai) untuk 1 bulan penuh. */
export function dailySeries(sessions: Session[], month: string) {
  const map = new Map<string, { gmv: number; commission: number; sessions: number; closings: number }>();
  for (const s of sessions) {
    if (s.status !== 'selesai' || s.coverOf) continue;
    if (!s.date.startsWith(month)) continue;
    const cur = map.get(s.date) || { gmv: 0, commission: 0, sessions: 0, closings: 0 };
    cur.gmv += s.gmv || 0;
    cur.commission += s.commission || 0;
    cur.closings += s.closings || 0;
    cur.sessions += 1;
    map.set(s.date, cur);
  }
  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`;
    const v = map.get(date) || { gmv: 0, commission: 0, sessions: 0, closings: 0 };
    return { date, ...v };
  });
}

/** Kontribusi GMV per studio (sesi utama selesai) dalam 1 bulan. */
export function studioBreakdown(sessions: Session[], month: string) {
  const map = new Map<string, { name: string; gmv: number; commission: number; sessions: number }>();
  for (const s of sessions) {
    if (s.status !== 'selesai' || s.coverOf) continue;
    if (!s.date.startsWith(month)) continue;
    const cur = map.get(s.studioId) || { name: s.studioName, gmv: 0, commission: 0, sessions: 0 };
    cur.gmv += s.gmv || 0;
    cur.commission += s.commission || 0;
    cur.sessions += 1;
    map.set(s.studioId, cur);
  }
  return [...map.values()].sort((a, b) => b.gmv - a.gmv);
}

export function buildHostMonthlyReport(sessions: Session[], month: string, hostId: string) {
  const { commission: _commission, ...totals } = aggregate(sessions, undefined, undefined, hostId);
  return {
    month,
    leaderboard: backupLeaderboard(sessions, month),
    dailyTrend: dailySeries(sessions, month).map(({ commission: _commission, ...day }) => day),
    studioBreakdown: studioBreakdown(sessions, month).map(({ commission: _commission, ...studio }) => studio),
    mine: {
      totals,
      daily: dailyAggregate(sessions, hostId, month).map(({ date, agg: { commission: _commission, ...agg } }) => ({ date, agg })),
    },
  };
}

const csvEscape = (v: unknown): string => {
  let s = String(v ?? '');
  // Cegah CSV/formula injection saat file dibuka di Excel:
  // prefix apostrof untuk sel yang dimulai karakter formula (kecuali angka negatif).
  if (!/^-?\d+(\.\d+)?$/.test(s) && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV rekap bulanan: BOM UTF-8 + CRLF (PRD 8). */
export function buildMonthlyReportCsv(
  month: string,
  rows: { host: { name: string; active: boolean }; agg: Aggregate }[],
): string {
  const head = ['Bulan', 'Host', 'Status', 'Sesi Utama', 'Sesi Backup', 'Jam Utama', 'Jam Backup',
    'Total Jam Kerja', 'Viewers', 'GMV (Rp)', 'Estimasi Komisi (Rp)', 'Closing', 'Terverifikasi'];
  const body = rows.map((r) => {
    const a = r.agg;
    return [month, r.host.name, r.host.active ? 'Aktif' : 'Nonaktif', a.sessions, a.backupSessions,
      (a.minutes / 60).toFixed(1), (a.backupMinutes / 60).toFixed(1),
      ((a.minutes + a.backupMinutes) / 60).toFixed(1), a.viewers, a.gmv, a.commission, a.closings, a.verified];
  });
  return '\uFEFF' + [head, ...body].map((r) => r.map(csvEscape).join(',')).join('\r\n');
}

export const fmtDateForCsv = fmtDate;

/** Aturan waktu (PRD bagian 5). Offset tetap +7 jam, tanpa DST. */

export const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
export const SLOT_LEAD_MIN = 10;
export const SLOT_MS = 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, '0');

/** Date "digeser" ke WIB; pakai getUTC* untuk membaca komponen WIB. */
export function jakartaNow(): Date {
  return new Date(Date.now() + WIB_OFFSET_MS);
}

export function jakartaDate(d: Date = jakartaNow()): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function jakartaMonth(d: Date = jakartaNow()): string {
  return jakartaDate(d).slice(0, 7);
}

export function jakartaMinutes(d: Date = jakartaNow()): number {
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export function hhmm(min: number): string {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

export function fmtDate(s: string): string {
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

export function fmtTime(ms: number, seconds = false): string {
  const d = new Date(ms + WIB_OFFSET_MS);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}${seconds ? ':' + pad(d.getUTCSeconds()) : ''}`;
}

/** Show recorded live times in WIB, including a date change across midnight. */
export function fmtActualSessionTime({ startedAt, endedAt }: { startedAt: number; endedAt: number | null }) {
  const startDate = jakartaDate(new Date(startedAt + WIB_OFFSET_MS));
  const start = fmtDate(startDate) + ' ' + fmtTime(startedAt, true) + ' WIB';
  if (endedAt === null) return start + ' ? belum selesai';
  const endDate = jakartaDate(new Date(endedAt + WIB_OFFSET_MS));
  const end = (endDate === startDate ? '' : fmtDate(endDate) + ' ') + fmtTime(endedAt, true) + ' WIB';
  return start + ' ? ' + end;
}

export function fmtDuration(ms: number): string {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}j ${m % 60}m`;
}

/** Slot yang ditampilkan: yang akhirnya sudah lewat disembunyikan. */
export function slotsFor(
  studio: { openHour: number; closeHour: number; dates24h: string[] },
  date: string,
  nowMin: number = jakartaMinutes(),
): number[] {
  const is24 = studio.dates24h.includes(date);
  const open = is24 ? 0 : studio.openHour;
  const close = is24 ? 24 : studio.closeHour;
  const out: number[] = [];
  for (let h = open; h < close; h++) {
    const m = h * 60;
    if (m + 60 <= nowMin) continue;
    out.push(m);
  }
  return out;
}

/** Slot bisa dimulai: sekarang >= mulai - 10 menit DAN < mulai + 60 menit. */
export function slotStartable(slotMin: number, nowMin: number = jakartaMinutes()): boolean {
  return nowMin >= slotMin - SLOT_LEAD_MIN && nowMin < slotMin + 60;
}

/** Sesi menggantung (PRD 5): berjalan > 2 jam, menunggu_hasil > 1 jam sejak ended_at. */
export function isHanging(
  s: { status: string; startedAt: number; endedAt: number | null;date?:string;slotEnd?:number },
  now: number = Date.now(),
): boolean {
  if (s.status === 'berjalan') {const end=s.date&&s.slotEnd!==undefined?Date.parse(s.date+'T00:00:00+07:00')+s.slotEnd*60000:NaN;return Number.isFinite(end)?now>Math.max(end+SLOT_MS,s.startedAt+2*SLOT_MS):now-s.startedAt>2*SLOT_MS;}
  if (s.status === 'menunggu_hasil') return !!s.endedAt && now - s.endedAt > SLOT_MS;
  return false;
}

export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidMonth(s: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(s)) return false;
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(5, 7));
  return y >= 2000 && m >= 1 && m <= 12;
}

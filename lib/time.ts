export const TZ_OFFSET_MIN = 7 * 60;

export type Slot = { start: string; end: string; startMin: number; endMin: number };

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

// BR-1: 24 slot tetap 00:00-01:00 .. 23:00-24:00
export const SLOTS: Slot[] = Array.from({ length: 24 }, (_, i) => ({
  start: `${pad(i)}:00`,
  end: i === 23 ? "24:00" : `${pad(i + 1)}:00`,
  startMin: i * 60,
  endMin: (i + 1) * 60,
}));

export function getSlot(start: string): Slot | undefined {
  return SLOTS.find((s) => s.start === start);
}

/** Waktu Jakarta sebagai Date yang digeser ke UTC — baca dengan getUTC* */
export function jakartaNow(now: Date = new Date()): Date {
  return new Date(now.getTime() + TZ_OFFSET_MIN * 60_000);
}

export function jakartaDate(now: Date = new Date()): string {
  const j = jakartaNow(now);
  return `${j.getUTCFullYear()}-${pad(j.getUTCMonth() + 1)}-${pad(j.getUTCDate())}`;
}

export function jakartaMonth(now: Date = new Date()): string {
  return jakartaDate(now).slice(0, 7);
}

export function jakartaMinutes(now: Date = new Date()): number {
  const j = jakartaNow(now);
  return j.getUTCHours() * 60 + j.getUTCMinutes();
}

export function jakartaTime(ms: number | null | undefined): string {
  if (ms == null) return "—";
  const j = new Date(ms + TZ_OFFSET_MIN * 60_000);
  return `${pad(j.getUTCHours())}:${pad(j.getUTCMinutes())}`;
}

export function jakartaDateOf(ms: number): string {
  return jakartaDate(new Date(ms));
}

/** BR-3: boleh mulai dari (mulai slot - 10 menit) sampai akhir slot */
export function isSlotStartable(slotStart: string, date: string, now: Date = new Date()): boolean {
  const slot = getSlot(slotStart);
  if (!slot) return false;
  if (jakartaDate(now) !== date) return false;
  const m = jakartaMinutes(now);
  return m >= slot.startMin - 10 && m < slot.endMin;
}

export function isValidDate(s: string | null | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function isValidMonth(s: string | null | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}$/.test(s)) return false;
  const [y, m] = s.split("-").map(Number);
  return y >= 2000 && m >= 1 && m <= 12;
}

export function monthRange(month: string): [string, string] {
  const [y, m] = month.split("-").map(Number);
  return [`${month}-01`, `${month}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`];
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

export function fmtDate(date: string): string {
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${y}`;
}

export function fmtMonth(month: string): string {
  const names = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];
  const [y, m] = month.split("-").map(Number);
  return `${names[m - 1]} ${y}`;
}

export function fmtDuration(ms: number | null | undefined): string {
  if (ms == null) return "—";
  const total = Math.max(0, Math.floor(ms / 60_000));
  return fmtMinutes(total);
}

export function fmtMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h ? `${h}j ${m}m` : `${m}m`;
}

const nf = new Intl.NumberFormat("id-ID");

export function fmtNum(n: number | null | undefined): string {
  return nf.format(n ?? 0);
}

export function fmtRp(n: number | null | undefined): string {
  return `Rp${nf.format(n ?? 0)}`;
}

/** BR sesi menggantung: berjalan > 2 jam, menunggu_hasil > 1 jam */
export const HANGING_RUNNING_MS = 2 * 3_600_000;
export const HANGING_WAITING_MS = 3_600_000;

export function isHanging(
  s: { status: string; started_at: number; ended_at: number | null },
  now: number = Date.now(),
): boolean {
  if (s.status === "berjalan") return now - s.started_at > HANGING_RUNNING_MS;
  if (s.status === "menunggu_hasil") {
    return s.ended_at != null && now - s.ended_at > HANGING_WAITING_MS;
  }
  return false;
}

/** Validasi manual (PRD bagian 10). Bukan Zod, sesuai kenyataan kode PRD. */

export const ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
export const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type HostRole = 'host' | 'admin';

/** Role akun: host atau admin. */
export function parseRole(v: unknown): HostRole | null {
  return v === 'host' || v === 'admin' ? v : null;
}

export const isValidId = (s: unknown): s is string => typeof s === 'string' && ID_RE.test(s);

/** Nama host: trim, 2-60 karakter, dipotong 60. */
export function parseHostName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const name = v.trim().slice(0, 60);
  return name.length >= 2 ? name : null;
}

/** Username: regex 3-32. */
export function parseUsername(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const u = v.trim();
  return USERNAME_RE.test(u) ? u : null;
}

/** Email opsional: kosong/null -> null; valid -> huruf kecil. */
export function parseEmail(v: unknown): { ok: true; value: string | null } | { ok: false } {
  if (v == null || v === '') return { ok: true, value: null };
  if (typeof v !== 'string') return { ok: false };
  const e = v.trim();
  if (e.length < 3 || e.length > 160 || !EMAIL_RE.test(e)) return { ok: false };
  return { ok: true, value: e.toLowerCase() };
}

/** Password baru: minimal 12 karakter, wajib mengandung huruf dan angka. */
export function parseNewPassword(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  if (v.length < 12 || v.length > 200) return null;
  if (!/[A-Za-z]/.test(v) || !/[0-9]/.test(v)) return null;
  return v;
}

/**
 * Angka hasil: bilangan bulat non-negatif hingga 1e12.
 * Format ribuan Indonesia boleh digunakan jika pengelompokannya benar.
 */
export function parseCount(v: unknown): number | null {
  if (typeof v === 'number') return Number.isSafeInteger(v) && v >= 0 && v <= 1e12 ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!/^\d+$/.test(s) && !/^\d{1,3}([._ ])\d{3}(?:\1\d{3})*$/.test(s)) return null;
  const n = Number(s.replace(/[._ ]/g, ''));
  return Number.isSafeInteger(n) && n >= 0 && n <= 1e12 ? n : null;
}

/** Catatan: trim, maks 500, kosong -> null. */
export function parseNote(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().slice(0, 500);
  return s.length ? s : null;
}

/** Nama studio: 2-40, spasi berulang diringkas. */
export function parseStudioName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().replace(/\s+/g, ' ');
  return s.length >= 2 && s.length <= 40 ? s : null;
}

/** Inisial: huruf awal maks 2 kata, fallback 'HL'. */
export function initialsOf(name: string): string {
  const w = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  const s = w.map((x) => x.charAt(0).toUpperCase()).join('');
  return s || 'HL';
}

/** Bulan: format YYYY-MM, tahun 2020-2099. */
export function isValidMonth(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const m = /^\d{4}-\d{2}$/.test(v);
  if (!m) return false;
  const [year, month] = v.split('-').map(Number);
  if (year < 2020 || year > 2099) return false;
  if (month < 1 || month > 12) return false;
  return true;
}

/** Sales results are owned by Excel import, never by a manual session request. */
export function hasManualSalesMetrics(body: Record<string, unknown>): boolean {
  return ['gmv', 'commission', 'closings'].some(key => Object.prototype.hasOwnProperty.call(body, key));
}

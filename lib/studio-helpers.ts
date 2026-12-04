import { isValidDate } from './time';
import { isValidId } from './validate';

/** Normalisasi dates24h: valid, unik, tersortir. */
export function normalizeDates(v: unknown): string[] | null {
  if (v == null) return [];
  if (!Array.isArray(v)) return null;
  const out: string[] = [];
  for (const x of v) {
    if (typeof x !== 'string' || !isValidDate(x)) return null;
    if (!out.includes(x)) out.push(x);
  }
  return out.sort();
}

/** allowedHostIds: null = semua host; array string tanpa cek keberadaan (PRD 7.9). */
export function normalizeAllowed(v: unknown): string[] | null | undefined {
  if (v === null) return null;
  if (!Array.isArray(v)) return undefined;
  return v.filter(isValidId) as string[];
}

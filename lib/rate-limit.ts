/* Rate limiter in-memory sederhana (cukup untuk satu proses Node — model deploy PRD).
   Untuk multi-instance, ganti dengan Redis. */

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

// Bersihkan entri kedaluwarsa sesekali agar Map tidak tumbuh tanpa batas.
let lastPrune = Date.now();
function prune(now: number) {
  if (now - lastPrune < 60_000) return;
  lastPrune = now;
  for (const [k, b] of buckets) if (now >= b.resetAt) buckets.delete(k);
}

export type RateResult = { ok: true } | { ok: false; retryAfterMs: number };

/** Catat satu percobaan untuk `key`; tolak bila melebihi `limit` dalam `windowMs`. */
export function rateLimit(key: string, limit: number, windowMs: number): RateResult {
  const now = Date.now();
  prune(now);
  const b = buckets.get(key);
  if (!b || now >= b.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }
  if (b.count >= limit) return { ok: false, retryAfterMs: b.resetAt - now };
  b.count++;
  return { ok: true };
}

/** Reset bucket (mis. setelah login sukses). */
export function resetRateLimit(key: string): void {
  buckets.delete(key);
}

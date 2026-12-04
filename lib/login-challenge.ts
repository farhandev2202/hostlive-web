import { randomBytes } from 'node:crypto';
import { execute, query } from './db';
import type { RowDataPacket } from 'mysql2/promise';

/**
 * Challenge 2FA setelah password benar.
 *
 * Disimpan di database (bukan in-memory) supaya tetap valid antar-route,
 * antar-restart, dan aman bila suatu saat multi-instance. Umur pendek, sekali
 * pakai, dan dibatasi jumlah percobaannya.
 */
export const CHALLENGE_TTL_MS = 5 * 60 * 1000;
export const MAX_ATTEMPTS = 5;

export async function createChallenge(hostId: string): Promise<string> {
  const now = Date.now();
  const id = randomBytes(24).toString('hex');
  // Bersihkan challenge kedaluwarsa sekalian (murah, tabelnya kecil).
  execute('DELETE FROM login_challenges WHERE expires_at < ?', [now]).catch(() => {});
  await execute(
    'INSERT INTO login_challenges (id, host_id, expires_at, attempts, created_at) VALUES (?, ?, ?, 0, ?)',
    [id, hostId, now + CHALLENGE_TTL_MS, now],
  );
  return id;
}

export async function getChallenge(id: string): Promise<{ hostId: string } | null> {
  if (!id) return null;
  const rows = await query<RowDataPacket>(
    'SELECT host_id FROM login_challenges WHERE id = ? AND expires_at > ? LIMIT 1',
    [id, Date.now()],
  );
  return rows.length ? { hostId: rows[0].host_id } : null;
}

/** Catat satu percobaan kode; false bila kuota habis (challenge langsung dibuang). */
export async function registerAttempt(id: string): Promise<boolean> {
  await execute(
    'UPDATE login_challenges SET attempts = attempts + 1 WHERE id = ? AND expires_at > ?',
    [id, Date.now()],
  );
  const rows = await query<RowDataPacket>('SELECT attempts FROM login_challenges WHERE id = ? LIMIT 1', [id]);
  if (!rows.length) return false;
  if (Number(rows[0].attempts) > MAX_ATTEMPTS) {
    await consumeChallenge(id);
    return false;
  }
  return true;
}

export async function consumeChallenge(id: string): Promise<void> {
  execute('DELETE FROM login_challenges WHERE id = ?', [id]).catch(() => {});
}

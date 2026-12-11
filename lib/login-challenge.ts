import { randomBytes } from 'node:crypto';
import { execute } from './db';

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

import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { query, execute } from './db';
import { mapHost } from './mappers';
import type { Host } from './types';

export const COOKIE_NAME = 'hostlive_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 hari
/** Sesi dianggap mati bila tidak dipakai selama ini (idle timeout). */
export const SESSION_IDLE_MS = 8 * 60 * 60 * 1000; // 8 jam
/** Seberapa sering last_seen_at ditulis ulang (hindari 1 UPDATE per request). */
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

/** Token disimpan sebagai hash SHA-256; bocornya isi tabel tidak langsung memberi sesi. */
const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export async function createSessionToken(hostId: string, connection?: PoolConnection): Promise<{ token: string; expiresAt: number }> {
  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  const insert = connection ? connection.execute.bind(connection) : execute;
  await insert(
    'INSERT INTO auth_sessions (token, host_id, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?)',
    [hashToken(token), hostId, expiresAt, now, now],
  );
  return { token, expiresAt };
}

export async function deleteSessionToken(token: string): Promise<void> {
  await execute('DELETE FROM auth_sessions WHERE token = ?', [hashToken(token)]);
}

/** Hapus semua token milik host (dipakai saat ganti password / nonaktif / arsip). */
export async function revokeHostTokens(hostId: string): Promise<void> {
  await execute('DELETE FROM auth_sessions WHERE host_id = ?', [hostId]);
  await execute('DELETE FROM login_challenges WHERE host_id = ?', [hostId]);
}

/**
 * Ambil user dari cookie. Valid bila token ada, belum kedaluwarsa, belum idle
 * terlalu lama, dan host tidak diarsipkan (PRD 7.1 langkah 6).
 */
export async function getCurrentUser(): Promise<Host | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;

  const tokenHash = hashToken(token);
  const now = Date.now();
  const rows = await query<RowDataPacket>(
    `SELECT h.*, a.last_seen_at AS session_last_seen FROM auth_sessions a
     JOIN hosts h ON h.id = a.host_id
     WHERE a.token = ? AND a.expires_at > ? AND a.last_seen_at > ? AND h.archived = 0 AND h.active = 1 AND h.role IN ('host','admin')`,
    [tokenHash, now, now - SESSION_IDLE_MS],
  );
  if (!rows.length) return null;

  // Perpanjang idle timeout secara berkala (bukan tiap request).
  const lastSeen = Number(rows[0].session_last_seen || 0);
  if (now - lastSeen > TOUCH_INTERVAL_MS) {
    execute('UPDATE auth_sessions SET last_seen_at = ? WHERE token = ?', [now, tokenHash]).catch(() => {});
  }

  return mapHost(rows[0]);
}

export const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

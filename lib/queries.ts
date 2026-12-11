import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { query } from './db';
import { attachDailyOperations } from './studio-adaptive-db';
import { jakartaDate } from './time';
import { mapHost, mapSession, mapStudio } from './mappers';
import type { Host, Session, Studio } from './types';

export async function loadSessionById(id: string, connection?: PoolConnection): Promise<Session | null> {
  const sql = 'SELECT * FROM sessions WHERE id = ? LIMIT 1';
  const rows = connection
    ? (await connection.execute<RowDataPacket[]>(sql + ' FOR UPDATE', [id]))[0]
    : await query<RowDataPacket>(sql, [id]);
  return rows.length ? mapSession(rows[0]) : null;
}

/** Semua sesi (dipakai validasi server: PRD 7.2 memuat sesi terbuka + hari ini). */
export async function loadAllSessions(): Promise<Session[]> {
  const rows = await query<RowDataPacket>('SELECT * FROM sessions ORDER BY started_at DESC');
  return rows.map(mapSession);
}

export async function loadSessionsByMonth(month: string): Promise<Session[]> {
  const rows = await query<RowDataPacket>('SELECT * FROM sessions WHERE date LIKE ? ORDER BY started_at DESC', [`${month}%`]);
  return rows.map(mapSession);
}

export async function loadSessionsByOwner(ownerUid: string): Promise<Session[]> {
  const rows = await query<RowDataPacket>('SELECT * FROM sessions WHERE owner_uid = ? ORDER BY started_at DESC', [ownerUid]);
  return rows.map(mapSession);
}

export async function loadRunningSessions(): Promise<Session[]> {
  const rows = await query<RowDataPacket>("SELECT * FROM sessions WHERE status = 'berjalan' ORDER BY started_at DESC");
  return rows.map(mapSession);
}

export async function loadStudio(id: string): Promise<Studio | null> {
  const rows = await query<RowDataPacket>('SELECT * FROM studios WHERE id = ? LIMIT 1', [id]);
  return rows.length ? (await attachDailyOperations([mapStudio(rows[0])],jakartaDate()))[0] : null;
}

export async function loadStudios(includeInactive = false): Promise<Studio[]> {
  const rows = await query<RowDataPacket>(
    `SELECT * FROM studios ${includeInactive ? '' : 'WHERE active = 1 AND archived = 0'} ORDER BY sort_order ASC`,
  );
  return attachDailyOperations(rows.map(mapStudio),jakartaDate());
}

export async function loadHostById(id: string): Promise<Host | null> {
  const rows = await query<RowDataPacket>('SELECT * FROM hosts WHERE id = ? LIMIT 1', [id]);
  return rows.length ? mapHost(rows[0]) : null;
}

export async function loadHosts(): Promise<Host[]> {
  const rows = await query<RowDataPacket>('SELECT * FROM hosts ORDER BY role ASC, name ASC');
  return rows.map(mapHost);
}

/** Sesi terbuka + semua sesi bertanggal `today`, untuk validasi start/cover (PRD 7.2).
 *  Menggantikan `loadAllSessions()` yang menarik seluruh tabel. */
export async function loadSessionsForValidation(today: string): Promise<Session[]> {
  const rows = await query<RowDataPacket>(
    "SELECT * FROM sessions WHERE status IN ('berjalan','menunggu_hasil') OR date = ? ORDER BY started_at DESC",
    [today],
  );
  return rows.map(mapSession);
}

/** Semua sesi terbuka (berjalan / menunggu_hasil). Dipakai validasi stop. */
export async function loadOpenSessions(): Promise<Session[]> {
  const rows = await query<RowDataPacket>(
    "SELECT * FROM sessions WHERE status IN ('berjalan','menunggu_hasil') ORDER BY started_at DESC",
  );
  return rows.map(mapSession);
}

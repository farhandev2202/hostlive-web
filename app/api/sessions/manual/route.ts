import { randomBytes } from 'node:crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { query, execute, isDuplicateKey } from '@/lib/db';
import { requireAdmin, ok, fail, readJson } from '@/lib/http';
import { loadSessionById } from '@/lib/queries';
import { isValidDate } from '@/lib/time';
import { isValidId, parseCount, parseNote } from '@/lib/validate';
import {withLiveMutation} from '@/lib/live-mutation';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function toMinutes(value: unknown): number | null {
  if (typeof value !== 'string' || !TIME_RE.test(value)) return null;
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Input sesi manual oleh admin — dipakai saat host tidak bisa start/stop dari app
 * (mis. gangguan perangkat/aplikasi). Sesi langsung dicatat sebagai `selesai`.
 */
export async function POST(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;
  const admin = r.user;
  const body = await readJson(req);

  const hostId = String(body.hostId ?? '');
  const studioId = String(body.studioId ?? '');
  const date = String(body.date ?? '');
  const slotStart = toMinutes(body.startTime);
  const slotEnd = toMinutes(body.endTime);

  if (!isValidId(hostId)) return fail('Host tidak valid.', 400);
  if (!isValidId(studioId)) return fail('Studio tidak valid.', 400);
  if (!isValidDate(date)) return fail('Tanggal tidak valid (YYYY-MM-DD).', 400);
  if (slotStart === null || slotEnd === null) return fail('Jam mulai/selesai tidak valid (HH:MM).', 400);
  if (slotEnd <= slotStart) return fail('Jam selesai harus lebih besar dari jam mulai.', 400);

  return withLiveMutation(async()=>{
  const locked=await query<RowDataPacket>("SELECT month FROM month_report_status WHERE month=? AND status='final'",[date.slice(0,7)]);if(locked.length)return fail('Laporan bulan telah final.',409);
  const hostRows = await query<RowDataPacket>(
    'SELECT id, name, initials, role, active, archived FROM hosts WHERE id = ? LIMIT 1',
    [hostId],
  );
  const host = hostRows[0];
  if (!host) return fail('Host tidak ditemukan.', 404);
  if (host.role!=='host'||host.archived || !host.active) return fail('Host tidak aktif/arsip.', 400);

  const studioRows = await query<RowDataPacket>(
    'SELECT id, name, active FROM studios WHERE id = ? LIMIT 1',
    [studioId],
  );
  const studio = studioRows[0];
  if (!studio) return fail('Studio tidak ditemukan.', 404);
  if(!studio.active)return fail('Studio tidak aktif.',409);

  const openRows = await query<RowDataPacket>(
    "SELECT id FROM sessions WHERE host_id = ? AND status IN ('berjalan','menunggu_hasil') LIMIT 1",
    [hostId],
  );
  if (openRows.length) {
    return fail('Host ini masih punya sesi terbuka. Selesaikan sesi tersebut terlebih dahulu.', 409);
  }

  const overlapStudio = await query<RowDataPacket>(
    `SELECT id, host_name FROM sessions
     WHERE studio_id = ? AND date = ? AND cover_of IS NULL
       AND slot_start < ? AND slot_end > ?
     LIMIT 1`,
    [studioId, date, slotEnd, slotStart],
  );
  if (overlapStudio.length) {
    return fail(
      `Slot studio bertabrakan dengan sesi ${overlapStudio[0].host_name} pada jam tersebut.`,
      409,
    );
  }

  const overlapHost = await query<RowDataPacket>(
    `SELECT id FROM sessions
     WHERE host_id = ? AND date = ?
       AND slot_start < ? AND slot_end > ?
     LIMIT 1`,
    [hostId, date, slotEnd, slotStart],
  );
  if (overlapHost.length) {
    return fail('Host ini sudah punya sesi pada jam tersebut.', 409);
  }

  const viewers = parseCount(body.viewers ?? 0);
  const gmv = parseCount(body.gmv ?? 0);
  const commission = parseCount(body.commission ?? 0);
  const closings = parseCount(body.closings ?? 0);
  if (viewers === null || gmv === null || commission === null || closings === null) {
    return fail('Viewers/GMV/Komisi/Closing harus bilangan bulat non-negatif.', 400);
  }

  const note = parseNote(body.note);
  const verified = body.verified === true ? 1 : 0;
  const startedAt = Date.parse(`${date}T${body.startTime}:00+07:00`);
  const endedAt = Date.parse(`${date}T${body.endTime}:00+07:00`);
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt)) {
    return fail('Tanggal/jam tidak valid.', 400);
  }

  const now = Date.now();
  const id = `sess_manual_${now}_${randomBytes(3).toString('hex')}`;

  try {
    await execute(
      `INSERT INTO sessions
         (id, host_id, owner_uid, host_name, host_initials, studio_id, studio_name,
          date, slot_start, slot_end, started_at, ended_at, viewers, gmv, commission,
          closings, status, verified, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'selesai', ?, ?)`,
      [
        id,
        host.id,
        host.id,
        host.name,
        host.initials,
        studio.id,
        studio.name,
        date,
        slotStart,
        slotEnd,
        startedAt,
        endedAt,
        viewers,
        gmv,
        commission,
        closings,
        verified,
        note,
      ],
    );
  } catch (error) {
    if (isDuplicateKey(error)) {
      return fail('Slot sesi bertabrakan dengan data yang sudah ada.', 409);
    }
    throw error;
  }

  await writeAudit({
    actor: admin,
    action: 'session.manualCreate',
    entityType: 'session',
    entityId: id,
    summary: `Input sesi manual: ${host.name} · ${date} ${body.startTime}-${body.endTime} (${studio.name})`,
    after: { hostId, studioId, date, slotStart, slotEnd, viewers, gmv, commission, closings, verified, note },
  });

  return ok({ session: await loadSessionById(id) });
  });
}

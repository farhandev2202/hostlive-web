import { randomBytes } from 'node:crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { query, inTransaction, isDuplicateKey } from '@/lib/db';
import { requireAdmin, ok, fail, readJson } from '@/lib/http';
import {attachDailyOperations} from '@/lib/studio-adaptive-db';
import {sessionWorkChoices,validChoiceSlot,choiceForRange} from '@/lib/session-work-plan';
import {mapStudio} from '@/lib/mappers';
import {primaryAllowed} from '@/lib/studio-config';
import {slotMinute} from '@/lib/session-correction-form';
import { loadSessionById } from '@/lib/queries';
import { isValidDate } from '@/lib/time';
import {occupiedSlotEnd} from '@/lib/studio-adaptive';
import { isValidId, parseCount, parseNote, hasManualSalesMetrics } from '@/lib/validate';
import {withLiveMutation} from '@/lib/live-mutation';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function toMinutes(value: unknown): number | null {return typeof value==='string'?slotMinute(value):null}

/**
 * Input sesi manual oleh admin — dipakai saat host tidak bisa start/stop dari app
 * (mis. gangguan perangkat/aplikasi). Sesi langsung dicatat sebagai `selesai`.
 */
export async function POST(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;
  const admin = r.user;
  const body = await readJson(req);
  if (hasManualSalesMetrics(body)) return fail('GMV, komisi dan closing berasal dari import Excel. Hanya viewers dapat diisi manual.',400);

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
    'SELECT * FROM studios WHERE id = ? LIMIT 1',
    [studioId],
  );
  const studio = studioRows[0];
  if (!studio) return fail('Studio tidak ditemukan.', 404);
  if(!studio.active||studio.archived)return fail('Studio tidak aktif.',409);
  const [rules]=await attachDailyOperations([mapStudio(studio)],date);
  if(!primaryAllowed(rules,hostId))return fail('Host tidak diizinkan di studio ini.',403);
  const choices=sessionWorkChoices(rules,date);
  const choice=typeof body.workChoice==='string'?choices.find(c=>c.key===body.workChoice):choiceForRange(choices,slotStart,slotEnd);
  if(!choice||!validChoiceSlot(choice,slotStart,slotEnd))return fail('Jam sesi tidak sesuai opsi jam kerja. Muat ulang pilihan.',409);

  const openRows = await query<RowDataPacket>(
    "SELECT id FROM sessions WHERE host_id = ? AND status IN ('berjalan','menunggu_hasil') LIMIT 1",
    [hostId],
  );
  if (openRows.length) {
    return fail('Host ini masih punya sesi terbuka. Selesaikan sesi tersebut terlebih dahulu.', 409);
  }

  const overlapStudio = await query<RowDataPacket>(
    `SELECT id,host_name,date,slot_start,slot_end,ended_at,status,flexible_session FROM sessions
     WHERE studio_id=? AND date=? AND cover_of IS NULL AND slot_start<?`,[studioId,date,slotEnd],
  );
  const overlaps=(r:RowDataPacket)=>occupiedSlotEnd({date:String(r.date),slotStart:Number(r.slot_start),slotEnd:Number(r.slot_end),endedAt:r.ended_at===null?null:Number(r.ended_at),status:String(r.status),flexible:!!r.flexible_session})>slotStart;
  const conflict=overlapStudio.find(overlaps);
  if (conflict) {
    return fail(
      `Slot studio bertabrakan dengan sesi ${conflict.host_name} pada jam tersebut.`,
      409,
    );
  }

  const overlapHost = await query<RowDataPacket>(
    `SELECT id,date,slot_start,slot_end,ended_at,status,flexible_session FROM sessions
     WHERE host_id=? AND date=? AND slot_start<?`,[hostId,date,slotEnd],
  );
  if (overlapHost.some(overlaps)) {
    return fail('Host ini sudah punya sesi pada jam tersebut.', 409);
  }

  const viewers = parseCount(body.viewers);
  if (viewers === null) return fail('Viewers harus bilangan bulat non-negatif.',400);

  const note = parseNote(body.note);
  // New sessions remain unverified so Excel can supply sales results.
  const verified = 0;
  const day=Date.parse(date+'T00:00:00+07:00');
  const startedAt=day+slotStart*60000,endedAt=day+slotEnd*60000;
  if(endedAt>Date.now())return fail('Sesi manual hanya untuk sesi yang sudah selesai.',400);
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt)) {
    return fail('Tanggal/jam tidak valid.', 400);
  }

  const now = Date.now();
  const id = `sess_manual_${now}_${randomBytes(3).toString('hex')}`;

  try {
    await inTransaction(async (connection) => {
      await connection.execute(
        `INSERT INTO sessions
           (id, host_id, owner_uid, host_name, host_initials, studio_id, studio_name,
            date, slot_start, slot_end, flexible_session, started_at, ended_at, viewers, gmv, commission,
            closings, status, verified, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 'selesai', ?, ?)`,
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
          choice.duration===null?1:0,
          startedAt,
          endedAt,
          viewers,
          verified,
          note,
        ],
      );

      await writeAudit({
        actor: admin,
        action: 'session.manualCreate',
        entityType: 'session',
        entityId: id,
        summary: `Input sesi manual: ${host.name} · ${date} ${body.startTime}-${body.endTime} (${studio.name})`,
        after: { hostId, studioId, date, slotStart, slotEnd, workChoice:choice, viewers, verified, note },
      }, connection);
    });
  } catch (error) {
    if (isDuplicateKey(error)) {
      return fail('Slot sesi bertabrakan dengan data yang sudah ada.', 409);
    }
    throw error;
  }

  return ok({ session: await loadSessionById(id) });
  });
}

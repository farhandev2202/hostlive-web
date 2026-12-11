import { randomBytes } from 'node:crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { query, inTransaction, isDuplicateKey } from '@/lib/db';
import { requireAdmin, ok, fail, readJson } from '@/lib/http';
import {attachDailyOperations} from '@/lib/studio-adaptive-db';
import {sessionWorkChoices,validChoiceSlot,choiceForRange} from '@/lib/session-work-plan';
import {mapStudio} from '@/lib/mappers';
import {primaryAllowed} from '@/lib/studio-config';
import {liveDurationSlot,slotMinute} from '@/lib/session-correction-form';
import { loadSessionById } from '@/lib/queries';
import { isValidDate } from '@/lib/time';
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
  const start = toMinutes(body.startTime);
  const end = toMinutes(body.endTime);
  const modern=body.duration!==undefined;

  if (!isValidId(hostId)) return fail('Host tidak valid.', 400);
  if (!isValidId(studioId)) return fail('Studio tidak valid.', 400);
  if (!isValidDate(date)) return fail('Tanggal tidak valid (YYYY-MM-DD).', 400);
  if (start === null || end === null || start >= 1440 || (!modern && end <= start) || (end === start && body.duration !== 1440)) return fail('Jam mulai dan selesai tidak valid.', 400);
  const day=Date.parse(date+'T00:00:00+07:00');
  const startedAt=day+start*60000,endedAt=day+(end<=start?end+1440:end)*60000;
  const planned=modern?liveDurationSlot(date,startedAt,body.duration):{slotStart:start,slotEnd:end};
  if(!planned||!Number.isFinite(endedAt)||endedAt>Date.now())return fail('Pilih durasi yang valid dan isi sesi yang sudah selesai.',400);
  const {slotStart,slotEnd}=planned;

  return withLiveMutation(async()=>{
  const endMonth=new Date(endedAt-1+7*3600000).toISOString().slice(0,7);
  const locked=await query<RowDataPacket>("SELECT month FROM month_report_status WHERE month IN (?,?) AND status='final'",[date.slice(0,7),endMonth]);if(locked.length)return fail('Laporan bulan telah final.',409);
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
  const baseStudio=mapStudio(studio);
  const rules=modern?baseStudio:(await attachDailyOperations([baseStudio],date))[0];
  if(!primaryAllowed(rules,hostId))return fail('Host tidak diizinkan di studio ini.',403);
  const choices=modern?[]:sessionWorkChoices(rules,date);
  const choice=modern?undefined:typeof body.workChoice==='string'?choices.find(c=>c.key===body.workChoice):choiceForRange(choices,slotStart,slotEnd);
  if(!modern&&(!choice||!validChoiceSlot(choice,slotStart,slotEnd)))return fail('Jam sesi tidak sesuai opsi jam kerja. Muat ulang pilihan.',409);

  const openRows = await query<RowDataPacket>(
    "SELECT id FROM sessions WHERE host_id = ? AND status IN ('berjalan','menunggu_hasil') LIMIT 1",
    [hostId],
  );
  if (openRows.length) {
    return fail('Host ini masih punya sesi terbuka. Selesaikan sesi tersebut terlebih dahulu.', 409);
  }

  const overlapStudio = await query<RowDataPacket>(
    `SELECT id,host_name,date,slot_start,slot_end,ended_at,status,flexible_session FROM sessions
     WHERE studio_id=? AND cover_of IS NULL AND started_at<? AND (ended_at IS NULL OR ended_at>?)`,[studioId,endedAt,startedAt],
  );
  const conflict=overlapStudio[0];
  if (conflict) {
    return fail(
      `Slot studio bertabrakan dengan sesi ${conflict.host_name} pada jam tersebut.`,
      409,
    );
  }

  const overlapHost = await query<RowDataPacket>(
    `SELECT id,date,slot_start,slot_end,ended_at,status,flexible_session FROM sessions
     WHERE host_id=? AND started_at<? AND (ended_at IS NULL OR ended_at>?)`,[hostId,endedAt,startedAt],
  );
  if (overlapHost.length) {
    return fail('Host ini sudah punya sesi pada jam tersebut.', 409);
  }

  const viewers = parseCount(body.viewers);
  if (viewers === null) return fail('Viewers harus bilangan bulat non-negatif.',400);

  const note = parseNote(body.note);
  // New sessions remain unverified so Excel can supply sales results.
  const verified = 0;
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
          (modern?body.duration===1440:choice?.duration===null)?1:0,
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
        after: { hostId, studioId, date, slotStart, slotEnd, duration:body.duration, workChoice:choice, viewers, verified, note },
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

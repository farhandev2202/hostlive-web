import { db, initialsFor, type LiveSession, type User } from "./db";
import { sessionAt, openSessionOf, hostClash, scheduleByCell } from "./queries";
import { getSlot, isSlotStartable, jakartaDate } from "./time";
import { clampNote, parseCount } from "./validate";

export type Result = { ok: true } | { ok: false; err: string };

export const MSG = {
  invalid: "Studio atau slot waktu tidak valid.",
  active: "Masih ada sesi yang belum selesai. Selesaikan dulu sesi tersebut.",
  window: "Slot ini belum bisa dimulai. Sesi hanya bisa dimulai 10 menit sebelum slot sampai akhir slot.",
  taken: "Studio ini sudah dipakai host lain pada slot tersebut.",
  numbers: "Isi semua angka dengan benar — wajib diisi dan tidak boleh negatif.",
  noSession: "Sesi tidak ditemukan atau sudah berhenti.",
  hostInactive: "Host yang dipilih sedang nonaktif.",
  hostClash: "Host ini sudah memiliki jadwal di studio lain pada jam yang sama.",
  badDate: "Format tanggal tidak valid.",
  badSlot: "Slot waktu tidak valid.",
} as const;

/** §5.2 urutan cek: valid → sesi terbuka → jendela mulai → studio terpakai */
export function startSession(
  userId: number,
  studioId: number,
  slotStart: string,
  now: Date = new Date(),
): Result {
  const slot = getSlot(slotStart);
  const studioOk = db().prepare("SELECT id FROM studios WHERE id = ?").get(studioId);
  if (!slot || !studioOk) return { ok: false, err: MSG.invalid };

  if (openSessionOf(userId)) return { ok: false, err: MSG.active };

  const date = jakartaDate(now);
  if (!isSlotStartable(slotStart, date, now)) return { ok: false, err: MSG.window };

  if (sessionAt(studioId, date, slotStart)) return { ok: false, err: MSG.taken };

  db()
    .prepare(
      `INSERT INTO sessions (user_id, studio_id, date, slot_start, slot_end, started_at, status)
       VALUES (?,?,?,?,?,?,'berjalan')`,
    )
    .run(userId, studioId, date, slot.start, slot.end, now.getTime());
  return { ok: true };
}

export function stopSession(userId: number, sessionId: number, now: Date = new Date()): Result {
  const s = db()
    .prepare("SELECT * FROM sessions WHERE id = ? AND user_id = ? AND status = 'berjalan'")
    .get(sessionId, userId) as LiveSession | undefined;
  if (!s) return { ok: false, err: MSG.noSession };
  db()
    .prepare("UPDATE sessions SET status = 'menunggu_hasil', ended_at = ? WHERE id = ?")
    .run(now.getTime(), s.id);
  return { ok: true };
}

export function finishSession(
  userId: number,
  sessionId: number,
  raw: { viewers: unknown; gmv: unknown; commission: unknown; closings: unknown },
): Result {
  const s = db()
    .prepare("SELECT * FROM sessions WHERE id = ? AND user_id = ? AND status = 'menunggu_hasil'")
    .get(sessionId, userId) as LiveSession | undefined;
  if (!s) return { ok: false, err: MSG.noSession };

  const viewers = parseCount(raw.viewers);
  const gmv = parseCount(raw.gmv);
  const commission = parseCount(raw.commission);
  const closings = parseCount(raw.closings);
  if (viewers === null || gmv === null || commission === null || closings === null) {
    return { ok: false, err: MSG.numbers };
  }

  db()
    .prepare(
      `UPDATE sessions SET status = 'selesai', viewers = ?, gmv = ?, commission = ?, closings = ?
       WHERE id = ?`,
    )
    .run(viewers, gmv, commission, closings, s.id);
  return { ok: true };
}

export function assignSchedule(
  date: string,
  slotStart: string,
  studioId: number,
  hostId: number,
): Result {
  const slot = getSlot(slotStart);
  const studioOk = db().prepare("SELECT id FROM studios WHERE id = ?").get(studioId);
  if (!slot || !studioOk) return { ok: false, err: MSG.badSlot };

  const host = db()
    .prepare("SELECT * FROM users WHERE id = ? AND role = 'host'")
    .get(hostId) as User | undefined;
  if (!host) return { ok: false, err: MSG.hostInactive };
  if (host.active !== 1) return { ok: false, err: MSG.hostInactive };

  if (hostClash(hostId, date, slotStart, studioId)) return { ok: false, err: MSG.hostClash };

  const existing = scheduleByCell(studioId, date, slotStart);
  if (existing) {
    db().prepare("UPDATE schedules SET user_id = ? WHERE id = ?").run(hostId, existing.id);
  } else {
    db()
      .prepare(
        `INSERT INTO schedules (date, slot_start, slot_end, studio_id, user_id, created_at)
         VALUES (?,?,?,?,?,?)`,
      )
      .run(date, slot.start, slot.end, studioId, hostId, Date.now());
  }
  return { ok: true };
}

export function removeSchedule(scheduleId: number): void {
  db().prepare("DELETE FROM schedules WHERE id = ?").run(scheduleId);
}

export function updateSessionByAdmin(
  sessionId: number,
  raw: { viewers: unknown; gmv: unknown; commission: unknown; closings: unknown; note: unknown; verified: unknown },
): Result {
  const s = db()
    .prepare("SELECT * FROM sessions WHERE id = ? AND status = 'selesai'")
    .get(sessionId) as LiveSession | undefined;
  if (!s) return { ok: false, err: "Hasil hanya bisa diedit setelah sesi selesai." };

  const viewers = parseCount(raw.viewers);
  const gmv = parseCount(raw.gmv);
  const commission = parseCount(raw.commission);
  const closings = parseCount(raw.closings);
  if (viewers === null || gmv === null || commission === null || closings === null) {
    return { ok: false, err: MSG.numbers };
  }

  db()
    .prepare(
      `UPDATE sessions SET viewers = ?, gmv = ?, commission = ?, closings = ?, note = ?, verified = ?
       WHERE id = ?`,
    )
    .run(viewers, gmv, commission, closings, clampNote(raw.note), raw.verified ? 1 : 0, s.id);
  return { ok: true };
}

/** Verifikasi massal; hanya sesi selesai yang tersentuh */
export function verifySessions(ids: number[]): number {
  if (ids.length === 0) return 0;
  const stmt = db().prepare("UPDATE sessions SET verified = 1 WHERE id = ? AND status = 'selesai'");
  let n = 0;
  for (const id of ids) n += Number(stmt.run(id).changes);
  return n;
}

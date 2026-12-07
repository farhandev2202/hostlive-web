import type { Host, Session, Studio } from './types';
import { jakartaDate, jakartaMinutes } from './time';
import {occupiedSlotEnd} from './studio-adaptive';
import {buildStudioPlan,mayStart,backupAllowed,slotAllows,type PlannedSlot} from './studio-config';

type Fail = { ok: false; status: number; err: string };
type Pass = { ok: true };
const pass: Pass = { ok: true };
const deny = (err: string, status = 409): Fail => ({ ok: false, status, err });

const isOpen = (s: Session) => s.status === 'berjalan' || s.status === 'menunggu_hasil';
const runningCoverOf = (sessions: Session[], id: string) =>
  sessions.find((s) => s.coverOf === id && s.status === 'berjalan');

/** PRD 7.2: validasi mulai sesi utama, berurutan. */
export function validateStartSession(opts: {
  host: Host;
  studio: Studio | null;
  slotStart: number;
  sessions: Session[];
  today: string;
  nowMin: number;
  plan?:PlannedSlot[];
}): Pass | Fail {
  const { host, studio, slotStart, sessions, today, nowMin } = opts;

  if (!host.active || host.archived) return deny('Akun host sedang dinonaktifkan. Hubungi pengelola.');
  if (!studio || !studio.active) return deny('Studio tidak valid.');
  if (studio.allowedHostIds !== null && !studio.allowedHostIds.includes(host.id))
    return deny('Anda tidak ditugaskan di studio ini.');

  const slot=(opts.plan??buildStudioPlan(studio,today)).find(s=>s.start===slotStart);
  if(!slot||!mayStart(slot,nowMin))return deny('Jam tidak tersedia. Sesi bisa dimulai 10 menit sebelum mulai sampai batas akhir.');
  if(!slotAllows(slot,host.id))return deny('Slot ini di luar jam kerja atau giliran Anda.');

  if (sessions.some((s) => s.hostId === host.id && isOpen(s)))
    return deny('Masih ada sesi yang belum selesai. Selesaikan dan isi hasilnya dulu.');

  const busyMsg = 'Studio ini sudah dipakai host lain pada slot tersebut.';
  const busy = sessions.some(
    (s) => s.studioId === studio.id && s.status === 'berjalan' && !(s.coverOf === null && runningCoverOf(sessions, s.id)),
  );
  if (busy) return deny(busyMsg);

  const slotUsed = sessions.some((s) => !s.coverOf && s.studioId === studio.id && s.date === today && s.slotStart < slot.end && occupiedSlotEnd(s) > slot.start);
  if (slotUsed) return deny(busyMsg);

  return pass;
}

/** PRD 7.3: validasi backup, berurutan. */
export function validateStartCover(opts: {
  host: Host;
  target: Session | null;
  sessions: Session[];
  studio?:Studio|null;
}): Pass | Fail {
  const { host, target, sessions } = opts;
  if (!host.active || host.archived) return deny('Akun host sedang dinonaktifkan. Hubungi pengelola.');
  if (!target || target.status !== 'berjalan' || target.coverOf)
    return deny('Sesi yang mau dibackup sudah tidak live. Muat ulang halaman.');
  if(opts.studio&&(!opts.studio.active||!backupAllowed(opts.studio,host.id)))return deny('Anda tidak diizinkan menjadi backup studio ini.');
  if (target.hostId === host.id) return deny('Tidak bisa membackup sesi sendiri.');
  if (sessions.some((s) => s.hostId === host.id && isOpen(s)))
    return deny('Masih ada sesi yang belum selesai. Selesaikan dan isi hasilnya dulu.');
  if (runningCoverOf(sessions, target.id)) return deny('Sesi ini sudah sedang dibackup host lain.');
  return pass;
}

/** PRD 7.4: stop. */
export function validateStopSession(opts: { host: Host; session: Session | null; sessions: Session[] }): Pass | Fail {
  const { host, session, sessions } = opts;
  if (!session || session.hostId !== host.id || session.status !== 'berjalan')
    return deny('Sesi tidak ditemukan atau sudah berhenti.', 404);
  if (!session.coverOf && runningCoverOf(sessions, session.id))
    return deny('Sesi ini sedang dibackup. Minta host backup menyelesaikan sesinya dulu.');
  return pass;
}

/** PRD 7.5: finish (isi hasil). */
export function validateFinishSession(opts: { host: Host; session: Session | null }): Pass | Fail {
  const { host, session } = opts;
  if (!session || session.hostId !== host.id || session.status !== 'menunggu_hasil')
    return deny('Sesi tidak bisa diisi hasilnya.');
  return pass;
}

/** PRD 7.5b: koreksi admin. */
export function validateAdminUpdate(session: Session | null): Pass | Fail {
  if (!session) return deny('Sesi tidak ditemukan.', 404);
  if (session.status !== 'selesai' || session.coverOf)
    return deny('Hasil hanya bisa dikoreksi setelah sesi selesai.');
  return pass;
}

/** PRD 7.6: tutup paksa. */
export function validateResolve(session: Session | null): Pass | Fail {
  if (!session) return deny('Sesi tidak ditemukan.', 404);
  if (session.status === 'selesai') return deny('Sesi sudah selesai.');
  return pass;
}

/** Sesi terbuka + semua sesi hari ini untuk validasi (PRD 7.2). */
export function relevantSessionsForValidation(all: Session[], today: string): Session[] {
  return all.filter((s) => isOpen(s) || s.date === today);
}

export { jakartaDate, jakartaMinutes };

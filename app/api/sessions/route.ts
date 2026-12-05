import { randomBytes } from 'node:crypto';
import { withLiveMutation } from '@/lib/live-mutation';
import type { RowDataPacket } from 'mysql2/promise';
import { query, execute, isDuplicateKey } from '@/lib/db';
import { requireUser, ok, fail, readJson } from '@/lib/http';
import { loadSessionsForValidation, loadSessionById, loadStudio } from '@/lib/queries';
import { validateStartSession, validateStartCover } from '@/lib/session-logic';
import { jakartaDate, jakartaMinutes } from '@/lib/time';
import { isValidId, isValidMonth } from '@/lib/validate';
import {getStudioPlans} from '@/lib/studio-config-db';
import {primaryAllowed,backupAllowed,slotAllows} from '@/lib/studio-config';
import { loadStudios } from '@/lib/queries';
import { mapSession } from '@/lib/mappers';
import type { Session } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const newId = (prefix: string) => `${prefix}_${Date.now()}_${randomBytes(3).toString('hex')}`;

export async function GET(req: Request) {
  const r = await requireUser();
  if (r.error) return r.error;
  const user = r.user;
  const url = new URL(req.url);
  const scope = url.searchParams.get('scope') || 'own';

  if(scope==='slots'){
    const today=jakartaDate();
    const rows=await query<RowDataPacket>('SELECT studio_id,slot_start,slot_end FROM sessions WHERE date=? AND cover_of IS NULL',[today]);
    const studios=await loadStudios(),plans=await getStudioPlans(studios,today);
    return ok({date:today,slots:rows.map(r=>({studioId:String(r.studio_id),start:Number(r.slot_start),end:Number(r.slot_end)})),plans:studios.filter(s=>primaryAllowed(s,user.id)).flatMap(s=>(plans.get(s.id)||[]).map(p=>({studioId:s.id,start:p.start,end:p.end,assigned:slotAllows(p,user.id)}))),backupStudioIds:studios.filter(s=>backupAllowed(s,user.id)).map(s=>s.id)});
  }
  if (scope === 'running' || scope === 'open') {
    // `open` dipakai dashboard: berjalan + menunggu hasil. `running` tetap
    // dipertahankan untuk kompatibilitas dengan PRD.
    const statuses = scope === 'open' ? "('berjalan','menunggu_hasil')" : "('berjalan')";
    const rows = await query<RowDataPacket>(
      `SELECT * FROM sessions WHERE status IN ${statuses} ORDER BY started_at DESC`,
    );
    const mapped = rows.map(mapSession);
  const sessions = (user.role === 'admin' || user.role === 'owner') ? mapped : mapped.map((s) => s.hostId===user.id?{...s,commission:null}:{...s,gmv:null,commission:null,closings:null,viewers:null,note:null});
  return ok({ sessions });
  }

  if (scope === 'all') {
    if ((user.role !== 'admin' && user.role !== 'owner')) return fail('Akses ditolak.', 403);
    const month = url.searchParams.get('month');
    if (month && !isValidMonth(month)) return fail('Bulan tidak valid.', 400);
    const rows = month
      ? await query<RowDataPacket>('SELECT * FROM sessions WHERE date LIKE ? ORDER BY started_at DESC', [`${month}%`])
      : await query<RowDataPacket>('SELECT * FROM sessions ORDER BY started_at DESC LIMIT 500');
    const mapped = rows.map(mapSession);
  const sessions = (user.role === 'admin' || user.role === 'owner') ? mapped : mapped.map((s) => ({ ...s, commission: null }));
  return ok({ sessions });
  }

  // scope=own (default): 190 hari terakhir, maks 500
  const month=url.searchParams.get('month');
  if(month&&!isValidMonth(month))return fail('Bulan tidak valid.',400);
  const since = Date.now() - 190 * 86400000;
  const rows=await query<RowDataPacket>(month
    ? 'SELECT * FROM sessions WHERE owner_uid=? AND date LIKE ? ORDER BY started_at DESC'
    : 'SELECT * FROM sessions WHERE owner_uid=? AND started_at>=? ORDER BY started_at DESC LIMIT 500',
    [user.id,month?month+'%':since]);

  const mapped = rows.map(mapSession);
  const sessions = (user.role === 'admin' || user.role === 'owner') ? mapped : mapped.map((s) => ({ ...s, commission: null }));
  return ok({ sessions });
}

export async function POST(req: Request) {
  const r = await requireUser();
  if (r.error) return r.error;
  const user = r.user;
  const body = await readJson(req);
  const action = body.action;
  const today = jakartaDate();
  return withLiveMutation(async()=>{
  const all = await loadSessionsForValidation(today);

  if (action === 'start') {
    const studioId = body.studioId;
    const slotStart = Number(body.slotStart);
    if (!isValidId(studioId) || !Number.isInteger(slotStart)) return fail('Input tidak valid.', 400);
    const studio = await loadStudio(studioId);
    const plan=studio?(await getStudioPlans([studio],today)).get(studio.id)||[]:[];
    const v = validateStartSession({ host: user, studio, slotStart, sessions: all, today, nowMin: jakartaMinutes(),plan });
    if (!v.ok) return fail(v.err, v.status);
    const now = Date.now();
    const id = newId('sess');
    try {
      await execute(
        `INSERT INTO sessions (id, host_id, owner_uid, host_name, host_initials, studio_id, studio_name, date, slot_start, slot_end, started_at, status, verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'berjalan', 0)`,
        [id, user.id, user.id, user.name, user.initials, studioId, studio!.name, today, slotStart, plan.find(p=>p.start===slotStart)!.end, now],
      );
    } catch (e) {
      // Jaring pengaman race: unique index DB menolak slot/host ganda (PRD 16.3 butir 7).
      if (isDuplicateKey(e)) return fail('Studio ini sudah dipakai host lain pada slot tersebut.', 409);
      throw e;
    }
    const created = await loadSessionById(id);
    return ok({ session: created });
  }

  if (action === 'cover') {
    const targetId = body.targetSessionId;
    if (!isValidId(targetId)) return fail('Input tidak valid.', 400);
    const target = await loadSessionById(targetId);
    const studio=target?await loadStudio(target.studioId):null;
    if(!studio)return fail('Studio tidak ditemukan.',404);
    const v = validateStartCover({ host: user, target, sessions: all,studio });
    if (!v.ok) return fail(v.err, v.status);
    const t = target as Session;
    const id = newId('cov');
    try {
      await execute(
        `INSERT INTO sessions (id, host_id, owner_uid, host_name, host_initials, studio_id, studio_name, date, slot_start, slot_end, started_at, status, verified, cover_of, covers_host_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'berjalan', 0, ?, ?)`,
        [id, user.id, user.id, user.name, user.initials, t.studioId, t.studioName, t.date, t.slotStart, t.slotEnd, Date.now(), t.id, t.hostName],
      );
    } catch (e) {
      if (isDuplicateKey(e)) return fail('Sesi ini sudah sedang dibackup host lain.', 409);
      throw e;
    }
    const created = await loadSessionById(id);
    return ok({ session: created });
  }

  return fail('Aksi tidak dikenal.', 400);
  });
}

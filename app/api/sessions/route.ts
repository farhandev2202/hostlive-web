import { studioScheduleKey, studioScheduleName } from '@/lib/session-work-plan';
import { randomBytes } from 'node:crypto';
import { withLiveMutation } from '@/lib/live-mutation';
import { finalReportMonths } from '@/lib/report-lock';
import type { RowDataPacket } from 'mysql2/promise';
import { query, execute, getPool,isDuplicateKey } from '@/lib/db';
import { requireUser, ok, fail, readJson } from '@/lib/http';
import { loadSessionsForValidation, loadSessionById, loadStudio } from '@/lib/queries';
import { validateStartSession, validateStartCover } from '@/lib/session-logic';
import { jakartaDate, jakartaMinutes,WIB_OFFSET_MS } from '@/lib/time';
import { isValidId, isValidMonth } from '@/lib/validate';
import {getStudioPlans} from '@/lib/studio-config-db';
import {primaryAllowed,backupAllowed,slotAllows} from '@/lib/studio-config';
import {occupiedSlotEnd} from '@/lib/studio-adaptive';
import {workSelectionKey,workOptionsForHost,describeWorkRevision,workRevision} from '@/lib/studio-work-options';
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
    const rows=await query<RowDataPacket>('SELECT studio_id,date,slot_start,slot_end,status,ended_at,flexible_session FROM sessions WHERE date=? AND cover_of IS NULL',[today]);
    const studios=await loadStudios(),plans=await getStudioPlans(studios,today);
    const schedules=studios.filter(s=>primaryAllowed(s,user.id)).map(s=>{
      const slots=plans.get(s.id)??[], minute=jakartaMinutes();
      const upcoming=slots.find(p=>p.end>minute)??slots.at(-1);
      const name=studioScheduleName(s,today,upcoming?.start??minute);
      const matching=slots.filter(p=>studioScheduleName(s,today,p.start)===name);
      return {studioId:s.id,key:studioScheduleKey(s,today),name,open:matching[0]?.start??null,close:matching.at(-1)?.end??null,duration:upcoming&&!upcoming.flexible?upcoming.end-upcoming.start:null};
    });
    return ok({date:today,schedules,slots:rows.map(r=>({studioId:String(r.studio_id),start:Number(r.slot_start),end:occupiedSlotEnd({date:String(r.date),slotStart:Number(r.slot_start),slotEnd:Number(r.slot_end),status:String(r.status),endedAt:r.ended_at==null?null:Number(r.ended_at),flexible:!!r.flexible_session})})),plans:studios.filter(s=>primaryAllowed(s,user.id)).flatMap(s=>(plans.get(s.id)||[]).map(p=>({studioId:s.id,start:p.start,end:p.end,assigned:slotAllows(p,user.id),flexible:!!p.flexible,notBefore:p.notBefore??0}))),workModes:studios.filter(s=>s.workRules&&s.dailyOperation&&primaryAllowed(s,user.id)).map(s=>({studioId:s.id,key:workSelectionKey(s.dailyOperation),options:workOptionsForHost(s.workRules!),defaultId:s.workRules!.defaultId,currentId:s.dailyOperation!.revisions.at(-1)?.option?.id??null,currentName:describeWorkRevision(s.dailyOperation!.revisions.at(-1)),current:s.dailyOperation!.revisions.at(-1),})),backupStudioIds:studios.filter(s=>backupAllowed(s,user.id)).map(s=>s.id)});
  }
  if (scope === 'running' || scope === 'open') {
    // `open` dipakai dashboard: berjalan + menunggu hasil. `running` tetap
    // dipertahankan untuk kompatibilitas dengan PRD.
    const statuses = scope === 'open' ? "('berjalan','menunggu_hasil')" : "('berjalan')";
    const rows = await query<RowDataPacket>(
      `SELECT * FROM sessions WHERE status IN ${statuses} ORDER BY started_at DESC`,
    );
    const mapped = rows.map(mapSession);
  const sessions = (user.role === 'admin') ? mapped : mapped.map((s) => s.hostId===user.id?{...s,commission:null}:{...s,gmv:null,commission:null,closings:null,viewers:null,note:null});
  return ok({ sessions });
  }

  if (scope === 'all') {
    if ((user.role !== 'admin')) return fail('Akses ditolak.', 403);
    const month = url.searchParams.get('month');
    if (month && !isValidMonth(month)) return fail('Bulan tidak valid.', 400);
    const rows = month
      ? await query<RowDataPacket>('SELECT * FROM sessions WHERE date LIKE ? ORDER BY started_at DESC', [`${month}%`])
      : await query<RowDataPacket>('SELECT * FROM sessions ORDER BY started_at DESC LIMIT 500');
    const mapped = rows.map(mapSession);
  const sessions = (user.role === 'admin') ? mapped : mapped.map((s) => ({ ...s, commission: null }));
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
  const sessions = (user.role === 'admin') ? mapped : mapped.map((s) => ({ ...s, commission: null }));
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

  if (action === 'start' && body.duration !== undefined) {
    const duration = body.duration;
    const studioId = body.studioId;
    if (!isValidId(studioId) || (duration !== 60 && duration !== 1440)) return fail('Studio atau durasi tidak valid.', 400);
    const studio = await loadStudio(studioId);
    if (!studio?.active || studio.archived || !primaryAllowed(studio, user.id)) return fail('Akses studio ditolak.', 403);
    if (all.some(s => s.hostId === user.id && s.status !== 'selesai')) return fail('Selesaikan sesi sebelumnya dahulu.', 409);
    if (all.some(s => s.studioId === studioId && s.status === 'berjalan')) return fail('Studio sedang digunakan.', 409);

    const now = Date.now();
    const date = jakartaDate(new Date(now + WIB_OFFSET_MS));
    if ((await finalReportMonths([date.slice(0, 7)])).length) return fail('Laporan bulan ini telah final.', 409);
    const minute = jakartaMinutes(new Date(now + WIB_OFFSET_MS));
    const id = newId('sess');
    try {
      await execute(
        `INSERT INTO sessions (id,host_id,owner_uid,host_name,host_initials,studio_id,studio_name,date,slot_start,slot_end,started_at,status,verified,flexible_session)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,'berjalan',0,?)`,
        [id,user.id,user.id,user.name,user.initials,studioId,studio.name,date,minute,minute+duration,now,duration===1440?1:0],
      );
    } catch (error) {
      if (isDuplicateKey(error)) return fail('Studio atau sesi baru saja berubah. Coba lagi pada menit berikutnya.', 409);
      throw error;
    }
    return ok({session:await loadSessionById(id)});
  }

  if (action === 'start') {
    if ((await finalReportMonths([today.slice(0, 7)])).length) return fail('Laporan bulan ini telah final.', 409);
    const studioId = body.studioId;
    const slotStart = Number(body.slotStart);
    if (!isValidId(studioId) || !Number.isInteger(slotStart)) return fail('Input tidak valid.', 400);
    const studio = await loadStudio(studioId);
    const plan=studio?(await getStudioPlans([studio],today)).get(studio.id)||[]:[];
    const chosen=plan.find(p=>p.start===slotStart);
    if(studio&&body.workKey!==undefined&&(body.workKey!==studioScheduleKey(studio,today)||body.slotEnd!==chosen?.end))return fail('Jadwal atau slot berubah. Muat ulang halaman live.',409);
    if(studio?.dailyOperation?.enabled&&(!chosen||body.slotEnd!==chosen.end||studio.workRules&&body.workKey!==workSelectionKey(studio.dailyOperation)))return fail('Jam kerja atau slot berubah. Muat ulang halaman live.',409);
    const now=Date.now(),clock=new Date(now+WIB_OFFSET_MS),nowMin=jakartaMinutes(clock);
    if(jakartaDate(clock)!==today)return fail('Tanggal operasional berubah. Muat ulang halaman live.',409);
    const v = validateStartSession({ host: user, studio, slotStart, sessions: all, today, nowMin,plan });
    if (!v.ok) return fail(v.err, v.status);
    const id = newId('sess');
    const conn=await getPool().getConnection();
    try {
      await conn.beginTransaction();
      const operation=studio?.dailyOperation,revision=operation?.revisions.at(-1);
      if(revision?.option){
        const [history]=await conn.query<RowDataPacket[]>('SELECT id FROM studio_daily_modes WHERE studio_id=? AND date=? FOR UPDATE',[studioId,today]);
        if(!history.length)await conn.execute('INSERT INTO studio_daily_modes(studio_id,date,effective_min,revision_json,actor_id,created_at) VALUES(?,?,?,?,?,?)',[studioId,today,revision.effective,JSON.stringify(revision),user.id,now]);
        if(revision.duration===null&&!revision.hosts.length){const bound=workRevision(revision.option,Math.max(revision.effective,nowMin),user.id);await conn.execute('INSERT INTO studio_daily_modes(studio_id,date,effective_min,revision_json,actor_id,created_at) VALUES(?,?,?,?,?,?)',[studioId,today,bound.effective,JSON.stringify(bound),user.id,now]);}
      }
      await conn.execute(
        `INSERT INTO sessions (id, host_id, owner_uid, host_name, host_initials, studio_id, studio_name, date, slot_start, slot_end, started_at, status, verified, flexible_session)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'berjalan', 0, ?)`,
        [id, user.id, user.id, user.name, user.initials, studioId, studio!.name, today, chosen!.flexible?Math.max(slotStart,nowMin):slotStart, chosen!.end, now,chosen!.flexible?1:0],
      );
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      // Jaring pengaman race: unique index DB menolak slot/host ganda (PRD 16.3 butir 7).
      if (isDuplicateKey(e)) return fail('Studio ini sudah dipakai host lain pada slot tersebut.', 409);
      throw e;
    }finally{conn.release()}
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
    if ((await finalReportMonths([t.date.slice(0, 7)])).length) return fail('Laporan bulan sesi telah final.', 409);
    const id = newId('cov');
    try {
      await execute(
        `INSERT INTO sessions (id, host_id, owner_uid, host_name, host_initials, studio_id, studio_name, date, slot_start, slot_end, started_at, status, verified, cover_of, covers_host_name, flexible_session)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'berjalan', 0, ?, ?, ?)`,
        [id, user.id, user.id, user.name, user.initials, t.studioId, t.studioName, t.date, t.slotStart, t.slotEnd, Date.now(), t.id, t.hostName,t.flexible?1:0],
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

import { withLiveMutation } from '@/lib/live-mutation';
import { requireUser, ok, fail, readJson } from '@/lib/http';
import { execute,query,type RowDataPacket } from '@/lib/db';
import { loadOpenSessions, loadSessionById } from '@/lib/queries';
import {
  validateStopSession, validateFinishSession, validateAdminUpdate, validateResolve,
} from '@/lib/session-logic';
import { isValidId, parseCount, parseNote } from '@/lib/validate';
import { writeAudit } from '@/lib/audit';
import type { Session } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

const nums = (b: Record<string, unknown>) => ({
  viewers: parseCount(b.viewers),
  gmv: parseCount(b.gmv),
  commission: parseCount(b.commission),
  closings: parseCount(b.closings),
});

export async function PATCH(req: Request, ctx: Ctx) {
  const r = await requireUser();
  if (r.error) return r.error;
  const user = r.user;
  const { id } = await ctx.params;
  if (!isValidId(id)) return fail('ID tidak valid.', 400);
  const body = await readJson(req);
  const action = body.action;
  return withLiveMutation(async()=>{
  const session = await loadSessionById(id);
  if(session&&['adminUpdate','resolve','finish'].includes(String(action))){const locked=await query<RowDataPacket>("SELECT month FROM month_report_status WHERE month=? AND status='final'",[session.date.slice(0,7)]);if(locked.length)return fail('Laporan bulan ini telah final. Hubungi admin untuk membuka kembali.',409);}

  /* ---- stop (PRD 7.4) ---- */
  if (action === 'stop') {
    const all = await loadOpenSessions();
    const v = validateStopSession({ host: user, session, sessions: all });
    if (!v.ok) return fail(v.err, v.status);
    const s = session as Session;
    const endedAt = Math.max(s.startedAt, Date.now());
    const status = s.coverOf ? 'selesai' : 'menunggu_hasil';
    const result=await execute("UPDATE sessions SET ended_at = ?, status = ? WHERE id = ? AND status='berjalan'", [endedAt,status,id]);
    if(!result.affectedRows)return fail('Sesi sudah diperbarui.',409);
    const latest=await loadSessionById(id);
    return ok({ session:latest&&(user.role !== 'admin' && user.role !== 'owner')?{...latest,commission:null}:latest });
  }

  /* ---- finish (PRD 7.5 + mode input viewers saja) ---- */
  if (action === 'finish') {
    const v = validateFinishSession({ host: user, session });
    if (!v.ok) return fail(v.err, v.status);
    const viewers = parseCount(body.viewers);
    if (viewers === null) {
      return fail('Isi jumlah viewers dengan benar - bilangan bulat non-negatif.', 400);
    }
    if((user.role !== 'admin' && user.role !== 'owner')&&['gmv','commission','closings'].some(k=>body[k]!==undefined&&body[k]!==''&&Number(body[k])!==0))return fail('GMV dan komisi hanya diperbarui admin.',403);
    const gmv = body.gmv !== undefined && body.gmv !== '' ? parseCount(body.gmv) : 0;
    const commission = body.commission !== undefined && body.commission !== '' ? parseCount(body.commission) : 0;
    const closings = body.closings !== undefined && body.closings !== '' ? parseCount(body.closings) : 0;
    if (gmv === null || commission === null || closings === null) {
      return fail('Isi semua angka dengan benar - bilangan bulat non-negatif.', 400);
    }
    const result=(user.role === 'admin' || user.role === 'owner')?await execute("UPDATE sessions SET viewers = ?, gmv = ?, commission = ?, closings = ?, status = 'selesai' WHERE id = ? AND status='menunggu_hasil'",[viewers,gmv,commission,closings,id]):await execute("UPDATE sessions SET viewers=?,gmv=COALESCE(gmv,0),commission=COALESCE(commission,0),closings=COALESCE(closings,0),status='selesai' WHERE id=? AND status='menunggu_hasil'",[viewers,id]);
    if(!result.affectedRows)return fail('Sesi sudah diperbarui.',409);
    const latest=await loadSessionById(id);
    return ok({ session:latest&&(user.role !== 'admin' && user.role !== 'owner')?{...latest,commission:null}:latest });
  }

  /* ---- adminUpdate (PRD 7.5b) ---- */
  if (action === 'adminUpdate') {
    if ((user.role !== 'admin' && user.role !== 'owner')) return fail('Akses ditolak.', 403);
    const v = validateAdminUpdate(session);
    if (!v.ok) return fail(v.err, v.status);
    const n = nums(body);
    if (n.viewers === null || n.gmv === null || n.commission === null || n.closings === null)
      return fail('Isi semua angka dengan benar - bilangan bulat non-negatif.', 400);
    const note = parseNote(body.note);
    const verified = body.verified === true ? 1 : 0;
    const before = session as Session;
    await execute(
      'UPDATE sessions SET viewers = ?, gmv = ?, commission = ?, closings = ?, verified = ?, note = ? WHERE id = ?',
      [n.viewers, n.gmv, n.commission, n.closings, verified, note, id],
    );
    const after = await loadSessionById(id);
    await writeAudit({
      actor: user, action: 'session.adminUpdate', entityType: 'session', entityId: id,
      summary: `Koreksi hasil sesi ${before.hostName} (${before.date})`,
      before: { viewers: before.viewers, gmv: before.gmv, commission: before.commission, closings: before.closings, verified: before.verified, note: before.note },
      after: after ? { viewers: after.viewers, gmv: after.gmv, commission: after.commission, closings: after.closings, verified: after.verified, note: after.note } : null,
    });
    return ok({ session: after });
  }

  /* ---- resolve / tutup paksa (PRD 7.6) ---- */
  if (action === 'resolve') {
    if ((user.role !== 'admin' && user.role !== 'owner')) return fail('Akses ditolak.', 403);
    const v = validateResolve(session);
    if (!v.ok) return fail(v.err, v.status);
    const s = session as Session;
    const endedAt = s.endedAt || Math.max(s.startedAt, Date.now());
    const note = parseNote(body.note) || 'Ditutup paksa oleh pengelola karena sesi menggantung.';
    if (s.coverOf) {
      await execute("UPDATE sessions SET ended_at = ?, note = ?, verified = 0, status = 'selesai' WHERE id = ?", [endedAt, note, id]);
    } else {
      await execute(
        "UPDATE sessions SET ended_at = ?, viewers = COALESCE(viewers,0), gmv = COALESCE(gmv,0), commission = COALESCE(commission,0), closings = COALESCE(closings,0), note = ?, verified = 0, status = 'selesai' WHERE id = ?",
        [endedAt, note, id],
      );
    }
    await writeAudit({
      actor: user, action: 'session.resolve', entityType: 'session', entityId: id,
      summary: `Tutup paksa sesi ${s.hostName} di ${s.studioName}`,
      before: { status: s.status, verified: s.verified },
      after: { status: 'selesai', verified: false },
    });
    const latest=await loadSessionById(id);
    return ok({ session:latest&&(user.role !== 'admin' && user.role !== 'owner')?{...latest,commission:null}:latest });
  }

  return fail('Aksi tidak dikenal.', 400);
  });
}

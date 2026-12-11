import { withLiveMutation } from '@/lib/live-mutation';
import { requireUser, ok, fail, readJson } from '@/lib/http';
import type { ResultSetHeader } from 'mysql2/promise';
import { inTransaction } from '@/lib/db';
import { finalReportMonths } from '@/lib/report-lock';
import { loadOpenSessions, loadSessionById } from '@/lib/queries';
import {
  validateStopSession, validateFinishSession, validateAdminUpdate, validateResolve,
} from '@/lib/session-logic';
import { isValidId, parseCount, parseNote, hasManualSalesMetrics } from '@/lib/validate';
import { writeAudit } from '@/lib/audit';
import type { Session } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const r = await requireUser();
  if (r.error) return r.error;
  const user = r.user;
  const { id } = await ctx.params;
  if (!isValidId(id)) return fail('ID tidak valid.', 400);
  const body = await readJson(req);
  const action = body.action;
  if (hasManualSalesMetrics(body)) return fail('GMV, komisi dan closing berasal dari import Excel. Hanya viewers dapat diisi manual.', 400);
  return withLiveMutation(() => inTransaction(async (connection) => {
  const session = await loadSessionById(id, connection);
  if (session && ['adminUpdate', 'resolve', 'finish'].includes(String(action)) &&
      (await finalReportMonths([session.date.slice(0, 7)], connection)).length) {
    return fail('Laporan bulan ini telah final. Hubungi admin untuk membuka kembali.', 409);
  }

  /* ---- stop (PRD 7.4) ---- */
  if (action === 'stop') {
    const all = await loadOpenSessions();
    const v = validateStopSession({ host: user, session, sessions: all });
    if (!v.ok) return fail(v.err, v.status);
    const s = session as Session;
    const endedAt = Math.max(s.startedAt, Date.now());
    const status = s.coverOf ? 'selesai' : 'menunggu_hasil';
    const [result] = await connection.execute<ResultSetHeader>("UPDATE sessions SET ended_at = ?, status = ? WHERE id = ? AND status='berjalan'", [endedAt,status,id]);
    if(!result.affectedRows)return fail('Sesi sudah diperbarui.',409);
    const latest=await loadSessionById(id, connection);
    return ok({ session:latest&&(user.role !== 'admin')?{...latest,commission:null}:latest });
  }

  /* ---- finish (PRD 7.5 + mode input viewers saja) ---- */
  if (action === 'finish') {
    const v = validateFinishSession({ host: user, session });
    if (!v.ok) return fail(v.err, v.status);
    const viewers = parseCount(body.viewers);
    if (viewers === null) {
      return fail('Isi jumlah viewers dengan benar - bilangan bulat non-negatif.', 400);
    }
    const [result] = await connection.execute<ResultSetHeader>("UPDATE sessions SET viewers=?, status='selesai' WHERE id=? AND status='menunggu_hasil'", [viewers,id]);
    if(!result.affectedRows)return fail('Sesi sudah diperbarui.',409);
    const latest=await loadSessionById(id, connection);
    return ok({ session:latest&&(user.role !== 'admin')?{...latest,commission:null}:latest });
  }

  /* ---- adminUpdate (PRD 7.5b) ---- */
  if (action === 'adminUpdate') {
    if ((user.role !== 'admin')) return fail('Akses ditolak.', 403);
    const v = validateAdminUpdate(session);
    if (!v.ok) return fail(v.err, v.status);
    const viewers = parseCount(body.viewers);
    if (viewers === null) return fail('Viewers harus bilangan bulat non-negatif.', 400);
    const note = parseNote(body.note);
    const verified = body.verified === true ? 1 : 0;
    const before = session as Session;
    await connection.execute(
      'UPDATE sessions SET viewers = ?, verified = ?, note = ? WHERE id = ?',
      [viewers, verified, note, id],
    );
    const after = await loadSessionById(id, connection);
    await writeAudit({
      actor: user, action: 'session.adminUpdate', entityType: 'session', entityId: id,
      summary: `Koreksi hasil sesi ${before.hostName} (${before.date})`,
      before: { viewers: before.viewers, gmv: before.gmv, commission: before.commission, closings: before.closings, verified: before.verified, note: before.note },
      after: after ? { viewers: after.viewers, gmv: after.gmv, commission: after.commission, closings: after.closings, verified: after.verified, note: after.note } : null,
    }, connection);
    return ok({ session: after });
  }

  /* ---- resolve / tutup paksa (PRD 7.6) ---- */
  if (action === 'resolve') {
    if ((user.role !== 'admin')) return fail('Akses ditolak.', 403);
    const v = validateResolve(session);
    if (!v.ok) return fail(v.err, v.status);
    const s = session as Session;
    const endedAt = s.endedAt || Math.max(s.startedAt, Date.now());
    const note = parseNote(body.note) || 'Ditutup paksa oleh pengelola karena sesi menggantung.';
    if (s.coverOf) {
      await connection.execute("UPDATE sessions SET ended_at = ?, note = ?, verified = 0, status = 'selesai' WHERE id = ?", [endedAt, note, id]);
    } else {
      await connection.execute(
        "UPDATE sessions SET ended_at = ?, viewers = COALESCE(viewers,0), note = ?, verified = 0, status = 'selesai' WHERE id = ?",
        [endedAt, note, id],
      );
    }
    await writeAudit({
      actor: user, action: 'session.resolve', entityType: 'session', entityId: id,
      summary: `Tutup paksa sesi ${s.hostName} di ${s.studioName}`,
      before: { status: s.status, verified: s.verified },
      after: { status: 'selesai', verified: false },
    }, connection);
    const latest=await loadSessionById(id, connection);
    return ok({ session:latest&&(user.role !== 'admin')?{...latest,commission:null}:latest });
  }

  return fail('Aksi tidak dikenal.', 400);
  }));
}

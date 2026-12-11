import type { RowDataPacket } from 'mysql2/promise';
import { query, inTransaction } from '@/lib/db';
import { requireUser, requireAdmin, ok, fail, readJson } from '@/lib/http';
import { isValidId, isValidMonth } from '@/lib/validate';
import { writeAudit } from '@/lib/audit';
import { withLiveMutation } from '@/lib/live-mutation';
import { finalReportMonths } from '@/lib/report-lock';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const r = await requireUser();
  if (r.error) return r.error;
  const url = new URL(req.url);
  const month = url.searchParams.get('month') || '';
  if (!isValidMonth(month)) return fail('Bulan tidak valid.', 400);
  const rows = await query<RowDataPacket>(
    (r.user.role === 'admin')
      ? 'SELECT * FROM host_targets WHERE month = ?'
      : 'SELECT * FROM host_targets WHERE month = ? AND host_id = ?',
    (r.user.role === 'admin') ? [month] : [month, r.user.id],
  );
  return ok({
    targets: rows.map((t) => ({
      hostId: t.host_id, month: t.month,
      targetGmv: Number(t.target_gmv), targetSessions: Number(t.target_sessions),
      updatedAt: Number(t.updated_at),
    })),
  });
}

export async function PUT(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;
  const body = await readJson(req);
  const hostId = body.hostId;
  const month = body.month;
  if (!isValidId(hostId)) return fail('Host tidak valid.', 400);
  if (typeof month !== 'string' || !isValidMonth(month)) return fail('Bulan tidak valid.', 400);
  const targetGmv = Number(body.targetGmv);
  const targetSessions = Number(body.targetSessions);
  if (!Number.isInteger(targetGmv) || targetGmv < 0 || targetGmv > 100000000000)
    return fail('Target GMV harus bilangan bulat 0-100.000.000.000.', 400);
  if (!Number.isInteger(targetSessions) || targetSessions < 0 || targetSessions > 1000)
    return fail('Target sesi harus bilangan bulat 0-1000.', 400);

  return withLiveMutation(() => inTransaction(async (connection) => {
    if ((await finalReportMonths([month], connection)).length) return fail('Buka kembali laporan bulan ini sebelum mengubah target.', 409);
    const [host] = await connection.execute<RowDataPacket[]>("SELECT id, name FROM hosts WHERE id = ? AND role = 'host' LIMIT 1", [hostId]);
    if (!host.length) return fail('Host tidak ditemukan.', 404);

    const [before] = await connection.execute<RowDataPacket[]>('SELECT * FROM host_targets WHERE host_id = ? AND month = ? LIMIT 1', [hostId, month]);
    await connection.execute(
      `INSERT INTO host_targets (host_id, month, target_gmv, target_sessions, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE target_gmv = VALUES(target_gmv), target_sessions = VALUES(target_sessions), updated_at = VALUES(updated_at)`,
      [hostId, month, targetGmv, targetSessions, Date.now()],
    );
    await writeAudit({
      actor: r.user, action: 'target.set', entityType: 'target', entityId: hostId,
      summary: `Target ${host[0].name} ${month}`,
      before: before.length ? { targetGmv: Number(before[0].target_gmv), targetSessions: Number(before[0].target_sessions) } : null,
      after: { month, targetGmv, targetSessions },
    }, connection);
    return ok({ target: { hostId, month, targetGmv, targetSessions } });
  }));
}

import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { requireAdmin, ok, fail, readJson } from '@/lib/http';
import { inTransaction } from '@/lib/db';
import { isValidId } from '@/lib/validate';
import { withLiveMutation } from '@/lib/live-mutation';
import { finalReportMonths } from '@/lib/report-lock';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;
  const body = await readJson(req);
  const raw = Array.isArray(body.ids) ? body.ids : [];
  const ids = [...new Set(raw.filter(isValidId))];
  if (!ids.length) return ok({ count: 0 });

  return withLiveMutation(() => inTransaction(async (connection) => {
    const placeholders = ids.map(() => '?').join(',');
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT id, date FROM sessions WHERE id IN (${placeholders})
       AND status = 'selesai' AND cover_of IS NULL AND verified = 0 FOR UPDATE`,
      ids,
    );
    const months = rows.map((row) => String(row.date).slice(0, 7));
    if ((await finalReportMonths(months, connection)).length) return fail('Laporan bulan telah final.', 409);
    const targets = rows.map((row) => String(row.id));
    if (!targets.length) return ok({ count: 0 });

    const [result] = await connection.execute<ResultSetHeader>(
      `UPDATE sessions SET verified = 1 WHERE id IN (${targets.map(() => '?').join(',')})`,
      targets,
    );
    const count = result.affectedRows;
    await writeAudit({
      actor: r.user,
      action: 'session.verify',
      entityType: 'session',
      entityId: count === 1 ? targets[0] : 'bulk',
      summary: `Verifikasi ${count} sesi`,
      after: { ids: targets, count },
    }, connection);
    return ok({ count });
  }));
}

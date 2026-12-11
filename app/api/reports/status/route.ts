import type { RowDataPacket } from 'mysql2/promise';
import { requireUser, requireAdmin, ok, fail, readJson } from '@/lib/http';
import { query, inTransaction } from '@/lib/db';
import { isValidMonth } from '@/lib/validate';
import {withLiveMutation} from '@/lib/live-mutation';
import { writeAudit } from '@/lib/audit';
import { loadMonthlyReportInputs } from '@/lib/monthly-report-inputs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const r = await requireUser();
  if (r.error) return r.error;
  const url = new URL(req.url);
  const month = url.searchParams.get('month') || '';
  if (!isValidMonth(month)) return fail('Bulan tidak valid.', 400);
  const rows = await query<RowDataPacket>(
    'SELECT * FROM month_report_status WHERE month = ? LIMIT 1',
    [month],
  );
  const row = rows[0];
  return ok({
    month,
    status: row
      ? {
          status: String(row.status),
          note: row.note || null,
          finalizedBy: row.finalized_by || null,
          finalizedAt: row.finalized_at ? Number(row.finalized_at) : null,
        }
      : { status: 'draft', note: null, finalizedBy: null, finalizedAt: null },
  });
}

export async function POST(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;
  const body = await readJson(req);
  const month = String(body.month ?? '');
  const status = body.status;
  if (status !== 'final' && status !== 'draft') return fail('Status laporan tidak valid.', 400);
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : null;
  if (!isValidMonth(month)) return fail('Bulan tidak valid.', 400);

  return withLiveMutation(() => inTransaction(async (connection) => {
    const [[before]] = await connection.execute<RowDataPacket[]>(
      'SELECT status, note FROM month_report_status WHERE month = ? FOR UPDATE', [month],
    );
    if (status === 'final' && before?.status === 'final') {
      return fail('Laporan sudah final. Buka kembali untuk membuat finalisasi baru.', 409);
    }
    if (status === 'final') {
      const [pending] = await connection.execute<RowDataPacket[]>(
        `SELECT status FROM sessions WHERE date LIKE ? AND
         (status IN ('berjalan', 'menunggu_hasil') OR (status = 'selesai' AND cover_of IS NULL AND verified = 0))
         ORDER BY (status = 'selesai') LIMIT 1 FOR UPDATE`,
        [month + '%'],
      );
      if (pending.length) {
        const message = pending[0].status === 'selesai'
          ? 'Verifikasi semua sesi utama bulan ini sebelum finalisasi.'
          : 'Selesaikan semua sesi bulan ini sebelum finalisasi.';
        return fail(message, 409);
      }
    }
    const now = Date.now();
    const finalizedBy = r.user.username || r.user.name || 'admin';
    const snapshot = status === 'final' ? JSON.stringify(await loadMonthlyReportInputs(connection, month)) : null;
    await connection.execute(
      `INSERT INTO month_report_status (month, status, note, finalized_by, finalized_at, updated_at, snapshot_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         status = VALUES(status),
         note = VALUES(note),
         finalized_by = VALUES(finalized_by),
         finalized_at = VALUES(finalized_at),
         updated_at = VALUES(updated_at),
         snapshot_json = VALUES(snapshot_json)`,
      [month, status, note, status === 'final' ? finalizedBy : null, status === 'final' ? now : null, now, snapshot],
    );

    await writeAudit({
      actor: r.user,
      action: status === 'final' ? 'report.finalize' : 'report.reopen',
      entityType: 'report',
      entityId: month,
      summary:
        status === 'final'
          ? `Finalisasi laporan bulan ${month}`
          : `Buka kembali laporan bulan ${month}`,
      before: before ? { status: before.status, note: before.note } : null,
      after: { month, status, note },
    }, connection);

    return ok({ month, status, note });
  }));
}

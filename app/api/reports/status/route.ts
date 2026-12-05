import type { RowDataPacket } from 'mysql2/promise';
import { requireUser, requireAdmin, ok, fail, readJson } from '@/lib/http';
import { query, execute } from '@/lib/db';
import { isValidMonth } from '@/lib/validate';
import {withLiveMutation} from '@/lib/live-mutation';
import { writeAudit } from '@/lib/audit';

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
  const status = body.status === 'final' ? 'final' : 'draft';
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : null;
  if (!isValidMonth(month)) return fail('Bulan tidak valid.', 400);

  return withLiveMutation(async()=>{
  if(status==='final'){const open=await query<RowDataPacket>("SELECT id FROM sessions WHERE date LIKE ? AND status IN ('berjalan','menunggu_hasil') LIMIT 1",[month+'%']);if(open.length)return fail('Selesaikan semua sesi bulan ini sebelum finalisasi.',409);}
  const now = Date.now();
  const finalizedBy = r.user.username || r.user.name || 'admin';
  await execute(
    `INSERT INTO month_report_status (month, status, note, finalized_by, finalized_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       status = VALUES(status),
       note = VALUES(note),
       finalized_by = VALUES(finalized_by),
       finalized_at = VALUES(finalized_at),
       updated_at = VALUES(updated_at)`,
    [month, status, note, status === 'final' ? finalizedBy : null, status === 'final' ? now : null, now],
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
    after: { month, status, note },
  });

  return ok({ month, status, note });
  });
}

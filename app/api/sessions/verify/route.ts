import type { RowDataPacket } from 'mysql2/promise';
import { requireAdmin, ok, fail, readJson } from '@/lib/http';
import { query, execute } from '@/lib/db';
import { isValidId } from '@/lib/validate';
import {withLiveMutation} from '@/lib/live-mutation';
import { writeAudit } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;
  const body = await readJson(req);
  const raw = Array.isArray(body.ids) ? body.ids : [];
  const ids = raw.filter(isValidId) as string[];
  if (!ids.length) return ok({ count: 0 });

  // Perbaikan PRD 16.2: hanya sesi utama berstatus selesai yang boleh diverifikasi.
  return withLiveMutation(async()=>{
  const placeholders = ids.map(() => '?').join(',');
  const rows = await query<RowDataPacket>(
    `SELECT id,date FROM sessions WHERE id IN (${placeholders}) AND status = 'selesai' AND cover_of IS NULL AND verified = 0`,
    ids,
  );
  const months=[...new Set(rows.map(r=>String(r.date).slice(0,7)))];if(months.length){const locked=await query<RowDataPacket>("SELECT month FROM month_report_status WHERE status='final' AND month IN ("+months.map(()=>'?').join(',')+")",months);if(locked.length)return fail('Laporan bulan telah final.',409);}
  const targets = rows.map((x) => x.id as string);
  if (!targets.length) return ok({ count: 0 });

  let count = 0;
  for (const id of targets) {
    const res = await execute('UPDATE sessions SET verified = 1 WHERE id = ?', [id]);
    if (res.affectedRows > 0) count++;
  }
  await writeAudit({
    actor: r.user, action: 'session.verify', entityType: 'session',
    entityId: targets.length === 1 ? targets[0] : 'bulk',
    summary: `Verifikasi ${count} sesi`,
    after: { ids: targets.slice(0, 200) },
  });
  return ok({ count });
  });
}

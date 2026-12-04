import type { RowDataPacket } from 'mysql2/promise';
import { query } from '@/lib/db';
import { requireAdmin, ok, fail } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;
  const url = new URL(req.url);
  const entityType = url.searchParams.get('entityType');
  const entityId = url.searchParams.get('entityId');
  const rawLimit = parseInt(url.searchParams.get('limit') || '100', 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(200, Math.max(1, rawLimit)) : 100;

  if ((entityType && !entityId) || (!entityType && entityId))
    return fail('Filter jenis dan ID entitas harus dipakai bersama.', 400);

  const rows = entityType && entityId
    ? await query<RowDataPacket>(
        'SELECT * FROM audit_log WHERE entity_type = ? AND entity_id = ? ORDER BY at DESC, id DESC LIMIT ?',
        [entityType, entityId, limit],
      )
    : await query<RowDataPacket>('SELECT * FROM audit_log ORDER BY at DESC, id DESC LIMIT ?', [limit]);

  return ok({
    entries: rows.map((a) => ({
      id: Number(a.id), at: Number(a.at), actorId: a.actor_id, actorName: a.actor_name,
      action: a.action, entityType: a.entity_type, entityId: a.entity_id, summary: a.summary,
      before: a.before_json ?? null, after: a.after_json ?? null,
    })),
  });
}

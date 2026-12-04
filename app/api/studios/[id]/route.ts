import type { RowDataPacket } from 'mysql2/promise';
import { query, execute } from '@/lib/db';
import { requireAdmin, ok, fail, readJson } from '@/lib/http';
import { loadStudio } from '@/lib/queries';
import { parseStudioName, isValidId } from '@/lib/validate';
import { writeAudit } from '@/lib/audit';
import { normalizeDates, normalizeAllowed } from '@/lib/studio-helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const r = await requireAdmin();
  if (r.error) return r.error;
  const { id } = await ctx.params;
  if (!isValidId(id)) return fail('ID tidak valid.', 400);
  const studio = await loadStudio(id);
  if (!studio) return fail('Studio tidak ditemukan.', 404);
  const body = await readJson(req);

  const sets: string[] = [];
  const params: unknown[] = [];
  const after: Record<string, unknown> = {};

  if (body.name !== undefined) {
    const name = parseStudioName(body.name);
    if (!name) return fail('Nama studio harus 2-40 karakter.', 400);
    const dup = await query<RowDataPacket>('SELECT id FROM studios WHERE name = ? COLLATE utf8mb4_0900_ai_ci AND id <> ? LIMIT 1', [name, id]);
    if (dup.length) return fail('Nama studio sudah dipakai.', 409);
    sets.push('name = ?');
    params.push(name);
    after.name = name;
  }
  if (body.openHour !== undefined || body.closeHour !== undefined) {
    const open = body.openHour === undefined ? studio.openHour : Number(body.openHour);
    const close = body.closeHour === undefined ? studio.closeHour : Number(body.closeHour);
    if (!Number.isInteger(open) || open < 0 || open > 23) return fail('Jam buka harus bilangan bulat 0-23.', 400);
    if (!Number.isInteger(close) || close < 1 || close > 24) return fail('Jam tutup harus bilangan bulat 1-24.', 400);
    if (open >= close) return fail('Jam buka harus lebih kecil dari jam tutup.', 400);
    sets.push('open_hour = ?', 'close_hour = ?');
    params.push(open, close);
    after.openHour = open;
    after.closeHour = close;
  }
  if (body.order !== undefined) {
    const order = Number(body.order);
    if (!Number.isInteger(order) || order < 0 || order > 9999) return fail('Urutan harus bilangan bulat 0-9999.', 400);
    sets.push('sort_order = ?');
    params.push(order);
    after.sortOrder = order;
  }
  if (body.dates24h !== undefined) {
    const dates = normalizeDates(body.dates24h);
    if (dates === null) return fail('Tanggal 24 jam tidak valid.', 400);
    sets.push('dates_24h_json = CAST(? AS JSON)');
    params.push(JSON.stringify(dates));
    after.dates24h = dates;
  }
  if (body.allowedHostIds !== undefined) {
    const allowed = normalizeAllowed(body.allowedHostIds);
    if (allowed === undefined) return fail('Daftar host diizinkan tidak valid.', 400);
    sets.push('allowed_hosts_json = CAST(? AS JSON)');
    params.push(allowed === null ? null : JSON.stringify(allowed));
    after.allowedHostIds = allowed;
  }
  if (body.active !== undefined) {
    const active = body.active === true || body.active === 1;
    if (studio.active && !active) {
      const open = await query<RowDataPacket>(
        "SELECT id FROM sessions WHERE studio_id = ? AND status IN ('berjalan','menunggu_hasil') LIMIT 1",
        [id],
      );
      if (open.length) return fail('Studio tidak bisa dinonaktifkan: masih ada sesi berjalan atau menunggu hasil.', 409);
    }
    sets.push('active = ?');
    params.push(active ? 1 : 0);
    after.active = active;
  }

  if (!sets.length) return fail('Tidak ada perubahan.', 400);
  params.push(id);
  await execute(`UPDATE studios SET ${sets.join(', ')} WHERE id = ?`, params);
  await writeAudit({
    actor: r.user, action: 'studio.update', entityType: 'studio', entityId: id,
    summary: `Ubah studio ${after.name ?? studio.name}`,
    before: { name: studio.name, openHour: studio.openHour, closeHour: studio.closeHour, dates24h: studio.dates24h, allowedHostIds: studio.allowedHostIds, active: studio.active },
    after,
  });
  return ok({ studio: await loadStudio(id) });
}

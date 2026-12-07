import type { RowDataPacket } from 'mysql2/promise';
import { query, execute } from '@/lib/db';
import { requireUser, requireAdmin, ok, fail, readJson } from '@/lib/http';
import { loadStudios } from '@/lib/queries';
import { parseStudioName } from '@/lib/validate';
import { writeAudit } from '@/lib/audit';
import {defaultStudioConfig,parseStudioConfig} from '@/lib/studio-config';
import {ensureStudioConfig,validateAssignedHosts} from '@/lib/studio-config-db';
import { normalizeDates, normalizeAllowed } from '@/lib/studio-helpers';
import {attachDailyCalendar} from '@/lib/studio-adaptive-db';
import {isValidMonth} from '@/lib/time';
import {workOptionsForHost} from '@/lib/studio-work-options';
import {primaryAllowed} from '@/lib/studio-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const r = await requireUser();
  if (r.error) return r.error;
  const url = new URL(req.url);
  const all = url.searchParams.get('all') === '1' && (r.user.role === 'admin');
  const month=url.searchParams.get('month');
  if(month&&(r.user.role!=='admin'||!isValidMonth(month)))return fail('Periode tidak valid atau akses ditolak.',400);
  const studios=await loadStudios(all);
  if(r.user.role==='host'){const user=r.user;return ok({studios:studios.map(s=>({...s,workRules:s.workRules&&primaryAllowed(s,user.id)?{...s.workRules,options:workOptionsForHost(s.workRules)}:undefined,dailyOperation:primaryAllowed(s,user.id)?s.dailyOperation:undefined}))})}
  return ok({ studios:month?await attachDailyCalendar(studios,month):studios });
}

export async function POST(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;
  const body = await readJson(req);

  const name = parseStudioName(body.name);
  if (!name) return fail('Nama studio harus 2-40 karakter.', 400);
  const open = body.openHour === undefined ? 6 : Number(body.openHour);
  const close = body.closeHour === undefined ? 22 : Number(body.closeHour);
  if (!Number.isInteger(open) || open < 0 || open > 23) return fail('Jam buka harus bilangan bulat 0-23.', 400);
  if (!Number.isInteger(close) || close < 1 || close > 24) return fail('Jam tutup harus bilangan bulat 1-24.', 400);
  if (open >= close) return fail('Jam buka harus lebih kecil dari jam tutup.', 400);

  const dates = normalizeDates(body.dates24h);
  if (dates === null) return fail('Tanggal 24 jam tidak valid.', 400);
  const allowed = body.allowedHostIds === undefined ? null : normalizeAllowed(body.allowedHostIds);
  if (allowed === undefined) return fail('Daftar host diizinkan tidak valid.', 400);

  await ensureStudioConfig();
  let config;try{config=parseStudioConfig(body.config??defaultStudioConfig(),open,close,allowed);await validateAssignedHosts(config);}catch(e){return fail(e instanceof Error?e.message:'Konfigurasi tidak valid.',400)}
  const dup = await query<RowDataPacket>('SELECT id FROM studios WHERE name = ? COLLATE utf8mb4_0900_ai_ci LIMIT 1', [name]);
  if (dup.length) return fail('Nama studio sudah dipakai.', 409);

  const max = await query<RowDataPacket>('SELECT COALESCE(MAX(sort_order), 0) AS m FROM studios');
  const order = Number(max[0].m) + 1;
  const id = `studio_${Date.now()}`;
  const active = body.active === undefined ? 1 : body.active ? 1 : 0;
  await execute(
    `INSERT INTO studios (id, name, sort_order, open_hour, close_hour, dates_24h_json, allowed_hosts_json, active, config_json)
     VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), CAST(? AS JSON), ?, CAST(? AS JSON))`,
    [id, name, order, open, close, JSON.stringify(dates), allowed === null ? null : JSON.stringify(allowed), active, JSON.stringify(config)],
  );
  await writeAudit({
    actor: r.user, action: 'studio.create', entityType: 'studio', entityId: id,
    summary: `Tambah studio ${name}`, after: { name, openHour: open, closeHour: close, dates24h: dates, allowedHostIds: allowed, active: !!active,config },
  });
  return ok({ id });
}

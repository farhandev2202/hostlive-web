import type { RowDataPacket } from 'mysql2/promise';
import { query, execute } from '@/lib/db';
import { requireAdmin, ok, fail, readJson } from '@/lib/http';
import { loadStudio } from '@/lib/queries';
import { parseStudioName, isValidId } from '@/lib/validate';
import { writeAudit } from '@/lib/audit';
import {defaultStudioConfig,parseStudioConfig} from '@/lib/studio-config';
import {validateAssignedHosts} from '@/lib/studio-config-db';
import {withLiveMutation} from '@/lib/live-mutation';
import {jakartaDate} from '@/lib/time';
import {parseCampaignHour,supportsCampaign,HOUR,type Campaign} from '@/lib/campaign';
import {studioLifecycle} from '@/lib/studio-lifecycle';
import { normalizeDates, normalizeAllowed } from '@/lib/studio-helpers';
import {campaignSlots} from '@/lib/campaign';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const r = await requireAdmin();
  if (r.error) return r.error;
  const { id } = await ctx.params;
  if (!isValidId(id)) return fail('ID tidak valid.', 400);
  const body = await readJson(req);
  if(body.action==='archive'||body.action==='restore')return studioLifecycle(id,body.action,r.user);
  return withLiveMutation(async()=>{
  const studio = await loadStudio(id);
  if (!studio) return fail('Studio tidak ditemukan.', 404);
  if(studio.archived)return fail('Pulihkan studio sebelum mengedit.',409);
  const today=jakartaDate();
  // Campaign/24h takes priority; do not overwrite an already recorded daily choice.
  if(body.action==='campaign.start'||body.action==='campaign.end'||body.action==='campaign.cancel'){
   const campaigns=[...(studio.campaigns??[])];const now=Date.now();
   try{if(body.action==='campaign.start'){
    if(!studio.active||!supportsCampaign(studio.config??defaultStudioConfig()))return fail('Campaign hanya tersedia untuk studio reguler aktif dengan sesi 60 menit tanpa penugasan shift tetap.',409);
    const name=String(body.name??'').trim();if(!name||name.length>80)throw Error('Nama campaign wajib 1-80 karakter.');
    const start=parseCampaignHour(body.start),end=body.end===null?null:parseCampaignHour(body.end);
    if(start<Math.floor(now/HOUR)*HOUR||end!==null&&(end<=start||end<=now))throw Error('Campaign harus dimulai pada jam saat ini atau mendatang, dengan akhir setelah mulai.');
    if(campaigns.length>=200)throw Error('Batas riwayat campaign tercapai.');
    if(campaigns.some(c=>start<(c.end??Infinity)&&(end??Infinity)>c.start))throw Error('Campaign bertumpuk dengan campaign lain.');
    const histories=await query<RowDataPacket>('SELECT DISTINCT date FROM studio_daily_modes WHERE studio_id=? AND date>=?',[id,today]);
    if(histories.some(h=>campaignSlots([{name,start,end}],String(h.date)).length))return fail('Campaign bertabrakan dengan pilihan jam kerja yang sudah tercatat.',409);
    campaigns.push({name,start,end});
   }else if(body.action==='campaign.cancel'){const idx=campaigns.findIndex(c=>c.start===body.start&&c.start>now);if(idx<0)return fail('Campaign terjadwal tidak ditemukan.',409);campaigns.splice(idx,1);
   }else{const idx=campaigns.findIndex(c=>c.start<=now&&(c.end===null||c.end>now));if(idx<0)return fail('Tidak ada campaign berjalan.',409);const c=campaigns[idx];campaigns[idx]={...c,end:Math.min(c.end??Infinity,Math.max(c.start+HOUR,Math.ceil(now/HOUR)*HOUR))};}
   await execute('UPDATE studios SET campaigns_json=CAST(? AS JSON) WHERE id=?',[JSON.stringify(campaigns),id]);
   await writeAudit({actor:r.user,action:String(body.action),entityType:'studio',entityId:id,summary:'Pengaturan campaign '+studio.name,before:studio.campaigns,after:campaigns});return ok({studio:await loadStudio(id)});
   }catch(e){return fail(e instanceof Error?e.message:'Campaign tidak valid.',400);}
  }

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
    const added=dates.filter(d=>d>=today&&!studio.dates24h.includes(d));
    if(added.length){const found=await query<RowDataPacket>('SELECT id FROM studio_daily_modes WHERE studio_id=? AND date IN ('+added.map(()=>'?').join(',')+') LIMIT 1',[id,...added]);if(found.length)return fail('Tanggal 24 jam bertabrakan dengan pilihan jam kerja yang sudah tercatat.',409);}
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
      if((studio.campaigns??[]).some(c=>c.end===null||c.end>Date.now()))return fail('Akhiri atau batalkan campaign sebelum menonaktifkan studio.',409);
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

  const configChanged=body.config!==undefined||body.openHour!==undefined||body.closeHour!==undefined||body.allowedHostIds!==undefined||body.dates24h!==undefined;
  if(configChanged){
    let config;try{config=parseStudioConfig(body.config??studio.config??defaultStudioConfig(),Number(after.openHour??studio.openHour),Number(after.closeHour??studio.closeHour),after.allowedHostIds===undefined?studio.allowedHostIds:after.allowedHostIds as string[]|null);await validateAssignedHosts(config);}catch(e){return fail(e instanceof Error?e.message:'Konfigurasi tidak valid.',400);}
    if((studio.campaigns??[]).some(c=>c.end===null||c.end>Date.now())&&!supportsCampaign(config))return fail('Akhiri campaign sebelum mengubah aturan sesi 60 menit.',409);
    const changed=JSON.stringify(config)!==JSON.stringify(parseStudioConfig(studio.config??defaultStudioConfig(),studio.openHour,studio.closeHour,studio.allowedHostIds))||Number(after.openHour??studio.openHour)!==studio.openHour||Number(after.closeHour??studio.closeHour)!==studio.closeHour||JSON.stringify(after.allowedHostIds===undefined?studio.allowedHostIds:after.allowedHostIds)!==JSON.stringify(studio.allowedHostIds)||JSON.stringify(after.dates24h??studio.dates24h)!==JSON.stringify(studio.dates24h);
    if(changed){const busy=await query<RowDataPacket>("SELECT id FROM sessions WHERE studio_id=? AND status IN ('berjalan','menunggu_hasil') LIMIT 1",[id]);if(busy.length)return fail('Selesaikan sesi terbuka sebelum mengubah aturan studio.',409);sets.push('config_json=CAST(? AS JSON)');params.push(JSON.stringify(config));after.config=config;}
  }
  if (!sets.length) return fail('Tidak ada perubahan.', 400);
  params.push(id);
  await execute(`UPDATE studios SET ${sets.join(', ')} WHERE id = ?`, params);
  await writeAudit({
    actor: r.user, action: 'studio.update', entityType: 'studio', entityId: id,
    summary: `Ubah studio ${after.name ?? studio.name}`,
    before: { name: studio.name, openHour: studio.openHour, closeHour: studio.closeHour, dates24h: studio.dates24h, allowedHostIds: studio.allowedHostIds, active: studio.active,config:studio.config },
    after,
  });
  return ok({ studio: await loadStudio(id) });
  });
}

export async function DELETE(req:Request,ctx:Ctx){
 const r=await requireAdmin();if(r.error)return r.error;
 const {id}=await ctx.params;if(!isValidId(id))return fail('ID tidak valid.',400);
 const b=await readJson(req);return studioLifecycle(id,'delete',r.user,b.confirmation);
}

import {query,type RowDataPacket} from '@/lib/db';
import {ensureTiktokOrdersTable} from '@/lib/tiktok-import';
import { requireAdmin, ok, fail } from '@/lib/http';
import { loadStudio } from '@/lib/queries';
import { isValidId } from '@/lib/validate';
import { analyzeImportForStudio } from '@/lib/tiktok-import';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Batas upload: 5 MB — cukup untuk file ekspor TikTok bulanan. */
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export async function POST(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;

  try {
    const form = await req.formData();
    const studioId = String(form.get('studioId') ?? '').trim();
    const allowOverwriteVerified = form.get('allowOverwriteVerified') === 'true';
    const file = form.get('file');

    const financeOnly=studioId==="finance-only";
    if (!financeOnly&&!isValidId(studioId)) return fail('Studio tidak valid.', 400);
    const studio = financeOnly?{id:studioId,name:"Keuangan saja"}:await loadStudio(studioId);
    if (!studio) return fail('Studio tidak ditemukan.', 404);

    if (!(file instanceof File)) return fail('File Excel (.xlsx) wajib diunggah.', 400);
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      return fail('Format file harus .xlsx.', 400);
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return fail('Ukuran file maksimal 5 MB.', 413);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const analysis = await analyzeImportForStudio(studioId, buffer, allowOverwriteVerified);

    if(!financeOnly){await ensureTiktokOrdersTable();const mapped=new Map(analysis.orders.map(o=>[o.orderId,o]));for(let i=0;i<analysis.orders.length;i+=500){const ids=analysis.orders.slice(i,i+500).map(o=>o.orderId);const rows=await query<RowDataPacket>('SELECT order_id,studio_id,session_id,order_date FROM tiktok_orders WHERE order_id IN ('+ids.map(()=>'?').join(',')+')',ids);for(const row of rows){const next=mapped.get(String(row.order_id))!;if(row.studio_id!==studioId)return fail('Konflik studio pada order '+row.order_id+'. Periksa sumber Excel.',409);if(row.order_date!==next.orderDate||row.session_id&&row.session_id!==next.sessionId)return fail('Riwayat mapping order '+row.order_id+' berbeda; perlu review admin.',409);}}}
    return ok({
      studio: { id: studio.id, name: studio.name },
      stats: analysis.stats,
      activeRunningInStudio: analysis.activeRunningInStudio,
      sessions: analysis.sessions,
      unmatchedBuckets: analysis.unmatchedBuckets,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal membaca file Excel.';
    return fail(msg, 400);
  }
}

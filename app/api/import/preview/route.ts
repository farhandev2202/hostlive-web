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

    return ok({
      studio: { id: studio.id, name: studio.name },
      stats: analysis.stats,
      historyExamples:analysis.historyExamples,
      activeRunningInStudio: analysis.activeRunningInStudio,
      sessions: analysis.sessions,
      unmatchedBuckets: analysis.unmatchedBuckets,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal membaca file Excel.';
    return fail(msg, 400);
  }
}

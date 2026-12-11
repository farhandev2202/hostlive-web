import { ImportUploadError, readImportUpload } from '@/lib/import-upload';
import { requireAdmin, ok, fail } from '@/lib/http';
import { loadStudio } from '@/lib/queries';
import { isValidId } from '@/lib/validate';
import { analyzeImportForStudio } from '@/lib/tiktok-import';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const r = await requireAdmin();
  if (r.error) return r.error;

  try {
    const { studioId, allowOverwriteVerified, file } = await readImportUpload(req);

    const financeOnly=studioId==="finance-only";
    if (!financeOnly&&!isValidId(studioId)) return fail('Studio tidak valid.', 400);
    const studio = financeOnly?{id:studioId,name:"Keuangan saja"}:await loadStudio(studioId);
    if (!studio) return fail('Studio tidak ditemukan.', 404);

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
    if (err instanceof ImportUploadError) return fail(err.message, err.status);
    if (typeof err === 'object' && err !== null && 'code' in err) {
      console.error('TikTok import failed:', err.code);
      return fail('Layanan impor tidak dapat memproses file saat ini.', 500);
    }
    const msg = err instanceof Error ? err.message : 'Gagal membaca file Excel.';
    return fail(msg, 400);
  }
}

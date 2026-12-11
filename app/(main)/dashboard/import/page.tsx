"use client";

import { fmtActualSessionTime } from '@/lib/time';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Info,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/AuthProvider';
import { getStudios } from '@/lib/api-service';
import { canCommitImport, importStep } from '@/lib/import-workflow';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Pagination, usePagination } from '@/components/ui/pagination';

interface StudioOption {
  id: string;
  name: string;
  active: boolean;
}

interface PreviewSession {
  sessionId: string;
  hostId: string;
  hostName: string;
  date: string;
  slotStart: number;
  slotEnd: number;
  startedAt: number;
  endedAt: number | null;
  status: string;
  verified: boolean;
  validOrders: number;
  invalidOrders: number;
  gmv: number;
  commission: number;
  closings: number;
  skippedVerified: boolean;
}

interface UnmatchedBucket {
  date: string;
  slotStart: number;
  validOrders: number;
  invalidOrders: number;
  gmv: number;
  commission: number;
}

interface PreviewResponse {
  studio: { id: string; name: string };
  stats: {
    totalRows: number;
    financeRows:number;videoRows:number;otherRows:number;
    liveRows: number;
    nonLiveRows: number;
    validLiveRows: number;
    invalidLiveRows: number;
    matchedOrders: number;
    unmatchedOrders: number;
    preservedHistory:number;
  };
  historyExamples:{orderId:string;orderDate:string;previousHost:string;previousSessionId:string;suggestedHost:string|null;suggestedSessionId:string|null}[];
  activeRunningInStudio: number;
  sessions: PreviewSession[];
  unmatchedBuckets: UnmatchedBucket[];
}

function formatCurrency(val: number): string {
  return `Rp ${val.toLocaleString('id-ID')}`;
}

function formatSlot(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:00`;
}

export default function ImportExcelPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [studios, setStudios] = useState<StudioOption[]>([]);
  const [studioId, setStudioId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [allowOverwriteVerified, setAllowOverwriteVerified] = useState(false);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const busy = analyzing || committing;
  const step = importStep({ preview: !!preview, completed: !!successMsg, busy });
  const lockedSessions = preview?.sessions.filter(session => session.skippedVerified).length ?? 0;
  const canCommit = canCommitImport({
    hasFile: !!file, hasDestination: !!studioId, hasPreview: !!preview,
    financeRows: preview?.stats.financeRows ?? 0, hasLockedSession: lockedSessions > 0, busy,
  });

  const previewSessionsPager = usePagination(preview?.sessions || [], 10);
  const unmatchedBucketsPager = usePagination(preview?.unmatchedBuckets || [], 10);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
      return;
    }
    if (user && (user.role !== 'admin')) {
      router.push('/host');
      return;
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    const loadStudios = async () => {
      const res = await getStudios(true);
      if (res.ok) {
        setStudios(res.studios as StudioOption[]);
      }
    };
    if ((user?.role === 'admin')) loadStudios();
  }, [user]);

  const handlePreview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setSuccessMsg(null);
    setPreview(null);

    if (!studioId) {
      setError('Pilih tujuan import terlebih dahulu.');
      return;
    }
    if (!file) {
      setError('Pilih file Excel (.xlsx) terlebih dahulu.');
      return;
    }

    setAnalyzing(true);
    try {
      const form = new FormData();
      form.append('studioId', studioId);
      form.append('allowOverwriteVerified', String(allowOverwriteVerified));
      form.append('file', file);

      const res = await fetch('/api/import/preview', { method: 'POST', body: form });
      const data = await res.json();
      if (!data.ok) {
        setError(data.err || 'Gagal menganalisis file Excel.');
      } else {
        setPreview(data as PreviewResponse);
      }
    } catch {
      setError('Terjadi kesalahan jaringan saat menganalisis file.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCommit = async () => {
    if (!studioId || !file || !preview || !canCommit) return;
    setError(null);
    setSuccessMsg(null);
    setCommitting(true);

    try {
      const form = new FormData();
      form.append('studioId', studioId);
      form.append('allowOverwriteVerified', String(allowOverwriteVerified));
      form.append('file', file);

      const res = await fetch('/api/import/commit', { method: 'POST', body: form });
      const data = await res.json();
      if (!data.ok) {
        setError(data.err || 'Gagal menyimpan hasil import.');
        toast.error(data.err || 'Gagal menyimpan import');
      } else {
        const msg = `Berhasil menyimpan ${data.stats.financeRows} baris keuangan dan memperbarui ${data.updatedSessions} sesi.`;
        setSuccessMsg(msg);
        toast.success(msg);
        setPreview(null);
      }
    } catch {
      setError('Terjadi kesalahan jaringan saat menyimpan.');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="admin-page-stack space-y-6">
      <header className="space-y-1">
        <h1 className="font-semibold tracking-tight">Import data TikTok</h1>
        <p className="text-sm text-muted-foreground">Unggah Excel, periksa hasil pencocokan, lalu simpan.</p>
      </header>
      <ol className="grid grid-cols-3 gap-2" aria-label="Tahapan import">
        {['Unggah', 'Periksa', 'Simpan'].map((label, index) => (
          <li key={label} aria-current={step === index + 1 ? 'step' : undefined}
            className={'rounded-md border px-3 py-3 text-sm ' + (step === index + 1 ? 'border-signal bg-card font-semibold' : 'border-border text-muted-foreground')}>
            <span className="mr-2 tabular-nums">{index + 1}.</span>{label}
          </li>
        ))}
      </ol>

      {successMsg && (
        <div className="flex items-center gap-2.5 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success" role="status">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-primary" />
              Unggah File Ekspor TikTok (.xlsx)
            </CardTitle>
            <CardDescription>
              Pilih studio asal file. Untuk data pusat yang mencakup beberapa studio atau studio belum diketahui, pilih Keuangan saja.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handlePreview} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="imp-studio" className="text-sm font-medium text-foreground">
                    Tujuan Import
                  </label>
                  <select
                    id="imp-studio"
                    name="studioId"
                    value={studioId}
                    disabled={busy}
                    onChange={(e) => {
                      setStudioId(e.target.value);
                      setSuccessMsg(null);
                      setPreview(null);
                    }}
                    className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="">-- Pilih tujuan --</option>
                    <option value="finance-only">Keuangan saja (tanpa mengubah sesi)</option>
                    {studios.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} {!s.active ? '(Nonaktif)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="imp-file" className="text-sm font-medium text-foreground">
                    File Excel TikTok
                  </label>
                  <input
                    id="imp-file"
                    name="file"
                    type="file"
                    accept=".xlsx"
                    disabled={busy}
                    onChange={(e) => {
                      setFile(e.target.files?.[0] || null);
                      setSuccessMsg(null);
                      setPreview(null);
                    }}
                    className="flex h-10 w-full cursor-pointer rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground file:mr-3 file:rounded-md file:border-0 file:bg-primary/10 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-primary hover:file:bg-primary/20"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm text-foreground">
                <input
                  id="imp-overwrite-verified"
                  name="allowOverwriteVerified"
                  disabled={busy || studioId==="finance-only"}
                  type="checkbox"
                  checked={allowOverwriteVerified}
                  onChange={(e) => {
                    setAllowOverwriteVerified(e.target.checked);
                    setSuccessMsg(null);
                    setPreview(null);
                  }}
                  className="h-4 w-4 rounded border-input text-primary focus:ring-ring"
                />
                <span>Izinkan perbarui sesi yang sudah terverifikasi (untuk rekonsiliasi komisi aktual)</span>
              </label>

              <Button type="submit" disabled={busy || !studioId || !file}>
                {analyzing ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Menganalisis...
                  </>
                ) : (
                  <>
                    <Upload className="mr-2 h-4 w-4" />
                    Periksa file
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Info className="h-4 w-4 text-primary" />
              Sebelum import
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs text-muted-foreground">
            <p>• Hanya LIVE dihitung untuk sesi host bila memilih studio. Pilih Keuangan saja jika file berisi beberapa studio atau tidak diketahui studio asalnya. Semua konten dicatat pada Keuangan.</p>
            <details className="admin-disclosure"><summary>Aturan pencocokan</summary><div className="space-y-2 p-3"><p>• Status <strong>Tidak memenuhi syarat</strong> dikeluarkan dari GMV, Komisi, dan Closing.</p>
            <p>• Pencocokan sesi mengacu <strong>100% pada waktu pesanan</strong> di studio yang dipilih (bukan ID Konten).</p>
            <p>• Jika status masih <em>AwaitingPayment / Dalam proses</em>, komisi memakai nilai <strong>Perkiraan Komisi + Bonus</strong>.</p>
            <p>• Re-import file periode yang sama bersifat <strong>idempoten</strong> (anti-duplikasi keuangan berdasarkan ID pesanan dan SKU).</p></div></details>
          </CardContent>
        </Card>
      </div>

      {preview && (
        <div className="admin-page-stack space-y-6">
          {preview.activeRunningInStudio > 0 && (
            <div className="flex items-center gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning-foreground" role="status">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <span>
                Ada <strong>{preview.activeRunningInStudio}</strong> sesi yang sedang berjalan di studio{' '}
                <strong>{preview.studio.name}</strong>. Import tetap bisa dijalankan — sesi yang sedang live
                <strong> tidak akan diubah</strong>; order baru tetap tersimpan tanpa atribusi otomatis. Import ulang setelah sesi ditutup untuk mapping realtime.
              </span>
            </div>
          )}

          <section aria-labelledby="import-review-title" className="space-y-3">
            <h2 id="import-review-title" className="font-semibold">Hasil pemeriksaan</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                { label: 'Baris keuangan', value: preview.stats.financeRows },
                { label: 'Pesanan LIVE cocok', value: preview.stats.matchedOrders },
                { label: 'LIVE tidak memenuhi syarat', value: preview.stats.invalidLiveRows },
                { label: 'Pesanan perlu review', value: preview.stats.unmatchedOrders },
              ].map(item => <Card key={item.label}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{item.label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{item.value.toLocaleString('id-ID')}</p></CardContent></Card>)}
            </div>
            <details className="admin-disclosure">
              <summary>Rincian isi file</summary>
              <dl className="grid gap-3 p-4 sm:grid-cols-3">
                {[
                  ['Total baris', preview.stats.totalRows], ['LIVE', preview.stats.liveRows],
                  ['Video', preview.stats.videoRows], ['Showcase / lainnya', preview.stats.otherRows],
                  ['LIVE non-TMS', preview.stats.validLiveRows],
                  ['Cocok waktu aktual', preview.stats.matchedOrders - preview.stats.preservedHistory],
                  ['Mapping historis dipertahankan', preview.stats.preservedHistory],
                ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums">{Number(value).toLocaleString('id-ID')}</dd></div>)}
              </dl>
            </details>
          </section>

          {preview.stats.preservedHistory>0&&<Card><CardHeader><CardTitle className="text-base">Riwayat mapping dipertahankan ({preview.stats.preservedHistory} order)</CardTitle><CardDescription>Import ulang memperbarui nilai dan status order pada sesi yang sudah tercatat. Perbedaan dengan mapping realtime tidak memindahkan order otomatis. Periksa atribusi aktual di Transaksi TikTok.</CardDescription></CardHeader><CardContent className="space-y-2"><div className="max-h-72 overflow-auto"><table className="w-full text-left text-xs"><thead><tr><th className="p-2">Order</th><th className="p-2">Sesi lama</th><th className="p-2">Kandidat realtime</th></tr></thead><tbody>{preview.historyExamples.map(x=><tr key={x.orderId} className="border-t"><td className="p-2 font-mono">{x.orderId}<br/>{x.orderDate}</td><td className="p-2">{x.previousHost}<br/><span className="text-muted-foreground">{x.previousSessionId}</span></td><td className="p-2">{x.suggestedHost??"Tidak cocok"}<br/><span className="text-muted-foreground">{x.suggestedSessionId??""}</span></td></tr>)}</tbody></table></div>{preview.stats.preservedHistory>preview.historyExamples.length&&<p className="text-xs text-muted-foreground">Menampilkan 30 contoh pertama.</p>}</CardContent></Card>}
          {/* Matched Sessions Preview */}
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Preview Mapping per Sesi ({preview.studio.name})</CardTitle>
                <CardDescription>
                  Sesi utama yang cocok realtime atau dipertahankan dari riwayat import.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {preview.sessions.length === 0 ? (
                <div className="px-6 py-8 text-center text-sm text-muted-foreground">
                  {studioId==="finance-only"?"Mode Keuangan saja: tidak ada sesi yang diperbarui.":"Tidak ada sesi Hostlive yang cocok dengan tanggal/jam pada file ini."}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-y border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
                      <tr>
                        <th className="px-6 py-3">Tanggal</th>
                        <th className="px-6 py-3">Waktu aktual</th>
                        <th className="px-6 py-3">Host</th>
                        <th className="px-6 py-3 text-right">Order Valid</th>
                        <th className="px-6 py-3 text-right">TMS</th>
                        <th className="px-6 py-3 text-right">GMV (Target)</th>
                        <th className="px-6 py-3 text-right">Komisi</th>
                        <th className="px-6 py-3 text-right">Closing</th>
                        <th className="px-6 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {previewSessionsPager.pagedItems.map((s) => (
                        <tr key={s.sessionId} className="transition-colors hover:bg-muted/30">
                          <td className="px-6 py-3.5 font-mono text-muted-foreground">{s.date}</td>
                          <td className="px-6 py-3.5 font-mono text-muted-foreground">
                            {fmtActualSessionTime(s)}
                          </td>
                          <td className="px-6 py-3.5 font-medium text-foreground">{s.hostName}</td>
                          <td className="px-6 py-3.5 text-right font-mono text-muted-foreground">{s.validOrders}</td>
                          <td className="px-6 py-3.5 text-right font-mono text-destructive">{s.invalidOrders}</td>
                          <td className="px-6 py-3.5 text-right font-mono font-medium text-foreground">
                            {formatCurrency(s.gmv)}
                          </td>
                          <td className="px-6 py-3.5 text-right font-mono text-muted-foreground">
                            {formatCurrency(s.commission)}
                          </td>
                          <td className="px-6 py-3.5 text-right font-mono text-muted-foreground">{s.closings}</td>
                          <td className="px-6 py-3.5">
                            {s.skippedVerified ? (
                              <Badge variant="secondary">Terkunci (Verified)</Badge>
                            ) : (
                              <Badge variant="success">Siap Diperbarui</Badge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <Pagination
                page={previewSessionsPager.page}
                pageSize={previewSessionsPager.pageSize}
                totalItems={previewSessionsPager.totalItems}
                totalPages={previewSessionsPager.totalPages}
                onPageChange={previewSessionsPager.setPage}
                onPageSizeChange={previewSessionsPager.setPageSize}
              />
            </CardContent>
          </Card>

          {/* Unmatched Orders */}
          {preview.unmatchedBuckets.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Order Perlu Review ({preview.unmatchedBuckets.length} slot)</CardTitle>
                <CardDescription>
                  {studioId==="finance-only"?"Semua konten dicatat di Keuangan tanpa mengubah data operasional.":"Order LIVE tetap disimpan ke arsip TikTok dan seluruh konten ke Keuangan."}
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-y border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
                      <tr>
                        <th className="px-6 py-3">Tanggal</th>
                        <th className="px-6 py-3">Jam</th>
                        <th className="px-6 py-3 text-right">Order Valid</th>
                        <th className="px-6 py-3 text-right">Order Batal</th>
                        <th className="px-6 py-3 text-right">GMV</th>
                        <th className="px-6 py-3 text-right">Komisi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {unmatchedBucketsPager.pagedItems.map((u) => (
                        <tr key={`${u.date}-${u.slotStart}`} className="transition-colors hover:bg-muted/30">
                          <td className="px-6 py-3 font-mono text-muted-foreground">{u.date}</td>
                          <td className="px-6 py-3 font-mono text-muted-foreground">{formatSlot(u.slotStart)}</td>
                          <td className="px-6 py-3 text-right font-mono text-foreground">{u.validOrders}</td>
                          <td className="px-6 py-3 text-right font-mono text-muted-foreground">{u.invalidOrders}</td>
                          <td className="px-6 py-3 text-right font-mono font-medium text-foreground">
                            {formatCurrency(u.gmv)}
                          </td>
                          <td className="px-6 py-3 text-right font-mono text-muted-foreground">
                            {formatCurrency(u.commission)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={unmatchedBucketsPager.page}
                  pageSize={unmatchedBucketsPager.pageSize}
                  totalItems={unmatchedBucketsPager.totalItems}
                  totalPages={unmatchedBucketsPager.totalPages}
                  onPageChange={unmatchedBucketsPager.setPage}
                  onPageSizeChange={unmatchedBucketsPager.setPageSize}
                />
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader><CardTitle>Konfirmasi penyimpanan</CardTitle><CardDescription>Tujuan: {preview.studio.name} · {preview.stats.financeRows.toLocaleString('id-ID')} baris keuangan. Pastikan hasil pemeriksaan di atas sesuai.</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              {lockedSessions > 0 && <p role="alert" className="text-sm text-destructive">{lockedSessions} sesi terverifikasi terkunci. Periksa sesi sebelum menyimpan.</p>}
              <Button
                type="button"
                onClick={handleCommit}
                disabled={!canCommit}
              >
                {committing ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Menyimpan...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    Simpan hasil import
                  </>
                )}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

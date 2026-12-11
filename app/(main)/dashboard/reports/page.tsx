"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Home, ChevronRight, Download, Target, CheckCircle2, AlertCircle, X, Trophy, CalendarDays, Users, Wallet, Radio, Printer, FileSpreadsheet, ShieldCheck, TrendingUp, TrendingDown, AlertTriangle, Lock, Unlock, Package, Store, Sparkles } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useMonth } from '@/components/providers/MonthProvider';
import { getHosts, setTarget, setReportStatus } from '@/lib/api-service';
import { jakartaMonth } from '@/lib/time';
import { useRouter } from 'next/navigation';
import { useReports } from '@/features/reports/hooks/useReports';
import { ReportsTable } from '@/features/reports/components/ReportsTable';
import { ReportsCharts } from '@/features/reports/components/ReportsCharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Pagination, usePagination } from '@/components/ui/pagination';

function formatMinutes(ms: number): string {
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  return `${hours}j ${minutes}m`;
}

export default function ReportsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { month } = useMonth();
  const [hosts, setHosts] = useState<any[]>([]);
  const {
    reportData, targets, leaderboard, dailyTrend, studioBreakdown, previous, quality,
    topProducts, topStores, insights, status, targetSummary, weekly,
    loading, error: fetchError, refetch,
  } = useReports(month);
  const reportsPager = usePagination(reportData, 10);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);
  const [showTargetModal, setShowTargetModal] = useState(false);
  const [targetForm, setTargetForm] = useState({
    hostId: '',
    targetGmv: '',
    targetSessions: '',
  });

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
    if (fetchError) setError(fetchError);
  }, [fetchError]);

  useEffect(() => {
    const loadHosts = async () => {
      try {
        const res = await getHosts();
        if (res.ok) {
          setHosts(res.hosts.filter((h: any) => h.role === 'host'));
        }
      } catch {
        // silent
      }
    };
    if (user) loadHosts();
  }, [user]);

  const handleSetTarget = async () => {
    setError(null);
    setSuccess(null);
    const res = await setTarget({
      hostId: targetForm.hostId,
      month,
      targetGmv: parseInt(targetForm.targetGmv.replace(/\D/g, '')) || 0,
      targetSessions: parseInt(targetForm.targetSessions.replace(/\D/g, '')) || 0,
    });
    if (res.ok) {
      setSuccess('Target berhasil disimpan.');
      setShowTargetModal(false);
      setTargetForm({ hostId: '', targetGmv: '', targetSessions: '' });
      await refetch();
    } else {
      setError(res.err);
    }
  };

  const handleExportCsv = async () => {
    setError(null);
    try {
      const res = await fetch(`/api/reports?month=${encodeURIComponent(month)}&format=csv`);
      if (!res.ok) {
        setError('Gagal mengekspor CSV.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `rekap-hostlive-${month}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Gagal mengekspor CSV.');
    }
  };

  const handleExportExcel = () => {
    window.location.href = `/api/reports?month=${encodeURIComponent(month)}&format=xlsx`;
  };

  const openStatusModal = () => {
    setStatusNote(status.note || '');
    setShowStatusModal(true);
  };

  const handleSetStatus = async (nextStatus: 'draft' | 'final') => {
    setStatusBusy(true);
    setError(null);
    setSuccess(null);
    const res = await setReportStatus({ month, status: nextStatus, note: statusNote });
    if (res.ok) {
      setSuccess(nextStatus === 'final' ? `Laporan ${month} difinalkan.` : `Laporan ${month} dibuka kembali.`);
      setShowStatusModal(false);
      await refetch();
    } else {
      setError(res.err);
    }
    setStatusBusy(false);
  };

  const totalGmv = reportData.reduce((acc, h) => acc + h.gmv, 0);
  const totalCommission = reportData.reduce((acc, h) => acc + h.commission, 0);
  const totalSessions = reportData.reduce((acc, h) => acc + h.sessions, 0);
  const activeHosts = reportData.filter((h) => h.active).length;
  const avgGmv = reportData.length ? Math.round(totalGmv / reportData.length) : 0;
  const monthLabel = new Date(`${month}-01T00:00:00Z`).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });
  const prevTotals = previous?.totals;
  const deltaPct = (current: number, prev: number | undefined) =>
    prev && prev > 0 ? ((current - prev) / prev) * 100 : null;
  const isFinal = status.status === 'final';
  const prevMap = new Map<string, number>(
    (previous?.perHost || []).map((p: any) => [String(p.hostId), Number(p.gmv || 0)]),
  );
  const growthList = reportData
    .map((h) => {
      const prev = prevMap.get(h.hostId) || 0;
      const pct = prev > 0 ? ((h.gmv - prev) / prev) * 100 : (h.gmv > 0 ? 100 : 0);
      return { name: h.hostName, current: h.gmv, previous: prev, pct };
    })
    .sort((a, b) => b.pct - a.pct);

  return (
    <div className="admin-page-stack space-y-6">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          <Link href="/dashboard" aria-label="Dashboard" className="-m-1 rounded p-1 hover:text-foreground">
            <Home className="h-3.5 w-3.5" />
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-medium text-foreground">Laporan</span>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-medium text-foreground">Rekap Bulanan</span>
        </div>
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-foreground">Rekap Bulanan</h1>
        <p className="text-sm text-muted-foreground">Evaluasi performa host, target bulanan, leaderboard backup, dan ekspor CSV.</p>
      </div>

      <div className="admin-page-toolbar sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/95 px-4 py-3 shadow-sm backdrop-blur">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <CalendarDays className="h-4 w-4 text-signal" />
          <span className="text-muted-foreground">Periode</span>
          <strong className="text-foreground">{monthLabel}</strong>
          <Badge variant="secondary" className="ml-1">{reportData.length} host</Badge>
          {isFinal ? (
            <Badge variant="success" className="gap-1"><Lock className="h-3 w-3" /> Final</Badge>
          ) : (
            <Badge variant="outline" className="gap-1"><Unlock className="h-3 w-3" /> Draft</Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Button type="button" variant="outline" onClick={() => setShowTargetModal(true)}>
            <Target className="mr-1.5 h-4 w-4" />
            Atur Target
          </Button>
          <Button type="button" variant="outline" onClick={openStatusModal}>
            <ShieldCheck className="mr-1.5 h-4 w-4" />
            {isFinal ? 'Buka Laporan' : 'Finalisasi'}
          </Button>
          <Button type="button" variant="outline" onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" />
            Cetak
          </Button>
          <Button type="button" variant="outline" onClick={handleExportCsv}>
            <Download className="mr-1.5 h-4 w-4" />
            CSV
          </Button>
          <Button type="button" onClick={handleExportExcel}>
            <FileSpreadsheet className="mr-1.5 h-4 w-4" />
            Excel
          </Button>
        </div>
      </div>

      {isFinal && status.note && (
        <div className="rounded-lg border border-success/30 bg-success/10 px-4 py-2 text-xs text-success">
          <strong>Catatan final:</strong> {status.note}
          {status.finalizedBy ? ` — oleh ${status.finalizedBy}` : ''}
        </div>
      )}

      {success && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success" role="status">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{success}</span>
          </div>
          <button type="button" onClick={() => setSuccess(null)} className="rounded p-1 hover:bg-success/15" aria-label="Tutup">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="rounded p-1 hover:bg-destructive/15" aria-label="Tutup">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="admin-metric-grid grid gap-3">
        {[
          { label: 'Total GMV', value: `Rp ${totalGmv.toLocaleString('id-ID')}`, icon: Wallet, tone: 'text-success', delta: deltaPct(totalGmv, prevTotals?.gmv) },
          { label: 'Komisi', value: `Rp ${totalCommission.toLocaleString('id-ID')}`, icon: Wallet, tone: 'text-foreground', delta: deltaPct(totalCommission, prevTotals?.commission) },
          { label: 'Sesi Utama', value: totalSessions.toLocaleString('id-ID'), icon: Radio, tone: 'text-foreground', delta: deltaPct(totalSessions, prevTotals?.sessions) },
          { label: 'Host Aktif', value: `${activeHosts}/${reportData.length}`, icon: Users, tone: 'text-foreground', delta: null },
          { label: 'Rata-rata GMV/Host', value: `Rp ${avgGmv.toLocaleString('id-ID')}`, icon: Trophy, tone: 'text-primary', delta: null },
        ].map((item) => (
          <Card key={item.label}>
            <CardContent className="flex items-start gap-3 p-4">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <item.icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="text-xs text-muted-foreground">{item.label}</div>
                <div className={`admin-metric-value mt-0.5 font-mono text-lg font-semibold tracking-tight ${item.tone}`}>{item.value}</div>
                {item.delta !== null && (
                  <div className={`mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-medium ${item.delta >= 0 ? 'text-success' : 'text-destructive'}`}>
                    {item.delta >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                    {Math.abs(item.delta).toFixed(1)}% vs {previous?.month || 'bulan lalu'}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {(targetSummary || insights) && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          {targetSummary && (
            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-base">Target vs Realisasi</CardTitle>
                <Badge variant={targetSummary.achievementPct >= 100 ? 'success' : 'secondary'}>
                  {targetSummary.achievementPct.toFixed(1)}%
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <div className="text-xs text-muted-foreground">Realisasi GMV</div>
                    <div className="font-mono text-xl font-semibold text-success">
                      Rp {targetSummary.achievedGmv.toLocaleString('id-ID')}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-muted-foreground">Target GMV</div>
                    <div className="font-mono text-lg font-semibold text-foreground">
                      Rp {targetSummary.targetGmv.toLocaleString('id-ID')}
                    </div>
                  </div>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full ${targetSummary.achievementPct >= 100 ? 'bg-success' : 'bg-primary'}`}
                    style={{ width: `${Math.min(100, Math.max(0, targetSummary.achievementPct))}%` }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-lg border border-border px-2 py-1.5">
                    <div className="font-mono text-sm font-semibold text-foreground">{targetSummary.hostsWithTarget}</div>
                    <div className="text-muted-foreground">Punya target</div>
                  </div>
                  <div className="rounded-lg border border-warning/30 bg-warning/10 px-2 py-1.5">
                    <div className="font-mono text-sm font-semibold text-warning">{targetSummary.hostsBelowTarget}</div>
                    <div className="text-muted-foreground">Di bawah target</div>
                  </div>
                  <div className="rounded-lg border border-border px-2 py-1.5">
                    <div className="font-mono text-sm font-semibold text-muted-foreground">{targetSummary.hostsWithoutTarget}</div>
                    <div className="text-muted-foreground">Tanpa target</div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {insights && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-base">
                  <Sparkles className="h-4 w-4 text-signal" /> Insight Bulan Ini
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-sm">
                {insights.bestDay && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Hari terbaik</span>
                    <span className="font-medium text-foreground">
                      {insights.bestDay.date.slice(8)} · Rp {insights.bestDay.gmv.toLocaleString('id-ID')}
                    </span>
                  </div>
                )}
                {insights.worstDay && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Hari terendah</span>
                    <span className="font-medium text-foreground">
                      {insights.worstDay.date.slice(8)} · Rp {insights.worstDay.gmv.toLocaleString('id-ID')}
                    </span>
                  </div>
                )}
                {insights.topGrowth && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Paling naik</span>
                    <span className="font-medium text-success">
                      {insights.topGrowth.name} · +{insights.topGrowth.pct.toFixed(0)}%
                    </span>
                  </div>
                )}
                {insights.topDecline && insights.topDecline.pct < 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Paling turun</span>
                    <span className="font-medium text-destructive">
                      {insights.topDecline.name} · {insights.topDecline.pct.toFixed(0)}%
                    </span>
                  </div>
                )}
                {insights.gmvPerHour && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">GMV/jam tertinggi</span>
                    <span className="font-medium text-foreground">
                      {insights.gmvPerHour.name} · Rp {insights.gmvPerHour.value.toLocaleString('id-ID')}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
                  <span className="text-muted-foreground">Proyeksi akhir bulan</span>
                  <span className="font-mono font-semibold text-primary">
                    Rp {insights.projectedGmv.toLocaleString('id-ID')}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Berdasarkan {insights.elapsedDays}/{insights.totalDays} hari berjalan.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Rekap Mingguan</CardTitle>
          </CardHeader>
          <CardContent>
            {weekly.length === 0 ? (
              <p className="text-sm text-muted-foreground">Belum ada data mingguan.</p>
            ) : (
              <div className="space-y-2">
                {weekly.map((w) => {
                  const max = Math.max(...weekly.map((x) => x.gmv), 1);
                  return (
                    <div key={w.week} className="flex items-center gap-3">
                      <span className="w-8 font-mono text-xs text-muted-foreground">{w.week}</span>
                      <div className="h-6 flex-1 overflow-hidden rounded bg-muted">
                        <div
                          className="flex h-full items-center justify-end rounded bg-primary/70 px-2 text-[10px] font-semibold text-primary-foreground"
                          style={{ width: `${Math.max(4, (w.gmv / max) * 100)}%` }}
                        >
                          {w.gmv > 0 ? `Rp ${(w.gmv / 1_000_000).toFixed(1)} jt` : ''}
                        </div>
                      </div>
                      <span className="w-16 text-right font-mono text-xs text-muted-foreground">{w.sessions} sesi</span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1.5 text-base">
              <ShieldCheck className="h-4 w-4 text-warning" /> Kualitas Data
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg border border-border p-2.5">
              <div className="font-mono text-lg font-semibold text-foreground">{quality?.unverifiedSessions ?? 0}</div>
              <div className="text-[11px] text-muted-foreground">Sesi belum verifikasi</div>
            </div>
            <div className="rounded-lg border border-border p-2.5">
              <div className="font-mono text-lg font-semibold text-foreground">{quality?.sessionsWithoutResult ?? 0}</div>
              <div className="text-[11px] text-muted-foreground">Sesi tanpa hasil</div>
            </div>
            <div className="rounded-lg border border-warning/30 bg-warning/10 p-2.5">
              <div className="font-mono text-lg font-semibold text-warning">{quality?.unmatchedOrders ?? 0}</div>
              <div className="text-[11px] text-muted-foreground">Order tanpa sesi</div>
              <div className="text-[10px] text-muted-foreground">Rp {(quality?.unmatchedGmv ?? 0).toLocaleString('id-ID')}</div>
            </div>
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-2.5">
              <div className="font-mono text-lg font-semibold text-destructive">{quality?.adjustments ?? 0}</div>
              <div className="text-[11px] text-muted-foreground">Adjustment/refund</div>
              <div className="text-[10px] text-muted-foreground">Rp {(quality?.adjustmentsGap ?? 0).toLocaleString('id-ID')}</div>
            </div>
          </CardContent>
        </Card>
      </div>

      <ReportsCharts
        reportData={reportData}
        dailyTrend={dailyTrend}
        studioBreakdown={studioBreakdown}
        loading={loading}
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Rekap Per Host — {month}</CardTitle>
          <Badge variant="secondary">{reportData.length} host</Badge>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <ReportsTable reportData={reportsPager.pagedItems} targets={targets} month={month} loading={loading} />
          </div>
          {!loading && (
            <Pagination
              page={reportsPager.page}
              pageSize={reportsPager.pageSize}
              totalItems={reportsPager.totalItems}
              totalPages={reportsPager.totalPages}
              onPageChange={reportsPager.setPage}
              onPageSizeChange={reportsPager.setPageSize}
            />
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Trophy className="h-4 w-4 text-success" /> Top GMV
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {[...reportData].sort((a, b) => b.gmv - a.gmv).slice(0, 5).map((h, idx) => (
              <div key={h.hostId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                <span className="font-medium text-foreground">{idx + 1}. {h.hostName}</span>
                <span className="font-mono text-xs text-success">Rp {h.gmv.toLocaleString('id-ID')}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Trophy className="h-4 w-4 text-primary" /> Top Closing
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {[...reportData].sort((a, b) => b.closings - a.closings).slice(0, 5).map((h, idx) => (
              <div key={h.hostId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                <span className="font-medium text-foreground">{idx + 1}. {h.hostName}</span>
                <span className="font-mono text-xs text-muted-foreground">{h.closings} closing</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-warning" /> Paling Meningkat
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {growthList.slice(0, 5).map((g, idx) => (
              <div key={g.name} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
                <span className="font-medium text-foreground">{idx + 1}. {g.name}</span>
                <span className={`font-mono text-xs ${g.pct >= 0 ? 'text-success' : 'text-destructive'}`}>
                  {g.pct >= 0 ? '+' : ''}{g.pct.toFixed(0)}%
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {leaderboard && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Trophy className="h-4 w-4 text-warning" />
                Top Pembackup
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {leaderboard.covering.length === 0 ? (
                <p className="text-sm text-muted-foreground">Belum ada data backup.</p>
              ) : (
                leaderboard.covering.map((item, idx) => (
                  <div key={`${item.name}-${idx}`} className="flex items-center justify-between rounded-lg border border-border px-3.5 py-2.5 text-sm">
                    <span className="font-medium text-foreground">
                      {idx + 1}. {item.name}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {item.count}x ({formatMinutes(item.minutes * 60000)})
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Trophy className="h-4 w-4 text-primary" />
                Paling Sering Dibackup
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {leaderboard.covered.length === 0 ? (
                <p className="text-sm text-muted-foreground">Belum ada data backup.</p>
              ) : (
                leaderboard.covered.map((item, idx) => (
                  <div key={`${item.name}-${idx}`} className="flex items-center justify-between rounded-lg border border-border px-3.5 py-2.5 text-sm">
                    <span className="font-medium text-foreground">
                      {idx + 1}. {item.name}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {item.count}x ({formatMinutes(item.minutes * 60000)})
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Package className="h-4 w-4 text-signal" /> Top Produk
            </CardTitle>
            <Link href="/dashboard/analytics" className="text-xs text-primary hover:underline">Lihat Analitik</Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {topProducts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Belum ada data produk.</p>
            ) : topProducts.map((p, idx) => (
              <div key={`${p.productName}-${p.storeName}`} className="rounded-lg border border-border px-3 py-2">
                <div className="min-w-0 break-words text-sm font-medium leading-relaxed text-foreground">{idx + 1}. {p.productName}</div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted-foreground">
                  {p.storeName || '-'} · {p.orders} order · {p.hosts} host</span><strong className="shrink-0 whitespace-nowrap font-mono text-xs text-success">Rp {p.gmv.toLocaleString('id-ID')}</strong>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Store className="h-4 w-4 text-primary" /> Top Toko
            </CardTitle>
            <Link href="/dashboard/analytics" className="text-xs text-primary hover:underline">Lihat Analitik</Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {topStores.length === 0 ? (
              <p className="text-sm text-muted-foreground">Belum ada data toko.</p>
            ) : topStores.map((st, idx) => (
              <div key={st.storeName} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
                <div className="min-w-0">
                  <div className="break-words font-medium text-foreground">{idx + 1}. {st.storeName || '(tanpa toko)'}</div>
                  <div className="text-[11px] text-muted-foreground">{st.orders} order · {st.hosts} host</div>
                </div>
                <span className="shrink-0 whitespace-nowrap font-mono text-xs text-success">Rp {st.gmv.toLocaleString('id-ID')}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {showStatusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
          <Card className="w-full max-w-md shadow-2xl">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>{isFinal ? 'Buka Laporan' : 'Finalisasi Laporan'} — {monthLabel}</CardTitle>
              <button type="button" onClick={() => setShowStatusModal(false)} className="rounded-lg p-1 text-muted-foreground hover:bg-accent" aria-label="Tutup">
                <X className="h-5 w-5" />
              </button>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              {isFinal ? (
                <p className="text-sm text-muted-foreground">
                  Laporan akan dikembalikan ke status <strong>Draft</strong> sehingga bisa direview ulang.
                  {status.finalizedBy ? ` Difinalkan oleh ${status.finalizedBy}.` : ''}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Selesaikan dan verifikasi sesi utama sebelum finalisasi. Angka laporan dan ekspor akan disimpan saat status menjadi <strong>Final</strong>.
                </p>
              )}
              <div className="space-y-1.5">
                <label htmlFor="status-note" className="text-sm font-medium text-foreground">Catatan (opsional)</label>
                <textarea
                  id="status-note"
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  rows={3}
                  maxLength={500}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  placeholder="Mis. angka sudah dicek, tidak ada koreksi."
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={() => setShowStatusModal(false)}>Batal</Button>
                <Button
                  type="button"
                  onClick={() => handleSetStatus(isFinal ? 'draft' : 'final')}
                  disabled={statusBusy}
                >
                  {statusBusy ? 'Menyimpan…' : isFinal ? 'Buka Kembali' : 'Finalisasi Sekarang'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {showTargetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
          <Card className="w-full max-w-md shadow-2xl">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>Atur Target Bulanan ({month})</CardTitle>
              <button type="button" onClick={() => setShowTargetModal(false)} className="rounded-lg p-1 text-muted-foreground hover:bg-accent" aria-label="Tutup">
                <X className="h-5 w-5" />
              </button>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground" htmlFor="target-host">Host</label>
                <select
                  id="target-host"
                  name="hostId"
                  value={targetForm.hostId}
                  onChange={(e) => setTargetForm({ ...targetForm, hostId: e.target.value })}
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">-- Pilih Host --</option>
                  {hosts.map((h) => (
                    <option key={h.id} value={h.id}>{h.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground" htmlFor="target-gmv">Target GMV (Rp)</label>
                <Input
                  id="target-gmv"
                  name="targetGmv"
                  type="text"
                  inputMode="numeric"
                  value={targetForm.targetGmv}
                  onChange={(e) => setTargetForm({ ...targetForm, targetGmv: e.target.value })}
                  placeholder="Contoh: 50000000"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground" htmlFor="target-sessions">Target Sesi</label>
                <Input
                  id="target-sessions"
                  name="targetSessions"
                  type="text"
                  inputMode="numeric"
                  value={targetForm.targetSessions}
                  onChange={(e) => setTargetForm({ ...targetForm, targetSessions: e.target.value })}
                  placeholder="Contoh: 20"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={() => setShowTargetModal(false)}>Batal</Button>
                <Button type="button" onClick={handleSetTarget}>Simpan Target</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

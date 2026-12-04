"use client";

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { Home, ChevronRight, AlertCircle, TrendingDown, ArrowRight } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useMonth } from '@/components/providers/MonthProvider';
import { useRouter } from 'next/navigation';
import { jakartaMonth } from '@/lib/time';
import { usePerformance } from '@/features/performance/hooks/usePerformance';
import { PerformanceStats } from '@/features/performance/components/PerformanceStats';
import { PerformanceTable } from '@/features/performance/components/PerformanceTable';
import { GmvChart } from '@/features/performance/components/GmvChart';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Pagination, usePagination } from '@/components/ui/pagination';

interface HostOrderAdjustment {
  orderId: string;
  orderDate: string;
  orderMonth: string;
  detectedMonth: string;
  storeName: string;
  productName: string;
  prevStatus: string;
  newStatus: string;
  prevGmv: number;
  newGmv: number;
  gapGmv: number;
  detectedAt: number;
}

export default function PerformaPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { month: currentMonth } = useMonth();
  const [studioFilter, setStudioFilter] = useState('');
  const [adjustments, setAdjustments] = useState<HostOrderAdjustment[]>([]);

  const { sessions, target, loading, error } = usePerformance(currentMonth, user?.id || '');

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch(`/api/host/orders?month=${encodeURIComponent(currentMonth)}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (active && data.ok) {
          setAdjustments(data.adjustments || []);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, currentMonth]);

  const studioOptions = useMemo(() => {
    const names = new Set(sessions.map((s) => s.studioName).filter(Boolean) as string[]);
    return [...names].sort();
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    if (!studioFilter) return sessions;
    return sessions.filter((s) => s.studioName === studioFilter);
  }, [sessions, studioFilter]);

  const sessionsPager = usePagination(filteredSessions, 10);

  const avgGmv = useMemo(() => {
    if (filteredSessions.length === 0) return 0;
    const total = filteredSessions.reduce((sum, s) => sum + (s.gmv || 0), 0);
    return Math.round(total / filteredSessions.length);
  }, [filteredSessions]);

  const gapSummary = useMemo(() => {
    const forThisMonth = adjustments.filter((a) => a.orderMonth === currentMonth);
    const detectedInThisMonth = adjustments.filter((a) => a.detectedMonth === currentMonth);
    const totalGapThisMonth = forThisMonth.reduce((sum, a) => sum + a.gapGmv, 0);
    const currentActualGmv = sessions.reduce((sum, s) => sum + (s.gmv || 0), 0);
    const initialGmvThisMonth = currentActualGmv + totalGapThisMonth;

    return {
      forThisMonth,
      detectedInThisMonth,
      totalGapThisMonth,
      currentActualGmv,
      initialGmvThisMonth,
    };
  }, [adjustments, currentMonth, sessions]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            <Link href="/host" aria-label="Sesi Live" className="-m-1 rounded p-1 hover:text-foreground">
              <Home className="h-3.5 w-3.5" />
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="font-medium text-foreground">Performa</span>
          </div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-foreground">Performa &amp; Target Saya</h1>
          <p className="text-sm text-muted-foreground">
            Pantau pencapaian target bulanan, GMV harian, dan riwayat sesi live Anda.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/host/analisis">
            <Button type="button" variant="outline" size="sm">
              Analisis Order &amp; Toko
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <PerformanceStats sessions={sessions} target={target} currentMonth={currentMonth} />

      {/* Transparansi Gap Lintas Bulan */}
      {(gapSummary.forThisMonth.length > 0 || gapSummary.detectedInThisMonth.length > 0) && (
        <Card className="border-warning/40 bg-warning/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-warning">
              <TrendingDown className="h-4 w-4" />
              Rekonsiliasi &amp; Gap Pembatalan Lintas Bulan
            </CardTitle>
            <CardDescription>
              Transparansi selisih GMV akibat pesanan bulan sebelumnya yang berubah menjadi batal/Tidak memenuhi syarat pada pembaruan Excel di bulan berikutnya.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {gapSummary.forThisMonth.length > 0 && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-lg border border-border bg-card p-3.5">
                  <div className="text-xs text-muted-foreground">GMV Awal ({currentMonth})</div>
                  <div className="mt-1 font-mono text-lg font-bold text-foreground">
                    Rp {gapSummary.initialGmvThisMonth.toLocaleString('id-ID')}
                  </div>
                </div>
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3.5">
                  <div className="text-xs font-medium text-destructive">
                    Gap Pembatalan Pasca-Bulan ({gapSummary.forThisMonth.length} order)
                  </div>
                  <div className="mt-1 font-mono text-lg font-bold text-destructive">
                    -Rp {gapSummary.totalGapThisMonth.toLocaleString('id-ID')}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-card p-3.5">
                  <div className="text-xs text-muted-foreground">GMV Akhir (Setelah Update)</div>
                  <div className="mt-1 font-mono text-lg font-bold text-success">
                    Rp {gapSummary.currentActualGmv.toLocaleString('id-ID')}
                  </div>
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Tanggal Order</th>
                    <th className="px-4 py-2.5">Periode Perubahan</th>
                    <th className="px-4 py-2.5">Produk &amp; Toko Kendala</th>
                    <th className="px-4 py-2.5">Perubahan Status</th>
                    <th className="px-4 py-2.5 text-right">Gap GMV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {adjustments.map((a) => (
                    <tr key={a.orderId} className="hover:bg-muted/30">
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-muted-foreground">
                        {a.orderDate}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-foreground">
                        {a.orderMonth} → {a.detectedMonth}
                      </td>
                      <td className="max-w-xs px-4 py-2.5">
                        <div className="line-clamp-2 font-medium text-foreground">{a.productName}</div>
                        <div className="text-xs text-muted-foreground">{a.storeName}</div>
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        <span className="text-muted-foreground">{a.prevStatus}</span> →{' '}
                        <Badge variant="destructive">{a.newStatus}</Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono font-semibold text-destructive">
                        -Rp {a.gapGmv.toLocaleString('id-ID')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>GMV Harian — {currentMonth}</CardTitle>
        </CardHeader>
        <CardContent>
          <GmvChart sessions={sessions} />
        </CardContent>
      </Card>

      {/* Session History Table */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <CardTitle>Riwayat Sesi</CardTitle>
            <Badge variant="secondary" className="font-mono">
              Rata-rata GMV: Rp {avgGmv.toLocaleString('id-ID')}
            </Badge>
          </div>
          {studioOptions.length > 0 && (
            <select
              value={studioFilter}
              onChange={(e) => setStudioFilter(e.target.value)}
              className="flex h-9 rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              aria-label="Filter studio"
            >
              <option value="">Semua Studio</option>
              {studioOptions.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          )}
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <PerformanceTable sessions={sessionsPager.pagedItems} loading={loading} />
          </div>
          {!loading && (
            <Pagination
              page={sessionsPager.page}
              pageSize={sessionsPager.pageSize}
              totalItems={sessionsPager.totalItems}
              totalPages={sessionsPager.totalPages}
              onPageChange={sessionsPager.setPage}
              onPageSizeChange={sessionsPager.setPageSize}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

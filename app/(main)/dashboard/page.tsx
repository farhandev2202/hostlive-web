"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Home,
  ChevronRight,
  AlertTriangle,
  AlertCircle,
  X,
  RefreshCw,
  Download,
  UserPlus,
  CheckSquare,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { resolveSession } from '@/lib/api-service';
import { jakartaMonth } from '@/lib/time';
import { useRouter } from 'next/navigation';
import { useDashboard } from '@/features/dashboard/hooks/useDashboard';
import { DashboardSummary } from '@/features/dashboard/components/DashboardSummary';
import { LiveSessionsTable } from '@/features/dashboard/components/LiveSessionsTable';
import { StudioStatus } from '@/features/dashboard/components/StudioStatus';
import { DashboardAnalytics } from '@/features/dashboard/components/DashboardAnalytics';
import type { Session } from '@/features/dashboard/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

function formatSyncTime(ts: number | null): string {
  if (!ts) return '--:--:--';
  const d = new Date(ts + 7 * 3600000);
  const h = String(d.getUTCHours()).padStart(2, '0');
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  const s = String(d.getUTCSeconds()).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { sessions, monthSessions, studios, loading, error: fetchError, lastUpdated, refetch } = useDashboard();

  const [error, setError] = useState<string | null>(null);
  const [resolveTarget, setResolveTarget] = useState<Session | null>(null);
  const [resolveNote, setResolveNote] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        router.push('/login');
        return;
      }
      if (user.role !== 'admin') {
        router.push('/host');
        return;
      }
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (fetchError) setError(fetchError);
  }, [fetchError]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const handleExportCsv = async () => {
    const month = jakartaMonth();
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

  const handleResolve = async () => {
    if (!resolveTarget) return;
    const res = await resolveSession(resolveTarget.id, resolveNote || undefined);
    if (res.ok) {
      setResolveTarget(null);
      setResolveNote('');
      await refetch();
    } else {
      setError(res.err);
    }
  };

  const hangingSessions = sessions.filter(
    (s) =>
      (s.status === 'berjalan' && Date.now() - s.startedAt > 2 * 60 * 60 * 1000) ||
      (s.status === 'menunggu_hasil' && s.endedAt !== null && Date.now() - s.endedAt > 60 * 60 * 1000),
  );

  const pendingVerificationCount = monthSessions.filter(
    (s) => s.status === 'selesai' && !s.coverOf && !s.verified,
  ).length;

  return (
    <div className="space-y-6">
      {/* Header + Sync Indicator + Quick Actions */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            <Link href="/dashboard" aria-label="Dashboard" className="-m-1 rounded p-1 hover:text-foreground">
              <Home className="h-3.5 w-3.5" />
            </Link>
            <span className="text-muted-foreground/50">/</span>
            <span>Dashboard</span>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-foreground">Dashboard</h1>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
              {sessions.length} sesi terbuka · {monthSessions.length} bulan ini
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Pantau sesi live, status studio, dan performa operasional.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-[11px] text-muted-foreground">
            <span className="font-mono uppercase tracking-[0.1em]">Sync</span>
            <strong className="font-mono tabular-nums text-foreground">{formatSyncTime(lastUpdated)}</strong>
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-accent hover:text-foreground"
              title="Muat ulang data"
              aria-label="Muat ulang data"
            >
              <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <Button type="button" variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Ekspor CSV
          </Button>
          <Link href="/dashboard/hosts">
            <Button type="button" variant="outline" size="sm">
              <UserPlus className="mr-1.5 h-3.5 w-3.5" />
              Kelola Host
            </Button>
          </Link>
        </div>
      </div>

      {hangingSessions.length > 0 && (
        <div className="flex items-center gap-3 rounded-md border border-border border-l-2 border-l-destructive bg-card px-4 py-3 text-sm text-foreground" role="alert">
          <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
          <span>
            <strong>{hangingSessions.length} sesi</strong> menggantung dan perlu ditutup paksa.
          </span>
        </div>
      )}

      {pendingVerificationCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border border-l-2 border-l-signal bg-card px-4 py-3 text-sm text-foreground">
          <div className="flex items-center gap-2.5">
            <CheckSquare className="h-4 w-4 shrink-0 text-signal" />
            <span>
              <strong>{pendingVerificationCount} sesi</strong> selesai bulan ini belum diverifikasi.
            </span>
          </div>
          <Link href="/dashboard/sessions">
            <Button type="button" size="sm" variant="outline">
              Verifikasi
            </Button>
          </Link>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert" aria-live="polite">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="rounded p-1 hover:bg-destructive/15" aria-label="Tutup">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <DashboardSummary sessions={sessions} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Sesi Terbuka</CardTitle>
              <Badge variant="secondary">{sessions.length} sesi</Badge>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <LiveSessionsTable
                  sessions={sessions}
                  loading={loading}
                  onResolve={setResolveTarget}
                />
              </div>
            </CardContent>
          </Card>
        </div>

        <div>
          <Card>
            <CardHeader>
              <CardTitle>Status Studio</CardTitle>
            </CardHeader>
            <CardContent>
              <StudioStatus studios={studios} sessions={sessions} loading={loading} />
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Analytics, Charts, Leaderboards, and Slot Matrix */}
      <DashboardAnalytics monthSessions={monthSessions} studios={studios} />

      {resolveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
          <Card className="w-full max-w-md shadow-2xl">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>Tutup Paksa Sesi</CardTitle>
              <button
                type="button"
                onClick={() => setResolveTarget(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              <p className="text-sm text-muted-foreground">
                Menutup paksa sesi milik <strong className="text-foreground">{resolveTarget.hostName}</strong> di studio{' '}
                <strong className="text-foreground">{resolveTarget.studioName}</strong>.
              </p>
              <div className="space-y-1.5">
                <label htmlFor="resolve-note" className="text-sm font-medium text-foreground">
                  Catatan (opsional)
                </label>
                <Input
                  id="resolve-note"
                  type="text"
                  value={resolveNote}
                  onChange={(e) => setResolveNote(e.target.value)}
                  placeholder="Alasan tutup paksa..."
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={() => setResolveTarget(null)}>
                  Batal
                </Button>
                <Button type="button" variant="destructive" onClick={handleResolve}>
                  Tutup Paksa
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

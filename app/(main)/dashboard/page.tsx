'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle, AlertTriangle, ArrowUpRight, ChevronRight, CheckSquare,
  Clock4, Download, FileSpreadsheet, Plus, Radio, RefreshCw,
  ShoppingCart, Users, Wallet, X,
} from 'lucide-react';
import { useMonth } from '@/components/providers/MonthProvider';
import { resolveSession } from '@/lib/api-service';
import { fmtDate, fmtTime, isHanging } from '@/lib/time';
import { useDashboard } from '@/features/dashboard/hooks/useDashboard';
import { LiveSessionsTable } from '@/features/dashboard/components/LiveSessionsTable';
import { StudioStatus } from '@/features/dashboard/components/StudioStatus';
import { DashboardAnalytics } from '@/features/dashboard/components/DashboardAnalytics';
import { PeriodPerformance } from '@/features/dashboard/components/PeriodPerformance';
import { buildPeriodStats } from '@/features/dashboard/period-stats';
import type { Session } from '@/features/dashboard/types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const money = (n: number) => 'Rp ' + n.toLocaleString('id-ID');

export default function DashboardPage() {
  const { month } = useMonth();
  const { sessions, monthSessions, todaySessions, today, studios, unmatchedOrders,sales, loading, error: fetchError, refreshing, lastUpdated, refetch } = useDashboard(month);
  const [error, setError] = useState<string | null>(null);
  const [resolveTarget, setResolveTarget] = useState<Session | null>(null);
  const [resolveNote, setResolveNote] = useState('');
  const [resolving, setResolving] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!resolveTarget) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !resolving) setResolveTarget(null); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [resolveTarget, resolving]);

  async function exportCsv() {
    setExporting(true); setError(null);
    try {
      const res = await fetch('/api/reports?month=' + encodeURIComponent(month) + '&format=csv');
      if (!res.ok) throw Error();
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url; a.download = 'rekap-hostlive-' + month + '.csv'; a.click();
      URL.revokeObjectURL(url);
    } catch { setError('Gagal mengekspor CSV.'); }
    finally { setExporting(false); }
  }

  async function handleResolve() {
    if (!resolveTarget || resolving) return;
    setResolving(true); setError(null);
    try {
      const res = await resolveSession(resolveTarget.id, resolveNote || undefined);
      if (res.ok) { setResolveTarget(null); setResolveNote(''); await refetch(); }
      else setError(res.err);
    } finally { setResolving(false); }
  }

  const stats=useMemo(()=>buildPeriodStats(monthSessions,studios,month,today),[monthSessions,studios,month,today]);
  const activeStudios = studios.filter(s => s.active);
  const running = sessions.filter(s => s.status === 'berjalan');
  const busyStudios = new Set(running.map(s => s.studioId));
  const occupied = activeStudios.filter(s => busyStudios.has(s.id)).length;
  const completedToday = todaySessions.filter(s => s.status === 'selesai' && !s.coverOf);
  const pending = sessions.filter(s => s.status === 'menunggu_hasil').length;
  const hanging = sessions.filter(s => isHanging(s));
  const unverified = monthSessions.filter(s => s.status === 'selesai' && !s.coverOf && !s.verified).length;
  const metrics = [
    { label: 'GMV hari ini', value: money(completedToday.reduce((sum, s) => sum + (s.gmv || 0), 0)), detail: 'Sesi utama selesai', icon: Wallet, tone: 'text-success' },
    { label: 'Studio sedang live', value: occupied + ' / ' + activeStudios.length, detail: running.length + ' sesi berjalan', icon: Radio, tone: occupied ? 'text-signal' : 'text-foreground' },
    { label: 'Closing hari ini', value: completedToday.reduce((sum, s) => sum + (s.closings || 0), 0).toLocaleString('id-ID'), detail: completedToday.length + ' sesi selesai / ' + completedToday.reduce((sum, s) => sum + (s.viewers || 0), 0).toLocaleString('id-ID') + ' viewers', icon: ShoppingCart, tone: 'text-foreground' },
    { label: 'Host beraktivitas hari ini', value: new Set([...todaySessions, ...running.filter(s => s.date === today)].map(s => s.hostId)).size.toLocaleString('id-ID'), detail: 'Sesi utama dan backup', icon: Users, tone: 'text-foreground' },
  ];
  const actions = [
    { label: 'Sesi menggantung', detail: 'Periksa sebelum menutup paksa', count: hanging.length, icon: AlertTriangle, href: '#sesi-terbuka', tone: 'text-destructive' },
    { label: 'Menunggu hasil', detail: 'Host belum menyelesaikan input hasil', count: pending, icon: Clock4, href: '#sesi-terbuka', tone: 'text-warning' },
    { label: 'Belum diverifikasi', detail: 'Sesi utama selesai pada periode ' + month, count: unverified, icon: CheckSquare, href: '/dashboard/sessions?status=unverified#session-list', tone: 'text-warning' },
    { label: 'Order luar jam', detail: 'Order tanpa sesi pada periode ' + month, count: unmatchedOrders, icon: ShoppingCart, href: '/dashboard/unmatched', tone: 'text-warning' },
  ];

  return (
    <div className="admin-page-stack command-center space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span className="font-medium">Operasional</span><ChevronRight className="size-3" /><span>Ringkasan</span></div>
          <h1 className="font-semibold tracking-tight text-foreground">Ringkasan Operasional</h1>
          <p className="text-sm text-muted-foreground">Pantau aktivitas studio, penjualan, dan pekerjaan yang perlu ditindaklanjuti.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground"><span className={cn('size-2 rounded-full', fetchError ? 'bg-warning' : lastUpdated ? 'bg-success' : 'bg-muted-foreground')} />{lastUpdated ? 'Sync ' + fmtTime(lastUpdated) + ' WIB' : 'Belum tersinkron'}</span>
          <Button variant="outline" onClick={() => void refetch()} disabled={refreshing}><RefreshCw className={cn('size-4', refreshing && 'animate-spin')} /> Muat ulang</Button>
          <Link href="/dashboard/import" className={buttonVariants({ variant: 'default' })}><FileSpreadsheet className="size-4" /> Import TikTok</Link>
        </div>
      </div>
      {(fetchError || error) && <div role="alert" className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"><AlertCircle className="mt-0.5 size-4 shrink-0" /><span className="flex-1">{error || fetchError}{fetchError && lastUpdated ? ' Data terakhir masih ditampilkan.' : ''}</span>{error && <button onClick={() => setError(null)} aria-label="Tutup pesan"><X className="size-4" /></button>}</div>}

      <Card><CardHeader><CardTitle>Rekonsiliasi penjualan Excel</CardTitle><CardDescription>GMV order valid bulan terpilih, bukan GMV input manual sesi. Owner dan aktual adalah perspektif berbeda dan tidak dijumlahkan.</CardDescription></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Total studio',sales?.gmv],['Host aktual utama',sales?.primaryGmv],['Host aktual backup',sales?.backupGmv],['Belum teratribusi aktual',sales?.unknownGmv],['Tanggung jawab owner',sales?.ownerGmv]].map(([l,v])=><div key={String(l)} className="rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground">{l}</p><strong className="font-mono text-lg break-words">{typeof v==='number'?money(v):'Belum tersedia'}</strong></div>)}</CardContent></Card>
      <PeriodPerformance month={month} today={today} stats={stats} loading={loading}/>

      <section aria-labelledby="today-kpi">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 id="today-kpi" className="text-sm font-semibold">Operasional hari ini (real-time)</h2><span className="text-xs text-muted-foreground">{fmtDate(today)} · WIB</span></div>
        <div className="command-kpi-grid">
          {metrics.map(item => <Card key={item.label}><CardContent className="p-4 sm:p-5"><div className="mb-3 flex items-center justify-between gap-2"><span className="text-xs font-medium text-muted-foreground">{item.label}</span><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted"><item.icon className={cn('size-4', item.tone)} /></span></div><div className={cn('command-metric font-mono font-semibold tracking-tight', item.tone)}>{loading ? '—' : item.value}</div><p className="mt-2 text-xs text-muted-foreground">{loading ? 'Memuat data' : item.detail}</p></CardContent></Card>)}
        </div>
      </section>

      <div className="command-overview-grid">
        <Card>
          <CardHeader className="border-b border-border pb-3"><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle className="text-base">Perlu perhatian</CardTitle><Badge variant={loading || !!fetchError || actions.some(a => a.count === null) ? 'outline' : actions.some(a => (a.count || 0) > 0) ? 'warning' : 'success'}>{loading || !!fetchError || actions.some(a => a.count === null) ? 'Belum lengkap' : actions.some(a => (a.count || 0) > 0) ? 'Perlu ditinjau' : 'Tidak ada antrean'}</Badge></div><CardDescription>Antrean pekerjaan admin · live dan periode terpilih</CardDescription></CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {actions.map(item => <Link key={item.label} href={item.href} className="command-action"><span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted', (item.count || 0) > 0 ? item.tone : 'text-muted-foreground')}><item.icon className="size-4" /></span><span className="min-w-0 flex-1"><strong className="block text-sm font-medium">{item.label}</strong><span className="block text-xs leading-relaxed text-muted-foreground">{item.detail}</span></span><span className={cn('font-mono text-lg font-semibold tabular-nums', (item.count || 0) > 0 ? item.tone : 'text-muted-foreground')}>{loading || item.count === null ? '—' : item.count}</span><ChevronRight className="size-4 shrink-0 text-muted-foreground" /></Link>)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="border-b border-border pb-3"><div className="flex items-center justify-between gap-2"><CardTitle className="text-base">Monitoring Studio</CardTitle><Link href="/dashboard/studios" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">Kelola <ArrowUpRight className="size-3.5" /></Link></div><CardDescription>Status studio aktif saat ini</CardDescription></CardHeader>
          <CardContent><StudioStatus studios={studios} sessions={sessions} loading={loading} /></CardContent>
        </Card>
      </div>

      <Card id="sesi-terbuka" className="scroll-mt-32">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3"><div><CardTitle className="text-base">Sesi terbuka</CardTitle><CardDescription>Live, backup, dan sesi yang menunggu hasil</CardDescription></div><div className="flex items-center gap-2"><Badge variant="secondary">{loading ? '—' : sessions.length} sesi</Badge><Link href="/dashboard/sessions" className={buttonVariants({variant:'outline',size:'sm'})}>Kelola sesi <ChevronRight className="size-4" /></Link></div></CardHeader>
        <CardContent className="p-0"><div className="overflow-x-auto"><LiveSessionsTable sessions={sessions} loading={loading} onResolve={s => {setResolveTarget(s);setResolveNote('');setError(null);}} /></div></CardContent>
      </Card>

      <section aria-label="Aksi cepat" className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs font-semibold text-muted-foreground">Aksi cepat</span>
        <Link href="/dashboard/finance" className={buttonVariants({variant:"outline",size:"sm"})}><Wallet className="size-4" /> Keuangan</Link>
        <Link href="/dashboard/tms" className={buttonVariants({variant:"outline",size:"sm"})}><AlertTriangle className="size-4" /> Data TMS</Link>
        <Link href="/dashboard/sessions" className={buttonVariants({variant:'outline',size:'sm'})}><Plus className="size-4" /> Input / verifikasi sesi</Link>
        <Link href="/dashboard/hosts" className={buttonVariants({variant:'outline',size:'sm'})}><Users className="size-4" /> Kelola host</Link>
        <Link href="/dashboard/reports" className={buttonVariants({variant:'outline',size:'sm'})}>Rekap bulanan <ArrowUpRight className="size-3.5" /></Link>
        <Button variant="outline" size="sm" onClick={exportCsv} disabled={exporting}><Download className="size-4" /> CSV {month}</Button>
      </section>

      {!loading && <DashboardAnalytics todaySessions={todaySessions} today={today} studios={studios} />}

      {resolveTarget && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" aria-labelledby="resolve-title">
        <Card className="w-full max-w-md shadow-2xl">
          <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4"><CardTitle id="resolve-title">Tutup Paksa Sesi</CardTitle><button disabled={resolving} onClick={() => setResolveTarget(null)} aria-label="Tutup" className="rounded-lg p-2"><X className="size-5" /></button></CardHeader>
          <CardContent className="space-y-4 pt-5">
            <p className="text-sm text-muted-foreground">Menutup paksa sesi milik <strong className="text-foreground">{resolveTarget.hostName}</strong> di {resolveTarget.studioName}.</p>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Input label="Catatan (opsional)" id="resolve-note" value={resolveNote} onChange={e => setResolveNote(e.target.value)} placeholder="Alasan tutup paksa..." />
            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4"><Button variant="outline" disabled={resolving} onClick={() => setResolveTarget(null)}>Batal</Button><Button variant="destructive" isLoading={resolving} onClick={handleResolve}>Tutup Paksa</Button></div>
          </CardContent>
        </Card>
      </div>}
    </div>
  );
}

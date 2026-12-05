'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft, RefreshCw, Wallet, Clock, Radio, ShoppingCart } from 'lucide-react';
import { useMonth } from '@/components/providers/MonthProvider';
import { getHosts, getStudios, getSessions, getTargets } from '@/lib/api-service';
import { aggregate, dailySeries } from '@/lib/reports';
import { fmtDate, hhmm, jakartaDate, jakartaMinutes } from '@/lib/time';
import type { Host, Studio, Session, HostTarget } from '@/lib/types';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { SessionTable } from '@/features/sessions/components/SessionTable';
import { Pagination, usePagination } from '@/components/ui/pagination';

const money = (n: number) => 'Rp ' + n.toLocaleString('id-ID');
const duration = (n: number) => Math.floor(n / 60) + 'j ' + (n % 60) + 'm';
type Data = { hosts: Host[]; studios: Studio[]; all: Session[]; open: Session[]; targets: HostTarget[] };

export function OperationalDetail({ kind, id }: { kind: 'host' | 'studio'; id: string }) {
  const { month } = useMonth();
  const [snapshot, setSnapshot] = useState<{ key: string; data: Data } | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [filter, setFilter] = useState('all');
  const key = kind + ':' + id + ':' + month;
  useEffect(() => {
    let cancelled = false;
    setError('');
    async function load() {
      try {
        const [h, st, s, o, t] = await Promise.all([getHosts(), getStudios(true), getSessions('all', month), getSessions('open'), getTargets(month)]);
        if (cancelled) return;
        if (!h.ok || !st.ok || !s.ok || !o.ok || !t.ok) { setError('Gagal memuat detail operasional.'); return; }
        setSnapshot({ key, data: { hosts: h.hosts, studios: st.studios, all: s.sessions, open: o.sessions, targets: t.targets } });
        setError('');
      } catch { if (!cancelled) setError('Gagal memuat detail operasional.'); }
    }
    void load();
    return () => { cancelled = true; };
  }, [key, month, retry]);
  const data = snapshot?.key === key ? snapshot.data : null;
  const host = kind === 'host' ? data?.hosts.find(h => h.id === id && h.role === 'host') : undefined;
  const studio = kind === 'studio' ? data?.studios.find(s => s.id === id) : undefined;
  const entity = host || studio;
  const matches = (s: Session) => kind === 'host' ? s.hostId === id : s.studioId === id;
  const sessions = (data?.all || []).filter(matches);
  const all = data?.all || [];
  const totals = kind === 'host' ? aggregate(all, undefined, undefined, id) : aggregate(sessions);
  const target = data?.targets.find(t => t.hostId === id);
  const shown = sessions.filter(s => filter === 'all' || (filter === 'backup' ? !!s.coverOf : filter === 'unverified' ? s.status === 'selesai' && !s.coverOf && !s.verified : s.status === filter));
  const pager = usePagination(shown, 10);
  useEffect(() => { pager.setPage(1); }, [key, filter]);
  const listHref = '/dashboard/' + (kind === 'host' ? 'hosts' : 'studios');
  const label = kind === 'host' ? 'Host' : 'Studio';
  const live = (data?.open || []).filter(matches).filter(s => s.status === 'berjalan' && !(data?.open || []).some(c => c.coverOf === s.id && c.status === 'berjalan'));
  const covered = (data?.open || []).filter(matches).some(s => (data?.open || []).some(c => c.coverOf === s.id && c.status === 'berjalan'));
  const allowed = studio ? (data?.hosts || []).filter(h => h.role === 'host' && h.active && !h.archived && (studio.allowedHostIds === null || studio.allowedHostIds.includes(h.id))) : [];
  const permitted = host && host.active && !host.archived ? (data?.studios || []).filter(s => s.active && (s.allowedHostIds === null || s.allowedHostIds.includes(host.id))) : [];
  const trend = dailySeries(sessions, month);
  const max = Math.max(1, ...trend.map(d => d.gmv));
  return <div className="admin-page-stack space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Link href={listHref} className={buttonVariants({variant:'outline',size:'sm'})}><ArrowLeft className="size-4" /> Kembali ke {label}</Link>
      <Button variant="outline" size="sm" onClick={() => setRetry(n => n + 1)}><RefreshCw className="size-4" /> Muat ulang</Button>
    </div>
    {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
    {!data ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">{error ? 'Data belum tersedia.' : 'Memuat detail...'}</CardContent></Card> : !entity ? <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">{label} tidak ditemukan.</CardContent></Card> : <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4"><div className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-card border border-border font-semibold text-lg">{host ? host.initials : <Radio className="size-6" />}</div><div className="min-w-0"><div className="text-xs text-muted-foreground">Detail {label}</div><h1 className="font-semibold tracking-tight break-words">{entity.name}</h1><p className="text-sm text-muted-foreground break-words">{host ? '@' + (host.username || '-') + ' / ' + host.role : 'Studio operasional / urutan ' + studio!.sortOrder}</p></div></div>
        <div className="flex flex-wrap gap-2"><Badge variant={host?.archived ? 'secondary' : entity.active ? 'success' : 'secondary'}>{host?.archived ? 'Arsip' : entity.active ? 'Aktif' : 'Nonaktif'}</Badge><Badge variant={live.length ? 'destructive' : 'outline'}>{live.length ? 'LIVE' : covered ? 'Sedang dibackup' : 'Tidak live'}</Badge><Badge variant="outline">{month}</Badge></div>
      </div>
      <div className="admin-metric-grid grid gap-3">
        {[
          {title:'GMV periode',value:money(totals.gmv),icon:Wallet},
          {title:'Komisi periode',value:money(totals.commission),icon:Wallet},
          {title:'Jam kerja efektif',value:duration(totals.minutes + totals.backupMinutes),icon:Clock},
          {title:'Sesi utama selesai',value:totals.sessions.toLocaleString('id-ID'),icon:Radio},
          {title:'Closing',value:totals.closings.toLocaleString('id-ID'),icon:ShoppingCart},
        ].map(m => <Card key={m.title}><CardContent className="p-4"><div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><m.icon className="size-4 shrink-0" />{m.title}</div><div className="admin-metric-value font-mono font-semibold">{m.value}</div></CardContent></Card>)}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card><CardHeader><CardTitle>Informasi {label}</CardTitle><CardDescription>Konfigurasi dan aktivitas saat ini</CardDescription></CardHeader><CardContent className="space-y-4 text-sm">
          {host && <><div><span className="text-xs text-muted-foreground">Email</span><p className="break-words">{host.email || '-'}</p></div><div><span className="text-xs text-muted-foreground">Studio aktif yang dapat diakses</span><div className="mt-2 flex flex-wrap gap-2">{permitted.length ? permitted.map(s => <Link className={buttonVariants({variant:'outline',size:'sm'})} key={s.id} href={'/dashboard/studios/'+encodeURIComponent(s.id)}>{s.name}</Link>) : 'Tidak ada studio aktif'}</div></div></>}
          {studio && <><div><span className="text-xs text-muted-foreground">Jam operasional reguler</span><p className="font-mono">{hhmm(studio.openHour*60)} - {hhmm(studio.closeHour*60)} WIB</p><p className="text-xs text-muted-foreground mt-1">{!studio.active ? 'Nonaktif' : studio.dates24h.includes(jakartaDate()) ? 'Hari ini beroperasi 24 jam' : jakartaMinutes() >= studio.openHour*60 && jakartaMinutes() < studio.closeHour*60 ? 'Dalam jam operasional' : 'Di luar jam operasional'}</p></div><div><span className="text-xs text-muted-foreground">Jadwal 24 jam pada periode</span><p className="break-words">{studio.dates24h.filter(d => d.startsWith(month)).map(fmtDate).join(', ') || 'Tidak ada'}</p></div><div><span className="text-xs text-muted-foreground">Host aktif diizinkan ({allowed.length})</span><div className="mt-2 flex flex-wrap gap-2">{allowed.map(h => <Link key={h.id} className={buttonVariants({variant:'outline',size:'sm'})} href={'/dashboard/hosts/'+encodeURIComponent(h.id)}>{h.name}</Link>)}{!allowed.length && 'Tidak ada host aktif'}</div></div></>}
          <div className="border-t border-border pt-3"><span className="text-xs text-muted-foreground">Aktivitas live saat ini</span>{live.length ? live.map(s => <p key={s.id} className="mt-1 font-medium">{s.hostName} / {s.studioName} {s.coverOf ? '(backup)' : ''}</p>) : <p className="mt-1">{covered ? 'Sesi utama sedang dibackup' : 'Tidak ada sesi live'}</p>}</div>
        </CardContent></Card>
        <Card><CardHeader><CardTitle>{host ? 'Target & jam kerja' : 'Kualitas sesi'}</CardTitle><CardDescription>Periode {month}</CardDescription></CardHeader><CardContent className="space-y-4">
          {host && [ {label:'Target GMV',actual:totals.gmv,goal:target?.targetGmv||0,format:money}, {label:'Target sesi',actual:totals.sessions,goal:target?.targetSessions||0,format:(n:number)=>String(n)} ].map(m => <div key={m.label}><div className="flex flex-wrap items-baseline justify-between gap-2 text-sm"><strong>{m.label}</strong><span className="text-xs text-muted-foreground">{m.goal ? (m.actual/m.goal*100).toFixed(1)+'%' : 'Belum ditetapkan'}</span></div><p className="mt-1 font-mono text-xs break-words">{m.format(m.actual)} / {m.goal ? m.format(m.goal) : '-'}</p><div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-success" style={{width: (m.goal ? Math.min(100,Math.max(0,m.actual/m.goal*100)) : 0)+'%'}} /></div></div>)}
          <div className="grid grid-cols-2 gap-3 text-sm">{[{label:'Jam utama efektif',v:duration(totals.minutes)},{label:'Jam backup',v:duration(totals.backupMinutes)},{label:'Backup selesai',v:totals.backupSessions},{label:'Terverifikasi',v:totals.verified+' / '+totals.sessions}].map(m=><div key={m.label} className="rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground">{m.label}</p><strong className="mt-1 block font-mono">{m.v}</strong></div>)}</div>
        </CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Tren GMV harian</CardTitle><CardDescription>Sesi utama selesai, {month}</CardDescription></CardHeader><CardContent>{trend.every(d => !d.gmv) ? <p className="py-8 text-center text-sm text-muted-foreground">Belum ada GMV pada periode ini.</p> : <div className="detail-trend" aria-label="Grafik GMV harian">{trend.map(d => <div className="detail-trend-day" key={d.date} title={fmtDate(d.date)+': '+money(d.gmv)}><div className="detail-trend-track"><span style={{height: Math.max(0,d.gmv/max*100)+'%'}} /></div><small>{d.date.slice(-2)}</small></div>)}</div>}</CardContent></Card>
      <Card><CardHeader className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle>Riwayat sesi</CardTitle><CardDescription>{shown.length} sesi pada periode {month}</CardDescription></div><select aria-label="Filter riwayat" className="h-10 rounded-lg border border-input bg-background px-3 text-sm" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Semua sesi</option><option value="berjalan">Live</option><option value="menunggu_hasil">Menunggu hasil</option><option value="selesai">Selesai</option><option value="backup">Backup</option><option value="unverified">Belum diverifikasi</option></select></CardHeader><CardContent className="p-0"><SessionTable sessions={pager.pagedItems} /><Pagination page={pager.page} pageSize={pager.pageSize} totalItems={pager.totalItems} totalPages={pager.totalPages} onPageChange={pager.setPage} onPageSizeChange={pager.setPageSize} /></CardContent></Card>
      <Link href={"/dashboard/sessions?"+(kind==="host"?"hostId":"studioId")+"="+encodeURIComponent(id)} className={buttonVariants({variant:'outline'})}>Kelola sesi di halaman operasional</Link>
    </>}
  </div>;
}

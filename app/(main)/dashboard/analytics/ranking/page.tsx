"use client";

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ChevronRight,
  CalendarDays,
  Download,
  Home,
  RefreshCw,
  Store,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '@/components/providers/AuthProvider';
import { useMonth } from '@/components/providers/MonthProvider';
import { fetchApi, getStudios } from '@/lib/api-service';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';

interface HostRank {
  rank: number;
  prevRank: number;
  rankDelta: number;
  hostId: string;
  hostName: string;
  active: boolean;
  sessions: number;
  prevSessions: number;
  orders: number;
  qty: number;
  gmv: number;
  prevGmv: number;
  gmvDeltaPct: number;
  commission: number;
}

interface ProductRow {
  hostId: string;
  hostName: string;
  productName: string;
  storeName: string;
  orders: number;
  qty: number;
  gmv: number;
  commission: number;
}

interface TrendPoint {
  date: string;
  gmv: number;
  orders: number;
  qty: number;
  commission: number;
}

interface Studio {
  id: string;
  name: string;
}

type Tab = 'hosts' | 'products' | 'stores';

const rupiah = (value: number) => `Rp ${Number(value || 0).toLocaleString('id-ID')}`;
const compact = (value: number) =>
  new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(value || 0);

function jakartaMonth() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }).slice(0, 7);
}

function monthStart(month: string) {
  return `${month}-01`;
}

function monthEnd(month: string) {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(days).padStart(2, '0')}`;
}

function Delta({ pct }: { pct: number }) {
  if (!Number.isFinite(pct) || pct === 0) return <span className="text-muted-foreground">—</span>;
  const up = pct > 0;
  return (
    <span className={`inline-flex items-center gap-0.5 font-mono text-xs ${up ? 'text-success' : 'text-destructive'}`}>
      {up ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
      {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

export default function AnalyticsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [tab, setTab] = useState<Tab>('hosts');
  const { month } = useMonth();
  const [from, setFrom] = useState(() => monthStart(month));
  const [to, setTo] = useState(() => monthEnd(month));
  const [studioId, setStudioId] = useState('');
  const [studios, setStudios] = useState<Studio[]>([]);
  const [hosts, setHosts] = useState<HostRank[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [totals, setTotals] = useState({ gmv: 0, prevGmv: 0, commission: 0, orders: 0, sessions: 0 });
  const [unmatched, setUnmatched] = useState({ orders: 0, gmv: 0 });
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [selectedHost, setSelectedHost] = useState('');
  const [expandedHost, setExpandedHost] = useState<string | null>(null);
  const [expandedProduct, setExpandedProduct] = useState<string | null>(null);
  const [expandedStore, setExpandedStore] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [trendLoading, setTrendLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) router.push('/login');
    else if (user && user.role !== 'admin') router.push('/host');
  }, [user, authLoading, router]);

  useEffect(() => {
    setFrom(monthStart(month));
    setTo(monthEnd(month));
    setExpandedHost(null);
    setExpandedProduct(null);
    setExpandedStore(null);
  }, [month]);

  useEffect(() => {
    getStudios(true)
      .then((res) => {
        if (res.ok) setStudios((res.studios || []).map((s: any) => ({ id: s.id, name: s.name })));
      })
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const base = `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${
        studioId ? `&studioId=${encodeURIComponent(studioId)}` : ''
      }`;
      const [hostRes, productRes] = await Promise.all([
        fetchApi<any>(`/api/admin/analytics?mode=hosts&${base}`),
        fetchApi<any>(`/api/admin/analytics?mode=products&${base}`),
      ]);
      if (!hostRes.ok) throw new Error(hostRes.err || 'Gagal memuat peringkat host.');
      if (!productRes.ok) throw new Error(productRes.err || 'Gagal memuat produk.');
      const hostList: HostRank[] = hostRes.hosts || [];
      setHosts(hostList);
      setTotals(hostRes.totals || { gmv: 0, prevGmv: 0, commission: 0, orders: 0, sessions: 0 });
      setUnmatched(hostRes.unmatched || { orders: 0, gmv: 0 });
      setProducts(productRes.products || []);
      setSelectedHost((prev) => (prev && hostList.some((h) => h.hostId === prev) ? prev : hostList[0]?.hostId || ''));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }, [from, to, studioId]);

  useEffect(() => {
    if (user?.role === 'admin') load();
  }, [load, user]);

  useEffect(() => {
    if (!selectedHost) {
      setTrend([]);
      return;
    }
    let cancelled = false;
    setTrendLoading(true);
    fetchApi<any>(
      `/api/admin/analytics?mode=trend&hostId=${encodeURIComponent(selectedHost)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    )
      .then((res) => {
        if (cancelled) return;
        if (res.ok) setTrend(res.points || []);
        else setTrend([]);
      })
      .catch(() => {
        if (!cancelled) setTrend([]);
      })
      .finally(() => {
        if (!cancelled) setTrendLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedHost, from, to]);



  const productsByHost = useMemo(() => {
    const map = new Map<string, ProductRow[]>();
    for (const row of products) {
      const list = map.get(row.hostId) || [];
      list.push(row);
      map.set(row.hostId, list);
    }
    return map;
  }, [products]);

  const productGroups = useMemo(() => {
    const map = new Map<string, {
      key: string;
      productName: string;
      stores: Set<string>;
      hosts: Set<string>;
      orders: number;
      qty: number;
      gmv: number;
      commission: number;
      rows: ProductRow[];
    }>();
    for (const row of products) {
      const key = row.productName;
      const cur = map.get(key) || {
        key,
        productName: row.productName,
        stores: new Set<string>(),
        hosts: new Set<string>(),
        orders: 0,
        qty: 0,
        gmv: 0,
        commission: 0,
        rows: [],
      };
      if (row.storeName) cur.stores.add(row.storeName);
      cur.hosts.add(row.hostName);
      cur.orders += row.orders;
      cur.qty += row.qty;
      cur.gmv += row.gmv;
      cur.commission += row.commission;
      cur.rows.push(row);
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => b.gmv - a.gmv);
  }, [products]);

  const storeGroups = useMemo(() => {
    const map = new Map<string, {
      key: string;
      storeName: string;
      hosts: Set<string>;
      orders: number;
      qty: number;
      gmv: number;
      commission: number;
      rows: ProductRow[];
    }>();
    for (const row of products) {
      const key = row.storeName || '(tanpa toko)';
      const cur = map.get(key) || {
        key,
        storeName: key,
        hosts: new Set<string>(),
        orders: 0,
        qty: 0,
        gmv: 0,
        commission: 0,
        rows: [],
      };
      cur.hosts.add(row.hostName);
      cur.orders += row.orders;
      cur.qty += row.qty;
      cur.gmv += row.gmv;
      cur.commission += row.commission;
      cur.rows.push(row);
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => b.gmv - a.gmv);
  }, [products]);

  const selectedHostData = hosts.find((h) => h.hostId === selectedHost);
  const activeHostName = selectedHostData?.hostName || '';
  const monthLabel = new Date(`${month}-01T00:00:00Z`).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });
  const totalDeltaPct = totals.prevGmv > 0
    ? ((totals.gmv - totals.prevGmv) / totals.prevGmv) * 100
    : (totals.gmv > 0 ? 100 : 0);

  const exportCsv = () => {
    const rows: (string | number)[][] = [];
    if (tab === 'hosts') {
      rows.push(['Peringkat', 'Host', 'Status', 'GMV', 'GMV Sebelumnya', 'Delta %', 'Rank Sebelumnya', 'Order', 'Qty', 'Sesi']);
      for (const h of hosts) {
        rows.push([
          h.rank, h.hostName, h.active ? 'Aktif' : 'Nonaktif', h.gmv, h.prevGmv,
          h.gmvDeltaPct.toFixed(1), h.prevRank || '', h.orders, h.qty, h.sessions,
        ]);
      }
    } else if (tab === 'products') {
      rows.push(['Produk', 'Toko', 'Jumlah Host', 'Order', 'Qty', 'GMV', 'Komisi']);
      for (const p of productGroups) {
        rows.push([p.productName, [...p.stores].join(' | '), p.hosts.size, p.orders, p.qty, p.gmv, p.commission]);
      }
    } else {
      rows.push(['Toko', 'Jumlah Host', 'Order', 'Qty', 'GMV', 'Komisi']);
      for (const st of storeGroups) {
        rows.push([st.storeName, st.hosts.size, st.orders, st.qty, st.gmv, st.commission]);
      }
    }
    const csv = '\uFEFF' + rows.map((r) => r.join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `analitik-${tab}-${from}_${to}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  if (authLoading || !user || user.role !== 'admin') {
    return <div className="p-6 text-sm text-muted-foreground">Memuat…</div>;
  }

  return (
    <div className="admin-page-stack space-y-6">
      <div className="flex flex-wrap gap-2"><Link href="/dashboard/tms-analytics" className="rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium hover:bg-accent">Analitik TMS</Link><Link href="/dashboard/tms" className="rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium hover:bg-accent">Data TMS</Link></div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Link href="/dashboard" className="inline-flex items-center gap-1 hover:text-foreground">
          <Home className="h-3.5 w-3.5" /> Dashboard
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="text-foreground">Analitik</span>
      </div>

      <div>
        <h1 className="flex items-center gap-2 text-[26px] font-semibold leading-tight tracking-tight text-foreground">
          <BarChart3 className="h-6 w-6 text-signal" /> Analitik Host
        </h1>
        <p className="text-sm text-muted-foreground">
          Peringkat, tren naik/turun, produk, dan toko per host — semua mengikuti periode di bawah.
        </p>
      </div>

      {/* Toolbar sticky: satu sumber periode untuk seluruh halaman */}
      <div className="admin-page-toolbar sticky top-16 z-20 rounded-xl border border-border bg-card/95 p-3 shadow-sm backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
            <CalendarDays className="h-4 w-4 text-signal" />
            <span className="text-muted-foreground">Bulan</span>
            <strong className="text-foreground">{monthLabel}</strong>
          </div>
          <div className="admin-date-range flex items-center gap-1 rounded-lg border border-border bg-background px-1">
            <Input
              type="date"
              value={from}
              min={monthStart(month)}
              max={to}
              onChange={(e) => setFrom(e.target.value)}
              className="w-36 border-0 bg-transparent shadow-none focus-visible:ring-0"
              aria-label="Dari tanggal"
            />
            <span className="text-xs text-muted-foreground">–</span>
            <Input
              type="date"
              value={to}
              min={from}
              max={monthEnd(month)}
              onChange={(e) => setTo(e.target.value)}
              className="w-36 border-0 bg-transparent shadow-none focus-visible:ring-0"
              aria-label="Sampai tanggal"
            />
          </div>
          <select
            value={studioId}
            onChange={(e) => setStudioId(e.target.value)}
            className="flex h-10 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            aria-label="Filter studio"
          >
            <option value="">Semua Studio</option>
            {studios.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <Button type="button" variant="outline" onClick={() => load()} disabled={loading}>
            <RefreshCw className={`mr-1 h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Muat
          </Button>
          <Button type="button" variant="outline" onClick={exportCsv}>
            <Download className="mr-1 h-4 w-4" /> CSV
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <div className="admin-metric-grid grid gap-3">
        {[
          { label: 'Total GMV', value: rupiah(totals.gmv), extra: <Delta pct={totalDeltaPct} />, tone: 'text-success' },
          { label: 'GMV Periode Sebelumnya', value: rupiah(totals.prevGmv), tone: 'text-muted-foreground' },
          { label: 'Komisi', value: rupiah(totals.commission), tone: 'text-foreground' },
          { label: 'Order Valid', value: String(totals.orders), tone: 'text-foreground' },
          { label: 'Order Tanpa Sesi', value: `${unmatched.orders} · ${rupiah(unmatched.gmv)}`, tone: 'text-warning' },
        ].map((item) => (
          <Card key={item.label}>
            <CardContent className="p-4">
              <div className="text-xs text-muted-foreground">{item.label}</div>
              <div className={`admin-metric-value mt-1 flex flex-wrap items-center gap-2 font-mono text-lg font-semibold ${item.tone}`}>
                {item.value}
                {'extra' in item ? item.extra : null}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Tab */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border bg-muted/40 p-1">
        {([
          ['hosts', 'Peringkat Host', Users],
          ['products', 'Analitik Produk', BarChart3],
          ['stores', 'Analitik Toko', Store],
        ] as const).map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium transition ${
              tab === value
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {tab === 'hosts' && (
        <>
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Tren GMV Harian — {activeHostName || 'pilih host'}</CardTitle>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>{from} s.d. {to}</span>
                  {selectedHostData && (
                    <>
                      <Badge variant="secondary">GMV {rupiah(selectedHostData.gmv)}</Badge>
                      <Delta pct={selectedHostData.gmvDeltaPct} />
                    </>
                  )}
                </div>
              </div>
              <select
                value={selectedHost}
                onChange={(e) => setSelectedHost(e.target.value)}
                className="flex h-9 rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                aria-label="Pilih host untuk tren"
              >
                {hosts.map((h) => (
                  <option key={h.hostId} value={h.hostId}>{h.hostName}</option>
                ))}
              </select>
            </CardHeader>
            <CardContent>
              <div className="h-[260px]">
                {trendLoading ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Memuat tren…</div>
                ) : trend.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Belum ada data tren.</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trend} margin={{ left: 0, right: 12, top: 4, bottom: 4 }}>
                      <defs>
                        <linearGradient id="hostTrend" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v: string) => v.slice(8)} />
                      <YAxis tickFormatter={compact} tick={{ fontSize: 11 }} width={52} />
                      <Tooltip
                        formatter={(value: any, name: any) => (name === 'gmv' ? rupiah(Number(value)) : value)}
                        labelFormatter={(label: any) => `Tanggal ${label}`}
                      />
                      <Area type="monotone" dataKey="gmv" name="GMV" stroke="var(--chart-1)" strokeWidth={2} fill="url(#hostTrend)" />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Peringkat Host by GMV</CardTitle>
                <p className="text-xs text-muted-foreground">
                  {from} s.d. {to} — delta dibanding periode sebelumnya ({hosts[0]?.prevGmv !== undefined ? 'periode sama sebelumnya' : '-'} ).
                </p>
              </div>
              <Badge variant="secondary">{hosts.length} host</Badge>
            </CardHeader>
            <CardContent className="p-0">
              <div className="max-h-[600px] overflow-auto">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 z-10 border-y border-border bg-muted text-xs font-semibold uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">#</th>
                      <th className="px-4 py-3">Host</th>
                      <th className="px-4 py-3 text-right">GMV</th>
                      <th className="px-4 py-3 text-right">Δ GMV</th>
                      <th className="px-4 py-3 text-right">Δ Rank</th>
                      <th className="px-4 py-3 text-right">Order</th>
                      <th className="px-4 py-3 text-right">Qty</th>
                      <th className="px-4 py-3 text-right">Sesi</th>
                      <th className="px-4 py-3 text-right">Produk</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {loading ? (
                      <tr><td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">Memuat data…</td></tr>
                    ) : hosts.length === 0 ? (
                      <tr><td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">Belum ada data pada periode ini.</td></tr>
                    ) : (
                      hosts.map((host) => {
                        const isOpen = expandedHost === host.hostId;
                        const hostProducts = productsByHost.get(host.hostId) || [];
                        return (
                          <tr key={host.hostId} className="align-top">
                            <td className="px-4 py-3 font-mono text-muted-foreground">{host.rank}</td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                className="flex items-center gap-2 text-left"
                                onClick={() => setSelectedHost(host.hostId)}
                                title="Lihat tren host ini"
                              >
                                <span className="font-medium text-foreground hover:text-primary">{host.hostName}</span>
                                {!host.active && <Badge variant="warning">Nonaktif</Badge>}
                              </button>
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-semibold text-success">{rupiah(host.gmv)}</td>
                            <td className="px-4 py-3 text-right"><Delta pct={host.gmvDeltaPct} /></td>
                            <td className="px-4 py-3 text-right font-mono text-xs">
                              {host.prevRank === 0 ? (
                                <span className="text-muted-foreground">baru</span>
                              ) : host.rankDelta === 0 ? (
                                <span className="text-muted-foreground">—</span>
                              ) : (
                                <span className={host.rankDelta > 0 ? 'text-success' : 'text-destructive'}>
                                  {host.rankDelta > 0 ? `▲${host.rankDelta}` : `▼${Math.abs(host.rankDelta)}`}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right font-mono">{host.orders}</td>
                            <td className="px-4 py-3 text-right font-mono">{host.qty}</td>
                            <td className="px-4 py-3 text-right font-mono">{host.sessions}</td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent"
                                onClick={() => setExpandedHost(isOpen ? null : host.hostId)}
                              >
                                {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                {hostProducts.length}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {expandedHost && (
                <div className="border-t border-border bg-muted/20 p-4">
                  <div className="mb-2 text-sm font-semibold text-foreground">
                    Produk — {hosts.find((h) => h.hostId === expandedHost)?.hostName}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="text-xs font-semibold uppercase text-muted-foreground">
                        <tr>
                          <th className="px-2 py-2">Produk</th>
                          <th className="px-2 py-2">Toko</th>
                          <th className="px-2 py-2 text-right">Order</th>
                          <th className="px-2 py-2 text-right">Qty</th>
                          <th className="px-2 py-2 text-right">GMV</th>
                          <th className="px-2 py-2 text-right">Komisi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {(productsByHost.get(expandedHost) || []).map((p) => (
                          <tr key={`${p.productName}-${p.storeName}`}>
                            <td className="max-w-[420px] px-2 py-2">{p.productName}</td>
                            <td className="px-2 py-2 text-muted-foreground">{p.storeName || '-'}</td>
                            <td className="px-2 py-2 text-right font-mono">{p.orders}</td>
                            <td className="px-2 py-2 text-right font-mono">{p.qty}</td>
                            <td className="px-2 py-2 text-right font-mono">{rupiah(p.gmv)}</td>
                            <td className="px-2 py-2 text-right font-mono text-muted-foreground">{rupiah(p.commission)}</td>
                          </tr>
                        ))}
                        {(productsByHost.get(expandedHost) || []).length === 0 && (
                          <tr><td colSpan={6} className="px-2 py-4 text-center text-muted-foreground">Belum ada produk.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {tab === 'products' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Analitik Produk</CardTitle>
              <p className="text-xs text-muted-foreground">Produk, toko, dan host yang menjualnya pada periode ini.</p>
            </div>
            <Badge variant="secondary">{productGroups.length} produk</Badge>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-y border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Produk</th>
                    <th className="px-4 py-3">Toko</th>
                    <th className="px-4 py-3 text-right">Host</th>
                    <th className="px-4 py-3 text-right">Order</th>
                    <th className="px-4 py-3 text-right">Qty</th>
                    <th className="px-4 py-3 text-right">GMV</th>
                    <th className="px-4 py-3 text-right">Komisi</th>
                    <th className="px-4 py-3 text-right">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {loading ? (
                    <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">Memuat data…</td></tr>
                  ) : productGroups.length === 0 ? (
                    <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">Belum ada produk pada periode ini.</td></tr>
                  ) : (
                    productGroups.map((p) => {
                      const isOpen = expandedProduct === p.key;
                      return (
                        <tr key={p.key} className="align-top">
                          <td className="max-w-[420px] px-4 py-3">{p.productName}</td>
                          <td className="px-4 py-3 text-muted-foreground">{[...p.stores].slice(0, 2).join(', ') || '-'}{p.stores.size > 2 ? ` +${p.stores.size - 2}` : ''}</td>
                          <td className="px-4 py-3 text-right font-mono">{p.hosts.size}</td>
                          <td className="px-4 py-3 text-right font-mono">{p.orders}</td>
                          <td className="px-4 py-3 text-right font-mono">{p.qty}</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-success">{rupiah(p.gmv)}</td>
                          <td className="px-4 py-3 text-right font-mono text-muted-foreground">{rupiah(p.commission)}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent"
                              onClick={() => setExpandedProduct(isOpen ? null : p.key)}
                            >
                              {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                              Host
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {expandedProduct && (
              <div className="border-t border-border bg-muted/20 p-4">
                <div className="mb-2 text-sm font-semibold text-foreground">
                  Detail per host — {productGroups.find((p) => p.key === expandedProduct)?.productName}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs font-semibold uppercase text-muted-foreground">
                      <tr>
                        <th className="px-2 py-2">Host</th>
                        <th className="px-2 py-2">Toko</th>
                        <th className="px-2 py-2 text-right">Order</th>
                        <th className="px-2 py-2 text-right">Qty</th>
                        <th className="px-2 py-2 text-right">GMV</th>
                        <th className="px-2 py-2 text-right">Komisi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {(productGroups.find((p) => p.key === expandedProduct)?.rows || [])
                        .slice()
                        .sort((a, b) => b.gmv - a.gmv)
                        .map((row) => (
                          <tr key={`${row.hostId}-${row.storeName}`}>
                            <td className="px-2 py-2">{row.hostName}</td>
                            <td className="px-2 py-2 text-muted-foreground">{row.storeName || '-'}</td>
                            <td className="px-2 py-2 text-right font-mono">{row.orders}</td>
                            <td className="px-2 py-2 text-right font-mono">{row.qty}</td>
                            <td className="px-2 py-2 text-right font-mono">{rupiah(row.gmv)}</td>
                            <td className="px-2 py-2 text-right font-mono text-muted-foreground">{rupiah(row.commission)}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'stores' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Analitik Toko</CardTitle>
              <p className="text-xs text-muted-foreground">Kontribusi toko dan host yang terlibat pada periode ini.</p>
            </div>
            <Badge variant="secondary">{storeGroups.length} toko</Badge>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-y border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Toko</th>
                    <th className="px-4 py-3 text-right">Host</th>
                    <th className="px-4 py-3 text-right">Order</th>
                    <th className="px-4 py-3 text-right">Qty</th>
                    <th className="px-4 py-3 text-right">GMV</th>
                    <th className="px-4 py-3 text-right">Komisi</th>
                    <th className="px-4 py-3 text-right">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {loading ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">Memuat data…</td></tr>
                  ) : storeGroups.length === 0 ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">Belum ada data toko pada periode ini.</td></tr>
                  ) : (
                    storeGroups.map((st) => {
                      const isOpen = expandedStore === st.key;
                      return (
                        <tr key={st.key} className="align-top">
                          <td className="px-4 py-3 font-medium">{st.storeName}</td>
                          <td className="px-4 py-3 text-right font-mono">{st.hosts.size}</td>
                          <td className="px-4 py-3 text-right font-mono">{st.orders}</td>
                          <td className="px-4 py-3 text-right font-mono">{st.qty}</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-success">{rupiah(st.gmv)}</td>
                          <td className="px-4 py-3 text-right font-mono text-muted-foreground">{rupiah(st.commission)}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent"
                              onClick={() => setExpandedStore(isOpen ? null : st.key)}
                            >
                              {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                              Host
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {expandedStore && (
              <div className="border-t border-border bg-muted/20 p-4">
                <div className="mb-2 text-sm font-semibold text-foreground">
                  Host di toko — {storeGroups.find((s) => s.key === expandedStore)?.storeName}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs font-semibold uppercase text-muted-foreground">
                      <tr>
                        <th className="px-2 py-2">Host</th>
                        <th className="px-2 py-2">Produk</th>
                        <th className="px-2 py-2 text-right">Order</th>
                        <th className="px-2 py-2 text-right">Qty</th>
                        <th className="px-2 py-2 text-right">GMV</th>
                        <th className="px-2 py-2 text-right">Komisi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {(storeGroups.find((s) => s.key === expandedStore)?.rows || [])
                        .slice()
                        .sort((a, b) => b.gmv - a.gmv)
                        .map((row) => (
                          <tr key={`${row.hostId}-${row.productName}`}>
                            <td className="px-2 py-2">{row.hostName}</td>
                            <td className="max-w-[360px] px-2 py-2 text-muted-foreground">{row.productName}</td>
                            <td className="px-2 py-2 text-right font-mono">{row.orders}</td>
                            <td className="px-2 py-2 text-right font-mono">{row.qty}</td>
                            <td className="px-2 py-2 text-right font-mono">{rupiah(row.gmv)}</td>
                            <td className="px-2 py-2 text-right font-mono text-muted-foreground">{rupiah(row.commission)}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

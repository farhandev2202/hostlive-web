"use client";

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Home,
  ChevronRight,
  Clock4,
  Search,
  AlertCircle,
  Link2,
  X,
  TrendingUp,
  ShoppingBag,
  Ban,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/AuthProvider';
import { useMonth } from '@/components/providers/MonthProvider';
import { getStudios } from '@/lib/api-service';
import { jakartaMonth } from '@/lib/time';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Pagination, usePagination } from '@/components/ui/pagination';

interface UnmatchedOrder {
  orderId: string;
  studioId: string;
  studioName: string;
  orderAt: number;
  orderDate: string;
  slotStart: number;
  storeName: string;
  productName: string;
  paymentStatus: string;
  gmv: number;
  commission: number;
  commissionSource: string;
  qty: number;
  returnedQty: number;
}

interface CandidateSession {
  id: string;
  hostName: string;
  studioId: string;
  studioName: string;
  date: string;
  slotStart: number;
  slotEnd: number;
  status: string;
  verified: boolean;
}

interface StudioOption {
  id: string;
  name: string;
}

function formatWibTime(ts: number): string {
  const d = new Date(ts + 7 * 3600000);
  const h = String(d.getUTCHours()).padStart(2, '0');
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  const s = String(d.getUTCSeconds()).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function formatSlot(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:00`;
}

export default function UnmatchedOrdersPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { month } = useMonth();
  const [studioId, setStudioId] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [studios, setStudios] = useState<StudioOption[]>([]);
  const [orders, setOrders] = useState<UnmatchedOrder[]>([]);
  const [candidateSessions, setCandidateSessions] = useState<CandidateSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [assignTarget, setAssignTarget] = useState<UnmatchedOrder | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [assigning, setAssigning] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
      return;
    }
    if (user && (user.role !== 'admin' && user.role !== 'owner')) {
      router.push('/host');
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if ((user?.role === 'admin' || user?.role === 'owner')) {
      getStudios(true).then((res) => {
        if (res.ok) setStudios(res.studios as StudioOption[]);
      });
    }
  }, [user]);

  const fetchUnmatched = useCallback(async () => {
    if (!user || (user.role !== 'admin' && user.role !== 'owner')) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ month });
      if (studioId) qs.set('studioId', studioId);
      const res = await fetch(`/api/import/unmatched?${qs.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (!data.ok) {
        setError(data.err || 'Gagal memuat data.');
      } else {
        setOrders(data.orders || []);
        setCandidateSessions(data.candidateSessions || []);
      }
    } catch {
      setError('Terjadi kesalahan jaringan.');
    } finally {
      setLoading(false);
    }
  }, [user, month, studioId]);

  useEffect(() => {
    fetchUnmatched();
  }, [fetchUnmatched]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      const isTms = o.paymentStatus.toLowerCase() === 'tidak memenuhi syarat';
      if (statusFilter === 'valid' && isTms) return false;
      if (statusFilter === 'tms' && !isTms) return false;
      if (!q) return true;
      return (
        o.productName.toLowerCase().includes(q) ||
        o.storeName.toLowerCase().includes(q) ||
        o.orderId.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, search]);

  const ordersPager = usePagination(filteredOrders, 10);

  const summary = useMemo(() => {
    let validCount = 0;
    let tmsCount = 0;
    let totalGmv = 0;
    let totalComm = 0;
    for (const o of orders) {
      if (o.paymentStatus.toLowerCase() === 'tidak memenuhi syarat') {
        tmsCount++;
      } else {
        validCount++;
        totalGmv += o.gmv;
        totalComm += o.commission;
      }
    }
    return { total: orders.length, validCount, tmsCount, totalGmv, totalComm };
  }, [orders]);

  const matchingCandidates = useMemo(() => {
    if (!assignTarget) return [];
    return candidateSessions.filter(
      (s) => s.studioId === assignTarget.studioId && s.date===assignTarget.orderDate && s.status === 'selesai' && !s.verified,
    );
  }, [assignTarget, candidateSessions]);

  const openAssign = (order: UnmatchedOrder) => {
    setAssignTarget(order);
    const sameDay = candidateSessions.filter(
      (s) => s.studioId === order.studioId && s.date === order.orderDate && s.status === 'selesai' && !s.verified,
    );
    setSelectedSessionId('');
  };

  const handleAssign = async () => {
    if (!assignTarget || !selectedSessionId) return;
    const reason=window.prompt('Alasan atribusi manual (minimal 5 karakter). GMV ini menjadi tanggung jawab sesi, bukan otomatis GMV aktual.');if(!reason||reason.trim().length<5)return;
    setAssigning(true);
    try {
      const res = await fetch('/api/import/unmatched', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: assignTarget.orderId, sessionId: selectedSessionId,reason }),
      });
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.err || 'Gagal memindahkan order');
      } else {
        toast.success('Order berhasil dimasukkan ke sesi host');
        setAssignTarget(null);
        await fetchUnmatched();
      }
    } catch {
      toast.error('Terjadi kesalahan jaringan');
    } finally {
      setAssigning(false);
    }
  };

  return (
    <div className="admin-page-stack space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            <Link href="/dashboard" aria-label="Dashboard" className="-m-1 rounded p-1 hover:text-foreground">
              <Home className="h-3.5 w-3.5" />
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="font-medium text-foreground">Order Luar Jam</span>
          </div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-foreground">Order di Luar Jam Hostlive</h1>
          <p className="text-sm text-muted-foreground">
            Transaksi LIVE (seperti checkout keranjang setelah jam tutup) yang belum masuk ke sesi host mana pun.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            id="unmatched-studio"
            name="studio"
            value={studioId}
            onChange={(e) => setStudioId(e.target.value)}
            className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring sm:w-auto"
            aria-label="Filter studio"
          >
            <option value="">Semua Studio</option>
            {studios.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Cards */}
      <div className="admin-metric-grid grid gap-3">
        <Card>
          <CardContent className="flex items-center gap-4 p-5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Clock4 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total Order Luar Jam</p>
              <p className="text-xl font-bold text-foreground">{summary.total}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center gap-4 p-5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-success/10 text-success">
              <TrendingUp className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">GMV Valid Luar Jam</p>
              <p className="text-base font-bold tracking-tight text-foreground sm:text-lg">
                Rp {summary.totalGmv.toLocaleString('id-ID')}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center gap-4 p-5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-info/10 text-info">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">Komisi Luar Jam</p>
              <p className="text-base font-bold tracking-tight text-foreground sm:text-lg">
                Rp {summary.totalComm.toLocaleString('id-ID')}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center gap-4 p-5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              <Ban className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Valid / TMS</p>
              <p className="text-xl font-bold text-foreground">
                {summary.validCount} / <span className="text-destructive">{summary.tmsCount}</span>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Orders Table */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Daftar Order Tanpa Sesi ({filteredOrders.length})</CardTitle>
            <CardDescription>
              Anda dapat memantau omzet di luar jam live atau memindahkannya ke sesi host tertentu bila diperlukan.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              id="unmatched-status"
              name="status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="flex h-10 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              aria-label="Filter status"
            >
              <option value="all">Semua Status</option>
              <option value="valid">Valid (Selain TMS)</option>
              <option value="tms">Tidak Memenuhi Syarat</option>
            </select>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="unmatched-search"
                name="search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari produk, toko, ID..."
                aria-label="Cari produk, toko, atau ID pesanan"
                className="pl-9"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="px-6 py-8 text-center text-sm text-muted-foreground">Memuat data...</div>
          ) : filteredOrders.length === 0 ? (
            <div className="px-6 py-8 text-center text-sm text-muted-foreground">
              Tidak ada order luar jam pada periode ini.
            </div>
          ) : (
            <>
              {/* Mobile & Tablet Card Grid (< lg) */}
              <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:gap-3 sm:divide-y-0 sm:p-4 lg:hidden">
                {ordersPager.pagedItems.map((o) => {
                  const isTms = o.paymentStatus.toLowerCase() === 'tidak memenuhi syarat';
                  const isPaid = o.paymentStatus.toLowerCase() === 'sudah dibayar';
                  return (
                    <div key={o.orderId} className="space-y-2.5 px-4 py-3.5 sm:rounded-lg sm:border sm:border-border sm:p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="line-clamp-2 text-sm font-medium text-foreground">{o.productName}</div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            {o.studioName} · {o.storeName} · Qty {o.qty}
                          </div>
                          <div className="font-mono text-[11px] text-muted-foreground">
                            {o.orderDate} {formatWibTime(o.orderAt)} WIB
                          </div>
                        </div>
                        <Button type="button" variant="outline" size="sm" onClick={() => openAssign(o)} className="shrink-0">
                          <Link2 className="mr-1 h-3.5 w-3.5" />
                          Assign
                        </Button>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <Badge variant={isTms ? 'destructive' : isPaid ? 'success' : 'warning'}>
                          {o.paymentStatus}
                        </Badge>
                        <span className="whitespace-nowrap font-mono font-semibold text-foreground">
                          {isTms ? '-' : `Rp ${o.gmv.toLocaleString('id-ID')}`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (lg+) */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-y border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Waktu Order</th>
                      <th className="px-4 py-3">Studio</th>
                      <th className="px-4 py-3">Produk &amp; Toko</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">GMV</th>
                      <th className="px-4 py-3 text-right">Komisi</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {ordersPager.pagedItems.map((o) => {
                      const isTms = o.paymentStatus.toLowerCase() === 'tidak memenuhi syarat';
                      const isPaid = o.paymentStatus.toLowerCase() === 'sudah dibayar';
                      return (
                        <tr key={o.orderId} className="transition-colors hover:bg-muted/30">
                          <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-muted-foreground">
                            <div>{o.orderDate}</div>
                            <div>{formatWibTime(o.orderAt)} WIB</div>
                          </td>
                          <td className="px-4 py-3.5 text-muted-foreground">{o.studioName}</td>
                          <td className="max-w-[260px] px-4 py-3.5">
                            <div className="line-clamp-2 font-medium text-foreground">{o.productName}</div>
                            <div className="text-xs text-muted-foreground">
                              {o.storeName} · Qty {o.qty}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <Badge variant={isTms ? 'destructive' : isPaid ? 'success' : 'warning'}>
                              {o.paymentStatus}
                            </Badge>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono font-medium text-foreground">
                            {isTms ? '-' : `Rp ${o.gmv.toLocaleString('id-ID')}`}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-muted-foreground">
                            {isTms ? '-' : `Rp ${o.commission.toLocaleString('id-ID')}`}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openAssign(o)}
                              title="Masukkan ke sesi host"
                            >
                              <Link2 className="mr-1.5 h-3.5 w-3.5" />
                              Assign
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {!loading && (
            <Pagination
              page={ordersPager.page}
              pageSize={ordersPager.pageSize}
              totalItems={ordersPager.totalItems}
              totalPages={ordersPager.totalPages}
              onPageChange={ordersPager.setPage}
              onPageSizeChange={ordersPager.setPageSize}
            />
          )}
        </CardContent>
      </Card>

      {/* Assign Modal */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
          <Card className="w-full max-w-md shadow-2xl">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>Assign Order ke Sesi Host</CardTitle>
              <button
                type="button"
                onClick={() => setAssignTarget(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-accent"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
                <div className="font-semibold text-foreground">{assignTarget.productName}</div>
                <div className="mt-1 text-muted-foreground">
                  {assignTarget.orderDate} {formatWibTime(assignTarget.orderAt)} WIB · {assignTarget.studioName} · Rp{' '}
                  {assignTarget.gmv.toLocaleString('id-ID')}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Pilih Sesi Tujuan</label>
                {matchingCandidates.length === 0 ? (
                  <p className="text-sm text-destructive">
                    Belum ada sesi selesai di studio {assignTarget.studioName} pada bulan {month}.
                  </p>
                ) : (
                  <select
                    value={selectedSessionId}
                    onChange={(e) => setSelectedSessionId(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="">-- Pilih Sesi Host --</option>
                    {matchingCandidates.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.date} ({formatSlot(s.slotStart)}–{formatSlot(s.slotEnd)}) — {s.hostName}
                        {s.verified ? ' [Verified]' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={() => setAssignTarget(null)}>
                  Batal
                </Button>
                <Button
                  type="button"
                  onClick={handleAssign}
                  disabled={assigning || !selectedSessionId}
                >
                  {assigning ? 'Menyimpan...' : 'Simpan & Hitung ke Sesi'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

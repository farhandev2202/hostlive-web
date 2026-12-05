"use client";

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { Home, ChevronRight, AlertCircle, Store, Package, Receipt, Search, AlertTriangle } from 'lucide-react';
import { PersonalInsights } from '@/components/HostInsights';
import { useAuth } from '@/components/providers/AuthProvider';
import { useMonth } from '@/components/providers/MonthProvider';
import { useRouter } from 'next/navigation';
import { jakartaMonth } from '@/lib/time';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Pagination, usePagination } from '@/components/ui/pagination';
import { ExpandableText } from '@/components/ui/expandable-text';

interface HostOrderItem {
  orderId: string;
  orderAt: number;
  orderDate: string;
  slotStart: number;
  studioName: string;
  storeName: string;
  productName: string;
  paymentStatus: string;
  rawGmv: number;
  gmv: number;
  qty: number;
  returnedQty: number;
}

interface StoreBreakdown {
  storeName: string;
  orders: number;
  qty: number;
  gmv: number;
}

interface ProductBreakdown {
  productName: string;
  storeName: string;
  orders: number;
  qty: number;
  gmv: number;
}

interface TmsProductBreakdown {
  productName: string;
  storeName: string;
  tmsOrders: number;
  tmsRawGmv: number;
}

function formatWibTime(ts: number): string {
  const d = new Date(ts + 7 * 3600000);
  const h = String(d.getUTCHours()).padStart(2, '0');
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export default function HostAnalisisPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { month: currentMonth } = useMonth();
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orders, setOrders] = useState<HostOrderItem[]>([]);
  const [byStore, setByStore] = useState<StoreBreakdown[]>([]);
  const [byProduct, setByProduct] = useState<ProductBreakdown[]>([]);
  const [tmsByProduct, setTmsByProduct] = useState<TmsProductBreakdown[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const loadOrders = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/host/orders?month=${encodeURIComponent(currentMonth)}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (active) {
          if (data.ok) {
            setOrders(data.orders || []);
            setByStore(data.byStore || []);
            setByProduct(data.byProduct || []);
            setTmsByProduct(data.tmsByProduct || []);
          } else {
            setError(data.err || 'Gagal memuat analisis pesanan.');
          }
        }
      } catch {
        if (active) setError('Terjadi kesalahan jaringan.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadOrders();
    return () => {
      active = false;
    };
  }, [user, currentMonth]);

  const orderRatio = useMemo(() => {
    const total = orders.length;
    let validCount = 0;
    let tmsCount = 0;
    let paidGmv = 0;
    let pendingGmv = 0;

    for (const o of orders) {
      const st = o.paymentStatus.toLowerCase();
      if (st === 'tidak memenuhi syarat') {
        tmsCount++;
      } else {
        validCount++;
        if (st === 'sudah dibayar') paidGmv += o.gmv;
        else pendingGmv += o.gmv;
      }
    }

    const validPct = total > 0 ? (validCount / total) * 100 : 0;
    const tmsPct = total > 0 ? (tmsCount / total) * 100 : 0;

    return { total, validCount, tmsCount, validPct, tmsPct, paidGmv, pendingGmv };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      const isTms = o.paymentStatus.toLowerCase() === 'tidak memenuhi syarat';
      if (orderStatusFilter === 'valid' && isTms) return false;
      if (orderStatusFilter === 'tms' && !isTms) return false;
      if (
        orderStatusFilter !== 'all' &&
        orderStatusFilter !== 'valid' &&
        orderStatusFilter !== 'tms' &&
        o.paymentStatus.toLowerCase() !== orderStatusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        o.productName.toLowerCase().includes(q) ||
        o.storeName.toLowerCase().includes(q) ||
        o.paymentStatus.toLowerCase().includes(q)
      );
    });
  }, [orders, orderSearch, orderStatusFilter]);

  const storesPager = usePagination(byStore, 10);
  const productsPager = usePagination(byProduct, 10);
  const tmsProductsPager = usePagination(tmsByProduct, 10);
  const ordersPager = usePagination(filteredOrders, 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            <Link href="/host" aria-label="Beranda" className="-m-1 rounded p-1 hover:text-foreground">
              <Home className="h-3.5 w-3.5" />
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="font-medium text-foreground">Analisis Order</span>
          </div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-foreground">Analisis Order &amp; Toko</h1>
          <p className="text-sm text-muted-foreground">
            Lihat detail pesanan Anda berdasarkan nama toko, produk terlaris, produk kendala, dan rasio status order.
          </p>
        </div>

      </div>

      {error && (
        <div className="flex items-center gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <PersonalInsights/>
      {/* Persentase Status Order & Status GMV */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Rasio Status Pesanan ({orderRatio.total} Order)</CardTitle>
            <CardDescription>
              Perbandingan pesanan valid (selain Tidak memenuhi syarat) dengan pesanan Tidak memenuhi syarat (TMS).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {orderRatio.total === 0 ? (
              <p className="text-sm text-muted-foreground">Belum ada data pesanan dari import Excel bulan ini.</p>
            ) : (
              <>
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-success transition-all duration-500"
                    style={{ width: `${orderRatio.validPct}%` }}
                    title={`Valid: ${orderRatio.validPct.toFixed(1)}%`}
                  />
                  <div
                    className="h-full bg-destructive transition-all duration-500"
                    style={{ width: `${orderRatio.tmsPct}%` }}
                    title={`Tidak memenuhi syarat: ${orderRatio.tmsPct.toFixed(1)}%`}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div className="rounded-lg border border-success/30 bg-success/10 p-3">
                    <div className="text-xs font-medium text-success">Valid (Target GMV)</div>
                    <div className="mt-1 flex items-baseline justify-between">
                      <span className="font-mono text-lg font-bold text-foreground">
                        {orderRatio.validPct.toFixed(1)}%
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {orderRatio.validCount} order
                      </span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3">
                    <div className="text-xs font-medium text-destructive">Tidak Memenuhi Syarat</div>
                    <div className="mt-1 flex items-baseline justify-between">
                      <span className="font-mono text-lg font-bold text-foreground">
                        {orderRatio.tmsPct.toFixed(1)}%
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {orderRatio.tmsCount} order
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Ringkasan Status GMV</CardTitle>
            <CardDescription>
              Pemisahan GMV dari pesanan yang sudah dibayar dan yang masih dalam proses pembayaran.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-muted/40 p-3.5">
              <div className="text-xs font-medium text-muted-foreground">GMV Sudah Dibayar</div>
              <div className="mt-1 font-mono text-lg font-bold text-success">
                Rp {orderRatio.paidGmv.toLocaleString('id-ID')}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-muted/40 p-3.5">
              <div className="text-xs font-medium text-muted-foreground">GMV Dalam Proses / Menunggu</div>
              <div className="mt-1 font-mono text-lg font-bold text-warning">
                Rp {orderRatio.pendingGmv.toLocaleString('id-ID')}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Store & Product Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Store className="h-4 w-4 text-primary" />
              Analisis per Nama Toko
            </CardTitle>
            <CardDescription>Kontribusi jumlah order dan GMV berdasarkan toko.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="px-6 py-8 text-center text-sm text-muted-foreground">Memuat data...</div>
            ) : byStore.length === 0 ? (
              <div className="px-6 py-8 text-center text-sm text-muted-foreground">
                Belum ada data pesanan dari import Excel bulan ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <div className="divide-y divide-border md:hidden">
                  {storesPager.pagedItems.map((st) => (
                    <div key={st.storeName} className="space-y-1 px-4 py-3">
                      <ExpandableText text={st.storeName} className="text-sm font-medium text-foreground" />
                      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>{st.orders} order</span>
                        <span className="font-mono text-sm font-semibold text-foreground">
                          Rp {st.gmv.toLocaleString('id-ID')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block">
                  <table className="w-full text-left text-sm">
                    <thead className="border-y border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
                      <tr>
                        <th className="px-6 py-3">Nama Toko</th>
                        <th className="px-6 py-3 text-right">Order</th>
                        <th className="px-6 py-3 text-right">GMV</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {storesPager.pagedItems.map((st) => (
                        <tr key={st.storeName} className="transition-colors hover:bg-muted/30">
                          <td className="max-w-xs px-6 py-3">
                            <div className="line-clamp-2 break-words font-medium text-foreground" title={st.storeName}>{st.storeName}</div>
                          </td>
                          <td className="px-6 py-3 text-right font-mono text-muted-foreground">{st.orders}</td>
                          <td className="px-6 py-3 text-right font-mono font-medium text-foreground">
                            Rp {st.gmv.toLocaleString('id-ID')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {!loading && (
              <Pagination
                page={storesPager.page}
                pageSize={storesPager.pageSize}
                totalItems={storesPager.totalItems}
                totalPages={storesPager.totalPages}
                onPageChange={storesPager.setPage}
                onPageSizeChange={storesPager.setPageSize}
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Package className="h-4 w-4 text-warning" />
              Produk Terlaris
            </CardTitle>
            <CardDescription>Produk dengan total GMV tertinggi di sesi Anda.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="px-6 py-8 text-center text-sm text-muted-foreground">Memuat data...</div>
            ) : byProduct.length === 0 ? (
              <div className="px-6 py-8 text-center text-sm text-muted-foreground">
                Belum ada data produk dari import Excel bulan ini.
              </div>
            ) : (
              <div className="max-h-80 overflow-y-auto">
                {/* Mobile cards: nama produk panjang tidak menumpuk di tabel */}
                <div className="divide-y divide-border md:hidden">
                  {productsPager.pagedItems.map((pr, idx) => (
                    <div key={`${pr.productName}-${pr.storeName}-${idx}`} className="space-y-1.5 px-4 py-3">
                      <ExpandableText text={pr.productName} className="text-sm font-medium text-foreground" />
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="min-w-0 truncate">{pr.storeName}</span>
                        <span className="shrink-0">Qty {pr.qty}</span>
                      </div>
                      <div className="font-mono text-sm font-semibold text-foreground">
                        Rp {pr.gmv.toLocaleString('id-ID')}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 border-y border-border bg-muted/90 text-xs font-semibold uppercase text-muted-foreground backdrop-blur-xs">
                      <tr>
                        <th className="px-6 py-3">Produk &amp; Toko</th>
                        <th className="px-6 py-3 text-right">Qty</th>
                        <th className="px-6 py-3 text-right">GMV</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {productsPager.pagedItems.map((pr, idx) => (
                        <tr key={`${pr.productName}-${idx}`} className="transition-colors hover:bg-muted/30">
                          <td className="max-w-xs px-6 py-3">
                            <div className="line-clamp-2 break-words font-medium text-foreground" title={pr.productName}>{pr.productName}</div>
                            <div className="text-xs text-muted-foreground">{pr.storeName}</div>
                          </td>
                          <td className="px-6 py-3 text-right font-mono text-muted-foreground">{pr.qty}</td>
                          <td className="px-6 py-3 text-right font-mono font-medium text-foreground">
                            Rp {pr.gmv.toLocaleString('id-ID')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {!loading && (
              <Pagination
                page={productsPager.page}
                pageSize={productsPager.pageSize}
                totalItems={productsPager.totalItems}
                totalPages={productsPager.totalPages}
                onPageChange={productsPager.setPage}
                onPageSizeChange={productsPager.setPageSize}
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Produk Kendala (Tidak Memenuhi Syarat) */}
      {tmsByProduct.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-4 w-4 text-destructive" />
              Produk Kendala (Tidak Memenuhi Syarat)
            </CardTitle>
            <CardDescription>
              Daftar produk yang mengalami pembatalan/gagal bayar di bulan {currentMonth} beserta potensi nilai GMV-nya (tidak dihitung ke target).
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border md:hidden">
              {tmsProductsPager.pagedItems.map((tp, idx) => (
                <div key={`${tp.productName}-${tp.storeName}-${idx}`} className="space-y-1.5 px-4 py-3">
                  <ExpandableText text={tp.productName} className="text-sm font-medium text-foreground" />
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="min-w-0 truncate">{tp.storeName}</span>
                    <span className="shrink-0 font-mono text-destructive">{tp.tmsOrders} order</span>
                  </div>
                  <div className="font-mono text-sm font-semibold text-destructive">
                    Rp {tp.tmsRawGmv.toLocaleString('id-ID')}
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-y border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
                  <tr>
                    <th className="px-6 py-3">Nama Produk</th>
                    <th className="px-6 py-3">Nama Toko</th>
                    <th className="px-6 py-3 text-right">Jumlah Batal (TMS)</th>
                    <th className="px-6 py-3 text-right">Nilai GMV Batal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {tmsProductsPager.pagedItems.map((tp, idx) => (
                    <tr key={`${tp.productName}-${idx}`} className="transition-colors hover:bg-muted/30">
                      <td className="max-w-xs px-6 py-3">
                        <div className="line-clamp-2 break-words font-medium text-foreground" title={tp.productName}>{tp.productName}</div>
                      </td>
                      <td className="px-6 py-3 text-muted-foreground">{tp.storeName}</td>
                      <td className="px-6 py-3 text-right font-mono text-destructive">{tp.tmsOrders} order</td>
                      <td className="px-6 py-3 text-right font-mono font-medium text-destructive">
                        Rp {tp.tmsRawGmv.toLocaleString('id-ID')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={tmsProductsPager.page}
              pageSize={tmsProductsPager.pageSize}
              totalItems={tmsProductsPager.totalItems}
              totalPages={tmsProductsPager.totalPages}
              onPageChange={tmsProductsPager.setPage}
              onPageSizeChange={tmsProductsPager.setPageSize}
            />
          </CardContent>
        </Card>
      )}

      {/* Per-Order Table */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-primary" />
              Rincian Pesanan &amp; GMV
            </CardTitle>
            <CardDescription>
              Detail pesanan per produk &amp; nama toko. Status Tidak memenuhi syarat tidak dihitung ke target GMV.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              id="host-analisis-status"
              name="orderStatus"
              value={orderStatusFilter}
              onChange={(e) => setOrderStatusFilter(e.target.value)}
              className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring sm:w-auto"
              aria-label="Filter status pesanan"
            >
              <option value="all">Semua Status</option>
              <option value="valid">Valid (Selain TMS)</option>
              <option value="tms">Tidak Memenuhi Syarat</option>
              <option value="sudah dibayar">Sudah dibayar</option>
              <option value="dalam proses">Dalam proses</option>
              <option value="awaitingpayment">AwaitingPayment</option>
            </select>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="host-analisis-search"
                name="search"
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Cari produk atau toko..."
                aria-label="Cari produk atau toko"
                className="pl-9"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="px-6 py-8 text-center text-sm text-muted-foreground">Memuat pesanan...</div>
          ) : filteredOrders.length === 0 ? (
            <div className="px-6 py-8 text-center text-sm text-muted-foreground">
              Belum ada rincian pesanan untuk bulan ini.
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="divide-y divide-border md:hidden">
                {ordersPager.pagedItems.map((o) => {
                  const isInvalid = o.paymentStatus.toLowerCase() === 'tidak memenuhi syarat';
                  const isPaid = o.paymentStatus.toLowerCase() === 'sudah dibayar';
                  return (
                    <div key={o.orderId} className="space-y-2 px-4 py-3.5">
                      <ExpandableText text={o.productName} className="text-sm font-medium text-foreground" />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>{o.storeName} · Qty {o.qty}</span>
                        <span className="font-mono">{o.orderDate} {formatWibTime(o.orderAt)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant={isInvalid ? 'destructive' : isPaid ? 'success' : 'warning'}>
                          {o.paymentStatus}
                        </Badge>
                        <span className="font-mono text-sm font-semibold text-foreground">
                          {isInvalid ? '-' : `Rp ${o.gmv.toLocaleString('id-ID')}`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Tablet / Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-y border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
                    <tr>
                      <th className="px-6 py-3">Waktu</th>
                      <th className="px-6 py-3">Nama Produk</th>
                      <th className="px-6 py-3">Nama Toko</th>
                      <th className="px-6 py-3">Status</th>
                      <th className="px-6 py-3 text-right">GMV</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {ordersPager.pagedItems.map((o) => {
                      const isInvalid = o.paymentStatus.toLowerCase() === 'tidak memenuhi syarat';
                      const isPaid = o.paymentStatus.toLowerCase() === 'sudah dibayar';
                      return (
                        <tr key={o.orderId} className="transition-colors hover:bg-muted/30">
                          <td className="whitespace-nowrap px-6 py-3 font-mono text-xs text-muted-foreground">
                            {o.orderDate} {formatWibTime(o.orderAt)}
                          </td>
                          <td className="max-w-xs px-6 py-3">
                            <div className="line-clamp-2 break-words font-medium text-foreground" title={o.productName}>{o.productName}</div>
                            <div className="text-xs text-muted-foreground">Qty: {o.qty}</div>
                          </td>
                          <td className="px-6 py-3 text-muted-foreground">{o.storeName}</td>
                          <td className="px-6 py-3">
                            <Badge variant={isInvalid ? 'destructive' : isPaid ? 'success' : 'warning'}>
                              {o.paymentStatus}
                            </Badge>
                          </td>
                          <td className="whitespace-nowrap px-6 py-3 text-right font-mono font-medium text-foreground">
                            {isInvalid ? '-' : `Rp ${o.gmv.toLocaleString('id-ID')}`}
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
    </div>
  );
}

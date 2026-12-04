"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Home, ChevronRight, CheckCircle2, AlertCircle, X, Plus } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useMonth } from '@/components/providers/MonthProvider';
import { verifySessions, adminUpdateSession, createManualSession, getHosts, getStudios } from '@/lib/api-service';
import { jakartaDate, jakartaMonth } from '@/lib/time';
import { parseCount } from '@/lib/validate';
import { useRouter } from 'next/navigation';
import { useSessions } from '@/features/sessions/hooks/useSessions';
import { SessionTable } from '@/features/sessions/components/SessionTable';
import { SlotBoard } from '@/features/sessions/components/SlotBoard';
import type { Session } from '@/features/sessions/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Pagination, usePagination } from '@/components/ui/pagination';

function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(days).padStart(2, '0')}`;
}

export default function SessionsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editTarget, setEditTarget] = useState<Session | null>(null);
  const [editData, setEditData] = useState({
    viewers: '',
    gmv: '',
    commission: '',
    closings: '',
    note: '',
    verified: false,
  });
  const { month: filterMonth } = useMonth();
  const [showManual, setShowManual] = useState(false);
  const [hosts, setHosts] = useState<Array<{ id: string; name: string }>>([]);
  const [studios, setStudios] = useState<Array<{ id: string; name: string; openHour: number; closeHour: number }>>([]);
  const [boardFrom, setBoardFrom] = useState(() => `${jakartaMonth()}-01`);
  const [boardTo, setBoardTo] = useState(() => monthEnd(jakartaMonth()));
  const [boardDate, setBoardDate] = useState(() => jakartaDate());
  const [manual, setManual] = useState({
    hostId: '',
    studioId: '',
    date: jakartaDate(),
    startTime: '',
    endTime: '',
    viewers: '',
    gmv: '',
    commission: '',
    closings: '',
    note: '',
    verified: true,
  });
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { sessions, loading, error: fetchError, refetch } = useSessions({ month: filterMonth });

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
      return;
    }
    if (user && user.role !== 'admin') {
      router.push('/host');
      return;
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (fetchError) setError(fetchError);
  }, [fetchError]);

  useEffect(() => {
    if (user?.role !== 'admin') return;
    getHosts()
      .then((res) => {
        if (res.ok) {
          setHosts(
            (res.hosts || [])
              .filter((h: any) => h.role === 'host' && h.active && !h.archived)
              .map((h: any) => ({ id: h.id, name: h.name })),
          );
        }
      })
      .catch(() => {});
    getStudios(true)
      .then((res) => {
        if (res.ok) {
          setStudios(
            (res.studios || []).map((s: any) => ({
              id: s.id,
              name: s.name,
              openHour: Number(s.openHour ?? 6),
              closeHour: Number(s.closeHour ?? 22),
            })),
          );
        }
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    const start = `${filterMonth}-01`;
    const end = monthEnd(filterMonth);
    setBoardFrom(start);
    setBoardTo(end);
    const today = jakartaDate();
    setBoardDate(today >= start && today <= end ? today : start);
  }, [filterMonth]);

  const handleManualSubmit = async () => {
    setError(null);
    setSuccess(null);
    if (!manual.hostId || !manual.studioId || !manual.date || !manual.startTime || !manual.endTime) {
      setError('Host, studio, tanggal, jam mulai, dan jam selesai wajib diisi.');
      return;
    }
    if (manual.endTime <= manual.startTime) {
      setError('Jam selesai harus lebih besar dari jam mulai.');
      return;
    }
    const res = await createManualSession({
      hostId: manual.hostId,
      studioId: manual.studioId,
      date: manual.date,
      startTime: manual.startTime,
      endTime: manual.endTime,
      viewers: manual.viewers || '0',
      gmv: manual.gmv || '0',
      commission: manual.commission || '0',
      closings: manual.closings || '0',
      note: manual.note || undefined,
      verified: manual.verified,
    });
    if (res.ok) {
      setSuccess('Sesi manual berhasil disimpan.');
      setShowManual(false);
      setBoardDate(manual.date);
      setManual({
        hostId: '',
        studioId: '',
        date: jakartaDate(),
        startTime: '',
        endTime: '',
        viewers: '',
        gmv: '',
        commission: '',
        closings: '',
        note: '',
        verified: true,
      });
      await refetch();
    } else {
      setError(res.err);
    }
  };

  const filteredSessions = sessions.filter((s) => {
    if (filterStatus && s.status !== filterStatus) return false;
    return true;
  });

  const sessionsPager = usePagination(filteredSessions, 10);

  const handleVerifySelected = async () => {
    if (selectedIds.size === 0) return;
    const res = await verifySessions(Array.from(selectedIds));
    if (res.ok) {
      setSuccess(`${res.count} sesi berhasil diverifikasi.`);
      setSelectedIds(new Set());
      await refetch();
    } else {
      setError(res.err);
    }
  };

  const openEdit = (session: Session) => {
    setEditData({
      viewers: session.viewers?.toString() || '',
      gmv: session.gmv?.toString() || '',
      commission: session.commission?.toString() || '',
      closings: session.closings?.toString() || '',
      note: session.note || '',
      verified: session.verified,
    });
    setEditTarget(session);
  };

  const handleUpdate = async () => {
    if (!editTarget) return;
    setError(null);
    setSuccess(null);
    const viewers = parseCount(editData.viewers);
    const gmv = parseCount(editData.gmv);
    const commission = parseCount(editData.commission);
    const closings = parseCount(editData.closings);
    if (viewers === null || gmv === null || commission === null || closings === null) {
      setError('Isi semua angka dengan benar - bilangan bulat non-negatif.');
      return;
    }
    const data = {
      viewers,
      gmv,
      commission,
      closings,
      note: editData.note || undefined,
      verified: editData.verified,
    };
    const res = await adminUpdateSession(editTarget.id, data);
    if (res.ok) {
      setSuccess('Sesi berhasil diperbarui.');
      setEditTarget(null);
      await refetch();
    } else {
      setError(res.err);
    }
  };

  return (
    <div className="space-y-6">
      <div className="sticky top-16 z-20 flex flex-col gap-3 rounded-xl border border-border bg-card/95 p-3 shadow-sm backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            <Link href="/dashboard" aria-label="Dashboard" className="-m-1 rounded p-1 hover:text-foreground">
              <Home className="h-3.5 w-3.5" />
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="font-medium text-foreground">Sesi Live</span>
          </div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-foreground">Daftar Sesi</h1>
          <p className="text-sm text-muted-foreground">Kelola, koreksi hasil, dan verifikasi sesi live bulanan.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            id="sessions-status"
            name="status"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring sm:w-auto"
            aria-label="Filter status"
          >
            <option value="">Semua Status</option>
            <option value="berjalan">Berjalan</option>
            <option value="menunggu_hasil">Menunggu Hasil</option>
            <option value="selesai">Selesai</option>
          </select>
          <Button type="button" variant="outline" onClick={() => setShowManual(true)}>
            <Plus className="mr-1.5 h-4 w-4" />
            Input Sesi Manual
          </Button>
          {selectedIds.size > 0 && (
            <Button type="button" onClick={handleVerifySelected}>
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              Verifikasi ({selectedIds.size})
            </Button>
          )}
        </div>
      </div>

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

      <SlotBoard
        sessions={sessions}
        studios={studios}
        month={filterMonth}
        from={boardFrom}
        to={boardTo}
        date={boardDate}
        onFromChange={setBoardFrom}
        onToChange={setBoardTo}
        onDateChange={setBoardDate}
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Semua Sesi</CardTitle>
          <Badge variant="secondary">{filteredSessions.length} sesi</Badge>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <SessionTable
              sessions={sessionsPager.pagedItems}
              loading={loading}
              showCheckbox={true}
              selectedIds={selectedIds}
              onToggleSelect={(id) => {
                const next = new Set(selectedIds);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                setSelectedIds(next);
              }}
              onSelectAll={(checked) => {
                if (checked) setSelectedIds(new Set(sessionsPager.pagedItems.map((s) => s.id)));
                else setSelectedIds(new Set());
              }}
              onEdit={openEdit}
            />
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

      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
          <Card className="w-full max-w-lg shadow-2xl">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>Koreksi Hasil Sesi</CardTitle>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {([
                  ['viewers', 'Viewers'],
                  ['gmv', 'GMV (Rp)'],
                  ['commission', 'Komisi (Rp)'],
                  ['closings', 'Closing'],
                ] as const).map(([key, label]) => (
                  <div className="space-y-1.5" key={key}>
                    <label htmlFor={`e-${key}`} className="text-sm font-medium text-foreground">{label}</label>
                    <Input
                      id={`e-${key}`}
                      type="text"
                      inputMode="numeric"
                      value={editData[key]}
                      onChange={(e) => setEditData({ ...editData, [key]: e.target.value })}
                    />
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="e-note" className="text-sm font-medium text-foreground">Catatan</label>
                <Input
                  id="e-note"
                  type="text"
                  value={editData.note}
                  onChange={(e) => setEditData({ ...editData, note: e.target.value })}
                  placeholder="Catatan koreksi (opsional)"
                />
              </div>

              <label className="flex items-center gap-2 text-sm font-medium text-foreground">
                <input
                  id="session-verified"
                  name="verified"
                  type="checkbox"
                  checked={editData.verified}
                  onChange={(e) => setEditData({ ...editData, verified: e.target.checked })}
                  className="h-4 w-4 rounded border-input text-primary focus:ring-ring"
                />
                <span>Tandai Terverifikasi</span>
              </label>

              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
                  Batal
                </Button>
                <Button type="button" onClick={handleUpdate}>
                  Simpan Perubahan
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {showManual && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
          <Card className="max-h-[90vh] w-full max-w-2xl overflow-y-auto shadow-2xl">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <div>
                <CardTitle>Input Sesi Manual</CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">
                  Dipakai saat host tidak bisa start/stop dari app. Sesi langsung dicatat sebagai selesai.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowManual(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="m-host" className="text-sm font-medium text-foreground">Host</label>
                  <select
                    id="m-host"
                    value={manual.hostId}
                    onChange={(e) => setManual({ ...manual, hostId: e.target.value })}
                    className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="">Pilih host…</option>
                    {hosts.map((h) => (
                      <option key={h.id} value={h.id}>{h.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="m-studio" className="text-sm font-medium text-foreground">Studio</label>
                  <select
                    id="m-studio"
                    value={manual.studioId}
                    onChange={(e) => setManual({ ...manual, studioId: e.target.value })}
                    className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="">Pilih studio…</option>
                    {studios.map((st) => (
                      <option key={st.id} value={st.id}>{st.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="m-date" className="text-sm font-medium text-foreground">Tanggal</label>
                  <Input
                    id="m-date"
                    type="date"
                    value={manual.date}
                    min={`${filterMonth}-01`}
                    max={monthEnd(filterMonth)}
                    onChange={(e) => setManual({ ...manual, date: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="m-start" className="text-sm font-medium text-foreground">Jam Mulai</label>
                    <Input
                      id="m-start"
                      type="time"
                      value={manual.startTime}
                      onChange={(e) => setManual({ ...manual, startTime: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="m-end" className="text-sm font-medium text-foreground">Jam Selesai</label>
                    <Input
                      id="m-end"
                      type="time"
                      value={manual.endTime}
                      onChange={(e) => setManual({ ...manual, endTime: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {([
                  ['viewers', 'Viewers'],
                  ['gmv', 'GMV (Rp)'],
                  ['commission', 'Komisi (Rp)'],
                  ['closings', 'Closing'],
                ] as const).map(([key, label]) => (
                  <div className="space-y-1.5" key={key}>
                    <label htmlFor={`m-${key}`} className="text-sm font-medium text-foreground">{label}</label>
                    <Input
                      id={`m-${key}`}
                      type="text"
                      inputMode="numeric"
                      value={manual[key]}
                      onChange={(e) => setManual({ ...manual, [key]: e.target.value })}
                      placeholder="0"
                    />
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="m-note" className="text-sm font-medium text-foreground">Catatan (opsional)</label>
                <Input
                  id="m-note"
                  type="text"
                  value={manual.note}
                  onChange={(e) => setManual({ ...manual, note: e.target.value })}
                  placeholder="Mis. app host error, input manual oleh admin"
                />
              </div>

              <label className="flex items-center gap-2 text-sm font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={manual.verified}
                  onChange={(e) => setManual({ ...manual, verified: e.target.checked })}
                  className="h-4 w-4 rounded border-input text-primary focus:ring-ring"
                />
                <span>Tandai langsung terverifikasi</span>
              </label>

              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={() => setShowManual(false)}>
                  Batal
                </Button>
                <Button type="button" onClick={handleManualSubmit}>
                  Simpan Sesi Manual
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

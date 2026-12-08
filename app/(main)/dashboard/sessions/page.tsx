"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Home, ChevronRight, CheckCircle2, AlertCircle, X, Plus } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useMonth } from '@/components/providers/MonthProvider';
import { verifySessions, adminUpdateSession, createManualSession, getHosts, getStudios } from '@/lib/api-service';
import { jakartaDate, jakartaMonth, hhmm } from '@/lib/time';
import { parseCount } from '@/lib/validate';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSessions } from '@/features/sessions/hooks/useSessions';
import { SessionTable } from '@/features/sessions/components/SessionTable';
import { SlotBoard,type SlotBoardStudio } from '@/features/sessions/components/SlotBoard';
import {SessionWorkChoice} from '@/components/SessionWorkChoice';
import {choiceForRange,suggestedChoiceRange,validChoiceSlot} from '@/lib/session-work-plan';
import {slotMinute} from '@/lib/session-correction-form';
import {SessionCorrectionDialog} from '@/components/SessionCorrectionDialog';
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
  const params = useSearchParams();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editTarget, setEditTarget] = useState<Session | null>(null);
  const [correctionTarget,setCorrectionTarget]=useState<Session|null>(null);
  const [editData, setEditData] = useState({
    viewers: '',
    note: '',
    verified: false,
  });
  const { month: filterMonth } = useMonth();
  const [showManual, setShowManual] = useState(false);
  const [hosts, setHosts] = useState<Array<{ id: string; name: string }>>([]);
  const [studios, setStudios] = useState<SlotBoardStudio[]>([]);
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
    note: '',
  });
  const [manualChoice,setManualChoice]=useState('');
  const manualChoices=studios.find(s=>s.id===manual.studioId)?.workChoicesByDate?.[manual.date]??[];
  const manualSelected=manualChoices.find(c=>c.key===manualChoice)??(!manualChoice&&manual.startTime&&manual.endTime?choiceForRange(manualChoices,slotMinute(manual.startTime),slotMinute(manual.endTime)):undefined);
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [search, setSearch] = useState('');
  const [filterStudio, setFilterStudio] = useState(params.get('studioId') || '');
  const [filterHost, setFilterHost] = useState(params.get('hostId') || '');
  useEffect(()=>{setFilterStudio(params.get('studioId')||'');setFilterHost(params.get('hostId')||'');if(params.get('status')==='unverified')setFilterStatus('unverified');},[params]);
  const [filterKind, setFilterKind] = useState('all');
  const [verifying, setVerifying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { sessions, loading, error: fetchError, refetch,replaceSession } = useSessions({ month: filterMonth });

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
    if ((user?.role !== 'admin')) return;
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
    getStudios(true,filterMonth)
      .then((res) => {
        if (res.ok) {
          setStudios(
            (res.studios || []).map((s: any) => ({
              id: s.id,
              name: s.name,
              openHour: Number(s.openHour ?? 6),
              closeHour: Number(s.closeHour ?? 22),
              dates24h: s.dates24h || [],
              dailyOperations:s.dailyOperations??[],
              workChoicesByDate:s.workChoicesByDate??{},config:s.config,campaigns:s.campaigns??[],allowedHostIds:s.allowedHostIds??null,
              active: Boolean(s.active),
            })),
          );
        }
      })
      .catch(() => {});
  }, [user,filterMonth]);

  useEffect(() => {
    const start = `${filterMonth}-01`;
    const end = monthEnd(filterMonth);
    setSelectedIds(new Set());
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
    const start=slotMinute(manual.startTime),end=slotMinute(manual.endTime);
    if(start===null||end===null||!manualSelected||!validChoiceSlot(manualSelected,start,end)){setError("Pilih opsi jam kerja dan jam sesi yang sesuai.");return}
    if (manual.endTime <= manual.startTime) {
      setError('Jam selesai harus lebih besar dari jam mulai.');
      return;
    }
    const viewers = parseCount(manual.viewers);
    if (viewers === null) { setError('Isi viewers dengan bilangan bulat non-negatif.'); return; }
    if (saving) return;
    setSaving(true);
    const res = await createManualSession({
      hostId: manual.hostId,
      studioId: manual.studioId,
      date: manual.date,
      startTime: manual.startTime,
      endTime: manual.endTime,
      workChoice:manualSelected.key,
      viewers,
      note: manual.note || undefined,
    });
    setSaving(false);
    if (res.ok) {
      setSuccess('Sesi manual berhasil disimpan.');
      setShowManual(false);
      setBoardDate(manual.date);
      setManualChoice("");
      setManual({
        hostId: '',
        studioId: '',
        date: jakartaDate(),
        startTime: '',
        endTime: '',
        viewers: '',
        note: '',
      });
      await refetch();
    } else {
      setError(res.err);
    }
  };

  const filteredSessions = sessions.filter((s) => {
    if (filterStatus === "unverified" ? !(s.status === "selesai" && !s.coverOf && !s.verified) : filterStatus && s.status !== filterStatus) return false;
    if (filterStudio && s.studioId !== filterStudio) return false;
    if (filterHost && s.hostId !== filterHost) return false;
    if (filterKind !== "all" && (filterKind === "backup") !== !!s.coverOf) return false;
    if (!([s.hostName,s.studioName,s.date].join(" ").toLowerCase().includes(search.trim().toLowerCase()))) return false;
    return true;
  });

  const sessionsPager = usePagination(filteredSessions, 10);
  const eligible = filteredSessions.filter(s => s.status==='selesai' && !s.coverOf && !s.verified);
  const selectedEligible = eligible.filter(s => selectedIds.has(s.id));
  useEffect(() => { sessionsPager.setPage(1); setSelectedIds(new Set()); }, [filterMonth, filterStatus, filterStudio, filterHost, filterKind, search]);

  const handleVerifySelected = async () => {
    if (verifying || !selectedEligible.length || loading) return;
    setVerifying(true); setError(null);
    const res = await verifySessions(selectedEligible.map(s=>s.id));
    setVerifying(false);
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
      note: session.note || '',
      verified: session.verified,
    });
    setError(null);
    setEditTarget(session);
  };

  const handleUpdate = async () => {
    if (!editTarget) return;
    setError(null);
    setSuccess(null);
    const viewers = parseCount(editData.viewers);
    if (viewers === null) {
      setError('Isi viewers dengan bilangan bulat non-negatif.');
      return;
    }
    const data = {
      viewers,
      note: editData.note || undefined,
      verified: editData.verified,
    };
    if (saving) return;
    setSaving(true);
    const res = await adminUpdateSession(editTarget.id, data);
    setSaving(false);
    if (res.ok) {
      setSuccess('Sesi berhasil diperbarui.');
      setEditTarget(null);
      await refetch();
    } else {
      setError(res.err);
    }
  };

  return (
    <div className="admin-page-stack space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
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
            <option value="unverified">Belum diverifikasi</option>
          </select>
          <Button type="button" onClick={() => {setManualChoice("");setManual({hostId:"",studioId:"",date:jakartaDate().startsWith(filterMonth)?jakartaDate():filterMonth+"-01",startTime:"",endTime:"",viewers:"",note:""});setError(null);setShowManual(true);}}>
            <Plus className="mr-1.5 h-4 w-4" />
            Input Sesi Manual
          </Button>
          {selectedEligible.length > 0 && (
            <Button type="button" onClick={handleVerifySelected} disabled={verifying || loading}>
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              Verifikasi ({selectedEligible.length})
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

      <div className="admin-metric-grid grid gap-3">
        {[{label:'Semua sesi',v:sessions.length,filter:''},{label:'Sedang live',v:sessions.filter(s=>s.status==='berjalan').length,filter:'berjalan'},{label:'Menunggu hasil',v:sessions.filter(s=>s.status==='menunggu_hasil').length,filter:'menunggu_hasil'},{label:'Belum diverifikasi',v:sessions.filter(s=>s.status==='selesai'&&!s.coverOf&&!s.verified).length,filter:'unverified'}].map(m=><button key={m.label} type="button" aria-pressed={filterStatus===m.filter} onClick={()=>{setFilterStatus(m.filter);document.getElementById('session-list')?.scrollIntoView({block:'start'});}} className={'rounded-xl border bg-card p-4 text-left transition-colors hover:bg-accent '+(filterStatus===m.filter?'border-signal':'border-border')}><p className="text-xs text-muted-foreground">{m.label}</p><p className="mt-2 font-mono text-xl font-semibold">{loading?'--':m.v}</p></button>)}
      </div>
      <SlotBoard
        sessions={sessions}
        studios={studios.filter(s=>s.active || sessions.some(x=>x.studioId===s.id))}
        month={filterMonth}
        from={boardFrom}
        to={boardTo}
        date={boardDate}
        onFromChange={setBoardFrom}
        onToChange={setBoardTo}
        onDateChange={setBoardDate}
        onEditSession={setCorrectionTarget}
        onAddSession={(studioId,date,start,end,flexible)=>{const options=studios.find(s=>s.id===studioId)?.workChoicesByDate?.[date]??[];setManualChoice(choiceForRange(options,start,end,flexible)?.key??"");setManual({hostId:"",studioId,date,startTime:hhmm(start),endTime:hhmm(end),viewers:"",note:""});setError(null);setShowManual(true)}}
      />

      <Card id="session-list" className="scroll-mt-32">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Daftar sesi periode {filterMonth}</CardTitle>
          <Badge variant="secondary">{filteredSessions.length} sesi</Badge>
        </CardHeader>
        <CardContent className="p-0">
          <div className="flex flex-wrap items-center gap-2 border-b border-border p-4"><Input aria-label="Cari sesi" placeholder="Cari host, studio, tanggal" value={search} onChange={e=>setSearch(e.target.value)} className="w-full sm:w-64"/><select aria-label="Filter studio" value={filterStudio} onChange={e=>setFilterStudio(e.target.value)} className="h-10 rounded-lg border border-input bg-background px-3 text-sm"><option value="">Semua studio</option>{studios.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><select aria-label="Filter host" value={filterHost} onChange={e=>setFilterHost(e.target.value)} className="h-10 rounded-lg border border-input bg-background px-3 text-sm"><option value="">Semua host</option>{[...new Map([...hosts.map(h=>[h.id,h.name] as const),...sessions.map(s=>[s.hostId,s.hostName] as const),...(filterHost&&!hosts.some(h=>h.id===filterHost)&&!sessions.some(s=>s.hostId===filterHost)?[[filterHost,"Host terpilih"] as const]:[])]).entries()].map(([id,name])=><option key={id} value={id}>{name}</option>)}</select><select aria-label="Jenis sesi" value={filterKind} onChange={e=>setFilterKind(e.target.value)} className="h-10 rounded-lg border border-input bg-background px-3 text-sm"><option value="all">Semua jenis</option><option value="main">Utama</option><option value="backup">Backup</option></select><Button variant="outline" size="sm" onClick={()=>{setSearch("");setFilterStudio("");setFilterHost("");setFilterKind("all");setFilterStatus("");}}>Reset</Button></div>
          <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-xs text-muted-foreground"><span>{selectedEligible.length} sesi dipilih untuk verifikasi</span><Button size="sm" variant="outline" disabled={!eligible.length||loading} onClick={()=>setSelectedIds(new Set(eligible.map(s=>s.id)))}>Pilih semua yang belum diverifikasi ({eligible.length})</Button>{selectedEligible.length>0&&<Button variant="outline" size="sm" onClick={()=>setSelectedIds(new Set())}>Batal pilih</Button>}{selectedEligible.length>0&&<Button size="sm" disabled={verifying||loading} onClick={handleVerifySelected}>Verifikasi ({selectedEligible.length})</Button>}</div>
          <div className="overflow-x-auto">
            <SessionTable
              sessions={sessionsPager.pagedItems}
              loading={loading}
              showCheckbox={true}
              selectedIds={new Set(selectedEligible.map(s=>s.id))}
              onToggleSelect={(id) => {
                const next = new Set(selectedIds);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                setSelectedIds(next);
              }}
              onSelectAll={(checked) => {
                setSelectedIds(prev=>{const next=new Set(prev);for(const s of sessionsPager.pagedItems.filter(s=>s.status==="selesai"&&!s.coverOf&&!s.verified)){if(checked)next.add(s.id);else next.delete(s.id);}return next;});
              }}
              onEdit={setCorrectionTarget}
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

      {correctionTarget&&<SessionCorrectionDialog key={correctionTarget.id} session={correctionTarget} hosts={hosts} studios={studios} onClose={()=>setCorrectionTarget(null)} onSaved={async(updated)=>{replaceSession(updated);setSuccess("Sesi berhasil disimpan: "+updated.hostName+" · "+hhmm(updated.slotStart)+"–"+hhmm(updated.slotEnd));setSelectedIds(new Set());await refetch()}} onResultEdit={()=>{openEdit(correctionTarget);setCorrectionTarget(null)}}/>}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
          <Card className="w-full max-w-lg shadow-2xl">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <div><CardTitle>Koreksi Hasil Sesi</CardTitle><p className="mt-1 text-xs text-muted-foreground">{editTarget.hostName} / {editTarget.studioName} / {editTarget.date} / {hhmm(editTarget.slotStart)} - {hhmm(editTarget.slotEnd)}</p></div>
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
              {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
              <p className="text-xs text-muted-foreground">Jam dalam WIB (HH:MM), 24:00 untuk akhir tengah malam. Pilihan hanya berlaku pada sesi manual ini.</p>
              <Input label="Viewers" id="e-viewers" type="text" inputMode="numeric" value={editData.viewers} onChange={e=>setEditData({...editData,viewers:e.target.value})}/>
              <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                <p>Hasil dari Excel (tidak dapat diedit manual)</p>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">{([['GMV',editTarget.gmv],['Komisi',editTarget.commission],['Closing',editTarget.closings]] as const).map(([label,value])=><div key={label}><span>{label}</span><strong className="block break-words text-sm text-foreground">{value===null?'Belum tersedia':(label==='Closing'?'':'Rp ')+value.toLocaleString('id-ID')}</strong></div>)}</div>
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
                <Button type="button" onClick={handleUpdate} disabled={saving}>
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
              {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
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
                    onChange={(e) => {setManualChoice("");setManual({...manual,studioId:e.target.value,startTime:"",endTime:""})}}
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
                    onChange={(e) => {setManualChoice("");setManual({...manual,date:e.target.value,startTime:"",endTime:""})}}
                  />
                </div>
                <div className="sm:col-span-2"><SessionWorkChoice id="manual-work-choice" choices={manualChoices} value={manualSelected?.key??""} disabled={saving||!manual.studioId} onChange={key=>{setManualChoice(key);const c=manualChoices.find(x=>x.key===key);if(c){const range=suggestedChoiceRange(c,slotMinute(manual.startTime),slotMinute(manual.endTime));setManual(m=>({...m,startTime:hhmm(range.start),endTime:hhmm(range.end)}))}}}/></div>
                <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                  <div className="space-y-1.5">
                    <label htmlFor="m-start" className="text-sm font-medium text-foreground">Jam Mulai</label>
                    <Input
                      id="m-start"
                      type="text" maxLength={5} placeholder="08:00"
                      value={manual.startTime}
                      onChange={(e) => setManual({ ...manual, startTime: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="m-end" className="text-sm font-medium text-foreground">Jam Selesai</label>
                    <Input
                      id="m-end"
                      type="text" maxLength={5} placeholder="09:00 atau 24:00"
                      value={manual.endTime}
                      onChange={(e) => setManual({ ...manual, endTime: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <Input label="Viewers" id="m-viewers" type="text" inputMode="numeric" value={manual.viewers} onChange={e=>setManual({...manual,viewers:e.target.value})} placeholder="0"/>
              <p className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">GMV, komisi dan closing diisi otomatis setelah import Excel dan pencocokan order. Sesi baru belum terverifikasi.</p>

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

              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={() => setShowManual(false)}>
                  Batal
                </Button>
                <Button type="button" onClick={handleManualSubmit} disabled={saving}>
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

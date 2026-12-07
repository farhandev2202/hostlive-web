"use client";

import { useState, useEffect, useCallback, useRef } from 'react';
import {HostWorkOptions,type HostWorkMode} from '@/components/HostWorkOptions';
import {StudioDialog} from '@/components/StudioDialog';
import type {WorkOption} from '@/lib/studio-work-options';
import Link from 'next/link';
import { useAuth } from '@/components/providers/AuthProvider';
import {
  getSessions,
  fetchApi,
  getStudios,
  getTargets,
  startSession,
  startCover,
  stopSession,
  finishSession,
} from '@/lib/api-service';
import { useRouter } from 'next/navigation';
import { jakartaDate, jakartaMonth, jakartaMinutes, hhmm, slotsFor, slotStartable, fmtDuration } from '@/lib/time';
import { parseCount } from '@/lib/validate';
import {
  Home,
  ChevronRight,
  Radio,
  StopCircle,
  Edit3,
  Shuffle,
  CheckCircle2,
  Info,
  AlertCircle,
  AlertTriangle,
  X,
  Clock,
  Target as TargetIcon,
  CalendarCheck,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface Session {
  id: string;
  hostId: string;
  hostName: string;
  studioId: string;
  studioName: string;
  date: string;
  slotStart: number;
  slotEnd: number;
  flexible?:boolean;
  startedAt: number;
  endedAt: number | null;
  status: 'berjalan' | 'menunggu_hasil' | 'selesai';
  coverOf: string | null;
  coversHostName: string | null;
  viewers: number | null;
  gmv: number | null;
  commission: number | null;
  closings: number | null;
  verified?: boolean;
}

interface Studio {
  id: string;
  name: string;
  openHour: number;
  closeHour: number;
  dates24h: string[];
  allowedHostIds: string[] | null;
  active: boolean;
}

interface TargetData {
  hostId: string;
  month: string;
  targetGmv: number;
  targetSessions: number;
}

export default function HostPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [taken,setTaken]=useState<{date:string;slots:{studioId:string;start:number;end:number}[];plans:{studioId:string;start:number;end:number;assigned:boolean;flexible:boolean;notBefore:number}[];backupStudioIds:string[];workModes:HostWorkMode[]}|null>(null);
  const [openSessions, setOpenSessions] = useState<Session[]>([]);
  const [studios, setStudios] = useState<Studio[]>([]);
  const [myTarget, setMyTarget] = useState<TargetData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedStudio, setSelectedStudio] = useState('');
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const [finishViewers, setFinishViewers] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const actionRef=useRef(false);
  const [actionBusy,setActionBusy]=useState(false);
  const [confirmAction,setConfirmAction]=useState<{kind:'start'|'cover'|'stop'|'work';slot?:number;end?:number;id?:string;label:string;workKey?:string;optionId?:string;date?:string}|null>(null);
  const fetchRef=useRef(0);

  const fetchData = useCallback(async () => {
    const request=++fetchRef.current;
    try {
      const month = jakartaMonth();
      const [sessionsRes, studiosRes, openRes, targetsRes, slotsRes] = await Promise.all([
        getSessions('own', month),
        getStudios(false),
        getSessions('open'),
        getTargets(month),
        fetchApi<{date:string;slots:{studioId:string;start:number;end:number}[];plans:{studioId:string;start:number;end:number;assigned:boolean;flexible:boolean;notBefore:number}[];backupStudioIds:string[];workModes:HostWorkMode[]}>("/api/sessions?scope=slots"),
      ]);

      if(request!==fetchRef.current)return;
      if(!sessionsRes.ok||!studiosRes.ok||!openRes.ok||!targetsRes.ok||!slotsRes.ok){setError('Gagal memperbarui data live. Muat ulang.');return;}
      if(slotsRes.ok)setTaken({date:slotsRes.date,slots:slotsRes.slots,plans:slotsRes.plans,backupStudioIds:slotsRes.backupStudioIds,workModes:slotsRes.workModes??[]});
      setSessions(sessionsRes.sessions as Session[]);

      setStudios(studiosRes.studios as Studio[]);

      setOpenSessions(openRes.sessions as Session[]);
      if (targetsRes.ok && Array.isArray(targetsRes.targets)) {
        const found = (targetsRes.targets as TargetData[]).find((t) => !user || t.hostId === user.id);
        setMyTarget(found || null);
      }
    } catch {
      setError('Gagal memuat data.');
    } finally {
      if(request===fetchRef.current)setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
      return;
    }
    if (user) {
      fetchData();
      const interval = setInterval(fetchData, 10000);
      return () => clearInterval(interval);
    }
  }, [user, authLoading, router, fetchData]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const myActiveSession = openSessions.find(
    (s) => s.hostId === user?.id && (s.status === 'berjalan' || s.status === 'menunggu_hasil'),
  );

  const myBackup = myActiveSession
    ? openSessions.find((s) => s.coverOf === myActiveSession.id && s.status === 'berjalan')
    : undefined;

  const coveredIds = new Set(
    openSessions
      .filter((s) => s.coverOf && s.status === 'berjalan')
      .map((s) => s.coverOf as string),
  );

  const liveTargets = openSessions.filter(
    (s) =>
      s.status === 'berjalan' &&
      !s.coverOf &&
      s.hostId !== user?.id &&
      !coveredIds.has(s.id) && !!taken?.backupStudioIds.includes(s.studioId),
  );

  const runAction=async(task:()=>Promise<void>)=>{
    if(actionRef.current)return;
    actionRef.current=true;setActionBusy(true);setError(null);
    try{await task();}catch{setError('Gagal menjalankan tindakan. Coba lagi.');}
    finally{actionRef.current=false;setActionBusy(false);}
  };
  const handleStartSession=(slot:number)=>{
    if(!selectedStudio||actionRef.current)return;
    const plan=slots.find(p=>p.start===slot);if(!plan)return;
    setConfirmAction({kind:'start',slot,end:plan.end,id:selectedStudio,workKey:selectedWorkMode?.key,label:'Mulai live di '+(selectedStudioData?.name||'studio')+' / '+(plan.flexible?'Sesi fleksibel hingga '+hhmm(plan.end):hhmm(slot)+'–'+hhmm(plan.end))+' WIB?'});
  };
  const handleStartCover=(id:string)=>{
    if(actionRef.current)return;
    const target=liveTargets.find(s=>s.id===id);
    if(!target)return;
    setConfirmAction({kind:'cover',id,label:'Backup sesi '+target.hostName+' di '+target.studioName+'?'});
  };
  const handleStopSession=()=>{
    if(!myActiveSession||actionRef.current)return;
    setConfirmAction({kind:'stop',id:myActiveSession.id,label:'Akhiri sesi '+myActiveSession.studioName+' sekarang?'});
  };
  const confirmLive=async()=>{
    const action=confirmAction;if(!action||actionRef.current)return;
    setConfirmAction(null);
    await runAction(async()=>{
      const res=action.kind==='start'?await startSession(action.id!,action.slot!,action.end,action.workKey):action.kind==='work'?await fetchApi('/api/studio-work-options',{method:'POST',body:JSON.stringify({studioId:action.id,optionId:action.optionId,date:action.date,expectedKey:action.workKey})}):action.kind==='cover'?await startCover(action.id!):await stopSession(action.id!);
      if(res.ok)await fetchData();else setError(res.err);
    });
  };
  const handleFinishSession=async()=>{
    if(!myActiveSession||actionRef.current)return;
    const viewers=parseCount(finishViewers);
    if(viewers===null){setFinishError('Isi jumlah viewers dengan benar.');return;}
    setFinishError(null);
    await runAction(async()=>{
      const res=await finishSession(myActiveSession.id,{viewers});
      if(res.ok){setShowFinishModal(false);setFinishViewers('');await fetchData();}else setFinishError(res.err);
    });
  };

  const availableStudios = studios.filter(
    (s) => s.allowedHostIds === null || (user ? s.allowedHostIds.includes(user.id) : true),
  );
  const selectedStudioData = availableStudios.find((s) => s.id === selectedStudio);
  const selectedWorkMode=taken?.workModes?.find(m=>m.studioId===selectedStudio);
  const handleWorkSelect=(option:WorkOption)=>{if(!selectedWorkMode||!taken||actionRef.current)return;setConfirmAction({kind:'work',id:selectedStudio,optionId:option.id,date:taken.date,workKey:selectedWorkMode.key,label:'Gunakan '+option.name+' untuk '+selectedStudioData?.name+' hari ini? Semua host studio akan mengikuti aturan ini.'})};
  const today = jakartaDate();
  const currentMonth = jakartaMonth();
  const nowMin = jakartaMinutes();
  const slots=selectedStudioData&&taken?.date===today?taken.plans.filter(p=>p.studioId===selectedStudio&&p.end>nowMin):[];

  // Real-time studio occupancy check
  const studioActiveSession = selectedStudio
    ? openSessions.find((s) => s.studioId === selectedStudio && s.status === 'berjalan')
    : undefined;

  const activeDuration = myActiveSession
    ? myActiveSession.status === 'menunggu_hasil' && myActiveSession.endedAt
      ? now - myActiveSession.endedAt
      : now - myActiveSession.startedAt
    : 0;

  // Countdown to slotEnd (in minutes) & overtime check
  const slotEndAt=myActiveSession?Date.parse(myActiveSession.date+'T00:00:00+07:00')+myActiveSession.slotEnd*60000:0;
  const diffFromSlotEnd=myActiveSession&&myActiveSession.status==='berjalan'?(now-slotEndAt)/60000:null;
  const durationClock=(ms:number)=>{const sec=Math.max(0,Math.floor(ms/1000));return [Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(v=>String(v).padStart(2,'0')).join(':')};
  const isOvertime = diffFromSlotEnd !== null && diffFromSlotEnd >= 0;
  const overtimeMin = isOvertime && diffFromSlotEnd !== null ? Math.floor(diffFromSlotEnd) : 0;
  const remainingSlotMin =
    diffFromSlotEnd !== null && diffFromSlotEnd < 0 ? Math.ceil(Math.abs(diffFromSlotEnd)) : null;
  const isNearSlotEnd = remainingSlotMin !== null && remainingSlotMin > 0 && remainingSlotMin <= 5;

  // Today's completed sessions for this host
  const todayCompletedSessions = sessions.filter(
    (s) => s.date === today && s.status === 'selesai',
  );

  // Monthly progress
  const monthCompletedMain = sessions.filter(
    (s) => s.date.startsWith(currentMonth) && s.status === 'selesai' && !s.coverOf,
  );
  const monthGmv = monthCompletedMain.reduce((sum, s) => sum + (s.gmv || 0), 0);
  const monthSessionCount = monthCompletedMain.length;

  const fmtWibTime = (ts: number | null | undefined, withSec = false) => {
    if (!ts) return '--:--';
    const d = new Date(ts + 7 * 3600000);
    const h = String(d.getUTCHours()).padStart(2, '0');
    const m = String(d.getUTCMinutes()).padStart(2, '0');
    if (!withSec) return `${h}:${m}`;
    const sec = String(d.getUTCSeconds()).padStart(2, '0');
    return `${h}:${m}:${sec}`;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          <Link href="/host" aria-label="Beranda" className="-m-1 rounded p-1 hover:text-foreground">
            <Home className="h-3.5 w-3.5" />
          </Link>
          <span className="text-muted-foreground/50">/</span>
          <span>Sesi Live</span>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-foreground">Sesi Live</h1>
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            {liveTargets.length} sesi bisa dibackup
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          Mulai sesi live di studio, atau backup sesi host lain yang sedang berjalan.
        </p>
      </div>

      {error && (
        <div
          className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          role="alert"
          aria-live="polite"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="rounded p-1 hover:bg-destructive/15"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16" role="status">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {/* Active Session or Start Session */}
            {myActiveSession ? (
              <Card className="overflow-hidden border-l-2 border-l-signal">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                      <span className="relative flex h-1.5 w-1.5">
                        <span className="absolute inline-flex h-full w-full animate-live-pulse rounded-full bg-signal" />
                        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-signal" />
                      </span>
                      Sesi Anda Saat Ini
                    </CardTitle>
                    <Badge variant={myActiveSession.status === 'berjalan' ? 'success' : 'warning'}>
                      {myActiveSession.status === 'berjalan' ? 'Berjalan' : 'Menunggu Hasil'}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {isOvertime && (
                    <div className="flex items-center gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive" role="alert">
                      <AlertTriangle className="h-4 w-4 shrink-0 animate-pulse" />
                      <span>
                        <strong>Overtime!</strong> Waktu slot sudah habis{' '}
                        {overtimeMin > 0 ? (
                          <strong>(+{overtimeMin} menit lewat)</strong>
                        ) : (
                          <strong>(batas waktu berakhir)</strong>
                        )}
                        . Segera klik Stop Sesi agar studio dapat digunakan shift berikutnya.
                      </span>
                    </div>
                  )}

                  {isNearSlotEnd && (
                    <div className="flex items-center gap-2.5 rounded-lg border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-sm text-warning" role="alert">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>
                        <strong>Perhatian!</strong> Sisa waktu slot tinggal <strong>{remainingSlotMin} menit</strong> lagi. Segera bersiap menutup sesi.
                      </span>
                    </div>
                  )}

                  <div className="rounded-xl border border-border bg-muted/30 p-4 text-center"><p className="text-xs text-muted-foreground">{myActiveSession.status==='berjalan'?'Durasi live':'Durasi sejak berhenti'}</p><p className="mt-1 font-mono text-3xl font-semibold tabular-nums">{durationClock(activeDuration)}</p>{myActiveSession.status==='berjalan'&&<p className="mt-1 text-xs text-muted-foreground">{now<slotEndAt?(myActiveSession.flexible?'Sampai jam tutup ':'Sisa slot ')+durationClock(slotEndAt-now):'Overtime '+durationClock(now-slotEndAt)}</p>}</div>
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-2">
                      <h3 className="text-2xl font-semibold leading-tight tracking-tight text-foreground">{myActiveSession.studioName}</h3>
                      <div className="flex items-baseline gap-2 font-mono text-sm tabular-nums text-foreground">
                        <span>{hhmm(myActiveSession.slotStart)}</span>
                        <span className="text-muted-foreground">–</span>
                        <span>{hhmm(myActiveSession.slotEnd)}</span>
                        <span className="font-sans text-[10px] uppercase tracking-[0.12em] text-muted-foreground">WIB</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Mulai{' '}
                        <span className="font-mono font-medium text-foreground">
                          {fmtWibTime(myActiveSession.startedAt, true)} WIB
                        </span>
                        {myActiveSession.endedAt && (
                          <>
                            {' '}· Berhenti{' '}
                            <span className="font-mono font-medium text-foreground">
                              {fmtWibTime(myActiveSession.endedAt, true)} WIB
                            </span>
                          </>
                        )}
                      </p>
                      {myActiveSession.coverOf && (
                        <p className="text-xs text-muted-foreground">
                          Backup untuk <span className="font-semibold text-foreground">{myActiveSession.coversHostName}</span>
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 text-sm font-medium text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <Clock className="h-4 w-4 text-primary" />
                          <span className="font-mono">
                            {myActiveSession.status === 'berjalan'
                              ? `Durasi ${fmtDuration(activeDuration)}`
                              : `Berakhir ${fmtDuration(activeDuration)} lalu`}
                          </span>
                        </span>
                        {remainingSlotMin !== null && (
                          <Badge variant={isNearSlotEnd ? 'warning' : 'secondary'} className="font-mono">
                            Sisa slot: {remainingSlotMin}m
                          </Badge>
                        )}
                        {isOvertime && (
                          <Badge variant="destructive" className="font-mono">
                            Overtime +{overtimeMin}m
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0">
                      {myActiveSession.status === 'berjalan' && (
                        <Button
                          variant="destructive"
                          size="lg"
                          onClick={handleStopSession}
                          disabled={!!myBackup||actionBusy}
                          className="w-full sm:w-auto"
                        >
                          <StopCircle className="mr-2 h-4 w-4" />
                          Stop Sesi
                        </Button>
                      )}
                      {myActiveSession.status === 'menunggu_hasil' && (
                        <Button
                          size="lg"
                          onClick={() => {
                            setFinishError(null);
                            setShowFinishModal(true);
                          }}
                          className="w-full sm:w-auto"
                        >
                          <Edit3 className="mr-2 h-4 w-4" />
                          Isi Hasil
                        </Button>
                      )}
                    </div>
                  </div>

                  {myBackup && (
                    <div className="flex items-center gap-2.5 rounded-lg border border-info/30 bg-info/10 px-3.5 py-2.5 text-sm text-info" role="status">
                      <Info className="h-4 w-4 shrink-0" />
                      <span>
                        Sesi ini sedang dibackup oleh <strong>{myBackup.hostName}</strong>.
                      </span>
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardHeader className="border-b border-border pb-3">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Slot hari ini</span>
                  <CardTitle className="mt-1.5 text-base">Mulai sesi live</CardTitle>
                  <CardDescription>Pilih studio dan mulai live.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 pt-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="s-studio" className="text-[13px] font-medium text-foreground">
                        Pilih studio
                      </label>
                      {selectedStudio && (
                        studioActiveSession ? (
                          <Badge variant="destructive">
                            Dipakai {studioActiveSession.hostName}
                          </Badge>
                        ) : (
                          <Badge variant="success">Tersedia</Badge>
                        )
                      )}
                    </div>
                    <select
                      id="s-studio"
                      value={selectedStudio}
                      onChange={(e) => setSelectedStudio(e.target.value)}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      <option value="">-- Pilih Studio --</option>
                      {availableStudios.map((studio) => (
                        <option key={studio.id} value={studio.id}>
                          {studio.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedWorkMode&&taken?.date===today&&<HostWorkOptions mode={selectedWorkMode} hostId={user?.id??""} busy={actionBusy||!!confirmAction} blocked={openSessions.some(s=>s.studioId===selectedStudio&&(s.status==='berjalan'||s.status==='menunggu_hasil'))} onSelect={handleWorkSelect}/>}
                  {selectedStudio && (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-sm font-medium text-foreground" id="slot-label">
                          Mulai live
                        </span>
                        {!selectedWorkMode&&<span className="text-xs text-muted-foreground">Pilih slot yang siap</span>}
                      </div>
                      {slots.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                          Tidak ada slot tersisa untuk hari ini.
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                          {slots.map((plan) => {
                            const slot=plan.start;
                            const used=taken?.date===today&&taken.slots.some(x=>x.studioId===selectedStudio&&x.start<plan.end&&x.end>slot);
                            const startable = nowMin>=Math.max(slot-10,plan.notBefore)&&nowMin<plan.end&&plan.assigned&&!used&&taken?.date===today;
                            return (
                              <button
                                key={slot}
                                type="button"
                                onClick={() => handleStartSession(slot)}
                                disabled={!startable||actionBusy||!!studioActiveSession}
                                title={studioActiveSession?'Studio sedang digunakan':startable ? `Mulai ${hhmm(slot)}` : 'Belum waktunya / sudah lewat'}
                                className={cn(
                                  'flex min-h-10 items-center justify-center rounded-[4px] border font-mono text-xs tabular-nums transition-colors',plan.flexible?'col-span-full min-h-12':'',
                                  startable
                                    ? 'border-success/70 bg-success/5 text-foreground hover:bg-success/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                                    : 'cursor-not-allowed border-dashed border-border text-muted-foreground',
                                )}
                              >
                                <span className="flex flex-col items-center"><span>{plan.flexible?'Mulai live hingga '+hhmm(plan.end):hhmm(slot)+'–'+hhmm(plan.end)}</span><span className="text-[9px]">{used?'Terisi':!plan.assigned?'Host lain':studioActiveSession?'Dipakai':startable?'Siap':'Nanti'}</span></span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Other Live Sessions (Backup Targets) */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Sesi Live Lain</CardTitle>
                  <CardDescription>Daftar sesi aktif yang dapat Anda backup.</CardDescription>
                </div>
                <Badge variant="secondary">{liveTargets.length} tersedia</Badge>
              </CardHeader>
              <CardContent className="p-0">
                {liveTargets.length === 0 ? (
                  <div className="px-6 py-8 text-center text-sm text-muted-foreground">
                    Tidak ada sesi live yang bisa dibackup saat ini.
                  </div>
                ) : (
                  <>
                    {/* Mobile Cards */}
                    <div className="divide-y divide-border md:hidden">
                      {liveTargets.map((s) => (
                        <div key={s.id} className="flex items-center justify-between gap-3 px-4 py-3.5">
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-foreground">{s.hostName}</div>
                            <div className="text-xs text-muted-foreground">
                              {s.studioName} · <span className="font-mono">{hhmm(s.slotStart)} - {hhmm(s.slotEnd)}</span>
                            </div>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleStartCover(s.id)}
                            disabled={!!myActiveSession||actionBusy}
                            className="shrink-0"
                          >
                            <Shuffle className="mr-1.5 h-3.5 w-3.5" />
                            Backup
                          </Button>
                        </div>
                      ))}
                    </div>

                    {/* Tablet / Desktop Table */}
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full text-left text-sm">
                        <thead className="border-y border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
                          <tr>
                            <th className="px-6 py-3">Host</th>
                            <th className="px-6 py-3">Studio</th>
                            <th className="px-6 py-3">Slot</th>
                            <th className="px-6 py-3 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {liveTargets.map((s) => (
                            <tr key={s.id} className="transition-colors hover:bg-muted/30">
                              <td className="px-6 py-3.5 font-medium text-foreground">{s.hostName}</td>
                              <td className="px-6 py-3.5 text-muted-foreground">{s.studioName}</td>
                              <td className="px-6 py-3.5 font-mono text-muted-foreground">
                                {hhmm(s.slotStart)} - {hhmm(s.slotEnd)}
                              </td>
                              <td className="px-6 py-3.5 text-right">
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => handleStartCover(s.id)}
                                  disabled={!!myActiveSession||actionBusy}
                                  title={myActiveSession ? 'Selesaikan sesi Anda dulu' : 'Backup sesi ini'}
                                >
                                  <Shuffle className="mr-1.5 h-3.5 w-3.5" />
                                  Backup
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* Today's Completed Sessions */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div className="flex items-center gap-2">
                  <CalendarCheck className="h-4 w-4 text-primary" />
                  <CardTitle>Sesi Selesai Hari Ini</CardTitle>
                </div>
                <Badge variant="secondary">{todayCompletedSessions.length} sesi</Badge>
              </CardHeader>
              <CardContent className="p-0">
                {todayCompletedSessions.length === 0 ? (
                  <div className="px-6 py-6 text-center text-sm text-muted-foreground">
                    Belum ada sesi yang selesai hari ini.
                  </div>
                ) : (
                  <>
                    {/* Mobile Cards */}
                    <div className="divide-y divide-border md:hidden">
                      {todayCompletedSessions.map((s) => (
                        <div key={s.id} className="space-y-1.5 px-4 py-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-foreground">
                              {s.studioName}
                              {s.coverOf && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(Backup)</span>}
                            </span>
                            <span className="font-mono text-xs text-muted-foreground">
                              Slot {hhmm(s.slotStart)}–{hhmm(s.slotEnd)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span className="font-mono">
                              {fmtWibTime(s.startedAt, true)} – {fmtWibTime(s.endedAt, true)} WIB
                            </span>
                            {!s.coverOf && (
                              <span className="font-mono font-semibold text-foreground">
                                Rp {(s.gmv || 0).toLocaleString('id-ID')} · {s.closings || 0} closing
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Tablet / Desktop Table */}
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full text-left text-sm">
                        <thead className="border-y border-border bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
                          <tr>
                            <th className="px-6 py-3">Studio</th>
                            <th className="px-6 py-3">Slot</th>
                            <th className="px-6 py-3">Mulai – Berhenti</th>
                            <th className="px-6 py-3 text-right">GMV</th>
                            <th className="px-6 py-3 text-right">Closing</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {todayCompletedSessions.map((s) => (
                            <tr key={s.id} className="transition-colors hover:bg-muted/30">
                              <td className="px-6 py-3 font-medium text-foreground">
                                {s.studioName}
                                {s.coverOf && <span className="ml-1.5 text-xs text-muted-foreground">(Backup)</span>}
                              </td>
                              <td className="px-6 py-3 font-mono text-muted-foreground">
                                {hhmm(s.slotStart)} - {hhmm(s.slotEnd)}
                              </td>
                              <td className="whitespace-nowrap px-6 py-3 font-mono text-xs text-muted-foreground">
                                {fmtWibTime(s.startedAt, true)} – {fmtWibTime(s.endedAt, true)} WIB
                              </td>
                              <td className="px-6 py-3 text-right font-mono text-foreground">
                                {s.coverOf ? '-' : `Rp ${(s.gmv || 0).toLocaleString('id-ID')}`}
                              </td>
                              <td className="px-6 py-3 text-right font-mono text-muted-foreground">
                                {s.coverOf ? '-' : s.closings || 0}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Sidebar: Target Progress + Rules */}
          <div className="space-y-6">
            {myTarget && (
              <Card>
                <CardHeader className="pb-3">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                    Target {currentMonth}
                  </span>
                  <CardTitle className="mt-1.5 flex items-center gap-2 text-base">
                    <TargetIcon className="h-4 w-4 text-signal" />
                    Pencapaian bulan ini
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">GMV</span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                        Rp {monthGmv.toLocaleString('id-ID')}
                        <span className="text-muted-foreground"> / {myTarget.targetGmv.toLocaleString('id-ID')}</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-signal transition-all"
                        style={{
                          width: `${myTarget.targetGmv > 0 ? Math.min((monthGmv / myTarget.targetGmv) * 100, 100) : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Sesi</span>
                      {myTarget.targetSessions > 0 ? (
                        <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                          {monthSessionCount} / {myTarget.targetSessions}
                        </span>
                      ) : (
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {monthSessionCount} sesi · target belum diset
                        </span>
                      )}
                    </div>
                    {myTarget.targetSessions > 0 && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-success transition-all"
                          style={{
                            width: `${Math.min((monthSessionCount / myTarget.targetSessions) * 100, 100)}%`,
                          }}
                        />
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader className="pb-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Aturan</span>
                <CardTitle className="mt-1.5 text-base">Catatan sesi</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3 text-sm text-muted-foreground">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                    <span>Satu host hanya boleh punya satu sesi terbuka.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                    <span>Satu slot studio hanya dipakai sekali per hari.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                    <span>Backup tidak bisa berantai.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>Waktu mengikuti WIB (UTC+7).</span>
                  </li>
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Finish Modal */}
      {showFinishModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" aria-labelledby="finish-title">
          <Card className="w-full max-w-lg shadow-2xl">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle id="finish-title">Isi Hasil Live</CardTitle>
              <button
                type="button"
                onClick={() => setShowFinishModal(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              {finishError && (
                <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive" role="alert" aria-live="polite">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{finishError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="f-viewers" className="text-sm font-medium text-foreground">
                  Viewers
                </label>
                <Input
                  id="f-viewers"
                  type="text"
                  inputMode="numeric"
                  placeholder="Contoh: 1250"
                  value={finishViewers}
                  onChange={(e) => setFinishViewers(e.target.value)}
                  autoFocus
                />
              </div>

              <p className="text-xs text-muted-foreground">
                GMV dan Closing tidak perlu diisi manual — akan diisi otomatis oleh pengelola dari data ekspor TikTok.
              </p>

              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={() => setShowFinishModal(false)}>
                  Batal
                </Button>
                <Button type="button" disabled={actionBusy} onClick={handleFinishSession}>
                  Simpan Hasil
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
      {confirmAction&&<StudioDialog title={confirmAction.kind==='work'?'Ganti jam kerja?':'Konfirmasi tindakan'} busy={actionBusy} onClose={()=>setConfirmAction(null)} footer={<><Button type="button" variant="outline" disabled={actionBusy} onClick={()=>setConfirmAction(null)}>Batal</Button><Button type="button" disabled={actionBusy} variant={confirmAction.kind==='stop'?'destructive':'default'} onClick={()=>void confirmLive()}>{confirmAction.kind==='work'?'Ganti jam kerja':'Konfirmasi'}</Button></>}><p className="text-sm">{confirmAction.label}</p></StudioDialog>}
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useEffect,useMemo,useState } from 'react';
import { ArrowUpRight,Radio,Clock,ShoppingCart,Video,TrendingUp,RefreshCw,CheckCircle2,AlertCircle,Target,ChevronRight } from 'lucide-react';
import { Area,AreaChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis } from 'recharts';
import { useAuth } from '@/components/providers/AuthProvider';
import { useMonth } from '@/components/providers/MonthProvider';
import { getSessions,getTargets } from '@/lib/api-service';
import { jakartaDate,jakartaMonth,fmtDate,hhmm,fmtDuration } from '@/lib/time';
import { DailyTarget,HostNotifications } from './HostInsights';
import { hostPeriodStats } from '@/lib/host-overview';
import type { Session,HostTarget } from '@/lib/types';
import { Card,CardHeader,CardTitle,CardDescription,CardContent } from '@/components/ui/card';
import { Button,buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
const rp=(v:number)=>'Rp '+v.toLocaleString('id-ID',{maximumFractionDigits:0});
const num=(v:number)=>v.toLocaleString('id-ID');
const compact=(v:number)=>new Intl.NumberFormat('id-ID',{notation:'compact',maximumFractionDigits:1}).format(v);
type Snapshot={key:string;period:Session[];current:Session[];open:Session|null;target:HostTarget|null;today:string;updated:number};
function Progress({label,value,target,money=false}:{label:string;value:number;target:number;money?:boolean}){
 const pct=target>0?value/target*100:0,fmt=money?rp:num;
 return <div className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="font-medium">{label}</span><strong>{target>0?pct.toLocaleString('id-ID',{maximumFractionDigits:1})+'%':'Belum ada target'}</strong></div><div className="h-2.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-success" style={{width:Math.min(100,Math.max(0,pct))+'%'}}/></div><p className="text-xs text-muted-foreground">{fmt(value)} / {target>0?fmt(target):'Belum ditetapkan'}{target>0?' | Sisa '+fmt(Math.max(0,target-value)):''}</p></div>
}
export function HostHome(){
 const {user}=useAuth(),{month}=useMonth();
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[error,setError]=useState(''),[refresh,setRefresh]=useState(0),[now,setNow]=useState(()=>Date.now());
 const key=(user?.id||'')+'|'+month;
 useEffect(()=>{if(!user?.id)return;let active=true,busy=false;
 async function load(){if(busy)return;busy=true;const today=jakartaDate(),currentMonth=jakartaMonth();try{
 const chosen=getSessions('own',month);
 const [p,c,o,t]=await Promise.all([chosen,month===currentMonth?chosen:getSessions('own',currentMonth),getSessions('open'),getTargets(month)]);
 if(!active)return;
 if(!p.ok||!c.ok||!o.ok||!t.ok){setError('Sebagian data gagal dimuat. Coba muat ulang.');return;}
 setSnapshot({key,period:(p.sessions as Session[]).filter(s=>s.hostId===user!.id),current:(c.sessions as Session[]).filter(s=>s.hostId===user!.id),open:(o.sessions as Session[]).find(s=>s.hostId===user!.id&&(s.status==='berjalan'||s.status==='menunggu_hasil'))||null,target:(t.targets as HostTarget[]).find(x=>x.hostId===user!.id)||null,today,updated:Date.now()});setError('');
 }catch{if(active)setError('Gagal memuat beranda.');}finally{busy=false;}}
 void load();const timer=setInterval(()=>{if(document.visibilityState==='visible')void load()},15000);const visible=()=>{if(document.visibilityState==='visible')void load()};document.addEventListener('visibilitychange',visible);return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',visible)};
 },[key,month,user?.id,refresh]);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[]);
 const data=snapshot?.key===key?snapshot:null,today=data?.today||jakartaDate(),loading=!data;
 const stats=useMemo(()=>hostPeriodStats(data?.period||[],user?.id||'',month,today),[data,user?.id,month,today]);
 const todayStats=useMemo(()=>hostPeriodStats((data?.current||[]).filter(s=>s.date===today),user?.id||'',today.slice(0,7),today),[data,user?.id,today]);
 const active=data?.open;
 const periodLabel=new Date(month+'-01T00:00:00Z').toLocaleDateString('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});
 const elapsed=active?Math.max(0,(active.endedAt||now)-active.startedAt):0;
 const timer=[Math.floor(elapsed/3600000),Math.floor(elapsed/60000)%60,Math.floor(elapsed/1000)%60].map(x=>String(x).padStart(2,'0')).join(':');
 const cards=[{label:'Closing',value:num(stats.closings),icon:ShoppingCart},{label:'Durasi sesi utama',value:fmtDuration(stats.ms),icon:Clock},{label:'Sesi selesai',value:num(stats.sessions),icon:Video},{label:'GMV / sesi',value:rp(stats.avg),icon:TrendingUp}];
 return <div className="space-y-5">
 <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-muted-foreground">Beranda pribadi / {fmtDate(today)} WIB</p><h1 className="text-2xl font-semibold tracking-tight">Halo, {user?.name||'Host'}</h1><p className="text-sm text-muted-foreground">Pantau live, target, dan perkembangan performa Anda.</p></div><Button variant="outline" onClick={()=>setRefresh(r=>r+1)}><RefreshCw className="size-4"/> Muat ulang</Button></div>
 {error&&<p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}{data?' Data terakhir ditampilkan.':''}</p>}
 <div className="host-home-grid">
 <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle>GMV tanggung jawab sesi</CardTitle><Badge variant="outline">{periodLabel}</Badge></div><CardDescription>GMV sesi utama selesai, berdasarkan pemilik sesi. Backup tidak dihitung ganda.</CardDescription></CardHeader><CardContent className="space-y-4"><p className="break-words font-mono text-3xl font-semibold">{loading?'—':rp(stats.gmv)}</p>{!loading&&<><Progress label="Target GMV" value={stats.gmv} target={data.target?.targetGmv||0} money/><Progress label="Target sesi" value={stats.sessions} target={data.target?.targetSessions||0}/></>}<Link href="/host/performa" className={buttonVariants({variant:'outline',size:'sm'})}>Rincian performa <ArrowUpRight className="size-4"/></Link></CardContent></Card>
 <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle className="flex items-center gap-2"><Radio className="size-4 text-signal"/> Sesi saat ini</CardTitle><Badge variant={active?.status==='berjalan'?'success':active?'warning':'secondary'}>{loading?'Memuat':active?.status==='berjalan'?'LIVE':active?'Menunggu hasil':'Tidak aktif'}</Badge></div><CardDescription>Real-time, tidak mengikuti filter bulan laporan.</CardDescription></CardHeader><CardContent className="space-y-3">{loading?<p className="text-sm text-muted-foreground">Memuat status sesi...</p>:active?<><strong className="block text-lg">{active.studioName}</strong><p className="text-sm text-muted-foreground">{fmtDate(active.date)} / {hhmm(active.slotStart)}-{hhmm(active.slotEnd)} WIB{active.coverOf?' / Backup':''}</p><p className="font-mono text-3xl font-semibold tabular-nums">{timer}</p>{active.coverOf&&<p className="text-xs text-muted-foreground">Backup untuk {active.coversHostName||'host lain'}</p>}</>:<p className="text-sm text-muted-foreground">Belum ada sesi aktif. Pilih studio dan slot untuk mulai live.</p>}<Link href="/host/live" className={buttonVariants({variant:'default',className:'w-full min-h-11'})}><Radio className="size-4"/>{active?.status==='menunggu_hasil'?'Selesaikan hasil sesi':active?'Buka sesi aktif':'Mulai / backup live'}</Link></CardContent></Card>
 </div>
 <div className="flex flex-wrap gap-2"><Link href="/host/notifikasi" className={buttonVariants({variant:"outline"})}>Notifikasi <ArrowUpRight className="size-4"/></Link></div>
 {!loading&&<DailyTarget target={data.target?.targetGmv||0} achieved={stats.gmv} sessions={stats.sessions} targetSessions={data.target?.targetSessions||0} month={month}/>}
 <div className="host-home-kpi">{cards.map(c=><Card key={c.label}><CardContent className="p-3 sm:p-4"><c.icon className="mb-2 size-5 text-muted-foreground"/><p className="text-xs text-muted-foreground">{c.label}</p><strong className="mt-1 block font-mono">{loading?'—':c.value}</strong></CardContent></Card>)}</div>
 <div className="host-home-grid">
 <Card className="min-w-0"><CardHeader><CardTitle>Tren GMV harian</CardTitle><CardDescription>{periodLabel} / hari tanpa sesi bernilai nol.</CardDescription></CardHeader><CardContent>{loading||!stats.daily.length?<p className="grid h-48 place-items-center text-sm text-muted-foreground">{loading?'Memuat grafik...':'Belum ada hari berjalan.'}</p>:<div className="h-56 w-full min-w-0"><ResponsiveContainer width="100%" height="100%"><AreaChart data={stats.daily} margin={{top:8,right:8,left:0,bottom:0}}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false}/><XAxis dataKey="date" tickFormatter={d=>String(d).slice(-2)} minTickGap={12} tick={{fontSize:11,fill:'var(--muted-foreground)'}}/><YAxis tickFormatter={compact} width={54} tick={{fontSize:11,fill:'var(--muted-foreground)'}}/><Tooltip labelFormatter={d=>fmtDate(String(d))} formatter={v=>[rp(Number(v)),'GMV']} contentStyle={{backgroundColor:'var(--card)',borderColor:'var(--border)',color:'var(--foreground)',fontSize:12}}/><Area type="monotone" dataKey="gmv" stroke="var(--chart-1)" fill="var(--chart-1)" fillOpacity={.15} strokeWidth={2} isAnimationActive={false}/></AreaChart></ResponsiveContainer></div>}</CardContent></Card>
 <Card><CardHeader><CardTitle>Performa hari ini</CardTitle><CardDescription>{fmtDate(today)} WIB</CardDescription></CardHeader><CardContent className="space-y-3">{[['GMV',rp(todayStats.gmv)],['Closing',num(todayStats.closings)],['Sesi utama selesai',num(todayStats.sessions)],['Durasi sesi utama',fmtDuration(todayStats.ms)],['Backup selesai',num(todayStats.backupSessions)+' / '+fmtDuration(todayStats.backupMs)]].map(([l,v])=><div key={l} className="flex flex-wrap justify-between gap-2 border-b border-border pb-2 text-sm"><span className="text-muted-foreground">{l}</span><strong className="font-mono">{loading?'—':v}</strong></div>)}</CardContent></Card>
 </div>
 <Card><CardHeader><CardTitle>Ringkasan sesi periode ini</CardTitle><CardDescription>Durasi sesi utama di beranda adalah durasi tercatat (bruto), sebelum pengurangan waktu backup host lain.</CardDescription></CardHeader><CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3">{[{l:'Terverifikasi',v:stats.verified,i:CheckCircle2},{l:'Belum diverifikasi',v:stats.unverified,i:AlertCircle},{l:'Backup selesai',v:stats.backupSessions,i:Radio}].map(x=><Link href="/host/performa" key={x.l} className="flex items-center gap-3 rounded-lg border border-border p-3 hover:bg-muted/40"><x.i className="size-5 shrink-0 text-muted-foreground"/><div className="min-w-0 flex-1"><p className="text-xs text-muted-foreground">{x.l}</p><strong className="font-mono text-lg">{loading?'—':x.v}</strong></div><ChevronRight className="size-4 text-muted-foreground"/></Link>)}</CardContent></Card>
 <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle>Riwayat terbaru</CardTitle><Link href="/host/performa" className={buttonVariants({variant:'outline',size:'sm'})}>Semua sesi <ArrowUpRight className="size-4"/></Link></div></CardHeader><CardContent className="divide-y divide-border">{loading?<p className="text-sm text-muted-foreground">Memuat...</p>:stats.recent.length?stats.recent.map(s=><div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div className="min-w-0"><strong className="text-sm">{s.studioName}</strong><p className="text-xs text-muted-foreground">{fmtDate(s.date)} / {hhmm(s.slotStart)}-{hhmm(s.slotEnd)} WIB {s.coverOf?' / Backup':''}</p></div><div className="text-right"><strong className="block font-mono text-sm">{s.coverOf?'Backup':rp(s.gmv||0)}</strong><Badge variant={s.coverOf?'secondary':s.verified?'success':'outline'}>{s.coverOf?'Selesai':s.verified?'Terverifikasi':'Belum diverifikasi'}</Badge></div></div>):<p className="py-4 text-sm text-muted-foreground">Belum ada sesi selesai pada periode ini.</p>}</CardContent></Card>
 <HostNotifications compact/>
 <p className="text-xs text-muted-foreground">{data?'Diperbarui '+new Date(data.updated).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB':'Data belum tersedia'}. GMV dapat berubah setelah import atau koreksi admin.</p>
 </div>;
}

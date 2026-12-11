'use client';

import { fmtActualSessionTime } from '@/lib/time';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMonth } from '@/components/providers/MonthProvider';
import { fetchApi } from '@/lib/api-service';
import { fmtDate, hhmm } from '@/lib/time';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Pagination } from '@/components/ui/pagination';
import { RefreshCw } from 'lucide-react';

type History = {id:number;at:number;actor:string;studio:string|null;summary:string;detail:{fileName?:string;stats?:{liveRows?:number;validLiveRows?:number;invalidLiveRows?:number;matchedOrders?:number;unmatchedOrders?:number};updatedSessions?:number;skippedVerifiedCount?:number;skippedLiveCount?:number;recordedAdjustments?:number}|null};
type Reconcile = {id:string;hostId:string;hostName:string;studioId:string;studioName:string;date:string;slotStart:number;slotEnd:number;startedAt:number;endedAt:number|null;verified:boolean;sessionGmv:number;orderGmv:number;sessionCommission:number;orderCommission:number;sessionClosings:number;validOrders:number;orderCount:number;wrongStudio:number;result:string};
type Data = {page:number;size:number;total:number;counts?:Record<string,number>;entries:Array<History|Reconcile>};
const money=(n:number)=>'Rp '+n.toLocaleString('id-ID');
const labels:Record<string,string>={all:'Sesi utama selesai',different:'Ada selisih',no_orders:'Tanpa order terkait',matched:'Sesuai'};

export function AdminDataQuality({mode}:{mode:'history'|'reconciliation'}){
  const history=mode==='history';
  const {month}=useMonth();
  const [status,setStatus]=useState('different');
  const [page,setPage]=useState(1);
  const [size,setSize]=useState(25);
  const [retry,setRetry]=useState(0);
  const [snapshot,setSnapshot]=useState<{key:string;data:Data}|null>(null);
  const [error,setError]=useState('');
  const key=JSON.stringify([mode,month,status,page,size,retry]);
  useEffect(()=>{setPage(1);},[month,mode,status]);
  useEffect(()=>{let active=true;setError('');const q=new URLSearchParams({mode,month,status,page:String(page),size:String(size)});
    fetchApi<Data>('/api/admin/data-quality?'+q).then(r=>{if(!active)return;if(r.ok)setSnapshot({key,data:r});else setError(r.err);});
    return()=>{active=false;};
  },[key,mode,month,status,page,size]);
  const data=snapshot?.key===key?snapshot.data:null;
  return <div className="admin-page-stack space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3"><div className="space-y-1"><p className="text-xs text-muted-foreground">Data TikTok</p><h1 className="font-semibold tracking-tight">{history?'Riwayat Import':'Rekonsiliasi GMV'}</h1><p className="text-sm text-muted-foreground">{history?'Jejak import berhasil dari audit log, seluruh periode.':'Bandingkan hasil sesi utama dengan order yang terhubung pada periode '+month+'.'}</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>setRetry(n=>n+1)}><RefreshCw className="size-4"/> Muat ulang</Button><Link className={buttonVariants()} href={history?'/dashboard/import':'/dashboard/orders'}>{history?'Import Excel':'Pusat transaksi'}</Link></div></div>
    {!history&&<><div className="admin-metric-grid grid gap-3">{Object.entries(labels).map(([k,v])=><button key={k} onClick={()=>{setStatus(k);setPage(1);}} aria-pressed={status===k} className={'rounded-xl border bg-card p-4 text-left hover:bg-accent '+(status===k?'border-signal':'border-border')}><p className="text-xs text-muted-foreground">{v}</p><p className="mt-2 font-mono text-xl font-semibold">{data?.counts?.[k]??'—'}</p></button>)}</div><p className="rounded-lg border border-border bg-card p-3 text-xs leading-relaxed text-muted-foreground">Pemeriksaan ini hanya membaca data. Sesi manual tanpa order tidak otomatis salah; sesi verified mungkin sengaja tidak diperbarui ketika import. Selisih berarti perlu ditinjau, bukan perintah koreksi otomatis. Angka order berasal dari seluruh transaksi yang terhubung ke sesi.</p></>}
    {history&&<p className="rounded-lg border border-border bg-card p-3 text-xs text-muted-foreground">Riwayat berasal dari audit import yang berhasil dicatat. Percobaan gagal dan import lama yang tidak mempunyai audit log tidak tersedia di sini.</p>}
    {error&&<div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
    <Card><CardHeader><CardTitle>{history?'Log import berhasil':labels[status]}</CardTitle><CardDescription>{data?data.total+' catatan':error?'Data tidak tersedia':'Memuat data...'}</CardDescription></CardHeader><CardContent className="p-0">
      {data?.entries.length? <div className="divide-y divide-border">{history?(data.entries as History[]).map(e=><article key={e.id} className="space-y-3 p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-medium break-words">{e.detail?.fileName||e.summary}</p><p className="text-xs text-muted-foreground">{e.studio||'Studio tidak tersedia'} / {e.actor} / {new Date(e.at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB</p></div><Badge variant="success">Tercatat</Badge></div><div className="admin-metric-grid grid gap-2">{[['LIVE',e.detail?.stats?.liveRows],['TMS',e.detail?.stats?.invalidLiveRows],['Cocok',e.detail?.stats?.matchedOrders],['Luar jam',e.detail?.stats?.unmatchedOrders],['Sesi diperbarui',e.detail?.updatedSessions],['Dilewati verified',e.detail?.skippedVerifiedCount],['Dilewati live',e.detail?.skippedLiveCount],['Adjustment',e.detail?.recordedAdjustments]].map(([l,v])=><div key={l} className="rounded-lg border border-border p-2"><p className="text-xs text-muted-foreground">{l}</p><strong className="font-mono text-sm">{v??'—'}</strong></div>)}</div></article>):(data.entries as Reconcile[]).map(e=><article key={e.id} className="space-y-3 p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><Link href={'/dashboard/hosts/'+encodeURIComponent(e.hostId)} className="font-medium hover:underline">{e.hostName}</Link><p className="text-xs text-muted-foreground">{e.studioName} / {fmtActualSessionTime(e)}</p></div><div className="flex flex-wrap gap-2"><Badge variant={e.result==='different'?'warning':e.result==='matched'?'success':'secondary'}>{labels[e.result]}</Badge>{e.verified&&<Badge variant="outline">Verified</Badge>}</div></div><div className="grid grid-cols-1 gap-2 sm:grid-cols-3">{[['GMV',money(e.sessionGmv),money(e.orderGmv),money(e.sessionGmv-e.orderGmv)],['Komisi',money(e.sessionCommission),money(e.orderCommission),money(e.sessionCommission-e.orderCommission)],['Closing',e.sessionClosings,e.validOrders,e.sessionClosings-e.validOrders]].map(([l,s,o,g])=><div key={l} className="rounded-lg border border-border p-3 text-xs"><strong>{l}</strong><p className="mt-2 text-muted-foreground">Sesi: <span className="font-mono text-foreground">{s}</span></p><p className="text-muted-foreground">Order: <span className="font-mono text-foreground">{o}</span></p><p className="mt-1 font-mono font-semibold">Selisih: {g}</p></div>)}</div><p className="text-xs text-muted-foreground">{e.orderCount} order terkait{e.wrongStudio?' / '+e.wrongStudio+' order berbeda studio':''}</p><Link className={buttonVariants({variant:'outline',size:'sm'})} href={'/dashboard/sessions?hostId='+encodeURIComponent(e.hostId)+'&studioId='+encodeURIComponent(e.studioId)+'#session-list'}>Tinjau sesi</Link></article>)}</div>:<p className="p-8 text-center text-sm text-muted-foreground">{error?'Gagal memuat.':data?'Tidak ada catatan pada filter ini.':'Memuat...'}</p>}
      {data&&<Pagination page={data.page} pageSize={data.size} totalItems={data.total} totalPages={Math.max(1,Math.ceil(data.total/data.size))} onPageChange={setPage} onPageSizeChange={n=>{setSize(n);setPage(1);}} pageSizeOptions={[10,25,50,100]}/>}
    </CardContent></Card>
  </div>;
}

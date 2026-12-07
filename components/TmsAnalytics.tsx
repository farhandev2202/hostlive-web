'use client';

import Link from 'next/link';
import {contentLabels,type ContentScope} from '@/lib/content-source';
import { useEffect, useState } from 'react';
import { ArrowUpRight, RefreshCw, AlertCircle } from 'lucide-react';
import { useMonth } from '@/components/providers/MonthProvider';
import { fetchApi, getHosts, getStudios } from '@/lib/api-service';
import type { Host, Studio } from '@/lib/types';
import type { loadTmsAnalytics, Breakdown, Metrics, Dimension } from '@/lib/tms-analytics';
import { fmtDate, hhmm } from '@/lib/time';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';

type Data=Awaited<ReturnType<typeof loadTmsAnalytics>>;
type Filters={source:ContentScope;studioId:string;hostId:string;attribution:string};
const initial:Filters={source:'all',studioId:'',hostId:'',attribution:''};
const num=(n:number)=>n.toLocaleString('id-ID');
const money=(n:number)=>'Rp '+num(n);
const rate=(m:Metrics)=>m.orders?m.tms/m.orders*100:null;
const pct=(m:Metrics)=>rate(m)===null?'—':rate(m)!.toLocaleString('id-ID',{maximumFractionDigits:2})+'%';
const attributionLabels:Record<string,string>={confirmed:'Waktu aktual + backup',actual:'Waktu aktual',backup:'Host backup',slot:'Berdasarkan slot',unmatched:'Tanpa sesi',invalid_link:'Sesi tidak sesuai',ambiguous:'Backup bertumpuk',outside:'Di luar waktu sesi'};
const tabs:{id:Dimension;label:string}[]=[{id:'source',label:'Jenis konten'},{id:'host',label:'Host'},{id:'studio',label:'Studio'},{id:'product',label:'Produk / toko'},{id:'hour',label:'Jam WIB'},{id:'host_hour',label:'Host × jam'},{id:'attribution',label:'Atribusi'}];

function volumeLabel(r:Breakdown,dim:Dimension) {
  if(dim==='source')return contentLabels[r.key as ContentScope]||r.key;
  if(dim==='hour')return hhmm(Number(r.key)*60)+'–'+hhmm((Number(r.key)+1)*60);
  if(dim==='day')return fmtDate(r.key);
  if(dim==='attribution')return attributionLabels[r.key]||r.key;
  return r.name||'(Tanpa nama)';
}
function drill(filters:Filters,dim?:Dimension,r?:Breakdown) {
  const q=new URLSearchParams();
  for(const [k,v] of Object.entries(filters))if(v)q.set(k,v);
  if(r){
    if(dim==='source')q.set('source',r.key);
    if(['host','host_hour','studio','attribution'].includes(dim||''))q.set('source','live');
    if(dim==='host'||dim==='host_hour')q.set('hostId',r.key);
    if(dim==='host_hour')q.set('hour',r.secondary);
    if(dim==='studio')q.set('studioId',r.key);
    if(dim==='hour')q.set('hour',r.key);
    if(dim==='day')q.set('date',r.key);
    if(dim==='attribution')q.set('attribution',r.key);
  }
  return '/dashboard/tms?'+q.toString();
}

function VolumeChart({rows,dim,filters}:{rows:Breakdown[];dim:'hour'|'day';filters:Filters}){
  const max=Math.max(1,...rows.map(r=>r.orders));
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground"><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-muted-foreground/30"/> Bukan TMS</span><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-destructive"/> TMS</span><span>Jumlah order</span></div>
    <div className="bi-volume-chart" aria-label={dim==='day'?'Grafik order harian':'Grafik order per jam WIB'}>
      {rows.map(r=><Link key={r.key} href={drill(filters,dim,r)} className="bi-volume-day" aria-label={volumeLabel(r,dim)+': '+r.tms+' TMS dari '+r.orders+' order'} title={volumeLabel(r,dim)+' | '+r.tms+' / '+r.orders+' order | '+pct(r)}>
        <div className="bi-volume-track"><div className="bi-volume-other" style={{height:(r.orders-r.tms)/max*100+'%'}}/><div className="bi-volume-tms" style={{height:r.tms/max*100+'%'}}/></div>
        <small>{dim==='day'?r.key.slice(-2):String(r.key).padStart(2,'0')}</small>
      </Link>)}
    </div>
    <p className="text-xs text-muted-foreground">Klik batang untuk membuka daftar TMS pada tanggal atau jam tersebut.</p>
  </div>;
}

export function TmsAnalytics(){
  const {month}=useMonth();
  const [draft,setDraft]=useState(initial),[applied,setApplied]=useState(initial);
  const [hosts,setHosts]=useState<Host[]>([]),[studios,setStudios]=useState<Studio[]>([]);
  const [tab,setTab]=useState<Dimension>('source');
  const [sort,setSort]=useState<'count'|'rate'|'value'|'orders'>('count');
  const [retry,setRetry]=useState(0),[error,setError]=useState(''),[optionError,setOptionError]=useState('');
  const [snapshot,setSnapshot]=useState<{key:string;data:Data}|null>(null);
  const scope:ContentScope=applied.hostId||applied.studioId||applied.attribution?'live':applied.source;
  const effective={...applied,source:scope};
  const key=JSON.stringify([month,applied,retry]);
  useEffect(()=>{let active=true;Promise.all([getHosts(),getStudios(true)]).then(([h,s])=>{if(!active)return;if(h.ok)setHosts(h.hosts);if(s.ok)setStudios(s.studios);setOptionError(h.ok&&s.ok?'':'Opsi filter belum lengkap.');});return()=>{active=false;};},[retry]);
  useEffect(()=>{let active=true;setError('');const q=new URLSearchParams({month,...applied,source:scope});fetchApi<Data>('/api/admin/tms-analytics?'+q).then(r=>{if(!active)return;if(r.ok)setSnapshot({key,data:r});else setError(r.err);});return()=>{active=false;};},[key,month,applied,scope]);
  const data=snapshot?.key===key?snapshot.data:null;
  const t=data?.totals,p=data?.previous;
  const diff=t&&p&&rate(t)!==null&&rate(p)!==null?rate(t)!-rate(p)!:null;
  const rows=data?[...data.groups[tab]].sort((a,b)=>sort==='rate'?(rate(b)??-1)-(rate(a)??-1)||b.orders-a.orders:sort==='value'?b.tmsRaw-a.tmsRaw:sort==='orders'?b.orders-a.orders:b.tms-a.tms||b.tmsRaw-a.tmsRaw):[];
  const metrics=[{label:'Total baris transaksi',value:t?num(t.orders):'—',sub:p?'Bulan sebelumnya: '+num(p.orders):'Seluruh order terimpor'},
    {label:'Order TMS',value:t?num(t.tms):'—',sub:p?'Bulan sebelumnya: '+num(p.tms):'Status tidak memenuhi syarat'},
    {label:'Persentase TMS',value:t?pct(t):'—',sub:diff!==null?(diff>0?'+':'')+diff.toLocaleString('id-ID',{maximumFractionDigits:2})+' poin persentase vs bulan lalu': 'Perbandingan belum tersedia'},
    {label:'GMV awal TMS',value:t?money(t.tmsRaw):'—',sub:'Tidak termasuk GMV valid'},
    {label:'GMV valid order',value:t?money(t.validGmv):'—',sub:'Tidak termasuk TMS'}];
  return <div className="admin-page-stack space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3"><div className="space-y-1"><p className="text-xs text-muted-foreground">Analitik / Kualitas transaksi</p><h1 className="font-semibold tracking-tight">Analitik TMS</h1><p className="text-sm text-muted-foreground">Pantau TMS per jenis konten, produk, tanggal dan jam. Host/studio khusus LIVE.</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>setRetry(n=>n+1)}><RefreshCw className="size-4"/> Muat ulang</Button><Link className={buttonVariants()} href={drill(effective)}>Data TMS <ArrowUpRight className="size-4"/></Link></div></div>
    <Card><CardHeader><CardTitle>Filter analitik</CardTitle><CardDescription>Periode {month} · berdasarkan tanggal order, bukan tanggal import.</CardDescription></CardHeader><CardContent><form className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" onSubmit={e=>{e.preventDefault();setApplied({...draft});}}>
      <label className="space-y-1.5 text-sm"><span className="font-medium">Jenis konten</span><select className="h-10 w-full rounded-lg border border-input bg-background px-3" value={draft.hostId||draft.studioId||draft.attribution?'live':draft.source} disabled={!!(draft.hostId||draft.studioId||draft.attribution)} onChange={e=>setDraft(d=>({...d,source:e.target.value as ContentScope}))}>{Object.entries(contentLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      <label className="space-y-1.5 text-sm"><span className="font-medium">Studio</span><select className="h-10 w-full rounded-lg border border-input bg-background px-3" value={draft.studioId} onChange={e=>setDraft(d=>({...d,studioId:e.target.value}))}><option value="">Semua studio</option>{studios.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
      <label className="space-y-1.5 text-sm"><span className="font-medium">Host pada waktu order</span><select className="h-10 w-full rounded-lg border border-input bg-background px-3" value={draft.hostId} onChange={e=>setDraft(d=>({...d,hostId:e.target.value}))}><option value="">Semua host</option><option value="__unknown__">Belum dipastikan</option>{hosts.map(h=><option value={h.id} key={h.id}>{h.name}{h.archived?' (arsip)':''}</option>)}</select></label>
      <label className="space-y-1.5 text-sm"><span className="font-medium">Dasar atribusi</span><select className="h-10 w-full rounded-lg border border-input bg-background px-3" value={draft.attribution} onChange={e=>setDraft(d=>({...d,attribution:e.target.value}))}><option value="">Semua atribusi</option>{Object.entries(attributionLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <div className="flex flex-wrap items-end gap-2"><Button type="submit">Terapkan</Button><Button type="button" variant="outline" onClick={()=>{setDraft(initial);setApplied(initial);}}>Reset</Button></div>
    </form>{optionError&&<p className="mt-2 text-xs text-warning">{optionError}</p>}</CardContent></Card>
    {error&&<div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error} <Button size="sm" variant="outline" onClick={()=>setRetry(n=>n+1)}>Coba lagi</Button></div>}
    <div className="admin-metric-grid grid gap-3">{metrics.map(m=><Card key={m.label}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{m.label}</p><p className="admin-metric-value mt-2 font-mono font-semibold">{m.value}</p><p className="mt-2 text-xs text-muted-foreground">{m.sub}</p></CardContent></Card>)}</div>
    <p className="flex items-start gap-2 rounded-lg border border-border bg-card p-3 text-xs leading-relaxed text-muted-foreground"><AlertCircle className="mt-0.5 size-4 shrink-0"/> Persentase = order TMS / seluruh baris transaksi sesuai filter. Bulan pembanding {data?.previousMonth||'sebelumnya'} adalah bulan kalender penuh; bulan berjalan mungkin belum lengkap. TMS bukan bukti kesalahan host. Gunakan filter waktu aktual + backup untuk mengecualikan atribusi slot dan order yang tidak pasti.</p>
    {data&&<><Card><CardHeader><CardTitle>Kualitas atribusi</CardTitle><CardDescription>Atribusi berlaku hanya untuk LIVE. Konten lainnya tidak memiliki sesi host.</CardDescription></CardHeader><CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[{n:'Waktu aktual / backup',v:t!.orders-t!.nonLive-t!.unknown},{n:'Berdasarkan slot',v:t!.slotOrders},{n:'Belum dipastikan (selain slot)',v:Math.max(0,t!.unknown-t!.slotOrders)},{n:'Saat backup (bagian aktual)',v:t!.backupOrders},{n:'Non-LIVE (tanpa host)',v:t!.nonLive}].map(x=><div key={x.n} className="rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground">{x.n}</p><p className="mt-1 font-mono font-semibold">{num(x.v)}</p></div>)}</CardContent></Card>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2"><Card><CardHeader><CardTitle>Tren harian</CardTitle><CardDescription>{contentLabels[scope]} per tanggal dalam periode {month}</CardDescription></CardHeader><CardContent><VolumeChart rows={data.groups.day} dim="day" filters={effective}/></CardContent></Card><Card><CardHeader><CardTitle>Pola jam transaksi</CardTitle><CardDescription>00:00–24:00 WIB · seluruh hari pada periode</CardDescription></CardHeader><CardContent><VolumeChart rows={data.groups.hour} dim="hour" filters={effective}/></CardContent></Card></div>
      <Card><CardHeader><CardTitle>Rincian analitik</CardTitle><CardDescription>Jumlah dan persentase TMS mengikuti filter. Kelompok host, studio, dan atribusi hanya menampilkan LIVE.</CardDescription></CardHeader><CardContent className="space-y-4">
      <div className="flex flex-wrap gap-2" aria-label="Dimensi analitik">{tabs.map(x=><Button type="button" key={x.id} size="sm" variant={tab===x.id?'default':'outline'} aria-pressed={tab===x.id} onClick={()=>setTab(x.id)}>{x.label}</Button>)}</div>
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">{tab==='product'?'Maks. 20 produk/toko menurut jumlah TMS. ':tab==='host_hour'?'Maks. 40 kombinasi host dan jam menurut jumlah TMS. ':''}{rows.length} ditampilkan{rows[0]&&rows[0].totalGroups>rows.length?' dari '+rows[0].totalGroups+' kelompok':''}.</p><label className="flex items-center gap-2 text-xs">Urutkan <select className="h-9 rounded-lg border border-input bg-background px-2" value={sort} onChange={e=>setSort(e.target.value as typeof sort)}><option value="count">Jumlah TMS</option><option value="rate">Persentase TMS</option><option value="value">GMV awal TMS</option><option value="orders">Total order</option></select></label></div>
      {!rows.length?<p className="py-5 text-center text-sm text-muted-foreground">Belum ada transaksi sesuai filter.</p>:<div className="bi-breakdown">
        <div className="bi-breakdown-head"><span>Kelompok</span><span>Total order</span><span>TMS</span><span>Persentase</span><span>GMV awal TMS</span></div>
        {rows.map(r=><div key={r.key+'|'+r.secondary} className="bi-breakdown-row">
          <div className="min-w-0"><p className="break-words text-sm font-medium">{volumeLabel(r,tab)}</p>{tab==='product'&&<p className="text-xs text-muted-foreground break-words">{r.secondary||'(Tanpa toko)'}</p>}{tab==='host_hour'&&<p className="text-xs text-muted-foreground">{hhmm(Number(r.secondary)*60)}–{hhmm((Number(r.secondary)+1)*60)} WIB</p>}{(tab==='host'||tab==='host_hour')&&r.slotOrders>0&&<p className="text-xs text-muted-foreground">{r.slotOrders} order berdasarkan slot</p>}{tab!=='product'&&r.tms>0&&<Link href={drill(effective,tab,r)} className="text-xs text-muted-foreground hover:text-foreground hover:underline">Lihat TMS <ArrowUpRight className="inline size-3"/></Link>}</div>
          <div><span className="bi-mobile-label">Total order</span><strong className="font-mono text-sm">{num(r.orders)}</strong></div>
          <div><span className="bi-mobile-label">TMS</span><strong className="font-mono text-sm">{num(r.tms)}</strong></div>
          <div><span className="bi-mobile-label">Persentase</span><strong className="font-mono text-sm">{pct(r)}</strong><div className="mt-1 h-1.5 w-full rounded-full bg-muted"><div className="h-full rounded-full bg-destructive" style={{width:(rate(r)??0)+'%'}}/></div>{r.orders>0&&r.orders<10&&<span className="text-[10px] text-muted-foreground">Sampel kecil</span>}</div>
          <div><span className="bi-mobile-label">GMV awal TMS</span><strong className="font-mono text-xs break-words">{money(r.tmsRaw)}</strong></div>
        </div>)}
      </div>}
      </CardContent></Card></>}
    {!data&&!error&&<p role="status" className="py-8 text-center text-sm text-muted-foreground">Memuat analitik...</p>}
  </div>;
}

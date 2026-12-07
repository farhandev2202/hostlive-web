'use client';

import { contentLabels, type ContentScope } from '@/lib/content-source';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AlertCircle, ArrowUpRight, RefreshCw, Search } from 'lucide-react';
import { useMonth } from '@/components/providers/MonthProvider';
import { fetchApi, getHosts, getStudios } from '@/lib/api-service';
import type { loadAdminOrders } from '@/lib/admin-orders';
import type { Host, Studio } from '@/lib/types';
import { fmtDate, hhmm } from '@/lib/time';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';

type Data = Awaited<ReturnType<typeof loadAdminOrders>>;
type Order = Data['orders'][number];
const labels: Record<string,string> = {confirmed:'Waktu aktual + backup',actual:'Waktu aktual',backup:'Host backup',slot:'Berdasarkan slot',unmatched:'Tanpa sesi',invalid_link:'Sesi tidak sesuai',ambiguous:'Backup bertumpuk',outside:'Di luar waktu sesi'};
const money = (n:number) => 'Rp ' + n.toLocaleString('id-ID');
const clock = (n:number) => new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(n).replaceAll('.',':');
const stamp = (n:number) => new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(n);
const initial = {source:'all',search:'',studioId:'',hostId:'',attribution:'',date:'',hour:''};
type Context={from?:string;to?:string;product?:string;store?:string;basis?:string;ownerId?:string;actualHostId?:string;sessionId?:string};

function HostAttribution({o}:{o:Order}) {
  if(o.source!=='live')return <span className="text-xs text-muted-foreground">Tidak berlaku ({contentLabels[o.source as ContentScope]||o.source})</span>;
  return <div className="space-y-1">
    {o.hostId ? <Link href={'/dashboard/hosts/'+encodeURIComponent(o.hostId)} className="font-semibold hover:underline">{o.hostName}</Link> : <strong className="text-muted-foreground">Belum dipastikan</strong>}
    <div><Badge variant={o.attribution==='actual'||o.attribution==='backup'?'success':o.attribution==='slot'?'secondary':'warning'}>{labels[o.attribution]||o.attribution}</Badge></div>
    {o.ownerName && (o.ownerId!==o.hostId || o.attribution==='backup') && <p className="text-xs text-muted-foreground">Pemilik sesi: {o.ownerName}</p>}
    {o.attribution==='backup'&&o.backupStart!==null&&<p className="text-xs text-muted-foreground">Backup: {stamp(o.backupStart)} - {o.backupEnd===null?'masih tercatat live':stamp(o.backupEnd)}</p>}
    {o.attribution==='unmatched'&&<Link href="/dashboard/unmatched" className="text-xs font-medium hover:underline">Periksa order luar jam <ArrowUpRight className="inline size-3" /></Link>}
  </div>;
}
function SessionTime({o}:{o:Order}) {
  return <div className="space-y-1 text-xs"><p className="font-mono">{fmtDate(o.orderDate)} · {clock(o.orderAt)} WIB</p>
    {o.source==='live'&&<p className="text-muted-foreground">Slot order: {hhmm(o.slotStart)}–{hhmm(o.slotStart+60)}</p>}
    {o.sessionStart!==null&&o.sessionEnd!==null&&<p className="text-muted-foreground">Slot sesi: {o.sessionDate?fmtDate(o.sessionDate):''} {hhmm(o.sessionStart)}–{hhmm(o.sessionEnd)}</p>}
    {o.actualStart!==null&&<p className="text-muted-foreground">Aktual sesi: {stamp(o.actualStart)} – {o.actualEnd===null?'belum berakhir':stamp(o.actualEnd)}</p>}
  </div>;
}
function Status({o}:{o:Order}) {return <Badge variant={o.paymentStatus.trim().toLowerCase()==='tidak memenuhi syarat'?'destructive':'secondary'}>{o.paymentStatus||'Tanpa status'}</Badge>;}

export function AdminOrderCenter({mode}:{mode:'all'|'tms'}) {
  const tms = mode==='tms';
  const {month}=useMonth();
  const params=useSearchParams();
  const readContext=():Context=>Object.fromEntries(['from','to','product','store','basis','ownerId','actualHostId','sessionId'].filter(k=>params.has(k)).map(k=>[k,params.get(k)??'']));
  const [context,setContext]=useState<Context>(readContext);
  const readParams=()=>({...initial,source:params.get('source')||'all',search:params.get('search')||'',studioId:params.get('studioId')||'',hostId:params.get('hostId')||'',attribution:params.get('attribution')||'',date:params.get('date')||'',hour:params.get('hour')||''});
  const [draft,setDraft]=useState(readParams);
  const [applied,setApplied]=useState(readParams);
  useEffect(()=>{const next=readParams();setDraft(next);setApplied(next);setContext(readContext());setPage(1);},[params]);
  const [page,setPage]=useState(1);
  const [size,setSize]=useState(25);
  const [retry,setRetry]=useState(0);
  const [hosts,setHosts]=useState<Host[]>([]);
  const [studios,setStudios]=useState<Studio[]>([]);
  const [optionError,setOptionError]=useState('');
  const [snapshot,setSnapshot]=useState<{key:string,data:Data}|null>(null);
  const [error,setError]=useState('');
  const inRange=(v:string)=>context.from&&context.to?v>=context.from&&v<=context.to:v.startsWith(month);
  const date=inRange(applied.date)?applied.date:'';
  const key=JSON.stringify([month,mode,applied.source,applied.search,applied.studioId,applied.hostId,applied.attribution,applied.hour,date,page,size,retry,context]);
  useEffect(()=>{let active=true;Promise.all([getHosts(),getStudios(true)]).then(([h,s])=>{if(!active)return;if(h.ok)setHosts(h.hosts);if(s.ok)setStudios(s.studios);setOptionError(h.ok&&s.ok?'':'Sebagian opsi filter gagal dimuat.');});return()=>{active=false;};},[retry]);
  useEffect(()=>{if(!context.from){setDraft(d=>({...d,date:d.date.startsWith(month)?d.date:''}));setApplied(a=>({...a,date:a.date.startsWith(month)?a.date:''}));}setPage(1);},[month,mode]);
  useEffect(()=>{
    let active=true;setError('');
    const params=new URLSearchParams({...context,month,mode,source:applied.hostId||applied.studioId||applied.attribution||context.ownerId||context.actualHostId||context.sessionId!==undefined?'live':applied.source,search:applied.search,studioId:applied.studioId,hostId:applied.hostId,attribution:applied.attribution,date,hour:applied.hour,page:String(page),size:String(size)});
    fetchApi<Data>('/api/admin/orders?'+params).then(r=>{if(!active)return;if(r.ok){setSnapshot({key,data:r});}else setError(r.err);});
    return()=>{active=false;};
  },[key,month,mode,applied.search,applied.studioId,applied.hostId,applied.attribution,applied.hour,date,page,size,context]);
  const data=snapshot?.key===key?snapshot.data:null;
  const loading=!data&&!error;
  const total=data?.totals;
  const metrics=tms?[['Total order TMS',total?.total],['GMV awal TMS',total?money(total.tmsRaw):undefined],['Host belum dipastikan',total?.unknown],['Terjadi saat backup',total?.backups]]:[['Total baris transaksi',total?.total],['GMV valid tersimpan',total?money(total.validGmv):undefined],['Order TMS',total?.tms],['Host belum dipastikan',total?.unknown]];
  const set=(field:keyof typeof initial,value:string)=>setDraft(d=>({...d,[field]:value}));
  const [y,m]=month.split('-').map(Number);
  const end=month+'-'+String(new Date(Date.UTC(y,m,0)).getUTCDate()).padStart(2,'0');
  const apply=()=>{setApplied({...draft,date:inRange(draft.date)?draft.date:''});setPage(1);};
  const reset=()=>{setDraft(initial);setApplied(initial);setContext({});setPage(1);};
  return <div className="admin-page-stack space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3"><div className="space-y-1"><p className="text-xs text-muted-foreground">Data TikTok / {tms?'TMS':'Transaksi'}</p><h1 className="font-semibold tracking-tight">{tms?'Data TMS':'Pusat Transaksi TikTok'}</h1><p className="text-sm text-muted-foreground">{tms?'Tidak Memenuhi Syarat: telusuri transaksi, host dan waktu order dalam WIB.':'Order LIVE, Video, Showcase dan lainnya yang telah diimpor; termasuk TMS.'}</p></div><div className="flex flex-wrap gap-2"><Link href="/dashboard/tms-analytics" className={buttonVariants({variant:'outline'})}>Analitik TMS</Link><Button variant="outline" onClick={()=>setRetry(n=>n+1)}><RefreshCw className="size-4"/> Muat ulang</Button><Link href={tms?'/dashboard/orders':'/dashboard/tms'} className={buttonVariants({variant:'default'})}>{tms?'Semua transaksi':'Lihat TMS'} <ArrowUpRight className="size-4"/></Link></div></div>
    <div className="admin-metric-grid grid gap-3">{metrics.map(([label,value])=><Card key={label}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="admin-metric-value mt-2 font-mono font-semibold">{value??'—'}</p><p className="mt-1 text-xs text-muted-foreground">Periode / filter aktif</p></CardContent></Card>)}</div>
    <div className="flex items-start gap-2 rounded-lg border border-border bg-card p-3 text-xs leading-relaxed text-muted-foreground"><AlertCircle className="mt-0.5 size-4 shrink-0"/><p>Atribusi host hanya berlaku untuk LIVE. Video dan Showcase tidak dibebankan kepada host. Host ditampilkan berdasarkan sesi yang tersimpan: backup yang sedang berlangsung pada waktu order diutamakan, lalu waktu aktual sesi utama. Jika hanya cocok slot, diberi label khusus. Order tanpa sesi, sesi tidak sesuai, atau backup bertumpuk tidak ditebak host-nya. Atribusi ini untuk penelusuran, tidak mengubah GMV atau tanggung jawab laporan. {tms?'GMV awal TMS bukan GMV valid dan bukan bukti kesalahan host.':''}</p></div>
    <Card><CardHeader><CardTitle>Filter transaksi</CardTitle><CardDescription>{context.from&&context.to?'Rentang analitik: '+fmtDate(context.from)+' ? '+fmtDate(context.to):'Periode '+month+' mengikuti pilihan bulan di topbar.'}</CardDescription></CardHeader><CardContent><form onSubmit={e=>{e.preventDefault();apply();}} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <label className="block space-y-1 text-sm font-medium">Jenis konten<select className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm" value={draft.hostId||draft.studioId||draft.attribution||context.ownerId||context.actualHostId||context.sessionId!==undefined?'live':draft.source} onChange={e=>set('source',e.target.value)} disabled={!!(draft.hostId||draft.studioId||draft.attribution||context.ownerId||context.actualHostId||context.sessionId!==undefined)}>{Object.entries(contentLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      <Input label="Cari order, produk, toko" value={draft.search} onChange={e=>set('search',e.target.value)} placeholder="ID order atau nama produk"/>
      <label className="space-y-1.5 text-sm"><span className="font-medium">Studio</span><select className="h-10 w-full rounded-lg border border-input bg-background px-3" value={draft.studioId} onChange={e=>set('studioId',e.target.value)}><option value="">Semua studio</option>{studios.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label className="space-y-1.5 text-sm"><span className="font-medium">{context.basis==='owner'?'Host pemilik sesi':'Host pada waktu order'}</span><select className="h-10 w-full rounded-lg border border-input bg-background px-3" value={draft.hostId} onChange={e=>set('hostId',e.target.value)}><option value="">Semua host</option><option value="__unknown__">Belum dipastikan</option>{hosts.map(h=><option key={h.id} value={h.id}>{h.name}{h.archived?' (arsip)':''}</option>)}</select></label>
      <Input label="Tanggal order" type="date" value={inRange(draft.date)?draft.date:''} min={context.from||month+'-01'} max={context.to||end} onChange={e=>set('date',e.target.value)}/>
      <label className="space-y-1.5 text-sm"><span className="font-medium">Dasar atribusi</span><select className="h-10 w-full rounded-lg border border-input bg-background px-3" value={draft.attribution} onChange={e=>set('attribution',e.target.value)}><option value="">Semua atribusi</option>{Object.entries(labels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
      <label className="space-y-1.5 text-sm"><span className="font-medium">Jam order WIB</span><select className="h-10 w-full rounded-lg border border-input bg-background px-3" value={draft.hour} onChange={e=>set('hour',e.target.value)}><option value="">Semua jam</option>{Array.from({length:24},(_,i)=><option key={i} value={String(i)}>{hhmm(i*60)} - {hhmm((i+1)*60)}</option>)}</select></label>
      <div className="flex flex-wrap items-end gap-2"><Button type="submit"><Search className="size-4"/> Terapkan</Button><Button type="button" variant="outline" onClick={reset}>Reset</Button></div>
    </form>{Object.keys(context).length>0&&<div className="mt-3 rounded-lg border border-border p-3 text-xs text-muted-foreground break-words">Filter dari analitik: {context.product!==undefined?'Produk: '+(context.product||'(Tanpa nama)')+' ? ':''}{context.store!==undefined?'Toko: '+(context.store||'(Tanpa toko)')+' ? ':''}{context.basis==='owner'?'Pemilik sesi':'Host aktual / slot'}{context.ownerId?' ? Pemilik sesi: '+(hosts.find(h=>h.id===context.ownerId)?.name||'Belum dipastikan'):''}{context.actualHostId?' ? Host aktual: '+(hosts.find(h=>h.id===context.actualHostId)?.name||'Belum dipastikan'):''}{context.sessionId!==undefined?' ? Sesi: '+(context.sessionId||'Tanpa sesi'):''}. Reset untuk menghapus filter ini.</div>}{optionError&&<p className="mt-2 text-xs text-warning">{optionError}</p>}</CardContent></Card>
    {error&&<div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error} <Button size="sm" variant="outline" onClick={()=>setRetry(n=>n+1)}>Coba lagi</Button></div>}
    {tms&&data&&context.basis!=='owner'&&<Card><CardHeader><CardTitle>Ringkasan TMS per host (LIVE)</CardTitle><CardDescription>Hanya LIVE sesuai filter, termasuk kategori belum dipastikan. Atribusi slot bukan bukti host sedang live.</CardDescription></CardHeader><CardContent>{data.groups.length===0?<p className="text-sm text-muted-foreground">Belum ada TMS pada filter ini.</p>:<div className="divide-y divide-border">{data.groups.map(g=><button key={g.hostId||'unknown'} className="flex w-full flex-wrap items-center justify-between gap-3 py-3 text-left hover:bg-muted/30" onClick={()=>{const v=g.hostId||'__unknown__';setDraft(d=>({...d,hostId:v}));setApplied(a=>({...a,hostId:v}));setPage(1);}}><span><strong className="text-sm">{g.hostName||'Belum dipastikan'}</strong><span className="block text-xs text-muted-foreground">{g.slotOrders} berdasarkan slot</span></span><span className="text-right"><strong className="font-mono text-sm">{g.orders} order</strong><span className="block text-xs text-muted-foreground">{money(g.rawGmv)}</span></span></button>)}</div>}</CardContent></Card>}
    <Card><CardHeader><CardTitle>{tms?'Daftar order TMS':'Daftar transaksi'}</CardTitle><CardDescription>{data?data.totals.total.toLocaleString('id-ID')+' order sesuai filter':loading?'Memuat data...':'Data tidak tersedia'}</CardDescription></CardHeader><CardContent className="p-0">
      {data&&data.orders.length>0?<><div className="divide-y divide-border xl:hidden">{data.orders.map(o=><article key={o.lineKey} className="space-y-3 p-4"><div className="flex flex-wrap justify-between gap-2"><div className="min-w-0"><p className="font-medium break-words">{o.productName||'-'}</p><p className="text-xs text-muted-foreground break-all">#{o.orderId} · {o.storeName}</p><p className="text-xs text-muted-foreground">{contentLabels[o.source as ContentScope]||o.source}{o.sku?' · SKU '+o.sku:''}</p></div><Status o={o}/></div><div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><div><p className="mb-1 text-xs text-muted-foreground">Studio & waktu order</p><p className="mb-1 text-sm font-medium">{o.studioName}</p><SessionTime o={o}/></div><div><p className="mb-1 text-xs text-muted-foreground">Host pada waktu order</p><HostAttribution o={o}/></div></div><div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-3 text-xs"><span>GMV awal <strong className="block font-mono">{money(o.rawGmv)}</strong></span><span>GMV valid <strong className="block font-mono">{money(o.gmv)}</strong></span><span>Qty / retur <strong className="block font-mono">{o.qty??'—'} / {o.returnedQty??'—'}</strong></span></div></article>)}</div>
      <div className="hidden overflow-x-auto xl:block"><table className="w-full text-left text-sm"><thead className="bg-muted/50 text-xs text-muted-foreground"><tr>{['Order / produk','Studio & waktu (WIB)','Host & atribusi','Status','GMV awal / valid','Qty / retur'].map(l=><th key={l} className="px-4 py-3">{l}</th>)}</tr></thead><tbody className="divide-y divide-border">{data.orders.map(o=><tr key={o.lineKey} className="align-top hover:bg-muted/20"><td className="max-w-[260px] px-4 py-3"><p className="font-medium">{o.productName||'-'}</p><p className="break-all text-xs text-muted-foreground">#{o.orderId}</p><p className="text-xs text-muted-foreground">{o.storeName}</p><p className="text-xs text-muted-foreground">{contentLabels[o.source as ContentScope]||o.source}{o.sku?' · SKU '+o.sku:''}</p></td><td className="px-4 py-3"><p className="mb-1 font-medium">{o.studioName}</p><SessionTime o={o}/></td><td className="px-4 py-3"><HostAttribution o={o}/></td><td className="px-4 py-3"><Status o={o}/></td><td className="px-4 py-3 font-mono text-xs"><p>{money(o.rawGmv)}</p><p className="mt-1 text-muted-foreground">{money(o.gmv)}</p></td><td className="px-4 py-3 font-mono text-xs">{o.qty??'—'} / {o.returnedQty??'—'}</td></tr>)}</tbody></table></div>
      <Pagination page={data.page} pageSize={data.size} totalItems={data.totals.total} totalPages={Math.max(1,Math.ceil(data.totals.total/data.size))} onPageChange={setPage} onPageSizeChange={n=>{setSize(n);setPage(1);}} pageSizeOptions={[10,25,50,100]}/></>:<p className="p-8 text-center text-sm text-muted-foreground">{loading?'Memuat transaksi...':error?'Gagal memuat data.':'Tidak ada transaksi sesuai filter. Import Excel TikTok terlebih dahulu jika belum ada data.'}</p>}
    </CardContent></Card>
  </div>;
}

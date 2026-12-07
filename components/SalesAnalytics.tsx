'use client';
import {TrendChart} from '@/components/StableCharts';

import { contentLabels, type ContentScope } from '@/lib/content-source';
import Link from 'next/link';
import { useEffect,useState } from 'react';
import { ArrowLeft,ArrowUpRight,RefreshCw,Search,Download } from 'lucide-react';
import { useMonth } from '@/components/providers/MonthProvider';
import { fetchApi,getHosts,getStudios } from '@/lib/api-service';
import type { Host,Studio } from '@/lib/types';
import type { loadSalesAnalytics,Dimension,SalesFilters } from '@/lib/sales-analytics';
import { fmtDate,hhmm,fmtTime } from '@/lib/time';
import { Card,CardHeader,CardTitle,CardDescription,CardContent } from '@/components/ui/card';
import { Button,buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';

type Data=Awaited<ReturnType<typeof loadSalesAnalytics>>;
type Item=Data['rows'][number];
type Filters={source:ContentScope;from:string;to:string;studioId:string;hostId:string;basis:'owner'|'actual';search:string};
type Product={product:string;store:string};
const num=(n:number)=>n.toLocaleString('id-ID');
const money=(n:number)=>'Rp '+num(n);
const rate=(n:{orders:number;tms:number})=>n.orders?(n.tms/n.orders*100).toLocaleString('id-ID',{maximumFractionDigits:2})+'%':'—';
const end=(month:string)=>{const [y,m]=month.split('-').map(Number);return month+'-'+String(new Date(Date.UTC(y,m,0)).getUTCDate()).padStart(2,'0');};
const fresh=(month:string):Filters=>({source:'all',from:month+'-01',to:end(month),studioId:'',hostId:'',basis:'owner',search:''});
const tabs:{id:Dimension;label:string}[]=[{id:'overview',label:'Ringkasan'},{id:'host',label:'Host'},{id:'product',label:'Produk'},{id:'store',label:'Toko'},{id:'studio',label:'Studio'},{id:'tms',label:'TMS'}];
const attributionLabels:Record<string,string>={actual:'Aktual',backup:'Backup',slot:'Berdasarkan slot',unmatched:'Tanpa sesi',invalid_link:'Sesi tidak sesuai',ambiguous:'Backup bertumpuk',outside:'Di luar sesi'};
function drill(f:Filters,product:Product|null,row?:Item,mode:'all'|'tms'='all',dim?:Dimension){
 const q=new URLSearchParams({source:f.source,from:f.from,to:f.to,studioId:f.studioId,hostId:f.hostId,basis:f.basis,search:f.search});
 if(product){q.set('product',product.product);q.set('store',product.store);}
 if(row&&dim==='history'){q.set('date',row.key);q.set('hour',row.secondary);q.set('studioId',row.studioId);q.set('ownerId',row.ownerId);q.set('actualHostId',row.actualId);q.set('attribution',row.attribution);q.set('sessionId',row.sessionId);}
 if(row&&(dim==='host'||dim==='product_host'||dim==='tms'))q.set('hostId',row.key);
 if(row&&dim==='overview')q.set('source',row.key);
 if(dim&&['host','studio','product_host','tms','history'].includes(dim))q.set('source','live');
 if(row&&dim==='studio')q.set('studioId',row.key);
 if(row&&dim==='store')q.set('store',row.key);
 return '/dashboard/'+(mode==='tms'?'tms':'orders')+'?'+q;
}
function Trend({data}:{data:Data}){
 return <Card><CardHeader><CardTitle>Tren GMV harian</CardTitle><CardDescription>GMV valid menurut tanggal order WIB</CardDescription></CardHeader><CardContent><TrendChart points={data.trend.map(r=>({label:r.date.slice(5),detail:fmtDate(r.date),value:r.gmv}))} format={money}/></CardContent></Card>;
}
function exportRows(rows:Item[],dim:Dimension){
 const safe=(v:unknown)=>{let s=String(v??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 const body=[['Kelompok / tanggal','Toko / jam','Studio','Pemilik sesi','Host aktual / slot','Atribusi','Order','TMS','Qty valid tercatat','GMV valid','Komisi valid'],...rows.map(r=>[dim==='history'?r.key:dim==='overview'?contentLabels[r.key as ContentScope]||r.key:dim==='host'||dim==='tms'||dim==='product_host'?r.hostName:dim==='studio'?r.studioName:r.key,dim==='history'?hhmm(Number(r.secondary)*60):r.secondary,dim==='history'?r.studioName:'',dim==='history'?r.ownerName:'',dim==='history'?r.actualName:'',dim==='history'?r.attribution:'',r.orders,r.tms,r.qty,r.gmv,r.commission])].map(r=>r.map(safe).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob(['\uFEFF'+body],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='analitik-'+dim+'-halaman.csv';a.click();URL.revokeObjectURL(url);
}

export function SalesAnalytics(){
 const {month}=useMonth();
 const [draft,setDraft]=useState(()=>fresh(month)),[applied,setApplied]=useState(()=>fresh(month));
 const [tab,setTab]=useState<Dimension>('overview'),[product,setProduct]=useState<Product|null>(null);
 const [detail,setDetail]=useState<'history'|'product_host'|'trend'>('history');
 const [hosts,setHosts]=useState<Host[]>([]),[studios,setStudios]=useState<Studio[]>([]);
 const [page,setPage]=useState(1),[size,setSize]=useState(25),[sort,setSort]=useState<SalesFilters['sort']>('gmv');
 const [retry,setRetry]=useState(0),[error,setError]=useState(''),[filterError,setFilterError]=useState(''),[optionError,setOptionError]=useState('');
 const [snapshot,setSnapshot]=useState<{key:string;data:Data}|null>(null);
 const dimension=product?(detail==='trend'?'product':detail):tab;
 const hostView=['host','studio','tms','product_host','history'].includes(dimension);
 const scope=hostView||applied.hostId||applied.studioId?'live':applied.source;
 const effective={...applied,source:scope as ContentScope};
 const key=JSON.stringify([applied,dimension,product,page,size,sort,retry]);
 useEffect(()=>{setDraft(fresh(month));setApplied(fresh(month));setPage(1);},[month]);
 useEffect(()=>{let active=true;Promise.all([getHosts(),getStudios(true)]).then(([h,s])=>{if(!active)return;if(h.ok)setHosts(h.hosts);if(s.ok)setStudios(s.studios);setOptionError(h.ok&&s.ok?'':'Sebagian opsi filter tidak tersedia.');});return()=>{active=false;};},[retry]);
 useEffect(()=>{let active=true;setError('');const q=new URLSearchParams({...applied,source:scope,dimension,page:String(page),size:String(size),sort});if(product){q.set('product',product.product);q.set('store',product.store);}
 fetchApi<Data>('/api/admin/sales-analytics?'+q).then(r=>{if(!active)return;if(r.ok)setSnapshot({key,data:r});else setError(r.err);});return()=>{active=false;};},[key,applied,scope,dimension,product,page,size,sort]);
 const data=snapshot?.key===key?snapshot.data:null;
 const apply=()=>{if(!draft.from||!draft.to||draft.from>draft.to||Date.parse(draft.to)-Date.parse(draft.from)>365*86400000){setFilterError('Rentang tanggal harus valid, maksimal 366 hari.');return;}setFilterError('');setApplied({...draft});setPage(1);};
 const chooseTab=(id:Dimension)=>{setTab(id);setProduct(null);setPage(1);setSort(id==='tms'?'tms':'gmv');};
 const chooseProduct=(r:Item)=>{setProduct({product:r.key,store:r.secondary});setDetail('trend');setPage(1);};
 const t=data?.totals;
 const title=product?(product.product||'(Tanpa nama produk)'):'Ringkasan penjualan';
 const history=dimension==='history';
 const rowName=(r:Item)=>dimension==='overview'?(contentLabels[r.key as ContentScope]||r.key):dimension==='studio'?r.studioName:dimension==='product'||dimension==='store'?r.key||'(Tanpa nama)':r.hostName;
 return <div className="admin-page-stack space-y-5">
 <div className="flex flex-wrap items-end justify-between gap-3"><div className="min-w-0 space-y-1">{product&&<Button variant="outline" size="sm" onClick={()=>chooseTab('product')}><ArrowLeft className="size-4"/> Kembali ke produk</Button>}<h1 className="break-words font-semibold tracking-tight">{title}</h1><p className="text-sm text-muted-foreground">{product?product.store||'(Tanpa toko)':'Penjualan dari Excel TikTok, berdasarkan tanggal pesanan (WIB).'}</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>setRetry(n=>n+1)}><RefreshCw className="size-4"/> Muat ulang</Button><Link className={buttonVariants({variant:'outline'})} href={drill(effective,product)}>Transaksi <ArrowUpRight className="size-4"/></Link></div></div>
 <Card><CardHeader><CardTitle>Periode penjualan</CardTitle><CardDescription>Filter berlaku pada ringkasan dan rincian penjualan.</CardDescription></CardHeader><CardContent><form className="grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();apply();}}>
 <Input label="Dari tanggal" type="date" value={draft.from} onChange={e=>setDraft(d=>({...d,from:e.target.value}))}/><Input label="Sampai tanggal" type="date" value={draft.to} onChange={e=>setDraft(d=>({...d,to:e.target.value}))}/>
 <label className="block space-y-1 text-sm font-medium">Jenis konten<select className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm" value={hostView||draft.hostId||draft.studioId?'live':draft.source} onChange={e=>setDraft(d=>({...d,source:e.target.value as ContentScope}))} disabled={hostView||!!draft.hostId||!!draft.studioId}>{Object.entries(contentLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
 <details className="admin-disclosure sm:col-span-2"><summary>Filter lanjutan</summary><div className="grid gap-3 p-3 sm:grid-cols-2"><label className="space-y-1.5 text-sm"><span className="font-medium">Studio</span><select className="h-10 w-full rounded-lg border border-input bg-background px-3" value={draft.studioId} onChange={e=>setDraft(d=>({...d,studioId:e.target.value}))}><option value="">Semua studio</option>{studios.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 <label className="space-y-1.5 text-sm"><span className="font-medium">Sudut pandang host</span><select className="h-10 w-full rounded-lg border border-input bg-background px-3" value={draft.basis} onChange={e=>setDraft(d=>({...d,basis:e.target.value as Filters['basis']}))}><option value="owner">Pemilik sesi</option><option value="actual">Host aktual / slot</option></select></label>
 <label className="space-y-1.5 text-sm"><span className="font-medium">Host</span><select className="h-10 w-full rounded-lg border border-input bg-background px-3" value={draft.hostId} onChange={e=>setDraft(d=>({...d,hostId:e.target.value}))}><option value="">Semua host</option><option value="__unknown__">Belum dipastikan</option>{hosts.map(h=><option key={h.id} value={h.id}>{h.name}{h.archived?' (arsip)':''}</option>)}</select></label>
 <Input label="Cari produk, toko atau ID order" value={draft.search} onChange={e=>setDraft(d=>({...d,search:e.target.value}))}/>
 </div></details><div className="flex flex-wrap items-end gap-2 sm:col-span-2"><Button type="submit"><Search className="size-4"/> Terapkan</Button><Button type="button" variant="outline" onClick={()=>{setDraft(fresh(month));setApplied(fresh(month));setFilterError('');setPage(1);}}>Reset</Button></div>
 </form>{(filterError||optionError)&&<p role="alert" className="mt-2 text-xs text-destructive">{filterError||optionError}</p>}<p className="mt-3 text-xs text-muted-foreground">Aktif: {contentLabels[scope]} · {fmtDate(applied.from)} – {fmtDate(applied.to)} · {applied.basis==='owner'?'Pemilik sesi':'Host aktual / slot'} · {applied.studioId?studios.find(s=>s.id===applied.studioId)?.name||applied.studioId:'Semua studio'} · {applied.hostId?hosts.find(h=>h.id===applied.hostId)?.name||'Host belum dipastikan':'Semua host'}{applied.search?' · pencarian: '+applied.search:''}</p></CardContent></Card>
 {error&&<div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
  <label className="flex flex-wrap items-center gap-2 text-sm font-medium">Lihat berdasarkan
   <select className="min-h-11 rounded-md border border-input bg-background px-3 text-sm" value={tab} onChange={e=>{const selected=tabs.find(x=>x.id===e.target.value);if(selected)chooseTab(selected.id);}}>
     {tabs.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}
   </select>
 </label>
 <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
   {[
     {label:'Penjualan non-TMS',value:t?money(t.gmv):'—',detail:contentLabels[scope]},
     {label:'Pesanan non-TMS',value:t?num(t.orders-t.tms):'—',detail:t?'Dari '+num(t.orders)+' pesanan':'Termasuk dalam proses'},
     {label:'Komisi penjualan',value:t?money(t.commission):'—',detail:'Aktual + estimasi non-TMS'},
     {label:'Tidak memenuhi syarat',value:t?num(t.tms):'—',detail:t?rate(t)+' dari seluruh pesanan':'TMS'},
   ].map(item=><Card key={item.label}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{item.label}</p><p className="admin-metric-value mt-2 font-semibold break-words">{item.value}</p><p className="mt-1 text-xs text-muted-foreground">{item.detail}</p></CardContent></Card>)}
 </div>
 <p className="text-xs text-muted-foreground">{t?num(t.hosts)+' host terkait. ':''}Komisi penjualan dapat berupa estimasi dan belum tentu sudah dibayar. Filter host/studio khusus LIVE. <Link href="/dashboard/finance" className="font-medium text-foreground underline underline-offset-2">Lihat komisi dibayar & saldo</Link>.</p>
 <p className="text-xs leading-relaxed text-muted-foreground">Angka berasal dari transaksi yang terimpor, bukan hasil sesi manual. GMV, komisi, dan qty tidak termasuk TMS; total order mencakup TMS. Kuantitas hanya dari data yang tersedia. Video/Showcase tidak memiliki atribusi host. Host aktual berdasarkan waktu order dan backup; kecocokan slot tidak membuktikan host sedang live.</p>
 {product&&<div className="flex flex-wrap gap-2">{([{id:'trend',name:'Tren semua konten'},{id:'history',name:'Riwayat LIVE'},{id:'product_host',name:'Per host (LIVE)'}] as const).map(x=><Button key={x.id} size="sm" variant={detail===x.id?'default':'outline'} onClick={()=>{setDetail(x.id);setPage(1);}}>{x.name}</Button>)}<Link className={buttonVariants({variant:'outline',size:'sm'})} href={drill(effective,product,undefined,'tms')}>TMS produk <ArrowUpRight className="size-3"/></Link></div>}
 {data&&(tab==='overview'||(product&&detail==='trend'))&&<Trend data={data}/>}
 {tab==='tms'&&!product&&<div className="flex flex-wrap gap-2"><Link className={buttonVariants({variant:'outline',size:'sm'})} href={drill(effective,null,undefined,'tms')}>Daftar TMS sesuai filter</Link><Link className={buttonVariants({variant:'outline',size:'sm'})} href="/dashboard/tms-analytics">Analitik TMS lanjutan (filter bulanan)</Link></div>}
 {tab==='host'&&!product&&<Link className={buttonVariants({variant:'outline',size:'sm'})} href="/dashboard/analytics/ranking">Peringkat historis & ekspor lama</Link>}
 {!(product&&detail==='trend')&&<details key={dimension+String(product?.product??'')} open={tab!=='overview'||!!product} className="admin-disclosure"><summary>{tab==='overview'?'Rincian per jenis konten':'Rincian penjualan'}</summary><div className="p-3"><Card><CardHeader><CardTitle>{history?'Riwayat LIVE per tanggal, jam, studio dan sesi':product?'Performa produk per host':tab==='overview'?'Ringkasan per jenis konten':tab==='tms'?'TMS per host':tabs.find(x=>x.id===tab)?.label}</CardTitle><CardDescription>{data?num(data.total)+' kelompok sesuai filter':error?'Data tidak tersedia':'Memuat data...'}</CardDescription></CardHeader><CardContent className="space-y-3">
 <div className="flex flex-wrap items-center justify-between gap-2">{!history&&<label className="flex items-center gap-2 text-xs">Urutkan <select className="h-9 rounded-lg border border-input bg-background px-2" value={sort} onChange={e=>{setSort(e.target.value as SalesFilters['sort']);setPage(1);}}><option value="gmv">GMV valid</option><option value="orders">Total order</option><option value="tms">Jumlah TMS</option></select></label>}<Button variant="outline" size="sm" disabled={!data?.rows.length} onClick={()=>data&&exportRows(data.rows,dimension)}><Download className="size-4"/> CSV halaman ini</Button></div>
 {data?.rows.length? <><div className="divide-y divide-border xl:hidden">{data.rows.map((r,i)=><article key={i} className="space-y-2 py-3"><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0">{history?<><strong>{fmtDate(r.key)} · {hhmm(Number(r.secondary)*60)}–{hhmm((Number(r.secondary)+1)*60)} WIB</strong><p className="text-xs text-muted-foreground">{r.studioName} · Order {fmtTime(r.firstAt)}–{fmtTime(r.lastAt)}</p><p className="text-sm">Pemilik sesi: {r.ownerName}</p><p className="text-sm">Host aktual / slot: {r.actualName}</p><Badge variant={r.attribution==='actual'||r.attribution==='backup'?'success':'secondary'}>{attributionLabels[r.attribution]||r.attribution}</Badge></>:<><strong className="break-words">{rowName(r)}</strong>{dimension==='product'&&<p className="text-xs text-muted-foreground">{r.secondary||'(Tanpa toko)'} · {r.hosts} host</p>}</>}</div>{dimension==='product'?<Button size="sm" variant="outline" onClick={()=>chooseProduct(r)}>Detail</Button>:<Link className={buttonVariants({variant:'outline',size:'sm'})} href={drill(effective,product,r,tab==='tms'?'tms':'all',dimension)}>Order</Link>}</div><div className="grid grid-cols-2 gap-2 text-xs">{[['Order',num(r.orders)],['TMS',num(r.tms)+' ('+rate(r)+')'],['Qty valid tercatat',num(r.qty)],['GMV valid',money(r.gmv)],['Komisi valid',money(r.commission)]].map(([l,v])=><div key={l}><span className="text-muted-foreground">{l}</span><strong className="block font-mono break-words">{v}</strong></div>)}</div></article>)}</div>
 <div className="hidden overflow-x-auto xl:block"><table className="w-full text-left text-sm"><thead className="bg-muted/50 text-xs text-muted-foreground"><tr>{(history?['Tanggal & jam order WIB','Studio / slot sesi','Pemilik sesi','Host aktual / slot','Atribusi']:['Kelompok',...(dimension==='product'?['Toko','Host']:[])]).concat(['Order','TMS / rate','Qty valid tercatat','GMV valid','Komisi','Aksi']).map(l=><th key={l} className="px-3 py-3">{l}</th>)}</tr></thead><tbody className="divide-y divide-border">{data.rows.map((r,i)=><tr key={i} className="align-top">{history?<><td className="px-3 py-3"><p>{fmtDate(r.key)}</p><p className="font-mono text-xs">{hhmm(Number(r.secondary)*60)}–{hhmm((Number(r.secondary)+1)*60)}</p><p className="text-xs text-muted-foreground">{fmtTime(r.firstAt)}–{fmtTime(r.lastAt)}</p></td><td className="px-3 py-3">{r.studioName}<p className="text-xs text-muted-foreground">{r.sessionStart!==null&&r.sessionEnd!==null?hhmm(r.sessionStart)+'–'+hhmm(r.sessionEnd):'Tanpa slot sesi'}</p></td><td className="px-3 py-3">{r.ownerName}</td><td className="px-3 py-3">{r.actualName}</td><td className="px-3 py-3"><Badge variant={r.attribution==='actual'||r.attribution==='backup'?'success':'secondary'}>{attributionLabels[r.attribution]||r.attribution}</Badge></td></>:<><td className="max-w-[260px] px-3 py-3 font-medium break-words">{dimension==='product'?<button className="text-left hover:underline" onClick={()=>chooseProduct(r)}>{rowName(r)}</button>:rowName(r)}</td>{dimension==='product'&&<><td className="px-3 py-3">{r.secondary||'(Tanpa toko)'}</td><td className="px-3 py-3">{r.hosts}</td></>}</>}<td className="px-3 py-3 font-mono text-xs">{num(r.orders)}</td><td className="px-3 py-3 font-mono text-xs">{num(r.tms)} / {rate(r)}</td><td className="px-3 py-3 font-mono text-xs">{num(r.qty)}</td><td className="px-3 py-3 font-mono text-xs">{money(r.gmv)}</td><td className="px-3 py-3 font-mono text-xs">{money(r.commission)}</td><td className="px-3 py-3">{dimension==='product'?<Button variant="outline" size="sm" onClick={()=>chooseProduct(r)}>Detail</Button>:<Link className={buttonVariants({variant:'outline',size:'sm'})} href={drill(effective,product,r,tab==='tms'?'tms':'all',dimension)}>Order</Link>}</td></tr>)}</tbody></table></div>
 <Pagination page={data.page} pageSize={data.size} totalItems={data.total} totalPages={Math.max(1,Math.ceil(data.total/data.size))} onPageChange={setPage} onPageSizeChange={n=>{setSize(n);setPage(1);}} pageSizeOptions={[10,25,50,100]}/></>:<p className="py-8 text-center text-sm text-muted-foreground">{error?'Gagal memuat data.':data?'Tidak ada transaksi sesuai filter.':'Memuat analitik...'}</p>}
 </CardContent></Card></div></details>}
 </div>;
}

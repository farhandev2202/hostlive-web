'use client';

import { contentLabels, type ContentScope } from '@/lib/content-source';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Plus, RefreshCw, ArrowUpRight, Star } from 'lucide-react';
import { useMonth } from '@/components/providers/MonthProvider';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input, fieldClass } from '@/components/ui/input';
import { Pagination, usePagination } from '@/components/ui/pagination';
import { Badge } from '@/components/ui/badge';
import { fetchApi } from '@/lib/api-service';
import { fmtDate } from '@/lib/time';
import { type SupplierSalesReport, type SupplierSalesPeriod } from '@/lib/supplier-sales';

type Data = SupplierSalesReport & {products:{product:string;store:string;orders:number;gmv:number;qty:number}[]};
type Store = Data['stores'][number];
type View = 'ranking' | 'analysis' | 'comparison';
const money=(n:number)=>'Rp '+n.toLocaleString('id-ID');
const count=(n:number)=>n.toLocaleString('id-ID');
const pct=(n:number|null)=>n===null?'—':n.toLocaleString('id-ID',{maximumFractionDigits:1})+'%';
const storeLabel=(name:string)=>name||'Nama toko belum tersedia';
const growthLabel=(n:number|null)=>n===null?'—':(n>0?'+':'')+pct(n);
const rangeLabel=(r:{from:string;to:string})=>fmtDate(r.from)+' – '+fmtDate(r.to);
const views=[{id:'ranking',label:'Top Penjualan'},{id:'analysis',label:'Analisis'},{id:'comparison',label:'Perbandingan'}] as const;
const endpoint='/api/admin/supplier-sales';

export function SupplierSales(){
  const {month}=useMonth();
  const [kind,setKind]=useState<SupplierSalesPeriod>('month');
  const [source,setSource]=useState<ContentScope>('all');
  const [view,setView]=useState<View>('ranking');
  return <section className="admin-page-stack w-full min-w-0 space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1"><h1 className="font-semibold tracking-tight">Penjualan Supplier</h1><p className="text-sm text-muted-foreground">Performa toko berdasarkan Nama toko dari Excel TikTok (LIVE, Video, Showcase).</p></div>
      <Link className={buttonVariants({variant:'outline'})} href="/dashboard/suppliers">Master Supplier <ArrowUpRight className="size-4" aria-hidden="true"/></Link>
    </header>
    <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-border bg-card p-4">
      <div className="space-y-1"><p className="text-xs text-muted-foreground">Periode acuan</p><strong className="text-sm">{month}</strong><p className="text-xs text-muted-foreground">Ubah bulan melalui topbar.</p></div>
      <div className="grid w-full grid-cols-3 gap-2 sm:w-auto" role="group" aria-label="Jenis periode">{([{id:'month',label:'Bulanan'},{id:'quarter',label:'Kuartalan'},{id:'year',label:'Tahunan'}] as const).map(p=><Button key={p.id} type="button" variant={kind===p.id?'default':'outline'} aria-pressed={kind===p.id} className="min-w-0 px-2" onClick={()=>setKind(p.id)}>{p.label}</Button>)}</div>
    </div>
    <div className="max-w-sm"><label className="block space-y-1 text-sm font-medium">Jenis konten<select className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm" value={source} onChange={e=>setSource(e.target.value as ContentScope)} disabled={false}>{Object.entries(contentLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label></div>
    <SupplierReport key={month+':'+kind+':'+source} month={month} kind={kind} source={source} view={view} setView={setView}/>
  </section>;
}

function SupplierReport({month,kind,source,view,setView}:{month:string;kind:SupplierSalesPeriod;source:ContentScope;view:View;setView:(view:View)=>void}){
  const [selected,setSelected]=useState<string|null>(null);
  const [retry,setRetry]=useState(0);
  const [snapshot,setSnapshot]=useState<{key:string;data:Data}|null>(null);
  const [loadError,setLoadError]=useState<{key:string;message:string}|null>(null);
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState('all');
  const [sort,setSort]=useState('gmv');
  const [register,setRegister]=useState<string|null>(null);
  const [address,setAddress]=useState('');
  const [formError,setFormError]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const pending=useRef(false);
  const formRef=useRef<HTMLFormElement>(null);
  const returnFocus=useRef<HTMLElement|null>(null);
  const effectiveStore=view==='analysis'?selected:null;
  const key=JSON.stringify([month,kind,source,effectiveStore,retry]);
  useEffect(()=>{
    let active=true;
    const q=new URLSearchParams({month,kind,source});
    if(effectiveStore!==null)q.set('store',effectiveStore);
    fetchApi<Data>(endpoint+'?'+q,{cache:'no-store'}).then(result=>{
      if(!active)return;
      if(result.ok){setSnapshot({key,data:result});setLoadError(null)}
      else setLoadError({key,message:result.err});
    });
    return()=>{active=false};
  },[key,month,kind,source,effectiveStore]);
  useEffect(()=>{if(register!==null)formRef.current?.querySelector('textarea')?.focus()},[register]);
  const data=snapshot?.key===key?snapshot.data:null;
  const loading=!data&&loadError?.key!==key;
  const stores=(data?.stores??[]).filter(s=>s.current.hasData);
  const ranks=new Map(stores.map((s,i)=>[s.name,i+1]));
  const visible=stores.filter(s=>storeLabel(s.name).toLocaleLowerCase('id-ID').includes(search.trim().toLocaleLowerCase('id-ID'))&&(filter==='all'||(filter==='registered'?!!s.supplierId:!s.supplierId&&!s.ambiguous&&!!s.name))).sort((a,b)=>sort==='orders'?b.current.validOrders-a.current.validOrders||b.current.gmv-a.current.gmv:sort==='rating'?(b.rating??0)-(a.rating??0)||b.current.gmv-a.current.gmv:b.current.gmv-a.current.gmv||b.current.orders-a.current.orders);
  const pager=usePagination(visible,10);
  const comparisonRows=(data?.stores??[]).filter(s=>s.current.hasData||s.previous.hasData);
  const comparisonPager=usePagination(comparisonRows,10);
  function choose(next:View){setView(next);setRegister(null);setFormError('');}
  function closeRegister(){setRegister(null);setFormError('');requestAnimationFrame(()=>returnFocus.current?.focus())}
  function openRegister(name:string,element:HTMLElement){returnFocus.current=element;setRegister(name);setAddress('');setFormError('');setMessage('')}
  async function saveSupplier(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(register===null||pending.current)return;
    if(!address.trim()||address.trim().length>500){setFormError('Alamat wajib diisi (maksimal 500 karakter).');return}
    pending.current=true;setBusy(true);setFormError('');
    try{
      const result=await fetchApi('/api/admin/suppliers',{method:'POST',body:JSON.stringify({name:register,address:address.trim(),fromSales:true})});
      if(!result.ok){setFormError(result.err);return;}
      setMessage('Supplier '+register+' berhasil terdaftar.');closeRegister();setRetry(n=>n+1);
    }finally{pending.current=false;setBusy(false)}
  }
  const analyzedStore=data?.stores.find(s=>s.name===selected);
  const trendMax=Math.max(1,...(data?.trend??[]).map(x=>x.gmv));
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2"><nav className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-3" aria-label="Laporan supplier">{views.map(v=><Button key={v.id} variant={view===v.id?'default':'outline'} aria-pressed={view===v.id} type="button" disabled={busy} onClick={()=>choose(v.id)}>{v.label}</Button>)}</nav><Button type="button" variant="outline" disabled={loading||busy} onClick={()=>setRetry(n=>n+1)}><RefreshCw className="size-4" aria-hidden="true"/> Muat ulang</Button></div>
    {message&&<p role="status" className="text-sm text-success">{message} <Link href="/dashboard/suppliers" className="underline">Buka master Supplier</Link></p>}
    {loadError?.key===key&&<p role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{loadError.message}</p>}
    {loading&&<p role="status" className="py-10 text-center text-sm text-muted-foreground">Memuat penjualan supplier...</p>}
    {data&&<>
      <p className="text-xs text-muted-foreground">{rangeLabel(data.plan.current)} · {contentLabels[source]} · Semua akun · Pesanan TMS tidak termasuk GMV dan komisi valid.</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[{label:'GMV valid',value:money(data.current.gmv)},{label:'Komisi penjualan',value:money(data.current.commission)},{label:'Order valid / total',value:count(data.current.validOrders)+' / '+count(data.current.orders)},{label:'Nama toko aktif',value:count(stores.filter(s=>s.name).length)}].map(m=><Card key={m.label}><CardContent className="space-y-2 p-4"><p className="text-xs text-muted-foreground">{m.label}</p><strong className="admin-metric-value block break-words tabular-nums">{m.value}</strong></CardContent></Card>)}</div>
      {view==='ranking'&&<>
        {register!==null&&<Card><CardHeader><CardTitle>Daftarkan supplier</CardTitle><CardDescription>Nama toko diambil langsung dari Excel. Lengkapi alamat asli.</CardDescription></CardHeader><CardContent><form ref={formRef} onSubmit={saveSupplier} className="space-y-4">
          <Input label="Nama toko" id="register-store" value={register} readOnly/>
          <label className="block space-y-1 text-sm font-medium">Alamat<textarea required maxLength={500} rows={3} value={address} onChange={e=>setAddress(e.target.value)} disabled={busy} className={fieldClass+' mt-1 block resize-y p-3'}/></label>
          {formError&&<p role="alert" className="text-sm text-destructive">{formError}</p>}
          <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={closeRegister}>Batal</Button><Button type="submit" isLoading={busy}>Simpan ke Supplier</Button></div>
        </form></CardContent></Card>}
        <Card><CardHeader><CardTitle>Ranking toko</CardTitle><CardDescription>Peringkat berdasarkan GMV valid. Rating internal berdasarkan persentase order valid.</CardDescription></CardHeader><CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Input aria-label="Cari nama toko" placeholder="Cari nama toko" value={search} onChange={e=>{setSearch(e.target.value);pager.setPage(1)}}/>
            <select aria-label="Status master supplier" className={fieldClass+' h-10 px-3'} value={filter} onChange={e=>{setFilter(e.target.value);pager.setPage(1)}}><option value="all">Semua toko</option><option value="registered">Terdaftar</option><option value="unregistered">Belum terdaftar</option></select>
            <select aria-label="Urutkan ranking" className={fieldClass+' h-10 px-3'} value={sort} onChange={e=>{setSort(e.target.value);pager.setPage(1)}}><option value="gmv">Urutkan GMV</option><option value="orders">Urutkan order valid</option><option value="rating">Urutkan rating</option></select>
          </div>
          {!visible.length?<p className="py-8 text-center text-sm text-muted-foreground">Belum ada data toko sesuai filter.</p>:<div className="divide-y divide-border rounded-lg border border-border">
            {pager.pagedItems.map(s=><article key={s.name} className="grid min-w-0 gap-3 p-4 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
              <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)]">
                <div className="min-w-0"><p className="text-xs text-muted-foreground">#{ranks.get(s.name)} GMV</p><h3 className="break-words text-sm font-semibold">{storeLabel(s.name)}</h3><MasterStatus store={s}/></div>
                <div><p className="text-xs text-muted-foreground">GMV / komisi</p><strong className="block break-words text-sm tabular-nums">{money(s.current.gmv)}</strong><p className="break-words text-xs text-muted-foreground">{money(s.current.commission)}</p></div>
                <div><p className="text-xs text-muted-foreground">Order valid / total</p><strong className="text-sm tabular-nums">{count(s.current.validOrders)} / {count(s.current.orders)}</strong><p className="text-xs text-muted-foreground">TMS {pct(s.current.tmsRate)} · {count(s.qty)} pcs tercatat</p></div>
                <div><p className="text-xs text-muted-foreground">Rating</p><Rating store={s}/></div>
              </div>
              <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>{setSelected(s.name);choose('analysis')}}>Analisis</Button>{s.name&&!s.supplierId&&!s.ambiguous&&<Button type="button" size="sm" disabled={busy} onClick={e=>openRegister(s.name,e.currentTarget)}><Plus className="size-4" aria-hidden="true"/> Daftarkan</Button>}{s.supplierId&&<Link href="/dashboard/suppliers" className={buttonVariants({size:'sm',variant:'outline'})}>Supplier</Link>}</div>
            </article>)}
          </div>}
          <Pagination page={pager.page} pageSize={pager.pageSize} totalItems={pager.totalItems} totalPages={pager.totalPages} onPageChange={pager.setPage} onPageSizeChange={pager.setPageSize}/>
        </CardContent></Card>
        <details className="admin-disclosure"><summary>Dasar rating supplier</summary><div className="space-y-2 p-3 text-xs text-muted-foreground"><p>Rating internal = persentase order valid. Minimal 10 order pada periode. 5 bintang ≥95%; 4 ≥90%; 3 ≥80%; 2 ≥60%; 1 di bawah 60%. Ini bukan rating pelanggan TikTok atau penilaian kualitas produk.</p><p>Nama toko dicocokkan persis dengan master Supplier (setelah trim). Perbedaan ejaan atau kapitalisasi tidak digabung otomatis; jika nama master diubah, gunakan kembali nama asli Excel agar tetap cocok. Nama kosong tidak bisa didaftarkan.</p></div></details>
      </>}
      {view==='analysis'&&<>
        <Card><CardContent className="space-y-3 p-4"><label className="block space-y-1 text-sm font-medium">Toko yang dianalisis<select className={fieldClass+' mt-1 block h-10 px-3'} value={selected===null?'all':'store:'+selected} onChange={e=>setSelected(e.target.value==='all'?null:e.target.value.slice(6))}><option value="all">Semua toko</option>{data.stores.map(s=><option value={'store:'+s.name} key={s.name}>{storeLabel(s.name)}</option>)}</select></label>
          {analyzedStore&&<div className="grid gap-2 sm:grid-cols-3"><div><p className="text-xs text-muted-foreground">GMV toko</p><strong>{money(analyzedStore.current.gmv)}</strong></div><div><p className="text-xs text-muted-foreground">Komisi toko</p><strong>{money(analyzedStore.current.commission)}</strong></div><div><p className="text-xs text-muted-foreground">Rating</p><Rating store={analyzedStore}/></div></div>}
        </CardContent></Card>
        <div className="grid gap-4 xl:grid-cols-2">
          <Card><CardHeader><CardTitle>Tren GMV</CardTitle><CardDescription>{selected===null?'Semua toko':storeLabel(selected)} · {kind==='month'?'Harian':'Bulanan'}</CardDescription></CardHeader><CardContent className="space-y-3">{data.trend.map(t=><div key={t.from} className="space-y-1"><div className="flex flex-wrap justify-between gap-2 text-xs"><span>{kind==='month'?fmtDate(t.from):t.label}</span><strong className="tabular-nums">{t.hasData?money(t.gmv):'Belum ada data'}</strong></div><div className="h-2 overflow-hidden rounded bg-muted" aria-hidden="true"><div className="h-full bg-primary" style={{width:Math.max(0,t.gmv/trendMax*100)+'%'}}/></div></div>)}</CardContent></Card>
          <Card><CardHeader><CardTitle>10 produk terlaris</CardTitle><CardDescription>Produk dengan GMV valid terbesar pada pilihan toko.</CardDescription></CardHeader><CardContent className="divide-y divide-border">{data.products.length?data.products.map((p,i)=><div className="flex flex-wrap justify-between gap-2 py-3 text-sm" key={p.store+':'+p.product}><div className="min-w-0 flex-1"><strong className="break-words">{i+1}. {p.product||'Nama produk belum tersedia'}</strong><p className="break-words text-xs text-muted-foreground">{storeLabel(p.store)} · {count(p.orders)} order · {count(p.qty)} pcs</p></div><strong className="break-words tabular-nums">{money(p.gmv)}</strong></div>):<p className="text-sm text-muted-foreground">Belum ada produk valid.</p>}</CardContent></Card>
        </div>
      </>}
      {view==='comparison'&&<Card><CardHeader><CardTitle>Perbandingan GMV antarperiode</CardTitle><CardDescription>{rangeLabel(data.plan.comparison)} dibanding {rangeLabel(data.plan.previous)}. Periode berjalan dibandingkan dengan jumlah hari setara jika tersedia.</CardDescription></CardHeader><CardContent className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-3">{[{label:'Periode saat ini',value:data.comparison.hasData?money(data.comparison.gmv):'—'},{label:'Periode sebelumnya',value:data.previous.hasData?money(data.previous.gmv):'—'},{label:'Perubahan GMV',value:data.comparison.hasData&&data.previous.hasData&&data.previous.gmv>0?growthLabel((data.comparison.gmv-data.previous.gmv)/data.previous.gmv*100):'—'}].map(m=><div key={m.label} className="rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground">{m.label}</p><strong className="block break-words tabular-nums">{m.value}</strong></div>)}</div>
        {!comparisonRows.length?<p className="py-6 text-center text-sm text-muted-foreground">Belum ada data untuk dibandingkan.</p>:<div className="divide-y divide-border rounded-lg border border-border">{comparisonPager.pagedItems.map(s=><div key={s.name} className="grid min-w-0 gap-2 p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)]"><div className="min-w-0"><strong className="break-words text-sm">{storeLabel(s.name)}</strong><p className="text-xs text-muted-foreground">Order valid {s.comparable.hasData?count(s.comparable.validOrders):'—'} vs {s.previous.hasData?count(s.previous.validOrders):'—'}</p></div><div><p className="text-xs text-muted-foreground">Saat ini</p><strong className="text-sm tabular-nums">{s.comparable.hasData?money(s.comparable.gmv):'—'}</strong><p className="text-xs text-muted-foreground">Komisi {s.comparable.hasData?money(s.comparable.commission):'—'}</p></div><div><p className="text-xs text-muted-foreground">Sebelumnya</p><strong className="text-sm tabular-nums">{s.previous.hasData?money(s.previous.gmv):'—'}</strong><p className="text-xs text-muted-foreground">Komisi {s.previous.hasData?money(s.previous.commission):'—'}</p></div><div><p className="text-xs text-muted-foreground">Pertumbuhan GMV</p><strong className={'text-sm tabular-nums '+(s.growth===null?'text-muted-foreground':s.growth<0?'text-destructive':'text-success')}>{growthLabel(s.growth)}</strong></div></div>)}</div>}
        <Pagination page={comparisonPager.page} pageSize={comparisonPager.pageSize} totalItems={comparisonPager.totalItems} totalPages={comparisonPager.totalPages} onPageChange={comparisonPager.setPage} onPageSizeChange={comparisonPager.setPageSize}/>
        <p className="text-xs text-muted-foreground">Tanda — berarti belum ada data atau pembanding bernilai nol, bukan penurunan pasti.</p>
      </CardContent></Card>}
    </>}
    <p className="text-xs text-muted-foreground">Penjualan menggunakan baris order/SKU yang diimpor menurut jenis konten. Kuantitas hanya yang tercatat. Data LIVE lama dipertahankan sampai Excel lengkap tersedia. Komisi penjualan bukan komisi cair di Keuangan.</p>
  </>;
}
function Rating({store}:{store:Store}){
  return store.rating===null?<span className="text-xs text-muted-foreground">Data belum cukup</span>:<span className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums"><Star className="size-4 text-warning" aria-hidden="true"/>{store.rating}/5</span>;
}
function MasterStatus({store}:{store:Store}){
  return <Badge variant={store.supplierId?'success':store.ambiguous?'warning':'secondary'}>{store.supplierId?'Terdaftar':store.ambiguous?'Nama ganda':store.name?'Belum terdaftar':'Tidak ada nama'}</Badge>;
}

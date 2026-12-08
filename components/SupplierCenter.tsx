'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Plus, RefreshCw, Store, Package } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Input, fieldClass } from '@/components/ui/input';
import { Button, buttonVariants } from '@/components/ui/button';
import { Pagination, usePagination } from '@/components/ui/pagination';
import { fetchApi } from '@/lib/api-service';
import { jakartaDate } from '@/lib/time';
import { parseSupplier, parseSample, sampleValue, sampleOwnershipLabels,type SampleOwnership,type Supplier, type Sample } from '@/lib/supplier-types';

type View = 'suppliers' | 'samples';
type Data = { suppliers: Supplier[]; samples: Sample[] };
type Form = { id: string; name: string; address: string; supplierId: string; product: string; quantity: string; unitPrice: string; receivedDate: string; note: string; ownership:SampleOwnership|"";dueDate:string;returnedDate:string;rentalFee:string;terms:string };
const blank = (): Form => ({ id:'',name:'',address:'',supplierId:'',product:'',quantity:'1',unitPrice:'',receivedDate:jakartaDate(),note:'',ownership:'',dueDate:'',returnedDate:'',rentalFee:'',terms:'' });
const dateLabel = (date: string) => new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
const count = (n: number) => n.toLocaleString('id-ID');
const money = (n: bigint | number | string) => 'Rp '+BigInt(n).toLocaleString('id-ID');

export function SupplierCenter({ view }: { view: View }) {
  const sampleView = view === 'samples';
  const endpoint = sampleView ? '/api/admin/samples' : '/api/admin/suppliers';
  const title = sampleView ? 'Sample' : 'Supplier';
  const [data,setData] = useState<Data | null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const [search,setSearch] = useState('');
  const [filter,setFilter] = useState('');
  const [ownershipFilter,setOwnershipFilter]=useState('');
  const [retry,setRetry] = useState(0);
  const [form,setForm] = useState<Form | null>(null);
  const [formError,setFormError] = useState('');
  const [busy,setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const pending = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const load = async () => {
      const suppliers = await fetchApi<{suppliers:Supplier[]}>('/api/admin/suppliers',{cache:'no-store'});
      const samples = sampleView ? await fetchApi<{samples:Sample[]}>('/api/admin/samples',{cache:'no-store'}) : {ok:true as const,samples:[]};
      if (cancelled) return;
      if (!suppliers.ok || !samples.ok) {
        setError(!suppliers.ok ? suppliers.err : !samples.ok ? samples.err : 'Gagal memuat data.');
        setData(null);
      } else setData({suppliers:suppliers.suppliers,samples:samples.samples});
      setLoading(false);
    };
    void load();
    return () => { cancelled = true; };
  },[sampleView,retry]);

  const editingId = form?.id;
  useEffect(() => { if(editingId !== undefined) formRef.current?.querySelector<HTMLElement>('input,select')?.focus(); },[editingId]);
  const needle = search.trim().toLocaleLowerCase('id-ID');
  const visible: (Supplier | Sample)[] = sampleView
    ? (data?.samples ?? []).filter(s => (!filter || s.supplierId === filter) && (!ownershipFilter||s.ownership===ownershipFilter) && [s.product,s.supplierName,s.note].some(v=>v.toLocaleLowerCase('id-ID').includes(needle)))
    : (data?.suppliers ?? []).filter(s => [s.name,s.address].some(v=>v.toLocaleLowerCase('id-ID').includes(needle)));
  const pager = usePagination(visible,10);
  const patch = (changes: Partial<Form>) => setForm(old => old ? {...old,...changes} : old);
  const close = () => { setForm(null);setFormError('');requestAnimationFrame(()=>returnFocus.current?.focus()); };

  function open(row?: Supplier | Sample) {
    setMessage('');setFormError('');
    if (!row) { setForm(blank());return; }
    setForm('product' in row
      ? {...blank(),id:row.id,supplierId:row.supplierId,product:row.product,quantity:String(row.quantity),unitPrice:row.unitPrice===null?'':String(row.unitPrice),receivedDate:row.receivedDate,note:row.note,ownership:row.ownership,dueDate:row.dueDate??"",returnedDate:row.returnedDate??"",rentalFee:row.rentalFee===null?"":String(row.rentalFee),terms:row.terms}
      : {...blank(),id:row.id,name:row.name,address:row.address});
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form || pending.current) return;
    const parsed = sampleView ? parseSample({...form,quantity:Number(form.quantity),unitPrice:form.unitPrice.trim()===''?null:Number(form.unitPrice),dueDate:form.dueDate||null,returnedDate:form.returnedDate||null,rentalFee:form.rentalFee.trim()===''?null:Number(form.rentalFee)}) : parseSupplier(form);
    if (!parsed.ok) {setFormError(parsed.error);return;}
    pending.current = true;setBusy(true);setFormError('');setMessage('');
    try {
      const result = await fetchApi(endpoint,{method:form.id?'PATCH':'POST',body:JSON.stringify({...parsed.value,id:form.id})});
      if (!result.ok) {setFormError(result.err);return;}
      setMessage(title+' berhasil disimpan.');
      close();setRetry(v=>v+1);
    } finally {pending.current=false;setBusy(false);}
  }

  async function remove(row: Supplier | Sample) {
    if (pending.current || !window.confirm('Hapus '+('product' in row?row.product:row.name)+'?')) return;
    pending.current=true;setBusy(true);setError('');setMessage('');
    try {
      const result = await fetchApi(endpoint,{method:'DELETE',body:JSON.stringify({id:row.id})});
      if (!result.ok) {setError(result.err);return;}
      if(form?.id===row.id)close();
      setMessage(title+' berhasil dihapus.');setRetry(v=>v+1);
    } finally {pending.current=false;setBusy(false);}
  }

  const noSupplier = sampleView && !data?.suppliers.length;
  const shownSamples = visible.filter((row): row is Sample => 'product' in row);
  const knownValue = sampleView
    ? shownSamples.reduce((total,row)=>total+(sampleValue(row.quantity,row.unitPrice)??BigInt(0)),BigInt(0))
    : (data?.suppliers??[]).reduce((total,row)=>total+BigInt(row.sampleValue),BigInt(0));
  const overdue=shownSamples.filter(row=>row.ownership==="rented"&&!row.returnedDate&&row.dueDate!==null&&row.dueDate<jakartaDate());
  const unpriced = sampleView ? shownSamples.filter(row=>row.unitPrice===null).length : (data?.suppliers??[]).reduce((n,row)=>n+row.unpricedCount,0);
  const metrics = sampleView
    ? [{label:'Milik sendiri (unit)',value:shownSamples.filter(s=>s.ownership==='owned').reduce((n,s)=>n+s.quantity,0)},{label:'Sewaan belum kembali (unit)',value:shownSamples.filter(s=>s.ownership==='rented'&&!s.returnedDate).reduce((n,s)=>n+s.quantity,0)},{label:'Belum diklasifikasikan (catatan)',value:shownSamples.filter(s=>s.ownership==='unknown').length}]
    : [{label:'Total supplier',value:data?.suppliers.length??0},{label:'Supplier pemberi sample',value:data?.suppliers.filter(s=>s.sampleCount>0).length??0},{label:'Catatan sample',value:data?.suppliers.reduce((n,s)=>n+s.sampleCount,0)??0}];
  return <section className="admin-page-stack min-w-0 space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1"><h1 className="font-semibold tracking-tight">{sampleView?'Sample diterima':'Daftar Supplier'}</h1><p className="text-sm text-muted-foreground">{sampleView?'Catat sample milik sendiri dan sewaan beserta ketentuan supplier.':'Kelola nama toko dan alamat supplier.'}</p></div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={()=>setRetry(v=>v+1)} disabled={loading||busy}><RefreshCw className="size-4" aria-hidden="true"/> Muat ulang</Button>
        <Button type="button" onClick={event=>{returnFocus.current=event.currentTarget;open();}} disabled={loading||busy||!data||noSupplier}><Plus className="size-4" aria-hidden="true"/> Tambah {title}</Button>
      </div>
    </header>
    {error&&<p role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
    {message&&<p role="status" className="rounded-lg border border-success/30 p-3 text-sm text-success">{message}</p>}
    {noSupplier&&data&&!loading&&<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4"><p className="text-sm">Tambahkan supplier terlebih dahulu sebelum mencatat sample.</p><Link href="/dashboard/suppliers" className={buttonVariants({variant:'outline'})}>Buka daftar supplier</Link></div>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{metrics.map(m=><Card key={m.label}><CardContent className="space-y-2 p-4"><p className="text-xs text-muted-foreground">{m.label}</p><strong className="admin-metric-value block tabular-nums">{loading||!data?'—':count(m.value)}</strong></CardContent></Card>)}<Card><CardContent className="space-y-2 p-4"><p className="text-xs text-muted-foreground">{sampleView?'Nilai sample sesuai filter':'Total nilai sample'}</p><strong className="admin-metric-value block break-words tabular-nums">{loading||!data?'—':money(knownValue)}</strong>{!loading&&data&&unpriced>0&&<p className="text-xs text-muted-foreground">{count(unpriced)} catatan belum memiliki harga</p>}</CardContent></Card></div>
    {sampleView&&overdue.length>0&&<p role="status" className="rounded-lg border border-border p-3 text-sm">Periksa pengembalian: {overdue.length} catatan sewaan sudah melewati batas pengembalian.</p>}
    {sampleView&&<p className="text-xs text-muted-foreground">Sample milik sendiri yang layak diakui sebagai aset dapat dicatat di <Link href="/dashboard/finance/assets" className="underline">Aset</Link>. Harga sample hanya informasi; sample sewaan tidak otomatis masuk kekayaan perusahaan.</p>}
    {form&&<Card><CardHeader><CardTitle>{form.id?'Ubah':'Tambah'} {title}</CardTitle><CardDescription>Lengkapi data di bawah ini.</CardDescription></CardHeader><CardContent>
      <form ref={formRef} onSubmit={save} className="space-y-4">
        {formError&&<p role="alert" className="text-sm text-destructive">{formError}</p>}
        <fieldset disabled={busy} className="grid min-w-0 gap-4 md:grid-cols-2">
        {sampleView?<><label className="space-y-1.5 text-sm font-medium">Supplier<select required value={form.supplierId} onChange={e=>patch({supplierId:e.target.value})} className={fieldClass+' mt-1 block h-10 px-3'}><option value="">Pilih supplier</option>{data?.suppliers.map(s=><option key={s.id} value={s.id}>{s.name} — {s.address}</option>)}</select></label>
        <label className="space-y-1.5 text-sm font-medium">Jenis sample<select required value={form.ownership} onChange={e=>patch({ownership:e.target.value as Form['ownership'],...(e.target.value==='owned'?{dueDate:'',returnedDate:'',rentalFee:'',terms:''}:{})})} className={fieldClass+' mt-1 block h-10 px-3'}><option value="">Pilih jenis</option>{form.ownership==='unknown'&&<option value="unknown" disabled>Belum diklasifikasikan</option>}<option value="owned">Milik sendiri — diberikan supplier</option><option value="rented">Sewaan — milik supplier</option></select></label>
        <Input label="Nama barang" id="sample-product" required maxLength={160} value={form.product} onChange={e=>patch({product:e.target.value})}/>
        <Input label="Jumlah (pcs)" id="sample-quantity" type="number" min={1} max={1000000} step={1} required value={form.quantity} onChange={e=>patch({quantity:e.target.value})}/>
        <Input label="Harga satuan (Rp)" id="sample-price" type="number" min={0} max={1000000000} step={1} value={form.unitPrice} placeholder="Belum diketahui" hint="Isi 0 jika nilainya memang Rp 0." onChange={e=>patch({unitPrice:e.target.value})}/>
        <div className="rounded-lg border border-border bg-muted/40 p-3" role="status"><p className="text-xs text-muted-foreground">Total nilai sample (jumlah × harga)</p><strong className="mt-1 block break-words text-lg tabular-nums">{form.unitPrice.trim()===""||sampleValue(Number(form.quantity),Number(form.unitPrice))===null?"Belum tersedia":money(sampleValue(Number(form.quantity),Number(form.unitPrice))!)}</strong></div>
        <Input label="Tanggal diterima" id="sample-date" type="date" max={jakartaDate()} required value={form.receivedDate} onChange={e=>patch({receivedDate:e.target.value})}/>
        {form.ownership==='rented'&&<><Input label="Batas pengembalian (opsional)" type="date" min={form.receivedDate} value={form.dueDate} onChange={e=>patch({dueDate:e.target.value})}/><Input label="Biaya sewa total (Rp, opsional)" type="number" min={0} max={1e12} step={1} value={form.rentalFee} onChange={e=>patch({rentalFee:e.target.value})} hint="Jika sudah dibayar, catat sebagai biaya operasional sekali saja."/><Input label="Tanggal dikembalikan (opsional)" type="date" min={form.receivedDate} max={jakartaDate()} value={form.returnedDate} onChange={e=>patch({returnedDate:e.target.value})}/><label className="space-y-1.5 text-sm font-medium md:col-span-2">Ketentuan supplier<textarea required value={form.terms} maxLength={500} rows={3} onChange={e=>patch({terms:e.target.value})} className={fieldClass+' mt-1 block resize-y p-3'}/></label></>}
        <label className="space-y-1.5 text-sm font-medium md:col-span-2">Catatan (opsional)<textarea value={form.note} onChange={e=>patch({note:e.target.value})} maxLength={500} rows={3} className={fieldClass+' mt-1 block resize-y p-3'}/></label></>
        :<><Input label="Nama toko" id="supplier-name" required maxLength={120} value={form.name} onChange={e=>patch({name:e.target.value})}/><label className="space-y-1.5 text-sm font-medium">Alamat<textarea required maxLength={500} rows={3} value={form.address} onChange={e=>patch({address:e.target.value})} className={fieldClass+' mt-1 block resize-y p-3'}/></label></>}
        </fieldset>
        <div className="flex justify-end gap-2 border-t border-border pt-3"><Button type="button" variant="outline" disabled={busy} onClick={close}>Batal</Button><Button type="submit" isLoading={busy}>Simpan</Button></div>
      </form>
    </CardContent></Card>}
    <Card><CardHeader><CardTitle>{sampleView?'Riwayat sample':'Data supplier'}</CardTitle><CardDescription>{sampleView?'Nilai barang sample hanya informasi, bukan otomatis aset atau biaya. Sample sewaan tidak termasuk aset milik sendiri.':'Supplier yang memiliki riwayat sample tidak dapat dihapus.'}</CardDescription></CardHeader><CardContent className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2"><Input aria-label={sampleView?'Cari sample':'Cari supplier'} placeholder={sampleView?'Cari barang atau supplier':'Cari nama toko atau alamat'} value={search} onChange={e=>{setSearch(e.target.value);pager.setPage(1);}}/>
      {sampleView&&<select aria-label="Filter supplier" value={filter} onChange={e=>{setFilter(e.target.value);pager.setPage(1);}} className={fieldClass+' h-9 px-3'}><option value="">Semua supplier</option>{data?.suppliers.map(s=><option key={s.id} value={s.id}>{s.name} — {s.address}</option>)}</select>}</div>
      {sampleView&&<select aria-label="Filter jenis sample" value={ownershipFilter} onChange={e=>{setOwnershipFilter(e.target.value);pager.setPage(1)}} className={fieldClass+" h-9 px-3"}><option value="">Semua jenis</option>{Object.entries(sampleOwnershipLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>}
      {loading?<p role="status" className="py-8 text-center text-sm text-muted-foreground">Memuat data...</p>:!data?<p className="py-8 text-center text-sm text-muted-foreground">Data tidak tersedia.</p>:visible.length===0?<div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">{sampleView?<Package className="size-8" aria-hidden="true"/>:<Store className="size-8" aria-hidden="true"/>}<p className="text-sm">{search||filter?'Tidak ada hasil yang cocok.':'Belum ada data '+title.toLowerCase()+'.'}</p></div>:
      <div className="divide-y divide-border rounded-lg border border-border">
        {pager.pagedItems.map(row=><article key={row.id} className="grid min-w-0 gap-3 p-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          {'product' in row?<div className="grid min-w-0 gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="min-w-0"><h3 className="break-words text-sm font-semibold">{row.product}</h3><p className="break-words text-xs text-muted-foreground">{row.supplierName}</p><p className="mt-1 text-xs font-medium">{sampleOwnershipLabels[row.ownership]}</p>{row.ownership==="rented"&&<div className="mt-1 space-y-1 text-xs text-muted-foreground"><p>{row.returnedDate?"Dikembalikan "+dateLabel(row.returnedDate):row.dueDate?(row.dueDate<jakartaDate()?"Terlambat · ":"Batas kembali · ")+dateLabel(row.dueDate):"Batas sesuai ketentuan"}</p>{row.rentalFee!==null&&<p>Biaya sewa: {money(row.rentalFee)}</p>}<p className="whitespace-pre-wrap break-words">{row.terms}</p></div>}{row.note&&<p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted-foreground">{row.note}</p>}</div>
            <div><p className="text-xs text-muted-foreground">Tanggal diterima</p><p className="text-sm">{dateLabel(row.receivedDate)}</p></div>
            <div><p className="text-xs text-muted-foreground">Jumlah</p><p className="text-sm font-medium tabular-nums">{count(row.quantity)} pcs</p><p className="text-xs text-muted-foreground">{row.unitPrice===null?"Harga belum diisi":money(row.unitPrice)+" / pcs"}</p></div>
            <div><p className="text-xs text-muted-foreground">Total nilai</p><p className="break-words text-sm font-semibold tabular-nums">{row.unitPrice===null?"Belum tersedia":money(sampleValue(row.quantity,row.unitPrice)!)}</p></div>
          </div>:<div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto]">
            <div><p className="text-xs text-muted-foreground">Nama toko</p><h3 className="break-words text-sm font-semibold">{row.name}</h3></div>
            <div><p className="text-xs text-muted-foreground">Alamat</p><p className="whitespace-pre-wrap break-words text-sm">{row.address}</p></div>
            <div><p className="text-xs text-muted-foreground">Sample</p><p className="text-sm font-medium tabular-nums">{count(row.sampleCount)} catatan</p><p className="break-words text-sm font-semibold tabular-nums">{money(row.sampleValue)}</p>{row.unpricedCount>0&&<p className="text-xs text-muted-foreground">{count(row.unpricedCount)} belum ada harga</p>}</div>
          </div>}
          <div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" size="sm" disabled={busy} onClick={event=>{returnFocus.current=event.currentTarget;open(row);}}>Edit</Button><Button type="button" variant="outline" size="sm" disabled={busy||('sampleCount' in row&&row.sampleCount>0)} onClick={()=>void remove(row)}>Hapus</Button></div>
        </article>)}
      </div>}
      <Pagination page={pager.page} pageSize={pager.pageSize} totalItems={pager.totalItems} totalPages={pager.totalPages} onPageChange={pager.setPage} onPageSizeChange={pager.setPageSize}/>
    </CardContent></Card>
  </section>;
}

'use client';

import Link from 'next/link';
import {contentSources,contentLabels} from '@/lib/content-source';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Plus, RefreshCw, ArrowUpRight, Settings2 } from 'lucide-react';
import { useMonth } from '@/components/providers/MonthProvider';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input, fieldClass } from '@/components/ui/input';
import { Pagination, usePagination } from '@/components/ui/pagination';
import { Badge } from '@/components/ui/badge';
import { fetchApi } from '@/lib/api-service';
import { financeRange, parseExpense, parseCategoryName, type Expense, type ExpenseCategory, type ProfitReport } from '@/lib/operating-finance';
import { jakartaDate, fmtDate } from '@/lib/time';

type View = 'profit' | 'expenses';
type Data = { range: {from:string;to:string}; categories:ExpenseCategory[]; expenses:Expense[]; report:ProfitReport };
type ExpenseForm = {id:string;categoryId:string;date:string;description:string;amount:string};
type CategoryForm = {id:string;name:string;active:boolean};
const endpoint = '/api/admin/operating-expenses';
const money = (value:string|number) => {
  const n=BigInt(value);
  return (n<BigInt(0)?'-':'')+'Rp '+(n<BigInt(0)?-n:n).toLocaleString('id-ID');
};
const monthName = (month:string) => new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));

export function OperatingFinance({view}:{view:View}) {
  const {month}=useMonth();
  return <FinancePage key={view+':'+month} month={month} view={view}/>;
}

function FinancePage({month,view}:{month:string;view:View}) {
  const [retry,setRetry]=useState(0);
  const [snapshot,setSnapshot]=useState<{retry:number;data?:Data;error?:string}|null>(null);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [form,setForm]=useState<ExpenseForm|null>(null);
  const [category,setCategory]=useState<CategoryForm|null>(null);
  const [showCategories,setShowCategories]=useState(false);
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState('');
  const pending=useRef(false);
  const expenseRef=useRef<HTMLFormElement>(null);
  const categoryRef=useRef<HTMLFormElement>(null);
  const returnFocus=useRef<HTMLElement|null>(null);
  const range=financeRange(month);
  useEffect(()=>{
    if(!range)return;
    let active=true;
    fetchApi<Data>(endpoint+'?'+new URLSearchParams({month}),{cache:'no-store'}).then(result=>{
      if(active)setSnapshot(result.ok?{retry,data:result}:{retry,error:result.err});
    });
    return()=>{active=false};
  },[month,retry,Boolean(range)]);
  const current=snapshot?.retry===retry?snapshot:null;
  const data=current?.data, report=data?.report;
  const loading=!!range&&!current;
  const activeCategories=data?.categories.filter(c=>c.active)??[];
  const visible=(data?.expenses??[]).filter(e=>(!filter||e.categoryId===filter)&&[e.description,e.categoryName].some(v=>v.toLocaleLowerCase('id-ID').includes(search.trim().toLocaleLowerCase('id-ID'))));
  const pager=usePagination(visible,10);
  const expenseId=form?.id,categoryId=category?.id;
  useEffect(()=>{if(expenseId!==undefined)expenseRef.current?.querySelector<HTMLElement>('select,input')?.focus()},[expenseId]);
  useEffect(()=>{if(categoryId!==undefined)categoryRef.current?.querySelector<HTMLElement>('input')?.focus()},[categoryId]);
  function closeForms(){setForm(null);setCategory(null);requestAnimationFrame(()=>returnFocus.current?.focus())}
  async function mutate(payload:Record<string,unknown>,success:string) {
    if(pending.current)return;
    pending.current=true;setBusy(true);setError('');setMessage('');
    try {
      const result=await fetchApi(endpoint,{method:'POST',body:JSON.stringify(payload)});
      if(!result.ok){setError(result.err);return;}
      closeForms();setMessage(success);setRetry(n=>n+1);
    }finally{pending.current=false;setBusy(false)}
  }
  function openExpense(element:HTMLElement,row?:Expense) {
    returnFocus.current=element;setError('');setCategory(null);
    setForm(row?{id:row.id,categoryId:row.categoryId,date:row.date,description:row.description,amount:String(row.amount)}
      :{id:'',categoryId:activeCategories[0]?.id??'',date:range?.to??jakartaDate(),description:'',amount:''});
  }
  function openCategory(element:HTMLElement,row?:ExpenseCategory) {
    returnFocus.current=element;setError('');setForm(null);setShowCategories(true);
    setCategory(row?{...row}:{id:'',name:'',active:true});
  }
  function saveExpense(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!form)return;
    const parsed=parseExpense({...form,amount:Number(form.amount)});
    if(!parsed.ok){setError(parsed.error);return;}
    if(!range||form.date<range.from||form.date>range.to){setError('Tanggal harus berada pada periode yang dipilih.');return;}
    void mutate({action:form.id?'expense.update':'expense.create',id:form.id,...parsed.value},'Pengeluaran berhasil disimpan.');
  }
  function saveCategory(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!category)return;
    const name=parseCategoryName(category.name);
    if(!name){setError('Nama kategori wajib diisi (maksimal 80 karakter).');return;}
    void mutate({action:category.id?'category.update':'category.create',id:category.id,name,active:category.active},'Kategori berhasil disimpan.');
  }
  const disabled=busy||loading||!data;
  return <section className="admin-page-stack w-full min-w-0 space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1"><h1 className="font-semibold tracking-tight">{view==='profit'?'Laba Rugi':'Biaya Operasional'}</h1><p className="text-sm text-muted-foreground">{view==='profit'?'Ringkasan pendapatan dan biaya usaha berdasarkan periode.':'Catat pengeluaran usaha dan kelola kategori sesuai kebutuhan.'}</p></div>
      <div className="flex flex-wrap gap-2"><Button variant="outline" type="button" disabled={busy||loading||!range} onClick={()=>setRetry(n=>n+1)}><RefreshCw className="size-4" aria-hidden="true"/> Muat ulang</Button>
      {view==='profit'?<Link className={buttonVariants({variant:'outline'})} href="/dashboard/finance/expenses">Catat pengeluaran <ArrowUpRight className="size-4" aria-hidden="true"/></Link>:<><Button variant="outline" type="button" aria-expanded={showCategories} aria-controls="expense-categories" onClick={()=>setShowCategories(v=>!v)}><Settings2 className="size-4" aria-hidden="true"/> Kategori</Button><Button type="button" disabled={disabled||!activeCategories.length} onClick={e=>openExpense(e.currentTarget)}><Plus className="size-4" aria-hidden="true"/> Tambah pengeluaran</Button></>}</div>
    </header>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-3 text-sm"><div><strong>{monthName(month)}</strong>{range&&<span className="ml-2 text-xs text-muted-foreground">{fmtDate(range.from)} – {fmtDate(range.to)}</span>}</div><span className="text-xs text-muted-foreground">Ubah bulan melalui topbar · Semua studio dan sumber</span></div>
    {!range&&<p role="alert" className="text-sm text-destructive">Pilih periode yang sudah dimulai.</p>}
    {(current?.error||error)&&<p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error||current?.error}</p>}
    {message&&<p role="status" className="text-sm text-success">{message}</p>}
    {loading&&<p role="status" className="py-10 text-center text-sm text-muted-foreground">Memuat keuangan...</p>}
    {data&&report&&view==='profit'&&<>
      {report.lastImport===null&&<p className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">Belum ada data komisi Excel. Nilai laba rugi masih berdasarkan data yang tersedia.</p>}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card><CardHeader><CardTitle>Rincian laba rugi</CardTitle><CardDescription>Basis komisi yang sudah diselesaikan TikTok, biaya pada tanggal pengeluaran.</CardDescription></CardHeader>
          <CardContent className="space-y-1">
          {[
            {label:'Komisi Cair',hint:'Aktual berdasarkan tanggal penyelesaian',value:report.paid},
            {label:'Komisi Belum Cair',hint:'Estimasi order bulan ini, status terakhir dari Excel',value:report.pending,estimate:true},
            {label:'Biaya Operasional',hint:report.expenseCount+' catatan pengeluaran',value:report.expenses,subtract:true},
            {label:'Biaya Penarikan',hint:'Biaya dari penarikan yang sudah diterima',value:report.withdrawalFees,subtract:true},
            {label:'Total Penarikan',hint:'Pokok dana ditarik, tidak mengurangi laba',value:report.withdrawalGross,transfer:true},
          ].map(row=><div key={row.label} className="flex flex-wrap items-start justify-between gap-2 border-b border-border py-3"><div className="min-w-0"><p className="text-sm font-medium">{row.label}</p><p className="text-xs text-muted-foreground">{row.hint}</p></div><p className={'break-words text-sm font-semibold tabular-nums '+(row.estimate||row.transfer?'text-muted-foreground':'')}>{row.subtract&&BigInt(row.value)>BigInt(0)?'− ':''}{money(row.value)}</p></div>)}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/50 p-4"><div><p className="text-sm font-semibold">Laba Bersih (terealisasi)</p><p className="text-xs text-muted-foreground">Komisi cair − operasional − biaya penarikan</p></div><strong className={'break-words text-2xl font-semibold tabular-nums '+(BigInt(report.netProfit)<BigInt(0)?'text-destructive':'text-success')}>{money(report.netProfit)}</strong></div>
          </CardContent>
        </Card>
        <div className="min-w-0 space-y-4">
          <Card><CardHeader><CardTitle>Komisi per jenis konten</CardTitle><CardDescription>Komisi cair menurut penyelesaian, tertunda menurut order.</CardDescription></CardHeader><CardContent className="divide-y divide-border">{contentSources.map(source=>{const row=report.sources.find(x=>x.source===source);return <div key={source} className="space-y-1 py-3"><p className="text-sm font-medium">{contentLabels[source]}</p>{row?<div className="grid gap-2 sm:grid-cols-2"><div><p className="text-xs text-muted-foreground">Cair</p><strong className="text-sm tabular-nums">{money(row.paid)}</strong></div><div><p className="text-xs text-muted-foreground">Belum cair</p><strong className="text-sm tabular-nums">{money(row.pending)}</strong></div></div>:<p className="text-xs text-muted-foreground">Belum ada data pada periode.</p>}</div>})}</CardContent></Card>
          <Card><CardHeader><CardTitle>Penarikan ke rekening</CardTitle><CardDescription>Hanya penarikan berstatus diterima pada periode.</CardDescription></CardHeader><CardContent className="space-y-3">{[['Nominal penarikan',report.withdrawalGross],['Biaya penarikan',report.withdrawalFees],['Dana diterima bersih',report.withdrawalNet]].map(([label,amount])=><div className="flex flex-wrap justify-between gap-2 text-sm" key={label}><span className="text-muted-foreground">{label}</span><strong className="break-words tabular-nums">{money(amount)}</strong></div>)}</CardContent></Card>
          <Card><CardHeader><CardTitle>Pengeluaran per kategori</CardTitle><CardDescription>Semua pengeluaran periode, termasuk kategori nonaktif.</CardDescription></CardHeader><CardContent className="space-y-3">{report.categories.length?report.categories.map(c=><div key={c.id} className="space-y-1"><div className="flex flex-wrap justify-between gap-1 text-sm"><span className="break-words">{c.name}</span><strong className="tabular-nums">{money(c.amount)}</strong></div><div className="h-2 overflow-hidden rounded bg-muted" aria-hidden="true"><div className="h-full bg-primary-solid" style={{width:Number(BigInt(c.amount)*BigInt(10000)/(BigInt(report.expenses)||BigInt(1)))/100+'%'}}/></div><p className="text-xs text-muted-foreground">{c.count} catatan</p></div>):<p className="text-sm text-muted-foreground">Belum ada pengeluaran.</p>}<Link href="/dashboard/finance/expenses" className={buttonVariants({variant:'outline',size:'sm'})}>Lihat pengeluaran</Link></CardContent></Card>
        </div>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">Laba bersih adalah estimasi manajerial berdasarkan komisi dan biaya yang telah dicatat, bukan laporan akuntansi akrual lengkap. Komisi belum cair tidak dihitung ke laba terealisasi. Penarikan pokok tidak mengurangi laba; biaya penarikan otomatis dihitung, jangan dicatat lagi sebagai biaya operasional. Data historis mengikuti status terbaru Excel. {report.lastImport?'Import terakhir: '+new Date(report.lastImport).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB.':''}</p>
    </>}
    {data&&report&&view==='expenses'&&<>
      <div className="grid gap-3 sm:grid-cols-3">{[{label:'Total biaya operasional',value:money(report.expenses)},{label:'Catatan pengeluaran',value:String(report.expenseCount)},{label:'Kategori aktif',value:String(activeCategories.length)}].map(m=><Card key={m.label}><CardContent className="space-y-2 p-4"><p className="text-xs text-muted-foreground">{m.label}</p><strong className="admin-metric-value block break-words tabular-nums">{m.value}</strong></CardContent></Card>)}</div>
      {!activeCategories.length&&<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4"><p className="text-sm">Buat kategori aktif terlebih dahulu, misalnya Gaji Host, Internet, Listrik, Sewa Studio atau Peralatan.</p><Button type="button" disabled={disabled} onClick={e=>openCategory(e.currentTarget)}><Plus className="size-4" aria-hidden="true"/> Tambah kategori</Button></div>}
      {showCategories&&<Card id="expense-categories"><CardHeader><div className="flex flex-wrap items-start justify-between gap-2"><div><CardTitle>Kelola kategori</CardTitle><CardDescription>Nama kategori dapat diubah; nonaktifkan kategori yang tidak dipakai. Riwayat tetap tersimpan.</CardDescription></div><Button variant="outline" type="button" size="sm" disabled={disabled} onClick={e=>openCategory(e.currentTarget)}><Plus className="size-4" aria-hidden="true"/> Kategori baru</Button></div></CardHeader><CardContent className="space-y-3">
        {category&&<form ref={categoryRef} onSubmit={saveCategory} className="space-y-3 rounded-lg border border-border bg-muted/20 p-3"><Input label="Nama kategori" id="expense-category-name" required maxLength={80} value={category.name} disabled={busy} onChange={e=>setCategory(c=>c?{...c,name:e.target.value}:c)}/>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={closeForms}>Batal</Button><Button type="submit" isLoading={busy}>Simpan kategori</Button></div></form>}
        {!data.categories.length?<p className="text-sm text-muted-foreground">Belum ada kategori.</p>:<div className="divide-y divide-border">{data.categories.map(c=><div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div className="min-w-0"><strong className="break-words text-sm">{c.name}</strong> <Badge variant={c.active?'success':'secondary'}>{c.active?'Aktif':'Nonaktif'}</Badge></div><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={disabled} onClick={e=>openCategory(e.currentTarget,c)}>Edit nama</Button><Button type="button" variant="outline" size="sm" disabled={disabled} onClick={()=>{if(!c.active||window.confirm('Nonaktifkan kategori '+c.name+'? Riwayat tidak dihapus.'))void mutate({action:'category.update',id:c.id,name:c.name,active:!c.active},'Status kategori diperbarui.')}}>{c.active?'Nonaktifkan':'Aktifkan'}</Button></div></div>)}</div>}
      </CardContent></Card>}
      {form&&<Card><CardHeader><CardTitle>{form.id?'Edit pengeluaran':'Tambah pengeluaran'}</CardTitle><CardDescription>Biaya penarikan sudah dihitung otomatis, tidak perlu diinput ulang.</CardDescription></CardHeader><CardContent>
        <form ref={expenseRef} onSubmit={saveExpense} className="space-y-4"><fieldset disabled={busy} className="grid min-w-0 gap-4 md:grid-cols-2">
          <label className="space-y-1 text-sm font-medium">Kategori<select className={fieldClass+' mt-1 block h-10 px-3'} required value={form.categoryId} onChange={e=>setForm(f=>f?{...f,categoryId:e.target.value}:f)}><option value="">Pilih kategori</option>{data.categories.filter(c=>c.active||c.id===form.categoryId).map(c=><option key={c.id} value={c.id}>{c.name}{c.active?'':' (nonaktif)'}</option>)}</select></label>
          <Input label="Tanggal pengeluaran" id="expense-date" type="date" min={range?.from} max={range?.to} required value={form.date} onChange={e=>setForm(f=>f?{...f,date:e.target.value}:f)}/>
          <Input label="Nominal (Rp)" id="expense-amount" type="number" min={1} max={1e12} step={1} required value={form.amount} onChange={e=>setForm(f=>f?{...f,amount:e.target.value}:f)}/>
          <Input label="Keterangan" id="expense-description" maxLength={300} required value={form.description} onChange={e=>setForm(f=>f?{...f,description:e.target.value}:f)}/>
        </fieldset>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3"><Button type="button" variant="outline" disabled={busy} onClick={closeForms}>Batal</Button><Button type="submit" isLoading={busy}>Simpan pengeluaran</Button></div></form>
      </CardContent></Card>}
      <Card><CardHeader><CardTitle>Riwayat pengeluaran</CardTitle><CardDescription>Total filter: {money(visible.reduce((sum,e)=>sum+BigInt(e.amount),BigInt(0)).toString())} · {visible.length} catatan</CardDescription></CardHeader><CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2"><Input aria-label="Cari pengeluaran" placeholder="Cari keterangan atau kategori" value={search} onChange={e=>{setSearch(e.target.value);pager.setPage(1)}}/><select className={fieldClass+' h-9 px-3'} aria-label="Filter kategori" value={filter} onChange={e=>{setFilter(e.target.value);pager.setPage(1)}}><option value="">Semua kategori</option>{data.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        {visible.length===0?<p className="py-8 text-center text-sm text-muted-foreground">Belum ada pengeluaran sesuai filter.</p>:<div className="divide-y divide-border rounded-lg border border-border">{pager.pagedItems.map(row=><article key={row.id} className="grid min-w-0 gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"><div className="min-w-0 space-y-1"><p className="break-words font-medium text-sm">{row.description}</p><p className="break-words text-xs text-muted-foreground">{row.categoryName} · {fmtDate(row.date)}</p><strong className="block break-words text-sm tabular-nums">{money(row.amount)}</strong></div><div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={disabled} onClick={e=>openExpense(e.currentTarget,row)}>Edit</Button><Button type="button" size="sm" variant="outline" disabled={disabled} onClick={()=>{if(window.confirm('Hapus pengeluaran '+row.description+'? Laba rugi akan dihitung ulang.'))void mutate({action:'expense.delete',id:row.id},'Pengeluaran dihapus.')}}>Hapus</Button></div></article>)}</div>}
        <Pagination page={pager.page} pageSize={pager.pageSize} totalItems={pager.totalItems} totalPages={pager.totalPages} onPageChange={pager.setPage} onPageSizeChange={pager.setPageSize}/>
      </CardContent></Card>
    </>}
  </section>;
}

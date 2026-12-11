'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {useMonth} from '@/components/providers/MonthProvider';
import {Card,CardContent,CardHeader,CardTitle,CardDescription} from '@/components/ui/card';
import {Button,buttonVariants} from '@/components/ui/button';
import {Input,fieldClass} from '@/components/ui/input';
import {StudioDialog} from '@/components/StudioDialog';
import {fetchApi} from '@/lib/api-service';
import {financeRange} from '@/lib/operating-finance';
import {fmtDate,jakartaDate} from '@/lib/time';
import {parsePosition,potentialAssets,type Position,type PositionAnchor} from '@/lib/financial-position';
import type {calculateBalance} from '@/lib/asset-finance';

import type {TikTokBalance,PendingCommission} from '@/lib/tiktok-balance-db';

type Data={date:string;tiktokAssumedOpening:boolean;tiktokDetails:TikTokBalance|null;pendingCommission:PendingCommission;position:Position;confirmed:boolean;bank:PositionAnchor|null;expenses:string;monthly:{opening:string;paid:string;withdrawn:string;pending:string;closing:string}|null;base:PositionAnchor|null;exactAnchor:PositionAnchor|null;snapshotDates:string[];report:ReturnType<typeof calculateBalance>|null};
type Form={cashBank:string;debt:string;otherAssets:string;note:string};
const money=(value:string|null)=>value===null?'Belum tersedia':'Rp '+BigInt(value).toLocaleString('id-ID');
const numeric=(value:string)=>/^\d+$/.test(value.trim())?Number(value):null;
const toInput=(value:string|null)=>value!==null&&BigInt(value)>=0n?value:'';
function Metric({label,value,description}:{label:string;value:string|null;description:string}){
 return <Card><CardContent className="space-y-1 p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="break-words text-xl font-semibold tabular-nums">{money(value)}</p><p className="text-xs text-muted-foreground">{description}</p></CardContent></Card>
}
function Line({name,value,href,caption}:{name:string;value:string|null;href?:string;caption?:string}){
 return <div className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="text-sm font-medium">{href?<Link className="underline-offset-4 hover:underline" href={href}>{name}</Link>:name}</p>{caption&&<p className="text-xs text-muted-foreground">{caption}</p>}</div><strong className="break-words text-sm tabular-nums">{money(value)}</strong></div>
}
export function SimpleBalance(){const {month}=useMonth();return <PositionMonth key={month} month={month}/>}
function PositionMonth({month}:{month:string}){
 const range=financeRange(month);
 const [date,setDate]=useState(range?.to??jakartaDate()),[data,setData]=useState<Data|null>(null),[loading,setLoading]=useState(true),[retry,setRetry]=useState(0),[error,setError]=useState(''),[formError,setFormError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[form,setForm]=useState<Form|null>(null),[confirmed,setConfirmed]=useState(false);
 const pending=useRef(false);
 useEffect(()=>{
  if(!range){setLoading(false);return}
  let active=true;setLoading(true);setError('');
  fetchApi<Data>('/api/admin/assets?date='+encodeURIComponent(date),{cache:'no-store'}).then(res=>{if(!active)return;if(res.ok)setData(res);else{setData(null);setError(res.err)}}).catch(()=>{if(active){setData(null);setError('Gagal memuat neraca.')}}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[date,retry,Boolean(range)]);
 const current=!loading&&data?.date===date?data:null,p=current?.position,base=current?.base,tiktok=current?.tiktokDetails;
 const lateOpening=!!(tiktok?.firstHistoryDate&&tiktok.startDate>tiktok.firstHistoryDate);
 function open(){
  if(!current||!p)return;
  setFormError('');setConfirmed(false);
  setForm({cashBank:current.bank?String(current.bank.cashBank):'',debt:toInput(p.debt),otherAssets:toInput(p.otherAssets) || '0',note:current.exactAnchor?.note??''});
 }
 async function save(e:FormEvent){
  e.preventDefault();if(!form||!current||!confirmed||pending.current)return;
  const value=parsePosition({date,cashBank:numeric(form.cashBank),debt:numeric(form.debt),otherAssets:numeric(form.otherAssets),note:form.note});
  if(!value){setFormError('Isi uang dan utang aktual dengan rupiah bulat. Gunakan 0 jika memang tidak ada.');return}
  pending.current=true;setBusy(true);setFormError('');setMessage('');
  try{const res=await fetchApi('/api/admin/assets',{method:'POST',body:JSON.stringify({action:'position.save',...value,expectedUpdatedAt:current.exactAnchor?.updatedAt??null})});
   if(!res.ok){setFormError(res.err);return}setForm(null);setMessage('Saldo bank berhasil disimpan.');setRetry(n=>n+1)
  }finally{pending.current=false;setBusy(false)}
 }
 function changeDate(next:string){if(!range||next<range.from||next>range.to)return;setForm(null);setMessage('');setDate(next)}
 return <div className="space-y-5">
  <header className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="font-semibold tracking-tight">Neraca</h1><p className="text-sm text-muted-foreground">Ringkasan kekayaan perusahaan dari transaksi yang sudah dicatat.</p></div><div className="flex flex-wrap items-end gap-2">{range&&<Input id="position-date" label="Posisi per tanggal" type="date" min={range.from} max={range.to} value={date} disabled={busy} onChange={e=>changeDate(e.target.value)}/>}<Button variant="outline" disabled={busy} onClick={()=>setRetry(n=>n+1)}>Muat ulang</Button><Button disabled={!current||busy} onClick={open}>{'Konfirmasi saldo bank'}</Button></div></header>
  {!range&&<p className="text-sm text-muted-foreground">Pilih bulan saat ini atau sebelumnya.</p>}
  {loading&&<p role="status" className="text-sm text-muted-foreground">Memuat neraca...</p>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{message&&<p role="status" className="text-sm text-success">{message}</p>}
  {current&&p&&<>
    <div className="grid gap-3 sm:grid-cols-3">
      <Metric label="Total aset tercatat" value={p.totalAssets} description={current.confirmed?'Saldo bank, TikTok, dan aset milik perusahaan':'Menunggu konfirmasi saldo bank bulan ini'}/>
      <Metric label="Potensi total aset" value={potentialAssets(p.totalAssets,current.pendingCommission.total)} description="Total aset ditambah estimasi komisi belum cair"/>
      <Metric label="Kekayaan bersih" value={p.netWorth} description="Total aset dikurangi utang tercatat"/>
    </div>
    <Card><CardHeader><CardTitle>Posisi per {fmtDate(date)}</CardTitle></CardHeader><CardContent className="divide-y divide-border">
      <Line name="Saldo bank" value={current.confirmed?p.cashBank:current.bank?String(current.bank.cashBank):null} caption={current.confirmed?'Terkonfirmasi '+fmtDate(current.bank!.date):current.bank?'Acuan '+fmtDate(current.bank.date)+' ? perlu konfirmasi':'Saldo bank belum dikonfirmasi'}/>
      <Line name="Nilai aset milik perusahaan" value={p.fixedAssets} href="/dashboard/finance/assets"/>
      <Line name="Biaya operasional periode ini" value={current.expenses} href="/dashboard/finance/expenses" caption="Informasi periode. Saldo bank diisi dari rekening aktual."/>
      <details className="py-3"><summary className="cursor-pointer text-sm font-medium">Utang dan aset lain</summary><Line name="Total utang" value={p.debt}/><Line name="Aset lain" value={p.otherAssets}/></details>
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Komisi & Pencairan TikTok</CardTitle><CardDescription>Saldo bergulir otomatis antarbulan.</CardDescription></CardHeader><CardContent className="divide-y divide-border">
      <Line name="Saldo awal bulan" value={current.monthly?.opening??null} caption={current.tiktokAssumedOpening?'Saldo pembukuan pertama diasumsikan Rp0.':undefined}/>
      <Line name="Komisi sudah masuk bulan ini" value={current.monthly?.paid??null}/>
      <Line name="Dikurangi pencairan diterima" value={current.monthly?.withdrawn??null} href="/dashboard/finance"/>
      <Line name="Pencairan dalam proses bulan ini" value={current.monthly?.pending??null}/>
      <Line name="Saldo TikTok tersedia" value={p.tiktok}/>
      <Line name="Komisi belum masuk" value={current.pendingCommission.total} caption="Estimasi seluruh order pending hingga tanggal yang dipilih."/>
      <Line name="Potensi saldo TikTok" value={p.tiktok===null?null:(BigInt(p.tiktok)+BigInt(current.pendingCommission.total)).toString()}/>
    </CardContent></Card>
    {(p.issues.length>0||lateOpening)&&<Card><CardContent className="space-y-2 p-4">
      {p.issues.map(issue=><p key={issue} className="text-sm text-muted-foreground">{issue}</p>)}
      {lateOpening&&tiktok&&<p className="text-sm text-muted-foreground">Saldo awal mulai {fmtDate(tiktok.startDate)}, sedangkan histori tersedia sejak {fmtDate(tiktok.firstHistoryDate!)}. <Link className="underline" href="/dashboard/finance">Periksa saldo awal</Link></p>}
    </CardContent></Card>}
    {current.report&&<details className="rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-medium">Catatan neraca lengkap sebelumnya</summary><div className="mt-2"><Line name="Ekuitas tercatat" value={current.report.equity}/><Line name="Selisih laporan lama" value={current.report.difference}/><p className="text-xs text-muted-foreground">Catatan lengkap sebelumnya dipertahankan. Ringkasan baru menggunakan data otomatis saat ini.</p></div></details>}
    <p className="text-xs text-muted-foreground">Ringkasan internal, bukan neraca jurnal lengkap. Kekayaan bersih dihitung sebagai aset dikurangi utang, bukan validasi independen modal/laba ditahan. Data sumber dan koreksi aset dapat mengubah angka historis.</p>
  </>}
  {form&&current&&<StudioDialog title={'Konfirmasi saldo bank'} description={'Saldo aktual akhir hari '+fmtDate(date)+'. Jika masih ada transaksi hari ini, pilih tanggal sebelumnya atau konfirmasi setelah transaksi selesai.'} busy={busy} onClose={()=>setForm(null)} footer={<><Button variant="outline" disabled={busy} onClick={()=>setForm(null)}>Batal</Button><Button type="submit" form="position-form" disabled={busy||!confirmed}>Simpan saldo</Button></>}>
   <form id="position-form" className="space-y-4" onSubmit={save}>{formError&&<p role="alert" className="text-sm text-destructive">{formError}</p>}
    <fieldset disabled={busy} className="space-y-3"><Input label="Saldo bank (Rp)" required type="number" min={0} max={1e13} step={1} value={form.cashBank} onChange={e=>setForm(f=>f&&({...f,cashBank:e.target.value}))} hint="Saldo aktual menurut rekening pada tanggal yang dipilih."/><Input label="Total utang (Rp)" required type="number" min={0} max={1e13} step={1} value={form.debt} onChange={e=>setForm(f=>f&&({...f,debt:e.target.value}))} hint="Isi 0 jika tidak memiliki utang."/><details className="rounded-md border border-border p-3"><summary className="cursor-pointer text-sm font-medium">Aset lain / catatan (opsional)</summary><div className="mt-3 space-y-3"><Input label="Aset lain (Rp)" required type="number" min={0} max={1e13} step={1} value={form.otherAssets} onChange={e=>setForm(f=>f&&({...f,otherAssets:e.target.value}))} hint="Piutang atau aset lain di luar uang, TikTok, komisi belum cair dan register Aset. 0 jika tidak ada."/><Input label="Catatan" maxLength={500} value={form.note} onChange={e=>setForm(f=>f&&({...f,note:e.target.value}))}/></div></details>
    <div className="rounded-md bg-muted/40 p-3 text-sm"><p className="font-medium">Sudah dihitung otomatis</p><p>Saldo TikTok: {money(p?.tiktok??null)}</p><p>Nilai buku aset tetap: {money(p?.fixedAssets??null)}</p></div>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>Saya sudah memeriksa saldo bank, utang, dan aset lain pada tanggal ini.</span></label>
    </fieldset>
   </form></StudioDialog>}
 </div>
}

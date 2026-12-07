'use client';
import {useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Badge} from '@/components/ui/badge';
import {StudioDialog} from '@/components/StudioDialog';
import {updateStudio} from '@/lib/api-service';
import {HOUR,wibHour,supportsCampaign,parseCampaignHour} from '@/lib/campaign';
import {campaignTime} from '@/lib/studio-form-ui';
import {defaultStudioConfig} from '@/lib/studio-config';
import {fmtDate,hhmm} from '@/lib/time';
import type {Studio} from '@/features/studios/types';
const format=(ms:number)=>{const [date,time]=wibHour(ms).split('T');return fmtDate(date)+' · '+time+' WIB'};
const selectClass='h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring';
function CampaignTimeField({label,value,onChange,disabled,minDate}:{label:string;value:string;onChange:(v:string)=>void;disabled:boolean;minDate?:string}){
 const [date,time]=value.split('T'),hour=Number(time?.slice(0,2));
 return <fieldset className="min-w-0 space-y-1.5"><legend className="text-sm font-medium">{label} (WIB)</legend><div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2"><Input type="date" aria-label={label+' tanggal'} required min={minDate} value={date} disabled={disabled} onChange={e=>{if(e.target.value)onChange(campaignTime(e.target.value,hour))}}/><select aria-label={label+' jam'} className={selectClass} value={hour} disabled={disabled} onChange={e=>onChange(campaignTime(date,Number(e.target.value)))}>{Array.from({length:24},(_,h)=><option value={h} key={h}>{hhmm(h*60)}</option>)}</select></div></fieldset>
}
export function CampaignEditor({studio,onClose,onSaved}:{studio:Studio;onClose:()=>void;onSaved:()=>Promise<void>}){
 const [current,setCurrent]=useState(studio),[name,setName]=useState(''),[start,setStart]=useState(()=>wibHour(Math.floor(Date.now()/HOUR)*HOUR)),[end,setEnd]=useState(()=>wibHour(Math.floor(Date.now()/HOUR)*HOUR+24*HOUR)),[manual,setManual]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const pending=useRef(false);
 const now=Date.now(),campaigns=current.campaigns??[],eligible=current.active&&!current.archived&&supportsCampaign(current.config??defaultStudioConfig());
 const upcoming=[...campaigns].filter(c=>c.end===null||c.end>now).sort((a,b)=>a.start-b.start),past=[...campaigns].filter(c=>c.end!==null&&c.end<=now).sort((a,b)=>b.start-a.start);
 async function save(data:Record<string,unknown>){
  if(pending.current)return;pending.current=true;setBusy(true);setError('');setMessage('');
  try{const r=await updateStudio(current.id,data);if(!r.ok){setError(r.err);return}setCurrent(r.studio);setMessage(data.action==='campaign.start'?'Campaign berhasil disimpan.':data.action==='campaign.end'?'Campaign akan berakhir sesuai batas slot.':'Campaign dibatalkan.');await onSaved()}catch{setError('Gagal menyimpan campaign.')}finally{pending.current=false;setBusy(false)}
 }
 function submit(e:React.FormEvent){e.preventDefault();try{const a=parseCampaignHour(start),b=manual?null:parseCampaignHour(end);if(!name.trim()||b!==null&&b<=a)throw Error('Isi nama dan pastikan akhir setelah mulai.');void save({action:'campaign.start',name,start,end:manual?null:end})}catch(e){setError(e instanceof Error?e.message:'Waktu campaign tidak valid.')}}
 const item=(c:typeof campaigns[number])=>{const planned=c.start>now,active=!planned&&(c.end===null||c.end>now);return <div key={c.start} className="space-y-2 py-3"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">{c.name}</strong><Badge variant={active?'success':'secondary'}>{planned?'Terjadwal':active?'Berlangsung':'Selesai'}</Badge></div><p className="text-xs text-muted-foreground">{format(c.start)} – {c.end===null?'Sampai diakhiri':format(c.end)}</p>{active&&<Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>{if(window.confirm('Akhiri campaign pada batas jam berikutnya?'))void save({action:'campaign.end'})}}>Akhiri</Button>}{planned&&<Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>{if(window.confirm('Batalkan campaign terjadwal ini?'))void save({action:'campaign.cancel',start:c.start})}}>Batalkan</Button>}</div>};
 return <StudioDialog title={'Campaign — '+current.name} description="Perpanjang jam live sementara untuk promo atau tanggal kembar." busy={busy} onClose={onClose} footer={<Button type="button" variant="outline" disabled={busy} onClick={onClose}>Tutup</Button>}>
  <div className="space-y-5">
   <div className="rounded-lg bg-muted/50 p-3 text-sm"><strong>Jam studio biasa: {hhmm(current.openHour*60)}–{hhmm(current.closeHour*60)}</strong><p className="mt-1 text-xs text-muted-foreground">Sesi campaign tetap 60 menit. Setelah berakhir, aturan studio kembali berlaku.</p></div>
   {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{message&&<p role="status" className="text-sm text-success">{message}</p>}
   <section><h3 className="text-sm font-semibold">Berlangsung & terjadwal</h3>{upcoming.length?<div className="divide-y divide-border">{upcoming.map(item)}</div>:<p className="mt-2 text-sm text-muted-foreground">Belum ada campaign aktif atau terjadwal.</p>}</section>
   {eligible?<form onSubmit={submit} className="space-y-3 border-t border-border pt-4"><h3 className="text-sm font-semibold">Tambah campaign</h3><Input label="Nama campaign" required maxLength={80} value={name} disabled={busy} onChange={e=>setName(e.target.value)} placeholder="Contoh: Promo 12.12"/><CampaignTimeField label="Mulai" value={start} disabled={busy} minDate={wibHour(now).slice(0,10)} onChange={setStart}/><fieldset className="space-y-2"><legend className="text-sm font-medium">Kapan berakhir?</legend><div className="flex flex-wrap gap-4 text-sm"><label className="flex items-center gap-2"><input type="radio" name="campaign-end" checked={!manual} disabled={busy} onChange={()=>setManual(false)}/> Sesuai jadwal</label><label className="flex items-center gap-2"><input type="radio" name="campaign-end" checked={manual} disabled={busy} onChange={()=>setManual(true)}/> Akhiri manual</label></div></fieldset>{!manual&&<CampaignTimeField label="Selesai" value={end} disabled={busy} minDate={start.slice(0,10)} onChange={setEnd}/>}<p className="text-xs text-muted-foreground">Campaign tidak menghentikan sesi aktif secara paksa. Akhiri manual mengikuti batas jam berikutnya.</p><Button type="submit" disabled={busy}>{busy?'Menyimpan...':'Simpan campaign'}</Button></form>:<p className="rounded-lg border border-border p-3 text-sm">Campaign tersedia untuk studio aktif dengan aturan reguler 60 menit tanpa penugasan host tetap. Ubah aturan dasar studio jika diperlukan.</p>}
   {!!past.length&&<details className="border-t border-border pt-3"><summary className="cursor-pointer text-sm font-medium">Riwayat campaign ({past.length})</summary><div className="divide-y divide-border">{past.map(item)}</div></details>}
  </div>
 </StudioDialog>
}

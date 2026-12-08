'use client';
import {useRef,useState} from 'react';
import {StudioDialog} from '@/components/StudioDialog';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {fetchApi} from '@/lib/api-service';
import {fmtDate,hhmm} from '@/lib/time';
import {SessionWorkChoice} from '@/components/SessionWorkChoice';
import {suggestedChoiceRange,validChoiceSlot,type SessionWorkChoice as WorkChoice} from '@/lib/session-work-plan';
import {actualInput,parseActualInput,slotMinute} from '@/lib/session-correction-form';
import type {Session} from '@/features/sessions/types';
type WindowInfo={slotStart:number;slotEnd:number;startedAt:number;endedAt:number|null};
type Preview={before:WindowInfo&{hostName:string;studioName:string;gmv:number|null;commission:number|null;closings:number|null;verified:boolean};after:WindowInfo&{hostName:string;studioName:string;gmv:string|null;commission:string|null;closings:number|null};linked:number;added:number;unlinked:number;preservedOther:number};
type Props={session:Session;hosts:{id:string;name:string}[];studios:{id:string;name:string;active?:boolean;workChoicesByDate?:Record<string,WorkChoice[]>}[];onClose:()=>void;onSaved:(session:Session)=>void|Promise<void>;onResultEdit:()=>void};
const money=(v:number|string|null)=>v===null?'Belum tersedia':'Rp '+BigInt(v).toLocaleString('id-ID');
const selectClass='h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring';
export function SessionCorrectionDialog({session:s,hosts,studios,onClose,onSaved,onResultEdit}:Props){
 const [form,setForm]=useState({hostId:s.hostId,studioId:s.studioId,slotStart:hhmm(s.slotStart),slotEnd:hhmm(s.slotEnd),startedAt:actualInput(s.startedAt),endedAt:actualInput(s.endedAt??s.startedAt),reason:'',workChoice:''});
 const choices=studios.find(st=>st.id===form.studioId)?.workChoicesByDate?.[s.date]??[];
 const [review,setReview]=useState<{preview:Preview;key:string}|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const pending=useRef(false);
 const [advanced,setAdvanced]=useState(false);
 const hostOnly=form.hostId!==s.hostId&&form.studioId===s.studioId&&slotMinute(form.slotStart)===s.slotStart&&slotMinute(form.slotEnd)===s.slotEnd&&parseActualInput(form.startedAt,s.startedAt)===s.startedAt&&parseActualInput(form.endedAt,s.endedAt??s.startedAt)===s.endedAt&&!form.workChoice;
 function change(k:keyof typeof form,v:string){setForm(f=>({...f,[k]:v,...(k==='studioId'?{workChoice:''}:{})}));setReview(null);setError('')}
 async function submit(apply:boolean){
  if(pending.current||apply&&!review&&!hostOnly)return;
  if(hostOnly){
   if(!window.confirm('Ganti host dari '+s.hostName+' ke '+(hosts.find(h=>h.id===form.hostId)?.name??'host tujuan')+'? Jam, viewers dan hasil sesi tetap.'))return;
   pending.current=true;setBusy(true);setError('');
   try{const res=await fetchApi<{session:Session}>('/api/admin/session-correction/'+encodeURIComponent(s.id),{method:'POST',body:JSON.stringify({action:'changeHost',hostId:form.hostId,expectedHostId:s.hostId,reason:form.reason})});
    if(!res.ok){setError(res.err);return}
    if(!res.session||res.session.hostId!==form.hostId){setError('Respons simpan tidak sesuai. Muat ulang untuk memeriksa sesi.');return}
    await onSaved(res.session);onClose();
   }catch{setError('Gagal memeriksa hasil simpan. Muat ulang sebelum mencoba lagi.')}finally{pending.current=false;setBusy(false)}return;
  }
  const slotStart=slotMinute(form.slotStart),slotEnd=slotMinute(form.slotEnd),startedAt=parseActualInput(form.startedAt,s.startedAt),endedAt=parseActualInput(form.endedAt,s.endedAt??s.startedAt);
  if(slotStart===null||slotEnd===null||slotStart>=slotEnd||startedAt===null||endedAt===null||startedAt>=endedAt||form.reason.trim().length<5||form.reason.trim().length>300){setError('Isi jam yang valid, waktu selesai setelah mulai, dan alasan minimal 5 karakter.');return}
  const selected=choices.find(c=>c.key===form.workChoice);
  if(form.workChoice&&(!selected||!validChoiceSlot(selected,slotStart,slotEnd))){setError("Jam slot tidak sesuai opsi jam kerja.");return}
  if(!form.workChoice&&(form.studioId!==s.studioId||slotStart!==s.slotStart||slotEnd!==s.slotEnd)){setError("Pilih opsi jam kerja untuk perubahan studio atau slot.");return}
  pending.current=true;setBusy(true);setError('');
  try{
   const res=await fetchApi<{preview:Preview;key:string;session?:Session}>('/api/admin/session-correction/'+encodeURIComponent(s.id),{method:'POST',body:JSON.stringify({...form,slotStart,slotEnd,startedAt,endedAt,action:apply?'apply':'preview',key:review?.key})});
   if(!res.ok){setError(res.err);setReview(null);return}
   if(apply){if(!res.session){setError('Respons simpan tidak lengkap. Muat ulang.');return}await onSaved(res.session);onClose()}else setReview({preview:res.preview,key:res.key});
  }catch{setError('Gagal memproses koreksi. Periksa koneksi dan muat ulang jika diperlukan.');setReview(null)}finally{pending.current=false;setBusy(false)}
 }
 function alignActual(){const start=slotMinute(form.slotStart),end=slotMinute(form.slotEnd);if(start===null||end===null||start>=end){setError("Isi jam slot yang valid terlebih dahulu.");return}const day=Date.parse(s.date+"T00:00:00+07:00");setForm(f=>({...f,startedAt:actualInput(day+start*60000),endedAt:actualInput(day+end*60000)}));setReview(null);setError("")}
 const p=review?.preview;
 return <StudioDialog title="Edit sesi live" description={s.hostName+' · '+s.studioName+' · '+fmtDate(s.date)} busy={busy} onClose={onClose} wide footer={<><Button variant="outline" type="button" disabled={busy} onClick={onClose}>Batal</Button><Button type="button" variant="outline" disabled={busy} onClick={onResultEdit}>Koreksi viewers / catatan</Button><Button type="submit" form="session-correction-form" disabled={busy}>{busy?'Memproses...':hostOnly?'Simpan host':review?'Simpan koreksi':'Periksa dampak'}</Button></>}>
  <form id="session-correction-form" onSubmit={e=>{e.preventDefault();void submit(!!review)}} className="space-y-4">
   {error&&<p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
   <div className="space-y-3">
    <label className="space-y-1 text-sm font-medium">Host<select className={selectClass} value={form.hostId} disabled={busy} onChange={e=>change('hostId',e.target.value)}>{!hosts.some(h=>h.id===s.hostId)&&<option value={s.hostId}>{s.hostName} (lama)</option>}{hosts.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
    <button type="button" disabled={busy} aria-expanded={advanced} aria-controls="session-advanced-fields" className="text-sm font-medium text-primary underline underline-offset-4" onClick={()=>setAdvanced(v=>!v)}>{advanced?"Sembunyikan pengaturan waktu & studio":"Edit waktu atau studio (opsional)"}</button>
   </div>
   <div id="session-advanced-fields" hidden={!advanced} className="space-y-4">
   <label className="space-y-1 text-sm font-medium">Studio<select className={selectClass} value={form.studioId} disabled={busy} onChange={e=>change('studioId',e.target.value)}>{!studios.some(st=>st.id===s.studioId&&st.active)&&<option value={s.studioId}>{s.studioName} (lama)</option>}{studios.filter(st=>st.active).map(st=><option key={st.id} value={st.id}>{st.name}</option>)}</select></label>
   <SessionWorkChoice id="correction-work-choice" choices={choices} value={form.workChoice} disabled={busy} allowRecorded onChange={key=>{const c=choices.find(x=>x.key===key);if(!c){change("workChoice","");return}const range=suggestedChoiceRange(c,slotMinute(form.slotStart),slotMinute(form.slotEnd));setForm(f=>({...f,workChoice:key,slotStart:hhmm(range.start),slotEnd:hhmm(range.end)}));setReview(null);setError("")}}/>
   <fieldset className="space-y-2"><legend className="text-sm font-semibold">Jam slot (WIB)</legend><div className="grid grid-cols-2 gap-3"><Input label="Mulai" id="correction-slot-start" value={form.slotStart} placeholder="08:00" maxLength={5} required disabled={busy} onChange={e=>change('slotStart',e.target.value)}/><Input label="Selesai" id="correction-slot-end" value={form.slotEnd} placeholder="09:00" maxLength={5} required disabled={busy} onChange={e=>change('slotEnd',e.target.value)}/></div><p className="text-xs text-muted-foreground">Untuk papan slot. Gunakan 24:00 jika berakhir tepat tengah malam.</p></fieldset>
   <fieldset className="space-y-2"><legend className="text-sm font-semibold">Waktu live aktual (WIB)</legend><div className="grid gap-3 sm:grid-cols-2"><Input label="Mulai live" id="correction-actual-start" type="datetime-local" step={1} required value={form.startedAt} disabled={busy} onChange={e=>change('startedAt',e.target.value)}/><Input label="Stop live" id="correction-actual-end" type="datetime-local" step={1} required value={form.endedAt} disabled={busy} onChange={e=>change('endedAt',e.target.value)}/></div><p className="text-xs text-muted-foreground">Pencocokan order Excel mengikuti waktu aktual. Jika hanya salah host, biarkan jam tetap.</p><Button type="button" variant="outline" size="sm" disabled={busy} onClick={alignActual}>Samakan waktu aktual dengan jam slot</Button></fieldset>
   </div>
   <Input label={hostOnly?"Alasan koreksi (opsional)":"Alasan koreksi"} required={!hostOnly} minLength={hostOnly?undefined:5} maxLength={300} value={form.reason} disabled={busy} onChange={e=>change('reason',e.target.value)} placeholder="Contoh: Host yang tercatat salah"/>
   {hostOnly&&<p role="status" className="text-sm">Nama dan kepemilikan sesi akan berubah. Jam, viewers dan hasil penjualan tetap.</p>}
   <p className="text-xs text-muted-foreground">Sesi yang dikoreksi perlu diverifikasi ulang. Sesi aktif, backup, dan periode final tidak dapat diubah.</p>
   {p&&<section className="space-y-3 rounded-lg border border-border p-3" aria-label="Pratinjau dampak"><h3 className="font-semibold text-sm">Pratinjau dampak</h3><p className="text-sm">{p.before.hostName} / {p.before.studioName} → {p.after.hostName} / {p.after.studioName}</p><p className="text-xs text-muted-foreground">Slot {hhmm(p.before.slotStart)}–{hhmm(p.before.slotEnd)} → {hhmm(p.after.slotStart)}–{hhmm(p.after.slotEnd)}</p><p className="text-xs text-muted-foreground">Aktual {actualInput(p.before.startedAt).replace("T"," ")} – {p.before.endedAt===null?"—":actualInput(p.before.endedAt).replace("T"," ")} → {actualInput(p.after.startedAt).replace("T"," ")} – {p.after.endedAt===null?"—":actualInput(p.after.endedAt).replace("T"," ")} WIB</p><dl className="grid gap-2 text-sm sm:grid-cols-3">{([['GMV',money(p.before.gmv),money(p.after.gmv)],['Komisi',money(p.before.commission),money(p.after.commission)],['Closing',p.before.closings??'—',p.after.closings??'—']] as const).map(([label,before,after])=><div key={label} className="rounded bg-muted/40 p-2"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words">{before} → <strong>{after}</strong></dd></div>)}</dl><p className="text-sm">{p.linked} order terhubung · {p.added} baru cocok · {p.unlinked} perlu review</p>{p.unlinked>0&&<p className="text-sm text-destructive">Order yang tidak cocok dilepas ke Pesanan luar jam, bukan dihapus.</p>}{p.preservedOther>0&&<p className="text-xs text-muted-foreground">{p.preservedOther} order milik sesi lain dipertahankan.</p>}<p className="text-xs text-muted-foreground">Periksa hasil sebelum menyimpan. Perubahan tercatat di audit log.</p></section>}
  </form>
 </StudioDialog>
}

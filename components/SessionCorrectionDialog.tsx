'use client';
import {useRef,useState} from 'react';
import {StudioDialog} from '@/components/StudioDialog';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {fetchApi} from '@/lib/api-service';
import {fmtDate,hhmm} from '@/lib/time';
import {type SessionWorkChoice as WorkChoice} from '@/lib/session-work-plan';
import {actualInput,parseActualInput,liveDurationSlot} from '@/lib/session-correction-form';
import type {Session} from '@/features/sessions/types';
type WindowInfo={slotStart:number;slotEnd:number;startedAt:number;endedAt:number|null};
type Preview={before:WindowInfo&{hostName:string;studioName:string;gmv:number|null;commission:number|null;closings:number|null;verified:boolean};after:WindowInfo&{hostName:string;studioName:string;gmv:string|null;commission:string|null;closings:number|null};linked:number;added:number;unlinked:number;preservedOther:number};
type Props={session:Session;hosts:{id:string;name:string}[];studios:{id:string;name:string;active?:boolean;workChoicesByDate?:Record<string,WorkChoice[]>}[];onClose:()=>void;onSaved:(session:Session)=>void|Promise<void>;onResultEdit:()=>void;onDeleted:(releasedOrders:number)=>void|Promise<void>};
const money=(v:number|string|null)=>v===null?'Belum tersedia':'Rp '+BigInt(v).toLocaleString('id-ID');
const selectClass='h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring';
export function SessionCorrectionDialog({session:s,hosts,studios,onClose,onSaved,onResultEdit,onDeleted}:Props){
 const [form,setForm]=useState({hostId:s.hostId,studioId:s.studioId,startedAt:actualInput(s.startedAt),endedAt:actualInput(s.endedAt??s.startedAt),reason:'',duration:s.flexible?'1440':'60'});
 const [review,setReview]=useState<{preview:Preview;key:string}|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const pending=useRef(false);
 const [advanced,setAdvanced]=useState(false);
 const actualUnchanged=parseActualInput(form.startedAt,s.startedAt)===s.startedAt&&parseActualInput(form.endedAt,s.endedAt??s.startedAt)===s.endedAt;
 const scheduleChanged=!actualUnchanged||form.studioId!==s.studioId||form.duration!==(s.flexible?'1440':'60');
 const hostOnly=form.hostId!==s.hostId&&!scheduleChanged;
 function change(k:keyof typeof form,v:string){setForm(f=>({...f,[k]:v}));setReview(null);setError('')}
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
  const startedAt=parseActualInput(form.startedAt,s.startedAt),endedAt=parseActualInput(form.endedAt,s.endedAt??s.startedAt);
  const duration=Number(form.duration);
  if(startedAt===null||endedAt===null||startedAt>=endedAt||form.reason.trim().length<5||form.reason.trim().length>300){setError('Isi waktu aktual yang valid dan alasan minimal 5 karakter.');return}
  const planned=scheduleChanged?liveDurationSlot(s.date,startedAt,duration):{slotStart:s.slotStart,slotEnd:s.slotEnd};
  if(!planned){setError('Jam mulai aktual harus berada pada tanggal awal sesi. Jam selesai boleh melewati tengah malam.');return}
  pending.current=true;setBusy(true);setError('');
  try{
   const res=await fetchApi<{preview:Preview;key:string;session?:Session}>('/api/admin/session-correction/'+encodeURIComponent(s.id),{method:'POST',body:JSON.stringify({hostId:form.hostId,studioId:form.studioId,reason:form.reason,...planned,...(scheduleChanged?{duration}:{}),startedAt,endedAt,action:apply?'apply':'preview',key:review?.key})});
   if(!res.ok){setError(res.err);setReview(null);return}
   if(apply){if(!res.session){setError('Respons simpan tidak lengkap. Muat ulang.');return}await onSaved(res.session);onClose()}else setReview({preview:res.preview,key:res.key});
  }catch{setError('Gagal memproses koreksi. Periksa koneksi dan muat ulang jika diperlukan.');setReview(null)}finally{pending.current=false;setBusy(false)}
 }
 const [deleting,setDeleting]=useState(false),[deleteReason,setDeleteReason]=useState('');
 async function removeSession(){
  if(pending.current)return;
  const reason=deleteReason.trim();
  if(reason.length<5||reason.length>300){setError('Isi alasan penghapusan 5?300 karakter.');return}
  setError('');setBusy(true);pending.current=true;
  try{
   const res=await fetchApi<{releasedOrders:number}>('/api/admin/session-correction/'+encodeURIComponent(s.id),{
    method:'DELETE',body:JSON.stringify({confirm:true,reason,expectedStartedAt:s.startedAt,expectedEndedAt:s.endedAt,expectedHostId:s.hostId,expectedStudioId:s.studioId}),
   });
   if(!res.ok){setError(res.err);return}
   await onDeleted(res.releasedOrders);
  }catch{setError('Gagal memeriksa hasil penghapusan. Muat ulang sebelum mencoba lagi.')}
  finally{setBusy(false);pending.current=false}
 }
 if(deleting)return <StudioDialog title="Hapus sesi live?" description={s.hostName+' ? '+s.studioName+' ? '+fmtDate(s.date)} busy={busy} onClose={()=>{setDeleting(false);setError('')}} footer={<><Button type="button" variant="outline" disabled={busy} onClick={()=>{setDeleting(false);setError('')}}>Kembali</Button><Button type="submit" form="delete-session-form" variant="destructive" disabled={busy}>{busy?'Menghapus...':'Hapus sesi'}</Button></>}>
  <form id="delete-session-form" className="space-y-3" onSubmit={e=>{e.preventDefault();void removeSession()}}>
   <p className="text-sm">Sesi akan dihapus. Order Excel yang terkait akan dilepas ke daftar Pesanan luar jam untuk ditinjau.</p>
   {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
   <Input label="Alasan penghapusan" value={deleteReason} onChange={e=>setDeleteReason(e.target.value)} required minLength={5} maxLength={300} disabled={busy}/>
  </form>
 </StudioDialog>;
 const p=review?.preview;
 return <StudioDialog title="Edit sesi live" description={s.hostName+' · '+s.studioName+' · '+fmtDate(s.date)} busy={busy} onClose={onClose} wide footer={<><Button variant="outline" className="text-destructive" type="button" disabled={busy} onClick={()=>{setDeleting(true);setError('')}}>Hapus sesi</Button><Button variant="outline" type="button" disabled={busy} onClick={onClose}>Batal</Button><Button type="button" variant="outline" disabled={busy} onClick={onResultEdit}>Koreksi viewers / catatan</Button><Button type="submit" form="session-correction-form" disabled={busy}>{busy?'Memproses...':hostOnly?'Simpan host':review?'Simpan koreksi':'Periksa dampak'}</Button></>}>
  <form id="session-correction-form" onSubmit={e=>{e.preventDefault();void submit(!!review)}} className="space-y-4">
   {error&&<p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
   <div className="space-y-3">
    <label className="space-y-1 text-sm font-medium">Host<select className={selectClass} value={form.hostId} disabled={busy} onChange={e=>change('hostId',e.target.value)}>{!hosts.some(h=>h.id===s.hostId)&&<option value={s.hostId}>{s.hostName} (lama)</option>}{hosts.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
    <button type="button" disabled={busy} aria-expanded={advanced} aria-controls="session-advanced-fields" className="text-sm font-medium text-primary underline underline-offset-4" onClick={()=>setAdvanced(v=>!v)}>{advanced?"Sembunyikan pengaturan waktu & studio":"Edit waktu atau studio (opsional)"}</button>
   </div>
   <div id="session-advanced-fields" hidden={!advanced} className="space-y-4">
   <label className="space-y-1 text-sm font-medium">Studio<select className={selectClass} value={form.studioId} disabled={busy} onChange={e=>change('studioId',e.target.value)}>{!studios.some(st=>st.id===s.studioId&&st.active)&&<option value={s.studioId}>{s.studioName} (lama)</option>}{studios.filter(st=>st.active).map(st=><option key={st.id} value={st.id}>{st.name}</option>)}</select></label>
   <label className="space-y-1 text-sm font-medium">Durasi rencana<select className={selectClass} value={form.duration} disabled={busy} onChange={e=>change('duration',e.target.value)}><option value="60">1 jam</option><option value="1440">Fleksibel hingga 24 jam</option></select></label>
   <fieldset className="space-y-2"><legend className="text-sm font-semibold">Waktu live aktual (WIB)</legend><div className="grid gap-3 sm:grid-cols-2"><Input label="Mulai live" id="correction-actual-start" type="datetime-local" step={1} required value={form.startedAt} disabled={busy} onChange={e=>change('startedAt',e.target.value)}/><Input label="Stop live" id="correction-actual-end" type="datetime-local" step={1} required value={form.endedAt} disabled={busy} onChange={e=>change('endedAt',e.target.value)}/></div><p className="text-xs text-muted-foreground">Pencocokan order Excel mengikuti waktu aktual. Jika hanya salah host, biarkan jam tetap.</p></fieldset>
   </div>
   <Input label={hostOnly?"Alasan koreksi (opsional)":"Alasan koreksi"} required={!hostOnly} minLength={hostOnly?undefined:5} maxLength={300} value={form.reason} disabled={busy} onChange={e=>change('reason',e.target.value)} placeholder="Contoh: Host yang tercatat salah"/>
   {hostOnly&&<p role="status" className="text-sm">Nama dan kepemilikan sesi akan berubah. Jam, viewers dan hasil penjualan tetap.</p>}
   <p className="text-xs text-muted-foreground">Sesi yang dikoreksi perlu diverifikasi ulang. Sesi aktif, backup, dan periode final tidak dapat diubah.</p>
   {p&&<section className="space-y-3 rounded-lg border border-border p-3" aria-label="Pratinjau dampak"><h3 className="font-semibold text-sm">Pratinjau dampak</h3><p className="text-sm">{p.before.hostName} / {p.before.studioName} → {p.after.hostName} / {p.after.studioName}</p><p className="text-xs text-muted-foreground">Slot {hhmm(p.before.slotStart)}–{hhmm(p.before.slotEnd)} → {hhmm(p.after.slotStart)}–{hhmm(p.after.slotEnd)}</p><p className="text-xs text-muted-foreground">Aktual {actualInput(p.before.startedAt).replace("T"," ")} – {p.before.endedAt===null?"—":actualInput(p.before.endedAt).replace("T"," ")} → {actualInput(p.after.startedAt).replace("T"," ")} – {p.after.endedAt===null?"—":actualInput(p.after.endedAt).replace("T"," ")} WIB</p><dl className="grid gap-2 text-sm sm:grid-cols-3">{([['GMV',money(p.before.gmv),money(p.after.gmv)],['Komisi',money(p.before.commission),money(p.after.commission)],['Closing',p.before.closings??'—',p.after.closings??'—']] as const).map(([label,before,after])=><div key={label} className="rounded bg-muted/40 p-2"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words">{before} → <strong>{after}</strong></dd></div>)}</dl><p className="text-sm">{p.linked} order terhubung · {p.added} baru cocok · {p.unlinked} perlu review</p>{p.unlinked>0&&<p className="text-sm text-destructive">Order yang tidak cocok dilepas ke Pesanan luar jam, bukan dihapus.</p>}{p.preservedOther>0&&<p className="text-xs text-muted-foreground">{p.preservedOther} order milik sesi lain dipertahankan.</p>}<p className="text-xs text-muted-foreground">Periksa hasil sebelum menyimpan. Perubahan tercatat di audit log.</p></section>}
  </form>
 </StudioDialog>
}

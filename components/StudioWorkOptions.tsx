'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {StudioDialog} from '@/components/StudioDialog';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Badge} from '@/components/ui/badge';
import {fetchApi} from '@/lib/api-service';
import {hhmm} from '@/lib/time';
import {parseWorkRules,describeWorkRevision,type WorkOption,type WorkRules} from '@/lib/studio-work-options';
import type {DailyRevision} from '@/lib/studio-adaptive';
import type {Studio} from '@/features/studios/types';
type Version={effectiveDate:string;rules:WorkRules};
type Data={today:string;versions:Version[];hosts:{id:string;name:string}[];current:{rules:WorkRules;key:string;revision:DailyRevision}|null;history:{date:string;effective:number;revision:DailyRevision;actor:string}[]};
const endpoint='/api/admin/studio-work-options';
const selectClass='h-10 w-full rounded-md border border-input bg-background px-3 text-sm';
function newOption(id:string,open=480,close=1080):WorkOption{return {id,name:'',open,close,duration:60,hostCount:2,hostSelectable:true}}
function suggested(studio:Studio):WorkRules{
 if(studio.name.trim().toLowerCase()==='furniture')return {defaultId:'berdua',options:[{...newOption('berdua'),name:'Berdua'},{...newOption('sendiri',360,1020),name:'Sendiri',duration:null,hostCount:1}]};
 const open=studio.openHour*60,close=studio.closeHour*60;
 return {defaultId:'normal',options:[{...newOption('normal',open,close),name:'Normal',hostCount:studio.config?.duration===null?1:2,duration:studio.config?.duration===null?null:60}]};
}
function timeValue(value:string){const [h,m]=value.split(':').map(Number);return h*60+m}
export function StudioWorkOptions({studio,onSaved,onClose}:{studio:Studio;onSaved:()=>void|Promise<void>;onClose:()=>void}){
 const [data,setData]=useState<Data|null>(null),[rules,setRules]=useState<WorkRules>(()=>suggested(studio)),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const pending=useRef(false),seq=useRef(0);
 const [editingId,setEditingId]=useState<string|null>(null);
 const [todayOption,setTodayOption]=useState(''),[todayHost,setTodayHost]=useState('');
 async function load(){
  const n=++seq.current;const res=await fetchApi<Data>(endpoint+'?studioId='+encodeURIComponent(studio.id),{cache:'no-store'});
  if(n!==seq.current)return;
  if(!res.ok){setError(res.err);return}
  setData(res);setRules(res.versions.at(-1)?.rules??suggested(studio));setEditingId(null);setTodayOption(res.current?.revision.option?.id??res.current?.rules.defaultId??'');setTodayHost(res.current?.revision.hosts[0]??'');
 }
 useEffect(()=>{void load();return()=>{seq.current++}},[studio.id]);
 function change(id:string,patch:Partial<WorkOption>){setRules(r=>({...r,options:r.options.map(o=>o.id===id?{...o,...patch}:o)}))}
 function remove(id:string){setEditingId(null);setRules(r=>{const options=r.options.filter(o=>o.id!==id);return {options,defaultId:r.defaultId===id?options[0]?.id??'':r.defaultId}})}
 async function save(e:FormEvent){
  e.preventDefault();if(!data||pending.current)return;
  const valid=parseWorkRules(rules);if(!valid){setError('Periksa opsi: nama harus unik, jam buka sebelum tutup, dan durasi membagi jam kerja. Sesi fleksibel hanya untuk satu host.');setEditingId(rules.options.find(o=>!o.name.trim()||o.open>=o.close||o.duration!==null&&(o.close-o.open)%o.duration!==0)?.id??rules.options[0]?.id??null);return}
  pending.current=true;setBusy(true);setError('');setMessage('');
  try{const res=await fetchApi<{effectiveDate:string}>(endpoint,{method:'POST',body:JSON.stringify({studioId:studio.id,rules:valid,expected:JSON.stringify(data.versions.at(-1)??null)})});if(!res.ok){setError(res.err);return}setMessage('Tersimpan. Berlaku mulai '+res.effectiveDate+' WIB.');await load();await onSaved()}finally{pending.current=false;setBusy(false)}
 }
 async function changeToday(){
  if(!data?.current||pending.current||!todayOption||!window.confirm('Ubah jam kerja '+studio.name+' khusus hari ini? Semua host studio akan mengikuti pilihan ini.'))return;
  pending.current=true;setBusy(true);setError('');setMessage('');
  try{const res=await fetchApi('/api/studio-work-options',{method:'POST',body:JSON.stringify({studioId:studio.id,date:data.today,optionId:todayOption,hostId:todayHost,expectedKey:data.current.key})});if(!res.ok){setError(res.err);return}setMessage('Jam kerja hari ini diperbarui.');await load();await onSaved()}finally{pending.current=false;setBusy(false)}
 }
 const active=data?.versions.filter(v=>v.effectiveDate<=data.today).at(-1),latest=data?.versions.at(-1);
 return <StudioDialog title={"Jam kerja — "+studio.name} description="Tentukan jam default dan pilihan tambahan untuk Host." busy={busy} onClose={onClose} wide footer={<><Button type="button" variant="outline" disabled={busy} onClick={onClose}>Tutup</Button><Button type="submit" form="work-option-form" disabled={busy||!data}>{busy?"Menyimpan...":"Simpan jam kerja"}</Button></>}><div className="space-y-4">
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{message&&<p role="status" className="text-sm text-success">{message}</p>}
 {!data?<div className="flex gap-2 items-center text-sm">Memuat opsi... <Button variant="outline" onClick={()=>void load()}>Muat ulang</Button></div>:<>
 <div className="text-sm"><strong>{active?'Default saat ini: '+(active.rules.options.find(o=>o.id===active.rules.defaultId)?.name??'—'):'Masih menggunakan jam studio sebelumnya'}</strong>{latest&&latest.effectiveDate>data.today&&<p className="text-muted-foreground">Perubahan berikutnya berlaku {latest.effectiveDate}.</p>}{!latest&&<p className="text-muted-foreground">Pilihan di bawah adalah usulan awal. Simpan untuk mengaktifkannya.</p>}</div>
 <form id="work-option-form" noValidate onSubmit={save} className="space-y-2">
 {rules.options.map((o,i)=><div key={o.id} className="rounded-lg border border-border"><div className="flex flex-wrap items-center justify-between gap-2 p-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><strong className="text-sm">{o.name.trim()||'Opsi '+(i+1)}</strong>{rules.defaultId===o.id&&<Badge variant="outline">Default</Badge>}</div><p className="mt-1 text-xs text-muted-foreground">{hhmm(o.open)}–{hhmm(o.close)} WIB · {o.duration===null?"Fleksibel":o.duration+" menit/sesi"} · {o.hostCount} host{!o.hostSelectable&&rules.defaultId!==o.id?" · Admin saja":""}</p></div><div className="flex gap-1"><Button type="button" variant="outline" size="sm" disabled={busy} aria-expanded={editingId===o.id} onClick={()=>setEditingId(id=>id===o.id?null:o.id)}>{editingId===o.id?"Ringkas":"Edit"}</Button></div></div><fieldset hidden={editingId!==o.id} className="space-y-3 border-t border-border p-3"><legend className="sr-only">Edit {o.name||"opsi"}</legend><div className="flex flex-wrap gap-2 justify-between items-center"><label className="flex items-center gap-2 text-sm"><input type="radio" name="work-default" checked={rules.defaultId===o.id} disabled={busy} onChange={()=>setRules(r=>({...r,defaultId:o.id}))}/> Jadikan default</label><Button type="button" size="sm" variant="outline" className="text-destructive" disabled={busy||rules.options.length===1} onClick={()=>{if(window.confirm("Hapus opsi "+(o.name||"ini")+" dari daftar? Riwayat lama tetap ada."))remove(o.id)}}>Hapus opsi</Button></div>
 <Input label="Nama pilihan" id={'work-name-'+o.id} maxLength={60} value={o.name} disabled={busy} onChange={e=>change(o.id,{name:e.target.value})}/>
 <div className="grid grid-cols-2 gap-3"><Input label="Jam buka (WIB)" id={'work-open-'+o.id} type="time" required value={hhmm(o.open)} disabled={busy} onChange={e=>{if(e.target.value)change(o.id,{open:timeValue(e.target.value)})}}/><div className="space-y-1"><label htmlFor={'work-close-'+o.id} className="text-sm font-medium">Jam tutup (WIB)</label><div className="flex flex-wrap gap-2"><Input aria-label="Jam tutup" id={'work-close-'+o.id} type="time" required value={o.close===1440?'00:00':hhmm(o.close)} disabled={busy} onChange={e=>{if(e.target.value)change(o.id,{close:timeValue(e.target.value)||1440})}}/><span className="text-xs text-muted-foreground">00:00 = 24:00</span></div></div></div>
 <div className="grid grid-cols-2 gap-3"><Input label="Jumlah host" id={'work-count-'+o.id} type="number" required min={1} max={20} value={o.hostCount} disabled={busy||o.duration===null} onChange={e=>change(o.id,{hostCount:Number(e.target.value)})}/><div className="space-y-1"><label htmlFor={'work-duration-'+o.id} className="text-sm font-medium">Durasi sesi</label><select id={'work-duration-'+o.id} className={selectClass} value={o.duration??'flex'} disabled={busy} onChange={e=>change(o.id,e.target.value==='flex'?{duration:null,hostCount:1}:{duration:Number(e.target.value)})}><option value="flex">Fleksibel</option>{[30,60,90,120].map(n=><option key={n} value={n}>{n} menit</option>)}</select></div></div>
 <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={o.hostSelectable} disabled={busy} onChange={e=>change(o.id,{hostSelectable:e.target.checked})}/> Host boleh memilih opsi ini</label>
 {rules.defaultId===o.id&&<p className="text-xs text-muted-foreground">Default tetap dapat digunakan host yang berizin, tanpa konfirmasi harian.</p>}
 </fieldset></div>)}
 <Button type="button" variant="outline" disabled={busy||rules.options.length>=20} onClick={()=>{const id="option-"+Date.now()+"-"+rules.options.length;setRules(r=>({...r,options:[...r.options,newOption(id,studio.openHour*60,studio.closeHour*60)]}));setEditingId(id)}}>+ Tambah opsi</Button>
 <p className="text-xs text-muted-foreground">Default berlaku otomatis setiap hari. Pilihan Host hanya berlaku hari itu; jumlah host bukan absensi.</p>
 </form>
 {data.current&&<details className="rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-medium">Koreksi pilihan hari ini (opsional)</summary><div className="space-y-3 pt-3"><p className="text-sm">Saat ini: {describeWorkRevision(data.current.revision)} · {hhmm(data.current.revision.open)}–{hhmm(data.current.revision.close)}</p><label htmlFor="today-option" className="text-sm">Opsi hari ini</label><select id="today-option" className={selectClass} value={todayOption} onChange={e=>setTodayOption(e.target.value)} disabled={busy}>{data.current.rules.options.map(o=><option key={o.id} value={o.id}>{o.name} · {hhmm(o.open)}–{hhmm(o.close)}</option>)}</select>{data.current.rules.options.find(o=>o.id===todayOption)?.duration===null&&<><label htmlFor="today-host" className="text-sm">Host yang bekerja sendiri</label><select id="today-host" className={selectClass} value={todayHost} onChange={e=>setTodayHost(e.target.value)} disabled={busy}><option value="">Pilih host</option>{data.hosts.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}</select></>}<Button type="button" variant="outline" disabled={busy||!todayOption||data.current.rules.options.find(o=>o.id===todayOption)?.duration===null&&!todayHost} onClick={()=>void changeToday()}>Gunakan hari ini</Button></div></details>}
 <details><summary className="cursor-pointer text-sm font-medium">Riwayat pilihan harian ({data.history.length})</summary><div className="divide-y divide-border">{data.history.map((h,i)=><div key={i} className="py-2 text-sm"><p>{h.date} · {describeWorkRevision(h.revision)} <Badge variant="outline">{hhmm(h.effective)} efektif</Badge></p><p className="text-xs text-muted-foreground">{hhmm(h.revision.open)}–{hhmm(h.revision.close)} WIB · {h.actor}</p></div>)}</div></details>
 </>}
 </div></StudioDialog>
}

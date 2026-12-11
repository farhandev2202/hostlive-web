'use client';
import {CheckCircle2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {hhmm} from '@/lib/time';
import {selectWorkOption} from '@/lib/studio-form-ui';
import type {WorkOption} from '@/lib/studio-work-options';
import type {DailyRevision} from '@/lib/studio-adaptive';
export type HostWorkMode={studioId:string;key:string;options:WorkOption[];defaultId:string;currentId:string|null;currentName:string;current:DailyRevision};
export function HostWorkOptions({mode,busy,blocked,hostId,onSelect}:{mode:HostWorkMode;busy:boolean;blocked:boolean;hostId:string;onSelect:(option:WorkOption)=>void}){
 const current=mode.current,active=mode.options.find(o=>o.id===mode.currentId);
 const handover=!!active&&active.duration===null&&current.hosts.length>0&&!current.hosts.includes(hostId);
 const disabled=busy||blocked;
 return <div className="space-y-1.5">
  <label htmlFor="host-work-option" className="block text-[13px] font-medium">Jadwal studio hari ini</label>
  <select id="host-work-option" aria-describedby="host-work-status" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70" value={mode.currentId??''} disabled={disabled} onChange={e=>{const option=selectWorkOption(mode.options,e.target.value,mode.currentId,disabled);if(option)onSelect(option)}}>
   {!active&&<option value={mode.currentId??''}>{mode.currentName} · {hhmm(current.open)}–{hhmm(current.close)}</option>}
   {mode.options.map(o=><option key={o.id} value={o.id}>{o.name} · {hhmm(o.open)}–{hhmm(o.close)}{o.id===mode.defaultId?' (Default)':''}</option>)}
  </select>
  <div id="host-work-status" role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"><CheckCircle2 className="size-3.5 shrink-0 text-success"/><span>{busy?'Memproses...':current.duration===null?'Sesi fleksibel':'Sesi '+current.duration+' menit'} · {handover?'Host lain bertugas':'Pilihan aktif'}</span>{blocked&&<span>· Selesaikan sesi terbuka dahulu untuk mengganti.</span>}</div>
  {handover&&active&&<Button type="button" size="sm" variant="outline" disabled={disabled} onClick={()=>onSelect(active)}>Ambil alih sesi sendiri</Button>}
 </div>
}

'use client';
import {hhmm} from '@/lib/time';
import type {SessionWorkChoice as Choice} from '@/lib/session-work-plan';
export function SessionWorkChoice({id,choices,value,onChange,disabled,allowRecorded=false}:{id:string;choices:Choice[];value:string;onChange:(key:string)=>void;disabled?:boolean;allowRecorded?:boolean}){
 const chosen=choices.find(c=>c.key===value);
 return <div className="space-y-1.5"><label htmlFor={id} className="text-sm font-medium">Opsi jam kerja</label><select id={id} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring" disabled={disabled} value={value} onChange={e=>onChange(e.target.value)}><option value="">{allowRecorded?'Pertahankan jam sesi tercatat':'Pilih jam kerja'}</option>{choices.map(c=><option key={c.key} value={c.key}>{c.name} · {hhmm(c.open)}–{hhmm(c.close)} · {c.duration===null?'Fleksibel':c.duration+' menit'}</option>)}</select><p className="text-xs text-muted-foreground">{chosen?chosen.duration===null?'Sesi fleksibel dalam rentang jam kerja.':'Sesi maksimal '+chosen.duration+' menit, termasuk slot transisi.':'Jam kerja berlaku untuk sesi ini saja.'}</p></div>
}

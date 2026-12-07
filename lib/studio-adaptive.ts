import type {PlannedSlot} from './studio-config';
import {isValidDate} from './time';
import {parseWorkOption,type WorkOption} from './studio-work-options';

export type AdaptiveTemplate={singleOpen:number;singleClose:number;rotationOpen:number;rotationClose:number;rotationDuration:number};
export type DailyRevision={mode:'single'|'rotation';open:number;close:number;duration:number|null;hosts:string[];effective:number;option?:WorkOption};
export type DailyOperation={date:string;enabled:boolean;revisions:DailyRevision[]};
export type OccupiedSession={date:string;slotStart:number;slotEnd:number;endedAt:number|null;status:string;flexible?:boolean};
export const defaultAdaptiveTemplate=():AdaptiveTemplate=>({singleOpen:6,singleClose:17,rotationOpen:8,rotationClose:18,rotationDuration:60});
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max;
export function parseAdaptiveTemplate(v:unknown):AdaptiveTemplate|null{
 if(!v||typeof v!=='object'||Array.isArray(v))return null;
 const x=v as Record<string,unknown>;
 if(!integer(x.singleOpen,0,23)||!integer(x.singleClose,1,24)||x.singleOpen>=x.singleClose||!integer(x.rotationOpen,0,23)||!integer(x.rotationClose,1,24)||x.rotationOpen>=x.rotationClose||!integer(x.rotationDuration,30,120)||![30,60,90,120].includes(x.rotationDuration))return null;
 return {singleOpen:x.singleOpen,singleClose:x.singleClose,rotationOpen:x.rotationOpen,rotationClose:x.rotationClose,rotationDuration:x.rotationDuration};
}
export function parseDailyHosts(v:unknown):string[]|null{
 if(!Array.isArray(v)||v.length<1||v.length>2||v.some(x=>typeof x!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(x))||new Set(v).size!==v.length)return null;
 return [...v];
}
export function operationRevision(t:AdaptiveTemplate,hosts:string[],effective:number):DailyRevision{
 if(!parseDailyHosts(hosts)||!integer(effective,0,1439))throw Error('Host atau waktu efektif tidak valid.');
 return hosts.length===1?{mode:'single',open:t.singleOpen*60,close:t.singleClose*60,duration:null,hosts:[...hosts],effective}:{mode:'rotation',open:t.rotationOpen*60,close:t.rotationClose*60,duration:t.rotationDuration,hosts:[...hosts],effective};
}
export function parseDailyRevision(v:unknown):DailyRevision|null{
 if(!v||typeof v!=='object')return null;
 const r=v as Record<string,unknown>;
 if(r.option!==undefined){const option=parseWorkOption(r.option);if(!option||!integer(r.effective,0,1439)||!Array.isArray(r.hosts)||r.hosts.length>(option.duration===null?1:0)||r.hosts.some(h=>typeof h!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(h))||r.open!==option.open||r.close!==option.close||r.duration!==option.duration||r.mode!==(option.duration===null?'single':'rotation'))return null;return {mode:option.duration===null?'single':'rotation',open:option.open,close:option.close,duration:option.duration,hosts:[...r.hosts],effective:r.effective,option};}
 const hosts=parseDailyHosts(r.hosts);
 if(!hosts||!integer(r.open,0,1439)||!integer(r.close,1,1440)||r.open>=r.close||!integer(r.effective,0,1439))return null;
 if(hosts.length===1&&r.mode==='single'&&r.duration===null)return {mode:'single',open:r.open,close:r.close,duration:null,hosts,effective:r.effective};
 if(hosts.length===2&&r.mode==='rotation'&&integer(r.duration,30,120)&&[30,60,90,120].includes(r.duration))return {mode:'rotation',open:r.open,close:r.close,duration:r.duration,hosts,effective:r.effective};
 return null;
}
function segment(r:DailyRevision,until:number):PlannedSlot[]{
 const start=Math.max(r.open,r.effective),end=Math.min(r.close,until);
 if(start>=end)return [];
 if(r.duration===null)return [{start,end,hostId:r.hosts[0]??null,flexible:true,notBefore:start}];
 const out:PlannedSlot[]=[];
 // Work options may change mid-slot: use only the remaining portion of the grid.
 // Legacy daily revisions retain their original whole-slot semantics.
 for(let i=r.open;i<end;i+=r.duration){
  const a=r.option?Math.max(i,start):i,b=r.option?Math.min(i+r.duration,end):i+r.duration;
  if(a<start||b>end||a>=b)continue;
  out.push({start:a,end:b,hostId:null,...(r.hosts.length?{eligibleHostIds:r.hosts}:{}),notBefore:r.effective});
 }
 return out;
}
export function adaptivePlan(op:DailyOperation,date:string):PlannedSlot[]{
 if(op.date!==date||!isValidDate(date))return [];
 return op.revisions.flatMap((r,i)=>segment(r,op.revisions[i+1]?.effective??1440));
}
/** Fixed slots keep their reserved time. Only an explicitly flexible, finished session releases unused time. */
export function occupiedSlotEnd(s:OccupiedSession):number{
 if(!s.flexible||s.status!=='selesai'||s.endedAt===null)return s.slotEnd;
 const day=Date.parse(s.date+'T00:00:00+07:00');
 if(!Number.isFinite(day))return s.slotEnd;
 return Math.min(1440,Math.max(s.slotStart+1,Math.ceil((s.endedAt-day)/60000)));
}
export function availableAdaptivePlan(op:DailyOperation,date:string,sessions:OccupiedSession[]):PlannedSlot[]{
 if(op.date!==date)return [];
 const revision=op.revisions.at(-1);
 if(!revision)return [];
 const slots=segment(revision,1440);
 if(revision.mode!=='single'||!slots.length)return slots;
 const slot=slots[0];
 const start=Math.max(slot.start,...sessions.filter(s=>s.date===date).map(s=>occupiedSlotEnd(s)));
 return start<slot.end?[{...slot,start,notBefore:start}]:[];
}
export function revisionEffectiveMinute(now:number,sessions:OccupiedSession[],date:string):number{
 return Math.max(now,...sessions.filter(s=>s.date===date).map(occupiedSlotEnd));
}

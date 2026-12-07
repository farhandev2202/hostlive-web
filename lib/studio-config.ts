import {campaignSlots,supportsCampaign,type Campaign} from './campaign';
import {adaptivePlan,type DailyOperation} from './studio-adaptive';
import {campaignDay,type WorkRules} from './studio-work-options';
export type StudioMode='regular'|'single'|'rotation'|'custom';
export type Assignment={hostId:string;start:number;end:number;days:number[]};
export type StudioConfig={mode:StudioMode;duration:number|null;assignments:Assignment[];backup:'all'|'assigned'|'selected';backupIds:string[];rotationPolicy?:'free'|'ordered'};
export type StudioRules={id:string;openHour:number;closeHour:number;dates24h:string[];allowedHostIds:string[]|null;config?:StudioConfig;campaigns?:Campaign[];dailyOperation?:DailyOperation;workRules?:WorkRules};
export type PlannedSlot={start:number;end:number;hostId:string|null;eligibleHostIds?:string[];flexible?:boolean;notBefore?:number};
export const defaultStudioConfig=():StudioConfig=>({mode:'regular',duration:60,assignments:[],backup:'all',backupIds:[],rotationPolicy:'free'});
export const studioModeLabel=(mode:StudioMode)=>({regular:'Reguler',single:'Middle tunggal',rotation:'Middle rotasi',custom:'Custom'}[mode]);
const idOk=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(v);
const minute=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=1440;
export function parseStudioConfig(input:unknown,open:number,close:number,allowed:string[]|null):StudioConfig{
 if(!input||typeof input!=='object')throw Error('Konfigurasi studio tidak valid.');
 const c=input as StudioConfig;
 if(!['regular','single','rotation','custom'].includes(c.mode)||!(c.duration===null||[30,60,90,120].includes(c.duration))||!['all','assigned','selected'].includes(c.backup)||!Array.isArray(c.assignments)||c.assignments.length>50||!Array.isArray(c.backupIds)||c.backupIds.length>100||!c.backupIds.every(idOk))throw Error('Aturan sesi atau backup tidak valid.');
 if(c.rotationPolicy!==undefined&&!['free','ordered'].includes(c.rotationPolicy))throw Error('Aturan giliran tidak valid.');
 if(c.mode==='regular'&&c.duration===null)throw Error('Reguler memerlukan durasi tetap.');
 if(c.mode==='single'&&(c.duration!==null||c.assignments.length!==1))throw Error('Middle tunggal memerlukan satu host dan sesi fleksibel.');
 if(c.mode==='rotation'&&(c.duration===null||c.assignments.length<2))throw Error('Rotasi memerlukan minimal dua host dan durasi tetap.');
 if(c.backup==='selected'&&!c.backupIds.length)throw Error('Pilih minimal satu host backup.');
 if(c.backup==='assigned'&&!c.assignments.length)throw Error('Tambahkan host penugasan untuk aturan backup ini.');
 const used=new Set<string>();
 const assignments=c.assignments.map(a=>{
 if(!a||!idOk(a.hostId)||used.has(a.hostId)||!minute(a.start)||!minute(a.end)||a.start>=a.end||a.start<open*60||a.end>close*60||a.start%30||a.end%30||!Array.isArray(a.days)||!a.days.length||a.days.some(d=>!Number.isInteger(d)||d<0||d>6)||allowed&&!allowed.includes(a.hostId))throw Error('Penugasan host tidak valid, duplikat, atau di luar jam studio/izin host.');
 used.add(a.hostId);return {hostId:a.hostId,start:a.start,end:a.end,days:[...new Set(a.days)].sort()};
 });
 if(c.duration===null){for(const [i,a] of assignments.entries())for(const b of assignments.slice(i+1))if(a.days.some(d=>b.days.includes(d))&&a.start<b.end&&a.end>b.start)throw Error('Sesi fleksibel tidak boleh memiliki jam kerja host yang bertumpuk. Gunakan mode rotasi dengan durasi tetap.');}
 return {mode:c.mode,duration:c.duration,assignments,backup:c.backup,backupIds:[...new Set(c.backupIds)],rotationPolicy:c.rotationPolicy??'free'};
}
export function studioBounds(s:StudioRules,date:string){return s.dates24h.includes(date)?{start:0,end:1440}:{start:s.openHour*60,end:s.closeHour*60}}
function buildRegularPlan(s:StudioRules,date:string):PlannedSlot[]{
 const c=s.config||defaultStudioConfig(),{start,end}=studioBounds(s,date);
 if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end>1440||start>=end||c.duration!==null&&(!Number.isFinite(c.duration)||c.duration<=0))return [];
 const partition=(a:number,b:number,hostId:string|null):PlannedSlot[]=>{const out:PlannedSlot[]=[];for(let x=a;x<b;){const y=c.duration===null?b:Math.min(x+c.duration,b);out.push({start:x,end:y,hostId});x=y;}return out};
 const weekday=new Date(date+'T00:00:00Z').getUTCDay(),active=c.assignments.filter(a=>a.days.includes(weekday));
 if(!c.assignments.length)return partition(start,end,null);
 if(c.duration===null)return active.flatMap(a=>partition(Math.max(start,a.start),Math.min(end,a.end),a.hostId)).sort((a,b)=>a.start-b.start);
 // A fixed grid anchored at the studio opening; use a rotating cursor among eligible assigned hosts.
 const out:PlannedSlot[]=[];let cursor=0;
 for(const slot of partition(start,end,null)){
  const eligible=(i:number)=>active.some(a=>a.hostId===c.assignments[i].hostId&&a.start<=slot.start&&a.end>=slot.end);
  if(c.rotationPolicy!=='ordered'){const eligibleHostIds=c.assignments.filter((_,i)=>eligible(i)).map(a=>a.hostId);if(eligibleHostIds.length)out.push({...slot,eligibleHostIds});continue;}
  for(let n=0;n<c.assignments.length;n++){const i=(cursor+n)%c.assignments.length;if(eligible(i)){out.push({...slot,hostId:c.assignments[i].hostId});cursor=(i+1)%c.assignments.length;break}}
 }
 return out;
}
export function buildStudioPlan(s:StudioRules,date:string):PlannedSlot[]{
 if(!campaignDay(s,date)&&s.dailyOperation?.date===date&&s.dailyOperation.enabled)return adaptivePlan(s.dailyOperation,date);
 const normal=buildRegularPlan(s,date),c=s.config||defaultStudioConfig();
 if(!supportsCampaign(c))return normal;
 const byStart=new Map(normal.map(p=>[p.start,p]));for(const start of campaignSlots(s.campaigns??[],date))if(!byStart.has(start))byStart.set(start,{start,end:start+60,hostId:null});return [...byStart.values()].sort((a,b)=>a.start-b.start);
}
export function slotAllows(slot:PlannedSlot,hostId:string){return slot.eligibleHostIds?slot.eligibleHostIds.includes(hostId):slot.hostId===null||slot.hostId===hostId}
export function primaryAllowed(s:StudioRules,hostId:string){return s.allowedHostIds===null||s.allowedHostIds.includes(hostId)}
export function backupAllowed(s:StudioRules,hostId:string){const c=s.config||defaultStudioConfig();return c.backup==='all'||(c.backup==='selected'?c.backupIds.includes(hostId):c.assignments.some(a=>a.hostId===hostId))}
export function mayStart(slot:PlannedSlot,now:number){return now>=Math.max(slot.start-10,slot.notBefore??0)&&now<slot.end}

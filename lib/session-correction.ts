import {createHash} from 'node:crypto';
import {isValidId} from './validate';
import {liveDurationSlot} from './session-correction-form';
import {isValidDate} from './time';
import {occupiedSlotEnd} from './studio-adaptive';

export type CorrectionWindow={id:string;hostId:string;studioId:string;date:string;slotStart:number;slotEnd:number;startedAt:number;endedAt:number|null;status:string;coverOf:string|null;flexible?:boolean};
export type CorrectionInput={hostId:string;studioId:string;slotStart:number;slotEnd:number;startedAt:number;endedAt:number;reason:string};
export type CorrectionOrder={id:string;studioId:string;sessionId:string|null;orderAt:number;orderDate:string};
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
export {actualInput,parseActualInput} from './session-correction-form';
export function parseSessionCorrection(body:Record<string,unknown>,date:string,now:number):CorrectionInput|null{
 const {hostId,studioId,startedAt,endedAt}=body;
 const modern=body.duration!==undefined;
 const planned=modern&&typeof startedAt==='number'?liveDurationSlot(date,startedAt,body.duration):null;
 if(modern&&!planned)return null;
 const {slotStart,slotEnd}=planned??body;
 const reason=typeof body.reason==='string'?body.reason.trim():'';
 if(!isValidDate(date)||!isValidId(hostId)||!isValidId(studioId)||!integer(slotStart,0,1439)||!integer(slotEnd,1,2879)||slotStart>=slotEnd||reason.length<5||reason.length>300)return null;
 const day=Date.parse(date+'T00:00:00+07:00');
 if(!integer(startedAt,day-600000,day+86399999)||!integer(endedAt,startedAt+1,Math.min(now,day+172800000))||endedAt-startedAt>86400000)return null;
 return {hostId,studioId,slotStart,slotEnd,startedAt,endedAt,reason};
}
/** A correction must not introduce a conflict. Historical overlap in an unchanged
 * resource and time window is not a reason to reject a host-only correction. */
export function findCorrectionConflict<T extends CorrectionWindow>(next:CorrectionWindow,others:T[],before?:CorrectionWindow,actualOnly=false){
 const sameWindow=!!before&&before.date===next.date&&before.slotStart===next.slotStart&&before.slotEnd===next.slotEnd&&before.startedAt===next.startedAt&&before.endedAt===next.endedAt&&!!before.flexible===!!next.flexible;
 const checkHost=!sameWindow||before?.hostId!==next.hostId;
 const checkStudio=!sameWindow||before?.studioId!==next.studioId;
 for(const s of others){
  if(s.id===next.id)continue;
  const host=checkHost&&s.hostId===next.hostId;
  const studio=checkStudio&&s.studioId===next.studioId&&!s.coverOf;
  if(!host&&!studio)continue;
  const nominal=s.date===next.date&&s.slotStart<occupiedSlotEnd(next)&&occupiedSlotEnd(s)>next.slotStart;
  const actual=next.endedAt!==null&&s.startedAt<next.endedAt&&(s.endedAt===null||s.endedAt>next.startedAt);
  if((!actualOnly&&nominal)||actual)return {session:s,resource:host?'host' as const:'studio' as const};
 }
 return null;
}
export function correctionConflicts(next:CorrectionWindow,others:CorrectionWindow[],before?:CorrectionWindow){
 return findCorrectionConflict(next,others,before)!==null;
}
/** Keep historical assignments on host/slot-only edits. For actual time/studio changes,
 * remove only invalid links to the edited session, and add eligible unassigned orders.
 * Never steal an order already attached to another session. */
export function planCorrectionOrders<T extends CorrectionOrder>(before:CorrectionWindow,next:CorrectionWindow,orders:T[]){
 const changed=before.studioId!==next.studioId||before.startedAt!==next.startedAt||before.endedAt!==next.endedAt;
 return orders.map(o=>{
  if(!changed||o.sessionId&&o.sessionId!==before.id)return {...o};
  const inside=o.studioId===next.studioId&&next.endedAt!==null&&o.orderAt>=next.startedAt&&o.orderAt<next.endedAt;
  return {...o,sessionId:inside?next.id:null};
 });
}
export function correctionKey(value:unknown){return createHash('sha256').update(JSON.stringify(value)).digest('hex')}

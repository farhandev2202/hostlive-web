import type {WorkOption} from './studio-work-options';
import {isValidDate} from './time';
export function selectWorkOption(options:WorkOption[],id:string,currentId:string|null,blocked:boolean){
 return blocked||id===currentId?undefined:options.find(o=>o.id===id);
}
export function campaignTime(date:string,hour:number){
 return isValidDate(date)&&Number.isInteger(hour)&&hour>=0&&hour<=23?date+'T'+String(hour).padStart(2,'0')+':00':'';
}
export function changeDateList(raw:string,date:string,action:'add'|'remove'){
 const dates=raw.split(',').map(s=>s.trim()).filter(Boolean);
 if(!isValidDate(date))return raw;
 return [...new Set(action==='add'?[...dates,date]:dates.filter(d=>d!==date))].sort().join(', ');
}

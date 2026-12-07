import {WIB_OFFSET_MS} from './time';
export function actualInput(ms:number){return new Date(ms+WIB_OFFSET_MS).toISOString().slice(0,19)}
export function parseActualInput(value:string,original:number):number|null{
 if(!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value))return null;
 const normalized=value.length===16?value+':00':value,ms=Date.parse(normalized+'+07:00');
 if(!Number.isFinite(ms)||actualInput(ms)!==normalized)return null;
 return actualInput(original)===normalized?original:ms;
}
export function slotMinute(value:string):number|null{
 if(value==='24:00')return 1440;
 if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))return null;
 const [h,m]=value.split(':').map(Number);return h*60+m;
}

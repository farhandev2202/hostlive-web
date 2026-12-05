export type Campaign={name:string;start:number;end:number|null};
export const HOUR=3600000;
export const dayEpoch=(date:string)=>Date.parse(date+'T00:00:00+07:00');
export const wibHour=(ms:number)=>new Date(ms+7*HOUR).toISOString().slice(0,16);
export function parseCampaignHour(v:unknown):number{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):00$/.test(v))throw Error('Gunakan tanggal dan jam bulat WIB.');
 const n=Date.parse(v+':00+07:00');if(!Number.isFinite(n)||wibHour(n)!==v)throw Error('Tanggal campaign tidak valid.');return n;
}
export function campaignSlots(campaigns:Campaign[],date:string){
 const day=dayEpoch(date),out:number[]=[];
 if(!Number.isFinite(day))return out;
 for(let h=0;h<24;h++){const a=day+h*HOUR,b=a+HOUR;if(campaigns.some(c=>c.start<=a&&(c.end===null||c.end>=b)))out.push(h*60);}
 return out;
}
export function campaignActive(campaigns:Campaign[],now=Date.now()){return campaigns.some(c=>c.start<=now&&(c.end===null||now<c.end))}
export function supportsCampaign(c:{mode:string;duration:number|null;assignments:unknown[]}){
 // Campaign extends the same unrestricted hourly roster; never override fixed assignments.
 return c.mode==='regular'&&c.duration===60&&c.assignments.length===0;
}

import type {DailyOperation,DailyRevision,OccupiedSession} from './studio-adaptive';
import {availableAdaptivePlan,revisionEffectiveMinute} from './studio-adaptive';
import {isValidDate} from './time';
import {campaignSlots,type Campaign} from './campaign';

export type WorkOption={id:string;name:string;open:number;close:number;duration:number|null;hostCount:number;hostSelectable:boolean};
export type WorkRules={defaultId:string;options:WorkOption[]};
const idOk=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v);
const integer=(v:unknown,a:number,b:number):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=a&&v<=b;
export function parseWorkOption(input:unknown):WorkOption|null{
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const o=input as Record<string,unknown>;
 if(!idOk(o.id)||typeof o.name!=='string'||!o.name.trim()||o.name.trim().length>60||!integer(o.open,0,1439)||!integer(o.close,1,1440)||o.open>=o.close||!integer(o.hostCount,1,20)||typeof o.hostSelectable!=='boolean')return null;
 if(o.duration===null){if(o.hostCount!==1)return null}
 else if(!integer(o.duration,30,120)||![30,60,90,120].includes(o.duration)||(o.close-o.open)%o.duration!==0)return null;
 return {id:o.id,name:o.name.trim(),open:o.open,close:o.close,duration:o.duration,hostCount:o.hostCount,hostSelectable:o.hostSelectable};
}
export function parseWorkRules(input:unknown):WorkRules|null{
 if(!input||typeof input!=='object')return null;
 const x=input as Record<string,unknown>;
 if(!idOk(x.defaultId)||!Array.isArray(x.options)||x.options.length<1||x.options.length>20)return null;
 const options=x.options.map(parseWorkOption);
 if(options.some(o=>!o))return null;
 const valid=options as WorkOption[];
 if(new Set(valid.map(o=>o.id)).size!==valid.length||new Set(valid.map(o=>o.name.toLocaleLowerCase('id-ID'))).size!==valid.length||!valid.some(o=>o.id===x.defaultId))return null;
 return {defaultId:x.defaultId,options:valid};
}
export function workRevision(option:WorkOption,effective:number,hostId?:string):DailyRevision{
 if(!parseWorkOption(option)||!integer(effective,0,1439)||hostId!==undefined&&!idOk(hostId))throw Error('Opsi jam kerja tidak valid.');
 return {mode:option.duration===null?'single':'rotation',open:option.open,close:option.close,duration:option.duration,hosts:option.duration===null&&hostId?[hostId]:[],effective,option:{...option}};
}
export function defaultWorkOperation(rules:WorkRules,date:string):DailyOperation{
 const option=rules.options.find(o=>o.id===rules.defaultId);
 if(!option||!isValidDate(date))throw Error('Default jam kerja tidak valid.');
 return {date,enabled:true,revisions:[workRevision(option,0)]};
}
export function workOptionsForHost(rules:WorkRules){return rules.options.filter(o=>o.hostSelectable||o.id===rules.defaultId)}
export function workSelectionKey(op:DailyOperation|undefined):string{
 return JSON.stringify([op?.date??null,op?.revisions??[]]);
}
export function campaignDay(studio:{dates24h:string[];campaigns?:Campaign[]},date:string){
 return studio.dates24h.includes(date)||campaignSlots(studio.campaigns??[],date).length>0;
}
export function chooseWorkOperation(x:{rules:WorkRules;operation:DailyOperation;date:string;optionId:string;hostId:string;admin:boolean;expectedKey:string;now:number;sessions:OccupiedSession[]}):{ok:true;revision:DailyRevision;unchanged?:boolean}|{ok:false;err:string}{
 if(x.operation.date!==x.date||x.expectedKey!==workSelectionKey(x.operation))return {ok:false,err:'Jam kerja berubah. Muat ulang dan pilih kembali.'};
 const option=x.rules.options.find(o=>o.id===x.optionId);
 if(!option||!x.admin&&!option.hostSelectable&&option.id!==x.rules.defaultId)return {ok:false,err:'Opsi ini tidak diizinkan.'};
 if(x.sessions.some(s=>s.status==='berjalan'||s.status==='menunggu_hasil'))return {ok:false,err:'Selesaikan sesi dan input viewers terlebih dahulu.'};
 const current=x.operation.revisions.at(-1);
 const effective=revisionEffectiveMinute(Math.max(x.now,current?.effective??0),x.sessions,x.date);
 if(effective>=1440)return {ok:false,err:'Tidak ada waktu tersisa hari ini.'};
 const revision=workRevision(option,effective,option.duration===null?x.hostId:undefined);
 if(current?.option?.id===option.id&&JSON.stringify(current.option)===JSON.stringify(option)&&JSON.stringify(current.hosts)===JSON.stringify(revision.hosts))return {ok:true,revision:current,unchanged:true};
 if(!availableAdaptivePlan({date:x.date,enabled:true,revisions:[revision]},x.date,x.sessions).some(s=>s.end>x.now&& !x.sessions.some(old=>old.date===x.date&&old.slotStart<s.end&&revisionEffectiveMinute(0,[old],x.date)>s.start)))return {ok:false,err:'Tidak ada slot baru tersisa untuk opsi ini hari ini.'};
 return {ok:true,revision};
}
export function describeWorkRevision(r:DailyRevision|undefined){return r?.option?.name??(r?(r.duration===null?'Sendiri':'Rotasi'):'Aturan studio')}

export type PeriodKind='day'|'month'|'quarter'|'year';
export type Range={from:string;to:string;partial:boolean;future:boolean;label:string};
const DAY=86400000;
const date=(y:number,m:number,d=1)=>new Date(Date.UTC(y,m,d)).toISOString().slice(0,10);
const days=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/DAY)+1;
const plus=(a:string,n:number)=>new Date(Date.parse(a)+n*DAY).toISOString().slice(0,10);
function bounds(y:number,m:number,length:number){return {from:date(y,m),to:date(y,m+length,0)}}
function range(y:number,m:number,length:number,today:string,label:string):Range{
 const {from,to}=bounds(y,m,length);return {from,to:to>today&&from<=today?today:to,partial:from<=today&&to>today,future:from>today,label};
}
export function periodPlan(kind:PeriodKind,month:string,today:string,day?:string){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!/^\d{4}-\d{2}-\d{2}$/.test(today))throw Error('Periode tidak valid.');
 const [y,m]=month.split('-').map(Number);if(y<2000||y>2099)throw Error('Tahun tidak valid.');
 if(kind==='day'){
  if(!day||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day.slice(0,7)!==month||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day)throw Error('Tanggal tidak valid.');
  const current:Range={from:day,to:day,label:day,partial:day===today,future:day>today};
  const prior=plus(day,-1),previous:Range={from:prior,to:prior,label:prior,partial:false,future:prior>today};
  const quarters=Array.from({length:4},(_,i)=>range(y,i*3,3,today,'Q'+(i+1)));
  return {current,comparison:{...current},previous,quarters,year:y,from:prior,to:day};
 }
 const len=kind==='year'?12:kind==='quarter'?3:1;
 const start=kind==='year'?0:kind==='quarter'?Math.floor((m-1)/3)*3:m-1;
 const caption=(a:number,b:number)=>kind==='year'?String(a):kind==='quarter'?'Q'+(Math.floor(b/3)+1)+' '+a:date(a,b).slice(0,7);
 const priorDate=new Date(Date.UTC(y,start-len,1)),py=priorDate.getUTCFullYear(),pm=priorDate.getUTCMonth();
 const current=range(y,start,len,today,caption(y,start)),prev=range(py,pm,len,today,caption(py,pm));
 const comparison={...current},previous={...prev};
 if(current.partial&&!current.future){const n=Math.min(days(current.from,current.to),days(prev.from,prev.to));comparison.to=plus(current.from,n-1);previous.to=plus(prev.from,n-1);previous.partial=previous.to!==prev.to;}
 const quarters=Array.from({length:4},(_,i)=>range(y,i*3,3,today,'Q'+(i+1)));
 return {current,comparison,previous,quarters,year:y,from:previous.from,to:current.to};
}
export type Metrics={gmv:number;commission:number;orders:number;tms:number;validOrders:number;unknownGmv:number};
export const emptyMetrics=():Metrics=>({gmv:0,commission:0,orders:0,tms:0,validOrders:0,unknownGmv:0});
export function sumMetrics<T extends Metrics>(rows:T[]):Metrics{return rows.reduce((a,b)=>({gmv:a.gmv+b.gmv,commission:a.commission+b.commission,orders:a.orders+b.orders,tms:a.tms+b.tms,validOrders:a.validOrders+b.validOrders,unknownGmv:a.unknownGmv+b.unknownGmv}),emptyMetrics())}
export function delta(current:number,previous:number,hasCurrent:boolean,hasPrevious:boolean){return hasCurrent&&hasPrevious&&previous>0?(current-previous)/previous*100:null}
export function within(r:Range,d:string){return !r.future&&d>=r.from&&d<=r.to}
export function totalsFor<T extends Metrics&{date:string}>(rows:T[],r:Range){const selected=rows.filter(x=>within(r,x.date));const metrics=sumMetrics(selected);return {...metrics,hasData:selected.length>0,tmsRate:metrics.orders?metrics.tms/metrics.orders*100:null}}

/** Calendar buckets for the actual selected range; missing imports are not zero sales. */
export function trendBuckets<T extends Metrics&{date:string}>(rows:T[],r:Range,kind:PeriodKind){
 if(r.future||kind==='day')return [];
 const result:(Range&ReturnType<typeof totalsFor>)[]=[];
 let start=r.from;
 while(start<=r.to){
  const [y,m]=start.split('-').map(Number);
  const end=kind==='month'?start:date(y,m,0);
  const to=end<r.to?end:r.to;
  const bucket:Range={from:start,to,label:kind==='month'?start.slice(8):start.slice(0,7),partial:r.partial&&to===r.to,future:false};
  result.push({...bucket,...totalsFor(rows,bucket)});
  start=plus(to,1);
 }
 return result;
}

/** One-hour WIB buckets; the current day stops at the current hour. */
export function hourlyBuckets<T extends Metrics&{hour:number}>(rows:T[],r:Range,lastHour=23){
 if(r.future)return [];
 return Array.from({length:Math.max(0,Math.min(23,lastHour))+1},(_,hour)=>{
  const selected=rows.filter(x=>x.hour===hour),m=sumMetrics(selected),label=String(hour).padStart(2,'0')+':00';
  return {...r,label,...m,partial:r.partial&&hour===lastHour,hasData:selected.length>0,tmsRate:m.orders?m.tms/m.orders*100:null};
 });
}

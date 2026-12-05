import {emptyMetrics,sumMetrics,type Metrics} from './business-periods';
export type AnalysisMode='daily'|'monthly'|'yearly';
export type AnalysisBucket={key:string;from:string;to:string;future:boolean;partial:boolean};
export type AnalysisRow=AnalysisBucket&Metrics&{hasData:boolean;tmsRate:number|null};
const iso=(y:number,m:number,d=1)=>new Date(Date.UTC(y,m,d)).toISOString().slice(0,10);
export function analysisPlan(mode:AnalysisMode,month:string,year:number,startYear:number,endYear:number,today:string){
 const currentYear=Number(today.slice(0,4));
 const valid=(n:number)=>Number.isInteger(n)&&n>=2000&&n<=currentYear&&n<=2099;
 const buckets:AnalysisBucket[]=[];
 const add=(key:string,from:string,end:string)=>{const future=from>today; buckets.push({key,from,to:future?end:end>today?today:end,future,partial:!future&&end>=today});};
 if(mode==='daily'){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month>today.slice(0,7))throw Error('Bulan tidak valid');
  const [y,m]=month.split('-').map(Number);if(!valid(y))throw Error('Tahun tidak valid');
  for(let day=1;day<=Number(iso(y,m,0).slice(8));day++){const d=iso(y,m-1,day);add(d,d,d)}
 }else if(mode==='monthly'){
  if(!valid(year))throw Error('Tahun tidak valid');
  for(let m=0;m<12;m++)add(iso(year,m).slice(0,7),iso(year,m),iso(year,m+1,0));
 }else if(mode==='yearly'){
  if(!valid(startYear)||!valid(endYear)||startYear>endYear||endYear-startYear>9)throw Error('Pilih maksimal 10 tahun');
  for(let y=startYear;y<=endYear;y++)add(String(y),iso(y,0),iso(y,12,0));
 }else throw Error('Mode tidak valid');
 const observed=buckets.filter(b=>!b.future);return {mode,buckets,from:observed[0].from,to:observed.at(-1)!.to};
}
export function assembleAnalysis(buckets:AnalysisBucket[],rows:(Metrics&{key:string})[]):AnalysisRow[]{
 const map=new Map(rows.map(r=>[r.key,r]));
 return buckets.map(b=>{const row=map.get(b.key);const m=row&&!b.future?row:emptyMetrics();return {...b,gmv:m.gmv,commission:m.commission,orders:m.orders,tms:m.tms,validOrders:m.validOrders,unknownGmv:m.unknownGmv,hasData:!!row&&!b.future,tmsRate:m.orders?100*m.tms/m.orders:null};});
}
export function analysisSummary(rows:AnalysisRow[]){
 const recorded=rows.filter(r=>r.hasData&&!r.future),total=sumMetrics(recorded);
 const complete=rows.filter(r=>!r.future&&!r.partial);const last=complete.at(-1),prior=complete.at(-2);
 const comparable=!!last?.hasData&&!!prior?.hasData;
 const growth=(key:'gmv'|'commission')=>comparable&&prior![key]>0?(last![key]-prior![key])/prior![key]*100:null;
 const best=(key:'gmv'|'commission'|'tmsRate')=>recorded.filter(r=>!r.partial&&r[key]!==null).reduce<AnalysisRow|null>((a,b)=>!a||Number(b[key])>Number(a[key])?b:a,null);
 return {total,hasData:recorded.length>0,tmsRate:total.orders?100*total.tms/total.orders:null,gmvGrowth:growth('gmv'),commissionGrowth:growth('commission'),tmsChange:comparable&&last!.tmsRate!==null&&prior!.tmsRate!==null?last!.tmsRate-prior!.tmsRate:null,comparison:comparable?{current:last!.key,previous:prior!.key}:null,bestGmv:best('gmv'),bestCommission:best('commission'),highestTms:best('tmsRate')};
}

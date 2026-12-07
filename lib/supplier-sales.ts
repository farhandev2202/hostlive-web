import { periodPlan, totalsFor, trendBuckets, delta, type Metrics, type PeriodKind } from './business-periods';

export type SupplierSalesPeriod = Exclude<PeriodKind, 'day'>;
export type StoreDay = Metrics & {store:string;date:string;qty:number};
export type StoreMaster = {id:string;name:string};
export function supplierRating(orders:number,tms:number):number|null {
  if(!Number.isInteger(orders)||!Number.isInteger(tms)||orders<10||tms<0||tms>orders)return null;
  const valid=(orders-tms)*100;
  return valid>=95*orders?5:valid>=90*orders?4:valid>=80*orders?3:valid>=60*orders?2:1;
}
export function storeMatches(store:string,masters:StoreMaster[]) {
  if(!store.trim())return [];
  return masters.filter(m=>m.name.trim()===store.trim());
}
export function summarizeSupplierSales(rows:StoreDay[],masters:StoreMaster[],kind:SupplierSalesPeriod,month:string,today:string,selectedStore?:string){
  const plan=periodPlan(kind,month,today);
  if(plan.current.future)throw Error('Periode belum dimulai.');
  const groups=new Map<string,StoreDay[]>();
  for(const row of rows){
    const list=groups.get(row.store);
    if(list)list.push(row);else groups.set(row.store,[row]);
  }
  const stores=Array.from(groups,([name,days])=>{
    const current=totalsFor(days,plan.current),comparable=totalsFor(days,plan.comparison),previous=totalsFor(days,plan.previous);
    const matches=storeMatches(name,masters);
    return {name,current,comparable,previous,qty:days.filter(d=>d.date>=plan.current.from&&d.date<=plan.current.to).reduce((n,d)=>n+d.qty,0),
      growth:delta(comparable.gmv,previous.gmv,comparable.hasData,previous.hasData),
      rating:supplierRating(current.orders,current.tms),
      supplierId:matches.length===1?matches[0].id:null,ambiguous:matches.length>1};
  }).sort((a,b)=>b.current.gmv-a.current.gmv||b.current.orders-a.current.orders||a.name.localeCompare(b.name,'id-ID'));
  const ranked=stores.filter(s=>s.current.hasData);
  const selected=selectedStore===undefined?rows:groups.get(selectedStore)??[];
  return {plan,stores,rankedCount:ranked.length,current:totalsFor(rows,plan.current),previous:totalsFor(rows,plan.previous),
    comparison:totalsFor(rows,plan.comparison),trend:trendBuckets(selected,plan.current,kind),selectedStore:selectedStore??null};
}
export type SupplierSalesReport = ReturnType<typeof summarizeSupplierSales>;

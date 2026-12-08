import {isValidDate,jakartaDate} from './time';
export const cashKinds={capital:'Tambahan modal',loan:'Terima pinjaman',repayment:'Bayar pokok utang',draw:'Pengambilan pemilik',assetSale:'Penjualan aset',otherIn:'Penerimaan lainnya (nonoperasional)',otherOut:'Pengeluaran lainnya (nonoperasional)'} as const;
export type CashKind=keyof typeof cashKinds;
export type CashInput={date:string;kind:CashKind;amount:number;description:string};
export type CashFlow={date:string;direction:'in'|'out';amount:string};
export type CashMovement=CashFlow&{id:string;source:'withdrawal'|'expense'|'asset'|'manual';description:string;kind:string;updatedAt:number|null};
export type CashAnchor={date:string;amount:string};
export function directionFor(kind:CashKind){return ['repayment','draw','otherOut'].includes(kind)?'out' as const:'in' as const}
export function parseCashEntry(body:Record<string,unknown>,today=jakartaDate()):CashInput|null{
 const {date,kind,amount}=body,description=typeof body.description==='string'?body.description.trim():'';
 if(typeof date!=='string'||!isValidDate(date)||date<'2000-01-01'||date>today||typeof kind!=='string'||!Object.hasOwn(cashKinds,kind)||typeof amount!=='number'||!Number.isSafeInteger(amount)||amount<1||amount>1e12||!description||description.length>300)return null;
 return {date,kind:kind as CashKind,amount,description};
}
export function cashTotals(rows:CashFlow[]){
 let incoming=0n,outgoing=0n;for(const row of rows){if(row.direction==='in')incoming+=BigInt(row.amount);else outgoing+=BigInt(row.amount)}
 return {incoming:incoming.toString(),outgoing:outgoing.toString(),net:(incoming-outgoing).toString()};
}
export function estimateCash(anchor:CashAnchor|null,rows:CashFlow[],date:string){
 if(!anchor||anchor.date>date)return null;
 return (BigInt(anchor.amount)+BigInt(cashTotals(rows.filter(r=>r.date>anchor.date&&r.date<=date)).net)).toString();
}

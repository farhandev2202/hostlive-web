export type MappingWindow={id:string;date:string;slotStart:number;slotEnd:number;startedAt:number;endedAt:number|null;status:string};
export type MappingOrder={orderAt:number;orderDate:string;orderMin:number};
export function matchActual<T extends MappingWindow>(order:MappingOrder,candidates:T[]){
 const actual=candidates.filter(s=>s.status!=='berjalan'&&s.endedAt!==null&&s.startedAt<=order.orderAt&&order.orderAt<s.endedAt);
 // An overlapping open session is also an ambiguity; never award an order while it is live.
 const open=candidates.some(s=>s.status==='berjalan'&&s.startedAt<=order.orderAt);
 const nominal=candidates.filter(s=>s.date===order.orderDate&&s.slotStart<=order.orderMin&&order.orderMin<s.slotEnd);
 if(actual.length===1&&!open)return {session:actual[0],reason:'actual' as const};
 return {session:null,reason:actual.length>1||actual.length&&open?'ambiguous' as const:open?'running' as const:nominal.length?'slot-review' as const:'unmatched' as const};
}

export type HistoricalOrder={studioId:string;sessionId:string|null;orderDate:string;orderAt:number};
export function resolveReimport<T extends MappingWindow&{studioId:string}>(order:MappingOrder&{orderId:string},studioId:string,candidates:T[],previous?:HistoricalOrder){
 const actual=matchActual(order,candidates);
 if(!previous)return {...actual,preserved:false,suggested:actual.session};
 if(previous.studioId!==studioId)throw Error('Konflik studio pada order '+order.orderId+'. Periksa sumber Excel.');
 if(previous.orderDate!==order.orderDate||previous.orderAt!==order.orderAt)throw Error('Waktu order '+order.orderId+' berubah. Perlu review admin.');
 if(!previous.sessionId)return {...actual,preserved:false,suggested:actual.session};
 const historical=candidates.find(s=>s.id===previous.sessionId&&s.studioId===studioId);
 if(!historical)throw Error('Sesi riwayat order '+order.orderId+' tidak valid. Perlu review admin.');
 return {session:historical,reason:actual.reason,preserved:historical.id!==actual.session?.id,suggested:actual.session};
}

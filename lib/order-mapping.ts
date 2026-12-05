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

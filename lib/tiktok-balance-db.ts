import type {PoolConnection,RowDataPacket} from 'mysql2/promise';
export type TikTokBalance={startDate:string;opening:string;paid:string;withdrawn:string;pending:string;estimate:string;assumedOpening:boolean;openingVersion:number|null;firstHistoryDate:string|null;excludedPaid:string;excludedWithdrawn:string;automaticEstimate:string};
export type PendingCommission={current:string;previous:string;total:string};
/** All sums use settlement for paid orders, receipt for withdrawals. */
export async function loadTikTokFlows(conn:PoolConnection,from:string,to:string,inclusive=true){
 const end=inclusive?'<=':'<';
 const [paid]=await conn.query<RowDataPacket[]>(`SELECT CAST(COALESCE(SUM(actual),0) AS CHAR) AS total FROM affiliate_finance_orders WHERE finance_status='paid' AND settled_date>=? AND settled_date${end}?`,[from,to]);
 const [w]=await conn.query<RowDataPacket[]>(`SELECT CAST(COALESCE(SUM(CASE WHEN status='received' AND received_date>=? AND received_date${end}? THEN amount ELSE 0 END),0) AS CHAR) AS received,CAST(COALESCE(SUM(CASE WHEN status='pending' AND requested_date>=? AND requested_date${end}? THEN amount ELSE 0 END),0) AS CHAR) AS pending FROM affiliate_withdrawals`,[from,to,from,to]);
 return {paid:String(paid[0].total),withdrawn:String(w[0].received),pending:String(w[0].pending)};
}
export async function loadTikTokHistoryStart(conn:PoolConnection,date:string):Promise<string|null>{
 const [rows]=await conn.query<RowDataPacket[]>(`SELECT MIN(d) AS firstDate FROM (SELECT MIN(settled_date) AS d FROM affiliate_finance_orders WHERE finance_status='paid' AND settled_date<=? UNION ALL SELECT MIN(CASE WHEN status='received' AND received_date<=? THEN received_date WHEN status='pending' AND requested_date<=? THEN requested_date END) FROM affiliate_withdrawals) dates`,[date,date,date]);
 return rows[0].firstDate===null?null:String(rows[0].firstDate);
}
/** Automatic opening uses the full available history; explicit openings remain authoritative. */
export async function loadTikTokBalance(conn:PoolConnection,date:string,fallbackFrom=date):Promise<TikTokBalance|null>{
 const [rows]=await conn.query<RowDataPacket[]>('SELECT start_date,CAST(amount AS CHAR) AS amount,updated_at FROM affiliate_opening_balance WHERE id=1');
 const firstHistoryDate=await loadTikTokHistoryStart(conn,date);
 const suggested=fallbackFrom<date?fallbackFrom:date;
 const historyStart=firstHistoryDate!==null&&firstHistoryDate<suggested?firstHistoryDate:suggested;
 const assumedOpening=rows.length===0;
 const startDate=assumedOpening?historyStart:String(rows[0].start_date);
 if(startDate>date)return null;
 const opening=assumedOpening?'0':String(rows[0].amount);
 const flows=await loadTikTokFlows(conn,startDate,date);
 const excluded=firstHistoryDate!==null&&firstHistoryDate<startDate?await loadTikTokFlows(conn,firstHistoryDate,startDate,false):{paid:'0',withdrawn:'0'};
 const net=BigInt(flows.paid)-BigInt(flows.withdrawn);
 return {startDate,opening,...flows,estimate:(BigInt(opening)+net).toString(),assumedOpening,openingVersion:assumedOpening?null:Number(rows[0].updated_at),firstHistoryDate,excludedPaid:excluded.paid,excludedWithdrawn:excluded.withdrawn,automaticEstimate:(net+BigInt(excluded.paid)-BigInt(excluded.withdrawn)).toString()};
}
export async function loadMonthlyTikTokBalance(conn:PoolConnection,monthStart:string,monthEnd:string,today:string,balance?:TikTokBalance|null){
 const tiktok=balance===undefined?await loadTikTokBalance(conn,today,monthStart):balance;
 if(!tiktok||monthEnd<tiktok.startDate||monthStart>today)return null;
 const from=monthStart<tiktok.startDate?tiktok.startDate:monthStart,to=monthEnd<today?monthEnd:today;
 const prior=await loadTikTokFlows(conn,tiktok.startDate,from,false);
 const current=await loadTikTokFlows(conn,from,to);
 const opening=BigInt(tiktok.opening)+BigInt(prior.paid)-BigInt(prior.withdrawn);
 return {from,to,opening:opening.toString(),...current,closing:(opening+BigInt(current.paid)-BigInt(current.withdrawn)).toString(),partial:from!==monthStart||to!==monthEnd};
}
/** Current imported status only, not historical status reconstruction. Never include paid/TMS/review. */
export async function loadPendingCommission(conn:PoolConnection,date:string):Promise<PendingCommission>{
 const monthStart=date.slice(0,7)+'-01';
 const [rows]=await conn.query<RowDataPacket[]>(`SELECT CAST(COALESCE(SUM(CASE WHEN order_date>=? THEN estimate ELSE 0 END),0) AS CHAR) AS currentAmount,CAST(COALESCE(SUM(CASE WHEN order_date<? THEN estimate ELSE 0 END),0) AS CHAR) AS previousAmount FROM affiliate_finance_orders WHERE finance_status='pending' AND order_date<=?`,[monthStart,monthStart,date]);
 const current=String(rows[0].currentAmount),previous=String(rows[0].previousAmount);
 return {current,previous,total:(BigInt(current)+BigInt(previous)).toString()};
}

import type {PoolConnection,RowDataPacket} from 'mysql2/promise';
export type TikTokBalance={startDate:string;opening:string;paid:string;withdrawn:string;pending:string;estimate:string;assumedOpening:boolean};
/** All sums use the same date basis: settlement for paid orders, receipt for withdrawals. */
export async function loadTikTokFlows(conn:PoolConnection,from:string,to:string,inclusive=true){
 const end=inclusive?'<=':'<';
 const [paid]=await conn.query<RowDataPacket[]>(`SELECT CAST(COALESCE(SUM(actual),0) AS CHAR) AS total FROM affiliate_finance_orders WHERE finance_status='paid' AND settled_date>=? AND settled_date${end}?`,[from,to]);
 const [w]=await conn.query<RowDataPacket[]>(`SELECT CAST(COALESCE(SUM(CASE WHEN status='received' AND received_date>=? AND received_date${end}? THEN amount ELSE 0 END),0) AS CHAR) AS received,CAST(COALESCE(SUM(CASE WHEN status='pending' AND requested_date>=? AND requested_date${end}? THEN amount ELSE 0 END),0) AS CHAR) AS pending FROM affiliate_withdrawals`,[from,to,from,to]);
 return {paid:String(paid[0].total),withdrawn:String(w[0].received),pending:String(w[0].pending)};
}
/** No synthetic database row: a missing opening is a reversible zero assumption. */
export async function loadTikTokBalance(conn:PoolConnection,date:string,fallbackFrom=date):Promise<TikTokBalance|null>{
 const [rows]=await conn.query<RowDataPacket[]>('SELECT start_date,CAST(amount AS CHAR) AS amount FROM affiliate_opening_balance WHERE id=1');
 let startDate:string,opening:string;
 const assumedOpening=rows.length===0;
 if(rows.length){startDate=String(rows[0].start_date);opening=String(rows[0].amount);if(startDate>date)return null}
 else{
  const [first]=await conn.query<RowDataPacket[]>(`SELECT MIN(d) AS firstDate FROM (SELECT MIN(settled_date) AS d FROM affiliate_finance_orders WHERE finance_status='paid' AND settled_date<=? UNION ALL SELECT MIN(CASE WHEN status='received' AND received_date<=? THEN received_date WHEN status='pending' AND requested_date<=? THEN requested_date END) FROM affiliate_withdrawals) dates`,[date,date,date]);
  const suggested=fallbackFrom<date?fallbackFrom:date;
  startDate=first[0].firstDate!==null&&String(first[0].firstDate)<suggested?String(first[0].firstDate):suggested;
  opening='0';
 }
 const flows=await loadTikTokFlows(conn,startDate,date);
 return {startDate,opening,...flows,estimate:(BigInt(opening)+BigInt(flows.paid)-BigInt(flows.withdrawn)).toString(),assumedOpening};
}

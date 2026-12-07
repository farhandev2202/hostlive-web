import {requireAdmin,ok,fail} from '@/lib/http';
import {getPool,type RowDataPacket} from '@/lib/db';
import {buildOrderQuery} from '@/lib/admin-orders';
import { isContentScope } from '@/lib/content-source';
import {loadProfitReport} from '@/lib/operating-finance-db';
import {jakartaDate,jakartaMonth,jakartaMinutes} from '@/lib/time';
import {periodPlan,totalsFor,delta,within,trendBuckets,hourlyBuckets,type Metrics,type Range,type PeriodKind} from '@/lib/business-periods';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const n=(v:unknown)=>Number(v??0);
const valid="LOWER(TRIM(payment_status)) <> 'tidak memenuhi syarat'";
type Daily=Metrics&{date:string;id:string;name:string};
const aggregates=`COUNT(*) AS orders, COALESCE(SUM(NOT(${valid})),0) AS tms, COALESCE(SUM(${valid}),0) AS valid_orders,
 COALESCE(SUM(CASE WHEN ${valid} THEN gmv ELSE 0 END),0) AS gmv,
 COALESCE(SUM(CASE WHEN ${valid} THEN commission ELSE 0 END),0) AS commission,
 COALESCE(SUM(CASE WHEN ${valid} AND source='live' AND attributed_host_id IS NULL THEN gmv ELSE 0 END),0) AS unknown_gmv`;
function mapRow(r:RowDataPacket):Daily{return {date:String(r.date),id:String(r.id),name:String(r.name),orders:n(r.orders),tms:n(r.tms),validOrders:n(r.valid_orders),gmv:n(r.gmv),commission:n(r.commission),unknownGmv:n(r.unknown_gmv)}}
function group(rows:Daily[],current:Range,previous:Range,comparable=true){
 const relevant=rows.filter(r=>within(current,r.date)||within(previous,r.date));
 const names=new Map(relevant.map(r=>[r.id,r.name]));
 return [...names].map(([id,name])=>{const source=relevant.filter(r=>r.id===id),a=totalsFor(source,current),b=totalsFor(source,previous);return {id,name,current:a,previous:b,growth:comparable?delta(a.gmv,b.gmv,a.hasData,b.hasData):null}}).sort((a,b)=>b.current.gmv-a.current.gmv);
}
export async function GET(req:Request){
 const auth=await requireAdmin();if(auth.error)return auth.error;
 const params=new URL(req.url).searchParams,kind=params.get('kind')??'month',day=params.get('day')??jakartaDate(),month=kind==='day'?day.slice(0,7):params.get('month')??jakartaMonth(),today=jakartaDate();
 const source=params.get('source')??'all';if(!isContentScope(source))return fail('Jenis konten tidak valid.',400);
 if(!['day','month','quarter','year'].includes(kind))return fail('Periode tidak valid.',400);
 let plan:ReturnType<typeof periodPlan>;try{plan=periodPlan(kind as PeriodKind,month,today,day)}catch{return fail('Periode tidak valid.',400)}
 if(plan.current.future)return fail('Periode belum dimulai.',400);
 const conn=await getPool().getConnection();
 try{
  await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');await conn.query('START TRANSACTION READ ONLY');
  const q=buildOrderQuery({month,from:plan.from,to:plan.to,mode:'all',studioId:'',hostId:'',attribution:'',search:'',date:'',page:1,size:1});
  const [s]=await conn.query<RowDataPacket[]>(q.cte+` SELECT order_date AS date,studio_id AS id,MAX(COALESCE(studio_name,studio_id)) AS name,${aggregates} FROM attributed GROUP BY order_date,studio_id`,q.params);
  const [h]=await conn.query<RowDataPacket[]>(q.cte+` SELECT order_date AS date,COALESCE(attributed_host_id,'__unknown__') AS id,MAX(COALESCE(attributed_host_name,'Belum teratribusi')) AS name,${aggregates} FROM attributed GROUP BY order_date,attributed_host_id`,q.params);
  const business=buildOrderQuery({month,source,from:plan.from,to:plan.to,mode:'all',studioId:'',hostId:'',attribution:'',search:'',date:'',page:1,size:1});
  const [bySource]=await conn.query<RowDataPacket[]>(business.cte+` SELECT order_date AS date,source AS id,source AS name,${aggregates} FROM attributed GROUP BY order_date,source`,business.params);
  const studios=s.map(mapRow),hosts=h.map(mapRow),all=bySource.map(mapRow),current=totalsFor(all,plan.current),comparison=totalsFor(all,plan.comparison),previous=totalsFor(all,plan.previous);
  const profit=await loadProfitReport(conn,plan.current.from,plan.current.to);
  const [income]=await conn.query<RowDataPacket[]>("SELECT COALESCE(SUM(CASE WHEN finance_status='paid' AND settled_date BETWEEN ? AND ? THEN actual ELSE 0 END),0) AS paid, COALESCE(SUM(CASE WHEN finance_status='pending' AND order_date BETWEEN ? AND ? THEN estimate ELSE 0 END),0) AS pending, COUNT(CASE WHEN order_date BETWEEN ? AND ? OR (finance_status='paid' AND settled_date BETWEEN ? AND ?) THEN 1 END) AS records FROM affiliate_finance_orders",[plan.current.from,plan.current.to,plan.current.from,plan.current.to,plan.current.from,plan.current.to,plan.current.from,plan.current.to]);
  const [w]=await conn.query<RowDataPacket[]>("SELECT COALESCE(SUM(CASE WHEN status='received' AND received_date BETWEEN ? AND ? THEN amount-fee ELSE 0 END),0) AS received FROM affiliate_withdrawals",[plan.current.from,plan.current.to]);
  const [o]=await conn.query<RowDataPacket[]>("SELECT start_date,amount FROM affiliate_opening_balance WHERE id=1");
  let balance:number|null=null;if(o.length&&String(o[0].start_date)<=today){const from=String(o[0].start_date);const [b]=await conn.query<RowDataPacket[]>("SELECT (SELECT COALESCE(SUM(actual),0) FROM affiliate_finance_orders WHERE finance_status='paid' AND settled_date BETWEEN ? AND ?) - (SELECT COALESCE(SUM(amount),0) FROM affiliate_withdrawals WHERE status='received' AND received_date BETWEEN ? AND ?) AS net",[from,today,from,today]);balance=n(o[0].amount)+n(b[0].net);}
  let trend=trendBuckets(all,plan.current,kind as PeriodKind);
  if(kind==='day'){
   const [hourly]=await conn.query<RowDataPacket[]>(business.cte+' SELECT FLOOR(MOD(order_at+25200000,86400000)/3600000) AS hour, '+aggregates+' FROM attributed WHERE order_date=? GROUP BY hour',[...business.params,day]);
   trend=hourlyBuckets(hourly.map(r=>({...mapRow(r),hour:n(r.hour)})),plan.current,day===today?Math.floor(jakartaMinutes()/60):23);
  }
  await conn.commit();
  return ok({plan,source,current,comparison,previous,trend,sources:group(all,plan.comparison,plan.previous,!(kind==='day'&&plan.current.partial)),studios:group(studios,plan.comparison,plan.previous,!(kind==='day'&&plan.current.partial)),hosts:group(hosts,plan.comparison,plan.previous,!(kind==='day'&&plan.current.partial)),finance:{hasData:n(income[0]?.records)>0,paid:n(income[0]?.paid),pending:n(income[0]?.pending),withdrawn:n(w[0]?.received),balance,balanceAsOf:today,expenses:profit.expenses,profit:profit.netProfit}});
 }catch(e){await conn.rollback();console.error('Period analytics:',e);return fail('Gagal memuat perbandingan periode. Pastikan tabel transaksi dan keuangan tersedia.',500)}finally{conn.release()}
}

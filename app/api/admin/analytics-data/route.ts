import {requireAdmin,ok,fail} from '@/lib/http';
import {getPool,type RowDataPacket} from '@/lib/db';
import {buildOrderQuery} from '@/lib/admin-orders';
import {jakartaDate} from '@/lib/time';
import {analysisPlan,assembleAnalysis,analysisSummary,type AnalysisMode} from '@/lib/data-analysis';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const n=(x:unknown)=>Number(x??0);
export async function GET(req:Request){
 const auth=await requireAdmin();if(auth.error)return auth.error;
 const p=new URL(req.url).searchParams,today=jakartaDate(),y=Number(today.slice(0,4));
 const mode=(p.get('mode')??'monthly') as AnalysisMode,month=p.get('month')??today.slice(0,7),year=Number(p.get('year')??y),startYear=Number(p.get('startYear')??y-4),endYear=Number(p.get('endYear')??y);
 const studioId=p.get('studioId')??'',hostId=p.get('hostId')??'';
 if(studioId.length>64||hostId.length>64)return fail('Filter tidak valid.',400);
 let plan:ReturnType<typeof analysisPlan>;try{plan=analysisPlan(mode,month,year,startYear,endYear,today)}catch{return fail('Periode tidak valid. Maksimal 10 tahun.',400)}
 const conn=await getPool().getConnection();
 try{
  await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');await conn.query('START TRANSACTION READ ONLY');
  const expression=mode==='daily'?'order_date':mode==='monthly'?'LEFT(order_date,7)':'LEFT(order_date,4)';
  const valid="LOWER(TRIM(payment_status)) <> 'tidak memenuhi syarat'";
  const select=' SELECT '+expression+' AS bucket_key, COUNT(*) AS orders, SUM(NOT('+valid+')) AS tms, SUM('+valid+') AS valid_orders, COALESCE(SUM(CASE WHEN '+valid+' THEN gmv ELSE 0 END),0) AS gmv, COALESCE(SUM(CASE WHEN '+valid+' THEN commission ELSE 0 END),0) AS commission';
  const q=buildOrderQuery({month,from:plan.from,to:plan.to,mode:'all',studioId,hostId,attribution:'',search:'',date:'',page:1,size:1});
  const sql=hostId?q.cte+select+' FROM attributed'+q.filter+' GROUP BY bucket_key':select+' FROM tiktok_orders WHERE order_date BETWEEN ? AND ?'+(studioId?' AND studio_id=?':'')+' GROUP BY bucket_key';
  const params=hostId?q.params:[plan.from,plan.to,...(studioId?[studioId]:[])];
  const [raw]=await conn.query<RowDataPacket[]>(sql,params);
  const [studios]=await conn.query<RowDataPacket[]>('SELECT id,name FROM studios ORDER BY name,id');
  const [hosts]=await conn.query<RowDataPacket[]>("SELECT host_id AS id,MAX(host_name) AS name FROM sessions GROUP BY host_id ORDER BY name,id");
  const rows=assembleAnalysis(plan.buckets,raw.map(r=>({key:String(r.bucket_key),gmv:n(r.gmv),commission:n(r.commission),orders:n(r.orders),tms:n(r.tms),validOrders:n(r.valid_orders),unknownGmv:0})));
  await conn.commit();
  return ok({from:plan.from,to:plan.to,rows,summary:analysisSummary(rows),studios:studios.map(r=>({id:String(r.id),name:String(r.name)})),hosts:hosts.map(r=>({id:String(r.id),name:String(r.name)}))});
 }catch(e){await conn.rollback();console.error('Data analysis:',e);return fail('Gagal memuat analisis data.',500)}finally{conn.release()}
}

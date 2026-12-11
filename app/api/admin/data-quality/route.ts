import { requireAdmin, ok, fail } from '@/lib/http';
import { query, type RowDataPacket } from '@/lib/db';
import { jakartaMonth, isValidMonth } from '@/lib/time';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const r=await requireAdmin();
  if(r.error)return r.error;
  const q=new URL(req.url).searchParams;
  const mode=q.get('mode');
  const month=q.get('month')||jakartaMonth();
  const page=Number(q.get('page')||1), size=Number(q.get('size')||25);
  if(!isValidMonth(month)||!['history','reconciliation'].includes(mode||'')||!Number.isInteger(page)||page<1||page>1000000||![10,25,50,100].includes(size))return fail('Filter tidak valid.',400);
  try {
    if(mode==='history'){
      const [count]=await query<RowDataPacket>("SELECT COUNT(*) AS total FROM audit_log WHERE action='session.excelImport'");
      const total=Number(count.total);
      const p=Math.min(page,Math.max(1,Math.ceil(total/size)));
      const rows=await query<RowDataPacket>("SELECT a.id,a.at,a.actor_name,a.summary,a.after_json,st.name AS studio_name FROM audit_log a LEFT JOIN studios st ON st.id=a.entity_id WHERE a.action='session.excelImport' ORDER BY a.at DESC,a.id DESC LIMIT ? OFFSET ?",[size,(p-1)*size]);
      return ok({page:p,size,total,entries:rows.map(a=>({id:Number(a.id),at:Number(a.at),actor:String(a.actor_name),summary:String(a.summary),studio:a.studio_name||null,detail:typeof a.after_json==='string'?JSON.parse(a.after_json):a.after_json}))});
    }
    // Compare sessions with the complete set of orders linked to them, not a limited list.
    const base=`WITH scoped AS (
      SELECT s.id,s.host_id,s.host_name,s.studio_id,s.studio_name,s.date,s.slot_start,s.slot_end,s.started_at,s.ended_at,s.verified,s.gmv,s.commission,s.closings
      FROM sessions s WHERE s.cover_of IS NULL AND s.status='selesai' AND s.date LIKE ?
    ), compared AS (
      SELECT s.id,s.host_id,s.host_name,s.studio_id,s.studio_name,s.date,s.slot_start,s.slot_end,s.started_at,s.ended_at,s.verified,
        COALESCE(s.gmv,0) AS session_gmv,COALESCE(s.commission,0) AS session_commission,COALESCE(s.closings,0) AS session_closings,
        COUNT(t.order_id) AS order_count,
        COALESCE(SUM(CASE WHEN LOWER(TRIM(t.payment_status))<>'tidak memenuhi syarat' THEN t.gmv ELSE 0 END),0) AS order_gmv,
        COALESCE(SUM(CASE WHEN LOWER(TRIM(t.payment_status))<>'tidak memenuhi syarat' THEN t.commission ELSE 0 END),0) AS order_commission,
        COALESCE(SUM(CASE WHEN t.order_id IS NOT NULL AND LOWER(TRIM(t.payment_status))<>'tidak memenuhi syarat' THEN 1 ELSE 0 END),0) AS valid_orders,
        COALESCE(SUM(CASE WHEN t.studio_id<>s.studio_id THEN 1 ELSE 0 END),0) AS wrong_studio
      FROM scoped s LEFT JOIN tiktok_orders t ON t.session_id=s.id
      GROUP BY s.id,s.host_id,s.host_name,s.studio_id,s.studio_name,s.date,s.slot_start,s.slot_end,s.started_at,s.ended_at,s.verified,s.gmv,s.commission,s.closings
    ), classified AS (
      SELECT compared.*, CASE WHEN order_count=0 THEN 'no_orders' WHEN wrong_studio>0 OR session_gmv<>order_gmv OR session_commission<>order_commission OR session_closings<>valid_orders THEN 'different' ELSE 'matched' END AS result FROM compared
    )`;
    const status=q.get('status')||'different';
    if(!['all','different','no_orders','matched'].includes(status))return fail('Status tidak valid.',400);
    const [counts]=await query<RowDataPacket>(base+" SELECT COUNT(*) AS total, SUM(result='different') AS different, SUM(result='no_orders') AS no_orders, SUM(result='matched') AS matched FROM classified",[month+'%']);
    const total=Number(status==='all'?counts.total:counts[status]||0);
    const p=Math.min(page,Math.max(1,Math.ceil(total/size)));
    const rows=await query<RowDataPacket>(base+' SELECT * FROM classified'+(status==='all'?'':' WHERE result=?')+' ORDER BY date DESC, slot_start DESC, id LIMIT ? OFFSET ?',[month+'%',...(status==='all'?[]:[status]),size,(p-1)*size]);
    return ok({page:p,size,total,counts:{all:Number(counts.total),different:Number(counts.different||0),no_orders:Number(counts.no_orders||0),matched:Number(counts.matched||0)},entries:rows.map(x=>({id:String(x.id),hostId:String(x.host_id),hostName:String(x.host_name),studioId:String(x.studio_id),studioName:String(x.studio_name),date:String(x.date),slotStart:Number(x.slot_start),slotEnd:Number(x.slot_end),startedAt:Number(x.started_at),endedAt:x.ended_at==null?null:Number(x.ended_at),verified:Boolean(x.verified),sessionGmv:Number(x.session_gmv),orderGmv:Number(x.order_gmv),sessionCommission:Number(x.session_commission),orderCommission:Number(x.order_commission),sessionClosings:Number(x.session_closings),validOrders:Number(x.valid_orders),orderCount:Number(x.order_count),wrongStudio:Number(x.wrong_studio),result:String(x.result)}))});
  }catch(e){console.error('Admin data quality',e);return fail('Gagal memuat data.',500);}
}

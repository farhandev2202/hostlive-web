import type { RowDataPacket } from 'mysql2/promise';
import { requireUser,ok,fail } from '@/lib/http';
import {loadOrderSummary} from '@/lib/order-summary';
import { query } from '@/lib/db';
import { jakartaMonth,isValidMonth } from '@/lib/time';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req:Request){
 const a=await requireUser();if(a.error)return a.error;
 const month=new URL(req.url).searchParams.get('month')||jakartaMonth();
 if(!isValidMonth(month))return fail('Bulan tidak valid.');
 const id=a.user.id;
 try{
 const [products,verified,imports,adjustments,open,actualSales]=await Promise.all([
 query<RowDataPacket>("SELECT t.product_name,t.store_name,COUNT(*) AS orders,COALESCE(SUM(t.gmv),0) AS gmv FROM tiktok_orders t JOIN sessions s ON s.id=t.session_id AND s.cover_of IS NULL AND s.studio_id=t.studio_id WHERE s.owner_uid=? AND t.order_date LIKE ? AND LOWER(TRIM(t.payment_status))<>'tidak memenuhi syarat' GROUP BY t.product_name,t.store_name ORDER BY gmv DESC LIMIT 10",[id,month+'%']),
 query<RowDataPacket>("SELECT id,date,studio_name,slot_start,slot_end FROM sessions WHERE owner_uid=? AND date LIKE ? AND status='selesai' AND cover_of IS NULL AND verified=1 ORDER BY started_at DESC LIMIT 20",[id,month+'%']),
 query<RowDataPacket>("SELECT s.id,s.date,s.studio_name,s.gmv,MAX(t.imported_at) AS imported_at FROM sessions s JOIN tiktok_orders t ON t.session_id=s.id AND t.studio_id=s.studio_id WHERE s.owner_uid=? AND s.date LIKE ? AND s.cover_of IS NULL GROUP BY s.id,s.date,s.studio_name,s.gmv ORDER BY imported_at DESC LIMIT 20",[id,month+'%']),
 query<RowDataPacket>("SELECT order_id,order_date,product_name,prev_gmv,new_gmv,gap_gmv,detected_at FROM order_adjustments WHERE host_id=? AND (order_month=? OR detected_month=?) ORDER BY detected_at DESC LIMIT 20",[id,month,month]),
 query<RowDataPacket>("SELECT id,date,studio_name,status FROM sessions WHERE owner_uid=? AND status IN ('berjalan','menunggu_hasil') ORDER BY started_at DESC",[id]),
 loadOrderSummary(month,id)
 ]);
 return ok({products,verified,imports,adjustments,open,actualSales});
 }catch(e){console.error('Host insights:',e);return fail('Gagal memuat wawasan pribadi.',500);}
}

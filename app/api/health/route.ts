import {query,type RowDataPacket} from '@/lib/db';
import {ok,fail} from '@/lib/http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(){
 try{const rows=await query<RowDataPacket>("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('hosts','studios','sessions','auth_sessions','month_report_status')");if(Number(rows[0]?.n)!==5)return fail('Service unavailable.',503);return ok({status:'healthy'});}
 catch{return fail('Service unavailable.',503);}
}

import { randomUUID } from 'node:crypto';
import type { RowDataPacket,PoolConnection } from 'mysql2/promise';
import { getPool } from '@/lib/db';
import { requireAdmin,ok,fail,readJson } from '@/lib/http';
import { jakartaDate,jakartaMonth,isValidDate,isValidMonth } from '@/lib/time';
import { ensureFinanceTables } from '@/lib/finance-import';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const n=(x:unknown)=>Number(x||0);
const metrics=`COUNT(*) AS orders, COALESCE(SUM(CASE WHEN finance_status='paid' THEN actual ELSE 0 END),0) AS paid,
 COALESCE(SUM(CASE WHEN finance_status='pending' THEN estimate ELSE 0 END),0) AS pending,
 SUM(finance_status='tms') AS tms, SUM(finance_status='review') AS review,
 SUM(finance_status='paid') AS paid_orders, SUM(finance_status='pending') AS pending_orders,
 COALESCE(SUM(CASE WHEN finance_status='pending' AND LOWER(TRIM(payment_status))='awaitingpayment' THEN estimate ELSE 0 END),0) AS awaiting_amount,
 COALESCE(SUM(CASE WHEN finance_status='pending' AND LOWER(TRIM(payment_status))='dalam proses' THEN estimate ELSE 0 END),0) AS processing_amount,
 COALESCE(SUM(finance_status='pending' AND LOWER(TRIM(payment_status))='awaitingpayment'),0) AS awaiting_orders,
 COALESCE(SUM(finance_status='pending' AND LOWER(TRIM(payment_status))='dalam proses'),0) AS processing_orders`;
const summary=(r?:RowDataPacket)=>({orders:n(r?.orders),paid:n(r?.paid),pending:n(r?.pending),tms:n(r?.tms),review:n(r?.review),paidOrders:n(r?.paid_orders),pendingOrders:n(r?.pending_orders),awaitingAmount:n(r?.awaiting_amount),processingAmount:n(r?.processing_amount),awaitingOrders:n(r?.awaiting_orders),processingOrders:n(r?.processing_orders)});
const mapWithdrawal=(r:RowDataPacket)=>({id:String(r.id),reference:String(r.reference_no),requestedDate:String(r.requested_date),receivedDate:r.received_date?String(r.received_date):null,amount:n(r.amount),fee:n(r.fee),destination:String(r.destination),status:String(r.status),note:String(r.note),actor:String(r.actor_name),updatedAt:n(r.updated_at)});
export async function GET(req:Request){
 const auth=await requireAdmin();if(auth.error)return auth.error;
 const q=new URL(req.url).searchParams;
 const month=q.get('month')||jakartaMonth(),basis=q.get('basis')||'order',source=q.get('source')||'',status=q.get('status')||'',mode=q.get('mode')||'orders';
 const page=Number(q.get('page')||1),size=Number(q.get('size')||25);
 const history=q.get('history')==='1',historyMonth=q.get('historyMonth')||'';
 if(!isValidMonth(month)||(historyMonth&&(!history||!isValidMonth(historyMonth)||historyMonth>=month))||(history&&basis!=='order')||!['order','settled'].includes(basis)||!['','live','video','showcase','other'].includes(source)||!['','paid','pending','awaiting','processing','tms','review'].includes(status)||!['orders','withdrawals'].includes(mode)||!Number.isInteger(page)||page<1||page>1000000||![10,25,50,100].includes(size))return fail('Filter tidak valid.',400);
 let conn:PoolConnection|undefined;
 try{
 await ensureFinanceTables();conn=await getPool().getConnection();
 await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');await conn.query('START TRANSACTION READ ONLY');
 const dateColumn=basis==='settled'?'settled_date':'order_date';
 const today=jakartaDate(),monthStart=month+'-01';
 const [year,mon]=month.split('-').map(Number);
 const monthEnd=month+'-'+String(new Date(Date.UTC(year,mon,0)).getUTCDate()).padStart(2,'0');
 const where=history?["finance_status='pending'",'order_date < ?','order_date <= ?']:[dateColumn+' LIKE ?'];
 const params:(string|number)[]=history?[monthStart,today]:[month+'%'];
 if(history&&historyMonth){where.push('order_date LIKE ?');params.push(historyMonth+'%');}
 if(basis==='settled')where.push("finance_status='paid'");
 if(source){where.push('source=?');params.push(source);}
 const scope=' WHERE '+where.join(' AND ');
 const [tot]=await conn.query<RowDataPacket[]>('SELECT '+metrics+' FROM affiliate_finance_orders'+scope,params);
 const [groups]=await conn.query<RowDataPacket[]>('SELECT source,'+metrics+' FROM affiliate_finance_orders'+scope+' GROUP BY source ORDER BY source',params);
 const [trend]=await conn.query<RowDataPacket[]>('SELECT '+dateColumn+' AS date,source,'+metrics+' FROM affiliate_finance_orders'+scope+' GROUP BY '+dateColumn+',source ORDER BY date,source',params);
 const [videos]=await conn.query<RowDataPacket[]>("SELECT content_id,affiliate,"+metrics+" FROM affiliate_finance_orders"+scope+" AND source='video' GROUP BY content_id,affiliate ORDER BY paid+pending DESC LIMIT 20",params);
 const [age]=await conn.query<RowDataPacket[]>("SELECT CASE WHEN DATEDIFF(?,order_date)<=7 THEN '0-7' WHEN DATEDIFF(?,order_date)<=14 THEN '8-14' WHEN DATEDIFF(?,order_date)<=30 THEN '15-30' ELSE '31+' END AS bucket,COUNT(*) AS orders,COALESCE(SUM(estimate),0) AS amount FROM affiliate_finance_orders WHERE finance_status='pending' AND order_date<=?"+(source?' AND source=?':'')+" GROUP BY bucket",[jakartaDate(),jakartaDate(),jakartaDate(),jakartaDate(),...(source?[source]:[])]);
 const [backlogRows]=await conn.query<RowDataPacket[]>("SELECT LEFT(order_date,7) AS month, COUNT(DISTINCT order_id) AS unique_orders,"+metrics+" FROM affiliate_finance_orders WHERE finance_status='pending' AND order_date < ? AND order_date <= ? GROUP BY LEFT(order_date,7) ORDER BY month DESC",[monthStart,today]);
 const backlog=backlogRows.map(r=>({month:String(r.month),uniqueOrders:n(r.unique_orders),...summary(r)}));
 const [periodCommission]=await conn.query<RowDataPacket[]>("SELECT COALESCE(SUM(CASE WHEN finance_status='paid' AND settled_date BETWEEN ? AND ? THEN actual ELSE 0 END),0) AS paid, COALESCE(SUM(CASE WHEN finance_status='pending' AND order_date BETWEEN ? AND ? THEN estimate ELSE 0 END),0) AS pending FROM affiliate_finance_orders",[monthStart,today<monthEnd?today:monthEnd,monthStart,today<monthEnd?today:monthEnd]);
 const [latest]=await conn.query<RowDataPacket[]>('SELECT MAX(imported_at) AS latest FROM affiliate_finance_orders');
 const lastImport=latest[0]?.latest==null?null:n(latest[0].latest);
 const [opening]=await conn.query<RowDataPacket[]>('SELECT * FROM affiliate_opening_balance WHERE id=1');
 const [withdrawTotals]=await conn.query<RowDataPacket[]>(`SELECT
 COALESCE(SUM(CASE WHEN status='received' AND received_date LIKE ? THEN amount ELSE 0 END),0) AS gross,
 COALESCE(SUM(CASE WHEN status='received' AND received_date LIKE ? THEN amount-fee ELSE 0 END),0) AS net,
 COALESCE(SUM(CASE WHEN status='pending' AND requested_date LIKE ? THEN amount ELSE 0 END),0) AS pending
 FROM affiliate_withdrawals`,[month+'%',month+'%',month+'%']);
 let monthlyBalance:null|{from:string;to:string;opening:number;paid:number;withdrawn:number;pending:number;closing:number;partial:boolean}=null;
 let balance:null|{startDate:string;opening:number;paid:number;withdrawn:number;pending:number;estimate:number}=null;
 if(opening.length){const o=opening[0],start=String(o.start_date),today=jakartaDate();
 const [paid]=await conn.query<RowDataPacket[]>("SELECT COALESCE(SUM(actual),0) AS total FROM affiliate_finance_orders WHERE finance_status='paid' AND settled_date BETWEEN ? AND ?",[start,today]);
 const [w]=await conn.query<RowDataPacket[]>("SELECT COALESCE(SUM(CASE WHEN status='received' AND received_date BETWEEN ? AND ? THEN amount ELSE 0 END),0) AS received,COALESCE(SUM(CASE WHEN status='pending' AND requested_date BETWEEN ? AND ? THEN amount ELSE 0 END),0) AS pending FROM affiliate_withdrawals",[start,today,start,today]);
 balance={startDate:start,opening:n(o.amount),paid:n(paid[0].total),withdrawn:n(w[0].received),pending:n(w[0].pending),estimate:n(o.amount)+n(paid[0].total)-n(w[0].received)};
 if(monthEnd>=start&&monthStart<=today){
 const from=monthStart<start?start:monthStart,to=monthEnd<today?monthEnd:today;
 const [cp]=await conn.query<RowDataPacket[]>("SELECT COALESCE(SUM(CASE WHEN settled_date < ? THEN actual ELSE 0 END),0) AS prior,COALESCE(SUM(CASE WHEN settled_date >= ? THEN actual ELSE 0 END),0) AS current FROM affiliate_finance_orders WHERE finance_status='paid' AND settled_date BETWEEN ? AND ?",[from,from,start,to]);
 const [cw]=await conn.query<RowDataPacket[]>("SELECT COALESCE(SUM(CASE WHEN status='received' AND received_date>=? AND received_date<? THEN amount ELSE 0 END),0) AS prior,COALESCE(SUM(CASE WHEN status='received' AND received_date BETWEEN ? AND ? THEN amount ELSE 0 END),0) AS current,COALESCE(SUM(CASE WHEN status='pending' AND requested_date BETWEEN ? AND ? THEN amount ELSE 0 END),0) AS pending FROM affiliate_withdrawals",[start,from,from,to,from,to]);
 const monthOpening=n(o.amount)+n(cp[0].prior)-n(cw[0].prior),monthPaid=n(cp[0].current),monthWithdrawn=n(cw[0].current);
 monthlyBalance={from,to,opening:monthOpening,paid:monthPaid,withdrawn:monthWithdrawn,pending:n(cw[0].pending),closing:monthOpening+monthPaid-monthWithdrawn,partial:from!==monthStart||to!==monthEnd};
 }
 }
 let total=0,p=1,entries:unknown[]=[];
 if(mode==='withdrawals'){
 const w=" WHERE requested_date LIKE ? OR (status='received' AND received_date LIKE ?)",args=[month+'%',month+'%'];
 const [c]=await conn.query<RowDataPacket[]>('SELECT COUNT(*) AS total FROM affiliate_withdrawals'+w,args);total=n(c[0].total);p=Math.min(page,Math.max(1,Math.ceil(total/size)));
 const [rows]=await conn.query<RowDataPacket[]>('SELECT * FROM affiliate_withdrawals'+w+' ORDER BY requested_date DESC,created_at DESC LIMIT ? OFFSET ?',[...args,size,(p-1)*size]);entries=rows.map(mapWithdrawal);
 }else{
 const pendingDetail=status==='awaiting'||status==='processing';
 const scoped=scope+(pendingDetail?" AND finance_status='pending' AND LOWER(TRIM(payment_status))=?":status?' AND finance_status=?':'');
 const args=[...params,...(pendingDetail?[status==='awaiting'?'awaitingpayment':'dalam proses']:status?[status]:[])];
 const orderBy=basis==='settled'?'settled_date DESC,settled_at DESC,order_at DESC,line_key':'order_date DESC,order_at DESC,line_key';
 const [c]=await conn.query<RowDataPacket[]>('SELECT COUNT(*) AS total FROM affiliate_finance_orders'+scoped,args);total=n(c[0].total);p=Math.min(page,Math.max(1,Math.ceil(total/size)));
 // Join only the limited page; video/showcase never inherit a live session.
 const [rows]=await conn.query<RowDataPacket[]>(`SELECT f.*,st.name AS studio_name,s.host_name AS owner_name,s.slot_start,s.slot_end,
 (SELECT CASE WHEN COUNT(*)=1 THEN MAX(b.host_name) END FROM sessions b WHERE b.cover_of=s.id AND b.studio_id=s.studio_id AND b.started_at<=f.order_at AND f.order_at<COALESCE(b.ended_at,CASE WHEN b.status='berjalan' THEN ? ELSE b.started_at END)) AS backup_name,
 (SELECT COUNT(*) FROM sessions b WHERE b.cover_of=s.id AND b.studio_id=s.studio_id AND b.started_at<=f.order_at AND f.order_at<COALESCE(b.ended_at,CASE WHEN b.status='berjalan' THEN ? ELSE b.started_at END)) AS backups,
 s.started_at,s.ended_at,s.status AS session_status
 FROM (SELECT * FROM affiliate_finance_orders${scoped} ORDER BY ${orderBy} LIMIT ? OFFSET ?) f
 LEFT JOIN tiktok_orders t ON f.source='live' AND t.order_id=f.order_id AND t.order_at=f.order_at
 LEFT JOIN studios st ON st.id=t.studio_id LEFT JOIN sessions s ON s.id=t.session_id AND s.studio_id=t.studio_id AND s.cover_of IS NULL
 ORDER BY ${basis==='settled'?'f.settled_date DESC,f.settled_at DESC,f.order_at DESC,f.line_key':'f.order_date DESC,f.order_at DESC,f.line_key'}`,[Date.now(),Date.now(),...args,size,(p-1)*size]);
 entries=rows.map(r=>({key:String(r.line_key),orderId:String(r.order_id),sku:String(r.sku_id),source:String(r.source),contentId:String(r.content_id),affiliate:String(r.affiliate),product:String(r.product_name),store:String(r.store_name),paymentStatus:String(r.payment_status),status:String(r.finance_status),orderDate:String(r.order_date),orderAt:n(r.order_at),settledDate:r.settled_date?String(r.settled_date):null,settledAt:r.settled_at==null?null:n(r.settled_at),estimate:n(r.estimate),actual:r.actual===null?null:n(r.actual),studio:r.studio_name||null,owner:r.owner_name||null,host:n(r.backups)>1?null:r.backup_name||(r.owner_name&&n(r.order_at)>=n(r.started_at)&&n(r.order_at)<(r.ended_at===null?(r.session_status==='berjalan'?Date.now():n(r.started_at)):n(r.ended_at))?r.owner_name:null),slotStart:r.slot_start==null?null:n(r.slot_start),slotEnd:r.slot_end==null?null:n(r.slot_end)}));
 }
 await conn.commit();
 return ok({periodCommission:{paid:n(periodCommission[0].paid),pending:n(periodCommission[0].pending)},totals:summary(tot[0]),groups:groups.map(r=>({source:String(r.source),...summary(r)})),trend:trend.map(r=>({date:String(r.date),source:String(r.source),...summary(r)})),videos:videos.map(r=>({contentId:String(r.content_id),affiliate:String(r.affiliate),...summary(r)})),age:age.map(r=>({bucket:String(r.bucket),orders:n(r.orders),amount:n(r.amount)})),balance,monthlyBalance,backlog,lastImport,withdrawTotals:{gross:n(withdrawTotals[0].gross),net:n(withdrawTotals[0].net),pending:n(withdrawTotals[0].pending)},entries,total,page:p,size});
 }catch(e){if(conn)await conn.rollback();console.error('Finance:',e);return fail('Gagal memuat keuangan.',500);}finally{conn?.release();}
}
const clean=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';
const validAmount=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=1e12;
async function audit(conn:PoolConnection,actor:{id:string;name:string},action:string,id:string,before:unknown,after:unknown){
 await conn.execute('INSERT INTO audit_log (at,actor_id,actor_name,action,entity_type,entity_id,summary,before_json,after_json) VALUES (?,?,?,?,?,?,?,?,?)',[Date.now(),actor.id,actor.name,action,'finance',id,action,before==null?null:JSON.stringify(before),JSON.stringify(after)]);
}
export async function POST(req:Request){
 const auth=await requireAdmin();if(auth.error)return auth.error;
 const b=await readJson(req),action=b.action;const today=jakartaDate();
 let conn:PoolConnection|undefined;
 try{
 await ensureFinanceTables();conn=await getPool().getConnection();await conn.beginTransaction();
 if(action==='opening'){
 const startDate=clean(b.startDate,10),amount=b.amount;
 if(!isValidDate(startDate)||startDate>today||!validAmount(amount))throw new Error('Tanggal atau saldo awal tidak valid.');
 const [old]=await conn.query<RowDataPacket[]>('SELECT * FROM affiliate_opening_balance WHERE id=1 FOR UPDATE');
 await conn.execute('INSERT INTO affiliate_opening_balance (id,start_date,amount,updated_at) VALUES (1,?,?,?) ON DUPLICATE KEY UPDATE start_date=VALUES(start_date),amount=VALUES(amount),updated_at=VALUES(updated_at)',[startDate,amount,Date.now()]);
 await audit(conn,auth.user,'finance.opening','1',old[0]||null,{startDate,amount});
 }else if(action==='create'){
 const reference=clean(b.reference,120),requestedDate=clean(b.requestedDate,10),receivedDate=clean(b.receivedDate,10)||null,destination=clean(b.destination,120),note=clean(b.note,500),status=clean(b.status,16);
 const amount=b.amount,fee=b.fee;
 if(!reference||!destination||!isValidDate(requestedDate)||requestedDate>today||!validAmount(amount)||!validAmount(fee)||Number(amount)<=0||Number(fee)>Number(amount)||!['pending','received','failed'].includes(status)||(status==='received'?(!receivedDate||!isValidDate(receivedDate)||receivedDate<requestedDate||receivedDate>today):!!receivedDate))throw new Error('Periksa referensi, nominal, tanggal, dan status penarikan.');
 const id=randomUUID(),now=Date.now();
 await conn.execute('INSERT INTO affiliate_withdrawals (id,reference_no,requested_date,received_date,amount,fee,destination,status,note,actor_id,actor_name,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',[id,reference,requestedDate,receivedDate,amount,fee,destination,status,note,auth.user.id,auth.user.name,now,now]);
 await audit(conn,auth.user,'finance.withdrawal.create',id,null,{reference,requestedDate,receivedDate,amount,fee,destination,status,note});
 }else if(action==='resolve'){
 const id=clean(b.id,36),status=clean(b.status,16),receivedDate=clean(b.receivedDate,10)||null;
 const [rows]=await conn.query<RowDataPacket[]>('SELECT * FROM affiliate_withdrawals WHERE id=? FOR UPDATE',[id]);const old=rows[0];
 if(!old||old.status!=='pending'||!['received','failed'].includes(status)||(status==='received'?(!receivedDate||!isValidDate(receivedDate)||receivedDate<String(old.requested_date)||receivedDate>today):!!receivedDate))throw new Error('Penarikan tidak bisa diperbarui. Periksa status dan tanggal.');
 await conn.execute('UPDATE affiliate_withdrawals SET status=?,received_date=?,updated_at=? WHERE id=?',[status,receivedDate,Date.now(),id]);
 await audit(conn,auth.user,'finance.withdrawal.resolve',id,mapWithdrawal(old),{status,receivedDate});
 }else throw new Error('Aksi tidak valid.');
 await conn.commit();return ok();
 }catch(e){if(conn)await conn.rollback();const duplicate=(e as {code?:string})?.code==='ER_DUP_ENTRY';if(duplicate)return fail('Nomor referensi sudah tercatat.',409);console.error('Finance write:',e);return fail(e instanceof Error&&!('code' in e)?e.message:'Gagal menyimpan catatan keuangan.',400);}finally{conn?.release();}
}

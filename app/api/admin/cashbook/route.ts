import {randomUUID} from 'node:crypto';
import {requireAdmin,readJson,ok,fail} from '@/lib/http';
import {getPool,type RowDataPacket} from '@/lib/db';
import {financeRange,isExpenseId} from '@/lib/operating-finance';
import {parseCashEntry} from '@/lib/cashbook';
import {loadCashbook} from '@/lib/cashbook-db';
import {jakartaDate} from '@/lib/time';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req:Request){
 const a=await requireAdmin();if(a.error)return a.error;
 const range=financeRange(new URL(req.url).searchParams.get('month')??jakartaDate().slice(0,7));if(!range)return fail('Periode tidak valid.');
 const conn=await getPool().getConnection();
 try{await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');await conn.query('START TRANSACTION READ ONLY');const result=await loadCashbook(conn,range.from,range.to);await conn.commit();return ok(result)}catch{await conn.rollback();return fail('Gagal memuat buku kas. Periksa migrasi.',500)}finally{conn.release()}
}
export async function POST(req:Request){
 const a=await requireAdmin();if(a.error)return a.error;
 const body=await readJson(req),action=body.action;
 if(!['create','update','delete'].includes(String(action)))return fail('Aksi tidak valid.');
 const input=action==='delete'?null:parseCashEntry(body);
 if(action!=='delete'&&!input)return fail('Periksa tanggal, jenis, nominal dan keterangan.');
 const id=action==='create'?randomUUID():body.id;if(!isExpenseId(id))return fail('ID transaksi tidak valid.');
 const conn=await getPool().getConnection();
 try{
  await conn.beginTransaction();
  const [rows]=await conn.query<RowDataPacket[]>('SELECT * FROM cashbook_entries WHERE id=? FOR UPDATE',[id]);
  const before=rows[0]??null;
  if(action!=='create'&&(!before||before.asset_id!==null||Number(before.updated_at)!==body.expectedUpdatedAt)){await conn.rollback();return fail('Transaksi tidak tersedia atau berubah. Muat ulang.',409)}
  const now=Math.max(Date.now(),before?Number(before.updated_at)+1:0);
  if(action==='delete')await conn.execute('DELETE FROM cashbook_entries WHERE id=? AND asset_id IS NULL',[id]);
  else if(input){if(action==='create')await conn.execute('INSERT INTO cashbook_entries(id,entry_date,kind,amount,description,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',[id,input.date,input.kind,input.amount,input.description,now,now]);else await conn.execute('UPDATE cashbook_entries SET entry_date=?,kind=?,amount=?,description=?,updated_at=? WHERE id=? AND asset_id IS NULL',[input.date,input.kind,input.amount,input.description,now,id])}
  await conn.execute('INSERT INTO audit_log(at,actor_id,actor_name,action,entity_type,entity_id,summary,before_json,after_json) VALUES(?,?,?,?,?,?,?,?,?)',[now,a.user.id,a.user.name,'cashbook.'+action,'finance',id,'Buku kas',before?JSON.stringify(before):null,input?JSON.stringify(input):null]);
  await conn.commit();return ok();
 }catch{await conn.rollback();return fail('Gagal menyimpan transaksi.',500)}finally{conn.release()}
}

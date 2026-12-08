import {randomUUID} from 'node:crypto';
import {requireAdmin,ok,fail,readJson} from '@/lib/http';
import {getPool,isDuplicateKey,type RowDataPacket} from '@/lib/db';
import {isValidDate,jakartaDate} from '@/lib/time';
import {isExpenseId} from '@/lib/operating-finance';
import {parseAsset,parseBalance} from '@/lib/asset-finance';
import {parsePosition} from '@/lib/financial-position';
import {cashPosition,syncAssetPayment,loadPosition} from '@/lib/cashbook-db';
import {loadAssetFinance,mapAsset,mapBalance,balanceJson,snapshotJson} from '@/lib/asset-finance-db';
export const runtime='nodejs';
export const dynamic='force-dynamic';
class InputError extends Error{constructor(message:string,public status=400){super(message)}}
export async function GET(req:Request){
 const a=await requireAdmin();if(a.error)return a.error;
 const date=new URL(req.url).searchParams.get('date')??jakartaDate();
 if(!isValidDate(date)||date<'2000-01-01'||date>jakartaDate())return fail('Tanggal tidak valid.');
 const conn=await getPool().getConnection();
 try{await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');await conn.query('START TRANSACTION READ ONLY');const data=await loadAssetFinance(conn,date);const [paid]=await conn.query<RowDataPacket[]>('SELECT asset_id FROM cashbook_entries WHERE asset_id IS NOT NULL');const ids=new Set(paid.map(r=>String(r.asset_id)));const cash=await cashPosition(conn,date);const position=await loadPosition(conn,date,data.tiktokEstimate,data.totals.bookValue);await conn.commit();return ok({...data,...position,assets:data.assets.map(a=>({...a,cashPaid:ids.has(a.id)})),cash})}
 catch{await conn.rollback();return fail('Gagal memuat aset dan neraca. Periksa migrasi database.',500)}finally{conn.release()}
}
export async function POST(req:Request){
 const auth=await requireAdmin();if(auth.error)return auth.error;
 const b=await readJson(req),action=b.action,conn=await getPool().getConnection();
 try{
  await conn.beginTransaction();
  let id:string,before:unknown=null,after:unknown=null;
  if(action==='asset.create'||action==='asset.update'){
   const asset=parseAsset(b);if(!asset)throw new InputError('Periksa nama, tanggal, jumlah, biaya perolehan dan penyusutan.');
   id=action==='asset.create'?randomUUID():String(b.id??'');
   if(!isExpenseId(id))throw new InputError('ID aset tidak valid.');
   if(action==='asset.update'){
    const [rows]=await conn.query<RowDataPacket[]>('SELECT * FROM fixed_assets WHERE id=? FOR UPDATE',[id]);if(!rows.length)throw new InputError('Aset tidak ditemukan.',404);
    before=mapAsset(rows[0]);if(Number(rows[0].updated_at)!==b.expectedUpdatedAt)throw new InputError('Aset sudah berubah. Muat ulang.',409);
   }
   const now=Math.max(Date.now(),typeof b.expectedUpdatedAt==='number'&&Number.isSafeInteger(b.expectedUpdatedAt)?b.expectedUpdatedAt+1:0);
   const fields=[asset.name,asset.category,asset.location,asset.acquiredDate,asset.quantity,asset.cost,asset.residual,asset.lifeMonths,asset.disposedDate,asset.note];
   if(before)await conn.execute('UPDATE fixed_assets SET name=?,category=?,location=?,acquired_date=?,quantity=?,cost=?,residual=?,life_months=?,disposed_date=?,note=?,updated_at=? WHERE id=?',[...fields,now,id]);
   else await conn.execute('INSERT INTO fixed_assets(id,name,category,location,acquired_date,quantity,cost,residual,life_months,disposed_date,note,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',[id,...fields,now,now]);
   if(b.cashPaid!==undefined&&typeof b.cashPaid!=='boolean')throw new InputError('Status pembayaran aset tidak valid.');
   const [linked]=await conn.query<RowDataPacket[]>('SELECT asset_id FROM cashbook_entries WHERE asset_id=? FOR UPDATE',[id]);
   const cashPaid=b.cashPaid===undefined?linked.length>0:b.cashPaid;
   await syncAssetPayment(conn,id,asset,cashPaid,now);
   after={...asset,cashPaid};
  }else if(action==='position.save'){
   const position=parsePosition(b);if(!position)throw new InputError('Isi uang, utang, dan aset lainnya dengan nominal rupiah yang valid.');
   id=position.date;
   const [rows]=await conn.query<RowDataPacket[]>('SELECT * FROM balance_sheet_snapshots WHERE snapshot_date=? FOR UPDATE',[id]);
   before=rows.length?snapshotJson(rows[0]):null;
   if((rows.length?Number(rows[0].updated_at):null)!==b.expectedUpdatedAt)throw new InputError('Saldo sudah berubah. Muat ulang.',409);
   const now=Math.max(Date.now(),rows.length?Number(rows[0].updated_at)+1:0);
   const json=JSON.stringify({...before as Record<string,unknown>|null,position});
   if(rows.length)await conn.execute('UPDATE balance_sheet_snapshots SET balances_json=?,updated_at=? WHERE snapshot_date=?',[json,now,id]);
   else await conn.execute('INSERT INTO balance_sheet_snapshots(snapshot_date,balances_json,created_at,updated_at) VALUES(?,?,?,?)',[id,json,now,now]);
   after=JSON.parse(json);
  }else if(action==='balance.save'){
   const balance=parseBalance(b);if(!balance)throw new InputError('Isi seluruh nominal rupiah bulat. Isi 0 jika tidak ada saldo; saldo laba boleh negatif.');
   id=balance.date;
   const [rows]=await conn.query<RowDataPacket[]>('SELECT * FROM balance_sheet_snapshots WHERE snapshot_date=? FOR UPDATE',[id]);
   if(rows.length&&snapshotJson(rows[0]).position!==undefined)throw new InputError('Gunakan formulir saldo sederhana.',409);
   before=rows.length?mapBalance(rows[0]):null;
   if((rows.length?Number(rows[0].updated_at):null)!==b.expectedUpdatedAt)throw new InputError('Neraca sudah berubah. Muat ulang.',409);
   const now=Math.max(Date.now(),rows.length?Number(rows[0].updated_at)+1:0);
   if(before)await conn.execute('UPDATE balance_sheet_snapshots SET balances_json=?,updated_at=? WHERE snapshot_date=?',[balanceJson(balance),now,id]);
   else await conn.execute('INSERT INTO balance_sheet_snapshots(snapshot_date,balances_json,created_at,updated_at) VALUES(?,?,?,?)',[id,balanceJson(balance),now,now]);
   after=balance;
  }else throw new InputError('Aksi tidak valid.');
  await conn.execute('INSERT INTO audit_log(at,actor_id,actor_name,action,entity_type,entity_id,summary,before_json,after_json) VALUES(?,?,?,?,?,?,?,?,?)',[Date.now(),auth.user.id,auth.user.name,action,'finance',id,action,before===null?null:JSON.stringify(before),JSON.stringify(after)]);
  await conn.commit();return ok();
 }catch(e){await conn.rollback();if(e instanceof InputError)return fail(e.message,e.status);if(isDuplicateKey(e))return fail('Data sudah tersimpan. Muat ulang.',409);return fail('Gagal menyimpan perubahan.',500)}finally{conn.release()}
}

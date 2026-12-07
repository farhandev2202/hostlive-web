import { randomUUID } from 'node:crypto';
import { execute, query, getPool, type RowDataPacket } from '@/lib/db';
import { createHash } from 'node:crypto';
import type { PoolConnection, ResultSetHeader } from 'mysql2/promise';
import { requireAdmin, ok, fail, readJson } from '@/lib/http';
import { writeAudit } from '@/lib/audit';
import { isSupplierId, parseSupplier } from '@/lib/supplier-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  try {
    const rows = await query<RowDataPacket>(`SELECT s.id, s.name, s.address, COUNT(p.id) AS sampleCount,
      COALESCE(SUM(CAST(p.quantity AS DECIMAL(20,0))*p.unit_price),0) AS sampleValue,
      COUNT(p.id)-COUNT(p.unit_price) AS unpricedCount
      FROM suppliers s LEFT JOIN supplier_samples p ON p.supplier_id=s.id
      GROUP BY s.id, s.name, s.address ORDER BY s.name, s.id`);
    return ok({ suppliers: rows.map(r => ({ id: r.id, name: r.name, address: r.address, sampleCount: Number(r.sampleCount), sampleValue: String(r.sampleValue), unpricedCount: Number(r.unpricedCount) })) });
  } catch (error) {
    console.error('Supplier list failed', error);
    return fail('Gagal memuat supplier.', 500);
  }
}

// Serialize name changes across Admin clients without imposing a new constraint on legacy data.
async function withSupplierWrite(task:(conn:PoolConnection)=>Promise<Response>) {
  const conn=await getPool().getConnection();
  const key='hostlive:'+createHash('sha256').update(process.env.DB_NAME||'hostlive').digest('hex').slice(0,40)+':supplier';
  let acquired=false, reusable=true;
  try {
    const [rows]=await conn.query<RowDataPacket[]>('SELECT GET_LOCK(?,0) AS acquired',[key]);
    acquired=Number(rows[0]?.acquired)===1;
    if(!acquired)return fail('Perubahan supplier lain sedang diproses. Coba lagi.',409);
    await conn.beginTransaction();
    const result=await task(conn);
    if(result.ok)await conn.commit();else await conn.rollback();
    return result;
  }catch(error){
    try{await conn.rollback()}catch{reusable=false}
    console.error('Supplier save failed',error);
    return fail('Gagal menyimpan supplier.',500);
  }finally{
    if(acquired&&reusable){try{await conn.query('SELECT RELEASE_LOCK(?)',[key])}catch{reusable=false}}
    if(reusable)conn.release();else conn.destroy();
  }
}
async function auditSupplier(conn:PoolConnection,actor:{id:string;name:string},action:string,id:string,name:string,before:unknown,after:unknown){
  await conn.execute('INSERT INTO audit_log (at,actor_id,actor_name,action,entity_type,entity_id,summary,before_json,after_json) VALUES (?,?,?,?,?,?,?,?,?)',
    [Date.now(),actor.id,actor.name,action,'supplier',id,action+' '+name,before===null?null:JSON.stringify(before),JSON.stringify(after)]);
}

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const body=await readJson(req);
  const parsed = parseSupplier(body);
  if (!parsed.ok) return fail(parsed.error);
  const id = randomUUID(), now = Date.now();
  const { name, address } = parsed.value;
  return withSupplierWrite(async conn=>{
    const [existing]=await conn.query<RowDataPacket[]>('SELECT id FROM suppliers WHERE BINARY TRIM(name)=BINARY ? LIMIT 1',[name]);
    if(existing.length)return fail('Nama toko sudah terdaftar sebagai supplier.',409);
    if(body.fromSales===true){
      const [source]=await conn.query<RowDataPacket[]>('SELECT order_id FROM affiliate_finance_orders WHERE BINARY TRIM(store_name)=BINARY ? UNION ALL SELECT order_id FROM tiktok_orders WHERE BINARY TRIM(store_name)=BINARY ? LIMIT 1',[name,name]);
      if(!source.length)return fail('Nama toko tidak ditemukan dalam data penjualan.',409);
    }
    await conn.execute('INSERT INTO suppliers (id,name,address,created_at,updated_at) VALUES (?,?,?,?,?)', [id,name,address,now,now]);
    await auditSupplier(conn,auth.user,'supplier.create',id,name,null,parsed.value);
    return ok({ id });
  });
}

export async function PATCH(req: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const body = await readJson(req),id=body.id;
  if (!isSupplierId(id)) return fail('ID supplier tidak valid.');
  const parsed = parseSupplier(body);
  if (!parsed.ok) return fail(parsed.error);
  const { name, address } = parsed.value;
  return withSupplierWrite(async conn=>{
    const [before]=await conn.query<RowDataPacket[]>('SELECT id,name,address FROM suppliers WHERE id=? FOR UPDATE',[id]);
    if(!before.length)return fail('Supplier tidak ditemukan.',404);
    const [existing]=await conn.query<RowDataPacket[]>('SELECT id FROM suppliers WHERE BINARY TRIM(name)=BINARY ? AND id<>? LIMIT 1',[name,id]);
    if(existing.length)return fail('Nama toko sudah terdaftar sebagai supplier.',409);
    const [result]=await conn.execute<ResultSetHeader>('UPDATE suppliers SET name=?,address=?,updated_at=? WHERE id=?',[name,address,Date.now(),id]);
    if(!result.affectedRows)return fail('Supplier tidak ditemukan.',404);
    await auditSupplier(conn,auth.user,'supplier.update',id,name,before[0],parsed.value);
    return ok();
  });
}

export async function DELETE(req: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const body = await readJson(req);
  if (!isSupplierId(body.id)) return fail('ID supplier tidak valid.');
  try {
    const result = await execute('DELETE FROM suppliers WHERE id=?', [body.id]);
    if (!result.affectedRows) return fail('Supplier tidak ditemukan.',404);
    await writeAudit({ actor: auth.user, action: 'supplier.delete', entityType: 'supplier', entityId: body.id, summary: 'Hapus supplier' });
    return ok();
  } catch (error) {
    if ((error as { code?: string })?.code === 'ER_ROW_IS_REFERENCED_2') return fail('Supplier masih memiliki riwayat sample dan tidak dapat dihapus.',409);
    console.error('Supplier delete failed', error);
    return fail('Gagal menghapus supplier.',500);
  }
}

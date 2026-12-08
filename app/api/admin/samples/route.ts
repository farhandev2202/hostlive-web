import { randomUUID } from 'node:crypto';
import { execute, query, type RowDataPacket } from '@/lib/db';
import { requireAdmin, ok, fail, readJson } from '@/lib/http';
import { writeAudit } from '@/lib/audit';
import { isSupplierId, parseSample } from '@/lib/supplier-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  try {
    const rows = await query<RowDataPacket>(`SELECT p.id,p.supplier_id AS supplierId,s.name AS supplierName,
      p.product,p.quantity,p.unit_price AS unitPrice,p.received_date AS receivedDate,p.note,p.ownership,p.due_date AS dueDate,p.returned_date AS returnedDate,p.rental_fee AS rentalFee,p.terms
      FROM supplier_samples p JOIN suppliers s ON s.id=p.supplier_id
      ORDER BY p.received_date DESC,p.created_at DESC,p.id`);
    return ok({ samples: rows.map(r => ({ id:r.id,supplierId:r.supplierId,supplierName:r.supplierName,product:r.product,quantity:Number(r.quantity),unitPrice:r.unitPrice===null?null:Number(r.unitPrice),receivedDate:r.receivedDate,note:r.note,ownership:r.ownership,dueDate:r.dueDate,returnedDate:r.returnedDate,rentalFee:r.rentalFee===null?null:Number(r.rentalFee),terms:r.terms })) });
  } catch (error) {
    console.error('Sample list failed', error);
    return fail('Gagal memuat sample.',500);
  }
}

async function save(req: Request, editing: boolean) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const body = await readJson(req);
  const id = editing ? body.id : randomUUID();
  if (!isSupplierId(id)) return fail('ID sample tidak valid.');
  const parsed = parseSample(body);
  if (!parsed.ok) return fail(parsed.error);
  const { supplierId, product, quantity, unitPrice, receivedDate, note,ownership,dueDate,returnedDate,rentalFee,terms } = parsed.value;
  const now = Date.now();
  try {
    const result = editing
      ? await execute('UPDATE supplier_samples SET supplier_id=?,product=?,quantity=?,unit_price=?,received_date=?,note=?,ownership=?,due_date=?,returned_date=?,rental_fee=?,terms=?,updated_at=? WHERE id=?', [supplierId,product,quantity,unitPrice,receivedDate,note,ownership,dueDate,returnedDate,rentalFee,terms,now,id])
      : await execute('INSERT INTO supplier_samples (supplier_id,product,quantity,unit_price,received_date,note,ownership,due_date,returned_date,rental_fee,terms,updated_at,id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [supplierId,product,quantity,unitPrice,receivedDate,note,ownership,dueDate,returnedDate,rentalFee,terms,now,id,now]);
    if (editing && !result.affectedRows) return fail('Sample tidak ditemukan.',404);
    await writeAudit({ actor: auth.user, action: editing ? 'sample.update' : 'sample.create', entityType: 'sample', entityId: id, summary: (editing ? 'Ubah' : 'Tambah') + ' sample ' + product, after: parsed.value });
    return ok({ id });
  } catch (error) {
    if ((error as { code?: string })?.code === 'ER_NO_REFERENCED_ROW_2') return fail('Supplier tidak ditemukan. Muat ulang daftar supplier.',409);
    console.error('Sample save failed', error);
    return fail('Gagal menyimpan sample.',500);
  }
}

export const POST = (req: Request) => save(req,false);
export const PATCH = (req: Request) => save(req,true);

export async function DELETE(req: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const body = await readJson(req);
  if (!isSupplierId(body.id)) return fail('ID sample tidak valid.');
  try {
    const result = await execute('DELETE FROM supplier_samples WHERE id=?', [body.id]);
    if (!result.affectedRows) return fail('Sample tidak ditemukan.',404);
    await writeAudit({ actor: auth.user, action: 'sample.delete', entityType: 'sample', entityId: body.id, summary: 'Hapus catatan sample' });
    return ok();
  } catch (error) {
    console.error('Sample delete failed', error);
    return fail('Gagal menghapus sample.',500);
  }
}

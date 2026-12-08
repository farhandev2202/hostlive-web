import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { getPool, type RowDataPacket } from '../lib/db';

async function main() {
  if (process.env.NODE_ENV === 'production' || !['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST || '127.0.0.1') || process.env.DB_NAME !== 'hostlive') throw Error('Local hostlive database only.');
  const connection = await getPool().getConnection();
  const supplierId = randomUUID(), sampleId = randomUUID(), now = Date.now();
  try {
    const [db] = await connection.query<RowDataPacket[]>('SELECT DATABASE() AS db');
    assert.equal(db[0].db,'hostlive');
    await connection.beginTransaction();
    await connection.execute('INSERT INTO suppliers (id,name,address,created_at,updated_at) VALUES (?,?,?,?,?)',[supplierId,'TEST SUPPLIER','TEST ADDRESS',now,now]);
    await connection.execute('INSERT INTO supplier_samples (id,supplier_id,product,quantity,unit_price,received_date,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)',[sampleId,supplierId,'TEST SAMPLE',2,25000,'2026-12-01','',now,now]);
    const [rows] = await connection.query<RowDataPacket[]>('SELECT s.name,p.quantity,p.quantity*p.unit_price AS total FROM supplier_samples p JOIN suppliers s ON p.supplier_id=s.id WHERE p.id=?',[sampleId]);
    assert.equal(rows[0].name,'TEST SUPPLIER');
    assert.equal(Number(rows[0].quantity),2);
    assert.equal(Number(rows[0].total),50000);
    const [legacy]=await connection.query<RowDataPacket[]>("SELECT ownership FROM supplier_samples WHERE id=?",[sampleId]);assert.equal(legacy[0].ownership,"unknown");
    await connection.execute("UPDATE supplier_samples SET ownership=?,due_date=?,rental_fee=?,terms=? WHERE id=?",["rented","2026-12-20",50000,"Kembali sesuai kontrak",sampleId]);
    const [rented]=await connection.query<RowDataPacket[]>("SELECT ownership,due_date,rental_fee,terms FROM supplier_samples WHERE id=?",[sampleId]);assert.equal(rented[0].ownership,"rented");assert.equal(rented[0].due_date,"2026-12-20");assert.equal(Number(rented[0].rental_fee),50000);
    await connection.execute("UPDATE supplier_samples SET returned_date=? WHERE id=?",["2026-12-07",sampleId]);
    const [returned]=await connection.query<RowDataPacket[]>("SELECT returned_date FROM supplier_samples WHERE id=?",[sampleId]);assert.equal(returned[0].returned_date,"2026-12-07");
    await assert.rejects(connection.execute('DELETE FROM suppliers WHERE id=?',[supplierId]),{code:'ER_ROW_IS_REFERENCED_2'});
    await assert.rejects(connection.execute('UPDATE supplier_samples SET supplier_id=? WHERE id=?',[randomUUID(),sampleId]),{code:'ER_NO_REFERENCED_ROW_2'});
    await connection.execute('UPDATE supplier_samples SET quantity=? WHERE id=?',[3,sampleId]);
    const [updated] = await connection.query<RowDataPacket[]>('SELECT quantity,quantity*unit_price AS total FROM supplier_samples WHERE id=?',[sampleId]);
    assert.equal(Number(updated[0].quantity),3);
    assert.equal(Number(updated[0].total),75000);
    await assert.rejects(connection.execute('UPDATE supplier_samples SET unit_price=? WHERE id=?',[1000000001,sampleId]),{code:'ER_CHECK_CONSTRAINT_VIOLATED'});
    await connection.rollback();
    const [remaining] = await connection.query<RowDataPacket[]>('SELECT id FROM suppliers WHERE id=?',[supplierId]);
    assert.equal(remaining.length,0);
    console.log('PASS: MySQL supplier/sample insert, join, update, foreign-key restrictions and rollback; no test records retained.');
  } finally { await connection.rollback(); connection.release(); }
}
main().catch(e=>{ console.error('Supplier database test failed:',e instanceof Error?e.message:'Unknown error');process.exitCode=1; }).finally(()=>getPool().end());

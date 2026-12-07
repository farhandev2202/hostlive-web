import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { getPool, type RowDataPacket } from '../lib/db';
import { loadProfitReport } from '../lib/operating-finance-db';

async function main(){
  if(process.env.NODE_ENV==='production'||!['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST||'127.0.0.1')||process.env.DB_NAME!=='hostlive')throw Error('Local hostlive database only.');
  const conn=await getPool().getConnection();
  const categoryId=randomUUID(),expenseId=randomUUID(),withdrawalId=randomUUID(),now=Date.now();
  const date='2001-01-15',from='2001-01-01',to='2001-01-31';
  const keys=Array.from({length:4},()=>createHash('sha256').update(randomUUID()).digest('hex'));
  try{
    const [db]=await conn.query<RowDataPacket[]>('SELECT DATABASE() AS db');
    assert.equal(db[0].db,'hostlive');
    await conn.beginTransaction();
    const before=await loadProfitReport(conn,from,to);
    await conn.execute('INSERT INTO expense_categories (id,name,created_at,updated_at) VALUES (?,?,?,?)',[categoryId,'TEST '+categoryId,now,now]);
    await conn.execute('INSERT INTO operating_expenses (id,category_id,expense_date,description,amount,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',[expenseId,categoryId,date,'TEST',2500000,now,now]);
    await conn.execute('INSERT INTO affiliate_withdrawals (id,reference_no,requested_date,received_date,amount,fee,destination,status,note,actor_id,actor_name,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',[withdrawalId,'TEST '+withdrawalId,date,date,6000000,10000,'TEST','received','','test','TEST',now,now]);
    const lines=[
      {source:'live',status:'paid',payment:'Paid',order:'2000-12-20',settled:date,actual:10000000,estimate:10000000},
      {source:'video',status:'pending',payment:'AwaitingPayment',order:date,settled:null,actual:null,estimate:3000000},
      {source:'live',status:'tms',payment:'Tidak Memenuhi Syarat',order:date,settled:null,actual:null,estimate:90000000},
      {source:'live',status:'paid',payment:'Paid',order:date,settled:'2001-02-01',actual:7000000,estimate:7000000},
    ];
    for(const [index,line] of lines.entries()){
      await conn.execute('INSERT INTO affiliate_finance_orders (line_key,order_id,sku_id,content_id,source,affiliate,store_name,product_name,payment_status,finance_status,order_date,order_at,settled_date,settled_at,estimate,actual,raw_gmv,imported_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [keys[index],keys[index],'TEST','TEST',line.source,'TEST','TEST','TEST',line.payment,line.status,line.order,Date.parse(line.order+'T00:00:00+07:00'),line.settled,line.settled?Date.parse(line.settled+'T00:00:00+07:00'):null,line.estimate,line.actual,0,now]);
    }
    const report=await loadProfitReport(conn,from,to);
    const difference=(key:'paid'|'pending'|'expenses'|'withdrawalGross'|'withdrawalFees'|'withdrawalNet'|'netProfit')=>BigInt(report[key])-BigInt(before[key]);
    assert.equal(difference('paid'),BigInt(10000000));
    assert.equal(difference('pending'),BigInt(3000000));
    assert.equal(difference('expenses'),BigInt(2500000));
    assert.equal(difference('withdrawalGross'),BigInt(6000000));
    assert.equal(difference('withdrawalFees'),BigInt(10000));
    assert.equal(difference('withdrawalNet'),BigInt(5990000));
    assert.equal(difference('netProfit'),BigInt(7490000));
    await conn.execute('UPDATE expense_categories SET name=?,active=0 WHERE id=?',['TEST renamed '+categoryId,categoryId]);
    await conn.execute('UPDATE operating_expenses SET amount=? WHERE id=?',[3000000,expenseId]);
    const updated=await loadProfitReport(conn,from,to);
    assert.equal(BigInt(updated.netProfit)-BigInt(before.netProfit),BigInt(6990000));
    assert.equal(updated.categories.find(x=>x.id===categoryId)?.name,'TEST renamed '+categoryId);
    await assert.rejects(conn.execute('DELETE FROM expense_categories WHERE id=?',[categoryId]),{code:'ER_ROW_IS_REFERENCED_2'});
    await assert.rejects(conn.execute('UPDATE operating_expenses SET amount=0 WHERE id=?',[expenseId]),{code:'ER_CHECK_CONSTRAINT_VIOLATED'});
    await conn.rollback();
    const [remaining]=await conn.query<RowDataPacket[]>('SELECT id FROM operating_expenses WHERE id=?',[expenseId]);
    assert.equal(remaining.length,0);
    console.log('PASS: real MySQL profit calculations, paid settlement period, pending order period, TMS exclusion, category edits, foreign keys and rollback.');
  }finally{await conn.rollback();conn.release();}
}
main().catch(e=>{console.error('Operating finance test failed:',e instanceof Error?e.message:'Unknown error');process.exitCode=1}).finally(()=>getPool().end());

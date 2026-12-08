import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {getPool,type RowDataPacket} from '../lib/db';
import {assetSchema,loadAssetFinance,balanceJson} from '../lib/asset-finance-db';
async function main(){
 if(process.env.NODE_ENV==='production'||!['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST||'127.0.0.1')||process.env.DB_NAME!=='hostlive')throw Error('Local hostlive only.');
 const conn=await getPool().getConnection(),created:string[]=[];
 const date='2001-06-30',acquired='2001-01-15';
 try{
  const [identity]=await conn.query<RowDataPacket[]>('SELECT DATABASE() AS db');assert.equal(identity[0].db,'hostlive');
  for(const sql of [...assetSchema,
    'CREATE TABLE IF NOT EXISTS affiliate_opening_balance (id INT PRIMARY KEY,start_date CHAR(10),amount BIGINT)',
    'CREATE TABLE IF NOT EXISTS affiliate_finance_orders (finance_status VARCHAR(10),settled_date CHAR(10),actual BIGINT)',
    'CREATE TABLE IF NOT EXISTS affiliate_withdrawals (status VARCHAR(10),received_date CHAR(10),amount BIGINT)']){
   const name=sql.match(/CREATE TABLE IF NOT EXISTS (\w+)/)?.[1];if(!name)throw Error('Invalid fixture definition');
   await conn.query(sql.replace('CREATE TABLE IF NOT EXISTS','CREATE TEMPORARY TABLE'));created.push(name);
   const [r]=await conn.query<RowDataPacket[]>('SHOW CREATE TABLE `'+name+'`');assert.match(String(Object.values(r[0])[1]),/CREATE TEMPORARY TABLE/i);
  }
  await conn.beginTransaction();
  const now=Date.now(),id=randomUUID();
  await conn.execute("INSERT INTO fixed_assets (id,name,category,location,acquired_date,quantity,cost,residual,life_months,disposed_date,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",[id,'Laptop','equipment','Studio',acquired,2,12000000,2000000,10,null,'',now,now]);
  await conn.execute("INSERT INTO fixed_assets (id,name,category,location,acquired_date,quantity,cost,residual,life_months,disposed_date,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",[randomUUID(),'Disposed','furniture','Studio',acquired,1,5000000,0,0,'2001-05-01','',now,now]);
  await conn.execute("INSERT INTO fixed_assets (id,name,category,location,acquired_date,quantity,cost,residual,life_months,disposed_date,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",[randomUUID(),'Future','furniture','Studio','2001-07-01',1,5000000,0,0,null,'',now,now]);
  const missing=await loadAssetFinance(conn,date);assert.equal(missing.report,null);assert.equal(missing.tiktokEstimate,null);assert.equal(missing.totals.bookValue,'7000000');assert.equal(missing.assets.length,2);
  await conn.execute("INSERT INTO affiliate_opening_balance VALUES(1,'2001-01-01',1000000)");
  await conn.execute("INSERT INTO affiliate_finance_orders VALUES('paid','2001-06-15',2000000),('pending','2001-06-15',10000000),('paid','2001-07-01',5000000)");
  await conn.execute("INSERT INTO affiliate_withdrawals VALUES('received','2001-06-20',500000),('pending','2001-06-20',3000000)");
  const balance={date,cash:1000000,bank:2000000,tiktok:1000000,receivables:0,otherCurrent:0,otherNonCurrent:0,shortDebt:1000000,longDebt:0,capital:9000000,retained:1000000,note:'Fixture'};
  await conn.execute('INSERT INTO balance_sheet_snapshots VALUES(?,?,?,?)',[date,balanceJson(balance),now,now]);
  const r=await loadAssetFinance(conn,date);assert.equal(r.tiktokEstimate,'2500000');assert.equal(r.report?.assets,'11000000');assert.equal(r.report?.right,'11000000');assert.equal(r.report?.balanced,true);assert.equal(r.balance?.tiktok,1000000);assert.deepEqual(r.snapshotDates,[date]);
  const raw=JSON.parse(balanceJson(balance));
  await conn.execute('UPDATE balance_sheet_snapshots SET balances_json=? WHERE snapshot_date=?',[JSON.stringify({...raw,position:{date,cashBank:3000000,debt:1000000,otherAssets:0,note:'Simple'}}),date]);
  const simplified=await loadAssetFinance(conn,date);assert.equal(simplified.exactAnchor?.cashBank,3000000);assert.equal(simplified.exactAnchor?.legacy,false);assert.equal(simplified.report,null);assert.equal(simplified.tiktokEstimate,'2500000');
  const [stored]=await conn.query<RowDataPacket[]>('SELECT balances_json FROM balance_sheet_snapshots WHERE snapshot_date=?',[date]);const saved=typeof stored[0].balances_json==='string'?JSON.parse(stored[0].balances_json):stored[0].balances_json;assert.equal(saved.capital,9000000);
  const earlier=await loadAssetFinance(conn,'2001-02-28');assert.equal(earlier.report,null);assert.equal(earlier.totals.bookValue,'16000000');
  await assert.rejects(conn.execute('UPDATE fixed_assets SET cost=0 WHERE id=?',[id]),{code:'ER_CHECK_CONSTRAINT_VIOLATED'});
  await conn.rollback();const after=await loadAssetFinance(conn,date);assert.equal(after.assets.length,0);assert.equal(after.balance,null);
  console.log('PASS: MySQL temporary-table fixtures, as-of asset totals, disposal, future acquisition exclusion, exact snapshot balances, independent TikTok estimate, constraints and rollback.');
 }finally{await conn.rollback();for(const table of created.reverse())await conn.query('DROP TEMPORARY TABLE IF EXISTS `'+table+'`');conn.release()}
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Asset DB test failed');process.exitCode=1}).finally(()=>getPool().end());

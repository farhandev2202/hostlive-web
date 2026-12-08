import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {getPool,type RowDataPacket} from '../lib/db';
import {loadCashbook,cashPosition,syncAssetPayment,loadPosition} from '../lib/cashbook-db';
import {balanceJson} from '../lib/asset-finance-db';
async function main(){
 if(process.env.NODE_ENV==='production'||!['localhost','127.0.0.1','::1'].includes(process.env.DB_HOST||'127.0.0.1')||process.env.DB_NAME!=='hostlive')throw Error('Local hostlive only.');
 const conn=await getPool().getConnection(),created:string[]=[];
 const date='2001-06-30',id=randomUUID();
 const definitions={
 balance_sheet_snapshots:'snapshot_date CHAR(10) PRIMARY KEY,balances_json JSON,created_at BIGINT,updated_at BIGINT',
 affiliate_withdrawals:'id CHAR(36),received_date CHAR(10),amount BIGINT,fee BIGINT,reference_no VARCHAR(120),status VARCHAR(20)',
 operating_expenses:'id CHAR(36),expense_date CHAR(10),amount BIGINT,description VARCHAR(300)',
 cashbook_entries:'id CHAR(36) PRIMARY KEY,entry_date CHAR(10),kind VARCHAR(32),amount BIGINT,description VARCHAR(300),asset_id CHAR(36) NULL UNIQUE,created_at BIGINT,updated_at BIGINT'
 };
 try{
  const [db]=await conn.query<RowDataPacket[]>('SELECT DATABASE() AS db');assert.equal(db[0].db,'hostlive');
  for(const [table,ddl] of Object.entries(definitions)){
   await conn.query('CREATE TEMPORARY TABLE `'+table+'` ('+ddl+') ENGINE=InnoDB');created.push(table);
   const [r]=await conn.query<RowDataPacket[]>('SHOW CREATE TABLE `'+table+'`');assert.match(String(Object.values(r[0])[1]),/CREATE TEMPORARY TABLE/i);
  }
  await conn.beginTransaction();
  await conn.execute("INSERT INTO affiliate_withdrawals VALUES (?,?,1000000,10000,'ref1','received'),(?,?,2000000,0,'ref2','pending'),(?,?,500000,0,'ref3','received')",[randomUUID(),'2001-06-15',randomUUID(),'2001-06-15',randomUUID(),'2001-06-01']);
  await conn.execute("INSERT INTO operating_expenses VALUES (?,?,200000,'Listrik')",[randomUUID(),'2001-06-20']);
  await conn.execute("INSERT INTO cashbook_entries VALUES (?,?,'capital',300000,'Modal',NULL,1,1)",[randomUUID(),'2001-06-22']);
  await syncAssetPayment(conn,id,{name:'Laptop',cost:400000,acquiredDate:'2001-06-25'},true,1);
  await syncAssetPayment(conn,id,{name:'Laptop',cost:400000,acquiredDate:'2001-06-25'},true,2);
  const missing=await loadCashbook(conn,'2001-06-01',date);
  assert.equal(missing.estimated,'1190000');assert.equal(missing.anchor,null);assert.equal((await loadPosition(conn,date,'2000000','400000')).position.netWorth,'3590000');assert.deepEqual(missing.totals,{incoming:'1790000',outgoing:'600000',net:'1190000'});assert.equal(missing.movements.length,5);
  const b={date:'2001-06-01',cash:100000,bank:900000,tiktok:0,receivables:0,otherCurrent:0,otherNonCurrent:0,shortDebt:0,longDebt:0,capital:1000000,retained:0,note:''};
  await conn.execute('INSERT INTO balance_sheet_snapshots VALUES(?,?,1,1)',[b.date,balanceJson(b)]);
  const report=await loadCashbook(conn,'2001-06-01',date);assert.equal(report.estimated,'1690000');assert.equal(report.anchor?.amount,'1000000');
  await syncAssetPayment(conn,id,{name:'Laptop',cost:500000,acquiredDate:'2001-06-25'},true,3);
  assert.equal((await cashPosition(conn,date)).estimated,'1590000');
  await syncAssetPayment(conn,id,{name:'Laptop',cost:500000,acquiredDate:'2001-06-25'},false,4);
  assert.equal((await cashPosition(conn,date)).estimated,'2090000');
  const simple={date:'2001-06-20',cashBank:1800000,debt:500000,otherAssets:100000,note:'Confirmed'};
  await conn.execute('INSERT INTO balance_sheet_snapshots VALUES(?,?,2,2)',[simple.date,JSON.stringify({position:simple})]);
  await conn.execute("INSERT INTO cashbook_entries VALUES (?,?,'loan',200000,'Loan',NULL,1,1),(?,?,'repayment',100000,'Repay',NULL,1,1)",[randomUUID(),'2001-06-21',randomUUID(),'2001-06-22']);
  const pos=await loadPosition(conn,date,'2000000','400000');
  assert.equal(pos.base?.legacy,false);assert.equal(pos.base?.date,simple.date);
  assert.equal(pos.position.cashBank,'2200000');assert.equal(pos.position.debt,'600000');
  assert.equal(pos.position.totalAssets,'4700000');assert.equal(pos.position.netWorth,'4100000');
  assert.equal((await loadPosition(conn,'2001-06-20','2000000','400000')).position.cashBank,'1800000');
  assert.equal((await loadPosition(conn,'2001-06-20','2000000','400000')).position.debt,'500000');
  assert.equal((await loadPosition(conn,date,null,'400000')).position.netWorth,null);
  await conn.rollback();assert.equal((await loadCashbook(conn,'2001-06-01',date)).movements.length,0);
  console.log('PASS: real MySQL cashbook union, net withdrawal, pending exclusion, expense, opening anchor, idempotent asset payment, update/remove and rollback.');
 }finally{await conn.rollback();for(const table of created.reverse())await conn.query('DROP TEMPORARY TABLE IF EXISTS `'+table+'`');conn.release()}
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Cashbook DB test failed');process.exitCode=1}).finally(()=>getPool().end());

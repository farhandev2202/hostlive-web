import assert from 'node:assert/strict';
import { calculateProfit, parseExpense, parseCategoryName, financeRange } from '../lib/operating-finance';
const base={paid:'10000000',pending:'3000000',expenses:'2500000',withdrawalGross:'6000000',withdrawalFees:'10000'};
assert.equal(calculateProfit(base).netProfit,'7490000');
assert.equal(calculateProfit(base).withdrawalNet,'5990000');
assert.equal(calculateProfit({...base,withdrawalGross:'9000000',pending:'10000000'}).netProfit,'7490000');
assert.equal(calculateProfit({...base,paid:'0'}).netProfit,'-2510000');
assert.equal(calculateProfit({...base,paid:'9007199254740993000',expenses:'1',withdrawalFees:'1'}).netProfit,'9007199254740992998');
assert.deepEqual(financeRange('2024-02','2026-12-07'),{from:'2024-02-01',to:'2024-02-29'});
assert.deepEqual(financeRange('2026-12','2026-12-07'),{from:'2026-12-01',to:'2026-12-07'});
assert.equal(financeRange('2027-01','2026-12-07'),null);
assert.equal(parseCategoryName('  Gaji   Host '),'Gaji Host');
assert.equal(parseCategoryName(' '),null);
const expense={categoryId:'12345678-1234-1234-1234-123456789abc',date:'2026-12-06',description:'Internet',amount:150000};
assert.deepEqual(parseExpense(expense,'2026-12-07'),{ok:true,value:expense});
for(const invalid of [{amount:0},{amount:-1},{amount:2.5},{amount:'150000'},{amount:1e12+1},{date:'2026-02-30'},{date:'2026-12-08'},{categoryId:'bad'},{description:''},{description:'a'.repeat(301)}])
  assert.equal(parseExpense({...expense,...invalid},'2026-12-07').ok,false);
console.log('PASS: expense validation, period boundaries, exact profit, pending and withdrawal exclusions.');

import assert from 'node:assert/strict';
import { parseSupplier, parseSample, isSupplierId, sampleValue } from '../lib/supplier-types';

const id = '12345678-1234-1234-1234-123456789abc';
assert.equal(isSupplierId(id),true);
assert.equal(isSupplierId('invalid'),false);
assert.deepEqual(parseSupplier({name:' Toko A ',address:' Bandung '}),{ok:true,value:{name:'Toko A',address:'Bandung'}});
for (const invalid of [{name:'',address:'A'},{name:'A',address:''},{name:'x'.repeat(121),address:'A'},{name:'A',address:'x'.repeat(501)},{name:1,address:'A'}])
  assert.equal(parseSupplier(invalid).ok,false);
const sample = {supplierId:id,product:'Lampu',quantity:2,unitPrice:25000,receivedDate:'2026-12-06',note:' ',ownership:'owned',dueDate:null,returnedDate:null,rentalFee:null,terms:''};
assert.deepEqual(parseSample(sample,'2026-12-07'),{ok:true,value:{...sample,note:''}});
for (const invalid of [{supplierId:'bad'},{product:''},{quantity:0},{quantity:1.5},{quantity:'2'},{quantity:1000001},{unitPrice:-1},{unitPrice:1.5},{unitPrice:'25000'},{unitPrice:1000000001},{receivedDate:'2026-02-30'},{receivedDate:'2026-12-08'},{note:'x'.repeat(501)}])
  assert.equal(parseSample({...sample,...invalid},'2026-12-07').ok,false);
assert.equal(parseSample({...sample,unitPrice:0},'2026-12-07').ok,true);
assert.equal(parseSample({...sample,unitPrice:null},'2026-12-07').ok,true);
assert.equal(sampleValue(2,25000),BigInt(50000));
assert.equal(sampleValue(3,0),BigInt(0));
assert.equal(sampleValue(3,null),null);
assert.equal(sampleValue(1000000,1000000000),BigInt('1000000000000000'));
assert.equal(sampleValue(0,100),null);
assert.equal(parseSample({...sample,ownership:undefined},'2026-12-07').ok,false);
assert.equal(parseSample({...sample,ownership:'unknown'},'2026-12-07').ok,false);
assert.equal(parseSample({...sample,ownership:'owned',rentalFee:500},'2026-12-07').ok,false);
const rented={...sample,ownership:'rented',dueDate:'2026-12-20',returnedDate:null,rentalFee:50000,terms:'Dikembalikan sesuai kontrak'};
assert.ok(parseSample(rented,'2026-12-07').ok);
assert.equal(parseSample({...rented,dueDate:'2026-12-01'},'2026-12-07').ok,false);
assert.equal(parseSample({...rented,returnedDate:'2026-12-08'},'2026-12-07').ok,false);
assert.equal(parseSample({...rented,terms:''},'2026-12-07').ok,false);
console.log('PASS: supplier/sample validation and exact rupiah calculations.');

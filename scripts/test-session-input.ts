import assert from 'node:assert/strict';
import { parseCount, hasManualSalesMetrics } from '../lib/validate';

for (const [input,expected] of [[0,0],[15,15],['1.500',1500],['1.000.000',1000000],[' 123 ',123],['1 234',1234],['1_234',1234]] as const)
  assert.equal(parseCount(input),expected);
for (const input of [1.5,'1.5','12 34',[12],true,{},-1,'-1','1,5','1e3',Infinity,'1.00.000',1000000000001])
  assert.equal(parseCount(input),null,JSON.stringify(input));
console.log('PASS: strict non-negative integer viewers and Indonesian thousands grouping.');

assert.equal(hasManualSalesMetrics({viewers:10,note:'ok'}),false);
for (const key of ['gmv','commission','closings']) for (const value of [0,100,null,'']) assert.equal(hasManualSalesMetrics({viewers:10,[key]:value}),true);
console.log('PASS: manual sales fields are rejected even if zero or null.');

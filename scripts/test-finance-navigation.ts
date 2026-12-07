import assert from 'node:assert/strict';
import { commissionViews, financeSection } from '../lib/finance-navigation';

assert.equal(financeSection('overview'), 'overview');
assert.equal(financeSection('withdrawals'), 'withdrawals');
assert.deepEqual(commissionViews.map(view => view.id), ['orders', 'paid', 'pending', 'backlog', 'review', 'live', 'video', 'showcase']);
for (const view of commissionViews) assert.equal(financeSection(view.id), 'orders');
console.log('PASS: three finance sections, all commission views preserved.');

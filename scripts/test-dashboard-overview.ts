import assert from 'node:assert/strict';
import { dailySalesPoints } from '../features/dashboard/overview';

const rows = [{ date: '2026-12-01', gmv: 120 }, { date: '2026-12-03', gmv: 80 }];
const partial = dailySalesPoints(rows, '2026-12', '2026-12-05');
assert.equal(partial.length, 5);
assert.equal(partial[1].value, 0);
assert.equal(partial[2].detail, '2026-12-03');
assert.equal(partial.reduce((sum, p) => sum + p.value, 0), 200);
assert.deepEqual(dailySalesPoints([], '2026-12', '2026-12-05'), []);
assert.deepEqual(dailySalesPoints(rows, '2027-01', '2026-12-05'), []);
assert.equal(dailySalesPoints([{ date: '2024-02-29', gmv: 1 }], '2024-02', '2026-12-05').length, 29);
console.log('PASS: daily points, partial month, missing days, empty data, future and leap month.');

import assert from 'node:assert/strict';
import { importStep, canCommitImport } from '../lib/import-workflow';

assert.equal(importStep({ preview: false, completed: false, busy: false }), 1);
assert.equal(importStep({ preview: false, completed: false, busy: true }), 1);
assert.equal(importStep({ preview: true, completed: false, busy: true }), 2);
assert.equal(importStep({ preview: false, completed: true, busy: false }), 3);
const ready = { hasFile: true, hasDestination: true, hasPreview: true, financeRows: 10, hasLockedSession: false, busy: false };
assert.equal(canCommitImport(ready), true);
for (const changes of [{ hasFile: false }, { hasDestination: false }, { hasPreview: false }, { financeRows: 0 }, { hasLockedSession: true }, { busy: true }]) {
  assert.equal(canCommitImport({ ...ready, ...changes }), false);
}
console.log('PASS: import steps and safe commit conditions.');

// node src/push.check.ts
import assert from 'node:assert';
import { branchNameError, pushArgs } from './push.ts';

assert.deepEqual(pushArgs('feat/a', { kind: 'pick', remoteBranch: 'origin/develop' }, 'origin'), ['push', 'origin', 'feat/a:develop']);
assert.deepEqual(pushArgs('feat/a', { kind: 'pick', remoteBranch: 'upstream/rel/1.0' }, 'origin'), ['push', 'upstream', 'feat/a:rel/1.0']);
assert.deepEqual(pushArgs('feat/a', { kind: 'same' }, 'origin'), ['push', '-u', 'origin', 'feat/a']);
assert.deepEqual(pushArgs('feat/a', { kind: 'other', name: ' feat/b ' }, 'origin'), ['push', '-u', 'origin', 'feat/a:feat/b']);

for (const ok of ['feature/TEC-1300', '57.4.6_대법원(base57.4.4)', 'a-b']) assert.equal(branchNameError(ok), '', ok);
for (const bad of ['', '  ', 'a b', 'a..b', '-x', '+x', '/x', 'x/', 'x.', 'a//b', 'x.lock', 'a/.b', 'a:b', 'a~1', 'a^', 'a?', 'a*', 'a[b', 'a\\b', 'a@{b'])
  assert.notEqual(branchNameError(bad), '', bad);
console.log('push ok');

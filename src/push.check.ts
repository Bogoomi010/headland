// node src/push.check.ts
import assert from 'node:assert';
import { branchNameError, pushArgs } from './push.ts';

assert.deepEqual(pushArgs('feat/a', { kind: 'pick', remoteBranch: 'origin/develop' }, 'origin'), ['push', 'origin', 'feat/a:develop']);
assert.deepEqual(pushArgs('feat/a', { kind: 'pick', remoteBranch: 'upstream/rel/1.0' }, 'origin'), ['push', 'upstream', 'feat/a:rel/1.0']);
assert.deepEqual(pushArgs('feat/a', { kind: 'same' }, 'origin'), ['push', '-u', 'origin', 'feat/a']);
assert.deepEqual(pushArgs('feat/a', { kind: 'other', name: ' feat/b ' }, 'origin'), ['push', '-u', 'origin', 'feat/a:feat/b']);

for (const ok of ['feature/TEC-1300', '57.4.6_대법원(base57.4.4)', 'a-b']) assert.equal(branchNameError(ok), '', ok);
// tag 와 이름이 같은 branch: 양쪽을 refs/heads/ 로
assert.deepEqual(pushArgs('v1', { kind: 'same' }, 'origin', ['v1']), ['push', '-u', 'origin', 'refs/heads/v1:refs/heads/v1']);
assert.deepEqual(pushArgs('v1', { kind: 'pick', remoteBranch: 'up/v1' }, 'origin', ['v1']), ['push', 'up', 'refs/heads/v1:refs/heads/v1']);
assert.deepEqual(pushArgs('feat', { kind: 'other', name: 'v1' }, 'origin', ['v1']), ['push', '-u', 'origin', 'refs/heads/feat:refs/heads/v1']);
assert.deepEqual(pushArgs('feat', { kind: 'same' }, 'origin', ['v1']), ['push', '-u', 'origin', 'feat']);
for (const bad of ['', '  ', 'a b', 'a..b', '-x', '+x', '/x', 'x/', 'x.', 'a//b', 'x.lock', 'a/.b', 'a:b', 'a~1', 'a^', 'a?', 'a*', 'a[b', 'a\\b', 'a@{b', 'HEAD', '@', 'x.lock/y'])
  assert.notEqual(branchNameError(bad), '', bad);
assert.match(branchNameError('v2.0 beta'), /빈칸/);
for (const [v, taken, bad] of [['Main', ['main'], true], ['main/x', ['main'], true], ['feature', ['feature/a'], true], ['feature/b', ['feature/a'], false], ['main2', ['main'], false]] as const)
  assert.equal(!!branchNameError(v, [...taken]), bad, v);
console.log('push ok');

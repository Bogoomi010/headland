// node src/push.check.ts
import assert from 'node:assert';
import { knowRemotes, splitRemote, cloneUrl, branchNameError, fitCase, pushArgs, strayUpstream } from './push.ts';

assert.deepEqual(pushArgs('feat/a', { kind: 'pick', remoteBranch: 'origin/develop' }, 'origin'), ['push', 'origin', 'feat/a:develop']);
assert.deepEqual(pushArgs('feat/a', { kind: 'pick', remoteBranch: 'upstream/rel/1.0' }, 'origin'), ['push', 'upstream', 'feat/a:rel/1.0']);
assert.deepEqual(pushArgs('feat/a', { kind: 'same' }, 'origin'), ['push', '-u', 'origin', 'refs/heads/feat/a:refs/heads/feat/a']); // 대상을 적어야 push.default=upstream 에서도 같은 이름으로
assert.deepEqual(pushArgs('feat/a', { kind: 'other', name: ' feat/b ' }, 'origin'), ['push', '-u', 'origin', 'feat/a:feat/b']);

for (const ok of ['feature/TEC-1300', '57.4.6_대법원(base57.4.4)', 'a-b', 'console', 'com10', "q'q"]) assert.equal(branchNameError(ok), '', ok);
// tag 와 이름이 같은 branch: 양쪽을 refs/heads/ 로
assert.deepEqual(pushArgs('v1', { kind: 'same' }, 'origin', ['v1']), ['push', '-u', 'origin', 'refs/heads/v1:refs/heads/v1']);
assert.deepEqual(pushArgs('v1', { kind: 'pick', remoteBranch: 'up/v1' }, 'origin', ['v1']), ['push', 'up', 'refs/heads/v1:refs/heads/v1']);
assert.deepEqual(pushArgs('feat', { kind: 'other', name: 'v1' }, 'origin', ['v1']), ['push', '-u', 'origin', 'refs/heads/feat:refs/heads/v1']);
assert.deepEqual(pushArgs('feat', { kind: 'same' }, 'origin', ['v1']), ['push', '-u', 'origin', 'refs/heads/feat:refs/heads/feat']);
for (const bad of ['', '  ', 'a b', 'a..b', '-x', '+x', '/x', 'x/', 'x.', 'a//b', 'x.lock', 'a/.b', 'a:b', 'a~1', 'a^', 'a?', 'a*', 'a[b', 'a\\b', 'a@{b', 'HEAD', '@', 'x.lock/y', 'a"b', 'a|b', 'a<b', 'a./b', 'con', 'f/NUL', 'aux.txt', 'com1'])
  assert.notEqual(branchNameError(bad), '', bad);
assert.match(branchNameError('v2.0 beta'), /빈칸/);
for (const [v, taken, bad] of [['Main', ['main'], true], ['main/x', ['main'], true], ['feature', ['feature/a'], true], ['feature/b', ['feature/a'], false], ['main2', ['main'], false]] as const)
  assert.equal(!!branchNameError(v, [...taken]), bad, v);
for (const [v, taken, want] of [
  ['Feature/new', ['main', 'feature/one'], 'feature/new'],
  ['Feature/UI/x', ['feature/ui/a'], 'feature/ui/x'],
  ['Feature/New/x', ['feature/one'], 'feature/New/x'],
  ['Feature/x', ['feature/a', 'Feature/b'], 'Feature/x'], // 그대로인 것이 있으면 그대로
  ['Main', ['main2/a'], 'Main'],
  ['fix/x', ['main'], 'fix/x'],
] as [string, string[], string][]) assert.equal(fitCase(v, taken), want, v);
// 추적하는 원격 branch 가 따로 집이 있는 branch 의 것
assert.ok(strayUpstream('feat', 'origin/main', ['feat', 'main']) && strayUpstream('feat', 'origin/main', ['feat']) && strayUpstream('feat', 'origin/dev', ['feat', 'dev']));
assert.ok(!strayUpstream('main', 'origin/main', ['main']) && !strayUpstream('feat', 'origin/feat-server', ['feat', 'main']) && !strayUpstream('feat', '', ['main']));
// 붙여 넣은 clone 명령에서 주소만
assert.deepEqual(['https://h/a.git', 'git clone https://h/a.git', 'git clone https://h/a.git dir', 'git clone "C:/a b/c.git" d', '"C:/a b"', 'C:/a b', 'git clone -b dev https://h/a.git'].map(cloneUrl),
  ['https://h/a.git', 'https://h/a.git', 'https://h/a.git', 'C:/a b/c.git', 'C:/a b', 'C:/a b', '-b dev https://h/a.git']);
// 이름에 '/' 가 든 원격: 원격 이름을 알아야 나눌 수 있음
knowRemotes(['origin', 'team/fork']);
assert.deepEqual(['origin/feature/x', 'team/fork/feature/x', 'team/x'].map(splitRemote), [{ remote: 'origin', branch: 'feature/x' }, { remote: 'team/fork', branch: 'feature/x' }, { remote: 'team', branch: 'x' }]);
console.log('push ok');

// node src/spread.check.ts
import assert from 'node:assert';
import { blobOf, branchRefs, groupByBlob, pool, whereIs, type Hit } from './spread.ts';

const locals = [{ name: 'a', upstream: 'origin/a' }, { name: 'b', upstream: '' }, { name: 'c', upstream: '' }, { name: 'd', upstream: '' }];
const refs = branchRefs(locals, ['origin/a', 'origin/z']);
// 추적 중인 원격 branch(origin/a)는 빠지고, 모두 보기면 들어감
assert.deepEqual(refs.map((r) => r.ref), ['refs/heads/a', 'refs/heads/b', 'refs/heads/c', 'refs/heads/d', 'refs/remotes/origin/z']);
assert.equal(branchRefs(locals, ['origin/a', 'origin/z'], true).length, 6);

const same: Hit = { hash: 's1', subject: 'fix', time: 2, same: true };
const moved: Hit = { hash: 'm1', subject: 'fix', time: 1, same: false };
const rows = whereIs(refs, new Set(['refs/heads/a']), [same, moved], [new Set(['refs/heads/b', 'refs/heads/c']), new Set(['refs/heads/c', 'refs/remotes/origin/z'])]);
// 들어 있음, 같은 변경, 옮겼지만 다름, 없음 순서. 두 commit 에 다 걸리는 branch(c)는 내용이 같은 쪽
assert.deepEqual(rows.map((r) => [r.name, r.where.kind]), [['a', 'has'], ['b', 'same'], ['c', 'same'], ['origin/z', 'moved'], ['d', 'none']]);

assert.equal(blobOf('100644 blob 922caac0b91c\tcore.txt\n'), '922caac0b91c');
assert.equal(blobOf('040000 tree 922caac0b91c\tsrc\n'), '');
assert.equal(blobOf(''), '');
assert.equal(blobOf(null), '');

const g = groupByBlob([{ ref: refs[0], blob: 'x' }, { ref: refs[1], blob: '' }, { ref: refs[2], blob: 'y' }, { ref: refs[3], blob: 'y' }, { ref: refs[4], blob: '' }]);
// 많은 묶음이 앞, 파일이 없는 묶음은 수가 많아도 맨 뒤
assert.deepEqual(g.map((x) => [x.blob, x.refs.map((r) => r.name).join()]), [['y', 'c,d'], ['x', 'a'], ['', 'b,origin/z']]);

let live = 0, peak = 0;
const seen: number[] = [];
await pool([1, 2, 3, 4, 5], 2, async (x) => { live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 5)); seen.push(x); live--; });
assert.equal(peak, 2);
assert.deepEqual(seen.sort(), [1, 2, 3, 4, 5]);
console.log('spread.check OK');

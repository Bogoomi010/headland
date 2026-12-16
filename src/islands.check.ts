import assert from 'node:assert';
import { claim, defaultRef, freshTiles, layLabels, mergeLinks, parseCommits, parseRefs, place, pushed, tileIndex, twins, type Island } from './islands.ts';
import { cellKey } from './territory.ts';

// refs: origin/HEAD 는 빼고, 로컬과 원격을 구분
const refs = parseRefs([
  'refs/heads/main\tc5', 'refs/heads/feat\tf2', 'refs/heads/idle\tc3', 'refs/heads/far\tzz',
  'refs/remotes/origin/HEAD\tc5', 'refs/remotes/origin/main\tc6', 'refs/remotes/origin/feat\tf2', '',
].join('\n'));
assert.deepEqual(refs.map((r) => [r.name, r.local]), [['main', true], ['feat', true], ['idle', true], ['far', true], ['origin/main', false], ['origin/feat', false]]);

// 기록: c1 - c2 - c3 - c4 - c5 - c6(origin/main 만 앞섬),  c2 - f1 - f2(feat). m 은 merge commit(첫 부모만 따름)
const log = [['c6', 'c5'], ['c5', 'c4 f1'], ['c4', 'c3'], ['c3', 'c2'], ['c2', 'c1'], ['c1', ''], ['f2', 'f1'], ['f1', 'c2']]
  .map(([h, p], i) => [h, p, 100 - i, 'kim', 'subject ' + h].join('\x1f')).join('\n');
const commits = parseCommits(log);
assert.equal(commits.get('c5')!.parent, 'c4');
assert.equal(commits.get('c1')!.parent, null);

const { islands, flags } = claim(refs, commits);
// 줄기가 가장 긴 로컬 branch(main, 5개)가 본섬. origin/main 은 main 보다 먼저 차지하지 않아, 앞선 c6 만 다리로 이어진 섬이 됨.
// feat 은 c2(순번 1)에서 갈라진 섬, origin/feat 은 그 깃발(줄기가 길어 idle 보다 먼저), idle 은 본섬 위의 깃발. 불러온 범위 밖을 가리키는 far 는 빠짐
assert.deepEqual(islands, [
  { name: 'main', local: true, parent: -1, fork: 0, commits: ['c1', 'c2', 'c3', 'c4', 'c5'] },
  { name: 'origin/main', local: false, parent: 0, fork: 4, commits: ['c6'] },
  { name: 'feat', local: true, parent: 0, fork: 1, commits: ['f1', 'f2'] },
]);
assert.deepEqual(flags, [
  { name: 'origin/feat', local: false, island: 2, index: 1 },
  { name: 'idle', local: true, island: 0, index: 2 },
]);
// 로컬 짝이 없는 원격 branch 는 줄기 길이대로 차지
assert.equal(claim(parseRefs('refs/heads/idle\tc3\nrefs/remotes/origin/main\tc6'), commits).islands[0].name, 'origin/main');
// 길이가 같으면 로컬 branch 가 섬을 가짐
assert.equal(claim(parseRefs('refs/remotes/origin/x\tc3\nrefs/heads/x\tc3'), commits).islands[0].name, 'x');

// 기본 branch 를 먼저 주면 줄기가 짧아도 본섬이 되고, 그보다 앞선 commit 은 다리로 이어진 섬이 됨
const led = claim(refs, commits, ['main']);
assert.deepEqual(led.islands.map((x) => [x.name, x.parent, x.fork, x.commits.length]), [['main', -1, 0, 5], ['origin/main', 0, 4, 1], ['feat', 0, 1, 2]]);
assert.equal(defaultRef('refs/heads/main\tc5\t\nrefs/remotes/origin/HEAD\tc5\torigin/main\nrefs/remotes/origin/main\tc5\t'), 'origin/main');
assert.equal(defaultRef('refs/heads/main\tc5\t'), null);

// 배치: commit 마다 칸 하나, 겹침 없음, 다른 섬끼리 맞닿지 않음, 다시 해도 같은 지도
const mk = (n: number, parent: number, fork: number): Island => ({ name: 'b' + n, local: true, parent, fork, commits: Array.from({ length: n }, (_, k) => `${n}-${k}`) });
const many = [mk(300, -1, 0), mk(40, 0, 250), mk(12, 0, 10), mk(5, 1, 30), mk(1, 0, 299), mk(1, 0, 299), mk(7, -1, 0)];
const { cells, owner } = place(many);
many.forEach((isl, i) => assert.equal(cells[i].length, isl.commits.length));
assert.equal(owner.size, many.reduce((s, x) => s + x.commits.length, 0));
for (const [k, i] of owner) {
  const [q, r] = k.split(',').map(Number);
  for (const [a, b] of [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]]) { const o = owner.get(cellKey([q + a, r + b])); assert.ok(o === undefined || o === i, `섬 ${i} 와 ${o} 가 맞닿음`); }
}
assert.deepEqual(place(many).cells, cells);
// 오래된 commit 이 가운데: 첫 칸(씨앗)에서 마지막 칸까지가 중간 칸까지보다 멀다
const far = (c: number[]) => Math.hypot(c[0] - cells[0][0][0] + (c[1] - cells[0][0][1]) / 2, (c[1] - cells[0][0][1]) * 0.866);
assert.ok(far(cells[0][299]) > far(cells[0][30]));

// merge 의 나머지 부모
assert.deepEqual(commits.get('c5')!.merged, ['f1']);
assert.deepEqual(commits.get('c4')!.merged, []);
// push 된 commit: 원격 branch(origin/main c6, origin/feat f2)에서 모든 부모를 따라 닿는 것. 원격이 없으면 null
assert.equal(pushed(refs, commits)!.size, 8);
const onlyMain = pushed(parseRefs('refs/heads/feat\tf2\nrefs/remotes/origin/main\tc4'), commits)!;
assert.deepEqual([...onlyMain].sort(), ['c1', 'c2', 'c3', 'c4']);
assert.equal(pushed(parseRefs('refs/heads/main\tc5'), commits), null);
// 같은 변경: 작성자, 시각, 제목이 같고 hash 가 다른 commit. merge commit 은 뺌
const tw = twins(parseCommits([['a1', 'p', 50, 'kim', 'fix'], ['b1', 'q', 50, 'kim', 'fix'], ['b2', 'q', 51, 'kim', 'fix'], ['m1', 'p q', 50, 'kim', 'fix']].map((x) => x.join('\x1f')).join('\n')));
assert.deepEqual([...tw], [['a1', ['b1']], ['b1', ['a1']]]);

// 칸 자리, merge 선(다른 섬에서 들어온 것만), 솟아오르는 칸(처음엔 없음, 섬이 바뀐 commit 만, 한도를 넘으면 비움)
const where = tileIndex(islands);
assert.deepEqual(where.get('f2'), [2, 1]);
assert.deepEqual(mergeLinks(commits, where), [['f1', 'c5']]);
const first = freshTiles(islands, null, 10);
assert.equal(first.fresh.size, 0);
const moved = new Map(first.names).set('f1', 'old').set('f2', 'old');
moved.delete('c6');
assert.deepEqual([...freshTiles(islands, moved, 10).fresh], [['c6', 0], ['f1', 1], ['f2', 2]]);
assert.equal(freshTiles(islands, moved, 2).fresh.size, 0);

// 이름표: 보이는 범위(view) 안에 다 들어가는 첫 후보 자리를 씀. 고른 섬 먼저, 그다음 큰 섬부터.
// 겹치면 다음 후보, 맞는 후보가 없으면 뺌. first 가 아니면 다른 섬의 칸을 덮는 자리도 못 씀. 범위 밖 섬은 다루지 않음
const box = (x: number, y: number) => ({ x, y, w: 10, h: 4 });
const view = { x: 0, y: 0, w: 100, h: 100 };
const one = (x: number, y: number, ...cands: [number, number][]) => ({ box: box(x, y), cands: cands.map(([a, b]) => box(a, b)) });
const lay = (...args: Parameters<typeof layLabels>) => [...layLabels(...args)].map(([i, b]) => [i, b.x, b.y]).sort((p, q) => p[0] - q[0]);
assert.deepEqual(lay([one(0, 10, [0, 5]), one(5, 12, [5, 7]), one(20, 10, [20, 5]), one(8, 11, [8, 6])], [50, 10, 5, 30], [1], view), [[1, 5, 7], [2, 20, 5]]);
assert.deepEqual(lay([one(0, 10, [0, -2], [0, 20])], [5], [], view), [[0, 0, 20]]); // 위가 잘리면 아래
assert.deepEqual(lay([one(0, 10, [0, -2], [95, 20])], [5], [0], view), []); // first 도 범위 밖이면 못 씀
assert.deepEqual(lay([one(0, 10, [0, 5], [40, 5]), one(30, 10, [30, 5])], [5, 9], [], view, [{ x: 3, y: 7, i: 1 }]), [[0, 40, 5], [1, 30, 5]]);
assert.deepEqual(lay([one(0, 10, [0, 5]), one(30, 10, [30, 5])], [5, 9], [0], view, [{ x: 3, y: 7, i: 1 }]), [[0, 0, 5], [1, 30, 5]]);
assert.deepEqual(lay([one(0, 10, [0, 5])], [5], [], view, [{ x: 12, y: 7, i: 1 }], 3), []);
assert.deepEqual(lay([one(200, 10, [50, 5]), one(40, 10, [50, 5])], [99, 1], [], view), [[1, 50, 5]]); // 범위 밖 섬은 자리를 막지 않음

console.log('islands ok');

import assert from 'node:assert';
import { foundOn, LONE, loneHead, carry, flights, heirs, into, reached, seenOf, narrow, trimSea, rootsOf, lens, cellKey, claim, claimHere, defaultRef, edgeMoves, mainOf, shade, readSizes, freshTiles, labelCands, layLabels, keptSeeds, mergeLinks, parseCommits, parseRefs, place, pushed, pushedNow, renamed, seedAll, seedOf, pathOf, seasOf, stickEnd, parseTags, lookFrom, lookText, LOOK, qAt, qDir, qLen, seaSpans, hullSpans, laySeaNames, portAt, tileIndex, twins, ringsOf, pieces, apart, NEIGHBORS, jitter, cellRef, tipOf, type Cell, type Island, type ICommit } from './islands.ts';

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
// join: 갈라진 main(l1)과 origin/main(c6). 원격 commit 은 갈라진 자리 다음에, 로컬에만 있는 l1 이 바깥. origin/main 은 c6 칸의 깃발. 끄면 지금처럼 두 섬
{
  const div = parseCommits(log + '\n' + ['l1', 'c5', 50, 'kim', 'subject l1'].join('\x1f')), rs = parseRefs('refs/heads/main\tl1\nrefs/remotes/origin/main\tc6');
  const j = claim(rs, div, [], undefined, undefined, true);
  assert.deepEqual(j.islands.map((x) => [x.name, x.commits]), [['main', ['c1', 'c2', 'c3', 'c4', 'f1', 'c5', 'c6', 'l1']]]); // f1 = feat 이 없어 c5 를 받은 main 의 땅
  assert.deepEqual(j.flags.map((f) => [f.name, f.island, f.index]), [['origin/main', 0, 6]]);
  assert.deepEqual(claim(rs, div).islands.map((x) => x.name), ['main', 'origin/main']);
}
// join 의 경우들 (main m1-m2-m3). ^n = 로컬 branch 끝의 순번이 섬의 마지막이 아닐 때 (HEAD, 마지막 commit 은 그 칸)
{
  const G = (...more: string[][]) => parseCommits([['m1', ''], ['m2', 'm1'], ['m3', 'm2'], ...more].map(([h, p], i) => [h, p, i, 'kim', h].join('\x1f')).join('\n'));
  const R = (...l: string[]) => parseRefs(['refs/heads/main\tm3', 'refs/remotes/origin/main\tm3', ...l].join('\n'));
  const see = (got: ReturnType<typeof claim>) => [...got.islands.map((x) => `${x.name}:${x.commits.join('')}<${x.parent}.${x.fork}${x.tip === undefined ? '' : '^' + x.tip}`), ...got.flags.map((f) => `${f.name}@${f.island}.${f.index}`)];
  const run = (h: Map<string, ICommit>, join: boolean, ...l: string[]) => see(claim(R(...l), h, ['main', 'origin/main'], undefined, undefined, join));
  // J1 원격만 앞섬: 원격 commit 이 로컬 끝 다음(바깥), origin/x 는 그 끝 칸의 깃발, 로컬 끝은 a2(^1). 끄면 따로 섬
  const j1 = G(['a1', 'm2'], ['a2', 'a1'], ['b1', 'a2'], ['b2', 'b1']), j1r = ['refs/heads/x\ta2', 'refs/remotes/origin/x\tb2'];
  assert.deepEqual(run(j1, true, ...j1r), ['main:m1m2m3<-1.0', 'x:a1a2b1b2<0.1^1', 'origin/main@0.2', 'origin/x@1.3']);
  assert.deepEqual(run(j1, false, ...j1r), ['main:m1m2m3<-1.0', 'x:a1a2<0.1', 'origin/x:b1b2<1.1', 'origin/main@0.2']);
  // J2 로컬만 앞섬: 켜도 같음
  const j2 = G(['a1', 'm2'], ['a2', 'a1'], ['a3', 'a2']), j2r = ['refs/heads/x\ta3', 'refs/remotes/origin/x\ta2'];
  assert.deepEqual(run(j2, true, ...j2r), run(j2, false, ...j2r));
  // J3 갈라짐: 원격 commit 이 갈라진 a1 다음, 로컬에만 있는 l1 이 가장 바깥 (로컬 끝 = 마지막이라 ^ 없음)
  const j3 = G(['a1', 'm2'], ['l1', 'a1'], ['b1', 'a1']);
  assert.deepEqual(run(j3, true, 'refs/heads/x\tl1', 'refs/remotes/origin/x\tb1'), ['main:m1m2m3<-1.0', 'x:a1b1l1<0.1', 'origin/main@0.2', 'origin/x@1.1']);
  // J4 로컬 짝이 없는 원격 branch: 그대로 섬
  assert.deepEqual(run(j1, true, 'refs/remotes/origin/y\tb2'), run(j1, false, 'refs/remotes/origin/y\tb2'));
  // J5 로컬 x 가 본섬 위의 깃발(자기 commit 없음)이고 원격이 앞섬: 넣을 섬이 없어 원격 섬 그대로
  const j5 = G(['b1', 'm2'], ['b2', 'b1']), j5r = ['refs/heads/x\tm2', 'refs/remotes/origin/x\tb2'];
  assert.deepEqual(run(j5, true, ...j5r), ['main:m1m2m3<-1.0', 'origin/x:b1b2<0.1', 'origin/main@0.2', 'x@0.1']);
  assert.deepEqual(run(j5, true, ...j5r), run(j5, false, ...j5r));
  // J7 원격 둘이 서로 다른 commit 으로 앞섬: 둘 다 a1 다음에 구간째 (나중 것이 안쪽), 깃발은 각자 끝 칸. upstream 이 origin 위에 이어지면 그 뒤에
  const j7 = G(['a1', 'm2'], ['o1', 'a1'], ['o2', 'o1'], ['u1', 'a1']);
  assert.deepEqual(run(j7, true, 'refs/heads/x\ta1', 'refs/remotes/origin/x\to2', 'refs/remotes/upstream/x\tu1'), ['main:m1m2m3<-1.0', 'x:a1u1o1o2<0.1^0', 'origin/main@0.2', 'origin/x@1.3', 'upstream/x@1.1']);
  const j7b = G(['a1', 'm2'], ['o1', 'a1'], ['o2', 'o1'], ['u1', 'o2']);
  assert.deepEqual(run(j7b, true, 'refs/heads/x\ta1', 'refs/remotes/origin/x\to2', 'refs/remotes/upstream/x\tu1'), ['main:m1m2m3<-1.0', 'x:a1o1o2u1<0.1^0', 'origin/main@0.2', 'origin/x@1.2', 'upstream/x@1.3']);
  // J8 원격이 갈라진 자리가 로컬 섬 밖 (로컬 x 를 m3 위로 rebase, origin/x 는 옛 m2 위): 넣으면 섬의 다리가 원격 쪽 m2 에서 나와
  // 로컬 x 가 m2 에서 갈라진 것처럼 보이므로 넣지 않음 (끈 것과 같음)
  const j8 = G(['a1', 'm2'], ['a2', 'a1'], ['r1', 'm3'], ['r2', 'r1']), j8r = ['refs/heads/x\tr2', 'refs/remotes/origin/x\ta2'];
  assert.deepEqual(run(j8, true, ...j8r), ['main:m1m2m3<-1.0', 'x:r1r2<0.2', 'origin/x:a1a2<0.1', 'origin/main@0.2']);
  assert.deepEqual(run(j8, true, ...j8r), run(j8, false, ...j8r));
  // J9 본섬(main)이 대상: main 의 섬에 원격 commit 이 붙고(^2), 거기서 갈라진 섬의 자리(fork)는 그대로
  const j9 = G(['n1', 'm3'], ['n2', 'n1'], ['f1', 'm2']), j9r = parseRefs('refs/heads/main\tm3\nrefs/remotes/origin/main\tn2\nrefs/heads/f\tf1');
  assert.deepEqual(see(claim(j9r, j9, ['main', 'origin/main'], undefined, undefined, true)), ['main:m1m2m3n1n2<-1.0^2', 'f:f1<0.1', 'origin/main@0.4']);
  // 칸의 branch: 로컬 섬에 들어온 원격에만 있는 commit 은 그 구간 끝의 원격 깃발, 나머지는 섬. 로컬 끝은 tipOf
  const got = claim(R('refs/heads/x\ta1', 'refs/remotes/origin/x\to2', 'refs/remotes/upstream/x\tu1'), j7, ['main', 'origin/main'], undefined, undefined, true);
  const near = reached(R('refs/heads/x\ta1'), j7, true)!, x = got.islands[1];
  assert.deepEqual(x.commits.map((_, k) => cellRef(got.islands, got.flags, near, 1, k).name), ['x', 'upstream/x', 'origin/x', 'origin/x']);
  assert.equal(cellRef(got.islands, got.flags, near, 0, 2).name, 'main');
  assert.equal(tipOf(x), 'a1');
  assert.equal(tipOf(got.islands[0]), 'm3');
}
// 지워진 branch 에서 merge 로 들어온 commit 은 받은 섬의 땅, 들여온 merge commit 바로 앞. rows = [commit, 부모들] (오래된 순)
{
  const G = (...rows: [string, string][]) => rows.map(([h, p], i) => [h, p, i, 'kim', h].join('\x1f'));
  const see = (raw: string[], refs: string, first = ['main'], join = false) => {
    const h = parseCommits(raw.join('\n')), got = claim(parseRefs(refs), h, first, undefined, undefined, join);
    assert.equal(tileIndex(got.islands).size, h.size, '주인 없는 commit');
    assert.equal(got.islands.reduce((n, x) => n + x.commits.length, 0), h.size, '두 섬에 든 commit');
    return got.islands.map((x) => `${x.name}:${x.commits.join(' ')}<${x.parent}.${x.fork}${x.tip === undefined ? '' : '^' + x.tip}`);
  };
  // x(x1 x2)는 y(y1)를 merge(x3)한 뒤 main 에 merge(m3). x, y 를 지우면 모두 main 의 m3 앞에, x 가 남아 있으면 x 의 섬에 (y1 은 x 가 받은 것)
  const a = G(['m1', ''], ['x1', 'm1'], ['y1', 'x1'], ['x2', 'x1'], ['x3', 'x2 y1'], ['m2', 'm1'], ['m3', 'm2 x3'], ['m4', 'm3']);
  assert.deepEqual(see(a, 'refs/heads/main\tm4'), ['main:m1 m2 x1 x2 y1 x3 m3 m4<-1.0']);
  assert.deepEqual(see(a, 'refs/heads/main\tm4\nrefs/heads/x\tx3'), ['main:m1 m2 m3 m4<-1.0', 'x:x1 x2 y1 x3<0.0']);
  // x 가 dev 에 먼저(d1), main 에 나중에(m3) merge: 먼저 들여온 dev 의 섬에. 읽은 순서를 뒤집어도 같음
  const b = G(['m1', ''], ['x1', 'm1'], ['d0', 'm1'], ['d1', 'd0 x1'], ['m2', 'm1'], ['m3', 'm2 x1']), br = 'refs/heads/main\tm3\nrefs/heads/dev\td1';
  assert.deepEqual(see(b, br), ['main:m1 m2 m3<-1.0', 'dev:d0 x1 d1<0.0']);
  assert.deepEqual(see([...b].reverse(), br), see(b, br));
  // 시각이 거꾸로여도(dev 의 merge 를 이어받은 main 의 merge 가 더 옛 시각) 부모인 merge 가 먼저 들여온 것. dev 의 뿌리가 그 merge 라 x1 은 뿌리 뒤에 (끝은 ^0)
  const c = ['m1\x1f\x1f9', 'x1\x1fm1\x1f8', 'd1\x1fm1 x1\x1f7', 'm2\x1fm1\x1f2', 'm3\x1fm2 d1\x1f1', 'm4\x1fm3 x1\x1f0'].map((l) => l + '\x1fkim\x1fs');
  assert.deepEqual(see(c, 'refs/heads/main\tm4\nrefs/heads/dev\td1'), ['main:m1 m2 m3 m4<-1.0', 'dev:d1 x1<0.0^0']);
  // join 으로 로컬 섬에 들어온 원격 merge 의 것도 그 섬에
  const j = G(['m1', ''], ['x1', 'm1'], ['m2', 'm1 x1']);
  assert.deepEqual(see(j, 'refs/heads/main\tm1\nrefs/remotes/origin/main\tm2', ['main', 'origin/main'], true), ['main:m1 x1 m2<-1.0^0']);
}
// 로컬 짝이 없는 원격 branch 는 줄기 길이대로 차지
assert.equal(claim(parseRefs('refs/heads/idle\tc3\nrefs/remotes/origin/main\tc6'), commits).islands[0].name, 'origin/main');
// 동료가 내 branch 위에 쌓아 push 한 원격 branch 는 앞선 commit 만 제 섬으로 가짐: 내 섬은 뿌리를 기억함. 내 branch 를 원격에서 fast-forward 로 합친 것이면 원격 branch 의 기억이 길어 내 섬이 깃발이 됨
{
  const rs = parseRefs('refs/heads/shop\tc3\t\torigin/shop\nrefs/remotes/origin/shop\tc3\nrefs/remotes/origin/coupon\tc6');
  const as = (m: Record<string, string>) => claim(rs, commits, [], (r) => m[r.name]).islands.map((x) => [x.name, x.commits[0]]);
  assert.deepEqual(as({ shop: 'c1' }), [['shop', 'c1'], ['origin/coupon', 'c4']]);
  assert.deepEqual(as({ shop: 'c1', 'origin/coupon': 'c4' }), [['shop', 'c1'], ['origin/coupon', 'c4']]);
  assert.deepEqual(as({ shop: 'c3', 'origin/coupon': 'c1' }), [['origin/coupon', 'c1']]);
}
// 로컬에 없는 원격 branch 의 중간에서 갈라 만든 branch 는 push 해도 제 commit 만 가짐. 갈라 만들 때 붙은 upstream(origin/rel)은 공개된 것으로 치지 않음
for (const [fork, up] of [['r3', 'origin/fix'], ['r9', 'origin/rel']]) {
  const row = (h: string, p: string, i: number) => [h, p, i, 'kim', h].join('\x1f');
  const hist = parseCommits([...Array.from({ length: 9 }, (_, i) => row(`r${i + 1}`, i ? `r${i}` : '', i)), row('f1', fork, 10), row('f2', 'f1', 11)].join('\n'));
  assert.deepEqual(claim(parseRefs(`refs/heads/fix\tf2\t\t${up}\nrefs/remotes/origin/rel\tr9`), hist).islands.map((x) => [x.name, x.commits.length]), [['origin/rel', 9], ['fix', 2]]);
}
// 길이가 같으면 로컬 branch 가 섬을 가짐
assert.equal(claim(parseRefs('refs/remotes/origin/x\tc3\nrefs/heads/x\tc3'), commits).islands[0].name, 'x');

// 기본 branch 를 먼저 주면 줄기가 짧아도 본섬이 되고, 그보다 앞선 commit 은 다리로 이어진 섬이 됨
const led = claim(refs, commits, ['main']);
assert.deepEqual(led.islands.map((x) => [x.name, x.parent, x.fork, x.commits.length]), [['main', -1, 0, 5], ['origin/main', 0, 4, 1], ['feat', 0, 1, 2]]);
// 본섬과 함께 쓰는 기록 (VM 에서 본 두 경우와 옛 branch 함정). m1..m40 위에 main 은 m41, cA 는 a1 (줄기 길이 같음),
// release/2.0 은 m30 에서 r1..r5, old 는 m5 에 멈춘 branch. 4번째 칸이 있으면 upstream 추적
{
  const rows: [string, string][] = [];
  for (let k = 1; k <= 41; k++) rows.push(['m' + k, k > 1 ? 'm' + (k - 1) : '']);
  rows.push(['a1', 'm40']);
  for (let k = 1; k <= 5; k++) rows.push(['r' + k, k > 1 ? 'r' + (k - 1) : 'm30']);
  const hist = parseCommits(rows.map(([h, p], i) => [h, p, i, 'kim', h].join('\x1f')).join('\n'));
  const R = (...l: string[]) => parseRefs(l.join('\n'));
  const tiles = (rs: ReturnType<typeof parseRefs>, first: string[] = []) => claim(rs, hist, first).islands.map((x) => [x.name, x.commits.length]);
  assert.deepEqual(R('refs/heads/main\tm41\t\torigin/main', 'refs/heads/x\tm1\t\t').map((r) => r.tracked), [true, false]);
  // 1) cA 를 main 에서 갈라 만듦: 줄기 길이가 같고 이름은 cA 가 앞서지만, upstream 을 추적하는 main 이 기록을 가짐
  const caseA = R('refs/heads/cA\ta1\t\t', 'refs/heads/main\tm41\t\torigin/main', 'refs/remotes/origin/main\tm41\t\t');
  assert.deepEqual(tiles(caseA), [['main', 41], ['cA', 1]]);
  assert.deepEqual(mainOf(caseA, hist, null, 'cA', null), { first: ['main'], keep: 'main' }); // 처음 고를 때 추적하지 않는 현재 branch 보다 추적하는 branch
  assert.deepEqual(mainOf(caseA, hist, null, 'main', null), { first: ['main'], keep: 'main' });
  // 2) release/2.0 을 checkout 한 채 다시 켬: 기억해 둔 본섬(main)이 그대로 기록을 가짐. 기억한 branch 가 없어지면 새로 고름
  const caseR = R('refs/heads/main\tm41\t\torigin/main', 'refs/heads/release/2.0\tr5\t\torigin/release/2.0');
  const kept = mainOf(caseR, hist, null, 'release/2.0', 'main');
  assert.deepEqual(kept, { first: ['main'], keep: 'main' });
  assert.deepEqual(tiles(caseR, kept.first), [['main', 41], ['release/2.0', 5]]);
  assert.deepEqual(mainOf(caseR, hist, null, 'release/2.0', 'gone').keep, 'main');
  const caseD = R('refs/heads/dev\tm41\t\torigin/dev', 'refs/heads/release/2.0\tr5\t\torigin/release/2.0');
  assert.deepEqual(mainOf(caseD, hist, null, 'release/2.0', 'gone').keep, 'release/2.0'); // 둘 다 추적하면 현재 branch
  // 원격이 없는 저장소를 작업 branch 에서 처음 열어도 main 이 제 기록을 가진 섬이 됨
  const local = R('refs/heads/main\tm30\t\t', 'refs/heads/x\tr5\t\t');
  assert.deepEqual(tiles(local, mainOf(local, hist, null, 'x', null).first), [['main', 30], ['x', 5]]);
  assert.deepEqual(mainOf(R('refs/heads/main\tm41\t\torigin/main', 'refs/heads/release/2.0\tr5\t\t'), hist, null, 'release/2.0', null).keep, 'main');
  // 원격 기본 branch 가 있으면 그것이 먼저 (기억하지 않음)
  assert.deepEqual(mainOf(caseR, hist, 'origin/main', 'release/2.0', null), { first: ['main', 'origin/main'], keep: null });
  // HEAD 분리: 추적하는 branch 가 있으면 그것, 없으면 아무것도 고르지 않음
  assert.deepEqual(mainOf(caseD, hist, null, '', null).keep, 'dev');
  assert.deepEqual(mainOf(R('refs/heads/dev\tm41\t\t'), hist, null, '', null), { first: [], keep: null });
  // 3) 함정: m5 에 멈춘 old 는 main 의 처음 기록을 차지하지 않고 main 섬의 깃발. old 만 추적해도 본섬으로 고르지 않음
  const trap = R('refs/heads/main\tm41\t\torigin/main', 'refs/heads/old\tm5\t\torigin/old');
  assert.deepEqual(tiles(trap), [['main', 41]]);
  assert.deepEqual(claim(trap, hist).flags.map((f) => [f.name, f.island, f.index]), [['old', 0, 4]]);
  const trapU = R('refs/heads/main\tm41\t\t', 'refs/heads/old\tm5\t\torigin/old');
  const pick = mainOf(trapU, hist, null, 'main', null);
  assert.deepEqual(pick, { first: ['main'], keep: 'main' });
  assert.deepEqual(tiles(trapU, pick.first), [['main', 41]]);
}
// 섬의 뿌리 기억(kept): main 위 s1..s3 에서 x(x1, x2)와 y(y1, y2)가 갈라짐. 함께 쓰는 s1..s3 은 지난번 주인이 그대로 가짐
{
  const H = parseCommits([['m1', ''], ['m2', 'm1'], ['m3', 'm2'], ['s1', 'm3'], ['s2', 's1'], ['s3', 's2'], ['x1', 's3'], ['x2', 'x1'], ['y1', 's3'], ['y2', 'y1'], ['y3', 'y2']].map(([h, p], i) => [h, p, i, 'kim', h].join('\x1f')).join('\n'));
  const R = (...l: string[]) => parseRefs(['refs/heads/main\tm3', ...l].join('\n'));
  const see = (got: ReturnType<typeof claim>) => [...got.islands.map((x) => `${x.name}:${x.commits.join('')}<${x.parent}.${x.fork}`), ...got.flags.map((f) => `${f.name}@${f.island}`)];
  const run = (branch: string, m: Record<string, string>, ...l: string[]) => see(claimHere(R(...l), H, ['main'], branch, (r) => m[r.name]));
  const xy = ['refs/heads/x\tx2', 'refs/heads/y\ty2'];
  // 분리된 HEAD 에서 만든 commit(y3)은 따로 섬으로, branch 에서 닿는 HEAD 는 섬을 만들지 않음
  assert.equal(loneHead(R(...xy), H, 'y1'), null);
  assert.equal(loneHead(R(...xy), H, 'none'), null);
  assert.deepEqual(see(claimHere([...R(...xy), loneHead(R(...xy), H, 'y3')!], H, ['main'], '')), ['main:m1m2m3<-1.0', 'x:s1s2s3x1x2<0.2', 'y:y1y2<1.2', `${LONE}:y3<2.1`]);
  // 분리된 HEAD 가 뿌리를 기억하고 있어도(그 자리에 만든 y 의 뿌리) y 의 기록은 y 의 것
  assert.deepEqual(run('', { y: 'y1', [LONE]: 'y1' }, ...xy, `refs/heads/${LONE}\ty3`).slice(2), ['y:y1y2<1.2', `${LONE}:y3<2.1`]);
  // 읽는 범위 밖의 오래된 현재 branch (따로 읽어 더한 o1, 부모 o0 은 목록에 없음)도 다리 없는 섬으로 나옴
  const O = new Map([...parseCommits('o1\x1fo0\x1f0\x1fkim\x1fo1'), ...H]);
  assert.deepEqual(see(claimHere(R('refs/heads/o\to1', 'refs/remotes/origin/o\to1'), O, ['main'], 'o')).sort(), ['main:m1m2m3<-1.0', 'o:o1<-1.0', 'origin/o@1']);
  assert.deepEqual(run('y', {}, ...xy), ['main:m1m2m3<-1.0', 'x:s1s2s3x1x2<0.2', 'y:y1y2<1.2']); // 기억이 없으면 줄기 길이, 이름 순
  assert.deepEqual(run('x', { x: 'x1', y: 's1' }, ...xy), ['main:m1m2m3<-1.0', 'y:s1s2s3y1y2<0.2', 'x:x1x2<1.2']); // 현재 branch 가 아니라 기억대로
  // checkout -b z (x 와 같은 끝): 깃발이 될 현재 branch 가 먼저 차지하고 x 가 깃발
  assert.deepEqual(run('z', { x: 's1', y: 'y1' }, ...xy, 'refs/heads/z\tx2'), ['main:m1m2m3<-1.0', 'z:s1s2s3x1x2<0.2', 'y:y1y2<1.2', 'x@1']);
  // 다른 섬 위에 놓인 섬(y)에서 checkout -b z: z 는 y 의 섬만 넘겨받고 그 아래 x 의 섬은 그대로
  assert.deepEqual(run('z', { x: 's1', y: 'y1' }, ...xy, 'refs/heads/z\ty2'), ['main:m1m2m3<-1.0', 'x:s1s2s3x1x2<0.2', 'z:y1y2<1.2', 'y@2']);
  // x 보다 뒤처진 w (끝이 x 의 줄기 위)는 기억이 있어도 깃발. 현재 branch 면 x 의 섬을 w 의 끝에서 나눠 가짐 (다른 branch 로 가면 다시 깃발)
  assert.deepEqual(run('', { x: 's1', w: 's1' }, 'refs/heads/x\tx2', 'refs/heads/w\tx1'), ['main:m1m2m3<-1.0', 'x:s1s2s3x1x2<0.2', 'w@1']);
  assert.deepEqual(run('w', { x: 's1' }, 'refs/heads/x\tx2', 'refs/heads/w\tx1'), ['main:m1m2m3<-1.0', 'w:s1s2s3x1<0.2', 'x:x2<1.3']);
  assert.deepEqual(run('x', { x: 'x2', w: 's1' }, 'refs/heads/x\tx2', 'refs/heads/w\tx1'), ['main:m1m2m3<-1.0', 'x:s1s2s3x1x2<0.2', 'w@1']);
  // 그렇게 나눠 가진 뒤 다시 읽어도 그대로: w 의 끝 아래에서 갈라진 y 가 뿌리 아래 기록(s1..s3)을 가져가 w 가 x1 하나만 남지 않음
  assert.deepEqual(run('w', { w: 's1', x: 'x2', y: 'y1' }, 'refs/heads/x\tx2', 'refs/heads/y\ty3', 'refs/heads/w\tx1'), ['main:m1m2m3<-1.0', 'w:s1s2s3x1<0.2', 'y:y1y2y3<1.2', 'x:x2<1.3']);
  // x 가 지워지면 y 가 뿌리 아래 주인 없는 s1..s3 을 이어 차지
  assert.deepEqual(run('', { y: 'y1' }, 'refs/heads/y\ty2'), ['main:m1m2m3<-1.0', 'y:s1s2s3y1y2<0.2']);
  // y 의 뿌리 아래 s1..s3 은 순서가 앞선 x 가 먼저 차지 (기억 없는 x)
  assert.deepEqual(run('', { y: 'y1' }, ...xy), ['main:m1m2m3<-1.0', 'x:s1s2s3x1x2<0.2', 'y:y1y2<1.2']);
  // 섬 순서는 이름 순(e, zd)이지만 e 가 zd 에서 갈라져 나왔으므로 zd 가 앞 (부모 섬 먼저)
  assert.deepEqual(run('', { zd: 's1', e: 'x1' }, 'refs/heads/zd\ty2', 'refs/heads/e\tx2'), ['main:m1m2m3<-1.0', 'zd:s1s2s3y1y2<0.2', 'e:x1x2<1.2']);
  // y 를 d 에 fast-forward merge: 끝에서 뿌리까지 긴 d 가 모두 갖고 y 는 깃발
  assert.deepEqual(run('', { d: 's1', y: 'y1' }, 'refs/heads/d\ty2', 'refs/heads/y\ty2'), ['main:m1m2m3<-1.0', 'd:s1s2s3y1y2<0.2', 'y@1']);
  // 원격에만 있던 origin/y 를 따라가는 로컬 y 를 만들면 (checkout 하지 않아도) 땅은 로컬 y 것
  assert.deepEqual(run('', { 'origin/y': 's1' }, 'refs/remotes/origin/y\ty2', 'refs/heads/y\ty2'), ['main:m1m2m3<-1.0', 'y:s1s2s3y1y2<0.2', 'origin/y@1']);
}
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
// 섬 간격: 섬마다 모양 그대로 옮기고, 겹치거나 맞닿지 않고, 첫 섬은 제자리, 씨앗끼리 더 멀어짐. 1 배는 그대로.
// odd: 그냥 k 배 칸으로 옮기면 씨앗에서 먼 두 칸(바다 한 칸 사이)이 맞닿는 배치 → 더 멀리 밀려야 함
{
  const check = (from: Cell[][], k: number) => {
    const wide = apart(from, k), seen = new Map<string, number>();
    assert.deepEqual(wide[0], from[0]);
    wide.forEach((g, i) => g.forEach((c, j) => { assert.deepEqual([c[0] - from[i][j][0], c[1] - from[i][j][1]], [g[0][0] - from[i][0][0], g[0][1] - from[i][0][1]]); seen.set(cellKey(c), i); }));
    assert.equal(seen.size, from.flat().length);
    for (const [key, i] of seen) { const [q, r] = key.split(',').map(Number); for (const d of NEIGHBORS) { const o = seen.get(cellKey([q + d[0], r + d[1]])); assert.ok(o === undefined || o === i, `${k} 배에서 섬 ${i} 와 ${o} 가 맞닿음`); } }
    for (let i = 1; i < from.length; i++) assert.ok(Math.hypot(wide[i][0][0], wide[i][0][1]) >= Math.hypot(from[i][0][0], from[i][0][1]));
  };
  assert.equal(apart(cells, 1), cells);
  for (const k of [1.1, 1.5, 2.5]) check(cells, k);
  check([[[0, 0]], [[-8, -8], [-5, -5]], [[-8, -3], [-7, -5]]], 1.05);
}
// 오래된 commit 이 가운데: 첫 칸(씨앗)에서 마지막 칸까지가 중간 칸까지보다 멀다
const far = (c: number[]) => Math.hypot(c[0] - cells[0][0][0] + (c[1] - cells[0][0][1]) / 2, (c[1] - cells[0][0][1]) * 0.866);
assert.ok(far(cells[0][299]) > far(cells[0][30]));

// 섬 모양: 커져도 있던 칸은 그대로(첫 섬, 자리를 옮기지 않은 새 섬), 호수 없음, 정육각형이 아님, 이름마다 다름, 작은 섬은 뭉쳐 있음
const hd = (a: number[], b: number[]) => (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[0] + a[1] - b[0] - b[1])) / 2;
const solo = (name: string, n: number) => place([{ name, local: true, parent: -1, fork: 0, commits: Array.from({ length: n }, (_, k) => 'c' + k) }]).cells[0];
assert.deepEqual(solo('main', 301).slice(0, 300), solo('main', 300));
const grown = place([...many.slice(0, 2), { ...many[2], commits: [...many[2].commits, 'extra'] }]).cells;
assert.deepEqual(grown[2].slice(0, many[2].commits.length), place(many.slice(0, 3)).cells[2]);
const N6 = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const lakes = (c: number[][]) => {
  const own = new Set(c.map((k) => k + '')), qs = c.map((k) => k[0]), rs = c.map((k) => k[1]);
  const [q0, q1, r0, r1] = [Math.min(...qs) - 1, Math.max(...qs) + 1, Math.min(...rs) - 1, Math.max(...rs) + 1];
  const sea = new Set<string>(), todo = [[q0, r0]];
  for (let p = todo.pop(); p; p = todo.pop()) {
    const k = p + '';
    if (p[0] < q0 || p[0] > q1 || p[1] < r0 || p[1] > r1 || sea.has(k) || own.has(k)) continue;
    sea.add(k);
    for (const d of N6) todo.push([p[0] + d[0], p[1] + d[1]]);
  }
  return (q1 - q0 + 1) * (r1 - r0 + 1) - sea.size - own.size;
};
const xy = (k: number[]) => [Math.sqrt(3) * (k[0] + k[1] / 2), 1.5 * k[1]];
const coastRatio = (c: number[][]) => {
  const own = new Set(c.map((k) => k + '')), p = c.map(xy);
  const cx = p.reduce((s, v) => s + v[0], 0) / p.length, cy = p.reduce((s, v) => s + v[1], 0) / p.length;
  const far = c.filter((k) => N6.some((d) => !own.has([k[0] + d[0], k[1] + d[1]] + ''))).map(xy).map(([x, y]) => Math.hypot(x - cx, y - cy));
  return Math.max(...far) / Math.min(...far); // 정육각형 섬은 1.15
};
for (const name of ['main', 'feature/login', 'develop', 'fix/a', 'release/1.2']) {
  for (const n of [60, 300, 2000]) assert.equal(lakes(solo(name, n)), 0, `${name} ${n} 칸 섬에 호수`);
  assert.ok(coastRatio(solo(name, 300)) > 1.5, `${name} 섬이 정육각형에 가까움`);
  for (let n = 2; n <= 6; n++) { const c = solo(name, n); assert.ok(c.every((a) => c.every((b) => hd(a, b) <= 3)), `${name} ${n} 칸 섬이 가늘게 뻗음`); }
}
const shared = (a: string, b: string) => { const s = new Set(solo(a, 300).map((k) => k + '')); return solo(b, 300).filter((k) => s.has(k + '')).length / 300; };
assert.ok(shared('main', 'feature/login') < 0.9 && shared('develop', 'fix/a') < 0.9, '이름이 달라도 모양이 같음');
// 지난번 씨앗 칸을 주면 새 섬이 생기거나(앞 순서로 끼어도), 섬이 없어지거나, 본섬이 커져도 다른 섬은 제자리
const base = [mk(300, -1, 0), mk(40, 0, 250), mk(12, 0, 10), mk(5, 1, 30), mk(7, -1, 0), mk(20, 0, 150)];
const was = place(base).cells, wasOf = (x: Island) => was[base.findIndex((y) => y.name === x.name)];
const seedAt = (x: Island) => wasOf(x)?.[0];
const shift = (list: Island[], at: number, by: number) => list.map((x) => ({ ...x, parent: x.parent >= at ? x.parent + by : x.parent }));
const added = [base[0], { ...mk(30, 0, 280), name: 'new' }, ...shift(base.slice(1), 1, 1)];
place(added, seedAt).cells.forEach((c, i) => i !== 1 && assert.deepEqual(c, wasOf(added[i]), `새 섬 때문에 ${added[i].name} 이 옮김`));
const removed = shift(base.filter((_, i) => i !== 2), 3, -1);
place(removed, seedAt).cells.forEach((c, i) => assert.deepEqual(c, wasOf(removed[i]), `섬이 없어져 ${removed[i].name} 이 옮김`));
const bigger = [{ ...base[0], commits: [...base[0].commits, 'x'] }, ...base.slice(1)];
place(bigger, seedAt).cells.slice(1).forEach((c, i) => assert.deepEqual(c, was[i + 1], `본섬이 커져 ${base[i + 1].name} 이 옮김`));
// 부모 섬이 새로 생겨도(뒤처진 branch 가 섬의 아래쪽 기록을 넘겨받음) 위쪽만 남은 섬은 지난번 자리에 그대로
{
  const a = [mk(300, -1, 0), { ...mk(40, 0, 250), name: 'c' }], ca = place(a).cells;
  const b = [mk(300, -1, 0), { ...mk(12, 0, 250), name: 'p' }, { ...mk(28, 1, 11), name: 'c' }];
  assert.deepEqual(place(b, (x) => (x.name === 'c' ? ca[1][0] : undefined)).cells[2][0], ca[1][0], '새 부모 섬을 따라 옮김');
}
// 섬이 빽빽해도: 본섬의 가장 오래된 commit 이 3000개 밖으로 빠져 갈라진 칸 순번이 밀려도 제자리,
// 본섬이 크게 자라 몇 섬이 자리를 새로 찾은 뒤 그대로 다시 놓으면 모든 섬이 그대로
{
  const crowd = [mk(300, -1, 0), ...Array.from({ length: 30 }, (_, j) => ({ ...mk(6 + ((j * 7) % 23), 0, 20 + ((j * 37) % 270)), name: 'f' + j }))];
  const at = (l: Island[], c: Cell[][]) => { const m = new Map(l.map((x, i) => [x.name, c[i][0]])); return (x: Island) => m.get(x.name); };
  const c1 = place(crowd).cells;
  const slid = [{ ...crowd[0], commits: [...crowd[0].commits.slice(1), 'x'] }, ...crowd.slice(1).map((x) => ({ ...x, fork: x.fork - 1 }))];
  place(slid, at(crowd, c1)).cells.forEach((c, i) => i && assert.deepEqual(c[0], c1[i][0], `오래된 commit 이 빠져 ${crowd[i].name} 이 옮김`));
  const big = [{ ...crowd[0], commits: [...crowd[0].commits, ...Array.from({ length: 120 }, (_, k) => 'g' + k)] }, ...crowd.slice(1)];
  const c2 = place(big, at(crowd, c1)).cells;
  assert.deepEqual(place(big, at(big, c2)).cells, c2, '아무것도 바뀌지 않았는데 섬이 옮김');
  // 섬에 commit 이 하나 늘어 새 칸이 이웃 쪽으로 나도 그 섬과 이웃 모두 제자리, 있던 칸도 그대로
  for (let j = 1; j < crowd.length; j++) {
    const one = crowd.map((x, i) => (i === j ? { ...x, commits: [...x.commits, 'y'] } : x)), c3 = place(one, at(crowd, c1)).cells;
    c3.forEach((c, i) => assert.deepEqual(c[0], c1[i][0], `${crowd[j].name} 에 commit 이 늘어 ${crowd[i].name} 이 옮김`));
    assert.deepEqual(c3[j].slice(0, -1), c1[j], `${crowd[j].name} 의 칸이 옮김`);
  }
}
// 뒤처진 branch w 가 섬 x 의 아래쪽(뿌리 s1)을 넘겨받으면 w 가 x 의 자리를, 위쪽만 남은 x 는 이름으로 찾은 그 자리를 버림 (w 가 일그러져 밀려나도 x 가 차지하지 않게)
{
  const w: Island = { name: 'w', local: true, parent: 0, fork: 0, commits: ['s1', 's2'] }, x: Island = { name: 'x', local: true, parent: 1, fork: 1, commits: ['u1'] };
  const k = keptSeeds([['xtrue', 5, -3, null, 's1', 'u1'], ['x~', 5, -3, null, 's1']], [many[0], w, x], new Map());
  assert.deepEqual([k(w), k(x)], [[5, -3], undefined]);
  // 로컬 x 를 지워 origin/x 가 섬이 되거나 그 반대면 자리를 이어받지 않음 (제 해역으로 옮겨 감)
  const o: Island = { ...x, name: 'origin/x', local: false, commits: ['s1', 'u1'] }, old: Island = { ...x, commits: ['s1', 'u1'] };
  assert.equal(keptSeeds([['xtrue', 5, -3, null, 's1', 'u1'], ['x~', 5, -3, null, 's1']], [many[0], o], new Map([[o, old]]))(o), undefined);
}
// origin/x 를 따라가는 로컬 x 를 만들어도 기억된 자리(seedOf + '~')가 있으면 섬의 자리, 모양이 그대로.
// 기억이 없으면 원격 섬은 origin 해역(로컬 범위 밖)이라 자리가 다름
const as = (name: string, local: boolean, kept?: Cell) => place([many[0], { ...many[1], name, local }], kept && ((x) => (x.name === name ? kept : undefined))).cells[1];
const remote = as('origin/feature/x', false);
assert.notDeepEqual(remote[0], as('feature/x', true)[0]);
assert.deepEqual(as('feature/x', true, remote[0]), remote);
// 이름을 바꾼 섬은 옛 섬의 seed 를 이어받아 자리, 모양이 그대로. 이름이 남아 있거나 끝 commit 이 다르면 짝이 아님
const renames = base.map((x, i) => (i === 2 ? { ...x, name: 'b12-new' } : i === 5 ? { ...x, name: 'b20-new', commits: x.commits.slice(0, -1) } : x));
const ren = renamed(renames, base);
assert.deepEqual([...ren].map(([x, o]) => [x.name, o.name]), [['b12-new', 'b12']]);
seedAll(renames, ren, () => undefined);
assert.equal(seedOf(renames[2]), 'b12');
// checkout -b 로 섬을 넘겨받았던 exp2 (기억한 seed 'exp') 와 exp 가 갈라지면 앞 섬이 seed 를 갖고 뒤 섬은 제 이름(넘겨받은 것) 또는 살짝 바꾼 이름.
// 이름을 바꾼 b 와 원격 쌍둥이 origin/a 는 같은 seed 그대로
const split = (...names: string[]) => [...names.map((name, i) => ({ ...mk(9 - i, i - 1, 3), name })), { ...mk(3, 0, 4), name: 'b' }, { ...mk(1, 2, 2), name: 'origin/a', local: false }];
const seeds = (list: Island[]) => (seedAll(list, new Map(), (x) => ({ exp2: 'exp', b: 'a' })[x.name]), list.map(seedOf));
assert.deepEqual(seeds(split('exp', 'exp2')), ['exp', 'exp2', 'a', 'a']);
assert.deepEqual(seeds(split('exp2', 'exp')), ['exp', "exp'", 'a', 'a']);
assert.deepEqual(place(renames, (x) => seedAt(ren.get(x) ?? x)).cells[2], was[2]);
// 로컬 branch 의 이름만 바꾸면(원격은 옛 이름) 섬은 로컬 것 그대로: 바꾼 바로 다음 읽기도, 섬이 옛 이름의 seed 를 물려받은 그다음 읽기도. 로컬 branch 를 지우면 원격이 이어받음
{
  const cs = parseCommits(['a||1', 'b|a|2', 'm|b|3', 'o1|b|4', 'o2|o1|5'].map((l) => l.replace(/\|/g, '\x1f') + '\x1fk\x1fs').join('\n'));
  const main = { name: 'main', local: true, tip: 'm', tracked: true }, far = { name: 'origin/old', local: false, tip: 'o2' };
  const isle = (name: string): Island => ({ name, local: true, parent: 0, fork: 1, commits: ['o1', 'o2'] }), flag = [{ name: 'origin/old', local: false, island: 1, index: 1 }];
  const owner = (rows: Parameters<typeof rootsOf>[0], was: string, mine: string[]) => {
    const list = [main, ...mine.map((name) => ({ name, local: true, tip: 'o2', tracked: name === 'old' })), far];
    return claimHere(list, cs, ['main'], 'main', rootsOf(rows, [isle(was)], flag, list)).islands[1].name;
  };
  assert.equal(owner([['old~', 0, 0, null, 'o1'], ['oldtrue', 0, 0, null, 'o1', 'o2']], 'old', ['new']), 'new');
  assert.equal(owner([['old~', 0, 0, null, 'o1'], ['newtrue', 0, 0, 'old', 'o1', 'o2']], 'new', ['new']), 'new');
  assert.equal(owner([['old~', 0, 0, null, 'o1'], ['oldtrue', 0, 0, null, 'o1', 'o2']], 'old', []), 'origin/old');
}
// 해역 길: 원격은 [remote, 다음 마디], 로컬은 ['', 첫 마디], 마지막 마디(섬 이름)는 빼고 두 단계까지. 작은 해역은 그 마디의 섬이 둘 이상일 때만 (대소문자 구분 없이)
{
  const P = (name: string, local = false) => pathOf({ name, local });
  assert.deepEqual([P('origin/Debug/branch01'), P('origin/featrue/branch02'), P('origin/dev'), P('upstream/feature/sync'), P('feature/login', true), P('main', true), P('feature/ui/button', true), P('origin/a/b/c')],
    [['origin', 'Debug'], ['origin', 'featrue'], ['origin'], ['upstream', 'feature'], ['', 'feature'], [''], ['', 'feature'], ['origin', 'a']]);
  const L = (name: string) => ({ name, local: true }), R = (name: string) => ({ name, local: false });
  assert.deepEqual(seasOf([L('feature/a'), L('Feature/b'), L('release/1.0'), R('origin/hotfix/urgent'), R('origin/Debug/x'), R('origin/debug/y'), R('origin/featrue/z')]),
    [['', 'feature'], ['', 'Feature'], [''], ['origin'], ['origin', 'Debug'], ['origin', 'debug'], ['origin']]);
}
// 해역 배치: 큰 본섬의 서로 다른 곳에서 갈라져도 로컬 feature 섬(Feature 포함)은 한데 모이고 (씨앗 사이 가장 먼 거리가 해역 없는 이름일 때보다 뚜렷이 작음),
// 원격 섬은 모두 로컬 섬들이 차지한 범위 밖, 원격 안의 작은 해역(origin/debug)끼리 가까이. 로컬 부모가 원격 섬이어도 놓임 (부모 먼저)
{
  const g = (name: string, n: number, fork: number, local = true, parent = 0): Island => ({ ...mk(n, parent, fork), name, local });
  const team = [mk(200, -1, 0), g('feature/a', 8, 20), g('fix', 5, 40), g('feature/b', 12, 60), g('feature/c', 4, 90), g('spike', 9, 110), g('feature/d', 15, 130), g('feature/e', 6, 160), g('Feature/f', 10, 190),
    g('origin/feature/g', 5, 100, false), g('origin/debug/h', 7, 30, false), g('origin/debug/i', 6, 170, false), g('origin/dev', 12, 150, false), g('upstream/next', 9, 80, false), g('topic', 3, 4, true, 12)];
  const spread = (list: Island[]) => { const c = place(list).cells, s = list.flatMap((x, i) => (x.local && /^feature[/-]/i.test(x.name) ? [c[i][0]] : [])); return Math.max(...s.flatMap((a) => s.map((b) => hd(a, b)))); };
  const together = spread(team), apartNames = spread(team.map((x) => ({ ...x, name: x.local ? x.name.replace(/\//g, '-') : x.name })));
  assert.ok(together < apartNames * 0.7, `로컬 feature 해역이 모이지 않음 (${together}, 해역 없으면 ${apartNames})`);
  const c = place(team).cells, r = (cs: Cell[]) => cs.map((k) => Math.hypot(k[0] + k[1] / 2, k[1] * 0.866));
  const reach = Math.max(...team.flatMap((x, i) => (x.local && x.name !== 'topic' ? r(c[i]) : [])));
  team.forEach((x, i) => !x.local && assert.ok(Math.min(...r(c[i])) > reach, `${x.name} 가 로컬 섬 범위 안`));
  const debug = hd(c[10][0], c[11][0]), others = Math.min(hd(c[10][0], c[12][0]), hd(c[10][0], c[13][0]));
  assert.ok(debug <= others, `origin/debug 섬끼리 떨어짐 (${debug}, 다른 origin 섬까지 ${others})`);
  assert.equal(c[14].length, 3); // topic: 부모가 원격 섬 origin/dev
  team.forEach((_, i) => i && assert.ok(Math.min(...c[i].flatMap((a) => c[0].map((b) => hd(a, b)))) > 4, `${team[i].name} 가 본섬 여백 안`)); // 해역 배치도 본섬 여백을 지킴
  assert.deepEqual(place(team, (x) => c[team.indexOf(x)][0]).cells, c, '아무것도 바뀌지 않았는데 섬이 옮김');
}
// 원격 해역이 놓인 뒤 로컬 섬이 한쪽으로 늘어 로컬 범위가 해역보다 넓어져도, 그 해역의 새 원격 섬은 제 해역 옆 (가장 가까운 해역 섬과 해역 안 가장 가까운 두 섬 거리의 두 배 안)
{
  const g = (name: string, n: number, fork: number, local = true): Island => ({ name, local, parent: 0, fork, commits: Array.from({ length: n }, (_, k) => `${name}-${k}`) });
  const old = new Map<string, Cell>([['origin/a', [-11, -6]], ['origin/b', [-16, -1]], ['origin/c', [-16, -6]]]);
  const list = [{ ...g('main', 200, 0), parent: -1 }, ...Array.from({ length: 12 }, (_, j) => g('l' + j, 25, 140 + j * 3)), g('origin/a', 6, 50, false), g('origin/b', 8, 120, false), g('origin/c', 5, 180, false), g('origin/d', 6, 100, false)];
  const c = place(list, (x) => old.get(x.name)).cells, mates = [13, 14, 15];
  const pair = Math.min(...mates.flatMap((a) => mates.map((b) => (a === b ? Infinity : hd(c[a][0], c[b][0]))))), near = Math.min(...mates.map((m) => hd(c[16][0], c[m][0])));
  assert.ok(near <= pair * 2, `새 원격 섬이 제 해역에서 떨어짐 (${near}, 해역 안 ${pair})`);
}
// 원격 섬들이 놓인 뒤 하나씩 생기는 로컬 섬은 원격 해역의 띠(바다 3칸) 안에 놓이지 않음, 로컬 섬이 있는 쪽의 새 원격 섬도
{
  const g = (name: string, n: number, fork: number, local = true): Island => ({ name, local, parent: 0, fork, commits: Array.from({ length: n }, (_, k) => `${name}-${k}`) }), at = new Map<string, Cell>();
  const list = [{ ...g('main', 60, 0), parent: -1 }, ...Array.from({ length: 9 }, (_, j) => g(`origin/r${j}`, 3 + j, 6 * j + 5, false))];
  for (let k = 0; k <= 12; k++) {
    const c = place(list, (x) => at.get(x.name)).cells;
    list.forEach((x, i) => { at.set(x.name, c[i][0]); list.forEach((y, j) => x.local && !y.local && assert.ok(Math.min(...c[i].flatMap((a) => c[j].map((b) => hd(a, b)))) > 3, `${x.name} 가 ${y.name} 의 해역 안`)); });
    list.push(g(k % 4 ? `l${k}` : `origin/n${k}`, 2 + (k % 5), 59 - k * 2, !!(k % 4)));
  }
}
// 본섬 여백: 새로 놓으면 본섬이 아닌 모든 섬의 칸이 본섬 칸에서 4 칸 넘게 (바다 4 칸). 기억된 자리는 본섬과 바다 2 칸이면 제자리, 1 칸이면 새 자리로
{
  const gap0 = (c: Cell[][], i: number) => Math.min(...c[i].flatMap((a) => c[0].map((b) => hd(a, b))));
  cells.forEach((_, i) => i && assert.ok(gap0(cells, i) > 4, `섬 ${i} 가 본섬과 ${gap0(cells, i) - 1} 칸`));
  const at = (d: number): Cell => { let q = 0; while (Math.min(...cells[0].map((b) => hd([q, 0], b))) !== d) q++; return [q, 0]; };
  const near = [many[0], { ...mk(1, 0, 100), name: 'near' }], keep = (d: number) => place(near, (x) => (x.name === 'near' ? at(d) : undefined)).cells;
  assert.deepEqual(keep(3)[1][0], at(3), '본섬과 바다 2 칸인 섬이 옮김');
  assert.notDeepEqual(keep(2)[1][0], at(2), '본섬과 바다 1 칸인 섬이 그대로');
  assert.ok(gap0(keep(2), 1) > 4);
}
// 본섬이 아닌 큰 섬이 자라도(기본 branch 가 아닌 곳에 commit 이 쌓임) 곁의 작은 섬을 둘러싸지 않음: 두 칸 떨어진 12칸 중 큰 섬 땅이 절반 이하. 다시 놓아도 그대로
{
  const grown = [{ ...mk(56, -1, 0), name: 'topic/a' }, { ...mk(252, 0, 3), name: 'main' }, { ...mk(1, 1, 20), name: 's/b2' }], seeds: Record<string, Cell> = { 'topic/a': [0, 0], main: [0, 10], 's/b2': [-2, 15] };
  const g = place(grown, (x) => seeds[x.name]), round = g.cells[1].filter((c) => hd(c, g.cells[2][0]) === 2).length;
  assert.ok(round <= 6, `작은 섬이 큰 섬에 둘러싸임 (12칸 중 ${round})`);
  assert.deepEqual(g.cells[1][0], [0, 10], '큰 섬이 옮김');
  assert.deepEqual(place(grown, (x) => g.cells[grown.indexOf(x)][0]).cells, g.cells, '다시 놓으니 옮김');
}
// merge 선의 바다 구간(seaSpans): 섬마다 끝 칸에서 다른 섬들의 첫 칸으로 가는 굽은 선(제 섬, 받는 섬, 사이의 다른 섬을 지남) 모두에서
// (1) 그리는 구간 위의 점, (2) 배가 보이는 자리(길이 비율이 몸통 구간 안)의 몸통이 어느 섬의 칸에도 놓이지 않음. 그리고 지나는 다른 섬이 있으면 구간이 둘 이상으로 끊김
{
  const own = new Map(cells.flatMap((cs, i) => cs.map((c) => [cellKey(c), i] as const)));
  const xy = (c: Cell) => [Math.sqrt(3) * (c[0] + c[1] / 2), 1.5 * c[1]];
  const onLand = ([x, y]: number[]) => { const r = (2 / 3) * y, k = (x * Math.sqrt(3)) / 3 - y / 3, s = -k - r; let a = Math.round(k), b = Math.round(r); const c = Math.round(s); if (Math.abs(a - k) > Math.abs(b - r) && Math.abs(a - k) > Math.abs(c - s)) a = -b - c; else if (Math.abs(b - r) > Math.abs(c - s)) b = -a - c; return own.has(cellKey([a, b])); };
  let lines = 0, cut = 0;
  cells.forEach((from, i) => cells.forEach((to, j) => {
    if (i === j) return;
    const a = xy(from[from.length - 1]), b = xy(to[0]), q = [...a, (a[0] + b[0]) / 2 - (b[1] - a[1]) * 0.16, (a[1] + b[1]) / 2 + (b[0] - a[0]) * 0.16, ...b];
    const sea = seaSpans(q, own), L = qLen(q);
    lines++;
    if (sea.length > 1) cut++;
    for (const [t0, t1] of sea) for (let u = 0; u <= 64; u++) assert.ok(!onLand(qAt(q, t0 + ((t1 - t0) * u) / 64)), `섬 ${i} → ${j} 의 바다 구간이 칸 위`);
    // 배(몸통 반지름 0.9)가 보이는 구간(hullSpans)에서는 몸통 둘레 16 점도 칸 위가 아님
    const hull = hullSpans(q, 0.9, own), body = ([x, y]: number[]) => Array.from({ length: 17 }, (_, d) => d ? [x + 0.9 * Math.cos(d * Math.PI / 8), y + 0.9 * Math.sin(d * Math.PI / 8)] : [x, y]);
    for (let u = 0, len = 0, p = qAt(q, 0); u <= 400; u++) {
      const r = qAt(q, u / 400); len += Math.hypot(r[0] - p[0], r[1] - p[1]); p = r;
      if (hull.some((s) => len / L > s[2] + 0.002 && len / L < s[3] - 0.002)) assert.ok(!body(r).some(onLand), `섬 ${i} → ${j} 의 배 몸통이 칸 위에서 보임 ${(len / L).toFixed(4)} ${JSON.stringify(hull.map((s) => s.slice(2).map((v) => +v.toFixed(4))))} L=${L.toFixed(2)}`);
    }
    // 화물선이 나오는 자리와 머무는 자리(portAt)도 바다 위이고, 배가 보이는 구간 안 (정박이 출항보다 뒤)
    const ports = [false, true].map((last) => portAt(q, 0.9, last, own));
    for (const p of ports) if (p) assert.ok(!onLand(p) && sea.some((s) => p[2] >= s[2] && p[2] <= s[3]), `섬 ${i} → ${j} 의 배 자리가 칸 위 ${JSON.stringify(p)}`);
    if (ports[0] && ports[1]) assert.ok(ports[0][2] < ports[1][2], `섬 ${i} → ${j} 의 정박 자리가 출항보다 앞`);
  }));
  assert.ok(cut > 0 && lines > 20, `다른 섬을 지나는 선이 없음 (${cut}/${lines})`);
}
// 해역 이름 자리(laySeaNames): 앞 해역이 첫 후보를 가지면 같은 자리를 바란 다음 해역은 비켜 감, 칸을 덮는 후보는 건너뜀, 자리가 없으면 첫 후보
{
  const box = (x: number) => ({ x, y: 0, w: 10, h: 2 });
  assert.deepEqual(laySeaNames([[box(0)], [box(5), box(20)], [box(40), box(60)]], [{ x: 45, y: 1 }], 1), [0, 1, 1]);
  assert.deepEqual(laySeaNames([[box(0)], [box(0)]], [], 1), [0, 0]);
  assert.deepEqual(laySeaNames([[box(0), box(20)]], [{ x: 2, y: 1 }, { x: 6, y: 1 }, { x: 25, y: 1 }], 1), [1]); // 다 덮이면 가장 적게 덮는 자리
}
// 새 섬은 부모 섬과 바다 한 칸 이상, 너무 멀지 않게 (갈라진 방향에 땅이 있으면 옆 방향으로)
many.forEach((x, i) => {
  if (x.parent < 0) return;
  const gap = Math.min(...cells[i].flatMap((a) => cells[x.parent].map((b) => hd(a, b))));
  assert.ok(gap >= 2 && gap <= 6, `섬 ${i} 와 부모의 거리 ${gap}`);
});

// merge 의 나머지 부모
assert.deepEqual(commits.get('c5')!.merged, ['f1']);
assert.deepEqual(commits.get('c4')!.merged, []);
// push 된 commit: 원격 branch(origin/main c6, origin/feat f2)에서 모든 부모를 따라 닿는 것. 원격이 없으면 null
assert.equal(pushed(refs, commits)!.size, 8);
const onlyMain = pushed(parseRefs('refs/heads/feat\tf2\nrefs/remotes/origin/main\tc4'), commits)!;
assert.deepEqual([...onlyMain].sort(), ['c1', 'c2', 'c3', 'c4']);
assert.equal(pushed(parseRefs('refs/heads/main\tc5'), commits), null);
// 로컬 branch 에서 닿는 commit: origin/main 만 앞선 c6 은 빠짐 (c6 를 merge 해 오면 들어옴)
assert.deepEqual([...reached(refs, commits, true)!].sort(), ['c1', 'c2', 'c3', 'c4', 'c5', 'f1', 'f2']);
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
// 덮지 않아도 제 섬(0)보다 남의 섬(1)에 가까운 자리는 건너뜀: 그 섬의 이름으로 읽힘
assert.deepEqual(lay([one(0, 10, [20, 5], [0, 25])], [5], [], view, [{ x: 5, y: 7, i: 0 }, { x: 33, y: 7, i: 1 }], 1), [[0, 0, 25]]);
// pref(지난번 자리)가 아직 맞으면 앞 후보가 비어 있어도 그 자리, 안 맞으면 처음 순서대로
assert.deepEqual(lay([{ ...one(0, 10, [0, 5], [0, 20]), pref: 1 }], [5], [], view), [[0, 0, 20]]);
assert.deepEqual(lay([{ ...one(0, 10, [0, 5], [0, 98]), pref: 1 }], [5], [], view), [[0, 0, 5]]);
// 섬 땅 위(25번째 후보부터)는 지난번 자리여도 바닷가가 비면 바닷가로
assert.deepEqual(lay([{ ...one(0, 10, ...Array.from({ length: 24 }, (): [number, number] => [0, 5]), [0, 20]), pref: 24 }], [5], [], view), [[0, 0, 5]]);
assert.deepEqual(lay([one(200, 10, [50, 5]), one(40, 10, [50, 5])], [99, 1], [], view), [[1, 50, 5]]); // 범위 밖 섬은 자리를 막지 않음

// first 는 다른 섬의 칸을 덮지 않는 자리를 먼저 찾고, 그런 자리가 없을 때만 덮음. first 가 아니면 못 씀
assert.deepEqual(lay([one(0, 10, [0, 5], [40, 5]), one(30, 10, [80, 5])], [5, 9], [0], view, [{ x: 3, y: 7, i: 1 }]), [[0, 40, 5], [1, 80, 5]]);
// 덮을 수밖에 없으면 칸을 가장 적게 덮는 자리
assert.deepEqual(lay([one(0, 10, [0, 5], [40, 5])], [5], [0], view, [{ x: 3, y: 7, i: 1 }, { x: 5, y: 7, i: 1 }, { x: 43, y: 7, i: 1 }]), [[0, 40, 5]]);
// 섬 없는 현재 branch 의 이름표(on = 올라앉은 섬): 바다 자리가 없으면 이웃 섬 대신 올라앉은 섬의 칸을 덮음
assert.deepEqual(lay([{ ...one(50, 50, [0, 5], [40, 5], [80, 5]), on: 2 }], [5], [0], view, [{ x: 3, y: 7, i: 1 }, { x: 43, y: 7, i: 2 }, { x: 83, y: 7, i: 1 }]), [[0, 40, 5]]);
// 후보: 24 방향의 바다 위(첫째는 위, 섬 칸에서 gap 떨어짐), 그 뒤로 섬 땅 위 (칸이 많은 줄 셋까지, 가장 많은 줄 가운데부터)
const land = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 40, y: 0 }, { x: 10, y: 16 }];
const cs = labelCands(land, 30, 10, 5);
assert.equal(cs.length, 26); // 줄이 둘뿐이라 땅 위 후보는 둘
assert.deepEqual([cs[0].y + cs[0].h, cs[1].y, cs[2].x, cs[3].x + cs[3].w].map((v) => Math.round(v)), [-5, 21, 45, -5]);
assert.deepEqual([cs[24].x + 15, cs[24].y + 5], [20, 0]); // 가장 넓은 줄(y=0) 가운데
// 들쭉날쭉한 섬: 멀리 뻗은 곶이 있어도 위 이름표는 가운데 바로 위 바닷가에 붙고(곶 끝 높이가 아니라), 어느 바다 자리도 자기 칸과 gap 안으로 겹치지 않음
{
  const cape = [...Array.from({ length: 45 }, (_, j) => ({ x: (j % 9) * 20, y: Math.floor(j / 9) * 16 })), ...Array.from({ length: 10 }, (_, j) => ({ x: 160, y: -16 * (j + 1) }))];
  const c = labelCands(cape, 30, 10, 5);
  assert.equal(Math.round(c[0].y + c[0].h), -5);
  for (const r of c.slice(0, 24)) for (const p of cape) assert.ok(p.x <= r.x - 5 + 1e-6 || p.x >= r.x + r.w + 5 - 1e-6 || p.y <= r.y - 5 + 1e-6 || p.y >= r.y + r.h + 5 - 1e-6);
}
// 붐비는 지도 (VM 시험 저장소의 섬 크기): 960x515 창의 맞춘 화면(지도 칸 930x370 px), 이름표 12px 에서 모든 섬에 이름이 붙음
{
  const spec: [string, number, number, number][] = [['main', 151, -1, 0], ['release/2.0', 70, 0, 120], ['feature/login', 45, 0, 90], ['feature/report', 22, 0, 60], ['experiment', 14, 0, 30], ['hotfix/crash', 6, 1, 50], ['feature/small', 3, 0, 140]];
  const isl: Island[] = spec.map(([name, n, parent, fork]) => ({ name, local: true, parent, fork, commits: Array.from({ length: n }, (_, k) => name + k) }));
  const S = 11, own = place(isl).cells.map((cs) => cs.map(([q, r]) => ({ x: S * Math.sqrt(3) * (q + r / 2), y: S * 1.5 * r })));
  const all = own.flat(), xs = all.map((p) => p.x), ys = all.map((p) => p.y), pad = S * 4;
  const bw = Math.max(...xs) - Math.min(...xs) + pad * 2, bh = Math.max(...ys) - Math.min(...ys) + pad * 2, px = Math.max(bw / 930, bh / 370);
  const seen = { x: Math.min(...xs) - pad - (930 * px - bw) / 2, y: Math.min(...ys) - pad - (370 * px - bh) / 2, w: 930 * px, h: 370 * px };
  const tiles = own.flatMap((b, i) => b.map((p) => ({ ...p, i })));
  for (const cur of [0, 1]) {
    const items = isl.map((s, i) => {
      const b = own[i], l = Math.min(...b.map((p) => p.x)), t = Math.min(...b.map((p) => p.y));
      const box = { x: l - S, y: t - S, w: Math.max(...b.map((p) => p.x)) - l + S * 2, h: Math.max(...b.map((p) => p.y)) - t + S * 2 };
      return { box, cands: labelCands(b, (s.name.length * 7.2 + 6 + (i === cur ? 33 : 0)) * px, 15 * px, S * 1.25 + 4 * px) };
    });
    const got = layLabels(items, spec.map((s) => s[1]), [cur], seen, tiles, S);
    assert.deepEqual(spec.filter((_, i) => !got.has(i)).map((s) => s[0]), [], `현재 ${spec[cur][0]}`);
    const placed = [...got.values()];
    placed.forEach((a, n) => placed.slice(n + 1).forEach((b) => assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y)));
  }
}

// 칸 진하기: 고친 줄 수의 다섯 단계 (경계는 아래 단계), 모르면 가운데. 출력 읽기: 바이너리(-)는 0줄, 이름 바꾼 줄, 출력에 없는 commit 은 0
assert.deepEqual([0, 10, 11, 30, 31, 100, 300, 301, 20000, undefined].map(shade), [26, 26, 44, 44, 62, 62, 81, 100, 100, 62]);
{
  const m = new Map<string, [number, number]>();
  readSizes('@a\n\n12\t6\tREADME.md\n-\t-\tlogo.png\n1\t0\tsrc/{x => y}.ts\n@b\n', ['a', 'b', 'c'], m);
  assert.deepEqual([...m], [['a', [13, 6]], ['b', [0, 0]], ['c', [0, 0]]]);
}
// pushedNow: 새로 원격에 올라간 것만, 지난번을 모르거나 원격이 없었으면 없음
assert.deepEqual(pushedNow(new Set(['a']), new Set(['a', 'b'])), ['b']);
assert.deepEqual(pushedNow(null, new Set(['a'])), []);
assert.deepEqual(pushedNow(new Set(['a']), null), []);
// 카메라: 왼쪽에 300px 패널이 열려도 배율(화면 1px = 지도 1)과 화면 x=500 에 있던 지도 점(500)이 그대로
// 축소해 둔 지도: 창이 줄면 바다부터 (섬 배율 그대로), 다 줄면 지도 전체, 커지면 그대로
const winA = (w: number, h: number) => ({ l: 0, t: 0, w, h }), sea = trimSea([-500, -250, 2000, 1000], winA(1000, 500), winA(800, 400), [0, 0, 1000, 500]);
assert.deepEqual(sea && [sea[2], sea[3]], [1600, 800]);
assert.equal(trimSea([-500, -250, 2000, 1000], winA(1000, 500), winA(400, 200), [0, 0, 1000, 500]), null);
assert.deepEqual(trimSea([-500, -250, 2000, 1000], winA(1000, 500), winA(2000, 1000), [0, 0, 1000, 500]), [-500, -250, 2000, 1000]);
const panel = carry([0, 0, 1000, 500], { l: 0, t: 0, w: 1000, h: 500 }, { l: 300, t: 0, w: 700, h: 500 }, 2), seen = seenOf(panel, [700, 500]);
assert.deepEqual([seen[2] / 700, seen[0] + (500 - 300)], [1, 500]);
// 옆 창이 다 열려 24px 이던 칸에서 맞춘 범위를 넓어진 칸으로 이어 가면 지도 전체의 수십 배 (섬이 점만 해짐): narrow 가 지도 전체에서 멈춤. 안 넘으면 그대로
const slit = carry([0, 0, 1000, 500], winA(24, 400), winA(588, 400), 2);
assert.ok(slit[2] > 15000);
assert.deepEqual(narrow([-1000, -500, 4000, 2000], 1000), [500, 250, 1000, 500]);
assert.ok(Math.abs(narrow(slit, 1000)[2] - 1000) < 1e-6);
assert.deepEqual(narrow([10, 20, 300, 150], 1000), [10, 20, 300, 150]);
// into: 밖의 사각형은 가장 적게 옮겨 들이고, 보이면 그대로, 이 배율로 안 들어가면 null
assert.deepEqual(into([0, 0, 100, 50], [120, 10, 130, 20], [200, 100]), [30, 0, 100, 50]);
assert.deepEqual(into([0, 0, 100, 50], [10, 10, 20, 20], [200, 100]), [0, 0, 100, 50]);
assert.equal(into([0, 0, 100, 50], [0, 0, 300, 20], [200, 100]), null);
// lens: 범위 a 로 그린 화면 점에 transform 을 걸면 범위 b 로 그린 화면 점과 같은 자리 (칸 비율이 지도와 달라 여백이 있어도)
{
  const s: [number, number] = [300, 100], scr = (v: number[], p: number[]) => { const [x, y, w] = seenOf(v as [number, number, number, number], s); return [(p[0] - x) * (s[0] / w), (p[1] - y) * (s[0] / w)]; };
  const a: [number, number, number, number] = [10, 20, 200, 100], b: [number, number, number, number] = [60, 35, 80, 40], [tx, ty, k] = lens(a, b, s);
  for (const p of [[60, 35], [140, 75], [0, 0]]) { const q = scr(a, p), r = scr(b, p); assert.ok(Math.abs(tx + k * q[0] - r[0]) < 1e-9 && Math.abs(ty + k * q[1] - r[1]) < 1e-9); }
}
// pieces: 조각이 끝과 끝으로 이어지고, 이어 붙인 곡선의 가운데가 원래 곡선의 가운데, 시작 길이가 늘고 마지막 조각 끝까지가 곡선 길이
{
  const p0 = [0, 0], c = [50, 40], p1 = [100, 0], ps = pieces(p0, c, p1, 12), B = (t: number) => [0, 1].map((k) => (1 - t) ** 2 * p0[k] + 2 * (1 - t) * t * c[k] + t * t * p1[k]);
  assert.ok(ps.length > 1);
  assert.deepEqual(ps[0].slice(0, 2), p0);
  assert.deepEqual(ps.at(-1)!.slice(4, 6), p1);
  ps.slice(1).forEach((q, j) => { assert.ok(Math.hypot(q[0] - ps[j][4], q[1] - ps[j][5]) < 1e-9); assert.ok(q[6] > ps[j][6]); });
  const m = ps.length / 2, half = Number.isInteger(m) ? ps[m].slice(0, 2) : (() => { const q = ps[Math.floor(m)]; return [0, 1].map((k) => 0.25 * q[k] + 0.5 * q[2 + k] + 0.25 * q[4 + k]); })();
  assert.ok(Math.hypot(half[0] - B(0.5)[0], half[1] - B(0.5)[1]) < 1e-9);
  let full = 0;
  for (let j = 0; j < 1000; j++) { const a = B(j / 1000), b = B((j + 1) / 1000); full += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  const last = ps.at(-1)!, tail = Math.hypot(last[4] - last[0], last[5] - last[1]);
  assert.ok(Math.abs(last[6] + tail - full) < 0.5 && last[6] < full);
  assert.equal(pieces(p0, c, p1, 1000).length, 1);
}
// flights: 섬과 같이 옮긴 칸(a)은 빠지고, 다른 섬에서 온 칸(b)은 옛 자리 - 새 자리 - 섬이 옮긴 만큼, 새 칸(c)은 빠짐. limit 를 넘으면 없음
const fromTo = (now: Record<string, number[]>, before: Record<string, number[]>, limit = 10) =>
  flights(new Map(Object.entries(now)), new Map(Object.entries(before)), () => [5, 0], limit);
assert.deepEqual([...fromTo({ a: [0, 0], b: [10, 0], c: [20, 0] }, { a: [5, 0], b: [0, 30] })], [['b', [-15, 30]]]);
assert.equal(fromTo({ b: [10, 0] }, { b: [0, 30] }, 0).size, 0);
// heirs: rebase 로 다시 쓴 a2 는 빠진 a 를 이어받고, 새 c 와 merge commit m2 는 짝이 없음. a 가 남아 있으면(cherry-pick) 짝이 아님
const cm = (hash: string, subject: string, merged: string[] = []) => ({ hash, parent: null, merged, at: 1, author: 'kim', subject });
const before = new Map([['a', cm('a', 'A')], ['b', cm('b', 'B')], ['m', cm('m', 'M', ['b'])]]);
assert.deepEqual([...heirs(['a2', 'c', 'm2'], new Map([['a2', cm('a2', 'A')], ['b', cm('b', 'B')], ['c', cm('c', 'C')], ['m2', cm('m2', 'M', ['b'])]]), before)], [['a2', 'a']]);
assert.equal(heirs(['a2'], new Map([['a', cm('a', 'A')], ['a2', cm('a2', 'A')]]), before).size, 0);
// 읽는 범위 경계 (끝이 잘린 목록): commit 하면 가장 오래된 것이 밀려나고, reset 하거나 가장 오래된 commit 의 branch 를 지우면 그 앞 commit 이 다시 들어옴.
// 지운 commit 은 어느 쪽도 아님 (가라앉음). 끝이 잘리지 않았으면(저장소 전체) 없음
{
  const L = (...h: string[]) => new Map(h.map((x) => [x, 0])), em = (o: string[], n: string[], cut = true) => { const r = edgeMoves(L(...o), L(...n), cut, cut); return [[...r.drop], [...r.back]]; };
  assert.deepEqual(em(['c4', 'c3', 'c2'], ['c5', 'c4', 'c3']), [['c2'], []]);
  assert.deepEqual(em(['c5', 'c4', 'c3'], ['c4', 'c3', 'c2']), [[], ['c2']]);
  assert.deepEqual(em(['c4', 'c3', 's'], ['c4', 'c3', 'c2']), [[], ['c2']]);
  assert.deepEqual(em(['c4', 'c3', 'c2'], ['c5', 'c4', 'c3'], false), [[], []]);
  // 끝 묶기: branch 를 지워 끝으로 들어온 더 오래된 commit 은 잘라 냄 (지운 commit 이 지난번 끝이어도 아직 남은 그 앞에서). 새 commit 은 그대로
  const st = (n: string[], o: string[]) => { const m = L(...n); stickEnd(m, L(...o)); return [...m.keys()]; };
  assert.deepEqual(st(['c5', 'c4', 'c3', 'x1', 'x2'], ['c4', 'c3', 's']), ['c5', 'c4', 'c3']);
  assert.deepEqual(st(['c5', 'c4', 'c3'], ['c4', 'c3', 'c2']), ['c5', 'c4', 'c3']);
}
// 섬 윤곽: 고리마다 꼭짓점 외적의 합 (정수 좌표에서 육각형 하나 = 12, 바깥은 +, 구멍은 -). 합 = 칸 수 x 12
{
  const cross = (cs: Cell[]) => ringsOf(cs).map((g) => g.reduce((s, [x0, y0], j) => { const [x1, y1] = g[(j + 1) % g.length]; return s + x0 * y1 - x1 * y0; }, 0));
  assert.deepEqual(cross([[0, 0]]), [12]);
  assert.deepEqual(ringsOf([[0, 0], [1, 0]]).map((g) => g.length), [10]);
  assert.deepEqual(cross(NEIGHBORS).sort((a, b) => a - b), [-12, 84]); // 가운데가 빈 고리 섬: 바깥 고리와 구멍
  assert.deepEqual(cross([[0, 0], [5, 5]]), [12, 12]); // 떨어진 두 덩어리
  const blob: Cell[] = [];
  for (let q = -6; q <= 6; q++) for (let r = -6; r <= 6; r++) if (Math.abs(q + r) <= 6 && jitter([q, r]) > 0.35) blob.push([q, r]);
  assert.equal(cross(blob).reduce((a, b) => a + b, 0), blob.length * 12);
}
// 뱃길이 나아가는 쪽: 처음과 끝은 휘는 점 쪽, 가운데는 두 끝을 잇는 쪽
{ const q = [0, 0, 10, 20, 40, 0]; assert.deepEqual([qDir(q, 0), qDir(q, 1), qDir(q, 0.5)], [[10, 20], [30, -20], [20, 0]]); }
// 지도 설정 읽기: 깨진 글자, 옛 형식(join 없음), 범위 밖 수, 다른 형은 기본값이나 범위 안으로
assert.deepEqual(parseTags('v1\taaa\t\nv2\tbbb\tccc\n\n'), [{ name: 'v1', hash: 'aaa' }, { name: 'v2', hash: 'ccc' }]);
assert.deepEqual(lookFrom(null), LOOK);
assert.deepEqual(lookFrom('{gap'), LOOK);
assert.deepEqual(lookFrom('"x"'), LOOK);
assert.deepEqual(lookFrom('null'), LOOK);
assert.deepEqual(lookFrom('{"gap":2,"names":false}'), { ...LOOK, gap: 2, names: false });
assert.deepEqual(lookFrom('{"forks":false}'), { ...LOOK, forks: false });
assert.deepEqual(lookFrom('{"gap":99,"tile":0,"line":-1}'), { ...LOOK, gap: 3, tile: 1, line: 0.5 });
assert.deepEqual(lookFrom('{"gap":"2","join":1,"merges":null,"tile":1e999}'), LOOK);
// 칸 크기는 1~1.15: 그 아래로 줄여 저장해 둔 값은 1 로, 없어진 스위치(full)는 버림
for (const [raw, tile] of [['{"tile":0.7}', 1], ['{"full":false,"tile":0.5}', 1], ['{"full":true,"tile":1.1}', 1.1], ['{"tile":2}', 1.15]] as const) assert.deepEqual(lookFrom(raw), { ...LOOK, tile });
// 예전 지도 설정의 단순한 지도 값(plain, 더 옛날의 sea)은 버리고 다른 값은 그대로. 적고 다시 읽으면 그대로
assert.deepEqual(lookFrom('{"plain":true,"gap":2,"rate":60}'), { ...LOOK, gap: 2, fps: 60 });
assert.ok(!('plain' in JSON.parse(lookText(lookFrom('{"plain":true}')))));
assert.deepEqual(lookFrom('{"sea":false,"gap":2,"sky":"night","fps":30,"off":["clouds","tags"],"full":true,"tile":0.7}'), { ...LOOK, gap: 2, sky: 'night', fps: 30, off: ['clouds', 'tags'], tile: 1 });
assert.deepEqual(lookFrom('{"sea":true,"sky":"night"}'), { ...LOOK, sky: 'night' });
assert.deepEqual(lookFrom('{"plain":"yes","sky":"noon"}'), LOOK);
for (const look of [{ ...LOOK, tile: 1.05 }, { ...LOOK, line: 2, off: ['tags' as const] }]) assert.deepEqual(lookFrom(lookText(look)), look);
// 카툰 바다(sea)는 저장하지 않고 늘 켜진 채로 읽음: 심플 섬은 ⚙ 설정(ga.isle.plain)이 그릴 때 끔
assert.equal(LOOK.sea, true);
assert.ok(!('sea' in JSON.parse(lookText({ ...LOOK, sea: false }))));
assert.deepEqual(lookFrom('{"fps":30,"off":["foam","whale","clouds"]}'), { ...LOOK, fps: 30, off: ['foam', 'clouds'] });
assert.deepEqual(lookFrom('{"fps":45,"off":"foam"}'), LOOK);
// 기본 FPS 30: 예전에 적힌 60 은 기본값이었을 수 있어 30 으로, 이제 고른 60 은 그대로
assert.equal(LOOK.fps, 30);
assert.deepEqual(['{"fps":60}', '{"fps":15}', '{"fps":0}', '{"fps":60,"rate":60}', '{"rate":60}'].map((s) => lookFrom(s).fps), [30, 15, 0, 60, 60]);
for (const fps of [-1, 15, 30, 60, 0] as const) assert.equal(lookFrom(lookText({ ...LOOK, fps })).fps, fps);
// 이름이 다른 원격 branch 를 추적하면 같은 이름의 짝이 아님 (끝부분만 같아도)
const up = (u: string) => parseRefs(`refs/heads/login\taaa\t\t${u}`)[0].tracked;
assert.deepEqual(['origin/login', 'origin/feature/login', 'origin/other', ''].map(up), [true, false, false, false]);
assert.equal(parseCommits('h\x1f\x1f1\x1fkim\x1fleft\x1fright').get('h')!.subject, 'left\x1fright');
assert.equal(parseCommits('h\x1f\x1f1\x1fkim').size, 0);
// 찾기: 자기 섬이 없는 branch 와 tag 도 얹힌 섬이 남음
const onMap = [{ name: 'main', local: true, parent: -1, fork: -1, commits: ['a'] }, { name: 'x', local: true, parent: 0, fork: 0, commits: ['b'] }], marks = [{ name: 'origin/X', island: 1 }, { name: 'merged', island: 0 }];
assert.deepEqual(['x', 'origin/', 'merg', 'none'].map((f) => [...foundOn(onMap, marks, f)!]), [[1], [1], [0], []]);
assert.equal(foundOn(onMap, marks, ''), null);
console.log('islands ok');

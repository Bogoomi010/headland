import assert from 'node:assert';
import { parseLog, layout, reachable, descendants, pickOwnerRef, type Commit, laneGap, links, nameAt, pillMax, hueOf, textLanes } from './graph.ts';

const rec = (h: string, p: string, d: string, s: string) => `${h}\x1f${p}\x1f${d}\x1f${s}\x1f김\x1f1700000000\x1e\n`;
const parsed = parseLog(rec('c3', 'c2', 'HEAD -> develop, tag: v1, origin/develop', '[A]_셋') + rec('c2', 'c1', '', '둘') + rec('c1', '', 'tag: v0', '하나'));
assert.equal(parsed.length, 3);
assert.deepEqual(parsed[0].refs, ['HEAD', 'develop', 'tag: v1', 'origin/develop']);
assert.deepEqual(parsed[0].parents, ['c2']);
assert.deepEqual(parsed[1].refs, []);
assert.deepEqual(parsed[2].parents, []);
assert.equal(parsed[2].refs[0], 'tag: v0');
assert.equal(parsed[0].time, 1700000000);
assert.equal(pickOwnerRef(parsed[0].refs), 'develop');

const mk = (hash: string, parents: string[], subject = hash, refs: string[] = []): Commit => ({ hash, parents, refs, subject, author: 'a', time: 0 });

// (a) 선형
const lin = layout([mk('c', ['b']), mk('b', ['a']), mk('a', [])]);
assert.deepEqual(lin.rows.map((r) => r.lane), [0, 0, 0]);
assert.equal(lin.maxLanes, 1);

// (b) 다이아몬드: M = merge(A, B), A,B 모두 R에서 갈라짐
const dia = [mk('M', ['A', 'B']), mk('B', ['R']), mk('A', ['R']), mk('R', [])];
const l = layout(dia);
assert.deepEqual(l.rows.map((r) => r.lane), [0, 1, 0, 0]);
assert.equal(l.rows[0].isMerge, true);
assert.equal(l.rows[1].isMerge, false);
assert.ok(l.rows[0].edges.some((e) => e.kind === 'merge' && e.fromLane === 0 && e.toLane === 1));
assert.ok(l.rows[2].edges.some((e) => e.fromLane === 1 && e.toLane === 0 && e.kind === 'fork'));
assert.equal(l.maxLanes, 2);
// 끊김 없음: 각 선의 끝 레인이 다음 행의 점 또는 통과 선과 이어짐
for (let i = 0; i < l.rows.length - 1; i++) {
  for (const e of l.rows[i].edges) {
    const next = l.rows[i + 1];
    const atDot = next.lane === e.toLane && next.commit.hash === e.hash;
    const through = next.edges.some((n) => n.fromLane === e.toLane);
    assert.ok(atDot || through, `끊김 row ${i}`);
  }
}

// 줄기: 줄마다의 선을 빠짐없이 한 번씩 담고, 부모 연결 하나에 하나만 생김 (갈라지고 합쳐지는 아무 기록에서나)
let seed = 7;
const rnd = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
for (let run = 0; run < 200; run++) {
  const n = 2 + rnd(40);
  const cs = Array.from({ length: n }, (_, i) => mk(`k${i}`, i === n - 1 ? [] : [...new Set(Array.from({ length: 1 + (rnd(4) ? 0 : 1 + rnd(2)) }, () => `k${i + 1 + rnd(Math.min(6, n - 1 - i))}`))]));
  const { rows } = layout(cs), ls = links(rows);
  assert.equal(ls.length, cs.reduce((s, c) => s + c.parents.length, 0));
  assert.deepEqual(
    ls.flatMap((x) => x.lanes.slice(1).map((to, k) => `${x.at + k} ${x.lanes[k]} ${to} ${x.e.color} ${x.e.child}`)).sort(),
    rows.flatMap((r, i) => r.edges.map((e) => `${i} ${e.fromLane} ${e.toLane} ${e.color} ${e.child}`)).sort(),
  );
}

// (c) 병합 커밋 제목 -> 2번째 부모 레인 이름
const subj = "Merge branch 'hotfix/1.2.3_x' into develop";
const named = layout([mk('M', ['A', 'B'], subj), mk('B', ['R']), mk('A', ['R']), mk('R', [])]);
assert.equal(named.laneName.get(1), 'hotfix/1.2.3_x');
// 선 위의 이름: B 로 내려가는 선은 줄 1 의 위아래 모두 그 branch, 이름을 모르는 선은 빈값
assert.deepEqual([nameAt(named.rows, 1, false, 1), nameAt(named.rows, 1, true, 1), nameAt(named.rows, 1, true, 0), nameAt(named.rows, 0, false, 0)], ['hotfix/1.2.3_x', 'hotfix/1.2.3_x', '', '']);

// (d) 색: 갈라진 두 브랜치는 서로 다른 색, 레인은 첫 부모 사슬을 따라 색 유지
assert.notEqual(l.rows[0].color, l.rows[1].color);
const chain = layout([mk('M', ['A2', 'B2']), mk('B2', ['B1']), mk('A2', ['A1']), mk('B1', ['R']), mk('A1', ['R']), mk('R', [])]);
const byHash = new Map(chain.rows.map((r) => [r.commit.hash, r]));
assert.equal(byHash.get('A2')!.color, byHash.get('A1')!.color);
assert.equal(byHash.get('B2')!.color, byHash.get('B1')!.color);
assert.notEqual(byHash.get('A2')!.color, byHash.get('B2')!.color);
// 100색: 같은 기록이면 다시 그려도 같은 색(실시간 새로고침에 깜빡이지 않음), 동시에 살아 있는 레인 30개는 모두 다른 색
const again = layout(chain.rows.map((r) => r.commit));
assert.deepEqual(again.rows.map((r) => r.color), chain.rows.map((r) => r.color));
const wide = layout([mk('W', Array.from({ length: 30 }, (_, i) => `p${i}`)), ...Array.from({ length: 30 }, (_, i) => mk(`p${i}`, []))]);
assert.equal(new Set(wide.rows[0].edges.map((e) => e.color)).size, 30);
assert.ok(wide.rows.every((r) => r.color >= 0 && r.color < 100));
// 한 줄기(첫 부모 사슬)에 브랜치 머리가 여럿이어도 브랜치마다 다른 색, 머리 아래 커밋은 그 브랜치 색을 이어받음
const line = layout([mk('C3', ['C2'], 's', ['develop']), mk('C2', ['C1'], 's', ['feature/a']), mk('C1', ['C0'], 's', ['version/1']), mk('C0', [])]);
assert.equal(new Set(line.rows.slice(0, 3).map((r) => r.color)).size, 3);
assert.equal(line.rows[3].color, line.rows[2].color);

// checkout 해도(HEAD 의 branch 가 맨 앞으로 와도) 같은 commit 의 레인 이름과 색은 그대로
const own = (refs: string[]) => { const r = layout([mk('X', ['Y'], 's', refs), mk('Y', [])]).rows[0]; return [r.edges[0].name, r.color]; };
assert.deepEqual(own(['HEAD', 'feature/a', 'origin/main', 'origin/HEAD', 'main']), own(['HEAD', 'main', 'origin/main', 'origin/HEAD', 'feature/a']));
assert.equal(own(['origin/HEAD', 'origin/main'])[0], 'origin/main');
// commit 해서 branch 의 줄 순서가 바뀌어도 branch 의 색은 그대로 (60개면 고른 색이 여럿 겹침)
const tips = Array.from({ length: 60 }, (_, i) => mk(`t${i}`, ['R'], 's', [`topic/${i}`]));
const hue = (l: Commit[]) => layout([...l, mk('R', [])]).rows.slice(0, 60).map((r) => `${r.commit.refs[0]} ${r.color}`).sort();
assert.deepEqual(hue(tips), hue([...tips].reverse()));
// 이름이 몇 개 안 되면 어느 둘도 비슷한 색이 아님. 앞 이름의 branch 를 새로 만들어도 main 의 색은 그대로
const few = ['main', 'release/1.1', 'origin/main', 'origin/release/1.1', 'feature/currency', 'fix/ledger'];
const cols = (ns: string[]) => new Map(layout([...ns.map((n, i) => mk(`f${i}`, ['R'], 's', [n])), mk('R', [])]).rows.slice(0, ns.length).map((r) => [r.commit.refs[0], r.color]));
const fc = [...cols(few).values()].map(hueOf);
fc.forEach((x, i) => fc.slice(i + 1).forEach((y) => { const d = Math.abs(x - y); assert.ok(Math.min(d, 360 - d) >= 14); }));
assert.equal(cols([...few, 'aaa', 'bbb', 'ccc', 'develop']).get('main'), cols(few).get('main'));
// 줄기의 옛 commit 에서 갈라진 release 가 위에 먼저 나와도, 갈라진 곳 아래는 main 의 색과 이름
const rel = layout([mk('X1', ['O2'], 's', ['release/1.3']), mk('N2', ['N1'], 's', ['main']), mk('N1', ['O2']), mk('O2', ['O1']), mk('O1', [])]).rows;
assert.deepEqual(rel.map((r) => r.color === rel[1].color), [false, true, true, true, true]);
assert.equal(rel[3].edges[0].name, 'main');
// 앞서 그린 색(keep)을 주면 다른 branch 가 생기거나 없어져도 색은 그대로
const kept = new Map<string, number>(), hueWith = (ns: string[]) => new Map(layout([...ns.map((n, i) => mk(`f${i}`, ['R'], 's', [n])), mk('R', [])], kept).rows.slice(0, ns.length).map((r) => [r.commit.refs[0], r.color]));
const first = hueWith(few), more = hueWith(['aaa', 'bbb', ...few, 'zzz']), less = hueWith(['release/1.1', 'zzz']);
assert.deepEqual(few.map((n) => more.get(n)), few.map((n) => first.get(n)));
assert.deepEqual([less.get('release/1.1'), less.get('zzz')], [first.get('release/1.1'), more.get('zzz')]);
// branch 가 많아 색이 모두 멀 수 없어도, 더 불러오거나 branch 가 하나 생겼다고 보던 색이 바뀌지 않음
const many = Array.from({ length: 60 }, (_, i) => `topic/${(i * 37) % 60}`), keep60 = new Map<string, number>();
const hue60 = (ns: string[]) => new Map(layout([...ns.map((n, i) => mk(`m${i}`, ['R'], 's', [n])), mk('R', [])], keep60).rows.slice(0, ns.length).map((r) => [r.commit.refs[0], r.color]));
hue60(many.slice(0, 20));
const all60 = hue60(many), plus = hue60(['aaa', ...many]);
assert.deepEqual(many.map((n) => plus.get(n)), many.map((n) => all60.get(n)));
// 로컬이 원격보다 앞서도 그 아래 기록은 로컬 branch 의 색과 이름 그대로 (줄기든 아니든). 갈라진 원격은 저마다의 색
for (const b of ['main', 'dev']) {
  const up = layout([mk('L2', ['L1'], 's', [b]), mk('L1', ['L0'], 's', [`origin/${b}`]), mk('L0', [])]).rows;
  assert.deepEqual([up[1].color, up[2].color, up[2].lane, up[1].edges[0].name], [up[0].color, up[0].color, 0, b]);
}
const split = layout([mk('A', ['R'], 's', ['dev']), mk('B', ['R'], 's', ['origin/dev']), mk('R', [])]).rows;
assert.notEqual(split[0].color, split[1].color);
// merge 제목에 남은 이름(dev)의 줄 아래에 있는 origin/dev 도 제 색을 가짐 (로컬 branch 가 있을 때만 그 줄을 이어받지 않음)
{
  const keep = new Map<string, number>();
  const { rows } = layout([mk('M', ['A', 'B'], "Merge branch 'dev'", ['main']), mk('B', ['C']), mk('A', ['R']), mk('C', ['R'], 's', ['origin/dev']), mk('R', [])], keep);
  assert.equal(rows[3].color, keep.get('origin/dev'));
}
// 합친 branch 를 지워도 그 줄의 색은 그대로: 원격에 남아 있을 때(origin/x)도, 다 지웠을 때도. 원격 branch 를 checkout 해 로컬이 생겨도 같음
{
  const keep = new Map<string, number>(), at = (refs: string[]) => layout([mk('M', ['A', 'B'], "Merge branch 'x'", ['main']), mk('B', ['R'], 's', refs), mk('A', ['R']), mk('R', [])], keep).rows[1].color;
  const c = at(['x', 'origin/x']);
  for (const refs of [['origin/x'], [], ['x'], ['origin/x'], ['x', 'origin/x']]) assert.equal(at(refs), c);
}
// 원격 branch 자리에서 갈라 만든 새 branch 가 먼저 나와도 그 아래 기록은 로컬 branch(dev)의 색과 이름 그대로
{
  const { rows } = layout([mk('F1', ['D0'], 's', ['fix']), mk('D1', ['D0'], 's', ['dev']), mk('D0', ['C0'], 's', ['origin/dev']), mk('C0', [])]);
  assert.deepEqual([rows[2].color, rows[3].color, rows[2].edges[0].name], [rows[1].color, rows[1].color, 'dev']);
}
// feature/login 은 원격 이름이 아니므로 login 줄 아래에서도 제 색을 가짐
{
  const cs = [mk('L1', ['L0'], 's', ['login']), mk('L0', [], 's', ['feature/login'])];
  assert.notEqual(layout(cs, undefined, new Set(['origin/login'])).rows[1].color, layout(cs, undefined, new Set()).rows[0].color);
  assert.equal(layout(cs, undefined, new Set(['feature/login'])).rows[1].color, layout(cs).rows[0].color);
}
// branch 가 색(100)보다 많아도 하나 생겼다고 보던 색이 바뀌지 않음
{
  const keep = new Map<string, number>(), ns = Array.from({ length: 130 }, (_, i) => `t/${i}`).sort().reverse();
  const at = (xs: string[]) => new Map(layout([...xs.map((n, i) => mk(`q${i}`, ['R'], 's', [n])), mk('R', [])], keep).rows.map((r) => [r.commit.refs[0], r.color]));
  const was = at(ns), now = at(['a', ...ns, 'z']);
  assert.deepEqual(ns.map((n) => now.get(n)), ns.map((n) => was.get(n)));
}
// commit 안 한 변경의 줄(ref 없는 첫 줄)은 그 branch 와 같은 색
{
  const { rows } = layout([mk('work', ['A']), mk('B', ['R'], 's', ['x']), mk('A', ['R'], 's', ['main']), mk('R', [])]);
  assert.equal(rows[0].color, rows[2].color);
}
// merge 선의 색은 합친 branch 머리의 색과 같음
const mg = layout([mk('M', ['A', 'B'], 's', ['main']), mk('B', ['R'], 's', ['release/1.1']), mk('A', ['R']), mk('R', [])]).rows;
assert.equal(mg[0].edges.find((e) => e.kind === 'merge')?.color, mg[1].color);

// reachable / descendants
assert.deepEqual([...reachable(dia, 'A')].sort(), ['A', 'R']);
assert.deepEqual([...reachable(dia, 'M')].sort(), ['A', 'B', 'M', 'R']);
assert.deepEqual([...descendants(dia, 'B')].sort(), ['B', 'M']);
assert.deepEqual([...descendants(dia, 'R')].sort(), ['A', 'B', 'M', 'R']);
// 레인 간격: 자리가 넉넉하면 18, 레인이 많으면 목록 너비의 40% 안에 들어오게(4 아래는 소수로), 너비를 모르면 18
// 글이 시작하는 자리: 위쪽 줄은 제 둘레의 레인까지만 비우고, 선이 지나는 줄에서는 선보다 안쪽으로 오지 않음
{
  const c = (hash: string, ...parents: string[]): Commit => ({ hash, parents, refs: [], subject: '', author: '', time: 0 });
  const top = Array.from({ length: 30 }, (_, i) => c(`t${i}`, `t${i + 1}`)), heads = Array.from({ length: 40 }, (_, i) => c(`h${i}`, 'end'));
  const { rows, maxLanes } = layout([...top, c('t30', 'end'), ...heads, c('end')]), n = textLanes(rows, maxLanes);
  assert.equal(n[0], 8);
  assert.ok(maxLanes === 41 && n[60] === 41 && rows.every((r, i) => r.lane < n[i] && r.edges.every((e) => e.fromLane < n[i] && e.toLane < n[i])));
  assert.deepEqual(textLanes(layout([c('a', 'b'), c('b')]).rows, 1), [1, 1]);
}
assert.equal(laneGap(1920, 5, 14), 18);
assert.equal(laneGap(960, 18, 14), 18);
assert.equal(laneGap(396, 18, 14), 7);
assert.ok(14 * 2 + 18 * laneGap(396, 18, 14) <= 396 * 0.4);
for (const [w, n] of [[1100, 200], [396, 200], [396, 900]]) assert.ok(laneGap(w, n, 14) > 0 && 14 * 2 + n * laneGap(w, n, 14) <= w * 0.4 + 0.001);
assert.equal(laneGap(0, 18, 14), 18);
assert.deepEqual([238, 400, 600, 1500].map(pillMax), [1, 2, 3, 4]);
// 이름이 '/main' 으로 끝나는 tag 는 줄기 branch 가 아님: 색이 tag 이름에 따라 바뀌지 않음
{
  const k = (hash: string, parents: string[], refs: string[] = []): Commit => ({ hash, parents, refs, subject: '', author: '', time: 0 });
  const hues = (tag: string) => layout([k('m2', ['m1', 'b2'], ['dev']), k('b2', ['m1']), k('m1', ['a', 'b1']), k('b1', ['a']), k('a', [], [tag])]).rows.map((r) => r.color);
  assert.deepEqual(hues('tag: rel/main'), hues('tag: v1'));
}
// 제목에 구분 글자가 있어도 한 줄, 그대로
assert.deepEqual(parseLog(rec('c2', 'c1', '', 'a\x1eb\x1fc') + rec('c1', '', '', '하나')).map((c) => [c.hash, c.subject, c.author, c.time]), [['c2', 'a\x1eb\x1fc', '김', 1700000000], ['c1', '하나', '김', 1700000000]]);
console.log('graph.check OK');

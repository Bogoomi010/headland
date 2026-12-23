// node src/lands.check.ts
import assert from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { apart, cellKey, NEIGHBORS, place, type Cell, type Island } from './islands.ts';
import { around, move, plan, settle, SITES } from './lands.ts';
import { artOf, assign, dress, linesOf, THEME_KEYS, THEMES, tierOf, type Slot, type Theme } from './themes.ts';

// 테마 배정: 21개까지는 모두 다르고, 넘으면 고르게 다시 씀. 기억해 둔 것은 그대로. 비슷한 색 무리는 무리를 다 쓴 뒤에야 겹침
const paths = (n: number) => Array.from({ length: n }, (_, k) => 'w' + k), none = () => undefined;
assert.equal(THEME_KEYS.length, 21);
assert.equal(new Set(assign(paths(21), none).values()).size, 21);
assert.equal(assign(paths(3), none).get('w0'), 'bonsai');
const kinds = new Set(THEME_KEYS.map((k) => THEMES[k].kind)).size;
assert.equal(new Set([...assign(paths(kinds), none).values()].map((k) => THEMES[k].kind)).size, kinds);
const many = [...assign(paths(50), none).values()], uses = THEME_KEYS.map((k) => many.filter((x) => x === k).length);
assert.ok(Math.max(...uses) - Math.min(...uses) <= 1, uses.join());
const kept = new Map<string, Theme>([['w1', 'pirate'], ['w2', 'pirate']]), got = assign(paths(4), (p) => kept.get(p));
assert.deepEqual([got.get('w1'), got.get('w2')], ['pirate', 'pirate']);
assert.ok(!['egypt', 'arabia', 'pirate'].includes(got.get('w3')!)); // 모래 무리를 피함

// 크기: 경계 값까지 아래 단계
assert.deepEqual([0, 10, 11, 50, 51, 200, 201, 1000, 1001, 5000, 5001, 1e6].map(tierOf), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
assert.equal(linesOf('10\t2\tsrc/a.ts\0' + '900\t100\tyarn.lock\0' + '-\t-\tb.png\0' + '5\t0\tweb/package-lock.json\0' + '7\t7\tweb/dist/x.js\0' + '1\t0\tsrc/distance.ts\0'), 13);
assert.equal(linesOf(''), 0);

// 그림: 테마마다 13장이 있고 크기가 적혀 있음, 마을 그림은 모두 있는 그림으로 바뀜
const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const art = { ...read('./assets/planet/art.json').art, ...read('./assets/themes/art.json') }, town = Object.keys(read('./assets/planet/art.json').art);
for (const k of THEME_KEYS) {
  for (const s of ['1', '2', '3', '4', '5', '6', 'ha', 'hb', 'hc', 'ta', 'tb', 'prop', 'shop'] as Slot[]) {
    const a = artOf(k, s);
    assert.ok(art[a], a);
    assert.ok(k === 'bonsai' || existsSync(new URL(`./assets/themes/${a}.webp`, import.meta.url)), a);
  }
  for (const a of town) { const d = dress(k, a); assert.ok(d === null || art[d], `${k} ${a} → ${d}`); }
}

// 땅: 섬 칸을 모두 담고, 큰 건물 터와 공사 칸은 섬 칸과 겹치지 않고, 이어진 한 덩어리
const spiral: Cell[] = [[0, 0]];
for (let k = 1; k <= 20; k++) { let q = -k, r = k; for (let i = 0; i < 6; i++) for (let j = 0; j < k; j++) { spiral.push([q, r]); q += NEIGHBORS[i][0]; r += NEIGHBORS[i][1]; } }
for (const n of [0, 1, 2, 3, 7, 12, 40, 200, 1000]) for (const plot of [true, false]) {
  const isle = spiral.slice(0, n), p = plan(isle, plot), land = new Set(p.ground.map(cellKey)), mine = new Set(isle.map(cellKey)), pad = p.plot ? around(p.plot).map(cellKey) : [];
  if (!n && !plot) continue; // 섬 없는 대륙에는 늘 터가 있음
  assert.equal(!!p.plot, plot);
  assert.equal(p.sites.length, SITES);
  assert.ok(isle.every((c) => land.has(cellKey(c))) && pad.every((k) => land.has(k) && !mine.has(k)) && p.sites.every((c) => land.has(cellKey(c)) && !mine.has(cellKey(c)) && !pad.includes(cellKey(c))), `${n}`);
  assert.ok(p.props.every((q) => land.has(cellKey(q.c)) && !mine.has(cellKey(q.c)) && !pad.includes(cellKey(q.c))));
  const seen = new Set([cellKey(p.ground[0])]), todo = [p.ground[0]];
  while (todo.length) for (const m of around(todo.pop()!)) if (land.has(cellKey(m)) && !seen.has(cellKey(m))) { seen.add(cellKey(m)); todo.push(m); }
  assert.equal(seen.size, land.size, `이어진 땅 (${n})`);
  assert.deepEqual(plan(isle.map((c): Cell => [c[0] + 5, c[1] - 3]), plot).props.map((q) => q.s), p.props.map((q) => q.s));
}

// 배치: 대륙이 있는 섬도 이웃과 겹치지 않고, 대륙이 없으면 예전 그대로. 섬 없는 대륙은 빈 바다에
const isl = (name: string, n: number, parent: number, fork: number): Island => ({ name, local: true, parent, fork, commits: Array.from({ length: n }, (_, k) => name + k) });
const islands = [isl('main', 120, -1, 0), isl('a', 8, 0, 100), isl('b', 30, 0, 90), isl('c', 1, 0, 110), isl('d', 5, 2, 10), isl('e', 14, 0, 60)], cells = place(islands).cells;
assert.equal(apart(cells, 1), cells);
for (const k of [1, 1.6]) {
  const plans = new Map([0, 1, 2, 4].map((i) => [i, plan(cells[i], i > 0)])), out = apart(cells, k, new Map([...plans].map(([i, p]) => [i, p.foot]))), owner = new Map<string, number>();
  assert.deepEqual(out[0], cells[0]); // 본섬은 제자리
  out.forEach((cs, i) => {
    const p = plans.get(i), full = p ? move(p, [cs[0][0] - cells[i][0][0], cs[0][1] - cells[i][0][1]]).foot : cs;
    for (const c of full) { for (const m of around(c)) assert.ok((owner.get(cellKey(m)) ?? i) === i, `${k}: ${i}`); }
    for (const c of full) owner.set(cellKey(c), i);
  });
  const taken = new Set(owner.keys());
  for (let j = 0; j < 5; j++) { const was = new Set(taken), s = settle(cells[0][100], taken); assert.ok(s.foot.every((c) => around(c).every((m) => !was.has(cellKey(m))))); }
}
console.log('lands ok');

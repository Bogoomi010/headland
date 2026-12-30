// node src/lands.check.ts
import assert from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { cellKey, NEIGHBORS } from './islands.ts';
import { baseOf, disc, isle, spots } from './lands.ts';
import { artOf, assign, linesOf, THEME_KEYS, THEMES, tierOf, type Slot, type Theme } from './themes.ts';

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
assert.equal(linesOf('3\t1\t\0src/old.ts\0src/new.ts\0' + '50\t9\t\0yarn.lock\0web/yarn.lock\0' + '2\t0\tsrc/a.ts\0'), 6); // 이름 변경은 바뀐 줄만, 잠금 파일은 새 경로로 판단

// 그림: 테마마다 건물 여섯과 나무 둘이 있고 크기가 적혀 있음
const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const art = { ...read('./assets/planet/art.json').art, ...read('./assets/themes/art.json') };
for (const k of THEME_KEYS) for (const s of ['1', '2', '3', '4', '5', '6', 'ta', 'tb'] as Slot[]) {
  const a = artOf(k, s);
  assert.ok(art[a], a);
  assert.ok(existsSync(new URL(k === 'bonsai' ? `./assets/planet/${a}.png` : `./assets/themes/${a}.webp`, import.meta.url)), a);
}

// 섬: 가운데 19칸을 담은 이어진 한 덩어리, 나무는 그 위의 바닷가에. 같은 폴더면 늘 같은 모양
for (const p of [...paths(60), 'C:/work/긴 이름 worktree']) {
  const { ground, trees } = isle(p), land = new Set(ground.map(cellKey));
  assert.ok(disc(2).every((c) => land.has(cellKey(c))) && land.size === ground.length && land.size <= 37, p);
  assert.ok(trees.length > 2 && trees.every((c) => land.has(cellKey(c)) && !disc(1).some((m) => cellKey(m) === cellKey(c))), p);
  assert.ok(ground.every((c) => NEIGHBORS.some((d) => land.has(cellKey([c[0] + d[0], c[1] + d[1]])))), p);
  assert.deepEqual(isle(p), { ground, trees });
}
// 자리: 첫 섬이 가운데, 겹치지 않고, 섬이 늘어도 앞의 섬은 제자리
const all = spots(60);
assert.deepEqual(all[0], [0, 0]);
assert.equal(new Set(all.map(String)).size, 60);
for (let n = 1; n < 60; n++) assert.deepEqual(spots(n), all.slice(0, n), `${n}`);
// 좁고 긴 창: 옆보다 위아래로 길게
assert.ok(spots(12, 7).every((c) => c[1] === 0)); // 납작한 띠에서는 한 줄
const tall = spots(12, 0.6), span = (j: 0 | 1) => Math.max(...tall.map((c) => c[j])) - Math.min(...tall.map((c) => c[j]));
assert.deepEqual(tall[0], [0, 0]);
assert.ok(new Set(tall.map(String)).size === 12 && span(1) >= span(0) * 2, `${span(0)} ${span(1)}`);

// 변경량의 기준: 원격의 기본 branch, 없으면 main, master, 없으면 원래 폴더의 branch
const refs = (...l: string[][]) => l.map((x) => x.join('\t')).join('\n'), first = { branch: 'work', head: 'c0' };
assert.deepEqual(baseOf(refs(['refs/heads/dev', 'a1', '', ''], ['refs/heads/main', 'a2', '', ''], ['refs/remotes/origin/HEAD', 'b1', 'origin/dev', ''], ['refs/remotes/origin/dev', 'b1', '', '']), first), { name: 'dev', tips: ['a1', 'b1'] });
assert.deepEqual(baseOf(refs(['refs/heads/x', 'a1', '', ''], ['refs/heads/master', 'a2', '', '']), first), { name: 'master', tips: ['a2'] });
assert.deepEqual(baseOf(refs(['refs/heads/work', 'c0', '', '']), first), { name: 'work', tips: ['c0'] });
assert.deepEqual(baseOf('', { branch: '', head: 'c0' }), { name: '', tips: ['c0'] });
console.log('lands ok');

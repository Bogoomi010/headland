// node src/planet.check.ts
import assert from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { smoky, village } from './planet.ts';
import { THEME_KEYS, townArt } from './themes.ts';

// 가운데에서 바깥으로 도는 육각 칸 (시험용 섬 모양)
const D = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]], spiral: [number, number][] = [[0, 0]];
for (let k = 1; k <= 27; k++) { let q = -k, r = k; for (let i = 0; i < 6; i++) for (let j = 0; j < k; j++) { spiral.push([q, r]); q += D[i][0]; r += D[i][1]; } }
const who = (k: number) => (k % 7 === 3 ? 'Sam Lee' : k % 11 === 5 ? 'Jo Park' : 'Alex Kim');
const isle = (n: number, skip: string[] = []) => village(Array.from({ length: n }, (_, k) => 'c' + k), Array.from({ length: n }, (_, k) => who(k)), spiral.slice(0, n), new Set(skip));
const { art, mill } = JSON.parse(readFileSync(new URL('./assets/planet/art.json', import.meta.url), 'utf8'));
// 풍차 날개: 이어 붙인 그림의 크기가 장 크기 x 장 수 (PNG 머리의 너비, 높이). 연기는 집과 대장간에서만, 첫 집은 늘
for (const n of [12, 24, 48]) { const b = readFileSync(new URL(`./assets/life/mill${n}.png`, import.meta.url)); assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [mill[0] * n, mill[1]]); }
assert.ok(smoky(0, 'home_a_blue') && smoky(9, 'blacksmith') && !smoky(0, 'tent') && !smoky(0, 'well'));

for (let n = 1; n <= 700; n++) {
  const now = isle(n), ks = now.map((t) => t.k);
  assert.equal(new Set(ks).size, ks.length, `칸 하나에 그림 하나 (${n})`);
  for (const t of now) { assert.ok(t.k < n); assert.ok(art[t.art], `구운 그림이 있어야: ${t.art}`); }
  // 섬이 자라도 이미 놓인 것은 그 칸 그대로 (집만 그 사람의 commit 이 늘면 커짐)
  if (n > 1) for (const t of isle(n - 1)) { const same = now.find((x) => x.k === t.k); assert.ok(same && (same.art === t.art || /^(tent|home)/.test(t.art)), `${n}: ${t.k} ${t.art}`); }
}
assert.deepEqual(isle(1), [{ k: 0, art: 'tent' }]); // 첫 commit: 천막 하나
assert.ok(!isle(9).some((t) => t.art === 'well') && isle(14).some((t) => t.art === 'well')); // 우물은 작은 마을부터
assert.ok(!isle(59).some((t) => t.art === 'windmill') && isle(60).some((t) => t.art === 'windmill')); // 풍차는 큰 마을부터
assert.equal(isle(40).filter((t) => /^(tent|home)/.test(t.art)).length, 3); // 섬지기 세 명, 집 세 채
assert.ok(isle(40).some((t) => t.art.startsWith('home_b_'))); // commit 이 많은 섬지기는 큰 집
assert.ok(!isle(40, ['c0']).some((t) => t.k === 0)); // 비워 둘 칸(HEAD, 깃발)에는 그리지 않음
assert.deepEqual(isle(40, ['c0']).filter((t) => t.k), isle(40).filter((t) => t.k)); // 그래도 다른 것의 자리는 그대로
// 큰 섬일수록 마을이 큼: 집이 섬 크기를 따라 늘고, 대장간부터 성까지 차례로 생김
const homes = (n: number) => isle(n).filter((t) => /^(tent|home)/.test(t.art)).length, has = (n: number, a: string) => isle(n).some((t) => t.art === a);
assert.ok(homes(100) < homes(300) && homes(300) * 2 < homes(890) && homes(890) * 2 < homes(2250), [100, 300, 890, 2250].map(homes).join());
for (const [a, n] of [['blacksmith', 120], ['tavern', 180], ['tower', 300], ['castle', 1000]] as const) assert.ok(!has(n - 1, a) && has(n, a), a);
// 오래된 commit 이 빠지거나 끼어 순번이 밀려도 (다른 commit 이 같은 칸에) 그림의 자리는 그대로
const spots = (by: number) => village(Array.from({ length: 900 }, (_, k) => 'c' + (k + by)), Array.from({ length: 900 }, (_, k) => who(k + by)), spiral.slice(0, 900), new Set(), true).map((t) => t.k + t.art.replace(/^(tent|home).*/, 'home'));
for (const by of [1, 2, 5, 40]) assert.deepEqual(spots(by), spots(0));
// 밭은 모여 있음: 넉넉히 자란 섬에서 밭마다 이웃 칸에 밭이나 헛간이 있음
for (const n of [120, 300, 890, 2250]) {
  const field = isle(n).filter((t) => ['grain', 'dirt', 'barn'].includes(t.art)).map((t) => spiral[t.k]), near = (a: number[]) => field.some((b) => D.some(([q, r]) => a[0] + q === b[0] && a[1] + r === b[1]));
  assert.ok(field.length >= 5 && field.every(near), `${n}: 외딴 밭 ${field.filter((a) => !near(a)).length}/${field.length}`);
}
// worktree 테마: 가장 큰 섬까지 나오는 마을 그림이 모두 그 테마의 그림으로 바뀌고, 그 그림이 있음. 분재 정원은 마을 그림 그대로
const themed = JSON.parse(readFileSync(new URL('./assets/themes/art.json', import.meta.url), 'utf8')), all = new Set([1, 5, 40, 100, 890, 2250].flatMap((n) => isle(n)).map((t) => t.art));
assert.ok(all.size > 35, String(all.size));
for (const k of THEME_KEYS) for (const a of all) {
  const to = townArt(k, a);
  assert.ok(k === 'bonsai' ? to === a : themed[to] && existsSync(new URL(`./assets/themes/${to}.webp`, import.meta.url)), `${k} ${a} ${to}`);
}
console.log('planet ok');

// node src/planet.check.ts
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { village } from './planet.ts';

// 가운데에서 바깥으로 도는 육각 칸 (시험용 섬 모양)
const D = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]], spiral: [number, number][] = [[0, 0]];
for (let k = 1; k <= 7; k++) { let q = -k, r = k; for (let i = 0; i < 6; i++) for (let j = 0; j < k; j++) { spiral.push([q, r]); q += D[i][0]; r += D[i][1]; } }
const who = (k: number) => (k % 7 === 3 ? 'Sam Lee' : k % 11 === 5 ? 'Jo Park' : 'Alex Kim');
const isle = (n: number, skip: string[] = []) => village(Array.from({ length: n }, (_, k) => 'c' + k), Array.from({ length: n }, (_, k) => who(k)), spiral.slice(0, n), new Set(skip));
const art = JSON.parse(readFileSync(new URL('./assets/planet/art.json', import.meta.url), 'utf8')).art;

for (let n = 1; n <= 160; n++) {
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
console.log('planet ok');

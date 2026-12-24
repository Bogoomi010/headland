// 실행: node src/wind.check.ts
import assert from 'node:assert/strict';
import { postTo } from './life.ts';
import { popOf, sway, thumpAt, windAt, type Gust } from './wind.ts';

const g: Gust[] = [{ x: 0, y: 0, t0: 1000, p: 1 }];
// 사건이 없고 산들바람도 0 이면 바람이 없음, 사건 전에도
assert.equal(windAt(40, 0, 5000, 0, [], []), 0);
assert.equal(windAt(40, 0, 900, 0, g, []), 0);
// 산들바람은 세기를 넘지 않음
for (let t = 0; t < 60000; t += 97) assert.ok(Math.abs(windAt(t % 700, t % 300, t, 0.3, [], [])) <= 0.3);
// 돌풍은 가까운 곳에 먼저, 더 세게 닿고, 사건에서 멀어지는 쪽으로 불고, 다 지나면 정확히 0
const first = (x: number) => { for (let t = 1000; t < 9000; t += 5) if (windAt(x, 0, t, 0, g, []) !== 0) return t; return Infinity; };
const peak = (x: number) => Math.max(...Array.from({ length: 800 }, (_, j) => Math.abs(windAt(x, 0, 1000 + j * 5, 0, g, []))));
assert.ok(first(20) < first(80) && first(80) < first(200));
assert.ok(peak(20) > peak(80) && peak(80) > peak(200));
assert.ok(windAt(20, 0, 1350, 0, g, []) > 0 && windAt(-20, 0, 1350, 0, g, []) < 0);
assert.equal(windAt(20, 0, 9000, 0, g, []), 0);
assert.equal(thumpAt(20, 0, 9000, g), 0);
// 비행기가 지나는 동안에만 그 아래가 쓸림
const post = postTo(0, 0, [-300, -200, 600, 400], 0.4, 0.15), f = [{ x: 0, y: 0, t0: 0, post }];
assert.ok(Math.abs(windAt(0, 0, post.over, 0, [], f)) > 0.5);
assert.equal(windAt(0, 0, post.ms + 1, 0, [], f), 0);
// 나무: 돌풍에 휘었다가 넘어가지 않고 되돌아와 멎음. 걸음이 성겨도(15 FPS, 멈췄다 돌아옴) 터지지 않음
for (const dt of [1 / 144, 1 / 60, 1 / 15, 0.05]) {
  const s = { b: 0, v: 0 }; let top = 0;
  for (let t = 1000; t < 12000; t += dt * 1000) { sway(s, windAt(20, 0, t, 0, g, []), dt, 0.9); top = Math.max(top, Math.abs(s.b)); }
  assert.ok(top > 0.3 && top < 1.2, `휜 정도 ${top}`);
  assert.ok(Math.abs(s.b) < 0.01 && Math.abs(s.v) < 0.05, `멎음 ${s.b} ${s.v}`);
}
// 솟는 모습은 0 에서 시작해 1 로 이어짐
assert.deepEqual(popOf(0), [0, 0]);
assert.ok(popOf(0.001).every((n) => n >= 0 && n < 0.05) && popOf(1.399).every((n) => Math.abs(n - 1) < 0.002));
console.log('wind ok');

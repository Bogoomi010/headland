// 따라가는 카메라의 길 확인: node src/film.check.ts
import assert from 'node:assert/strict';
import { chase, filmPath, filmWait, frameOf, type Shot } from './film.ts';
import { postTo } from './life.ts';

const S = 11, M = { sail: 300, dock: 3200, unload: 3400, end: 5300 };
const close = (a: number[], x: number, y: number, r: number) => assert.ok(Math.hypot(a[0] - x, a[1] - y) <= r, `${a} 이 ${x},${y} 에서 ${r} 안이 아님`);
const shots: Shot[] = [
  { kind: 'commit', x: 100, y: 50, at: 300 },
  { kind: 'merge', x: 100, y: 50, at: 3150, sail: [-200, 0], from: [70, 40] },
  { kind: 'merge', x: 100, y: 50, at: 700, from: [80, 10] },
  { kind: 'fetch', x: 100, y: 50, at: 1300 },
];
const post = postTo(100, 50, [-142, -104, 484, 308], 0.2, 0.149);
shots.push({ kind: 'fetch', x: 100, y: 50, at: 1300 + post.over, post });
for (const s of shots) {
  const a = { ...s, wait: filmWait(s.kind) }, at = filmPath([a], S, M);
  close(at(a.wait + a.at)!, 100, 50, S * 4); // 새 칸이 솟을 때 그 칸을 보고 있음
  for (let ms = 0, p = at(0)!; ; ms += 16) { // 끊기지 않고 이어지며, 언젠가 끝남
    const q = at(ms);
    if (!q) { assert.ok(ms > a.wait + a.at + 1000 && ms < 15000); break; }
    assert.ok(q.every(Number.isFinite) && q[2] >= S * 9);
    if (!(a.post && ms > a.wait + a.at - 1300)) close(q, p[0], p[1], S * 1.5);
    p = q;
  }
}
// 배를 따라감: 떠날 때는 sail, 닿을 때는 from 가까이
const ship = filmPath([{ ...shots[1], wait: 0 }], S, M);
close(ship(0)!, -200, 0, S * 3);
close(ship(2600)!, 70, 40, S * 3);
// 여러 장면: 모두 한 화면에
const [cx, , w] = frameOf([{ x: 0, y: 0 }, { x: 400, y: 100 }], S);
assert.ok(cx === 200 && w > 400);
assert.ok(filmPath([shots[0], shots[1]], S, M)(5000));
assert.equal(filmPath([shots[0], shots[1]], S, M)(9000), null);
// 뒤쫓기: 넘치지 않고 닿음 (프레임이 고르지 않아도)
const s = [0], v = [0];
for (let j = 0; j < 200; j++) { chase(s, v, [10], j % 3 ? 0.008 : 0.05, 5.2); assert.ok(s[0] <= 10 + 1e-9); }
assert.ok(Math.abs(s[0] - 10) < 1e-3);
console.log('film ok');

// 섬 위의 바람: 나무, 깃발, 논이 얼마나 휘는지만 셈 (그리기는 components/TownWind.tsx).
// 평소에는 잔잔한 산들바람뿐이고, 사건(새 칸이 솟음, 상자가 놓임)이 나면 그 자리에서 바람이 둥글게 퍼져 가까운 것부터 차례로 휘었다가 가라앉음
import { flyAt, type Post } from './life.ts';
import { TILT } from './planet.ts';

export type Gust = { x: number; y: number; t0: number; p: number }; // t0 = 부는 시각 (ms), p = 세기 (1 = 새 칸이 솟을 때)
export type Flight = { x: number; y: number; t0: number; post: Post }; // 우편 비행기 (IslandSea 의 Splash): 지나는 아래가 쓸림
const SPEED = 95, REACH = 75; // 바람이 퍼지는 빠르기 (지도 길이 / 초), 세기가 반이 되는 거리
const LAST = 4000; // 돌풍 하나가 남기는 시간 (ms, 이 뒤로는 0)

/** 돌풍 g 가 (x, y) 에 닿은 뒤 지난 초 (아직이면 음수)와 거기서의 세기 */
const reach = (g: Gust, x: number, y: number, ms: number) => {
  const d = Math.hypot(x - g.x, (y - g.y) / TILT);
  return [(ms - g.t0) / 1000 - d / SPEED, g.p / (1 + (d / REACH) ** 2)];
};

/** ms 에 (x, y) 에 부는 바람 (오른쪽이 +, 새 칸 바로 옆이 약 1). calm = 산들바람의 세기 */
export function windAt(x: number, y: number, ms: number, calm: number, gusts: Gust[], flights: Flight[]): number {
  const t = ms / 1000;
  // 산들바람: 왼쪽에서 오른쪽으로 지나가는 긴 물결 (구름과 같은 쪽). 세기도 천천히 오르내려 한 번씩 멎음
  let w = calm * (0.5 + 0.5 * Math.sin(0.31 * t - 0.011 * x)) * (0.55 + 0.45 * Math.sin(1.25 * t - 0.04 * x - 0.022 * y));
  for (const g of gusts) {
    const [s, p] = reach(g, x, y, ms);
    if (s > 0 && s < LAST / 1000) w += (Math.abs(x - g.x) < 3 ? 0.5 : Math.sign(x - g.x)) * p * Math.min(1, s / 0.07) * Math.exp(-s / 0.3);
  }
  for (const f of flights) {
    const k = (ms - f.t0) / f.post.ms;
    if (k <= 0 || k >= 1) continue;
    const { d, r, past } = f.post, [ax, ay] = flyAt(k, [d, r, past]), [bx] = flyAt(Math.min(1, k + 0.01), [d, r, past]);
    w += Math.sign(bx - ax) * 0.95 * Math.exp(-(((x - f.x - ax) / 42) ** 2) - ((y - f.y - ay * TILT) / 34) ** 2);
  }
  return w;
}

/** 새 칸이나 상자가 놓인 울림: 닿은 순간 눌렸다 되튀는 정도 (0 = 가만히, + = 눌림) */
export function thumpAt(x: number, y: number, ms: number, gusts: Gust[]): number {
  let z = 0;
  for (const g of gusts) {
    const [s, p] = reach(g, x, y, ms);
    if (s > 0 && s < 1.2) z += p * Math.exp(-5.5 * s) * Math.sin(17 * s);
  }
  return z;
}

/** 휘는 것 하나의 한 걸음: b = 휜 정도, v = 그 속도 (고쳐 씀). 바람 w 쪽으로 끌리는 용수철이라 바람이 멎으면 몇 번 흔들리다 가라앉음. hz = 제 흔들림의 빠르기 */
export function sway(s: { b: number; v: number }, w: number, dt: number, hz: number) {
  const o = 2 * Math.PI * hz, n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
  for (let j = 0; j < n; j++) {
    s.v += (o * o * (w - s.b) - 2 * 0.15 * o * s.v) * h;
    s.b += s.v * h;
  }
}

/** 새로 생긴 것이 솟는 모습: 생긴 지 s 초의 [가로, 세로] 배율 (위로 늘어났다 눌리며 자리를 잡음) */
export function popOf(s: number): [number, number] {
  if (s <= 0) return [0, 0];
  if (s > 1.4) return [1, 1];
  const e = Math.exp(-6 * s), k = 1 - e * Math.cos(12 * s), q = 0.3 * e * Math.sin(12 * s);
  return [Math.max(0, k - q), Math.max(0, k + q)];
}
export const alive = (g: Gust, ms: number) => ms - g.t0 < LAST + 2000;

// 따라가는 카메라 (지도 설정의 "따라가는 카메라"): 한 번짜리 장면(IslandSea 의 Splashes, Trips)이 벌어지는 자리로 다가가 배, 비행기, 새 칸을 따라가고, 끝나면 보던 자리로 돌아감.
// 길(filmPath)은 장면의 시각만으로 정하고, 뒤쫓기는 useZoom 의 track 이 함 (chase)
import { flyAt, type Post } from './life.ts';
import { TILT } from './planet.ts';

export type Shot = { kind: 'commit' | 'merge' | 'fetch'; x: number; y: number; at: number; wait?: number; from?: number[]; sail?: number[]; post?: Post };
type Moor = { sail: number; dock: number; unload: number; end: number };

export const filmWait = (kind: Shot['kind']) => (kind === 'fetch' ? 975 : 650); // 카메라가 먼저 가 있도록 장면을 늦추는 시간 (ms)
const c01 = (x: number) => Math.max(0, Math.min(1, x));
const mix = (p: number[], q: number[], k: number) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];

/** 여러 칸(ps)이 한 화면에 들어오는 자리: [가운데 x, 가운데 y, 너비] (S = 칸 반지름) */
export function frameOf(ps: { x: number; y: number }[], S: number): number[] {
  const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return [(x0 + x1) / 2, (y0 + y1) / 2, Math.max(S * 14, (x1 - x0) * 1.2 + S * 10, (y1 - y0) * 2 + S * 16)];
}

/** 장면들을 따라가는 길: 카메라를 움직이기 시작한 뒤 ms 에 볼 곳 [가운데 x, 가운데 y, 보이는 너비]. 끝났으면 null */
export function filmPath(list: Shot[], S: number, M: Moor): (ms: number) => number[] | null {
  const a = list[0], wait = a.wait ?? 0;
  if (list.length > 1) {
    const f = frameOf(list, S), end = Math.max(...list.map((s) => (s.wait ?? 0) + (s.sail ? M.end : s.at + 2000)));
    return (ms) => (ms < end ? f : null);
  }
  const p = a.post, { from, sail } = a, closer = (ms: number) => 0.8 * c01((ms - wait - a.at) / 2600); // 다 온 뒤에도 아주 천천히 더 다가감
  if (a.kind === 'fetch') return (ms) => {
    const t = ms - wait;
    if (t > a.at + 2900) return null;
    if (!p || t > a.at - 1250) return [a.x, a.y - S, S * (11 - closer(ms))]; // 떨어지는 상자와 새 칸
    // 비행기: 뒤쫓느라 늦는 만큼 앞을 봄. 아직 멀리 있으면 칸 쪽에서 기다림
    const [x, y] = flyAt(c01((Math.min(p.over, t + 340)) / p.ms), [p.d, p.r, p.past]), dy = y * TILT - p.h, k = Math.min(1, (S * 17) / Math.hypot(x, dy));
    return [a.x + x * k, a.y + dy * k, S * 14];
  };
  if (from && sail) return (ms) => {
    const t = ms - wait, u = c01((t - M.sail) / (M.dock - M.sail)), e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2; // 배(moor)와 같은 속도
    if (t > M.end + 1300) return null;
    const near = M.unload - 700, q = mix(mix(sail, from, Math.min(1, e + 0.06)), [a.x, a.y], c01((t - near) / 700) * 0.65);
    return [q[0], q[1] - S, S * (t < near ? 14 : 10)];
  };
  return (ms) => (ms < wait + a.at + 3000 ? [a.x, a.y - S * 0.8, S * (10 - closer(ms))] : null);
}

/** 뒤쫓기 한 걸음: 감쇠가 딱 맞는 용수철 (넘치지 않음). s = 지금, v = 속도 (둘 다 고쳐 씀), g = 갈 곳, dt = 초, w = 빠르기 */
export function chase(s: number[], v: number[], g: number[], dt: number, w: number) {
  const k = Math.exp(-w * dt);
  for (let j = 0; j < s.length; j++) {
    const e = s[j] - g[j], q = (v[j] + w * e) * dt;
    v[j] = (v[j] - w * q) * k;
    s[j] = g[j] + (e + q) * k;
  }
}

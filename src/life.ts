// 카툰 바다에 가끔 지나가는 것(크라켄, 고래, 돌고래 떼, 갈매기, 물고기 그림자 떼, 바다거북, 병): 무엇이 언제 어디에 나올지만 정함. git 상태와는 무관한 분위기. 그리기는 components/SeaLife.tsx
import { TILT } from './planet.ts';
export type Kind = 'kraken' | 'whale' | 'dolphin' | 'gull' | 'fish' | 'turtle' | 'bottle';
export type Spot = { x: number; y: number; flip: boolean; sec: number; far: number; k: number }; // far = 갈매기가 가운데에서 날아가는 거리 (그림 px), k = 키운 배율
// 몸이 지나는 자리를 덮는 원들 [x, y, 반지름] (그림 px, 나오는 자리가 0, 0)
const line = (x0: number, y0: number, x1: number, y1: number, r: number, n: number) => Array.from({ length: n }, (_, j) => [x0 + ((x1 - x0) * j) / (n - 1), y0 + ((y1 - y0) * j) / (n - 1), r]);
// w = 나올 비중, sec = 길이, off = 섬 칸 가운데에서 띄울 거리 (칸 반지름의 배수)
const SPEC: Record<Kind, { w: number; sec: number; off: number; body: number[][] }> = {
  kraken: { w: 2, sec: 13, off: 4, body: line(-90, 0, 90, 0, 120, 3) },
  whale: { w: 2, sec: 13, off: 2.5, body: line(-130, 40, 80, -25, 75, 4) },
  dolphin: { w: 3, sec: 7, off: 2.5, body: line(-330, 45, 240, -80, 60, 8) },
  gull: { w: 3, sec: 0, off: 0, body: [] },
  fish: { w: 2, sec: 20, off: 2.5, body: line(-260, 60, 260, -55, 65, 7) },
  turtle: { w: 2, sec: 26, off: 2.5, body: line(-160, 64, 160, -64, 50, 5) },
  bottle: { w: 1, sec: 40, off: 2.5, body: line(-100, -15, 100, 15, 40, 4) },
};
// 멀리서 봐도 보이게 키우는 것: 그림에서의 너비 (그림 px). 화면에서 MIN px 보다 작으면 그만큼 키움. 나머지는 키우면 집보다 커져 그대로 둠
export const WIDE: Partial<Record<Kind, number>> = { kraken: 340, whale: 182 }, MIN = 40;
const KINDS = Object.keys(SPEC) as Kind[];

/** 다음 것이 나오기까지 (ms): 40초에서 80초. 생물마다 7~9분에 한 번꼴 */
export const gapMs = (rand: () => number) => 40_000 + rand() * 40_000;

/** 다음에 나올 것: 비중대로, 바로 앞에 나온 것은 빼고 */
export function nextKind(last: Kind | null, rand: () => number): Kind {
  const list = KINDS.filter((k) => k !== last);
  let v = rand() * list.reduce((a, k) => a + SPEC[k].w, 0);
  return list.find((k) => (v -= SPEC[k].w) < 0) ?? list[0];
}

/**
 * 나올 자리: 지금 보이는 범위(view = [x, y, 너비, 높이]) 안에 온전히 들어오고, 몸이 지나는 자리 전체가 섬 칸(cells)과 배가 다니는 길, 이름표(lanes)에서 떨어진 곳. 없으면 null (이번은 건너뜀).
 * 크라켄은 화면 바깥쪽에서, 찾은 자리 중 섬에서 가장 먼 곳. 갈매기는 하늘이라 섬을 가리지 않고 화면을 가로지름.
 * art = 그림 1px 의 지도 좌표, S = 칸 반지름, px = 화면 1px 의 지도 좌표
 * ponytail: 아무 데나 TRIES 번 찍어 봄 (바다가 아주 좁으면 있는 자리도 못 찾을 수 있음)
 */
const TRIES = 40;
export function place(kind: Kind, view: number[], cells: { x: number; y: number }[], lanes: number[][], art: number, S: number, px: number, rand: () => number): Spot | null {
  const [vx, vy, vw, vh] = view, { sec, off, body } = SPEC[kind], wide = WIDE[kind], k = wide ? Math.max(1, (MIN * px) / (wide * art)) : 1, one = art * k;
  if (kind === 'gull') {
    const far = vw / 2 + S * 9;
    return { x: vx + vw / 2, y: vy + vh * (0.3 + rand() * 0.4), flip: rand() < 0.5, sec: Math.min(30, Math.max(8, (far * 2) / (S * 3.7))), far: far / art, k };
  }
  let best: Spot | null = null, room = -1;
  for (let n = 0; n < TRIES; n++) {
    const flip = rand() < 0.5, u = rand(), v = rand(), x = vx + vw * u, y = vy + vh * v;
    if (kind === 'kraken' && Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) < 0.25) continue;
    let near = Infinity; // 섬 칸까지 남는 거리의 가장 작은 값
    const ok = body.every(([bx, by, br]) => {
      const cx = x + (flip ? -bx : bx) * one, cy = y + by * one, r = br * one;
      if (cx - r < vx || cx + r > vx + vw || cy - r < vy || cy + r > vy + vh) return false;
      for (const c of cells) near = Math.min(near, Math.hypot(c.x - cx, c.y - cy) - r - S * off);
      return near >= 0 && lanes.every((p) => Math.hypot(p[0] - cx, p[1] - cy) >= r + S);
    });
    if (!ok) continue;
    const spot = { x, y, flip, sec, far: 0, k };
    if (kind !== 'kraken') return spot;
    if (near > room) { best = spot; room = near; }
  }
  return best;
}

export const ORIGIN = -30; // origin 쪽 (도, 바닥에서 본 각도, y 아래로): 비행기가 오고 등대가 비추는 쪽 = 오른쪽 위
// 우편 비행기의 길 (바닥 좌표, 0, 0 = 상자를 떨어뜨릴 칸): d 만큼 곧게 와서 칸을 지나 past 만큼 더 가고, 왼쪽으로 반지름 r 의 반 바퀴를 돌아 온 쪽으로 나감. [x, y, 돈 비율]
export const flyAt = (k: number, [d, r, past]: number[]) => {
  const ux = -Math.cos((ORIGIN * Math.PI) / 180), uy = -Math.sin((ORIGIN * Math.PI) / 180), vx = uy, vy = -ux, turn = Math.PI * r, s = k * (2 * (d + past) + turn), a = d + past;
  if (s < a) return [ux * (s - d), uy * (s - d), 0];
  const w = Math.min(Math.PI, (s - a) / r), on = past + r * Math.sin(w) - Math.max(0, s - a - turn), side = r * (1 - Math.cos(w));
  return [ux * on + vx * side, uy * on + vy * side, w / Math.PI];
};
export type Post = { k: number; d: number; r: number; past: number; h: number; over: number; ms: number };
/** 칸 (x, y) 에 상자를 떨어뜨리러 오는 비행기: 보이는 범위(view) 밖에서 와서 over ms 에 그 위를 지나고 ms 에 다시 밖으로. px = 화면 1px 의 지도 길이, scale = 그림 1px 의 지도 길이. k = 그림 배율 (멀리서도 36px 로는 보이게) */
export function postTo(x: number, y: number, view: number[], px: number, scale: number): Post {
  const k = Math.max(scale, (36 * px) / 170), r = 260 * k, m = 220 * k, past = 0.3 * r, c = Math.cos((ORIGIN * Math.PI) / 180), s = -Math.sin((ORIGIN * Math.PI) / 180) * TILT;
  const d = Math.max(m, Math.min((view[0] + view[2] + m - x) / c, (y + 2 * r * TILT - view[1] + m) / s)), v = Math.max(view[2] * 0.34, d / 2.2) / 1000;
  return { k, d, r, past, h: 270 * k, over: d / v, ms: (2 * (d + past) + Math.PI * r) / v };
}

// 배 그림 (tools/planet/ship.py): 한 장의 크기(px), 한 바퀴를 나눈 장 수, 모형의 반 길이, 반 폭, 높이. 화물선은 카메라가 다가가 크게 보이므로 더 촘촘히
export const HULL = { boat: { w: 252, h: 232, ways: 48, size: [0.7, 0.32, 1.1] }, cargo: { w: 426, h: 344, ways: 96, size: [1.65, 0.46, 1] } };
/** 배의 뱃머리: 화면에서 (dx, dy) 로 가는 배를 방향마다 구운 그림(HULL) 가운데 이웃한 두 장으로. n = 몇 번째 그림, a = 진하기, m = 그 그림을 실제 방향으로 맞추는 변형 (svg matrix 의 앞 네 수).
 * 두 장을 겹쳐 서서히 넘기고(가운데에서는 둘 다 진함: 바다가 비쳐 보이지 않게) 도는 사이가 끊겨 보이지 않음 */
export function bow(dx: number, dy: number, { ways, size }: { ways: number; size: number[] }) {
  const r = Math.atan2(dy / TILT, dx), step = (2 * Math.PI) / ways, a = (r / step + ways) % ways, i = Math.floor(a), f = a - i;
  return [{ n: i % ways, a: Math.min(1, 2 - 2 * f), m: fit(i * step, r, size) }, { n: (i + 1) % ways, a: Math.min(1, 2 * f), m: fit((i + 1) * step, r, size) }];
}
// 바닥에서 본 방향 r 인 배의 길이, 폭, 높이 축이 화면에서 놓이는 쪽
const axes = (r: number, [l, b, h]: number[]) => [[l * Math.cos(r), l * Math.sin(r) * TILT], [-b * Math.sin(r), b * Math.cos(r) * TILT], [0, -h * Math.sqrt(1 - TILT * TILT)]];
// 방향 p 의 그림을 q 로: 세 축이 갈 자리에 가장 가까운 2x2 변형 (최소제곱). 화면에서 그냥 돌리면 돛대와 굴뚝이 기울고, 두 장이 겹쳐 두 겹으로 보임
function fit(p: number, q: number, size: number[]) {
  const s = axes(p, size), t = axes(q, size), sum = (u: number[][], j: number, k: number) => u.reduce((x, v, n) => x + v[j] * s[n][k], 0);
  const xx = sum(s, 0, 0), xy = sum(s, 0, 1), yy = sum(s, 1, 1), det = xx * yy - xy * xy, row = (j: number) => { const x = sum(t, j, 0), y = sum(t, j, 1); return [(x * yy - y * xy) / det, (y * xx - x * xy) / det]; };
  const [a, c] = row(0), [b, d] = row(1);
  return [a, b, c, d];
}

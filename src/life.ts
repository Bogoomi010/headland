// 카툰 바다에 가끔 지나가는 것(크라켄, 고래, 돌고래 떼, 갈매기, 물고기 그림자 떼, 바다거북, 병): 무엇이 언제 어디에 나올지만 정함. git 상태와는 무관한 분위기. 그리기는 components/SeaLife.tsx
export type Kind = 'kraken' | 'whale' | 'dolphin' | 'gull' | 'fish' | 'turtle' | 'bottle';
export type Spot = { x: number; y: number; flip: boolean; sec: number; far: number; k: number }; // far = 갈매기가 가운데에서 날아가는 거리 (그림 px), k = 키운 배율
// 몸이 지나는 자리를 덮는 원들 [x, y, 반지름] (그림 px, 나오는 자리가 0, 0)
const line = (x0: number, y0: number, x1: number, y1: number, r: number, n: number) => Array.from({ length: n }, (_, j) => [x0 + ((x1 - x0) * j) / (n - 1), y0 + ((y1 - y0) * j) / (n - 1), r]);
// w = 나올 비중, sec = 길이, off = 섬 칸 가운데에서 띄울 거리 (칸 반지름의 배수)
const SPEC: Record<Kind, { w: number; sec: number; off: number; body: number[][] }> = {
  kraken: { w: 1, sec: 13, off: 4, body: line(-90, 0, 90, 0, 120, 3) },
  whale: { w: 2, sec: 13, off: 2.5, body: line(-130, 40, 80, -25, 75, 4) },
  dolphin: { w: 3, sec: 7, off: 2.5, body: line(-330, 45, 240, -80, 60, 8) },
  gull: { w: 3, sec: 0, off: 0, body: [] },
  fish: { w: 2, sec: 20, off: 2.5, body: line(-260, 60, 260, -55, 65, 7) },
  turtle: { w: 1, sec: 26, off: 2.5, body: line(-160, 64, 160, -64, 50, 5) },
  bottle: { w: 1, sec: 40, off: 2.5, body: line(-100, -15, 100, 15, 40, 4) },
};
// 멀리서 봐도 보이게 키우는 것: 그림에서의 너비 (그림 px). 화면에서 MIN px 보다 작으면 그만큼 키움. 나머지는 키우면 집보다 커져 그대로 둠
export const WIDE: Partial<Record<Kind, number>> = { kraken: 340, whale: 182 }, MIN = 40;
const KINDS = Object.keys(SPEC) as Kind[];

/** 다음 것이 나오기까지 (ms): 1분 반에서 3분 반 */
export const gapMs = (rand: () => number) => 90_000 + rand() * 120_000;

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

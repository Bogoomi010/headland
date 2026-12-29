import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { HULL, bow, flyAt, gapMs, MIN, nextKind, place, postTo, WIDE, type Kind } from './life.ts';
import { TILT } from './planet.ts';

const S = 11, PX = (S * Math.sqrt(3)) / 2 / 64, KINDS: Kind[] = ['kraken', 'whale', 'dolphin', 'gull', 'fish', 'turtle', 'bottle'];
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// 몸 둘레 (life.ts 의 원들을 믿지 않고 시안에서 잰 그림 크기로): 왼쪽, 오른쪽, 위, 아래 (그림 px)
const SIZE: Partial<Record<Kind, number[]>> = { kraken: [-190, 190, -110, 110], turtle: [-190, 190, -90, 90], bottle: [-130, 130, -45, 45] };
const cells = Array.from({ length: 60 }, (_, i) => ({ x: (i % 10) * 19 - 90, y: Math.floor(i / 10) * 11 - 30 }));
const view = [-400, -250, 800, 500], lanes = Array.from({ length: 30 }, (_, i) => [100 + i * 10, 40 + i * 6]);
const found: Partial<Record<Kind, number>> = {};
for (const k of KINDS) for (let n = 0; n < 200; n++) {
  const p = place(k, view, cells, lanes, PX, S, 0.1, rand);
  if (!p) continue;
  found[k] = (found[k] ?? 0) + 1;
  if (k === 'gull') { assert(p.far * PX > view[2] / 2, '갈매기는 화면 밖에서 들어와 밖으로'); continue; }
  const z = SIZE[k];
  if (z) {
    const [a, b] = p.flip ? [-z[1], -z[0]] : z, box = [p.x + a * PX, p.x + b * PX, p.y + z[2] * PX, p.y + z[3] * PX];
    for (const c of cells) assert(!(c.x + S > box[0] && c.x - S < box[1] && c.y + S > box[2] && c.y - S < box[3]), `${k}: 섬 칸에 걸침`);
    for (const l of lanes) if (k !== 'kraken') assert(Math.hypot(l[0] - p.x, l[1] - p.y) > S, `${k}: 뱃길 위`);
  }
  if (k === 'kraken') assert(Math.min(...cells.map((c) => Math.hypot(c.x - p.x, c.y - p.y))) > S * 6, '크라켄은 섬에서 멀리');
}
for (const k of KINDS) assert((found[k] ?? 0) > 100, `${k}: 넓은 바다에서는 자리를 찾음 (${found[k] ?? 0}/200)`);
// 바다가 없으면(섬만 보이게 확대) 갈매기만
for (const k of KINDS) assert.equal(!!place(k, [-60, -20, 100, 40], cells, [], PX, S, 0.1, rand), k === 'gull');
// 멀리서 보면 크라켄과 고래만 화면 MIN px 로 커지고, 커진 몸으로도 섬을 피함. 가까이서는 그대로
const far = new Set<Kind>();
for (const k of KINDS) for (let n = 0; n < 400; n++) {
  const px = 3, p = place(k, [-300, -190, 600, 380], cells, [], PX, S, px, rand), w = WIDE[k];
  if (!p) continue;
  far.add(k);
  if (!w) { assert.equal(p.k, 1); continue; }
  assert(p.k > 1 && Math.abs((w * PX * p.k) / px - MIN) < 0.01, `${k}: 화면에서 ${MIN}px`);
  for (const c of cells) assert(Math.hypot(c.x - p.x, c.y - p.y) > (w / 2) * PX * p.k * 0.6 + S, `${k}: 커진 몸이 섬에 걸침`);
  assert.equal(place(k, view, cells, [], PX, S, 0.1, rand)?.k ?? 1, 1);
}
assert.equal(far.size, KINDS.length, '멀리서도 자리를 찾음');
// 순서: 같은 것이 이어지지 않고, 모두 나오고, 간격은 40초에서 80초, 생물은 저마다 평균 10분 안에 한 번
let last: Kind | null = null;
const seen = new Map<Kind, number>();
let all = 0;
for (let n = 0; n < 20000; n++) { const k = nextKind(last, rand); assert.notEqual(k, last); seen.set((last = k), (seen.get(k) ?? 0) + 1); const g = gapMs(rand); assert(g >= 40_000 && g <= 80_000); all += g; }
for (const k of KINDS) assert(all / (seen.get(k) ?? 0) < (k === 'bottle' ? 20 : 10) * 60_000, `${k}: 너무 드묾`);
const art = JSON.parse(readFileSync(new URL('./assets/life/art.json', import.meta.url), 'utf8'));
for (const k of Object.keys(art)) assert(readFileSync(new URL(`./assets/life/${k}.png`, import.meta.url)).length > 0);
// 우편 비행기: 화면 밖에서 와서 over 에 칸 바로 위를 지나고, 끊기지 않게 돌아 온 쪽 화면 밖으로 나감. 상자가 놓이기까지 3.5초를 넘지 않고, 멀리서도 36px
for (const view of [[0, 0, 1000, 600], [-300, 50, 120, 90], [0, 0, 4000, 1500]]) for (const [a, b] of [[0.05, 0.05], [0.5, 0.5], [0.05, 0.95], [0.95, 0.05], [0.95, 0.95]]) {
  const [vx, vy, vw, vh] = view, x = vx + vw * a, y = vy + vh * b, px = vw / 1000, p = postTo(x, y, view, px, 0.149), v = [p.d, p.r, p.past], at = (ms: number) => { const [q, w] = flyAt(ms / p.ms, v); return [x + q, y + w * TILT]; };
  const half = 85 * p.k, out = ([q, w]: number[]) => q - half > vx + vw || w + half < vy;
  assert(out(at(0)) && out(at(p.ms)), '화면 밖에서 와서 화면 밖으로');
  const [q, w] = at(p.over); assert(Math.hypot(q - x, w - y) < 1e-6 * vw, '상자를 떨어뜨리는 때 칸 바로 위');
  assert(p.over + 1300 <= 3501 && p.k * 170 >= 36 * px - 1e-9);
  let was = flyAt(0, v), far = 0;
  for (let j = 1; j <= 400; j++) { const n = flyAt(j / 400, v), step = Math.hypot(n[0] - was[0], n[1] - was[1]); far = Math.max(far, step); assert(n[2] >= was[2]); was = n; }
  assert(far < ((2 * (p.d + p.past) + Math.PI * p.r) / 400) * 1.01, '길이 끊기지 않음'); assert.equal(was[2], 1);
}
const strip = readFileSync(new URL('./assets/life/plane.png', import.meta.url)); assert.deepEqual([strip.readUInt32BE(16), strip.readUInt32BE(20)], [110 * 24, 110]);
// 뱃머리: 바닥에서 본 방향의 그림 (화면 세로는 TILT 로 눌림). 한 바퀴를 조금씩 돌 때 진하기가 튀지 않고 늘 한 장은 다 진함, 그림 파일이 모두 있음.
// 두 장을 맞춘 뒤 뱃머리, 고물, 돛대나 굴뚝 꼭대기가 실제 자리에서 벗어난 거리(진하기를 곱함)는 배의 반 길이의 most 이내 (구운 그림에서 4px 쯤): 두 겹으로 보이지 않게
for (const [name, most, tops] of [['boat', 0.06, [[0.7, 0.3], [-0.7, 0.3], [0, 1.7]]], ['cargo', 0.03, [[1.65, 0.3], [-1.65, 0.3], [-1.3, 1.4]]]] as const) {
  const ship = HULL[name], step = (2 * Math.PI) / ship.ways;
  for (const [dx, dy, turn] of [[1, 0, 0], [0, 1, 2], [-1, 0, 4], [0, -1, 6], [1, TILT, 1]]) { const [p, q] = bow(dx * 5, dy * 5, ship), near = q.a > p.a ? q : p; assert.equal(near.n, (turn * ship.ways) / 8); assert(near.m.every((x, k) => Math.abs(x - [1, 0, 0, 1][k]) < 1e-6), '구운 방향에서는 그대로'); }
  const see = (r: number, [l, h]: readonly number[]) => [l * Math.cos(r), l * Math.sin(r) * TILT - h * Math.sqrt(1 - TILT * TILT)];
  const show = (r: number) => {
    const two = bow(Math.cos(r), Math.sin(r) * TILT, ship); assert(Math.max(two[0].a, two[1].a) === 1 && two[0].n !== two[1].n);
    for (const { n, m, a } of two) for (const at of tops) { const [x, y] = see(n * step, at), [u, v] = see(r, at), off = (a * Math.hypot(m[0] * x + m[2] * y - u, m[1] * x + m[3] * y - v)) / ship.size[0]; assert(off < most, `${name} ${at}: ${off}`); }
    return new Map(two.map((t) => [t.n, t.a]));
  };
  let was = show(0);
  for (let n = 1; n <= 7200; n++) { const now = show((n / 7200) * 2 * Math.PI); for (const k of new Set([...was.keys(), ...now.keys()])) assert(Math.abs((was.get(k) ?? 0) - (now.get(k) ?? 0)) < 0.03, '방향 그림이 서서히 넘어감'); was = now; }
  for (let i = 0; i < ship.ways; i++) assert.equal(readFileSync(new URL(`./assets/ships/${name}_${i}.webp`, import.meta.url)).toString('latin1', 8, 12), 'WEBP');
}
console.log('life ok');

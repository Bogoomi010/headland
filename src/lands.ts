// worktree 대륙: checkout 한 branch 의 섬을 둘러싼 땅, 큰 건물 터, 공사 칸(변경 파일), 장식 자리. 섬이 없는 worktree(새 branch, HEAD 분리)는 저만의 작은 대륙
import { NEIGHBORS, cellKey, jitter, type Cell } from './islands.ts';
import type { Slot } from './themes.ts';

export const SITES = 6; // 공사 칸 수 (변경 파일이 더 많으면 마지막 칸에 나머지 수)
const UP = 5; // 큰 건물이 위로 가리는 줄 수
export type Plan = { ground: Cell[]; foot: Cell[]; plot: Cell | null; sites: Cell[]; props: { c: Cell; s: Slot }[] }; // foot = 다른 땅이 들어오면 안 되는 칸 (땅과 건물 높이)
/** i = 대륙이 둘러싼 섬 번호, 섬이 없으면 -1. home = 섬이 없을 때 HEAD 칸 */
export type Land = Plan & { path: string; i: number; home: Cell | null };

const x = (c: Cell) => c[0] + c[1] / 2;
const gap = (a: Cell, b: Cell) => { const q = a[0] - b[0], r = a[1] - b[1]; return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)); };
export const shift = (c: Cell, d: Cell): Cell => [c[0] + d[0], c[1] + d[1]];
export const around = (c: Cell): Cell[] => [c, ...NEIGHBORS.map((d) => shift(c, d))];
const above = (c: Cell, r: number): Cell[] => Array.from({ length: UP }, (_, k) => k + 1).flatMap((k) => Array.from({ length: r * 2 + 2 }, (_, j): Cell => [Math.ceil(c[0] - r + k / 2) + j, c[1] - k]).filter((m) => Math.abs(x(m) - x(c)) <= r));

/**
 * 섬 칸(isle, 비어 있으면 섬 없는 대륙) 둘레의 땅. 큰 건물 터는 섬 뒤(위)에 두어 commit 칸을 가리지 않고, 공사 칸은 섬 오른쪽에 풀밭 한 칸을 띄움.
 * plot false = 큰 건물 없음 (갈라져 나오지 않은 기본 branch)
 */
export function plan(isle: Cell[], plot = true): Plan {
  const mine = new Set(isle.map(cellKey)), near = new Map<string, Cell>(), rim = new Map<string, Cell>(); // 섬에서 한 칸, 두 칸
  for (const c of isle) for (const m of around(c)) if (!mine.has(cellKey(m))) near.set(cellKey(m), m);
  for (const c of near.values()) for (const m of around(c)) if (!mine.has(cellKey(m)) && !near.has(cellKey(m))) rim.set(cellKey(m), m);
  const mid = isle.reduce((s, c) => [s[0] + x(c) / isle.length, s[1] + c[1] / isle.length], [0, 0]), top = Math.min(...isle.map((c) => c[1]));
  const best = (cs: Cell[], score: (c: Cell) => number) => cs.reduce<Cell | null>((a, c) => (!a || score(c) < score(a) ? c : a), null);
  const at = !plot ? null : isle.length ? best([...rim.values()].filter((c) => c[1] < mid[1] && above(c, 2).every((m) => !mine.has(cellKey(m)))), (c) => Math.abs(x(c) - mid[0]) + (c[1] - top) * 0.1) : ([0, 0] as Cell);
  const tall = new Set(at ? above(at, 2).map(cellKey) : []);
  const open = (c: Cell) => !mine.has(cellKey(c)) && !near.has(cellKey(c)) && !tall.has(cellKey(c)) && !(at && gap(c, at) < 2);
  const ring = isle.length ? [...rim.values()] : around([0, 0]).flatMap(around);
  const from = best(ring.filter(open), (c) => Math.abs(c[1] - mid[1] - 0.5) * 0.6 - x(c)) ?? shift(isle[0] ?? [0, 0], [3, 0]);
  const pool: Cell[] = [];
  for (let q = -4; q <= 4; q++) for (let r = -4; r <= 4; r++) { const c = shift(from, [q, r]); if (gap(c, from) <= 4 && open(c)) pool.push(c); }
  const sites = pool.sort((a, b) => gap(a, from) - gap(b, from) || a[1] - b[1] || a[0] - b[0]).slice(0, SITES);
  const land = new Map<string, Cell>();
  for (const c of [...isle, ...(at ? around(at) : []), ...sites]) for (const m of around(c)) land.set(cellKey(m), m);
  // 움푹 팬 칸을 메워 둥글게
  for (let k = 0; k < 2; k++) for (const c of [...land.values()]) for (const m of around(c)) if (!land.has(cellKey(m)) && NEIGHBORS.filter((d) => land.has(cellKey(shift(m, d)))).length > 3) land.set(cellKey(m), m);
  const ground = [...land.values()], o = isle[0] ?? [0, 0], busy = new Set([...isle, ...sites, ...(at ? around(at) : [])].map(cellKey));
  // 장식: 두 칸 넘게 떨어뜨리고, 바로 뒤에 commit 칸이나 공사 칸이 있는 자리는 비움 (가리지 않게). 섬 씨앗에서 잰 자리로 골라 섬이 옮겨도 그대로
  const props: Plan['props'] = [], kinds: Slot[] = ['ta', 'ha', 'tb', 'prop', 'hb', 'ta', 'shop', 'tb', 'hc'];
  const wild = ground.filter((c) => !busy.has(cellKey(c)) && !tall.has(cellKey(c)) && [[0, -1], [1, -1], [1, -2]].every((d) => { const k = cellKey(shift(c, d as Cell)); return !busy.has(k) || (at && gap(shift(c, d as Cell), at) < 2); }));
  const luck = (c: Cell) => jitter([c[0] - o[0], c[1] - o[1]]);
  for (const c of wild.sort((a, b) => luck(a) - luck(b))) if (props.length < 60 && props.every((p) => gap(p.c, c) > 1)) props.push({ c, s: kinds[props.length % kinds.length] });
  // 이웃 땅과는 바다 두 칸 넘게: 절벽과 얕은 바다가 겹치지 않게
  const foot = new Map([...ground.flatMap(around), ...(at ? above(at, 2) : [])].map((c) => [cellKey(c), c]));
  return { ground, foot: [...foot.values()], plot: at, sites, props };
}
export const move = (p: Plan, d: Cell): Plan => ({ ground: p.ground.map((c) => shift(c, d)), foot: p.foot.map((c) => shift(c, d)), plot: p.plot && shift(p.plot, d), sites: p.sites.map((c) => shift(c, d)), props: p.props.map((q) => ({ ...q, c: shift(q.c, d) })) });

/** 섬 없는 대륙의 자리: home 에서 가까운 순서로, 이미 있는 땅(taken)과 바다 한 칸 넘게 떨어지는 첫 자리. 고른 자리를 taken 에 더함 */
export function settle(home: Cell, taken: Set<string>): Plan {
  const p = plan([]), free = (c: Cell) => around(c).every((m) => !taken.has(cellKey(m)));
  // ponytail: 가까운 고리부터 모든 칸을 훑음. commit 3000개(반지름 약 31칸) 섬의 가운데에서도 몇 천 칸이라 충분
  for (let d = 0; ; d++) for (let q = -d; q <= d; q++) for (let r = Math.max(-d, -q - d); r <= Math.min(d, -q + d); r++) {
    if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) !== d) continue;
    const by = shift(home, [q, r]);
    if (d < 200 && !p.foot.every((c) => free(shift(c, by)))) continue;
    const got = move(p, by);
    for (const c of got.foot) taken.add(cellKey(c));
    return got;
  }
}

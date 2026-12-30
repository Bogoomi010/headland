// worktree 섬 (worktree 화면, TreeMap): 섬의 땅과 나무 자리, 섬들의 자리, 변경량을 셀 기준 branch
import { cellKey, defaultRef, jitter, NEIGHBORS, parseRefs, type Cell } from './islands.ts';
import { splitRemote } from './push.ts';

const gap = ([q, r]: Cell) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)); // 가운데 칸에서 몇 칸
const around = (c: Cell): Cell[] => NEIGHBORS.map((d) => [c[0] + d[0], c[1] + d[1]]);
export const disc = (n: number): Cell[] => { const out: Cell[] = []; for (let r = -n; r <= n; r++) for (let q = -n; q <= n; q++) if (gap([q, r]) <= n) out.push([q, r]); return out; };

/** 섬 하나의 땅(가운데가 0, 0)과 나무 자리. seed = worktree 폴더: 섬마다 바닷가가 조금씩 다르고, 언제 그려도 같은 모양 */
export function isle(seed: string): { ground: Cell[]; trees: Cell[] } {
  let n = 7;
  for (const ch of seed) n = (n * 31 + ch.charCodeAt(0)) % 9973;
  const luck = (c: Cell) => jitter([c[0] + n, c[1] - n * 2]);
  const rim = disc(3).filter((c) => gap(c) === 3).sort((a, b) => luck(a) - luck(b)).slice(0, 9);
  const land = new Map([...disc(2), ...rim].map((c) => [cellKey(c), c]));
  for (const c of disc(3)) if (!land.has(cellKey(c)) && around(c).filter((m) => land.has(cellKey(m))).length > 3) land.set(cellKey(c), c); // 움푹 팬 칸을 메움
  const trees: Cell[] = [];
  // 나무는 바닷가에만, 건물 바로 앞(아래)은 비움 (건물을 가리지 않게)
  for (const c of [...land.values()].filter((m) => gap(m) >= 2 && !(m[1] > 0 && Math.abs(m[0] + m[1] / 2) < 1.5)).sort((a, b) => luck(b) - luck(a))) {
    if (trees.length < 6 && trees.every((t) => gap([t[0] - c[0], t[1] - c[1]]) > 1)) trees.push(c);
  }
  return { ground: [...land.values()], trees };
}

/** 섬 n 개의 자리: 첫 섬(원래 폴더)이 가운데, 나머지는 가까운 자리부터. shape = 지도 칸의 가로세로 비: 넓으면 옆을, 좁고 길면 위아래를 먼저, 납작한 띠면(탐색기 위아래에 붙임) 한 줄로. 섬이 늘어도 앞의 섬은 제자리. 단위는 섬 간격 */
export function spots(n: number, shape = 1.3): [number, number][] {
  const tall = shape < 1, flat = shape > 4, k = flat ? n : Math.ceil(Math.sqrt(n) * (tall ? 1.5 : 1)) + 1, all: [number, number][] = [];
  for (let r = -k; r <= k; r++) for (let q = -k; q <= k; q++) all.push([q + (r % 2 ? 0.5 : 0), r]);
  const far = ([x, y]: [number, number]) => Math.hypot(tall ? x * 2 : flat ? x / 10 : x / 1.3, y);
  return all.sort((a, b) => far(a) - far(b) || b[0] - a[0] || b[1] - a[1]).slice(0, n);
}

/** 변경량의 기준: 원격의 기본 branch, 없으면 main, master, 그것도 없으면 원래 폴더의 branch. raw = REF_ARGS 출력. tips = 그 로컬과 원격 branch 의 끝 */
export function baseOf(raw: string, first?: { branch: string; head: string }): { name: string; tips: string[] } {
  const refs = parseRefs(raw), def = defaultRef(raw), local = (s: string) => refs.find((r) => r.local && r.name === s);
  const name = def ? splitRemote(def).branch : (local('main') ?? local('master'))?.name ?? first?.branch ?? '';
  const tips = [local(name)?.tip, def ? refs.find((r) => !r.local && r.name === def)?.tip : undefined].flatMap((h) => h ?? []);
  return { name, tips: tips.length || !first ? [...new Set(tips)] : [first.head] };
}

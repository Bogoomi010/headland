// git planet: 섬(branch) 위의 마을. 칸 = commit, 주민(섬지기) = commit 작성자. 무엇을 어느 칸에 그릴지만 정함 (그림은 src/assets/planet, tools/planet/bake.py)
import type { Cell } from './islands';

export const TILT = 0.669; // 지도를 내려다보는 각도 42도의 sin: 세로를 이만큼 눌러 그림 (구운 그림과 같은 각도, bake.py 의 PITCH)
const HOMES = 6; // 섬지기의 첫 집은 먼저 온 HOMES 명까지 (큰 섬의 나머지 집은 아래 FILL)
const BEACH = 3; // 바닷가(최근 칸)에는 마을 시설을 두지 않음 (집은 둠)
const TEAMS = ['blue', 'red', 'yellow', 'green']; // 지붕 색 (own.py 의 ROOFS)
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const hash = (s: string) => [...s].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 7);

// 마을 시설: [먼저 놓으려는 칸 순번(오래된 commit 부터), 그림, 섬의 commit 이 몇 개가 되면 생기는지, 큰 그림인지(이웃 칸을 비움)]
// 섬이 자라는 단계: 빈 터(1~3) → 외딴집(4~9) → 작은 마을(10~24) → 마을(25~59) → 큰 마을(60~)
const TABLE: [number, string, number, boolean?][] = [
  [1, 'tree_a', 2], [5, 'well', 10], [7, 'rock_a', 9], [9, 'wheelbarrow', 12], [11, 'tree_b', 12],
  [15, 'lumbermill', 25, true], [17, 'lumber', 25], [24, 'tree_a', 28], [28, 'rock_b', 32],
  [30, 'windmill', 60, true], [34, 'mountain', 60, true], [36, 'market', 60, true], [38, 'tree_b', 42], [44, 'trees', 48, true], [47, 'rock_c', 50],
  [50, 'church', 60, true], [55, 'tree_a', 60], [58, 'stump', 62], [66, 'rock_a', 70], [70, 'hill', 75, true],
];
// 큰 섬에만 생기는 건물: 대장간부터 대성당까지 섬이 커지는 순서로 하나씩
const GRAND: typeof TABLE = [
  [78, 'blacksmith', 120, true], [90, 'tavern', 180, true], [97, 'hall', 220, true], [104, 'fountain', 260, true], [110, 'tower', 300, true], [118, 'fair', 350, true], [126, 'bell', 420, true], [134, 'mine', 500, true],
  [142, 'library', 600, true], [152, 'archery', 700, true], [162, 'observatory', 800, true], [174, 'barracks', 900, true], [188, 'castle', 1000, true], [204, 'cathedral', 1500, true],
];
const WILD = ['tree_a', 'rock_b', 'tree_b', 'trees', 'stump', 'tree_a', 'rock_c', 'hill']; // TABLE 뒤로는 6칸마다 차례로
const MORE = ['windmill', 'market', 'tavern', 'fountain', 'lumbermill', 'church', 'tower_b', 'blacksmith', 'bell', 'fair', 'library']; // 더 큰 섬은 36칸마다 하나씩 더 (섬이 그 순번의 3배가 되면)
// 섬이 FILL 칸을 넘으면 마을이 섬 크기에 비례해 넓어짐: 빈칸마다 무엇이 언제 들어올지는 칸의 순번으로 정해 둠
// (commit 의 hash 로 정하면, 지도가 읽는 최근 3000개 밖으로 오래된 commit 이 빠져 순번이 밀릴 때마다 집이 옮겨 감).
// 순번의 3.5배가 되면 집(그 commit 을 만든 섬지기의). 그래서 집은 가운데 약 1/3.5 까지 퍼짐
const FILL = 90;

// 섬지기의 집: 그 사람이 이 섬에 만든 commit 수(count)로 천막, 작은 집, 큰 집. team = 지붕 색 (작성자 이름에서)
const homeOf = (count: number, team: string) => (count < 3 ? 'tent' : count < 10 ? `home_a_${team}` : `home_b_${team}`);

const mix = (k: number) => Math.imul(k + 1, 0x9e3779b1) >>> 7;
/** 굴뚝에서 연기가 나는 집: 대장간, 섬의 첫 집, 나머지 집은 약 다섯 채 중 하나 */
export const smoky = (k: number, art: string) => art === 'blacksmith' || (/^home_/.test(art) && (k === 0 || mix(k) % 5 === 0));
const apart = (a: Cell, b: Cell) => { const q = a[0] - b[0], r = a[1] - b[1]; return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)); };
/**
 * 농지: 밭은 한 덩어리씩 모여 있음. 칸 순번 → 그 덩어리의 가운데 칸 순번. 첫 농지는 마을 옆(처음 칸에서 3칸), 다음부터는 마을에서 6칸, 서로 FARM 칸 넘게 떨어진 첫 칸마다.
 * 덩어리 = 가운데와 이웃 칸, 그 바깥 칸의 반쯤. 가운데는 더 오래된 칸만 보고 정하므로 섬이 자라도 그대로
 */
const FARM = 8;
export function farms(cells: Cell[]): Map<number, number> {
  const at = new Map(cells.map((c, k) => [c[0] + ',' + c[1], k])), hubs: number[] = [], out = new Map<number, number>();
  cells.forEach((c, k) => {
    const d = apart(c, cells[0]);
    if (hubs.length ? k < 60 || d < 6 || hubs.some((h) => apart(cells[h], c) < FARM) : d !== 3) return;
    hubs.push(k);
    for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) {
      const j = at.get(c[0] + q + ',' + (c[1] + r)), far = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
      if (j !== undefined && (far < 2 || (far === 2 && mix(j) % 2))) out.set(j, k);
    }
  });
  return out;
}

export type Thing = { k: number; art: string }; // k = 섬 안 칸 순번
/**
 * 섬 하나에 그릴 것. commits = 섬의 commit (오래된 순), authors = 그 작성자, cells = 그 칸, skip = 비워 둘 칸의 commit (HEAD, 깃발), cut = 더 오래된 commit 을 읽지 않아 순번이 밀리는 섬.
 * 무작위가 아니라 표대로: 집은 섬지기가 그 섬에 처음 commit 한 칸, 밭은 farms 의 덩어리, 시설은 TABLE 의 칸부터 뒤로 가며 비어 있고 큰 그림과 이웃하지 않는 첫 칸.
 * 큰 섬은 그 사이 빈칸을 집으로 채움 (FILL). cut 인 큰 섬은 처음 commit 한 칸을 알 수 없어 섬지기의 첫 집을 따로 두지 않음 (밀릴 때마다 시설까지 옮겨 가지 않게).
 * 자리는 그 칸보다 오래된 칸만 보고 정하므로 섬이 자라도, HEAD 와 깃발이 옮겨도 이미 놓인 것은 그 칸 그대로 (skip 은 그릴지만 정함)
 */
export function village(commits: string[], authors: string[], cells: Cell[], skip: Set<string>, cut = false): Thing[] {
  const n = commits.length, at = new Map(cells.map((c, k) => [c[0] + ',' + c[1], k]));
  const count = new Map<string, number>(), home = new Map<number, string>();
  for (const a of authors) count.set(a, (count.get(a) ?? 0) + 1);
  if (!cut || n < FILL) authors.forEach((a, k) => { if (home.size < HOMES && ![...home.values()].includes(a)) home.set(k, a); });
  const big = new Set<number>(), taken = new Set<number>(home.keys()), farm = farms(cells);
  // 칸 k 에 놓을 수 있는지: 이웃한 더 오래된 칸에 큰 그림이 없고, 큰 그림이면 이웃한 더 오래된 칸이 모두 비어 있어야
  const free = (k: number, wide: boolean) => !taken.has(k) && !(farm.get(k)! <= k) && DIRS.every(([q, r]) => {
    const j = at.get(cells[k][0] + q + ',' + (cells[k][1] + r));
    return j === undefined || j > k || !(big.has(j) || (wide && taken.has(j)));
  });
  const plan = [...TABLE, ...GRAND];
  for (let k = 76, w = 0; k < n; k += 6, w++) plan.push([k, WILD[w % WILD.length], k + BEACH + 1, WILD[w % WILD.length] === 'trees' || WILD[w % WILD.length] === 'hill']);
  for (let k = 222, w = 0; k < n; k += 36, w++) plan.push([k, MORE[w % MORE.length], k * 3, true]);
  plan.sort((a, b) => a[0] - b[0]);
  const out: Thing[] = [...home].filter(([k]) => !skip.has(commits[k])).map(([k, a]) => ({ k, art: homeOf(count.get(a)!, TEAMS[Math.abs(hash(a)) % TEAMS.length]) }));
  let last = -1;
  for (const [want, art, from, wide] of plan) {
    let k = Math.max(want, last + 1);
    while (k < n && !free(k, !!wide)) k++;
    if (k >= n) break;
    last = k; taken.add(k); if (wide) big.add(k);
    if (n >= from && k < n - BEACH && !skip.has(commits[k])) out.push({ k, art });
  }
  // 밭은 농지의 가운데와 그 칸이 모두 생기면 (둘째 농지부터는 섬이 그 2배가 되면). 홀로 떨어진 밭은 두지 않음. 큰 섬의 농지 가운데에는 헛간
  const field = new Set([...farm].filter(([k, hub]) => !taken.has(k) && n >= (hub < 60 ? Math.max(k, hub) + BEACH + 1 : Math.max(k, hub) * 2)).map(([k]) => k));
  for (const k of field) {
    if (skip.has(commits[k]) || !DIRS.some(([q, r]) => field.has(at.get(cells[k][0] + q + ',' + (cells[k][1] + r)) ?? -1))) continue;
    out.push({ k, art: k >= 60 && farm.get(k) === k && mix(k) % 3 ? 'barn' : mix(k) % 5 ? 'grain' : 'dirt' });
  }
  if (n >= FILL) for (let k = 0; k * 3.5 <= n; k++) {
    if (taken.has(k) || farm.has(k) || skip.has(commits[k]) || [0, -1].some((q) => big.has(at.get(cells[k][0] + q + ',' + (cells[k][1] + 1)) ?? -1))) continue; // 큰 그림 바로 뒤는 가려지므로 비움
    const h = mix(k), role = h % 20, c = count.get(authors[k])!;
    if (role < 9) out.push({ k, art: homeOf(h & 32 ? c : Math.min(c, 9), TEAMS[Math.abs(hash(authors[k])) % TEAMS.length]) });
    else if (role === 9) out.push({ k, art: ['well', 'lumber', 'wheelbarrow'][(h >> 6) % 3] });
  }
  return out;
}

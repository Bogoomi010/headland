// git planet: 섬(branch) 위의 마을. 칸 = commit, 주민(섬지기) = commit 작성자. 무엇을 어느 칸에 그릴지만 정함 (그림은 src/assets/planet, tools/planet/bake.py)
import type { Cell } from './islands';

export const TILT = 0.669; // 지도를 내려다보는 각도 42도의 sin: 세로를 이만큼 눌러 그림 (구운 그림과 같은 각도, bake.py 의 PITCH)
const HOMES = 6; // ponytail: 섬마다 집은 먼저 온 섬지기 HOMES 명까지
const THINGS = 40; // ponytail: 섬마다 그림은 THINGS 개까지 (집 포함)
const BEACH = 3; // 바닷가(최근 칸)에는 마을 시설을 두지 않음 (집은 둠)
const TEAMS = ['blue', 'red', 'yellow', 'green']; // 팩에 있는 지붕 색
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const hash = (s: string) => [...s].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 7);

// 마을 시설: [먼저 놓으려는 칸 순번(오래된 commit 부터), 그림, 섬의 commit 이 몇 개가 되면 생기는지, 큰 그림인지(이웃 칸을 비움)]
// 섬이 자라는 단계: 빈 터(1~3) → 외딴집(4~9) → 작은 마을(10~24) → 마을(25~59) → 큰 마을(60~)
const TABLE: [number, string, number, boolean?][] = [
  [1, 'tree_a', 2], [3, 'dirt', 4], [5, 'well', 10], [6, 'grain', 10], [7, 'rock_a', 9], [9, 'wheelbarrow', 12], [11, 'tree_b', 12],
  [15, 'lumbermill', 25, true], [17, 'lumber', 25], [20, 'grain', 25], [21, 'grain', 30], [24, 'tree_a', 28], [28, 'rock_b', 32],
  [30, 'windmill', 60, true], [34, 'mountain', 60, true], [36, 'market', 60, true], [38, 'tree_b', 42], [40, 'dirt', 45], [44, 'trees', 48, true], [47, 'rock_c', 50],
  [50, 'church', 60, true], [55, 'tree_a', 60], [58, 'stump', 62], [62, 'grain', 70], [66, 'rock_a', 70], [70, 'hill', 75, true],
];
const WILD = ['tree_a', 'rock_b', 'tree_b', 'trees', 'stump', 'tree_a', 'rock_c', 'hill']; // TABLE 뒤로는 6칸마다 차례로

// 섬지기의 집: 그 사람이 이 섬에 만든 commit 수(count)로 천막, 작은 집, 큰 집. team = 지붕 색 (작성자 이름에서)
const homeOf = (count: number, team: string) => (count < 3 ? 'tent' : count < 10 ? `home_a_${team}` : `home_b_${team}`);

export type Thing = { k: number; art: string }; // k = 섬 안 칸 순번
/**
 * 섬 하나에 그릴 것. commits = 섬의 commit (오래된 순), authors = 그 작성자, cells = 그 칸, skip = 비워 둘 칸의 commit (HEAD, 깃발).
 * 무작위가 아니라 표대로: 집은 섬지기가 그 섬에 처음 commit 한 칸, 시설은 TABLE 의 칸부터 뒤로 가며 비어 있고 큰 그림과 이웃하지 않는 첫 칸.
 * 자리는 그 칸보다 오래된 칸만 보고 정하므로 섬이 자라도, HEAD 와 깃발이 옮겨도 이미 놓인 것은 그 칸 그대로 (skip 은 그릴지만 정함)
 */
export function village(commits: string[], authors: string[], cells: Cell[], skip: Set<string>): Thing[] {
  const n = commits.length, at = new Map(cells.map((c, k) => [c[0] + ',' + c[1], k]));
  const count = new Map<string, number>(), home = new Map<number, string>();
  for (const a of authors) count.set(a, (count.get(a) ?? 0) + 1);
  authors.forEach((a, k) => { if (home.size < HOMES && ![...home.values()].includes(a)) home.set(k, a); });
  const big = new Set<number>(), taken = new Set<number>(home.keys());
  // 칸 k 에 놓을 수 있는지: 이웃한 더 오래된 칸에 큰 그림이 없고, 큰 그림이면 이웃한 더 오래된 칸이 모두 비어 있어야
  const free = (k: number, wide: boolean) => !taken.has(k) && DIRS.every(([q, r]) => {
    const j = at.get(cells[k][0] + q + ',' + (cells[k][1] + r));
    return j === undefined || j > k || !(big.has(j) || (wide && taken.has(j)));
  });
  const plan: [number, string, number, boolean?][] = [...TABLE];
  for (let k = 76, w = 0; k < n; k += 6, w++) plan.push([k, WILD[w % WILD.length], k + BEACH + 1, WILD[w % WILD.length] === 'trees' || WILD[w % WILD.length] === 'hill']);
  const out: Thing[] = [...home].filter(([k]) => !skip.has(commits[k])).map(([k, a]) => ({ k, art: homeOf(count.get(a)!, TEAMS[Math.abs(hash(a)) % TEAMS.length]) }));
  let last = -1;
  for (const [want, art, from, wide] of plan) {
    let k = Math.max(want, last + 1);
    while (k < n && !free(k, !!wide)) k++;
    if (k >= n) break;
    last = k; taken.add(k); if (wide) big.add(k);
    if (n >= from && k < n - BEACH && !skip.has(commits[k]) && out.length < THINGS) out.push({ k, art });
  }
  return out;
}

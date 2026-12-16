// 지도 보기의 계산 (React 의존 없음): git 출력 해석, 폴더를 육각 칸 땅으로 배치
// 폴더 = 저장소 최상위 폴더. 최상위에 바로 놓인 파일은 '/' 한 덩어리로 묶음

export type TCommit = { hash: string; author: string; at: number; subject: string; seg: number; dirs: Record<string, number> };
export type THistory = { segs: string[]; commits: TCommit[] }; // segs[i]: 구간 이름(tag). '' = 아직 tag 가 없는 최신 구간
export type Cell = [number, number]; // 육각 축 좌표 (q, r)
export type Region = { name: string; files: number; cells: Cell[] };

export const ROOT = '/';
export const topDir = (p: string) => { const i = p.indexOf('/'); return i < 0 ? ROOT : p.slice(0, i); };

/** git 이 따옴표로 감싼 경로("\352\260\200.txt")를 원래 글자로. 따옴표가 없으면 그대로 */
export function unquote(p: string): string {
  if (!p.startsWith('"')) return p;
  const bytes: number[] = [];
  const s = p.slice(1, -1);
  const esc: Record<string, number> = { n: 10, t: 9, '\\': 92, '"': 34 };
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '\\') { bytes.push(...new TextEncoder().encode(s[i])); continue; }
    const oct = /^[0-7]{3}/.exec(s.slice(i + 1));
    if (oct) { bytes.push(parseInt(oct[0], 8)); i += 3; } else { bytes.push(esc[s[i + 1]] ?? s.charCodeAt(i + 1)); i += 1; }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

export const LOG_ARGS = ['--no-merges', '--no-renames', '--numstat', '--format=%x01%H%x1f%an%x1f%at%x1f%D%x1f%s'];

/** `git log <LOG_ARGS>` 출력(최신순) → commit 과 구간. tag 가 붙은 commit 에서 새 구간이 시작되고 그보다 오래된 commit 이 그 구간에 속함 */
export function parseLog(raw: string): THistory {
  const segs: string[] = [];
  const commits: TCommit[] = [];
  for (const block of raw.split('\x01')) {
    const [head, ...rest] = block.split('\n');
    const [hash, author, at, refs, subject] = head.split('\x1f');
    if (subject === undefined) continue;
    const tag = /(?:^|, )tag: ([^,]+)/.exec(refs)?.[1];
    if (tag !== undefined || !segs.length) segs.push(tag ?? '');
    const dirs: Record<string, number> = {};
    for (const l of rest) {
      const [add, del, path] = l.replace(/\r$/, '').split('\t');
      if (path === undefined) continue;
      const d = topDir(unquote(path));
      dirs[d] = (dirs[d] ?? 0) + (Number(add) || 0) + (Number(del) || 0); // 바이너리('-')는 0줄이지만 건드린 폴더로는 남김
    }
    commits.push({ hash, author, at: Number(at), subject, seg: segs.length - 1, dirs });
  }
  return { segs, commits };
}

/** `git ls-files -z` 출력 → 폴더별 파일 수 */
export function countDirs(raw: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of raw.split('\0')) if (p) out.set(topDir(p), (out.get(topDir(p)) ?? 0) + 1);
  return out;
}

const N6: Cell[] = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
export const NEIGHBORS = N6;
export const cellKey = (c: Cell) => c[0] + ',' + c[1];
export const dist = (a: Cell, b: Cell) => (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[0] + a[1] - b[0] - b[1])) / 2;
// 칸마다 정해진 흔들림 값: 같은 저장소는 열 때마다 같은 지도가 나옴
export const jitter = (c: Cell) => { const v = Math.sin(c[0] * 127.1 + c[1] * 311.7) * 43758.5453; return v - Math.floor(v); };

/** 땅 넓이(칸 수): 파일 수의 제곱근. 그대로 쓰면 큰 폴더 하나가 지도를 덮음 */
export const tilesOf = (files: number) => Math.max(2, Math.round(Math.sqrt(files) / 1.7));

/**
 * 폴더를 한 덩어리 대륙으로 배치. 큰 폴더부터 가운데에 씨앗을 놓고, 씨앗에 가까운 빈 칸을 하나씩 차지하며 자람.
 * ponytail: 칸마다 후보를 전부 훑음 (칸 수² 에 가까움). 칸이 수천을 넘으면 후보를 힙으로 관리
 */
export function layout(dirs: Map<string, number>): { regions: Region[]; owner: Map<string, number> } {
  const regions: Region[] = [...dirs].map(([name, files]) => ({ name, files, cells: [] as Cell[] })).sort((a, b) => b.files - a.files || a.name.localeCompare(b.name));
  const owner = new Map<string, number>();
  const land: Cell[] = [];
  const free = (cells: Cell[]) => {
    const out = new Map<string, Cell>();
    for (const c of cells) for (const d of N6) { const n: Cell = [c[0] + d[0], c[1] + d[1]]; if (!owner.has(cellKey(n))) out.set(cellKey(n), n); }
    return [...out.values()];
  };
  const best = (cands: Cell[], score: (c: Cell) => number) => cands.reduce<[number, Cell | null]>((m, c) => { const v = score(c); return v < m[0] ? [v, c] : m; }, [Infinity, null])[1];
  regions.forEach((r, i) => {
    const seed = i ? best(free(land), (c) => dist(c, [0, 0]) + jitter(c) * 3)! : ([0, 0] as Cell);
    const claim = (c: Cell) => { owner.set(cellKey(c), i); r.cells.push(c); land.push(c); };
    claim(seed);
    for (let n = tilesOf(r.files); r.cells.length < n;) {
      const c = best(free(r.cells), (x) => dist(x, seed) + jitter(x) * 1.5);
      if (!c) break;
      claim(c);
    }
  });
  return { regions, owner };
}

/**
 * 땅 색의 진하기 0..1: 이 폴더에서 바뀐 줄 수(lines)를 가장 많이 바뀐 폴더(max)에 견줌.
 * TODO(human): 눈금을 고르는 곳. 지금은 0.35 제곱 (작은 변경도 보이되 큰 변경과 구별됨).
 */
export function heat(lines: number, max: number): number {
  if (!lines || !max) return 0;
  return 0.12 + 0.88 * Math.pow(lines / max, 0.35);
}

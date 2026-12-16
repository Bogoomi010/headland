// branch 섬 지도의 계산 (React 의존 없음): commit 을 branch 별 섬으로 나누고, 섬을 육각 칸으로 배치
// 섬 = 그 branch 에만 있는 commit 들. 칸 하나가 commit 하나, 섬 가운데가 오래된 commit, 바닷가가 최근 commit
import { NEIGHBORS, cellKey, dist, jitter, type Cell } from './territory.ts';

export type IRef = { name: string; local: boolean; tip: string };
/** parent: 첫 부모, merged: merge 로 들어온 나머지 부모 */
export type ICommit = { hash: string; parent: string | null; merged: string[]; at: number; author: string; subject: string };
/** parent: 갈라져 나온 섬 번호(-1 = 없음), fork: 그 섬에서 갈라진 commit 의 순번. commits 는 오래된 순 */
export type Island = { name: string; local: boolean; parent: number; fork: number; commits: string[] };
/** 자기 commit 없이 다른 섬의 칸을 가리키기만 하는 branch */
export type Flag = { name: string; local: boolean; island: number; index: number };

export const REF_ARGS = ['for-each-ref', '--format=%(refname)%09%(objectname)%09%(symref:short)', 'refs/heads', 'refs/remotes'];
export const LOG_ARGS = ['--branches', '--remotes', '--format=%H%x1f%P%x1f%at%x1f%an%x1f%s'];

export function parseRefs(raw: string): IRef[] {
  const out: IRef[] = [];
  for (const l of raw.split('\n')) {
    const [ref, tip] = l.replace(/\r$/, '').split('\t');
    if (!tip || ref.endsWith('/HEAD')) continue;
    const local = ref.startsWith('refs/heads/');
    out.push({ name: ref.replace(/^refs\/(heads|remotes)\//, ''), local, tip });
  }
  return out;
}

/** 원격의 기본 branch (origin/HEAD 가 가리키는 곳, 예: 'origin/main'). 없으면 null */
export function defaultRef(raw: string): string | null {
  for (const l of raw.split('\n')) {
    const [ref, , sym] = l.replace(/\r$/, '').split('\t');
    if (ref.startsWith('refs/remotes/') && ref.endsWith('/HEAD') && sym) return sym;
  }
  return null;
}

export function parseCommits(raw: string): Map<string, ICommit> {
  const out = new Map<string, ICommit>();
  for (const l of raw.split('\n')) {
    const [hash, parents, at, author, subject] = l.replace(/\r$/, '').split('\x1f');
    if (subject === undefined) continue;
    const [parent, ...merged] = parents.split(' ');
    out.set(hash, { hash, parent: parent || null, merged, at: Number(at), author, subject });
  }
  return out;
}

/**
 * commit 을 섬에 나눠 줌. 첫 부모 줄기가 긴 branch 부터 자기 끝에서 내려가며 commit 을 차지하고,
 * 이미 주인이 있는 commit 을 만나면 거기가 갈라진 자리. 차지할 commit 이 없는 branch 는 그 칸의 깃발이 됨.
 * 길이가 같으면 로컬 branch 가 먼저 (같은 commit 을 가리키는 origin/x 는 x 섬의 깃발).
 * 이름이 같은 로컬 branch 가 있는 원격 branch(origin/x 와 x)는 그 로컬 branch 보다 먼저 차지하지 않음:
 * 땅은 로컬 branch 것이고, 원격이 앞선 commit 만 따로 섬이 됨 (fetch 로 들어와 아직 pull 하지 않은 commit).
 * first: 줄기 길이와 상관없이 맨 먼저 차지할 branch 이름들 (기본 branch 를 본섬으로 두려고). 앞에 적힌 이름이 먼저
 */
export function claim(refs: IRef[], commits: Map<string, ICommit>, first: string[] = []): { islands: Island[]; flags: Flag[] } {
  const rank = (r: IRef) => { const i = first.indexOf(r.name); return i < 0 ? first.length : i; };
  const len = (h: string | null) => { let n = 0; for (; h && commits.has(h); h = commits.get(h)!.parent) n++; return n; };
  const mine = new Map(refs.filter((r) => r.local && commits.has(r.tip)).map((r) => [r.name, len(r.tip)]));
  const order = refs.filter((r) => commits.has(r.tip)).map((r) => ({ r, n: Math.min(len(r.tip), (!r.local && mine.get(r.name.replace(/^[^/]+\//, ''))) || Infinity) }))
    .sort((a, b) => rank(a.r) - rank(b.r) || b.n - a.n || Number(b.r.local) - Number(a.r.local) || a.r.name.localeCompare(b.r.name));
  const owner = new Map<string, [number, number]>();
  const islands: Island[] = [];
  const flags: Flag[] = [];
  for (const { r } of order) {
    const got: string[] = [];
    let h: string | null = r.tip;
    for (; h && commits.has(h) && !owner.has(h); h = commits.get(h)!.parent) got.push(h);
    const at = h ? owner.get(h) : undefined;
    if (!got.length) { flags.push({ name: r.name, local: r.local, island: at![0], index: at![1] }); continue; }
    got.reverse();
    got.forEach((m, k) => owner.set(m, [islands.length, k]));
    islands.push({ name: r.name, local: r.local, parent: at ? at[0] : -1, fork: at ? at[1] : 0, commits: got });
  }
  return { islands, flags };
}

/** 원격 branch 에서 닿는 commit (push 된 것). 원격 branch 가 하나도 없으면 null (push 여부를 따질 수 없음) */
export function pushed(refs: IRef[], commits: Map<string, ICommit>): Set<string> | null {
  const todo = refs.filter((r) => !r.local).map((r) => r.tip);
  if (!todo.length) return null;
  const out = new Set<string>();
  for (let h = todo.pop(); h; h = todo.pop()) {
    const c = commits.get(h);
    if (!c || out.has(h)) continue;
    out.add(h);
    if (c.parent) todo.push(c.parent);
    todo.push(...c.merged);
  }
  return out;
}

/**
 * 작성자, 작성 시각, 제목이 같은데 hash 가 다른 commit 묶음 (cherry-pick 이나 rebase 로 옮겨진 같은 변경).
 * 반환: commit → 같은 묶음의 다른 commit 들
 * ponytail: 내용(patch-id)은 비교하지 않음. 초 단위까지 같은 우연은 드묾. 틀린 짝이 보이면 git patch-id 로 바꿈
 */
export function twins(commits: Map<string, ICommit>): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const c of commits.values()) {
    if (c.merged.length) continue;
    const k = [c.author, c.at, c.subject].join('\x1f');
    groups.set(k, [...(groups.get(k) ?? []), c.hash]);
  }
  const out = new Map<string, string[]>();
  for (const g of groups.values()) if (g.length > 1) for (const h of g) out.set(h, g.filter((x) => x !== h));
  return out;
}

// 칸 중심 좌표 (칸 반지름 1 기준)와 그 반대
const SQ = Math.sqrt(3);
const xy = (c: Cell) => [SQ * (c[0] + c[1] / 2), 1.5 * c[1]];
const toHex = (x: number, y: number): Cell => {
  const q = (x * SQ) / 3 - y / 3, r = (2 / 3) * y, s = -q - r;
  let a = Math.round(q), b = Math.round(r);
  const c = Math.round(s), dq = Math.abs(a - q), dr = Math.abs(b - r), ds = Math.abs(c - s);
  if (dq > dr && dq > ds) a = -b - c; else if (dr > ds) b = -a - c;
  return [a, b];
};

/**
 * 섬 배치. 섬마다 씨앗 칸에서 가까운 빈 칸을 commit 순서대로 차지 (오래된 commit 이 가운데).
 * 새 섬의 씨앗은 부모 섬 가운데에서 갈라진 칸을 지나는 방향의 바다에 놓고(방향은 섬 이름으로 조금 흔들어 섬이 자라도 그대로),
 * 섬끼리는 늘 바다 한 칸을 띄움. 부모가 없는 섬은 첫 섬 둘레에, 자리가 좁아 다 못 자라면 더 먼 바다에서 다시.
 * 반환 cells[i][k] = 섬 i 의 k 번째 commit 이 놓인 칸
 * ponytail: 칸마다 후보를 전부 훑음. commit 이 수만 개면 후보를 힙으로 관리
 */
export function place(islands: Island[]): { cells: Cell[][]; owner: Map<string, number> } {
  const owner = new Map<string, number>();
  const cells: Cell[][] = [];
  const grow = (i: number, seed: Cell, n: number) => {
    const out: Cell[] = [];
    const front = new Map<string, [Cell, number]>();
    const ok = (c: Cell) => !owner.has(cellKey(c)) && NEIGHBORS.every((d) => { const o = owner.get(cellKey([c[0] + d[0], c[1] + d[1]])); return o === undefined || o === i; });
    const add = (c: Cell) => {
      owner.set(cellKey(c), i); out.push(c); front.delete(cellKey(c));
      for (const d of NEIGHBORS) { const m: Cell = [c[0] + d[0], c[1] + d[1]]; if (!front.has(cellKey(m)) && ok(m)) front.set(cellKey(m), [m, dist(m, seed) + jitter(m) * 1.6]); }
    };
    add(seed);
    while (out.length < n && front.size) { let best: [Cell, number] | null = null; for (const v of front.values()) if (!best || v[1] < best[1]) best = v; add(best![0]); }
    return out;
  };
  const clear = (c: Cell) => { for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) if (Math.abs(q + r) <= 2 && owner.has(cellKey([c[0] + q, c[1] + r]))) return false; return true; };
  islands.forEach((isl, i) => {
    const n = isl.commits.length;
    if (i === 0) { cells.push(grow(0, [0, 0], n)); return; }
    const p = cells[Math.max(isl.parent, 0)], pc = xy(p[0]), pf = xy(p[Math.min(isl.fork, p.length - 1)]);
    const len = isl.parent < 0 ? 0 : Math.hypot(pf[0] - pc[0], pf[1] - pc[1]);
    const nh = [...isl.name].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 7);
    const ang = len < 2 ? i * 2.4 : Math.atan2(pf[1] - pc[1], pf[0] - pc[0]) + (jitter([nh & 255, nh >> 8 & 255]) - 0.5) * 0.5;
    for (let d = len + (Math.sqrt(n) * 0.6 + 3) * SQ, tries = 0; ; d += SQ * 1.5) {
      const seed = toHex(pc[0] + Math.cos(ang) * d, pc[1] + Math.sin(ang) * d);
      if (!clear(seed)) continue;
      const got = grow(i, seed, n);
      if (got.length === n || ++tries > 60) { cells.push(got); break; }
      for (const c of got) owner.delete(cellKey(c));
    }
  });
  return { cells, owner };
}

/** commit → [섬, 순번]: 지도에 칸이 있는 commit 의 자리 */
export function tileIndex(islands: Island[]): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  islands.forEach((isl, i) => isl.commits.forEach((h, k) => out.set(h, [i, k])));
  return out;
}

/**
 * 솟아오르는 칸: 지난번 지도(prev: commit → 섬 이름)와 비교해 새로 생기거나 섬이 바뀐 commit → 움직임 순서.
 * 처음 그릴 때(prev 없음)는 없고, limit 개를 넘으면 움직임 없이 그리게 비움. names 는 다음 비교에 넘길 이번 지도
 */
export function freshTiles(islands: Island[], prev: Map<string, string> | null, limit: number) {
  const names = new Map<string, string>(), fresh = new Map<string, number>();
  for (const isl of islands) for (const h of isl.commits) {
    names.set(h, isl.name);
    if (prev && prev.get(h) !== isl.name) fresh.set(h, fresh.size);
  }
  if (fresh.size > limit) fresh.clear();
  return { names, fresh };
}

/**
 * merge 선: [들어온 commit, merge commit]. 두 commit 이 지도에 있고 다른 섬일 때만
 * ponytail: 들어온 쪽 branch 가 지워져 어느 섬에도 없는 commit 은 그리지 않음
 */
export function mergeLinks(commits: Map<string, ICommit>, where: Map<string, [number, number]>): [string, string][] {
  const out: [string, string][] = [];
  for (const c of commits.values()) {
    const to = where.get(c.hash);
    if (to) for (const p of c.merged) { const from = where.get(p); if (from && from[0] !== to[0]) out.push([p, c.hash]); }
  }
  return out;
}

export type Rect = { x: number; y: number; w: number; h: number };
/**
 * 섬 이름표 배치 (좌표는 한 가지로만 주면 됨). 지금 보이는 범위(view)와 상자(box)가 겹치는 섬만 다룸.
 * 순서 = first(고른 섬, 현재 branch 의 섬), 그다음 commit 이 많은 섬부터. 섬마다 후보 자리(cands)를 앞에서부터 보고
 * view 안에 다 들어가고 이미 놓인 이름표와 겹치지 않는 첫 자리를 씀. 맞는 자리가 없으면 그 섬은 이름 없음.
 * tiles 를 주면 first 가 아닌 이름표는 다른 섬의 칸(중심에서 r 안쪽)을 덮는 자리도 못 씀.
 * 반환: 섬 번호 → 고른 자리
 * ponytail: 후보마다 보이는 칸을 전부 훑음. 섬이 수백 개, 보이는 칸이 수만 개면 칸을 격자에 나눠 담음
 */
export function layLabels(
  items: { box: Rect; cands: Rect[] }[], size: number[], first: number[], view: Rect,
  tiles: { x: number; y: number; i: number }[] = [], r = 0,
): Map<number, Rect> {
  const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const inside = (a: Rect) => a.x >= view.x && a.y >= view.y && a.x + a.w <= view.x + view.w && a.y + a.h <= view.y + view.h;
  const live = new Set(items.map((_, i) => i).filter((i) => hit(items[i].box, view)));
  const head = [...new Set(first)].filter((i) => live.has(i));
  const rest = [...live].filter((i) => !head.includes(i)).sort((a, b) => size[b] - size[a] || a - b);
  const near = tiles.filter((p) => p.x > view.x - r && p.x < view.x + view.w + r && p.y > view.y - r && p.y < view.y + view.h + r);
  const covers = (i: number, b: Rect) => near.some((p) => p.i !== i && p.x > b.x - r && p.x < b.x + b.w + r && p.y > b.y - r && p.y < b.y + b.h + r);
  const out = new Map<number, Rect>();
  for (const i of [...head, ...rest]) {
    const b = items[i].cands.find((c) => inside(c) && ![...out.values()].some((p) => hit(p, c)) && (head.includes(i) || !covers(i, c)));
    if (b) out.set(i, b);
  }
  return out;
}

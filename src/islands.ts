// 섬 지도의 계산 (React 의존 없음): commit 을 branch 별 섬으로 나누고, 섬을 육각 칸으로 배치
// 섬 = 그 branch 에만 있는 commit 들. 칸 하나가 commit 하나, 섬 가운데가 오래된 commit, 바닷가가 최근 commit
import { splitRemote } from './push.ts';

export type Cell = [number, number]; // 육각 축 좌표 (q, r)
export const NEIGHBORS: Cell[] = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]]; // 이웃 칸, 둘레를 도는 순서
export const cellKey = (c: Cell) => c[0] + ',' + c[1];
// 칸마다 정해진 흔들림 값 0..1: 같은 저장소는 열 때마다 같은 지도가 나옴
export const jitter = (c: Cell) => { const v = Math.sin(c[0] * 127.1 + c[1] * 311.7) * 43758.5453; return v - Math.floor(v); };

/** tracked: 로컬 branch 가 같은 이름의 upstream 을 추적함 (원격 branch 는 늘 false). `switch -c fix origin/dev` 로 갈라 만든 fix 의 upstream 은 origin/dev 라 아직 공개된 것이 아님 */
export type IRef = { name: string; local: boolean; tip: string; tracked?: boolean };
/** parent: 첫 부모, merged: merge 로 들어온 나머지 부모 */
export type ICommit = { hash: string; parent: string | null; merged: string[]; at: number; author: string; subject: string };
/**
 * parent: 갈라져 나온 섬 번호(-1 = 없음), fork: 그 섬에서 갈라진 commit 의 순번. commits 는 오래된 순. seed: 이름을 바꾼 섬의 옛 seedOf (renamed).
 * tip: branch 끝의 순번이 마지막이 아닐 때만 (claim 의 join 으로 원격 commit 이 로컬 끝 뒤에 들어옴, merge commit 하나뿐인 섬에 지워진 branch 의 commit 이 들어옴)
 */
export type Island = { name: string; local: boolean; parent: number; fork: number; commits: string[]; seed?: string; tip?: number };
/** 섬 branch 의 끝 commit (HEAD 칸, 마지막 commit) */
export const tipOf = (x: Island) => x.commits[x.tip ?? x.commits.length - 1];
/** 자기 commit 없이 다른 섬의 칸을 가리키기만 하는 branch */
export type Flag = { name: string; local: boolean; island: number; index: number };
/** 이름에 찾는 글자(소문자)가 든 섬들. 자기 섬이 없는 branch 와 tag(marks)는 얹힌 섬으로 (브랜치 지도에서 그 줄을 누르면 가는 섬). 찾지 않으면 null */
export const foundOn = (islands: Island[], marks: { name: string; island: number }[], find: string): Set<number> | null => (find
  ? new Set([...islands.map((x, island) => ({ name: x.name, island })), ...marks].filter((x) => x.name.toLowerCase().includes(find)).map((x) => x.island)) : null);

export const REF_ARGS = ['for-each-ref', '--format=%(refname)%09%(objectname)%09%(symref:short)%09%(upstream:short)', 'refs/heads', 'refs/remotes'];
/** tag: 이름, 가리키는 commit (주석 tag 는 벗겨 낸 commit) */
export const TAG_ARGS = ['for-each-ref', '--format=%(refname:lstrip=2)%09%(objectname)%09%(*objectname)', 'refs/tags']; // refname:short 는 같은 이름의 branch 가 있으면 tags/v1 이 됨
export function parseTags(raw: string): { name: string; hash: string }[] {
  return raw.split('\n').flatMap((l) => { const [name, obj, peeled] = l.replace(/\r$/, '').split('\t'); return name && obj ? [{ name, hash: peeled || obj }] : []; });
}
export const LOG_ARGS = ['--branches', '--remotes', '--format=%H%x1f%P%x1f%at%x1f%an%x1f%s'];
export const MAX_LOG = 3000; // ponytail: 모든 branch 를 합쳐 최근 3000 commit 만 읽음. 더 오래된 commit 은 섬에서 빠짐
/** 지도를 그리려고 읽는 git 출력 셋: ref, commit, tag (읽지 못했으면 null). lone = 분리된 HEAD 의 commit (branch 에 있으면 '') */
export const readMap = (git: (args: string[], quiet?: boolean) => Promise<string | null>, lone: string) =>
  Promise.all([git(REF_ARGS, true), git(['log', ...LOG_ARGS, ...(lone ? [lone] : []), '-n', String(MAX_LOG), '--'], true), git(TAG_ARGS, true)]);

export function parseRefs(raw: string): IRef[] {
  const out: IRef[] = [];
  for (const l of raw.split('\n')) {
    const [ref, tip, , up] = l.replace(/\r$/, '').split('\t');
    if (!tip || ref.endsWith('/HEAD')) continue;
    const local = ref.startsWith('refs/heads/');
    out.push({ name: ref.replace(/^refs\/(heads|remotes)\//, ''), local, tip, tracked: local && !!up && splitRemote(up).branch === ref.slice('refs/heads/'.length) });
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

// none: 메시지가 빈 commit 의 제목 자리에 적을 글
export function parseCommits(raw: string, none = ''): Map<string, ICommit> {
  const out = new Map<string, ICommit>();
  for (const l of raw.split('\n')) {
    const [hash, parents, at, author, ...rest] = l.replace(/\r$/, '').split('\x1f'), subject = rest.join('\x1f'); // 제목에 \x1f 가 든 commit 이 있음
    if (!rest.length) continue;
    const [parent, ...merged] = parents.split(' ');
    out.set(hash, { hash, parent: parent || null, merged, at: Number(at), author, subject: subject || none });
  }
  return out;
}

/**
 * commit 을 섬에 나눠 줌. 첫 부모 줄기가 긴 branch 부터 자기 끝에서 내려가며 commit 을 차지하고,
 * 이미 주인이 있는 commit 을 만나면 거기가 갈라진 자리. 차지할 commit 이 없는 branch 는 그 칸의 깃발이 됨.
 * 차지하는 순서 (먼저 차지한 branch 가 함께 쓰는 옛 기록을 가짐):
 *   1) first 에 적힌 순서 (원격 기본 branch 와 그 로컬 branch, 아니면 기억해 둔 본섬. mainOf 참고)
 *   2) 공개된 기록 먼저: upstream 을 추적하는 로컬 branch 와 로컬 짝이 없는 원격 branch 가, 추적하지 않는 로컬 branch
 *      (대개 새로 갈라 만든 것)보다 먼저
 *   3) 첫 부모 줄기가 긴 branch 먼저. 한 branch 의 끝이 다른 branch 의 첫 부모 줄기 위에 있으면 줄기가 긴 쪽(앞선 쪽)이
 *      함께 쓰는 기록을 갖고, 뒤처진 쪽은 자기 commit 이 없어 그 칸의 깃발이 됨. 옛 commit 에 멈춘 branch 가
 *      앞선 branch 의 처음 기록을 차지해 뿌리가 되는 일이 없게
 *   4) 로컬 먼저 (같은 commit 을 가리키는 origin/x 는 x 섬의 깃발), 그다음 이름 순
 * 분리된 HEAD(LONE)는 맨 나중이고 뿌리 기억도 쓰지 않음: 제 commit 만 가지고 branch 의 기록을 가져가지 않음
 * 이름이 같은 로컬 branch 가 있는 원격 branch(origin/x 와 x)는 그 로컬 branch 보다 먼저 차지하지 않음 (공개 여부도 로컬 짝을 따름):
 * 땅은 로컬 branch 것이고, 원격이 앞선 commit 만 따로 섬이 됨 (fetch 로 들어와 아직 pull 하지 않은 commit).
 * kept = 지난번 섬의 뿌리(가장 오래된 commit). first 다음으로, 뿌리가 아직 자기 줄기 위에 있는 branch 가 (top 먼저, 그다음 끝에서 뿌리까지 긴 것부터)
 * 뿌리까지만 먼저 차지: 줄기 길이가 바뀌거나 checkout 해도 함께 쓰는 기록이 이 섬 저 섬으로 옮겨 다니지 않게.
 * 로컬 짝이 있는 원격 branch, 끝이 다른 branch 의 줄기 위(그 끝보다 아래)에 있는 뒤처진 branch 는 기억을 쓰지 않음 (3)대로 깃발).
 * 단, 로컬 branch 는 다른 로컬 branch 의 줄기만 봄: 동료가 내 branch 위에 새 branch 를 쌓아 push 해도 (새 branch 는 기억이 없음) 내 섬이 그대로 남음.
 * 그다음 위 순서대로, 뿌리까지 차지한 branch 는 그 아래 주인 없는 commit 을 이어 차지하고(그 아래 섬의 branch 가 지워짐) 나머지는 끝에서부터.
 * 그래도 주인이 없는 commit(지워진 branch 에서 merge 로 들어옴)은 먼저 들여온 merge commit 의 섬이 가짐: 읽은 commit 은 모두 어느 섬의 칸이 됨.
 * 섬 순서는 갈라져 나온 섬이 늘 먼저 (place 가 부모 섬부터 놓음)
 * join = 원격 branch 가 앞선 commit 을 따로 섬으로 두지 않고 로컬 짝의 섬에 넣음 (지도 설정의 "로컬과 원격 branch를 한 섬으로")
 * ponytail: merge 한 branch 를 지우면 그 commit 들이 받은 섬의 merge commit 앞에 끼어, 그 뒤 칸들의 순번(칸 자리, 마을 그림)이 한 번 밀림
 */
export function claim(refs: IRef[], commits: Map<string, ICommit>, first: string[] = [], kept?: (r: IRef) => string | undefined, top?: string, join = false): { islands: Island[]; flags: Flag[] } {
  const rank = (r: IRef) => { const i = first.indexOf(r.name); return i < 0 ? first.length : i; };
  const len = (h: string | null) => { let n = 0; for (; h && commits.has(h); h = commits.get(h)!.parent) n++; return n; };
  const mine = new Map(refs.filter((r) => r.local && r.name !== LONE && commits.has(r.tip)).map((r) => [r.name, r]));
  const order = refs.filter((r) => commits.has(r.tip)).map((r) => {
    const twin = r.local ? undefined : mine.get(splitRemote(r.name).branch);
    return { r, twin: !!twin, pub: twin ? !!twin.tracked : !r.local || !!r.tracked, n: Math.min(len(r.tip), twin ? len(twin.tip) : Infinity) };
  }).sort((a, b) => rank(a.r) - rank(b.r) || Number(a.r.name === LONE) - Number(b.r.name === LONE) || Number(b.pub) - Number(a.pub) || b.n - a.n || Number(b.r.local) - Number(a.r.local) || a.r.name.localeCompare(b.r.name));
  const owner = new Map<string, number>(), chain = order.map((): string[] => []); // commit → order 번호, 차지한 commit (끝부터)
  const walk = (j: number, from: string | null, stop?: string) => {
    for (let h = from; h && commits.has(h) && !owner.has(h); h = commits.get(h)!.parent) { owner.set(h, j); chain[j].push(h); if (h === stop) return true; }
    return false;
  };
  const span = (r: IRef, root: string) => { let n = 1; for (let h: string | null = r.tip; h && commits.has(h); h = commits.get(h)!.parent, n++) if (h === root) return n; return 0; };
  const all = order.map((_, j) => j), lead = all.filter((j) => rank(order[j].r) < first.length);
  lead.forEach((j) => walk(j, order[j].r.tip));
  // 끝보다 아래에 있는 줄기: 로컬 branch 들의 것, 로컬 짝이 없는 원격 branch 까지 더한 것
  const stems = (rs: IRef[]) => { const s = new Set<string>(); for (const r of rs) for (let h = commits.get(r.tip)!.parent; h && commits.has(h) && !s.has(h); h = commits.get(h)!.parent) s.add(h); return s; };
  const underMine = stems([...mine.values()]), under = stems(order.filter((o) => !o.twin && o.r.name !== LONE).map((o) => o.r));
  const isTop = (j: number) => order[j].r.local && order[j].r.name === top;
  const mem = all.filter((j) => !lead.includes(j) && !order[j].twin && order[j].r.name !== LONE && (isTop(j) || !(order[j].r.local ? underMine : under).has(order[j].r.tip)))
    .flatMap((j) => { const root = kept?.(order[j].r), n = root ? span(order[j].r, root) : 0; return n ? [{ j, root: root!, n }] : []; })
    .sort((a, b) => Number(isTop(b.j)) - Number(isTop(a.j)) || b.n - a.n || a.j - b.j);
  const ext = new Set(mem.filter(({ j, root }) => walk(j, order[j].r.tip, root)).map(({ j }) => j));
  const done = new Set([...lead, ...mem.map(({ j }) => j)]);
  for (const j of all) {
    if (ext.has(j)) walk(j, commits.get(chain[j][chain[j].length - 1])!.parent);
    else if (!done.has(j)) walk(j, order[j].r.tip);
  }
  // join: 원격 commit 은 갈라진 자리 바로 다음에 넣어 로컬에만 있는 commit 이 바깥(새것 쪽)에 옴. 원격 branch 는 제 끝 칸의 깃발
  // 로컬 짝이 깃발(자기 commit 없음)이거나 갈라진 자리가 로컬 섬 밖(rebase 한 쪽)이면 넣지 않음: 섬의 다리가 로컬 branch 가 갈라진 자리에서 나오게
  if (join) order.forEach(({ r, twin }, j) => {
    const l = twin ? order.findIndex((o) => o.r.local && o.r.name === splitRemote(r.name).branch) : -1;
    if (l < 0 || !chain[j].length || !chain[l].length) return;
    const L = [...chain[l]].reverse(), R = [...chain[j]].reverse(), f = L.indexOf(commits.get(R[0])!.parent ?? '');
    if (f < 0) return;
    chain[l] = [...L.slice(0, f + 1), ...R, ...L.slice(f + 1)].reverse();
    for (const h of R) owner.set(h, l);
    chain[j] = [];
  });
  // 지워진 branch 에서 merge 로 들어온 commit (어느 branch 의 첫 부모 줄기에도 없음): 먼저 들여온 merge commit 의 섬에, 그 merge commit 바로 앞에 (부모가 늘 앞).
  // 섬의 뿌리가 merge commit 이면 그 뒤에: 뿌리(섬 자리와 주인 기억의 열쇠, 갈라진 자리)가 바뀌지 않게.
  // merge 의 순서 = 작성 시각, hash 순이되 부모가 늘 먼저 (git 상태만으로 정해짐)
  const older = (h: string, had: (h: string) => boolean, add: (h: string) => void) => {
    const c = commits.get(h);
    if (!c || had(h)) return;
    if (c.parent) older(c.parent, had, add);
    for (const p of c.merged) older(p, had, add);
    add(h);
  };
  const seq = new Set<string>(), brought = new Map<string, string[]>();
  for (const c of [...commits.values()].sort((a, b) => a.at - b.at || (a.hash < b.hash ? -1 : 1))) older(c.hash, (h) => seq.has(h), (h) => seq.add(h));
  for (const h of seq) {
    const j = owner.get(h), got: string[] = [];
    if (j === undefined) continue;
    for (const p of commits.get(h)!.merged) older(p, (x) => owner.has(x), (x) => { owner.set(x, j); got.push(x); });
    if (got.length) brought.set(h, got);
  }
  if (brought.size) chain.forEach((c, j) => { chain[j] = c.reverse().flatMap((h, k) => { const got = brought.get(h) ?? []; return k ? [...got, h] : [h, ...got]; }).reverse(); });
  // 섬 만들기: 위 순서 그대로 (기억 유무로 섬 순서가 바뀌면 place 의 씨앗 자리 검사가 달라져 섬이 옮김), 갈라져 나온 섬(가장 오래된 commit 의 첫 부모의 주인)만 먼저
  const below = (j: number) => { const p = commits.get(chain[j][chain[j].length - 1])!.parent; return p === null ? undefined : owner.get(p); };
  const num = new Map<number, number>(), islands: Island[] = [];
  const emit = (j: number) => {
    if (num.has(j) || !chain[j].length) return;
    const p = below(j);
    if (p !== undefined) emit(p);
    num.set(j, islands.length);
    const c = [...chain[j]].reverse(), tip = c.indexOf(order[j].r.tip);
    islands.push({ name: order[j].r.name, local: order[j].r.local, parent: -1, fork: 0, commits: c, ...(tip < c.length - 1 ? { tip } : null) });
  };
  all.forEach(emit);
  const pos = new Map<string, [number, number]>();
  islands.forEach((x, i) => x.commits.forEach((h, k) => pos.set(h, [i, k])));
  for (const i of num.values()) { const p = commits.get(islands[i].commits[0])!.parent, at = p === null ? undefined : pos.get(p); if (at) [islands[i].parent, islands[i].fork] = at; }
  const flags: Flag[] = all.filter((j) => !chain[j].length).map((j) => { const [island, index] = pos.get(order[j].r.tip)!; return { name: order[j].r.name, local: order[j].r.local, island, index }; });
  return { islands, flags };
}

/**
 * claim 하되 현재 branch 가 깃발(자기 commit 없음)이면, 그 깃발이 꽂힌 섬의 뿌리까지를 현재 branch 가 먼저 차지하게 다시 (현재 branch 는 늘 섬, 그 테두리로 보임.
 * 그 섬 아래의 다른 섬은 그대로). 자기 commit 이 있으면 그대로: checkout 할 때마다 함께 쓰는 기록이 현재 branch 의 섬으로 옮겨 가며 지도가 뒤섞이지 않게
 */
export function claimHere(refs: IRef[], commits: Map<string, ICommit>, first: string[], branch: string, kept?: (r: IRef) => string | undefined, join = false) {
  // 현재 branch 는 뒤처져 있어도 처음부터 제 뿌리 기억을 씀: 넘겨받은 아래쪽 기록에 제 commit 이 섞여 깃발이 아니게 되어도, 다시 읽을 때 다른 섬이 그 기록을 가져가지 않게
  const got = claim(refs, commits, first, kept, branch, join), f = branch ? got.flags.find((x) => x.local && x.name === branch) : undefined;
  if (!f) return got;
  const root = got.islands[f.island].commits[0];
  return claim(refs, commits, first, (r) => (r.local && r.name === branch ? root : kept?.(r)), branch, join);
}

/**
 * 섬 i 의 k 번째 칸의 branch: join 으로 로컬 섬에 들어온 원격에만 있는 commit(near = 로컬 branch 에서 닿는 commit 에 없음)이면
 * 그 원격 구간 끝의 깃발(그 칸이거나 뒤로 가장 가까운 원격 깃발), 아니면 섬의 branch. 그 commit 의 메뉴, 끌기, 카드가 로컬 branch 이름을 말하지 않게
 */
export function cellRef(islands: Island[], flags: Flag[], near: Set<string>, i: number, k: number): { name: string; local: boolean } {
  const x = islands[i];
  if (!x.local || near.has(x.commits[k])) return x;
  const f = flags.filter((g) => g.island === i && !g.local && g.index >= k).sort((a, b) => a.index - b.index)[0];
  return f ?? x;
}

/**
 * 본섬(맨 먼저 차지할 branch) 고르기. 반환 first 는 claim 에 그대로, keep 은 기억해 둘 본섬 (없으면 null: 기억을 바꾸지 않음).
 * 원격 기본 branch(def, 예: 'origin/main')가 있으면 그 로컬 branch, def 순 (기억하지 않음. 현재 branch 는 claimHere 가 필요할 때만).
 * 없으면 기억해 둔 본섬(kept)이 로컬 branch 로 남아 있는 동안 그것. 처음 고를 때는 이름이 main 이나 master 인 branch (작업 branch 에서 처음 열면 그 branch 가 main 의 기록까지 차지해
 * main 의 섬이 없으므로, 뒤처져 있어도 고름), 없으면 현재 branch 가 upstream 을 추적하면 그것,
 * 아니면 추적하는 로컬 branch 중 첫 부모 줄기가 가장 긴 것(같으면 이름 순), 그것도 없으면 현재 branch.
 * 단 끝이 현재 branch 의 첫 부모 줄기 위에 있는(현재 branch 보다 뒤처진) branch 는 고르지 않음: 옛 commit 에 멈춘 branch 가 본섬이 되지 않게.
 * HEAD 분리(branch = '')에 추적하는 branch 도 없으면 아무것도 고르지 않음 (claim 의 나머지 순서대로)
 */
export function mainOf(refs: IRef[], commits: Map<string, ICommit>, def: string | null, branch: string, kept: string | null): { first: string[]; keep: string | null } {
  if (def) return { first: [splitRemote(def).branch, def], keep: null };
  const locals = refs.filter((r) => r.local && commits.has(r.tip));
  if (kept && locals.some((r) => r.name === kept)) return { first: [kept], keep: kept };
  const std = locals.find((r) => r.name === 'main') ?? locals.find((r) => r.name === 'master');
  if (std) return { first: [std.name], keep: std.name };
  const len = (h: string | null) => { let n = 0; for (; h && commits.has(h); h = commits.get(h)!.parent) n++; return n; };
  const cur = locals.find((r) => r.name === branch);
  const behind = new Set<string>();
  for (let h = cur?.tip ?? null; h && commits.has(h); h = commits.get(h)!.parent) behind.add(h);
  const best = locals.filter((r) => r.tracked && !behind.has(r.tip)).sort((a, b) => len(b.tip) - len(a.tip) || a.name.localeCompare(b.name))[0];
  const pick = cur?.tracked ? cur : best ?? cur;
  return pick ? { first: [pick.name], keep: pick.name } : { first: [], keep: null };
}

/**
 * 칸 색의 진하기(%): 그 commit 이 고친 줄 수(더한 줄 + 지운 줄)로 다섯 단계. 10, 30, 100, 300 줄에서 끊음
 * (줄 수는 가운데 값이 수십 줄인데 큰 것은 만 줄을 넘어 그대로 비례하면 거의 모든 칸이 옅어짐). 아직 모르면 가운데 단계
 */
export function shade(lines: number | undefined): number {
  if (lines === undefined) return 62;
  const i = [10, 30, 100, 300].findIndex((s) => lines <= s);
  return [26, 44, 62, 81, 100][i < 0 ? 4 : i];
}

/** SIZE_ARGS + 해시들의 출력을 commit 별 [더한 줄, 지운 줄]로 into 에 넣음. 출력에 없는 asked(줄을 세지 않은 commit)는 [0, 0] */
export const SIZE_ARGS = ['log', '--no-walk', '--format=@%H', '--numstat', '-M', '-m', '--first-parent']; // merge 는 첫 부모와 비교 (commit 파일 목록과 같음)
export function readSizes(out: string, asked: string[], into: Map<string, [number, number]>) {
  let cur = '';
  for (const l of out.split('\n')) {
    if (l[0] === '@') into.set((cur = l.slice(1)), [0, 0]);
    else if (cur) { const m = /^(\d+)\t(\d+)\t/.exec(l), z = into.get(cur)!; if (m) { z[0] += Number(m[1]); z[1] += Number(m[2]); } }
  }
  for (const h of asked) if (!into.has(h)) into.set(h, [0, 0]);
}

/** 원격 branch 에서 닿는 commit (push 된 것). 원격 branch 가 하나도 없으면 null (push 여부를 따질 수 없음) */
export const pushed = (refs: IRef[], commits: Map<string, ICommit>) => reached(refs, commits, false);
/** 로컬(local) 또는 원격 branch 에서 부모를 따라(merge 로 들어온 쪽도) 닿는 commit. 그쪽 branch 가 하나도 없으면 null */
export function reached(refs: IRef[], commits: Map<string, ICommit>, local: boolean): Set<string> | null {
  const todo = refs.filter((r) => r.local === local).map((r) => r.tip);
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

/** HEAD 가 분리된 채 만든 commit 은 어느 branch 에도 없음: git 에 없는 이름의 로컬 branch 하나로 여겨 섬으로 보임 (branch 이름에는 빈칸이 없어 겹치지 않음). 어느 branch 에서든 닿으면 null */
export const LONE = 'detached HEAD';
export const loneHead = (refs: IRef[], commits: Map<string, ICommit>, head: string): IRef | null =>
  !commits.has(head) || [true, false].some((local) => reached(refs, commits, local)?.has(head)) ? null : { name: LONE, local: true, tip: head };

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

export const hashOf = (s: string) => [...s].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 7);
/** 섬의 모양, 자리, 색을 정하는 이름: 원격 branch 는 remote 이름을 뺀 것 (origin/x 를 따라가는 로컬 x 를 만들거나 x 를 지워도 모양과 색이 그대로) */
export const seedOf = (isl: { name: string; local: boolean; seed?: string }) => isl.seed ?? (isl.local ? isl.name : splitRemote(isl.name).branch);
/**
 * 섬의 해역 길 (지금 이름, 원래 글자대로): 원격 branch 는 [remote 이름, 그다음 마디], 로컬은 ['', 첫 마디]. 마지막 마디는 섬 이름이라 넣지 않고 두 단계까지
 * (origin/Debug/branch01 → origin > Debug, origin/dev → origin, feature/ui/button → 로컬 > feature, main → 로컬)
 */
export const pathOf = (isl: { name: string; local: boolean }) => { const { remote, branch } = isl.local ? { remote: '', branch: isl.name } : splitRemote(isl.name); return [remote, ...branch.split('/').slice(0, -1).slice(0, 1)]; };
/** 섬마다 그려지는 해역 길: 작은 해역(두 번째 마디)은 같은 큰 해역(또는 로컬) 안에 그 마디의 섬이 둘 이상일 때만 (대소문자 구분 없이). 원격은 늘 큰 해역 */
export function seasOf(islands: { name: string; local: boolean }[]) {
  const raw = islands.map(pathOf), key = (p: string[]) => p.join('/').toLowerCase(), n = new Map<string, number>();
  for (const p of raw) if (p.length > 1) n.set(key(p), (n.get(key(p)) ?? 0) + 1);
  return raw.map((p) => (p.length > 1 && n.get(key(p))! < 2 ? p.slice(0, 1) : p));
}
/**
 * 이름을 바꾼 섬: 지난번에 없던 섬 → 끝 commit 이 같고 이번에 없어진 옛 섬 (branch -m, 섬을 차지하던 branch 를 지워 같은 칸의 다른 branch 가 차지,
 * checkout -b 로 만든 현재 branch 가 섬을 넘겨받음)
 */
export function renamed(islands: Island[], old: Island[]) {
  const key = (x: Island) => x.name + x.local, tip = tipOf;
  const now = new Set(islands.map(key)), was = new Set(old.map(key));
  const lost = new Map(old.filter((o) => !now.has(key(o))).map((o) => [tip(o), o]));
  return new Map(islands.flatMap((x) => { const o = was.has(key(x)) ? undefined : lost.get(tip(x)); return o ? [[x, o] as const] : []; }));
}
/**
 * 섬의 뿌리 기억 (claim 의 kept): 제 이름, 없으면 이번에 없어진 같은 끝의 섬(이름을 바꿈), 그다음 seedOf + '~' (로컬 짝을 만들거나 지움).
 * 같은 commit 에 뿌리를 기억하는 로컬 섬이 있으면 원격 branch 는 seedOf 기억을 쓰지 않음: 로컬 branch 의 이름만 바꾸면 그 섬이 옛 이름의 seed 를 물려받는데,
 * 옛 이름의 원격 branch 가 같은 열쇠로 그 땅을 가져가지 않게
 */
export function rootsOf(rows: [string, number, number, (string | null)?, string?, string?][], was: Island[], flags: Flag[], list: IRef[]) {
  const key = (x: { name: string; local: boolean }) => x.name + x.local, now = new Set(list.map(key)), had = new Set([...was, ...flags].map(key));
  const roots = new Map(rows.flatMap((e) => (typeof e[4] === 'string' ? [[e[0], e[4]] as const] : [])));
  const lost = new Map(was.filter((x) => !now.has(key(x))).map((x) => [tipOf(x), key(x)]));
  const own = (r: IRef) => roots.get(key(r)) ?? (had.has(key(r)) ? undefined : roots.get(lost.get(r.tip) ?? ''));
  const held = new Set(list.filter((r) => r.local && own(r)).map((r) => r.tip));
  return (r: IRef) => own(r) ?? (!r.local && held.has(r.tip) ? undefined : roots.get(seedOf(r) + '~'));
}
/**
 * 섬마다 seed 를 정함: 이름을 바꾼 섬(ren)은 옛 섬의 seedOf, 아니면 기억해 둔 것(kept).
 * 로컬 섬 둘이 같은 seed 면(checkout -b 로 섬을 넘겨받은 branch 와 넘겨준 branch 가 갈라짐) 앞 섬(먼저 차지해 함께 쓰는 기록을 가진 쪽)이 갖고,
 * 뒤 섬은 넘겨받은 seed 면 버려 제 이름으로, 제 이름이면 살짝 바꿈 ('). 원격 섬은 로컬 짝과 같은 seed 그대로 (같은 색)
 */
export function seedAll(islands: Island[], ren: Map<Island, Island>, kept: (x: Island) => string | undefined) {
  const taken = new Set<string>();
  for (const x of islands) {
    const o = ren.get(x);
    x.seed = o ? seedOf(o) : kept(x);
    if (!x.local) continue;
    if (taken.has(seedOf(x))) x.seed = x.seed && x.seed !== x.name && !taken.has(x.name) ? undefined : seedOf(x) + "'";
    taken.add(seedOf(x));
  }
}
/**
 * 섬마다 지난번 자리(place 의 kept)와 seed. rows = 섬 자리 기억 [열쇠, q, r, seed, 뿌리 commit, 끝 commit] (IslandMap 의 ga.map.seeds).
 * 뿌리(가장 오래된 commit, 섬 가운데)가 같던 섬의 자리가 먼저: 뒤처진 branch 를 checkout 해 섬의 아래쪽 기록을 넘겨받으면 그 branch 가 가운데 땅째 제자리에,
 * 위쪽만 남은 섬은 이름으로 찾은 자리가 그 자리면 버리고 새 자리로 (다시 합쳐지면 제자리로 돌아옴).
 * 그다음 제 이름, 이름을 바꾼 섬은 옛 이름. 로컬과 원격이 다른 섬의 자리는 이어받지 않음: 로컬 branch 를 지우면 원격 해역으로, 원격 branch 를 checkout 하면
 * 로컬 쪽으로 옮겨 감 (제자리에 남으면 지운 branch 가 그대로 있는 것처럼 보임). 모양과 색(seed)은 그대로
 */
export function keptSeeds(rows: [string, number, number, (string | null)?, string?, string?][], islands: Island[], ren: Map<Island, Island>) {
  const m = new Map(rows.map(([k, q, r]) => [k, [q, r] as Cell])), seeds = new Map(rows.map(([k, , , s]) => [k, s]));
  seedAll(islands, ren, (x) => { const s = seeds.get(x.name + x.local); return typeof s === 'string' ? s : undefined; });
  const was = (x: Island) => { const o = ren.get(x); return o && o.local === x.local ? m.get(o.name + o.local) : undefined; };
  const byRoot = new Map(rows.flatMap(([k, q, r, , root]) => (typeof root === 'string' && !k.endsWith('~') ? [[root + k.endsWith('true'), [q, r] as Cell] as const] : [])));
  const rooted = new Map(islands.flatMap((x) => { const c = byRoot.get(x.commits[0] + x.local); return c ? [[cellKey(c), x] as const] : []; }));
  return (x: Island) => {
    const c = byRoot.get(x.commits[0] + x.local) ?? m.get(x.name + x.local) ?? was(x);
    const o = c && rooted.get(cellKey(c));
    return o && o !== x ? undefined : c;
  };
}
// 해시에서 뽑는 0..1 수열 (mulberry32)
const rand = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const RAMP = 3; // 씨앗에서 이만큼(칸)까지는 둥글게, 그 바깥부터 섬마다의 모양이 다 나옴 (작은 섬이 가늘게 뻗지 않게)
const JAG = 0.8; // 바닷가를 들쭉날쭉하게 하는 칸마다의 흔들림
const FILL = 0.7; // 이미 차지한 이웃이 셋 이상인 칸의 덤 (오목한 곳부터 메움). 다섯 이상이면 바로 차지
const BAY = 0.8; // 자리마다의 굴곡(값 잡음)이 반지름을 바꾸는 정도: 만과 곶을 만듦
const MOAT = 4; // 새로 놓는 섬이 본섬(번호 0)과 띄우는 바다 칸 수 (다른 섬끼리는 한 칸)
const MOAT_KEEP = 2; // 지난번 자리를 지킬 때 본섬과 이만큼만 떨어져 있어도 제자리 (본섬이 한 칸 자랄 때마다 둘레 섬이 옮겨 다니지 않게)

// 이름마다 다른 부드러운 값 잡음 (0..1): 정수 격자의 값을 이어 붙이고, 크기가 다른 두 겹을 더함
const noiseOf = (h: number) => {
  const at = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7 + h * 0.0137) * 43758.5453; return v - Math.floor(v); };
  const one = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    return (at(i, j) * (1 - su) + at(i + 1, j) * su) * (1 - sv) + (at(i, j + 1) * (1 - su) + at(i + 1, j + 1) * su) * sv;
  };
  return (x: number, y: number) => one(x / 5, y / 5) * 0.65 + one(x / 2.2 + 17, y / 2.2 + 9) * 0.35;
};

/**
 * 섬 모양: 방향마다 반지름 배율 r(θ) = (1 + Σ a_k cos(kθ + φ_k), k = 1..5, 0.45~1.8 로 자름) 에 이름으로 정한 축의 길쭉함을 곱함.
 * a_k, φ_k, 축, 길쭉함은 모두 이름의 해시에서 나와 branch 마다 다르고 늘 같음
 */
export function shapeOf(name: string): (theta: number) => number {
  const r = rand(hashOf(name));
  const terms = [0.2, 0.34, 0.26, 0.17, 0.1].map((a, k) => [k + 1, a * (0.35 + 0.65 * r()), r() * 2 * Math.PI]);
  const axis = r() * Math.PI, el = 1 + r() * 0.7;
  return (th) => {
    let v = 1;
    for (const [k, a, ph] of terms) v += a * Math.cos(k * th + ph);
    const c = Math.cos(th - axis), s = Math.sin(th - axis);
    return (Math.min(1.8, Math.max(0.45, v)) * Math.sqrt(el)) / Math.sqrt(c * c + el * el * s * s);
  };
}

/**
 * 섬 배치. 섬마다 씨앗 칸에서 commit 순서대로 칸을 차지 (오래된 commit 이 가운데, 최근 commit 이 바닷가).
 * 다음 칸 = 바닷가 후보 중 점수가 가장 낮은 칸. 점수 = 씨앗까지 거리 / (그 방향의 반지름 배율(shapeOf) x 그 자리의 굴곡(noiseOf), 씨앗 가까이는 둥글게)
 * + 칸마다의 흔들림 - 이미 차지한 이웃이 셋 이상이면 덤. 만을 닫아 호수를 만드는 칸은 다른 후보가 없을 때만 (섬 안에 빈 칸이 생기면
 * 그리지 않은 commit 처럼 보임). 점수는 섬의 commit 수와 상관없어서 commit 이 늘어도 있던 칸은 그대로.
 * 새 섬의 씨앗은 부모 섬의 씨앗에서 갈라진 칸을 지나는 방향(이름으로 조금 흔듦)으로, 갈라진 칸 바로 바깥에서 출발해
 * 그 섬이 들어갈 만큼 둘레가 빈 자리까지 바다 쪽으로 옮김. 섬끼리는 늘 바다 한 칸을 띄움. 부모가 없는 섬은 첫 섬 둘레에.
 * 본섬(첫 섬) 둘레만 여백을 넓게: 새로 놓을 때는 바다 MOAT 칸, 지난번 자리는 바다 MOAT_KEEP 칸만 띄워도 제자리 (본섬이 자라 틈이 그보다 좁아진 섬만 새 자리로).
 * 해역(seasOf): 같은 해역 길의 섬이 이미 놓여 있으면 갈라진 방향 대신 그 섬들 씨앗의 가운데에서 가장 가까운 빈 자리로 (깊은 길부터, 위 해역에서 찾으면 둘레를 더 비움).
 * 원격 해역의 첫 섬은 갈라진 방향으로 로컬 섬들이 차지한 범위 밖에서. 로컬의 작은 해역 첫 섬과 해역 없는 로컬 섬은 갈라진 방향.
 * 제 모양(이웃이 없을 때 자라는 모양)이 다 들어가지 않으면 더 먼 바다에서 다시. kept = 섬마다 지난번 씨앗 칸 (있으면 그 자리 먼저). 반환 cells[i][k] = 섬 i 의 k 번째 commit 이 놓인 칸 (cells[i][0] = 씨앗)
 * ponytail: 칸마다 후보를 전부 훑음. commit 이 수만 개면 후보를 힙으로 관리
 */
export function place(islands: Island[], kept?: (isl: Island) => Cell | undefined): { cells: Cell[][]; owner: Map<string, number> } {
  const owner = new Map<string, number>();
  const cells: Cell[][] = [];
  const moat = new Map<string, number>(), far = (lim: number) => (c: Cell) => (moat.get(cellKey(c)) ?? Infinity) > lim;
  const grow = (i: number, seed: Cell, n: number, shape: (th: number) => number, bay: (x: number, y: number) => number, own = owner, far = (_c: Cell) => true) => {
    const out: Cell[] = [];
    const front = new Map<string, { c: Cell; base: number; nb: number; shut: boolean }>();
    const [sx, sy] = xy(seed);
    const base = (c: Cell) => {
      const [x, y] = xy(c), d = Math.hypot(x - sx, y - sy) / SQ;
      const ramp = Math.min(1, d / RAMP);
      const r = d ? (1 + (shape(Math.atan2(y - sy, x - sx)) - 1) * ramp) * (1 + BAY * (bay((x - sx) / SQ, (y - sy) / SQ) - 0.5) * ramp) : 1;
      return d / r + jitter(c) * JAG;
    };
    const ok = (c: Cell) => !own.has(cellKey(c)) && far(c) && NEIGHBORS.every((d) => { const o = own.get(cellKey([c[0] + d[0], c[1] + d[1]])); return o === undefined || o === i; });
    // 둘레의 내 칸이 두 덩이 이상으로 끊겨 있는 칸: 차지하면 그 사이의 바다가 갇혀 호수가 됨
    const shut = (c: Cell) => {
      const mine = NEIGHBORS.map((d) => own.get(cellKey([c[0] + d[0], c[1] + d[1]])) === i);
      return mine.filter((v, k) => v && !mine[(k + 5) % 6]).length > 1;
    };
    const add = (c: Cell) => {
      own.set(cellKey(c), i); out.push(c); front.delete(cellKey(c));
      for (const d of NEIGHBORS) {
        const m: Cell = [c[0] + d[0], c[1] + d[1]], f = front.get(cellKey(m));
        if (f) { f.nb++; f.shut = shut(m); }
        else if (ok(m)) front.set(cellKey(m), { c: m, base: base(m), nb: 1, shut: false });
      }
    };
    add(seed);
    while (out.length < n && front.size) {
      let best: Cell | null = null, bs = Infinity;
      for (const f of front.values()) {
        const s = (f.shut ? 1e9 : 0) + (f.nb >= 5 ? f.base - 1e6 : f.base - FILL * Math.max(0, f.nb - 2));
        if (s < bs) { bs = s; best = f.c; }
      }
      add(best!);
    }
    return out;
  };
  const clear = (c: Cell, rad: number) => {
    if (!far(MOAT)(c)) return false;
    for (let q = -rad; q <= rad; q++) for (let r = -rad; r <= rad; r++) if (Math.abs(q + r) <= rad && owner.has(cellKey([c[0] + q, c[1] + r]))) return false;
    return true;
  };
  // 섬 i 의 칸 수와 모양
  const look = (i: number) => { const isl = islands[i]; return { n: isl.commits.length, shape: shapeOf(seedOf(isl)), bay: noiseOf(hashOf(seedOf(isl))) }; };
  // 섬 i 의 모양과 부모 쪽 방향(ang0), 씨앗 칸 c 둘레가 비어야 할 반지름 need(c). 부모 섬이 아직 놓이지 않았으면 null
  const fit = (i: number) => {
    const isl = islands[i], { n, shape, bay } = look(i), nh = hashOf(seedOf(isl));
    const p = cells[Math.max(isl.parent, 0)];
    if (!p) return null;
    const pc = xy(p[0]), pf = xy(p[Math.min(isl.fork, p.length - 1)]);
    const len = isl.parent < 0 ? 0 : Math.hypot(pf[0] - pc[0], pf[1] - pc[1]);
    const ang0 = len < 2 ? i * 2.4 : Math.atan2(pf[1] - pc[1], pf[0] - pc[0]) + (jitter([nh & 255, nh >> 8 & 255]) - 0.5) * 0.5;
    // 섬이 부모 쪽으로 뻗는 길이(칸): 넓이가 n 칸이 되는 크기 s 에 부모 쪽 방향(부모 씨앗 → c)의 반지름 배율을 곱함. 둘레가 이만큼 비어야 부모에 붙지 않음.
    // 방향을 갈라진 칸이 아니라 씨앗 칸으로 재서, 새로 찾을 때와 지난번 자리를 지킬 때 같은 값 (오래된 commit 이 3000개 밖으로 빠져 갈라진 칸의 순번이 밀려도 그대로)
    let area = 0;
    for (let k = 0; k < 64; k++) area += shape((k / 64) * 2 * Math.PI) ** 2;
    const s = Math.sqrt((SQ * n) / (area * (Math.PI / 32)));
    const need = (c: Cell) => { const [x, y] = xy(c), back = 1 + (shape(Math.atan2(pc[1] - y, pc[0] - x)) - 1) * Math.min(1, s / RAMP); return Math.min(8, Math.max(2, Math.round(s * back * 0.7) + 2)); };
    return { n, shape, bay, pc, len, ang0, need };
  };
  // 섬 i 를 씨앗 칸에서 이웃과 상관없는 제 모양 그대로 키워, 그 칸들이 다른 섬과 바다 한 칸 이상 떨어져 있을 때만 차지 (아니면 null).
  // 섬 모양이 놓는 순서와 상관없어서, 아무것도 바뀌지 않았으면 다시 놓아도 모든 섬이 지난번 자리에 그대로
  type Fit = { n: number; shape: (th: number) => number; bay: (x: number, y: number) => number };
  const solo = (i: number, seed: Cell, f: Fit) => grow(i, seed, f.n, f.shape, f.bay, new Map());
  const room = (c: Cell) => !owner.has(cellKey(c)) && NEIGHBORS.every((d) => !owner.has(cellKey([c[0] + d[0], c[1] + d[1]])));
  const fits = (i: number, seed: Cell, f: Fit, ok = far(MOAT)) => {
    const got = solo(i, seed, f);
    if (!got.every((c) => room(c) && ok(c))) return null;
    for (const c of got) owner.set(cellKey(c), i);
    return got;
  };
  if (islands.length) cells[0] = grow(0, [0, 0], islands[0].commits.length, shapeOf(seedOf(islands[0])), noiseOf(hashOf(seedOf(islands[0]))));
  // 본섬 둘레 여백: 본섬 칸에서 MOAT 겹까지 칸마다 본섬과의 거리. far(lim)(c) = c 가 본섬 칸에서 lim 칸 넘게 떨어짐 (바다 lim 칸)
  let ring = cells[0] ?? [];
  for (const c of ring) moat.set(cellKey(c), 0);
  for (let d = 1; d <= MOAT; d++) {
    const next: Cell[] = [];
    for (const c of ring) for (const [dq, dr] of NEIGHBORS) { const m: Cell = [c[0] + dq, c[1] + dr]; if (!moat.has(cellKey(m))) { moat.set(cellKey(m), d); next.push(m); } }
    ring = next;
  }
  // 지난번 씨앗 칸(kept)에 섬이 제 모양 그대로 들어가면 거기서 먼저 자람: 다른 섬이 생기거나 없어지거나 커져도 섬들이 다시 놓이지 않게.
  // 부모 섬이 자리를 옮기거나 새로 생겨도(뒤처진 branch 를 checkout 해 그 섬의 아래쪽 기록을 넘겨받음) 제자리 (다리만 늘어남).
  // 나머지(새 섬, 자리를 잃은 섬)는 그 뒤에 순서대로 새로 찾음
  const later: number[] = [], bent: [number, Cell][] = [];
  for (let i = 1; i < islands.length; i++) {
    const seed = kept?.(islands[i]), got = seed ? fits(i, seed, look(i), far(MOAT_KEEP)) : null;
    if (got) cells[i] = got;
    else if (seed) bent.push([i, seed]);
    else later.push(i);
  }
  // 제 모양이 이웃에 닿게 된 섬(commit 이 늘어 바닷가 칸이 이웃 쪽으로 남): 제자리에서 이웃을 피해 자람. 점수가 commit 수와 상관없어 있던 칸은 그대로, 새 칸만 다른 바닷가로.
  // 제 모양에서 벗어난 칸이 절반을 넘으면(이웃이 자라 섬 자리를 덮음) 새 자리로.
  // ponytail: 먼저 있던 섬을 모름: 제 모양인 이웃이 자라 일그러진 섬의 씨앗 칸에 닿으면 일그러진 쪽이 새 자리로. 막으려면 지난번 칸을 place 에 넘겨 먼저 있던 땅을 비켜 자라게
  for (const [i, seed] of bent) {
    const f = look(i), free = new Set(solo(i, seed, f).map(cellKey));
    // 제 모양 안에 통째로 들어온 작은 섬은 새 자리로 (그대로 두면 이 섬이 둘레를 감싸 호수 속 섬이 됨)
    cells.forEach((cs, j) => {
      if (!j || cs.length >= f.n || !cs.every((c) => [[0, 0], ...NEIGHBORS].every((d) => free.has(cellKey([c[0] + d[0], c[1] + d[1]]))))) return;
      for (const c of cs) owner.delete(cellKey(c));
      delete cells[j]; later.push(j);
    });
    const own = new Map(owner), got = room(seed) && far(MOAT_KEEP)(seed) ? grow(i, seed, f.n, f.shape, f.bay, own, far(MOAT_KEEP)) : [];
    if (got.length === f.n && got.filter((c) => !free.has(cellKey(c))).length <= Math.max(3, f.n / 2)) { cells[i] = got; for (const c of got) owner.set(cellKey(c), i); }
    else later.push(i);
  }
  // 로컬 섬 먼저(원격 해역은 로컬 섬들이 차지한 범위 밖에서 시작), 그 안에서 번호 순. 부모 섬이 아직 없으면 뒤로 미룸 (fit 은 부모 섬의 칸을 봄)
  const sea = seasOf(islands).map((p) => p.map((s) => s.toLowerCase()));
  const under = (j: number, i: number, d: number) => sea[j].length >= d && sea[j].slice(0, d).join('/') === sea[i].slice(0, d).join('/');
  later.sort((a, b) => Number(!islands[a].local) - Number(!islands[b].local) || a - b);
  for (let q = 0; q < later.length; q++) {
    const i = later[q], f = fit(i), P = sea[i];
    if (!f) { later.push(i); continue; }
    const { n, shape, bay, ang0 } = f;
    // 갈라진 방향 둘레의 다섯 방향 중 빈 자리가 가장 가까운 쪽 (그 방향에 다른 땅이 있어 멀리 밀려나지 않게).
    // 같은 해역의 섬이 놓여 있으면 그 씨앗들의 가운데에서 열두 방향 중 빈 자리가 가장 가까운 쪽 (깊은 길부터. 위 해역에서 찾으면 둘레를 2칸 더 비워 작은 해역끼리 붙지 않게).
    // 원격 해역의 첫 섬은 로컬 칸의 가장 먼 거리 + 3칸 밖에서 시작하고 둘레를 5칸 더 비움
    // ponytail: 해역 쪽으로 가면 갈라진 칸과 멀어져 다리가 본섬을 가로질러 길어짐 (원격 해역의 다리는 흐리게 그림).
    // 해역 가운데에서 바깥으로 훑어, 섬이 백 개쯤인 해역은 처음 놓을 때 느려짐 (작은 branch 400개 자료에서 place 107ms → 256ms). 거슬리면 해역마다 마지막 빈 거리를 기억
    let mates: number[][] = [], extra = 0, edge = 0;
    for (let d = P.length; d >= (P[0] ? 1 : 2) && !mates.length; d--) {
      mates = cells.flatMap((c, j) => (c && under(j, i, d) ? [xy(c[0])] : []));
      if (mates.length && d < P.length) extra = 2;
    }
    // 원격 섬은 로컬 쪽으로 파고들지 않게: 해역의 첫 섬은 로컬 칸의 가장 먼 거리(rim) 밖, 둘째 섬부터는 제 해역 씨앗 중 원점에 가장 가까운 거리 밖
    // (rim 을 쓰면 로컬 섬이 나중에 자라 rim 이 커질 때 새 섬이 제 해역 옆이 아니라 먼 곳으로 감)
    const rim = P[0] ? cells.reduce((m, c, j) => (c && islands[j].local ? Math.max(m, ...c.map((x) => Math.hypot(...(xy(x) as [number, number])))) : m), 0) : -Infinity;
    const lim = P[0] && mates.length ? Math.min(...mates.map((p) => Math.hypot(p[0], p[1]))) : rim;
    // 남의 해역 띠(윤곽에서 바다 두 칸 남짓, IslandMap 의 SEA_BAND) 안에도 놓지 않음: 나중에 생긴 로컬 섬이 ORIGIN 바다의 섬처럼 보이지 않게
    const foreign = (c: Cell, rad: number) => {
      for (let q = -rad; q <= rad; q++) for (let r = Math.max(-rad, -rad - q); r <= Math.min(rad, rad - q); r++) { const o = owner.get(cellKey([c[0] + q, c[1] + r])); if (o !== undefined && sea[o][0] !== P[0]) return true; }
      return false;
    };
    const outside = (c: Cell) => Math.hypot(...(xy(c) as [number, number])) > lim && !foreign(c, 3);
    if (!mates.length && P[0]) { edge = rim + 3 * SQ; extra = 5; }
    const need = (c: Cell) => f.need(c) + extra;
    const pc = mates.length ? [0, 1].map((k) => mates.reduce((s, p) => s + p[k], 0) / mates.length) : f.pc, len = mates.length ? 0 : Math.max(f.len, edge);
    const spot = (a: number, d: number) => toHex(pc[0] + Math.cos(a) * d, pc[1] + Math.sin(a) * d);
    const reach = (a: number) => { let d = len + SQ; for (let k = 0; k < 200 && !(clear(spot(a, d), need(spot(a, d))) && outside(spot(a, d)) && !foreign(spot(a, d), need(spot(a, d)) + 2)); k++) d += SQ; return d; };
    const dirs = mates.length ? Array.from({ length: 12 }, (_, k) => (k * Math.PI) / 6) : [0, 0.45, -0.45, 0.9, -0.9].map((o) => ang0 + o);
    const rs = dirs.map(reach), ang = dirs[rs.indexOf(Math.min(...rs))];
    // 처음 키워 본 제 모양(free)을 다음 씨앗들에 먼저 옮겨 대 봄: 큰 섬도 씨앗마다 다시 키우지 않게.
    // 칸마다 흔들림이 달라 모양이 바닷가에서 조금 다를 수 있어, 다른 섬과 겹치는 칸이 없을 때만 그 자리에서 다시 키워 확인 (fits.
    // 바다 한 칸 띄움까지 보면 실제로는 들어가는 자리를 건너뛰어 섬이 멀어짐)
    let free: Cell[] | undefined;
    for (let d = reach(ang) - SQ, steps = 0; ; d += SQ, steps++) {
      const seed = spot(ang, d);
      if (!(clear(seed, steps > 200 ? 2 : need(seed)) && outside(seed)) && steps < 400) continue;
      free ??= solo(i, seed, f);
      const [q0, r0] = free[0], got = free.every(([q, r]) => !owner.has(cellKey([q - q0 + seed[0], r - r0 + seed[1]]))) ? fits(i, seed, f, (c) => far(MOAT)(c) && outside(c)) : null;
      if (got) { cells[i] = got; break; }
      // ponytail: 400 칸을 가도 제 모양이 들어갈 자리가 없으면(사실상 없는 일) 이웃을 피해 일그러진 채로
      if (steps >= 400) { cells[i] = grow(i, seed, n, shape, bay, owner, far(MOAT)); break; }
    }
  }
  return { cells, owner };
}

/**
 * 섬 사이를 k 배로 벌림 (지도 설정의 섬 간격): 섬마다 씨앗 칸을 첫 섬의 씨앗(원점)에서 k 배 먼 칸으로 옮기고 칸은 모양 그대로 따라감.
 * 가까운 섬부터 놓고, 먼저 놓인 섬과 바다 한 칸 안으로 붙으면 조금씩 더 멀리. k = 1 이면 그대로 (배치 기억은 늘 벌리기 전 칸으로)
 * ponytail: 밀려난 섬이 있으면 섬 하나가 생기거나 없어질 때 그 뒤 섬들의 밀림이 달라질 수 있음. 거슬리면 밀림 없이 놓이는 k 만 고르게
 */
export function apart(cells: Cell[][], k: number): Cell[][] {
  if (k <= 1) return cells;
  const taken = new Set<string>(), out: Cell[][] = [];
  const free = (c: Cell) => !taken.has(cellKey(c)) && NEIGHBORS.every((d) => !taken.has(cellKey([c[0] + d[0], c[1] + d[1]])));
  const far = (i: number) => Math.hypot(...(xy(cells[i][0]) as [number, number]));
  for (const i of cells.map((_, i) => i).sort((a, b) => far(a) - far(b))) {
    const [x, y] = xy(cells[i][0]);
    for (let m = k; ; m += 0.05) {
      const [q, r] = toHex(x * m, y * m), dq = q - cells[i][0][0], dr = r - cells[i][0][1];
      const got = cells[i].map(([a, b]): Cell => [a + dq, b + dr]);
      if (got.every(free) || m > k + 20) { for (const c of got) taken.add(cellKey(c)); out[i] = got; break; }
    }
  }
  return out;
}

/** commit → [섬, 순번]: 지도에 칸이 있는 commit 의 자리 */
export function tileIndex(islands: Island[]): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  islands.forEach((isl, i) => isl.commits.forEach((h, k) => out.set(h, [i, k])));
  return out;
}

// 꼭짓점 정수 좌표: x = X * √3/2, y = Y / 2 (반지름 1, 뾰족한 쪽이 위). 칸 (q, r) 의 중심 = (2q + r, 3r)
const CORNER = [[1, 1], [0, 2], [-1, 1], [-1, -1], [0, -2], [1, -1]]; // 30, 90, ..., 330 도 (y 아래로)
const SIDE: Cell[] = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]; // 0, 60, ..., 300 도 쪽 이웃: 그 변은 꼭짓점 d-1 → d
/**
 * 칸들의 바깥 윤곽: 이웃이 비어 있는 변만 모아 이은 고리들 (바깥은 화면에서 시계 방향, 구멍은 반대라 nonzero 로 채우면 구멍이 빔).
 * 육각 칸에서는 꼭짓점마다 나가는 둘레 변이 많아야 하나라 끝을 따라가기만 하면 고리가 닫힘
 */
export function ringsOf(cells: Cell[]): number[][][] {
  const has = new Set(cells.map(cellKey)), next = new Map<string, number[]>();
  for (const [q, r] of cells) {
    const X = 2 * q + r, Y = 3 * r;
    SIDE.forEach(([dq, dr], d) => {
      if (has.has(cellKey([q + dq, r + dr]))) return;
      const a = CORNER[(d + 5) % 6], b = CORNER[d];
      next.set(`${X + a[0]},${Y + a[1]}`, [X + b[0], Y + b[1]]);
    });
  }
  const rings: number[][][] = [];
  for (const start of next.keys()) {
    const ring: number[][] = [];
    for (let at = start, p = next.get(at); p; p = next.get(at)) { next.delete(at); ring.push(p); at = p.join(','); }
    rings.push(ring);
  }
  return rings;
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
 * 읽는 범위(git log 순서로 최근 몇 개)의 경계를 넘나든 commit (git 에는 그대로 있어 가라앉거나 솟지 않음). oldCut, nowCut = 그 목록의 끝이 잘렸음 (더 오래된 commit 이 있음).
 * 목록 순서 = git log 가 자른 순서
 * (작성 시각으로 재면 오래전에 쓴 commit 을 rebase 해 push 한 것이 새 commit 이 아니게 됨).
 * drop = 지난번 목록에서 이번 마지막 commit 보다 뒤에 있다가 빠진 것 (이번 마지막 commit 이 지난번에 없으면 범위가 넓어진 것이라 없음).
 * back = 이번 목록에서 지난번 commit 중 아직 남은 마지막 것보다 뒤에 오는 새 commit (지난번 마지막 commit 이 지워져도: 오래된 branch 를 지움)
 */
/** 끝이 잘린 commit 목록 now 를 지난번 목록 old 의 commit 중 now 에 아직 남은 마지막 것에서 자름 (그보다 뒤의 commit 을 now 에서 지움) */
export function stickEnd(now: Map<string, unknown>, old: Map<string, unknown>) {
  const ks = [...old.keys()];
  let j = ks.length - 1, past = false;
  while (j >= 0 && !now.has(ks[j])) j--;
  if (j >= 0) for (const h of [...now.keys()]) { if (past) now.delete(h); else past = h === ks[j]; }
}

export function edgeMoves(old: Map<string, unknown>, now: Map<string, unknown>, oldCut: boolean, nowCut: boolean) {
  const after = (a: Map<string, unknown>, b: Map<string, unknown>, cut: boolean, walk: boolean) => {
    const ka = [...a.keys()], kb = [...b.keys()];
    let j = cut ? ka.length - 1 : -1;
    while (walk && j >= 0 && !b.has(ka[j])) j--;
    const k = j < 0 ? -1 : kb.indexOf(ka[j]);
    return k < 0 ? [] : kb.slice(k + 1);
  };
  return { drop: new Set(after(now, old, nowCut, false).filter((h) => !now.has(h))), back: new Set(after(old, now, oldCut, true).filter((h) => !old.has(h))) };
}

/**
 * 다시 쓴 commit (rebase, 메시지를 그대로 둔 amend): 새로 생긴 commit → 작성자, 작성 시각, 제목이 같고 이번에 빠진 옛 commit.
 * 옛 commit 이 남아 있으면(cherry-pick) 짝이 아님. merge commit 은 빼고 (twins 와 같은 기준)
 */
export function heirs(fresh: Iterable<string>, now: Map<string, ICommit>, old: Map<string, ICommit>) {
  const sig = (c: ICommit) => [c.author, c.at, c.subject].join('\x1f'), lost = new Map<string, string>(), out = new Map<string, string>();
  for (const [h, c] of old) if (!now.has(h) && !c.merged.length) lost.set(sig(c), h);
  for (const h of fresh) {
    const c = old.has(h) ? undefined : now.get(h), o = c && lost.get(sig(c));
    if (o) out.set(h, o);
  }
  return out;
}

/**
 * 자리가 바뀐 칸 (fast-forward, pull 로 다른 섬의 commit 이 들어옴): commit → 옛 자리 - 새 자리 - shift(그 섬이 통째로 옮긴 만큼).
 * 섬과 같이 옮긴 칸은 빠짐 (섬이 미끄러지는 위에 칸이 따로 날아옴). 지난번에 없던 commit 은 빠지고, limit 를 넘으면 없음 (움직임 없이 그림)
 */
export function flights(now: Map<string, number[]>, before: Map<string, number[]>, shift: (h: string) => number[], limit: number) {
  const out = new Map<string, [number, number]>();
  for (const [h, b] of now) {
    const a = before.get(h);
    if (!a) continue;
    const s = shift(h), dx = a[0] - b[0] - s[0], dy = a[1] - b[1] - s[1];
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) out.set(h, [dx, dy]);
    if (out.size > limit) return new Map<string, [number, number]>();
  }
  return out;
}

/** 이번에 push 된 commit: 지난번(prev)엔 원격에 없고 지금(now)은 있는 것. 지난번을 모르거나 원격이 없었으면 없음 (처음 열 때, 원격을 처음 붙일 때 모든 칸이 움직이지 않게) */
export function pushedNow(prev: Set<string> | null, now: Set<string> | null): string[] {
  return prev && now ? [...now].filter((h) => !prev.has(h)) : [];
}

/**
 * merge 선: [들어온 commit, merge commit]. 두 commit 이 지도에 있고 다른 섬일 때만 (지워진 branch 의 commit 은 받은 섬의 칸이라 선이 없음)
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
const AROUND = [-90, 90, 0, 180, -60, -120, 60, 120, -30, -150, 30, 150, -75, -105, 75, 105, -45, -135, 45, 135, -15, -165, 15, 165]; // 이름표 방향(도, y 아래로): 위, 아래, 오른쪽, 왼쪽, 그다음 비스듬히, 그 사이
/**
 * 섬 하나의 이름표 후보 자리 (w x h 상자). pts = 그 섬의 칸 중심.
 * 1) 섬 가운데에서 24 방향(AROUND 순)으로, 상자가 지나갈 폭 안의 바닷가에서 gap 만큼 떨어진 바다 위 (섬이 들쭉날쭉해도 바로 옆 바닷가에 붙음).
 * 2) 마지막 수단: 섬 땅 위, 칸이 많은 가로줄 셋의 가운데 (이름표의 canvas 색 테두리로 읽힘. 자기 칸만 덮음)
 */
export function labelCands(pts: { x: number; y: number }[], w: number, h: number, gap: number): Rect[] {
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length, cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const out = AROUND.map((deg) => {
    const ux = Math.cos((deg * Math.PI) / 180), uy = Math.sin((deg * Math.PI) / 180);
    // 가운데에서 그 방향으로 상자를 밀 때 자기 칸(gap 까지)에 마지막으로 닿는 거리
    const reach = Math.max(0, ...pts.map((p) => {
      const until = (d: number, u: number, half: number) => (Math.abs(u) > 1e-9 ? [(d * Math.sign(u) - half) / Math.abs(u), (d * Math.sign(u) + half) / Math.abs(u)] : Math.abs(d) < half ? [-Infinity, Infinity] : [1, 0]);
      const [a0, a1] = until(p.x - cx, ux, w / 2 + gap), [b0, b1] = until(p.y - cy, uy, h / 2 + gap);
      return Math.max(a0, b0) < Math.min(a1, b1) ? Math.min(a1, b1) : 0;
    }));
    return { x: cx + ux * reach - w / 2, y: cy + uy * reach - h / 2, w, h };
  });
  const rows = new Map<number, number[]>();
  for (const p of pts) { const k = Math.round(p.y); rows.set(k, [...(rows.get(k) ?? []), p.x]); }
  const wide = [...rows].sort((a, b) => b[1].length - a[1].length || Math.abs(a[0] - cy) - Math.abs(b[0] - cy)).slice(0, 3);
  for (const [y, xs] of wide) out.push({ x: (Math.min(...xs) + Math.max(...xs)) / 2 - w / 2, y: y - h / 2, w, h });
  return out;
}
/**
 * 섬 이름표 배치 (좌표는 한 가지로만 주면 됨). 지금 보이는 범위(view)와 상자(box)가 겹치는 섬만 다룸.
 * 순서 = first(고른 섬, 현재 branch 의 섬), 그다음 commit 이 많은 섬부터. 섬마다 후보 자리(cands)를 앞에서부터 보고
 * view 안에 다 들어가고 이미 놓인 이름표와 겹치지 않는 첫 자리를 씀. 맞는 자리가 없으면 그 섬은 이름 없음.
 * tiles 를 주면 다른 섬의 칸(중심에서 r 안쪽)을 덮는 자리와, 제 섬보다 다른 섬에 더 가까운 자리(그 섬의 이름으로 읽힘)도 못 씀. first 만은 그런 자리밖에 없으면 가장 적게 덮는 자리에 그림.
 * pref = 지난번에 고른 후보 번호: 아직 맞으면 그 자리를 먼저 봄 (확대, 옮기기 중에 이름표가 이쪽저쪽으로 뛰지 않게).
 * 섬 땅 위(labelCands 의 마지막 수단)는 예외: 바닷가 자리가 다시 비면 바닷가로 (패널을 닫거나 축소해 자리가 나면)
 * 반환: 섬 번호 → 고른 자리 (cands 의 그 객체)
 * ponytail: 후보마다 보이는 칸을 전부 훑음. 섬이 수백 개, 보이는 칸이 수만 개면 칸을 격자에 나눠 담음
 */
export function layLabels(
  items: { box: Rect; cands: Rect[]; pref?: number; on?: number }[], size: number[], first: number[], view: Rect,
  tiles: { x: number; y: number; i: number }[] = [], r = 0,
): Map<number, Rect> {
  const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const inside = (a: Rect) => a.x >= view.x && a.y >= view.y && a.x + a.w <= view.x + view.w && a.y + a.h <= view.y + view.h;
  const live = new Set(items.map((_, i) => i).filter((i) => hit(items[i].box, view)));
  const head = [...new Set(first)].filter((i) => live.has(i));
  const rest = [...live].filter((i) => !head.includes(i)).sort((a, b) => size[b] - size[a] || a - b);
  const m = r * 2, near = tiles.filter((p) => p.x > view.x - m && p.x < view.x + view.w + m && p.y > view.y - m && p.y < view.y + view.h + m);
  // 덮는 다른 칸 수. 해역 이름(i = -1)은 바다에 적힌 글자라 섬의 칸보다 가볍게 셈
  const covers = (i: number, b: Rect, on = i) => near.reduce((n, p) => n + (p.i !== i && p.i !== on && p.x > b.x - r && p.x < b.x + b.w + r && p.y > b.y - r && p.y < b.y + b.h + r ? (p.i === -1 ? 0.1 : 1) : 0), 0);
  // 제 섬에 가장 가까운 자리인지 (제 칸이 보이지 않으면 견주지 않음)
  const mine = (i: number, b: Rect, on = i) => {
    let me = Infinity, other = Infinity;
    for (const p of near) {
      if (p.i === -1) continue;
      const d = Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h));
      if (p.i === i || p.i === on) me = Math.min(me, d); else other = Math.min(other, d);
    }
    return me === Infinity || me < other;
  };
  const least = (cs: Rect[], n: (c: Rect) => number) => cs.map((c) => [n(c), c] as const).reduce<readonly [number, Rect] | undefined>((a, b) => (!a || b[0] < a[0] ? b : a), undefined)?.[1];
  const out = new Map<number, Rect>();
  for (const i of [...head, ...rest]) {
    const free = (c: Rect) => inside(c) && ![...out.values()].some((p) => hit(p, c));
    const { cands, pref, on } = items[i], p = pref !== undefined && pref < AROUND.length ? cands[pref] : undefined;
    const order = p ? [p, ...cands.filter((c) => c !== p)] : cands;
    // on = 이름표가 올라앉은 섬 (섬 없는 현재 branch 의 HEAD 칸): 바다 자리가 없으면 그 섬의 칸은 덮어도 됨 (이웃 섬 위에 얹혀 그 섬의 이름처럼 보이지 않게)
    const b = order.find((c) => free(c) && !covers(i, c) && mine(i, c, on)) ?? (on !== undefined ? order.find((c) => free(c) && !covers(i, c, on)) : undefined) ?? (head.includes(i) ? least(order.filter(free), (c) => covers(i, c, on)) : undefined);
    if (b) out.set(i, b);
  }
  return out;
}
/**
 * 해역 이름 자리: 해역마다 후보 상자(cands, 앞이 먼저) 중 섬 칸(중심에서 r 안쪽)과 이미 놓인 해역 이름에 겹치지 않는 첫 자리. 놓는 순서 = 주어진 순서 (큰 해역을 먼저 줌).
 * 그런 자리가 없으면 해역 이름끼리는 안 겹치고 섬 칸을 가장 적게 덮는 자리, 그것도 없으면 첫 후보 (겹친 채로). 반환: 해역마다 고른 후보 번호
 * ponytail: 후보마다 모든 칸을 훑음 (해역 수 x 후보 수 x 칸 수). 칸이 수만 개면 칸을 격자에 나눠 담음
 */
export function laySeaNames(cands: Rect[][], tiles: { x: number; y: number }[], r: number): number[] {
  const hit = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const put: Rect[] = [];
  return cands.map((cs) => {
    const apart = (c: Rect) => !put.some((p) => hit(p, c));
    const wet = cs.map((c) => (apart(c) ? tiles.reduce((n, p) => n + (p.x > c.x - r && p.x < c.x + c.w + r && p.y > c.y - r && p.y < c.y + c.h + r ? 1 : 0), 0) : Infinity));
    const j = Math.max(0, wet.indexOf(Math.min(...wet)));
    put.push(cs[j]);
    return j;
  });
}

// 섬 지도 카메라 (IslandMap 의 useZoom). Box = viewBox [x, y, 너비, 높이], 화면에는 가운데 맞춤(meet)으로 그림. 지도 밖으로 나가지 않게 당기는 것은 부르는 쪽
export type Box = [number, number, number, number];
type Area = { l: number; t: number; w: number; h: number }; // 지도 칸의 화면 자리와 크기 (px)
/** 범위 v 로 크기 s(화면 px)인 칸에 실제로 보이는 범위: 가운데 맞춤이라 남는 쪽 여백까지 */
export function seenOf(v: Box, s: [number, number] | null): Box {
  if (!s || !s[0] || !s[1]) return v;
  const k = Math.max(v[2] / s[0], v[3] / s[1]);
  return [v[0] + (v[2] - s[0] * k) / 2, v[1] + (v[3] - s[1] * k) / 2, s[0] * k, s[1] * k];
}
/** 범위 a 로 그린 칸(크기 s)을 범위 b 로 보이게 하는 CSS transform [tx, ty, 배율] (원점은 칸 왼쪽 위). 다시 그리지 않고 합성만으로 옮기고 키울 때 */
export function lens(a: Box, b: Box, s: [number, number]): [number, number, number] {
  const [ax, ay, aw] = seenOf(a, s), [bx, by, bw] = seenOf(b, s), k = s[0] / bw;
  return [(ax - bx) * k, (ay - by) * k, aw / bw];
}
/** 2차 곡선 p0-c-p1 을 길이 L 안팎의 조각으로 나눔: [x0, y0, cx, cy, x1, y1, 조각 시작까지의 길이]. 점선 위상을 stroke-dashoffset 으로 잇는 데 씀 */
export function pieces(p0: number[], c: number[], p1: number[], L: number): number[][] {
  // 꽃잎(blossom) f(a, b): f(t, t) 는 곡선 위 점, f(a, b) 는 [a, b] 조각의 조절점
  const f = (a: number, b: number) => [0, 1].map((k) => (1 - a) * (1 - b) * p0[k] + ((1 - a) * b + a * (1 - b)) * c[k] + a * b * p1[k]);
  const len = (a: number, b: number) => {
    let s = 0;
    for (let j = 0, q = f(a, a); j < 8; j++) { const t = a + ((b - a) * (j + 1)) / 8, r = f(t, t); s += Math.hypot(r[0] - q[0], r[1] - q[1]); q = r; }
    return s;
  };
  const n = Math.max(1, Math.ceil(len(0, 1) / L)), out: number[][] = [];
  for (let j = 0, s = 0; j < n; j++) {
    const a = j / n, b = (j + 1) / n;
    out.push([...f(a, a), ...f(a, b), ...f(b, b), s]);
    s += len(a, b);
  }
  return out;
}
// 2차 곡선 q = [x0, y0, cx, cy, x1, y1] 의 t 자리, [a, b] 조각, 길이
export const qAt = (q: number[], t: number) => [0, 1].map((k) => (1 - t) ** 2 * q[k] + 2 * (1 - t) * t * q[2 + k] + t * t * q[4 + k]);
/** 곡선 q 의 t 자리에서 나아가는 쪽 (길이는 뜻 없음) */
export const qDir = (q: number[], t: number) => [0, 1].map((k) => (1 - t) * (q[2 + k] - q[k]) + t * (q[4 + k] - q[2 + k]));
export const qPart = (q: number[], a: number, b: number) => { const f = (u: number, v: number) => [0, 1].map((k) => (1 - u) * (1 - v) * q[k] + ((1 - u) * v + u * (1 - v)) * q[2 + k] + u * v * q[4 + k]); return [...f(a, a), ...f(a, b), ...f(b, b)]; };
export const qLen = (q: number[]) => { let s = 0; for (let j = 0, p = qAt(q, 0); j < 16; j++) { const r = qAt(q, (j + 1) / 16); s += Math.hypot(r[0] - p[0], r[1] - p[1]); p = r; } return s; };
/**
 * 2차 곡선 q 중 어느 섬의 칸에도 놓이지 않는 바다 구간들 (merge 점선과 배는 이 구간에만): [t0, t1, k0, k1][] (t = 곡선의 매개변수, k = 길이 비율 0~1).
 * s = q 좌표에서 칸 반지름의 크기 (지도 좌표면 S), sy = 세로의 크기 (지도 세로를 누른 카툰 바다면 S * TILT). 칸 반지름 1/SEA_STEP 간격으로 찍고, 바다와 땅이 바뀌는 곳은 반씩 나눠 칸 경계에 맞춤 (바다 쪽 끝)
 * ponytail: 찍는 간격보다 좁게 스치는 칸 모서리는 못 봄 (선이 칸 귀퉁이를 아주 조금 지날 수 있음)
 */
export function seaSpans(q: number[], owner: Map<string, number>, s = 1, sy = s): number[][] {
  const land = (t: number) => { const [x, y] = qAt(q, t); return owner.has(cellKey(toHex(x / s, y / sy))); };
  const edge = (a: number, b: number) => { const la = land(a); for (let j = 0; j < 10; j++) { const m = (a + b) / 2; if (land(m) === la) a = m; else b = m; } return la ? b : a; };
  const L = qLen(q), n = Math.max(2, Math.ceil((L / s) * SEA_STEP)), out: number[][] = [];
  let t0 = land(0) ? -1 : 0, was = land(0);
  for (let j = 1; j <= n; j++) {
    const b = j / n, lb = land(b);
    if (lb === was) continue;
    const e = edge((j - 1) / n, b);
    if (was) t0 = e; else { out.push([t0, e]); t0 = -1; }
    was = lb;
  }
  if (t0 >= 0) out.push([t0, 1]);
  const k = (t: number) => (t > 0 && L ? qLen(qPart(q, 0, t)) / L : 0);
  return out.filter(([a, b]) => b > a).map(([a, b]) => [a, b, k(a), k(b)]);
}
const SEA_STEP = 8;
/**
 * 배(몸통 반지름 r) 몸통이 어느 섬의 칸에도 걸치지 않는 뱃길 구간들: [t0, t1, k0, k1][] (t = 곡선의 매개변수, k = 길이 비율). 배는 이 구간에서만 보임.
 * 배는 뱃길을 따라 돌므로 어느 쪽을 보든 걸치지 않게 뱃길 위 점이 아니라 그 둘레(반지름 r)를 봄. 몸통 길이(2r)보다 짧은 구간은 뺌. s, sy 는 seaSpans 와 같음.
 * ponytail: 칸 반지름 1/8 간격으로 둘레 16 점과 가운데만 봄 (점 사이로 아주 조금 스치는 칸 모서리는 못 봄)
 */
export function hullSpans(q: number[], r: number, owner: Map<string, number>, s = 1, sy = s): number[][] {
  const clear = ([x, y]: number[]) => [[0, 0], ...Array.from({ length: 16 }, (_, j) => [Math.cos(j * Math.PI / 8), Math.sin(j * Math.PI / 8)])].every(([u, v]) => !owner.has(cellKey(toHex((x + u * r) / s, (y + v * r) / sy))));
  const n = Math.max(2, Math.ceil(qLen(q) / (s * 0.125))), out: number[][] = [];
  let len = 0, p = qAt(q, 0), run: number[] | null = null;
  for (let j = 0; j <= n; j++) {
    const t = j / n, c = qAt(q, t);
    len += Math.hypot(c[0] - p[0], c[1] - p[1]);
    p = c;
    if (clear(c)) { if (run) { run[1] = t; run[3] = len; } else run = [t, t, len, len]; }
    else if (run) { out.push(run); run = null; }
  }
  if (run) out.push(run);
  return out.filter((w) => w[3] - w[2] > r * 2).map(([a, b, ka, kb]) => [a, b, len ? ka / len : 0, len ? kb / len : 0]);
}
/** 배가 바다에 나오는 자리(last false)와 닿아 머무는 자리(last true): 몸통이 걸치지 않는 구간(hullSpans) 중 첫 구간의 시작, 끝 구간의 끝. [x, y, 길이 비율 k], 그런 구간이 없으면 null */
export function portAt(q: number[], r: number, last: boolean, owner: Map<string, number>, s = 1, sy = s): number[] | null {
  const h = hullSpans(q, r, owner, s, sy);
  if (!h.length) return null;
  const w = last ? h[h.length - 1] : h[0];
  return [...qAt(q, last ? w[1] : w[0]), last ? w[3] : w[2]];
}
/** 사각형 q(x0, y0, x1, y1)가 보이게 v 를 가장 적게 옮긴 범위. 이 배율로 안 들어가면 null */
export function into(v: Box, q: number[], s: [number, number] | null): Box | null {
  const [sx, sy, sw, sh] = seenOf(v, s);
  if (q[2] - q[0] > sw || q[3] - q[1] > sh) return null;
  const d = (lo: number, hi: number, o: number, l: number) => (lo < o ? lo - o : hi > o + l ? hi - o - l : 0);
  return [v[0] + d(q[0], q[2], sx, sw), v[1] + d(q[1], q[3], sy, sh), v[2], v[3]];
}
/** 지도 칸의 화면 자리가 o 에서 r 로 바뀔 때(옆 패널): v 의 배율과 지도 점의 화면 자리를 그대로 둔 범위. a = 지도 비율(너비 / 높이) */
export function carry(v: Box, o: Area, r: Area, a: number): Box {
  const k = Math.max(v[2] / o.w, v[3] / o.h), vw = Math.min(r.w * k, r.h * k * a), vh = vw / a;
  const cx = v[0] + v[2] / 2 + (r.l + r.w / 2 - o.l - o.w / 2) * k, cy = v[1] + v[3] / 2 + (r.t + r.h / 2 - o.t - o.h / 2) * k;
  return [cx - vw / 2, cy - vh / 2, vw, vh];
}
/** 범위 v 를 너비가 max 를 넘지 않게, 가운데를 두고 줄임 */
export function narrow(v: Box, max: number): Box {
  const k = Math.min(1, max / v[2]), w = v[2] * k, h = v[3] * k;
  return [v[0] + (v[2] - w) / 2, v[1] + (v[3] - h) / 2, w, h];
}
/** 지도 전체(base)보다 넓게 보던 범위 v 를 창 크기가 바뀐 뒤(칸 o 에서 r 로) 다시 정함: 창이 줄면 섬의 화면 크기를 두고 둘레의 바다부터 줄임. 바다가 다 줄면 null (지도 전체). 창이 커지면 v 그대로 */
export function trimSea(v: Box, o: Area, r: Area, base: Box): Box | null {
  const n = carry(v, o, r, base[2] / base[3]);
  return n[2] <= base[2] ? null : n[2] < v[2] ? n : v;
}

// 지도 설정 (IslandMap 의 Tune): gap = 섬 간격 배율(apart), join = 원격 branch 가 앞선 commit 을 로컬 섬에(claim),
// names = branch 이름표, forks = branch 선 (갈라져 나온 칸과 섬을 잇는 다리와 그 칸의 고리), merges = merge 선, tile = 칸 크기 배율, line = 다리와 merge 선 굵기 배율. 수는 슬라이더 범위(LOOK_RANGE) 안
// sky = 하늘 (낮, 노을, 밤), fps = 바다 움직임의 FPS (0 = 화면 주사율, -1 = 멈춤), off = 끈 카툰 층 (SEA_LAYERS. film 은 그림이 아니라 따라가는 카메라: film.ts)
// sea = 카툰 바다로 그림. 저장하지 않음: ⚙ 설정의 "섬 그림: 단순"(uiMode 의 plainIsle)이면 IslandMap, TreeMap 이 false 로 바꿔 예전 단순한 지도로 그림
export const SKIES = ['day', 'sunset', 'night'] as const;
export const FPS = [-1, 15, 30, 60, 0] as const;
export const SEA_LAYERS = ['film', 'waves', 'foam', 'clouds', 'decor', 'tags', 'beam', 'boats', 'trips', 'splash'] as const;
export type SeaLayer = (typeof SEA_LAYERS)[number];
export type Look = { gap: number; join: boolean; names: boolean; forks: boolean; merges: boolean; tile: number; line: number; sea: boolean; sky: (typeof SKIES)[number]; fps: (typeof FPS)[number]; off: SeaLayer[] };
export const LOOK: Look = { gap: 1, join: false, names: true, forks: true, merges: true, tile: 1, line: 1, sea: true, sky: 'day', fps: 30, off: [] };
export const LOOK_RANGE = { gap: [1, 3], tile: [1, 1.15], line: [0.5, 3] } as const;
/**
 * 기억해 둔 설정 글자(ga.map.look): 깨졌거나 옛 형식이면 없는 값만 기본값, 범위 밖 수는 범위 안으로, 형이 다른 값은 기본값.
 * FPS 는 rate 로 적음: v0.1.46 까지의 fps 60 은 기본값이 그대로 적힌 것일 수 있어 지금 기본값(30)으로, 다른 수는 고른 것이므로 그대로.
 * 예전에 지도 설정에 적던 단순한 지도 값(plain, 더 옛날의 sea)은 읽지 않음: 심플 섬은 ⚙ 설정(ga.isle.plain)에 따로 둠
 */
export const lookText = ({ sea: _, fps, ...rest }: Look) => JSON.stringify({ ...rest, rate: fps });
export function lookFrom(raw: string | null): Look {
  let v: Record<string, unknown> = {};
  try { const o = JSON.parse(raw ?? '{}'); if (o && typeof o === 'object') v = o; } catch { /* 깨진 글자 */ }
  const num = (k: keyof typeof LOOK_RANGE) => { const x = v[k], [lo, hi] = LOOK_RANGE[k]; return typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : LOOK[k]; };
  const on = (k: 'join' | 'names' | 'forks' | 'merges') => { const x = v[k]; return typeof x === 'boolean' ? x : LOOK[k]; };
  const sky = SKIES.find((s) => s === v.sky) ?? LOOK.sky, fps = FPS.find((s) => s === v.rate) ?? FPS.find((s) => s === v.fps && s !== 60) ?? LOOK.fps;
  const off = Array.isArray(v.off) ? SEA_LAYERS.filter((s) => (v.off as unknown[]).includes(s)) : LOOK.off;
  return { gap: num('gap'), join: on('join'), names: on('names'), forks: on('forks'), merges: on('merges'), tile: num('tile'), line: num('line'), sea: true, sky, fps, off };
}

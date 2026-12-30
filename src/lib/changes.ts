// git status / numstat / diff 출력 파싱 (순수 로직)
import { byName } from '../sort.ts';
// xy: 충돌 파일만. git status 의 두 글자 (UU = 양쪽이 고침, UD = 상대가 지움, DU = 내가 지움, AA = 양쪽이 추가 …)
// from: stage 된 이름 변경(R)의 옛 경로. added: 마지막 commit 에 없는 파일 (uniqueFiles 가 합친 줄에만: 새로 stage 한 뒤 또 고치거나 지웠으면 code 는 M, D)
export type Entry = { file: string; code: string; untracked: boolean; xy?: string; from?: string; added?: boolean };
// 마지막 commit 안에서의 경로 ('' = 아직 commit 된 적이 없음). 두 줄로 나오는 파일은 stage 된 줄을 따름: 새로 stage 한 뒤 또 고친 파일의 작업 중 줄은 M, 추적을 중지한 파일은 새 파일(?)로 나와 그 줄만으로는 모름
export const headPath = (staged: Entry[], e: Entry): string => { const s = staged.find((x) => x.file === e.file) ?? e; return s.untracked || s.added || s.code === 'A' ? '' : s.from ?? s.file; };
export const nested = (x: Entry) => x.untracked && x.file.endsWith('/'); // 안에 다른 git 저장소나 worktree 가 있는 새 폴더: git 은 안의 파일 대신 '이름/' 하나로 알림
// 줄, hunk 를 골라 다룰 수 없는 파일: 새 파일과 충돌(파일 전체로만 다룸), stage 된 이름 변경(새 경로만 풀면 옛 경로의 삭제가 stage 에 남음),
// stage 된 삭제(index 에 파일이 없어 일부만 되살릴 수 없음), 형식이 바뀐 파일(T: 일반 파일과 바로가기, submodule 사이. 지움과 새 파일 두 구간이라 통째로만)
export const noPick = (e: Entry | undefined, staged: boolean) => !e || e.untracked || /[?UT]/.test(e.code) || (staged && (!!e.from || e.code === 'D'));
// diff, show, blame 의 출력이 20MB 를 넘으면 Rust 가 내용 대신 넘기는 표시 (lib.rs 의 TOO_BIG)
export const TOO_BIG = '\x01too-big';
// stage 된 변경을 볼 때의 git diff 인자: 이름 변경은 옛 경로도 함께 주어야 새 파일 전체가 아니라 바뀐 줄만 나옴
export const cachedArgs = (e: Entry | undefined, file: string) => (e?.from ? ['diff', '--cached', '-M', '--', file, e.from] : ['diff', '--cached', '--', file]);
// 작업 폴더 쪽: submodule 안의 추적하지 않는 파일까지 봄 (git status 는 변경으로 세는데 git diff 는 기본으로 빼서, 목록에 있는 submodule 의 내용이 비어 나옴)
export const workArgs = (file: string) => ['diff', '--ignore-submodules=none', '--', file];
export type Stat = { add: number; del: number } | 'bin';
export type StatMap = Map<string, Stat>;
// conflicts: 충돌이 풀리지 않은 파일 (merge, rebase, cherry-pick 이 멈춘 동안)
export type Changes = { staged: Entry[]; unstaged: Entry[]; statS: StatMap; statU: StatMap; conflicts: string[] };

// git 이 충돌(unmerged)로 표시하는 XY 짝: 어느 한쪽이 U 이거나 양쪽이 함께 추가, 삭제
const UNMERGED = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);

export function parseStatus(raw: string): { staged: Entry[]; unstaged: Entry[]; conflicts: string[] } {
  const staged: Entry[] = [];
  const unstaged: Entry[] = [];
  const conflicts: string[] = [];
  const f = raw.split('\0');
  for (let i = 0; i < f.length; i++) {
    const e = f[i];
    if (e.length < 4) continue;
    const x = e[0], y = e[1], file = e.slice(3);
    const orig = x === 'R' || x === 'C' || y === 'R' || y === 'C' ? f[++i] : undefined; // 원본 경로 필드 소비
    if (x === '?') { unstaged.push({ file, code: '?', untracked: true }); continue; }
    if (x === '!') continue;
    // 충돌 파일은 stage 안 됨 쪽에만 한 줄: stage(git add)가 해결 표시. staged 쪽에 두면 unstage(restore --staged)가 index 의 충돌 기록을 지워
    // 충돌이 없는 것처럼 보이고, 그대로 계속하면 상대 쪽 변경이 빠진 commit 이 됨
    if (UNMERGED.has(x + y)) { conflicts.push(file); unstaged.push({ file, code: 'U', untracked: false, xy: x + y }); continue; }
    if (x !== ' ') staged.push(x === 'R' && orig ? { file, code: x, untracked: false, from: orig } : { file, code: x, untracked: false });
    if (y !== ' ') unstaged.push({ file, code: y, untracked: false });
  }
  return { staged, unstaged, conflicts };
}

// 이름을 바꾼 파일은 옛 경로도 함께 넘겨야 이름 변경 전체가 풀리거나 되돌려짐 (새 경로만 넘기면 옛 파일은 '삭제'로 stage 된 채 남음)
export function withFrom(files: string[], staged: Entry[]): string[] {
  const from = new Map(staged.flatMap((e) => (e.from ? [[e.file, e.from] as const] : [])));
  return files.flatMap((f) => (from.has(f) ? [f, from.get(f)!] : [f]));
}
// stage 해제. restore --staged 는 commit 이 없는 저장소에서 실패(HEAD 가 없음)하므로 어디서나 되는 reset 으로
export const unstageArgs = (files: string[], staged: Entry[]) => ['reset', '-q', '--', ...withFrom(files, staged)];
// 폐기하면 디스크에서 없어지는 파일: 추적 안 된 파일과 stage 만 된 새 파일 (stage 한 뒤 또 고쳐서 '수정'으로 보이는 줄도 포함). '이름/' 은 안에 다른 git 저장소가 있는 폴더라 지워지지 않음
export function goneOnDiscard(es: Entry[], staged: Entry[]): Entry[] {
  const of = (code: string) => new Set(staged.filter((s) => s.code === code).map((s) => s.file)), added = of('A'), cut = of('D'); // cut: 추적을 중지한 파일은 새 파일로도 나오지만 마지막 commit 에 있음
  return es.filter((e) => (e.untracked && !e.file.endsWith('/') && !cut.has(e.file)) || e.code === 'A' || added.has(e.file));
}

// 대소문자만 다른 경로의 짝: Windows 에서는 같은 파일이라, 한쪽을 쓰고 다른 쪽을 지우면 파일이 사라짐
export function caseTwins(paths: string[]): Set<string> {
  const seen = new Map<string, string>(), twins = new Set<string>();
  for (const p of paths) {
    const k = p.toLowerCase(), q = seen.get(k);
    if (q === undefined) seen.set(k, p);
    else if (q !== p) twins.add(q).add(p);
  }
  return twins;
}
// 파일 자리에 폴더가(또는 그 반대) 생긴 곳: paths 중 되살리면 others 의 파일이 지워지는 것(stuck)과 그 파일들(by). others 의 '이름/' 은 안에 저장소가 있는 폴더.
// Windows 라 대소문자는 가리지 않음
export function inWay(paths: string[], others: string[]): { stuck: Set<string>; by: string[] } {
  const stuck = new Set<string>(), by = new Set<string>();
  const ups = (p: string) => [...p.matchAll(/\//g)].map((m) => p.slice(0, m.index).toLowerCase()); // 상위 경로들
  const want = new Map(paths.map((p) => [p.toLowerCase(), p])), files = new Map(others.map((o) => [o.replace(/\/$/, '').toLowerCase(), o]));
  for (const o of others) for (const d of ups(o)) { const p = want.get(d); if (p !== undefined) { stuck.add(p); by.add(o); } }
  for (const p of paths) for (const d of ups(p)) { const o = files.get(d); if (o !== undefined) { stuck.add(p); by.add(o); } }
  return { stuck, by: [...by] };
}

// git diff --numstat -z: `add\tdel\tpath\0`, 이름 변경/복사는 `add\tdel\t\0old\0new\0` (새 경로 기준)
export type NumRow = { file: string; from?: string; bin: boolean; add: number; del: number };
export function numRows(raw: string | null): NumRow[] {
  const out: NumRow[] = [];
  const f = (raw ?? '').split('\0');
  for (let i = 0; i < f.length; i++) {
    const t = f[i].split('\t');
    if (t.length < 3) continue;
    let file = t.slice(2).join('\t'), from: string | undefined;
    if (file === '') { from = f[i + 1]; file = f[i + 2] ?? ''; i += 2; }
    if (!file) continue;
    out.push({ file, ...(from ? { from } : {}), bin: t[0] === '-' || t[1] === '-', add: Number(t[0]) || 0, del: Number(t[1]) || 0 });
  }
  return out.sort((a, b) => byName(a.file, b.file));
}
export const parseNumstat = (raw: string | null): StatMap => new Map(numRows(raw).map((r) => [r.file, r.bin ? 'bin' : { add: r.add, del: r.del }]));

// git log -g --date=unix --format=%H%x1f%gd%x1f%gs%x1f%s%x1e: reflog 한 줄씩 (n = HEAD@{n} 의 번호, time = 그 기록이 남은 때)
export type ReflogEntry = { hash: string; n: number; time: number; action: string; subject: string };
export function parseReflog(raw: string): ReflogEntry[] {
  return raw.split('\x1e').map((r) => r.replace(/^\r?\n/, '').split('\x1f')).filter((f) => f.length >= 4)
    .map((f, n) => ({ hash: f[0], n, time: Number(/\{(\d+)/.exec(f[1])?.[1] ?? 0), action: f[2], subject: f[3] }));
}

// git blame --porcelain: 줄마다 그 줄을 마지막으로 고친 commit. commit 정보는 처음 나올 때만 적혀 있어 sha 별로 모아 두고 씀
// first = 같은 commit 이 이어지는 묶음의 첫 줄. 아직 commit 하지 않은 줄은 hash 가 0 뿐
// prev = 그 commit 직전 판 (부모 commit 과 그때의 파일 이름. git 이 previous 줄로 알려 줌). 그 commit 이 파일을 처음 만들었으면 null
export type BlameRow = { hash: string; n: number; text: string; author: string; time: number; summary: string; first: boolean; prev: { hash: string; file: string } | null };
export function parseBlame(raw: string): BlameRow[] {
  const meta = new Map<string, Record<string, string>>();
  const rows: BlameRow[] = [];
  let hash = '';
  let n = 0;
  for (const l of raw.split('\n')) {
    const head = /^([0-9a-f]{40,64}) \d+ (\d+)/.exec(l);
    if (l.startsWith('\t')) {
      const m = meta.get(hash) ?? {};
      const pv = /^([0-9a-f]+) (.+)$/.exec(m.previous ?? '');
      rows.push({ hash, n, text: l.slice(1).replace(/\r$/, ''), author: m.author ?? '', time: Number(m['author-time'] ?? 0), summary: m.summary ?? '', first: rows[rows.length - 1]?.hash !== hash, prev: pv ? { hash: pv[1], file: pv[2] } : null });
    } else if (head) {
      hash = head[1];
      n = Number(head[2]);
      if (!meta.has(hash)) meta.set(hash, {});
    } else if (hash) {
      const sp = l.indexOf(' ');
      if (sp > 0) meta.get(hash)![l.slice(0, sp)] = l.slice(sp + 1);
    }
  }
  return rows;
}

// 충돌 표시(<<<<<<<, =======, >>>>>>>)가 든 파일 내용을 그대로인 구간과 충돌 구간으로 나눔. null = 표시의 짝이 맞지 않음
// Rust resolve_markers 와 같은 규칙이어야 함 (충돌 수가 서로 맞아야 저장됨). diff3 방식의 원본 구간(||||||| 아래)은 보여 주지 않음
export type ConflictPart = { t: 'text'; lines: string[] } | { t: 'conflict'; ours: string[]; theirs: string[]; oursLabel: string; theirsLabel: string };
export function parseConflicts(text: string): ConflictPart[] | null {
  const mark = (l: string, c: string) => l.startsWith(c.repeat(7)) && (l.length === 7 || l[7] === ' ');
  const parts: ConflictPart[] = [];
  let txt: string[] = [];
  let cur: Extract<ConflictPart, { t: 'conflict' }> | null = null;
  let state = 0; // 0 = 충돌 밖, 1 = 위쪽, 2 = 원본, 3 = 아래쪽
  const ls = text.split('\n').map((l) => l.replace(/\r$/, ''));
  if (ls[ls.length - 1] === '') ls.pop();
  for (const l of ls) {
    if (state === 0 && mark(l, '<')) {
      if (txt.length) parts.push({ t: 'text', lines: txt });
      txt = [];
      cur = { t: 'conflict', ours: [], theirs: [], oursLabel: l.slice(8), theirsLabel: '' };
      state = 1;
    } else if (state === 0) txt.push(l);
    else if (state === 1 && mark(l, '|')) state = 2;
    else if ((state === 1 || state === 2) && mark(l, '=')) state = 3;
    else if (state === 3 && mark(l, '=')) return null; // 한 구간에 ======= 줄이 둘: 어느 것이 경계인지 알 수 없음 (내용에 그 줄이 든 파일, 예: Markdown 제목 밑줄). 구간별로 고르지 않음
    else if (state === 3 && mark(l, '>')) {
      cur!.theirsLabel = l.slice(8);
      parts.push(cur!);
      state = 0;
    } else if (state === 1) cur!.ours.push(l);
    else if (state === 3) cur!.theirs.push(l);
  }
  if (state !== 0) return null;
  if (txt.length) parts.push({ t: 'text', lines: txt });
  return parts;
}

export type DRow = { t: 'add' | 'del' | 'ctx' | 'hunk' | 'note'; o?: number; n?: number; s: string; x?: string };

export function parseDiff(text: string): { binary: boolean; rows: DRow[] } {
  if (/^(Binary files .* differ|GIT binary patch)/m.test(text)) return { binary: true, rows: [] };
  const rows: DRow[] = [];
  const ls = text.split('\n');
  if (ls[ls.length - 1] === '') ls.pop();
  let o = 0, n = 0, inHunk = false;
  for (const l of ls) {
    if (l.startsWith('@@')) {
      inHunk = true;
      const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/.exec(l);
      if (m) { o = +m[1]; n = +m[2]; rows.push({ t: 'hunk', s: l.slice(0, l.length - m[3].length).trim(), x: m[3] }); }
      else { o = 0; n = 0; rows.push({ t: 'hunk', s: l }); }
      continue;
    }
    // 구간 안의 내용 줄은 ' ', '+', '-', '\' 로만 시작함. 형식이 바뀐 파일(T)은 한 경로에 diff 가 둘이라 둘째 머리말도 건너뜀
    if (l.startsWith('diff --git ')) inHunk = false;
    if (!inHunk) continue; // diff --git / index / --- / +++ 머리말 건너뜀
    if (l.startsWith('+')) rows.push({ t: 'add', n: n++, s: l.slice(1) });
    else if (l.startsWith('-')) rows.push({ t: 'del', o: o++, s: l.slice(1) });
    else if (l.startsWith('\\')) rows.push({ t: 'note', s: l });
    else rows.push({ t: 'ctx', o: o++, n: n++, s: l.slice(1) });
  }
  return { binary: false, rows };
}

// 좌우 비교 보기: 지운 줄 묶음과 이어지는 추가 줄 묶음을 같은 높이로 짝지음 (모자란 쪽은 빈칸)
// 그대로인 줄은 양쪽에 같이, 구간 머리(@@)는 양쪽을 가로지름. 안내 줄(\ No newline…)은 바로 앞 줄이 있는 쪽에 (그 사이에 끼어 짝이 갈라지지 않게)
export type SplitRow = { kind: 'pair'; l?: DRow; r?: DRow } | { kind: 'full'; row: DRow };
export function toSplit(rows: DRow[]): SplitRow[] {
  const out: SplitRow[] = [];
  let dels: DRow[] = [], adds: DRow[] = [];
  const flush = () => {
    for (let i = 0; i < Math.max(dels.length, adds.length); i++) out.push({ kind: 'pair', l: dels[i], r: adds[i] });
    dels = []; adds = [];
  };
  for (const r of rows) {
    if (r.t === 'del') { if (adds.length) flush(); dels.push(r); }
    else if (r.t === 'add' || (r.t === 'note' && adds.length)) adds.push(r);
    else if (r.t === 'note' && dels.length) dels.push(r);
    else { flush(); out.push(r.t === 'ctx' ? { kind: 'pair', l: r, r } : { kind: 'full', row: r }); }
  }
  flush();
  return out;
}

// git status --porcelain=v2 -z 에서 submodule 만: 경로 → 안쪽 파일도 바뀌었는지 (아니면 그 폴더가 다른 commit 에 있을 뿐: branch 를 옮긴 뒤 흔함)
export const parseSubs = (raw: string) => new Map(raw.split('\0').flatMap((l) => { const m = /^1 \S+ S.(..) (?:\S+ ){5}([^]+)$/.exec(l); return m ? [[m[2], m[1] !== '..'] as const] : []; }));

// git worktree list --porcelain: 빈 줄로 나뉜 묶음마다 worktree 하나. 첫 묶음이 주 worktree (bare 저장소의 그 묶음은 작업 폴더가 없어 뺌)
// branch '' = HEAD 분리, held = bisect 를 시작한 branch (끝날 때까지 git 이 쓰는 중으로 봄), prunable = 폴더가 없어진 worktree, locked = 잠긴 것(git 이 제거를 거부함), main = 주 worktree. 경로는 Windows 식(\)으로
export type Worktree = { path: string; head: string; branch: string; held?: string; prunable: boolean; locked: boolean; main: boolean };
// 폴더 이름. all(다른 worktree 의 경로들)에 같은 이름이 또 있으면 갈리는 윗폴더부터 (a\app, b\app)
export const treeName = (path: string, all: string[] = []) => {
  const parts = (p: string) => p.replace(/[\\/]+$/, '').split(/[\\/]/), end = (p: string, n: number) => parts(p).slice(-n).join('\\');
  let n = 1;
  while (n < parts(path).length && all.filter((p) => end(p, n).toLowerCase() === end(path, n).toLowerCase()).length > 1) n++;
  return end(path, n) || path;
};
export function parseWorktrees(raw: string): Worktree[] {
  return raw.split(/\r?\n\r?\n/).flatMap((b, i) => {
    const ls = b.split(/\r?\n/);
    const get = (k: string) => { const l = ls.find((x) => x === k || x.startsWith(k + ' ')); return l === undefined ? null : l.slice(k.length + 1); };
    const path = get('worktree');
    if (!path || get('bare') !== null) return [];
    return [{ path: path.replace(/\//g, '\\'), head: get('HEAD') ?? '', branch: (get('branch') ?? '').replace(/^refs\/heads\//, ''), prunable: get('prunable') !== null, locked: get('locked') !== null, main: i === 0 }];
  });
}

const LONG = 5000; // 이보다 긴 줄은 일부만 그림 (shownPart)
// 줄 안에서 바뀐 부분 [시작, 끝): 지운 줄 묶음 바로 뒤에 같은 수의 추가 줄 묶음이 오면 차례로 짝지어, 앞뒤의 같은 글자를 뺀 가운데를 돌려줌
// 같은 글자가 절반에 못 미치면(다른 줄로 바뀐 것) 표시하지 않음. 들여쓰기는 같은 글자로 세지 않음
// 셋째 값: 화면에서는 두 줄이 똑같아 보이므로 따로 표시하게 알려 줌. 'eol' 은 차이가 줄 끝(CRLF, LF)뿐인 줄, 'enc' 는 인코딩뿐인 줄
// (Rust 가 줄마다 UTF-8 또는 코드 페이지로 읽어 글자가 같아짐)
// ponytail: 앞뒤 공통 부분만 뺌 (한 줄에서 두 군데가 바뀌면 그 사이도 칠함). 단어 단위로 나누려면 LCS 로 교체
export type InlineMark = [number, number, ('eol' | 'enc')?];
export function inlineMarks(rows: DRow[]): Map<DRow, InlineMark> {
  const m = new Map<DRow, InlineMark>();
  const lo = (c: string | undefined) => !!c && c >= '\udc00' && c <= '\udfff'; // 서로게이트 짝의 뒤쪽 (짝 가운데를 자르지 않게)
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].t !== 'del') continue;
    let d = i, a: number;
    while (d < rows.length && rows[d].t === 'del') d++;
    const n = d - i; // 지운 줄 수
    if (rows[d]?.t === 'note') d++; // 파일 끝에 줄바꿈이 없다는 안내 줄은 건너뜀
    for (a = d; a < rows.length && rows[a].t === 'add';) a++;
    if (n === a - d) for (let k = 0; k < n; k++) {
      const x = rows[i + k].s, y = rows[d + k].s;
      if (x !== y && x.replace(/\r$/, '') === y.replace(/\r$/, '')) { m.set(rows[i + k], [0, 0, 'eol']); m.set(rows[d + k], [0, 0, 'eol']); continue; }
      // ASCII 뿐인 줄은 인코딩이 달라도 바이트가 같음: git 이 같은 줄(빈 줄, 괄호)을 지움, 추가로 낸 것이라 뺌.
      // 마지막 짝은 한쪽에만 '줄바꿈 없음' 안내가 있으면 다른 것은 파일 끝 줄바꿈
      if (x === y && /[^\x00-\x7f]/.test(x)) {
        if (k < n - 1 || (rows[i + n]?.t === 'note') === (rows[a]?.t === 'note')) { m.set(rows[i + k], [0, 0, 'enc']); m.set(rows[d + k], [0, 0, 'enc']); }
        continue;
      }
      let p = 0, q = 0;
      while (p < x.length && p < y.length && x[p] === y[p]) p++;
      if (lo(x[p]) || lo(y[p])) p--;
      while (q < x.length - p && q < y.length - p && x[x.length - 1 - q] === y[y.length - 1 - q]) q++;
      if (q && (lo(x[x.length - q]) || lo(y[y.length - q]))) q--;
      const same = Math.max(0, p - /^\s*/.exec(x)![0].length) + q;
      const most = Math.max(x.trim().length, y.trim().length);
      if (same * 2 < most && most <= LONG) continue; // 아주 긴 줄은 늘 표시: 바뀐 곳 둘레만 보여 주므로 (shownPart)
      m.set(rows[i + k], [p, x.length - q]);
      m.set(rows[d + k], [p, y.length - q]);
    }
    i = a - 1;
  }
  return m;
}

// 아주 긴 줄(압축한 JS 등)에서 보여 줄 부분 [시작, 끝): 바뀐 곳(at) 조금 앞부터 LONG 글자. 수십만 글자를 한 줄로 두면 브라우저가 글을 그리지 않아 빈 줄로 보임
export const shownPart = (s: string, at = 0): [number, number] => {
  if (s.length <= LONG) return [0, s.length];
  const from = Math.max(0, Math.min(at - 40, s.length - LONG));
  return [from, from + LONG];
};

// .gitignore 패턴: 맨 앞 # 또는 ! 와 글롭 문자(* ? [ ] \)는 문자 그대로가 되게 역슬래시
export const ignoreEsc = (s: string) => s.replace(/[*?[\]\\]/g, '\\$&').replace(/^[#!]/, '\\$&');
// 확장자 (대소문자 그대로, .gitignore 처럼 점으로 시작하는 이름은 확장자 없음)
export const extName = (file: string) => { const b = file.slice(file.lastIndexOf('/') + 1); return b.lastIndexOf('.') > 0 ? b.slice(b.lastIndexOf('.') + 1) : ''; };

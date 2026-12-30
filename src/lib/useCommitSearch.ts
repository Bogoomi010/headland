// 그래프 커밋 검색 상태: 내용(메시지, 작성자, 해시)은 불러온 커밋에서(본문은 처음 검색할 때 한 번에 읽어 둠), 파일과 코드는 git log 로 찾음. layout 은 다시 하지 않음
// 불러온 것의 마지막 일치에서 다음으로 가면(Enter, ▼) 더 오래된 commit 에서 이어 찾고, 찾은 자리까지 불러옴
// 코드: 그 글자의 개수가 달라진(넣거나 뺀) commit. 불러온 commit 만 넘기면 Rust 의 code_search 가 바뀐 파일을 읽어 직접 셈(git 의 -S 는 CP949, UTF-16 파일의 글자를 찾지 못하고 큰 저장소에서 느림)
// ponytail: 불러온 commit 의 변경 내용을 모두 훑어 몇 초 걸릴 수 있음. 입력이 멈추고 0.5초 뒤에 한 번만 실행. 더 느리면 Enter 로만 찾게 바꿀 것
import { useEffect, useMemo, useRef, useState } from 'react';
import { LOG_ARGS, parseLog, type Commit } from '../graph';
import { filePath, matchCommits } from '../search';
import { ALL_REFS, lines, type Git } from './git';

export type SearchMode = 'text' | 'file' | 'code';
export type Search = {
  q: string;
  mode: SearchMode;
  active: boolean; // 검색어가 있음 (흐림 처리 기준)
  busy: boolean;
  matches: Set<string>;
  order: string[]; // 화면 위에서 아래 순서
  more: boolean; // 아직 찾아보지 않은 더 오래된 commit 이 있음
  onQ: (q: string) => void;
  onMode: (m: SearchMode) => void;
  onStep: (dir: 1 | -1) => void;
};

const BODY = '--format=%H%x1f%b%x1e';
const readBodies = (raw: string | null) => (raw ?? '').split('\x1e').map((r) => r.trimStart().split('\x1f')).filter((r) => r.length > 1).map(([h, b]) => [h, b.toLowerCase()] as const);

// commits: 찾을 commit (히스토리는 불러온 commit, 섬 지도는 지도의 칸). rows: 일치를 오가는 순서 (화면 위에서 아래, 지도는 새것부터)
type In = { repo: string; commits: readonly Pick<Commit, 'hash' | 'subject' | 'author'>[]; rows: readonly { commit: { hash: string } }[]; git: Git; limit: number; allBranches: boolean; selected: string | null; select: (hash: string, scroll: boolean) => void; reach: (hash: string, name: string) => Promise<boolean> };

export function useCommitSearch({ repo, commits, rows, git, limit, allBranches, selected, select, reach }: In): Search {
  const [q, setQ] = useState('');
  const [mode, setMode] = useState<SearchMode>('text');
  const [applied, setApplied] = useState('');
  const [fileHits, setFileHits] = useState<{ key: string; hashes: Set<string> } | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setApplied(q.trim()), mode === 'text' ? 150 : mode === 'file' ? 300 : 500);
    return () => clearTimeout(t);
  }, [q, mode]);

  const all = allBranches ? ALL_REFS : ['HEAD'];
  // --topo-order: 히스토리와 같은 순서. 날짜 순서로 자르면 일치가 limit 보다 많을 때 불러온 commit 의 일치가 빠질 수 있음
  // --follow: 파일 하나면 이름이 바뀌기 전의 기록까지 따라감 (폴더, 글롭에는 평소처럼 동작)
  // 검색어에 *, ? 가 있으면 패턴으로(:(top 머리말, Rust 쪽 run_git 이 이것을 보고 구분), 없으면 글자 그대로의 경로로 봄
  // 패턴은 대소문자를 가리지 않음(icase. git 이 --follow 와 함께 받지 않는데, 패턴에는 어차피 듣지 않는 옵션)
  // (글자 그대로: `pages/[id].tsx` 의 기록을 볼 때 `[id]` 가 글자 묶음으로 읽혀 `i.tsx`, `d.tsx` 의 commit 까지 걸리지 않게)
  const fileLog = async (max: string[]) => {
    const { path, glob, spec } = filePath(applied);
    if (!path) return [];
    // 조용히: 저장소 밖을 가리키는 경로(치는 도중의 ../ 등)는 오류 창 없이 일치 없음으로
    const log = (p: string, ...opt: string[]) => git(['log', ...all, '--topo-order', ...max, ...opt, '--', p], true);
    // --follow 는 merge 를 빼므로, 두 부모와 모두 달라진 파일이 있는 merge(충돌을 손으로 푼 것)는 이름을 함께 받아 가려냄. -c: --diff-merges=combined 는 git 2.31 부터
    const own = glob ? '' : await log(path, '--follow', '-c', '--name-only', '--format=%x1e%H');
    const hit = (own ?? '').split('\x1e').map(lines).filter((r) => r.length > 1).map((r) => r[0]);
    // 그 경로의 파일이 없으면 이름의 일부로 보고 한 번 더 찾음 (파일 이름만 쳐도 나오게)
    return hit.length ? hit : lines(await log(spec, '--format=%H'));
  };
  // 이미 본 commit 은 다시 읽지 않음: 더 불러오거나 새로고침해도 새로 온 것만
  const code = useRef({ q: '', seen: new Set<string>(), hit: new Set<string>() });
  const codeHits = async (hashes: string[]) => {
    if (code.current.q !== applied) code.current = { q: applied, seen: new Set(), hit: new Set() };
    const at = code.current, todo = hashes.filter((h) => !at.seen.has(h));
    const out = todo.length ? await git(['diff-tree', '--stdin', '--root', '-r', '-s', '-M', '--textconv', '--format=%H', `-S${applied}`, '--', ...todo]) : '';
    if (out !== null) { todo.forEach((h) => at.seen.add(h)); lines(out).forEach((h) => at.hit.add(h)); }
    return at.hit;
  };

  const fileKey = mode !== 'text' && applied ? `${mode}|${allBranches ? 1 : 0}|${limit}|${commits.length ? 1 : 0}|${applied}` : ''; // commit 이 있는지: 저장소를 바꾸면 목록이 비었다가 차므로 앞 저장소의 결과로 '일치 없음' 이라 하지 않게
  useEffect(() => {
    if (!fileKey) return;
    let live = true;
    const found = (hashes: Iterable<string>) => { if (live) setFileHits({ key: fileKey, hashes: new Set(hashes) }); }; // 실패해도 끝난 것으로: 오류는 git 이 알림
    if (!commits.length) found([]);
    else (mode === 'code' ? codeHits(commits.map((c) => c.hash)) : fileLog(['-n', String(limit)])).then(found);
    return () => { live = false; };
  }, [fileKey, commits]);

  // 메시지 본문 (해시 → 소문자 글). 저장소를 바꿔도 해시가 같으면 같은 글이라 비우지 않음
  // 아직 읽지 않은 commit 을 해시로 읽음: 섬 지도의 칸은 히스토리 순서(--topo-order)의 앞쪽 N개와 다르므로 범위로 읽으면 빠지는 commit 이 생김. 400개씩(명령줄 한도)
  const [bodies, setBodies] = useState(new Map<string, string>());
  const unread = useMemo(() => mode === 'text' && !!applied && commits.some((c) => !bodies.has(c.hash)), [mode, !applied, commits, bodies]);
  useEffect(() => {
    if (!unread) return;
    let live = true;
    const todo = commits.filter((c) => !bodies.has(c.hash)).map((c) => c.hash), parts: string[][] = [];
    for (let i = 0; i < todo.length; i += 400) parts.push(todo.slice(i, i + 400));
    Promise.all(parts.map((p) => git(['log', '--no-walk=unsorted', BODY, ...p], true))).then((raws) => {
      if (live) setBodies((m) => new Map([...todo.map((h) => [h, ''] as const), ...m, ...raws.flatMap(readBodies)])); // 읽지 못한 commit 도 읽은 것으로 (되풀이해 읽지 않게)
    });
    return () => { live = false; };
  }, [unread, commits]);

  const matches = useMemo(() => {
    if (!applied) return new Set<string>();
    if (mode === 'text') return matchCommits(commits, applied, bodies);
    const hit = fileHits?.key === fileKey ? fileHits.hashes : undefined; // 옛 검색어의 결과는 쓰지 않음
    return new Set(hit ? commits.filter((c) => hit.has(c.hash)).map((c) => c.hash) : []);
  }, [commits, applied, mode, fileHits, fileKey, bodies]);
  const order = useMemo(() => rows.filter((r) => matches.has(r.commit.hash)).map((r) => r.commit.hash), [rows, matches]);

  // 불러온 것보다 오래된 commit 의 첫 일치 ('' = 없음)
  const key = `${repo}|${mode}|${allBranches}|${applied}`;
  const now = useRef(key);
  now.current = key;
  const [going, setGoing] = useState(''); // 이어 찾는 중인 검색
  const [done, setDone] = useState(''); // 끝까지 찾아본 검색
  const more = !!applied && commits.length >= limit && done !== key;
  const further = async (): Promise<string> => {
    const rest = ['log', ...all, '--topo-order', `--skip=${commits.length}`];
    if (mode === 'text') {
      const old = parseLog((await git([...rest, ...LOG_ARGS], true)) ?? ''), hit = matchCommits(old, applied, new Map(readBodies(await git([...rest, BODY], true))));
      return old.find((c) => hit.has(c.hash))?.hash ?? '';
    }
    if (mode === 'file') { const have = new Set(commits.map((c) => c.hash)); return (await fileLog([])).find((h) => !have.has(h)) ?? ''; }
    // ponytail: 1000개씩 차례로 읽음 (1000개에 몇 초). 검색어를 바꾸거나 지우면 멈춤
    const hashes = lines(await git([...rest, '--format=%H'], true));
    for (let i = 0; i < hashes.length && now.current === key; i += 1000) {
      const part = hashes.slice(i, i + 1000), hit = await codeHits(part), h = part.find((x) => hit.has(x));
      if (h) return h;
    }
    return '';
  };

  const onStep = async (dir: 1 | -1) => {
    const i = selected ? order.indexOf(selected) : -1;
    if (dir === 1 && more && (!order.length || i === order.length - 1)) {
      if (going === key) return;
      setGoing(key);
      const h = await further();
      setGoing((g) => (g === key ? '' : g)); // 그사이 시작한 다른 검색의 표시는 두고
      if (now.current !== key) return;
      if (h) { if (await reach(h, h.slice(0, 7))) select(h, true); return; }
      setDone(key);
    }
    if (!order.length) return;
    const next = i < 0 ? (dir === 1 ? 0 : order.length - 1) : (i + dir + order.length) % order.length;
    select(order[next], true);
  };

  return {
    q, mode, matches, order, more, onStep,
    active: !!applied,
    busy: going === key || unread || q.trim() !== applied || (!!fileKey && fileHits?.key !== fileKey),
    onQ: setQ,
    onMode: (m: SearchMode) => { if (m !== mode) { setMode(m); setApplied(''); } }, // 친 글은 두고 새 대상에서 다시 찾음 (위의 타이머)
  };
}

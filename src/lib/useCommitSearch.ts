// 그래프 커밋 검색 상태: 내용(메시지, 작성자, 해시)은 불러온 커밋에서, 파일과 코드는 git log 로 찾음. layout 은 다시 하지 않음
// 코드: 그 글자의 개수가 달라진(넣거나 뺀) commit. 불러온 commit 만 넘기면 Rust 의 code_search 가 바뀐 파일을 읽어 직접 셈(git 의 -S 는 CP949, UTF-16 파일의 글자를 찾지 못하고 큰 저장소에서 느림)
// ponytail: 불러온 commit 의 변경 내용을 모두 훑어 몇 초 걸릴 수 있음. 입력이 멈추고 0.5초 뒤에 한 번만 실행. 더 느리면 Enter 로만 찾게 바꿀 것
import { useEffect, useMemo, useState } from 'react';
import type { Commit, Row } from '../graph';
import { matchCommits } from '../search';
import { lines, type Git } from './git';

export type SearchMode = 'text' | 'file' | 'code';
export type Search = {
  q: string;
  mode: SearchMode;
  active: boolean; // 검색어가 있음 (흐림 처리 기준)
  busy: boolean;
  matches: Set<string>;
  order: string[]; // 화면 위에서 아래 순서
  onQ: (q: string) => void;
  onMode: (m: SearchMode) => void;
  onStep: (dir: 1 | -1) => void;
};

type In = { commits: Commit[]; rows: Row[]; git: Git; limit: number; allBranches: boolean; selected: string | null; select: (hash: string, scroll: boolean) => void };

export function useCommitSearch({ commits, rows, git, limit, allBranches, selected, select }: In): Search {
  const [q, setQ] = useState('');
  const [mode, setMode] = useState<SearchMode>('text');
  const [applied, setApplied] = useState('');
  const [fileHits, setFileHits] = useState<{ key: string; hashes: Set<string> } | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setApplied(q.trim()), mode === 'text' ? 150 : mode === 'file' ? 300 : 500);
    return () => clearTimeout(t);
  }, [q, mode]);

  const fileKey = mode !== 'text' && applied ? `${mode}|${allBranches ? 1 : 0}|${limit}|${commits.length ? 1 : 0}|${applied}` : ''; // commit 이 있는지: 저장소를 바꾸면 목록이 비었다가 차므로 앞 저장소의 결과를 쓰지 않음
  useEffect(() => {
    if (!fileKey) return;
    let live = true;
    const found = (out: string | null) => { if (live) setFileHits({ key: fileKey, hashes: new Set(lines(out)) }); }; // 실패(null)해도 끝난 것으로: 오류는 git 이 알림
    if (!commits.length) return found(null);
    if (mode === 'code') {
      git(['diff-tree', '--stdin', '--root', '-r', '-s', '-M', '--textconv', '--format=%H', `-S${applied}`, '--', ...commits.map((c) => c.hash)]).then(found);
      return () => { live = false; };
    }
    // --follow: 파일 하나면 이름이 바뀌기 전의 기록까지 따라감 (폴더, 글롭에는 평소처럼 동작)
    // 검색어에 *, ? 가 있으면 패턴으로(:(top) 머리말, Rust 쪽 run_git 이 이것을 보고 구분), 없으면 글자 그대로의 경로로 봄
    // (글자 그대로: `pages/[id].tsx` 의 기록을 볼 때 `[id]` 가 글자 묶음으로 읽혀 `i.tsx`, `d.tsx` 의 commit 까지 걸리지 않게)
    // 탐색기에서 복사한 경로의 따옴표와 맨 앞의 / 는 떼고 봄
    const path = applied.replace(/"/g, '').split(String.fromCharCode(92)).join('/').replace(/^\/+/, '');
    const glob = /[*?]/.test(path);
    // 조용히: 저장소 밖을 가리키는 경로(치는 도중의 ../ 등)는 오류 창 없이 일치 없음으로
    const log = (p: string) => (allBranches
      ? git(['log', '--exclude=refs/stash', '--all', '--topo-order', '--format=%H', '-n', String(limit), '--follow', '--', p], true)
      : git(['log', '--topo-order', '--format=%H', '-n', String(limit), '--follow', 'HEAD', '--', p], true)); // --topo-order: 히스토리와 같은 순서. 날짜 순서로 자르면 일치가 limit 보다 많을 때 불러온 commit 의 일치가 빠짐
    // 그 경로의 파일이 없으면 이름의 일부로 보고 한 번 더 찾음 (파일 이름만 쳐도 나오게)
    log(glob ? `:(top)${path}` : path).then((out) => (!glob && !out && live ? log(`:(top)*${path}*`) : out)).then(found);
    return () => { live = false; };
  }, [fileKey, commits]);

  const matches = useMemo(() => {
    if (!applied) return new Set<string>();
    if (mode === 'text') return matchCommits(commits, applied);
    const hit = fileHits?.key === fileKey ? fileHits.hashes : undefined; // 옛 검색어의 결과는 쓰지 않음
    return new Set(hit ? commits.filter((c) => hit.has(c.hash)).map((c) => c.hash) : []);
  }, [commits, applied, mode, fileHits, fileKey]);
  const order = useMemo(() => rows.filter((r) => matches.has(r.commit.hash)).map((r) => r.commit.hash), [rows, matches]);

  const onStep = (dir: 1 | -1) => {
    if (!order.length) return;
    const i = selected ? order.indexOf(selected) : -1;
    const next = i < 0 ? (dir === 1 ? 0 : order.length - 1) : (i + dir + order.length) % order.length;
    select(order[next], true);
  };

  return {
    q, mode, matches, order, onStep,
    active: !!applied,
    busy: q.trim() !== applied || (!!fileKey && fileHits?.key !== fileKey),
    onQ: setQ,
    onMode: (m: SearchMode) => { if (m !== mode) { setMode(m); setApplied(''); } }, // 친 글은 두고 새 대상에서 다시 찾음 (위의 타이머)
  };
}

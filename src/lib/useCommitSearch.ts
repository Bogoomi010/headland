// 그래프 커밋 검색 상태: 내용(메시지, 작성자, 해시)은 불러온 커밋에서, 파일과 코드는 git log 로 찾음. layout 은 다시 하지 않음
// 코드: 그 글자의 개수가 달라진(넣거나 뺀) commit (git log -S)
// ponytail: -S 는 기록 전체의 변경 내용을 훑어 큰 저장소에서 느림. 입력이 멈추고 0.5초 뒤에 한 번만 실행. 더 느리면 Enter 로만 찾게 바꿀 것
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

  const fileKey = mode !== 'text' && applied ? `${mode}|${allBranches ? 1 : 0}|${limit}|${applied}` : '';
  useEffect(() => {
    if (!fileKey) return;
    let live = true;
    const what = mode === 'code' ? [`-S${applied}`] : [];
    // --follow: 파일 하나면 이름이 바뀌기 전의 기록까지 따라감 (폴더, 글롭에는 평소처럼 동작)
    // :(top): 다른 호출은 경로를 글자 그대로 보지만 여기는 사람이 치는 검색어라 패턴(*.ts)으로 봄 (Rust 쪽 run_git 이 이 머리말을 보고 구분)
    const where = mode === 'file' ? ['--follow', '--', `:(top)${applied.split(String.fromCharCode(92)).join('/')}`] : [];
    const args = allBranches
      ? ['log', '--exclude=refs/stash', '--all', '--format=%H', '-n', String(limit), ...what, ...where]
      : ['log', '--format=%H', '-n', String(limit), ...what, 'HEAD', ...where];
    git(args).then((out) => { if (live && out !== null) setFileHits({ key: fileKey, hashes: new Set(lines(out)) }); });
    return () => { live = false; };
  }, [fileKey, commits]);

  const matches = useMemo(() => {
    if (!applied) return new Set<string>();
    if (mode === 'text') return matchCommits(commits, applied);
    const hit = fileHits?.hashes;
    return new Set(hit ? commits.filter((c) => hit.has(c.hash)).map((c) => c.hash) : []);
  }, [commits, applied, mode, fileHits]);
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
    onMode: (m: SearchMode) => { setMode(m); setQ(''); setApplied(''); },
  };
}

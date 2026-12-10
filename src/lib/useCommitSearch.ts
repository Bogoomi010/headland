// 그래프 커밋 검색 상태: 내용(메시지, 작성자, 해시)은 불러온 커밋에서, 파일은 git log 로 찾음. layout 은 다시 하지 않음
import { useEffect, useMemo, useState } from 'react';
import type { Commit, Row } from '../graph';
import { matchCommits } from '../search';
import { lines, type Git } from './git';

export type SearchMode = 'text' | 'file';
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
    const t = window.setTimeout(() => setApplied(q.trim()), mode === 'text' ? 150 : 300);
    return () => clearTimeout(t);
  }, [q, mode]);

  const fileKey = mode === 'file' && applied ? `${allBranches ? 1 : 0}|${limit}|${applied}` : '';
  useEffect(() => {
    if (!fileKey) return;
    let live = true;
    const path = applied.split(String.fromCharCode(92)).join('/');
    const args = allBranches
      ? ['log', '--exclude=refs/stash', '--all', '--format=%H', '-n', String(limit), '--', path]
      : ['log', '--format=%H', '-n', String(limit), 'HEAD', '--', path];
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

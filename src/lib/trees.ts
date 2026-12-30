// 여러 worktree 의 commit 안 한 작업 (히스토리의 '작업 중' 줄, 섬 지도의 배지). 다른 worktree 는 git 읽기 명령으로만 봄:
// 파일 감시가 그 폴더까지 미치지 않아 창이 보이는 동안 몇 초마다 다시 읽음 (GIT_OPTIONAL_LOCKS=0 이라 그쪽 index 를 잠그지 않음)
import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { parseStatus, type Entry } from './changes';
import { lsGet, lsSet, tryGit } from './git';
import { t } from '../i18n';
import { byName } from '../sort';
import { assign, isTheme, type Theme } from '../themes';

// wait = 아직 status 를 읽지 못함, err = 읽기 실패. files: stage 여부를 합친 파일마다 한 줄. branch '' = HEAD 분리 (rebase 중이면 rebase 하던 branch)
type Status = { path: string; branch: string; head: string; op: string; files: Entry[]; conflicts: number; cur: boolean; wait?: boolean; err?: string };
// name = 화면에 보일 폴더 이름, ahead, behind = 따라가는 원격 branch 와의 차이
export type Tree = Status & { name: string; ahead?: number; behind?: number };
type Source = { path: string; branch: string; head: string; prunable: boolean; cur: boolean };
const EVERY = 4000;

// worktree 테마 기억: ga.map.themes 에 [worktree 폴더(소문자), 테마] 목록, 나중에 정한 것이 뒤에. 저장소가 아니라 폴더로 기억해 어느 worktree 에서 열어도 같은 테마
const themeRows = (): [string, Theme][] => { try { const v = JSON.parse(lsGet('ga.map.themes') ?? '[]'); return Array.isArray(v) ? v.filter((e) => Array.isArray(e) && typeof e[0] === 'string' && isTheme(e[1])) : []; } catch { return []; } };
export const keepThemes = (add: Map<string, Theme>) => {
  const m = new Map([...add].map(([p, k]) => [p.toLowerCase(), k]));
  lsSet('ga.map.themes', JSON.stringify([...themeRows().filter(([p]) => !m.has(p)), ...m].slice(-500)));
};
/** worktree 마다의 테마. 처음 보는 worktree 는 골라서 기억해 둠 */
export function themesOf(paths: string[]): Map<string, Theme> {
  const kept = new Map(themeRows()), got = assign(paths, (p) => kept.get(p.toLowerCase())), add = new Map([...got].filter(([p]) => !kept.has(p.toLowerCase())));
  if (add.size) keepThemes(add);
  return got;
}
/** 지금 연 폴더의 테마 (섬 지도의 섬들). worktree 가 하나뿐이면(trees 가 빔) 새로 고르지 않고 기억만 따름, 없으면 분재 정원 */
export const themeOf = (trees: Tree[], repo: string): Theme => {
  const cur = trees.find((w) => w.cur)?.path;
  return (cur ? themesOf(trees.map((w) => w.path)).get(cur) : new Map(themeRows()).get(repo.toLowerCase())) ?? 'bonsai';
};

// git 이 주는 사실만: 변경 파일 수, 충돌 수, 멈춘 작업, 원격과의 차이
export const treeState = (w: Tree) => [
  w.err ? t('상태를 읽지 못함') : '',
  w.files.length ? t('변경 {n}개', { n: w.files.length }) : '',
  w.conflicts ? t('충돌 {n}개', { n: w.conflicts }) : '',
  w.op ? t('{op} 중', { op: w.op }) : '',
  [w.ahead && `↑${w.ahead}`, w.behind && `↓${w.behind}`].filter(Boolean).join(' '),
].filter(Boolean).join(', ');

export function uniqueFiles(es: Entry[]): Entry[] {
  const m = new Map<string, Entry>();
  for (const e of es) { const was = m.get(e.file); m.set(e.file, { ...e, from: e.from ?? was?.from, added: e.code === 'A' || was?.added }); } // 이름을 바꿔 stage 한 뒤 또 고친 파일도 옛 이름을 앎
  return [...m.values()].sort((a, b) => byName(a.file, b.file));
}

async function read(w: Source): Promise<Status> {
  const base = { path: w.path, branch: w.branch, head: w.head, cur: w.cur };
  const st = await tryGit(w.path, ['status', '--porcelain=v1', '-z', '-uall', '--find-renames']);
  if (!st.ok) return { ...base, op: '', files: [], conflicts: 0, err: st.err }; // 잠긴 worktree 의 폴더가 없음, 본 저장소를 옮겨 연결이 끊김
  const s = parseStatus(st.out);
  const op = await invoke<string>('repo_state', { repo: w.path }).catch(() => '');
  return { ...base, op, files: uniqueFiles([...s.staged, ...s.unstaged]), conflicts: s.conflicts.length };
}

// 지금 연 폴더가 아닌 worktree 들. 지금 폴더는 App 이 이미 읽은 것을 씀
// reload: 읽기에 실패한 폴더가 생기면 부름 (밖에서 폴더를 지운 worktree 가 목록에서 빠지게)
export function useOtherTrees(worktrees: Source[], reload: () => void): Status[] {
  const [trees, setTrees] = useState<Status[]>([]);
  const key = JSON.stringify(worktrees.filter((w) => !w.cur && !w.prunable));
  useEffect(() => {
    const list: Source[] = JSON.parse(key);
    let live = true, timer = 0, was = '';
    const tick = async () => {
      const t0 = Date.now();
      if (!document.hidden) {
        const got: Status[] = [];
        for (const w of list) { got.push(await read(w)); if (!live) return; }
        const now = JSON.stringify(got);
        if (now !== was) { was = now; setTrees(got); if (got.some((x) => x.err)) reload(); }
      }
      timer = window.setTimeout(tick, Math.max(EVERY, (Date.now() - t0) * 10)); // 큰 저장소라 status 가 오래 걸리면 그만큼 드물게
    };
    if (list.length) void tick(); else setTrees([]);
    return () => { live = false; window.clearTimeout(timer); };
  }, [key]);
  // 저장소를 바꾼 직후에 앞 저장소의 것이 남지 않게
  return trees.filter((x) => worktrees.some((w) => w.path === x.path && !w.cur));
}

// 열린 저장소 탭, 최근 저장소 저장 (localStorage)
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { askOk, lsGet, lsSet, tryGit } from './git';
import { t } from '../i18n';

export type RepoTab = { path: string; name: string };

// 폴더가 속한 저장소의 루트. 저장소가 아닌 폴더면 새 저장소(git init)를 만들지 묻고, 취소하면 '' (없는 폴더는 묻지 않고 오류를 던짐)
export async function rootOrInit(path: string): Promise<string> {
  try {
    return (await invoke<string>('repo_root', { path })).trim();
  } catch (e) {
    const notRepo = String(e).startsWith('git 저장소가 아닙니다'); // i18n-ok: Rust 오류 문장과 맞춤
    if (!notRepo) throw e;
    if (!(await askOk(t('git 저장소가 아닌 폴더입니다. 이 폴더에 새 저장소를 만들까요?\n\n{path}\n\ngit init', { path })))) return '';
    return (await invoke<string>('git_init', { path })).trim();
  }
}

// repo_root 의 오류가 폴더가 없다는 것인지. 드라이브나 공유 폴더째로 없으면(unplugged) 연결이 끊긴 것이라 없어졌다고 보지 않음
export const noFolder = (e: unknown) => String(e).startsWith('폴더가 없습니다'); // i18n-ok: Rust 오류 문장과 맞춤
export const unplugged = async (path: string) => {
  const drive = /^([a-z]:|\\\\[^\\]+\\[^\\]+)/i.exec(path)?.[0];
  return !!drive && invoke('repo_root', { path: `${drive}\\` }).then(() => false, noFolder);
};

const RECENT_MAX = 10;

export const repoName = (path: string) => path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || path;
export const samePath = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// 폴더가 linked worktree 면 본 저장소 이름, 아니면 '' (저장소 목록에 "<이름> 의 worktree"). git 폴더와 함께 쓰는 git 폴더가 다르면 worktree.
// ponytail: 폴더마다 이번 실행에서 한 번만 물음 (실행 중에 본 저장소를 옮기거나 worktree 를 지우면 다시 켤 때까지 옛 이름)
const mains = new Map<string, Promise<string>>();
const mainOf = (path: string) => {
  let m = mains.get(path);
  if (!m) mains.set(path, m = tryGit(path, ['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir']).then((r) => {
    const [dir, common] = r.ok ? r.out.trim().split(/\r?\n/).map((s) => s.replace(/[\\/]+$/, '')) : [];
    if (!dir || !common || samePath(dir, common)) return '';
    const n = repoName(common);
    return n.toLowerCase() === '.git' ? repoName(common.slice(0, -5)) : n.replace(/\.git$/i, ''); // 본 저장소가 bare 면 그 폴더 이름에서 .git 을 뗌
  }));
  return m;
};
export function useMainOf(path: string) {
  const [main, setMain] = useState('');
  useEffect(() => { let live = true; mainOf(path).then((m) => { if (live) setMain(m); }); return () => { live = false; }; }, [path]);
  return main;
}

const readJson = <T,>(key: string, fallback: T): T => {
  const raw = lsGet(key);
  if (!raw) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
};

export function loadTabs(): RepoTab[] {
  const raw = readJson<unknown>('ga.repos', null);
  if (Array.isArray(raw)) {
    return raw.flatMap((t) => {
      const path = typeof t?.path === 'string' ? t.path : '';
      if (!path) return [];
      return [{ path, name: repoName(path) }];
    });
  }
  return [];
}
// 앱을 두 번 켜면 창마다 목록이 따로인데 저장하는 자리는 하나: 이 창이 바꾼 것(was 에서 now 로)만 고쳐, 다른 창에서 연 저장소가 다음에 켤 때 빠지지 않게
export const saveTabs = (was: RepoTab[], now: RepoTab[]) => lsSet('ga.repos', JSON.stringify([...now, ...loadTabs().filter((x) => ![...was, ...now].some((y) => samePath(x.path, y.path)))]));

export const loadActive = () => lsGet('ga.activeRepo') ?? '';
export const saveActive = (path: string) => lsSet('ga.activeRepo', path);

export const loadRecent = (): string[] => { const raw = readJson<unknown>('ga.recent', []); return Array.isArray(raw) ? raw.filter((p): p is string => typeof p === 'string').slice(0, RECENT_MAX) : []; };
export const saveRecent = (list: string[]) => lsSet('ga.recent', JSON.stringify(list));
export const pushRecent = (list: string[], path: string) =>
  [path, ...list.filter((p) => !samePath(p, path))].slice(0, RECENT_MAX);

// 클론 주소의 마지막 경로 조각에서 폴더 이름 추정 (.git 제거)
export const nameFromUrl = (url: string) =>
  url.trim().replace(/[\\/]+$/, '').split(/[\\/:]/).pop()?.replace(/\.git$/i, '') ?? '';

export const parentDir = (path: string) => path.replace(/[\\/]+$/, '').replace(/[\\/][^\\/]*$/, '');

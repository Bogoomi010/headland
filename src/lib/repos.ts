// 열린 저장소 탭·최근 저장소 저장 (localStorage)
import { lsGet, lsSet } from './git';

export type RepoTab = { path: string; name: string };

const RECENT_MAX = 10;

export const repoName = (path: string) => path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || path;
export const samePath = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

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
export const saveTabs = (tabs: RepoTab[]) => lsSet('ga.repos', JSON.stringify(tabs));

export const loadActive = () => lsGet('ga.activeRepo') ?? '';
export const saveActive = (path: string) => lsSet('ga.activeRepo', path);

export const loadRecent = (): string[] => readJson<unknown[]>('ga.recent', []).filter((p): p is string => typeof p === 'string').slice(0, RECENT_MAX);
export const saveRecent = (list: string[]) => lsSet('ga.recent', JSON.stringify(list));
export const pushRecent = (list: string[], path: string) =>
  [path, ...list.filter((p) => !samePath(p, path))].slice(0, RECENT_MAX);

// 클론 주소의 마지막 경로 조각에서 폴더 이름 추정 (.git 제거)
export const nameFromUrl = (url: string) =>
  url.trim().replace(/[\\/]+$/, '').split(/[\\/:]/).pop()?.replace(/\.git$/i, '') ?? '';

export const parentDir = (path: string) => path.replace(/[\\/]+$/, '').replace(/[\\/][^\\/]*$/, '');

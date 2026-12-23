// commit 작성자: 등록해 둔 목록, 지금 보는 작성자, 저장소별 작성자 읽기.
// 목록(직접 추가한 작성자)과 보는 작성자는 이 PC 의 앱 설정(localStorage)에만 저장하고, 저장소별 작성자와 전역 작성자는 매번 git 설정에서 읽음.
// 화면의 작성자 목록은 저장한 목록에 저장소가 쓰고 있는 작성자를 합친 것 (저장소에서 읽은 것은 저장하지 않음)
import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { lsGet, lsSet } from './git';

export type Author = { name: string; email: string };
export const sameAuthor = (a: Author, b: Author) => a.name === b.name && a.email === b.email;
/** 같은 작성자는 처음 것만 남김 */
export const uniqAuthors = (l: Author[]) => l.filter((a, i) => !l.slice(0, i).some((x) => sameAuthor(x, a)));

const isAuthor = (a: unknown): a is Author => typeof (a as Author)?.name === 'string' && typeof (a as Author)?.email === 'string';
const read = (key: string): unknown => { try { return JSON.parse(lsGet(key) ?? 'null'); } catch { return null; } };

export const loadAuthors = (): Author[] => { const v = read('ga.authors'); return Array.isArray(v) ? v.filter(isAuthor) : []; };
export const saveAuthors = (list: Author[]) => lsSet('ga.authors', JSON.stringify(list));

/** 지금 보는 작성자: 이 작성자의 저장소만 보임. 정한 적이 없으면 null (전부 보임) */
export const loadView = (): Author | null => { const v = read('ga.author'); return isAuthor(v) ? v : null; };
export const saveView = (a: Author) => lsSet('ga.author', JSON.stringify(a));

const key = (path: string) => path.toLowerCase();
/** byRepo: 저장소 경로 → 실제로 쓰이는 작성자 (저장소 값, 없으면 전역 값). global: 전역 설정의 작성자 (아직 못 읽었으면 null) */
export type RepoAuthors = { byRepo: Map<string, Author>; global: Author | null };

/** 저장소별 작성자와 전역 작성자. 경로 목록이나 tick 이 바뀔 때, 창에 다시 들어올 때 다시 읽음 */
export function useRepoAuthors(paths: string[], tick = 0): RepoAuthors {
  const [got, setGot] = useState<RepoAuthors>({ byRepo: new Map(), global: null });
  const [focus, setFocus] = useState(0); // 창 밖(터미널 등)에서 git 설정을 바꿨을 수 있음
  useEffect(() => {
    const on = () => setFocus((n) => n + 1);
    addEventListener('focus', on);
    return () => removeEventListener('focus', on);
  }, []);
  const sig = paths.map(key).sort().join('\n'); // 순서만 바뀐 것(저장소를 바꾸면 최근 순서가 바뀜)은 다시 읽지 않음
  useEffect(() => {
    let dead = false;
    Promise.all([invoke<([string, string] | null)[]>('repo_authors', { repos: paths }), invoke<string[]>('global_identity')]).then(([v, g]) => {
      if (dead) return;
      const byRepo = new Map<string, Author>();
      v.forEach((a, i) => { if (a) byRepo.set(key(paths[i]), { name: a[0], email: a[1] }); });
      setGot({ byRepo, global: { name: g[0], email: g[1] } });
    }, () => {});
    return () => { dead = true; };
  }, [sig, tick, focus]); // eslint-disable-line react-hooks/exhaustive-deps -- paths 는 sig 로 비교
  return got;
}

export const authorOf = (ra: RepoAuthors, path: string) => ra.byRepo.get(key(path));
// 보는 작성자에게 보이는 저장소인지: 그 작성자의 저장소이거나, 보는 작성자가 전역 설정 작성자(모든 저장소를 봄)일 때.
// 작성자를 못 읽은 저장소(폴더 없음 등)는 숨기지 않음
export const inView = (ra: RepoAuthors, view: Author | null, path: string) => {
  const a = authorOf(ra, path);
  return !a || !view || sameAuthor(a, view) || (!!ra.global && sameAuthor(view, ra.global));
};

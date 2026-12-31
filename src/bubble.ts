// 말풍선 알림의 셈 (창이 내려가 있는 동안 생긴 일): 앞뒤 두 번 읽은 git 출력에서 새 소식을 뽑고, 말풍선의 크기를 정함.
// 화면은 BubbleWindow, 언제 띄울지는 lib/useBubble, 창과 트레이는 Rust 의 bubble.rs
import { claimHere, defaultRef, edgeMoves, heirs, loneHead, mainOf, MAX_LOG, parseCommits, parseRefs, reached, tileIndex } from './islands.ts';

/** 섬 지도가 읽는 git 출력 한 벌과 그때의 현재 branch ('' = HEAD 분리, 그때만 head) */
export type Snap = { refs: string; log: string; tags: string; branch: string; head: string };
/** 새 소식 하나: branch 하나에 생긴 commit 들(commit, 원격에서 온 fetch) 또는 merge commit 하나. n = commit 수 (merge 면 합쳐진 수), hash, subject, author = 가장 새 commit 의 것 */
export type News = { kind: 'commit' | 'merge' | 'fetch'; branch: string; n: number; hash: string; subject: string; author: string; from?: string };

/** was 에서 now 사이에 생긴 소식, 오래된 것부터. 섬 지도에서 장면이 벌어지는 것만: 다시 쓴 commit (amend, rebase), 읽는 범위의 끝을 넘나든 commit, push, checkout 은 소식이 아님 */
export function newsOf(was: Snap, now: Snap): News[] {
  const old = parseCommits(was.log), commits = parseCommits(now.log), refs = parseRefs(now.refs);
  const { back } = edgeMoves(old, commits, old.size >= MAX_LOG, commits.size >= MAX_LOG);
  const born = [...commits.keys()].filter((h) => !old.has(h) && !back.has(h)), kept = heirs(born, commits, old), fresh = born.filter((h) => !kept.has(h));
  if (!fresh.length) return [];
  const lone = now.head && loneHead(refs, commits, now.head);
  if (lone) refs.push(lone);
  const { islands } = claimHere(refs, commits, mainOf(refs, commits, defaultRef(now.refs), now.branch, null).first, now.branch);
  const where = tileIndex(islands), near = reached(refs, commits, true) ?? new Set<string>(), nameAt = (h?: string) => { const w = h && where.get(h); return w ? islands[w[0]].name : ''; };
  const out = new Map<string, News>();
  for (const h of fresh.reverse()) { // git log 는 새것부터
    const c = commits.get(h)!, branch = nameAt(h), kind = !near.has(h) ? 'fetch' : c.merged.length ? 'merge' : 'commit';
    if (!branch) continue;
    const key = kind === 'merge' ? h : `${kind} ${branch}`, n = kind === 'merge' ? broughtBy(h, commits) : (out.get(key)?.n ?? 0) + 1, from = kind === 'merge' ? nameAt(c.merged[0]) : '';
    out.delete(key); // 가장 새 commit 의 때로 줄 세움
    out.set(key, { kind, branch, n, hash: h, subject: c.subject, author: c.author, ...(from && from !== branch ? { from } : null) });
  }
  return [...out.values()];
}

/** merge commit h 가 들여온 commit 수 (첫 부모에서는 닿지 않던 것) */
function broughtBy(h: string, commits: ReturnType<typeof parseCommits>) {
  const c = commits.get(h)!, walk = (from: string[], skip: Set<string>) => {
    const got = new Set<string>(), todo = [...from];
    for (let x = todo.pop(); x; x = todo.pop()) {
      const k = commits.get(x);
      if (!k || got.has(x) || skip.has(x)) continue;
      got.add(x);
      todo.push(...(k.parent ? [k.parent] : []), ...k.merged);
    }
    return got;
  };
  return walk(c.merged, walk(c.parent ? [c.parent] : [], new Set())).size;
}

export const SIZES = ['off', 's', 'm', 'l'] as const; // 설정 "말풍선 알림": 끔, 작게, 보통, 크게
export type Size = (typeof SIZES)[number];
/** 저장된 값 읽기: 고른 적이 없거나 모르는 값이면 보통 */
export const sizeFrom = (raw: string | null): Size => (SIZES as readonly string[]).includes(raw ?? '') ? raw as Size : 'm';
export const WIDTH = { s: 240, m: 320, l: 400 } as const;
export const SCENE = { s: 128, m: 188, l: 240 } as const; // 장면의 높이
export const ROW = 19, HEAD = 22, WHO = 29, PAD = 10, EDGE = 2; // 글 한 줄, 제목, 작성자 줄의 높이, 글 칸의 위아래 틈, 테두리
export const GAP = { x: 14, far: 10, tail: 24 } as const; // 창 가장자리에서 말풍선까지: 좌우, 꼬리의 반대쪽, 꼬리 쪽 (꼬리와 그림자)
const MORE = 3; // 여러 소식의 목록은 세 줄까지, 나머지는 "외 n개" 한 줄

/** 제목 아래의 글 줄 수. news 가 없으면 트레이에 남았다는 안내 */
export const rowsOf = (size: Exclude<Size, 'off'>, news: News[]) => (!news.length ? (size === 's' ? 3 : 2) : news.length > 1 && size !== 's' ? Math.min(news.length, MORE + 1) : size === 's' ? 1 : 2);
/** 목록에 보일 소식: 새것부터. rest = 줄 수를 넘어 줄인 소식의 수 */
export const listed = (news: News[]) => { const all = [...news].reverse(), n = all.length > MORE + 1 ? MORE : all.length; return { rows: all.slice(0, n), rest: all.length - n }; };
/** 말풍선의 높이와 그 창의 크기 (논리 px) */
export function boxOf(size: Exclude<Size, 'off'>, news: News[]) {
  const who = size === 'l' && news.length === 1 ? WHO : 0;
  const card = (news.length ? SCENE[size] + EDGE : 0) + EDGE * 2 + PAD * 2 + HEAD + ROW * rowsOf(size, news) + who;
  return { card, width: WIDTH[size] + GAP.x * 2, height: card + GAP.far + GAP.tail };
}

// 커밋 검색 (순수 로직): 공백으로 나눈 모든 단어가 맞아야 일치(AND), 대소문자 무시. bodies: 해시 → 소문자로 바꾼 메시지 본문 (아직 읽지 않은 commit 은 제목만 봄)
import type { Commit } from './graph';

/**
 * 파일 검색어 → path: 글자 그대로의 경로 ('' 이면 찾을 것이 없음), spec: 이름의 일부나 패턴(*, ? 가 있음)으로 찾는 git 경로.
 * 탐색기에서 복사한 경로의 따옴표와 맨 앞의 / 는 떼고 봄. 패턴이 아니면 `[id].tsx` 의 `[` 는 글자 그대로
 */
export function filePath(q: string) {
  const path = q.replace(/"/g, '').split(String.fromCharCode(92)).join('/').replace(/^\/+/, ''), glob = /[*?]/.test(path);
  return { path, glob, spec: `:(top,icase)${glob ? path : `*${path.replace(/\[/g, '[[]')}*`}` };
}

export function matchCommits(commits: readonly Pick<Commit, 'hash' | 'subject' | 'author'>[], query: string, bodies?: Map<string, string>): Set<string> {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const out = new Set<string>();
  if (!terms.length) return out;
  for (const c of commits) {
    const subject = c.subject.toLowerCase(), author = c.author.toLowerCase(), body = bodies?.get(c.hash) ?? '';
    const ok = terms.every((t) => subject.includes(t) || author.includes(t) || body.includes(t) || (t.length >= 4 && /^[0-9a-f]+$/.test(t) && c.hash.startsWith(t)));
    if (ok) out.add(c.hash);
  }
  return out;
}

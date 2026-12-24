// 커밋 검색 (순수 로직): 공백으로 나눈 모든 단어가 맞아야 일치(AND), 대소문자 무시. bodies: 해시 → 소문자로 바꾼 메시지 본문 (아직 읽지 않은 commit 은 제목만 봄)
import type { Commit } from './graph';

export function matchCommits(commits: Commit[], query: string, bodies?: Map<string, string>): Set<string> {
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

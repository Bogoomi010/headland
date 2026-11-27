// git stash list --format=%gd%x1f%H%x1f%gs%x1f%at 출력 파싱 (순수 로직)
export type Stash = { ref: string; hash: string; subject: string; time: number };

export function parseStashList(raw: string | null): Stash[] {
  const out: Stash[] = [];
  for (const l of (raw ?? '').split('\n')) {
    const [ref, hash, subject, at] = l.replace(/\r$/, '').split('\x1f');
    if (ref && hash) out.push({ ref, hash, subject: subject ?? '', time: Number(at) || 0 });
  }
  return out;
}

// "On <branch>: <msg>" / "WIP on <branch>: <hash> <msg>" -> 브랜치와 메시지. 형식이 다르면 브랜치 없이 전체를 메시지로
export function parseStashSubject(subject: string): { branch: string; message: string } {
  const m = /^(?:WIP on|On) (.+?): (.*)$/.exec(subject);
  if (!m) return { branch: '', message: subject };
  return { branch: m[1], message: subject.startsWith('WIP') ? m[2].replace(/^[0-9a-f]{7,40} /, '') : m[2] };
}

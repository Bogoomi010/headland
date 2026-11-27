// push 대상 선택 → git push 인자. 원격 이름은 원격 브랜치의 첫 '/' 앞 (ponytail: '/' 들어간 원격 이름은 미지원, 필요하면 git remote 로 목록 받기)
export type PushTarget =
  | { kind: 'pick'; remoteBranch: string } // 기존 원격 브랜치 (예: origin/develop). 추적 연결은 바꾸지 않음
  | { kind: 'same' } // 같은 이름으로 새로 만들기 + 추적 연결
  | { kind: 'other'; name: string }; // 다른 이름으로 새로 만들기 + 추적 연결

export const splitRemote = (rb: string) => {
  const i = rb.indexOf('/');
  return { remote: rb.slice(0, i), branch: rb.slice(i + 1) };
};

export function pushArgs(local: string, t: PushTarget, remote: string): string[] {
  if (t.kind === 'pick') {
    const r = splitRemote(t.remoteBranch);
    return ['push', r.remote, `${local}:${r.branch}`];
  }
  if (t.kind === 'same') return ['push', '-u', remote, local];
  return ['push', '-u', remote, `${local}:${t.name.trim()}`];
}

// git check-ref-format 의 주요 규칙. 빈 문자열 = 통과
export function branchNameError(v: string): string {
  const s = v.trim();
  // 아래 두 문장은 한국어 키: 화면에 낼 때 호출부가 t() 로 번역 (node 검사에서 쓰려고 i18n 을 import 하지 않음)
  if (!s) return 'branch 이름을 입력하세요'; // i18n-ok
  if (/[\s~^:?*[\\]|\.\.|@\{|^[-+/.]|[/.]$|\/\/|\.lock$|\/\./.test(s)) return 'branch 이름에 쓸 수 없는 형식입니다'; // i18n-ok
  return '';
}

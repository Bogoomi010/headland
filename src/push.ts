// push 대상 선택 → git push 인자. 원격 이름은 원격 브랜치의 첫 '/' 앞 (ponytail: '/' 들어간 원격 이름은 미지원, 필요하면 git remote 로 목록 받기)
export type PushTarget =
  | { kind: 'pick'; remoteBranch: string } // 기존 원격 브랜치 (예: origin/develop). 추적 연결은 바꾸지 않음
  | { kind: 'same' } // 같은 이름으로 새로 만들기 + 추적 연결
  | { kind: 'other'; name: string }; // 다른 이름으로 새로 만들기 + 추적 연결

export const splitRemote = (rb: string) => {
  const i = rb.indexOf('/');
  return { remote: rb.slice(0, i), branch: rb.slice(i + 1) };
};

// tags: 로컬 tag 이름들. tag 와 이름이 같은 branch 는 이름만으로는 git 이 어느 쪽인지 정하지 못해 거부하므로 양쪽을 refs/heads/ 로 적음
export function pushArgs(local: string, t: PushTarget, remote: string, tags: string[] = []): string[] {
  const dst = t.kind === 'pick' ? splitRemote(t.remoteBranch).branch : t.kind === 'same' ? local : t.name.trim();
  const full = tags.includes(local) || tags.includes(dst);
  const head = (n: string) => (full ? `refs/heads/${n}` : n);
  if (t.kind === 'pick') return ['push', splitRemote(t.remoteBranch).remote, `${head(local)}:${head(dst)}`];
  if (t.kind === 'same' && !full) return ['push', '-u', remote, local];
  return ['push', '-u', remote, `${head(local)}:${head(dst)}`];
}

// git check-ref-format 의 주요 규칙과 Windows 파일 이름 규칙(git 은 이름을 파일로 둠). 빈 문자열 = 통과
// taken: 이미 있는 이름들. git 은 이름을 폴더와 파일로 두어 a 와 a/b 를 함께 둘 수 없고, Windows 에서는 대소문자만 다른 이름도 겹침
export function branchNameError(v: string, taken: string[] = []): string {
  const s = v.trim(), low = s.toLowerCase();
  // 아래 문장들은 한국어 키: 화면에 낼 때 호출부가 t() 로 번역 (node 검사에서 쓰려고 i18n 을 import 하지 않음)
  if (!s) return 'branch 이름을 입력하세요'; // i18n-ok
  if (/[\s~^:?*[\\"<>|]/.test(s)) return 'branch 이름에 빈칸이나 ~ ^ : ? * [ \\ " < > | 는 쓸 수 없습니다'; // i18n-ok
  if (/\.\.|@\{|^[-+/.]|[/.]$|\/\/|\.lock(\/|$)|\/\.|\.\/|^(@|HEAD)$/.test(s) || /(^|\/)(con|prn|aux|nul|com\d|lpt\d)([./]|$)/i.test(s)) return 'branch 이름에 쓸 수 없는 형식입니다'; // i18n-ok
  if (taken.some((n) => n.toLowerCase() === low)) return '같은 이름의 branch가 이미 있습니다'; // i18n-ok
  if (taken.some((n) => n.toLowerCase().startsWith(low + '/') || low.startsWith(n.toLowerCase() + '/'))) return "이미 있는 branch와 이름이 겹칩니다 ('a' 와 'a/b' 는 함께 둘 수 없음)"; // i18n-ok
  return '';
}

// 이미 있는 branch 의 폴더(`feature/`)와 대소문자만 다르면 있는 쪽에 맞춤. Windows 는 파일 이름의 대소문자를 가리지 않아 feature/a 옆에 만든 Feature/b 는
// feature/b 로 저장되고 HEAD 에만 Feature/b 로 적힘: 현재 branch 를 찾지 못하고, git gc 뒤에는 commit 이 하나도 없는 branch 가 됨
export function fitCase(name: string, taken: string[]): string {
  const parts = name.split('/'), last = parts.pop()!;
  let at = '';
  for (const p of parts) {
    const want = `${at}${p}/`, low = want.toLowerCase();
    at = taken.some((n) => n.startsWith(want)) ? want : taken.find((n) => n.toLowerCase().startsWith(low))?.slice(0, want.length) ?? want;
  }
  return at + last;
}

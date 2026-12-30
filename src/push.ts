// push 대상 선택 → git push 인자
export type PushTarget =
  | { kind: 'pick'; remoteBranch: string } // 기존 원격 브랜치 (예: origin/develop). 추적 연결은 바꾸지 않음
  | { kind: 'same' } // 같은 이름으로 새로 만들기 + 추적 연결
  | { kind: 'other'; name: string }; // 다른 이름으로 새로 만들기 + 추적 연결

// 원격 branch 이름을 원격과 branch 로 나누는 곳은 여기 하나. 보통은 첫 '/' 에서 나누지만 이름에 '/' 가 든 원격(team/fork)은 글자만으로 알 수 없어, 지금 저장소의 원격 이름을 받아 둠
let slashed: string[] = [];
export const knowRemotes = (names: string[]) => { slashed = names.filter((n) => n.includes('/')); };
export const splitRemote = (rb: string) => {
  const i = slashed.find((n) => rb.startsWith(n + '/'))?.length ?? rb.indexOf('/');
  return { remote: rb.slice(0, i), branch: rb.slice(i + 1) };
};

// 추적하는 원격 branch 가 남의 것: 이름이 다르고 그 이름의 로컬 branch 가 따로 있음(main, master 는 로컬에 없어도).
// `git switch -c feat origin/main` 은 git 기본 설정으로 origin/main 을 추적함: push 창이 그것을 미리 고르면 feat 의 commit 이 main 으로 올라감
export function strayUpstream(local: string, upstream: string, locals: string[]): boolean {
  const b = upstream && splitRemote(upstream).branch;
  return !!b && b !== local && (b === 'main' || b === 'master' || locals.includes(b));
}

// tags: 로컬 tag 이름들. tag 와 이름이 같은 branch 는 이름만으로는 git 이 어느 쪽인지 정하지 못해 거부하므로 양쪽을 refs/heads/ 로 적음
// 같은 이름도 늘 양쪽을 적음: `git push origin feat` 는 push.default=upstream 이면 추적하는 branch(origin/main 등)로 올라감
export function pushArgs(local: string, t: PushTarget, remote: string, tags: string[] = []): string[] {
  const dst = t.kind === 'pick' ? splitRemote(t.remoteBranch).branch : t.kind === 'same' ? local : t.name.trim();
  const full = t.kind === 'same' || tags.includes(local) || tags.includes(dst);
  const head = (n: string) => (full ? `refs/heads/${n}` : n);
  if (t.kind === 'pick') return ['push', splitRemote(t.remoteBranch).remote, `${head(local)}:${head(dst)}`];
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

// 명령을 통째로 붙여 넣은 것(git clone <주소> <폴더>)은 주소만 씀. 옵션이 있으면 뜻이 달라지므로 그대로 두어 거부되게 함
export const cloneUrl = (v: string) => v.trim().replace(/^git +clone +(?:"([^"]+)"|([^\s"-]\S*)).*$/i, '$1$2').replace(/^git +clone +/i, '').replace(/^"(.*)"$/, '$1');

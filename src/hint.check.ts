// 오류 안내: git 이 실제로 내는 문구가 맞는 안내로 가는지 (앞 규칙이 뒤 규칙의 문구를 가로채지 않는지)
import assert from 'node:assert';
import { gitErrorHint, noAdvice } from './lib/gitHint.ts';

const http = (tail: string) => `fatal: unable to access 'https://git.example.com/a/b.git/': ${tail}`;
const cases: [string, string][] = [
  ["fatal: cannot change to 'C:\\r\\gone': No such file or directory", '저장소 폴더를 찾을 수 없습니다'],
  [`remote: Permission to a/b.git denied to c.\n${http('The requested URL returned error: 403')}`, '권한이 없습니다'],
  [http('The requested URL returned error: 503'), '원격 서버가 요청을 처리하지 못했습니다'],
  [http('The requested URL returned error: 429'), '원격 서버가 요청을 처리하지 못했습니다'],
  [http('schannel: SEC_E_UNTRUSTED_ROOT (0x80090325)'), '보안 인증서'],
  [http('SSL certificate problem: unable to get local issuer certificate'), '보안 인증서'],
  [http('Could not resolve host: git.example.com'), '연결하지 못했습니다'],
  [http('Failed to connect to 127.0.0.1 port 9 after 2061 ms: Could not connect to server'), '연결하지 못했습니다'],
  ["remote: x\nfatal: repository 'https://git.example.com/a/b.git/' not found", '저장소를 찾지 못했습니다'],
  ["remote: Repository not found.\nfatal: repository 'https://github.com/a/b.git/' not found", '저장소를 찾지 못했습니다'],
  ["remote: error: File big.bin is 120.00 MB; this exceeds GitHub's file size limit of 100.00 MB\nremote: error: GH001: Large files detected.\n ! [remote rejected] main -> main (pre-receive hook declined)", '크기보다 큰 파일'],
  ['remote: error: GH006: Protected branch update failed for refs/heads/main.\n ! [remote rejected] main -> main (protected branch hook declined)', '보호된 branch'],
  [" ! [rejected]        main -> main (fetch first)\nerror: failed to push some refs to 'x'", 'pull 로 먼저'],
  ['git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository.', 'SSH 키를 모릅니다'],
  ["fatal: Authentication failed for 'https://git.example.com/a/b.git/'", '인증에 실패했습니다'],
  ['error: unable to create file a.txt: Permission denied', '다른 프로그램이 파일을 쓰고 있어'],
  ["fatal: a branch named 'x' already exists", '같은 이름이 이미 있습니다'],
  ["Error downloading object: big.psd (4d7a214): Smudge error: batch response: Authentication required\nerror: external filter 'git-lfs filter-process' failed\nfatal: big.psd: smudge filter lfs failed", 'Git LFS'],
  ['error: gpg failed to sign the data:\ngpg: signing failed: No secret key\n\nfatal: failed to write commit object', '서명에 실패했습니다'],
  ['error: Load key "C:/k": No such file or directory?\n\nfatal: failed to write commit object', '서명에 실패했습니다'],
  ["error: invalid path 'a:b.txt'\nfatal: unable to checkout working tree\nwarning: Clone succeeded, but checkout failed.", 'Windows 에서 쓸 수 없는 이름'],
  ['error: could not write index\na.txt: needs merge', '충돌을 아직 해결하지 않은 파일'],
  ['a.txt: needs merge\nerror: cannot rebase: You have unstaged changes.\nerror: Please commit or stash them.', '충돌을 아직 해결하지 않은 파일'],
  ["error: Committing is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'", '충돌을 아직 해결하지 않은 파일'],
  ['error: The following untracked working tree files would be overwritten by checkout:\n\ta.txt\nPlease move or remove them before you switch branches.\nAborting', '옮기거나 지운 뒤'],
  ['fatal: Not a valid object name HEAD', 'commit이 하나도 없는 저장소'],
  ['no such ref was fetched: origin/x', '추적하던 원격 branch가 없습니다'],
  ["error: cannot delete branch 'a' used by worktree at 'C:/r/w'", '지울 수 없습니다'],
  ["fatal: 'a' is already used by worktree at 'C:/r/w'", '다른 worktree 에서 checkout 중입니다'],
  ['fatal: Cannot do a soft reset in the middle of a merge.', '충돌을 아직 해결하지 않은'],
  ['fatal: not a git repository: C:/old/r/.git/worktrees/w', 'git worktree repair <'],
  ["fatal: cannot remove a locked working tree, lock reason: USB\nuse 'remove -f -f' to override or unlock first", '잠겨 있는 worktree'],
  ["error: short read while indexing nul\nerror: unable to index file 'nul'\nfatal: adding files failed", '장치 이름으로 쓰는 이름'],
  ["error: open(\"sub/aux.txt\"): No such file or directory\nerror: unable to index file 'sub/aux.txt'", '장치 이름으로 쓰는 이름'],
  ['warning: failed to remove nul: Permission denied', '장치 이름으로 쓰는 이름'],
  ["git stash: fatal: Cannot lstat 'nul': No such file or directory", '장치 이름으로 쓰는 이름'],
  ["error: unable to index file 'src/nullable.ts'", ''],
  ['git stash 충돌\nAuto-merging a.txt\nCONFLICT (content): Merge conflict in a.txt', 'stash를 꺼내다 충돌'],
  [' ! [rejected]        v1 -> v1 (already exists)\nerror: failed to push some refs\nhint: Updates were rejected because the tag already exists in the remote.', '원격의 tag를 옮기려면'],
  ["error: 'lib/' does not have a commit checked out\nerror: unable to index file 'lib/'\nfatal: adding files failed", 'commit이 하나도 없는 다른 git 저장소'],
  ['something else', ''],
];
for (const [msg, want] of cases) {
  const got = gitErrorHint(msg, (s) => s);
  assert.ok(want ? got.includes(want) : got === '', `${msg}\n-> ${got}`);
}
// 앱의 안내와 함께 보일 원문에는 git 의 터미널용 도움말이 없음. 도움말뿐인 원문은 그대로
assert.equal(noAdvice('error: could not apply 1\nhint: run "git rebase --skip".\nhint: more\nCONFLICT a\nhint: last'), 'error: could not apply 1\nCONFLICT a');
assert.equal(noAdvice('hint: only'), 'hint: only');
console.log('hint ok');

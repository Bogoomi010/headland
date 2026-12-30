// 오류 안내: git 이 실제로 내는 문구가 맞는 안내로 가는지 (앞 규칙이 뒤 규칙의 문구를 가로채지 않는지)
import assert from 'node:assert';
import { commitWhy, gitErrorHint, hookSaid, momentary, shown } from './lib/gitHint.ts';

const http = (tail: string) => `fatal: unable to access 'https://git.example.com/a/b.git/': ${tail}`;
const cases: [string, string][] = [
  [' ! [rejected]        v1         -> v1  (would clobber existing tag)', '이 PC에서 삭제한 뒤'],
  ["error: unable to create file a/b: Filename too long\nfatal: unable to checkout working tree\nwarning: Clone succeeded, but checkout failed.", '다시 clone하지 말고'],
  [`git switch: ${hookSaid("\npost-checkout hook:\nSwitched to branch 'a'\nhusky - post-checkout script failed (code 127)\nnpm: command not found")}`, 'hook만 실패했습니다'],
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
  ['error: open("a.txt"): Permission denied\nerror: unable to index file \'a.txt\'\nfatal: updating files failed', '다른 프로그램이 파일을 쓰고 있어'],
  ['error: open("a.txt"): Permission denied\nfatal: Unable to process path a.txt\nCannot save the current worktree state', '다른 프로그램이 파일을 쓰고 있어'],
  ["fatal: git rm: 'b.txt': Invalid argument", '다른 프로그램이 파일을 쓰고 있어'],
  ["fatal: repository 'nonsense' does not exist", '저장소를 찾지 못했습니다'],
  ["git: 'remote-htps' is not a git command. See 'git --help'.", '저장소를 찾지 못했습니다'],
  ["fatal: protocol 'xx' is not supported", '저장소를 찾지 못했습니다'],
  ["git commit: Applying: p\nNo changes - did you forget to use 'git add'?\nIf there is nothing left to stage, chances are that something else\nalready introduced the same changes; you might want to skip this patch.\nWhen you have resolved this problem, run \"git am --continue\".", 'git am 이 패치를 적용하지 못하고'],
  ["Applying: p\nNo changes - did you forget to use 'git add'?\nhint: When you have resolved this problem, run \"git am --continue\".", 'git am 이 패치를 적용하지 못하고'],
  ["No changes - did you forget to use 'git add'?\nWhen you have resolved this problem, run \"git rebase --continue\".", '남는 변경이 없습니다'],
  ['fatal: no tag message?', 'tag.gpgSign'],
  ['fatal: invalid reference: 1234abc', '이 저장소에 없습니다'],
  ["fatal: not a valid object name: '1234abc'", '이 저장소에 없습니다'],
  ["fatal: Failed to resolve '1234abc' as a valid ref.", '이 저장소에 없습니다'],
  ["warning: unable to access 'C:/r/.git/config': Permission denied\nfatal: unknown error occurred while reading the configuration files", '저장소 설정을 쓰는 중'],
  ['error: could not lock config file .git/config: Permission denied', '저장소 설정을 쓰는 중'],
  ["fatal: a branch named 'x' already exists", '같은 이름이 이미 있습니다'],
  ["Error downloading object: big.psd (4d7a214): Smudge error: batch response: Authentication required\nerror: external filter 'git-lfs filter-process' failed\nfatal: big.psd: smudge filter lfs failed", 'Git LFS'],
  ['error: gpg failed to sign the data:\ngpg: signing failed: No secret key\n\nfatal: failed to write commit object', '서명에 실패했습니다'],
  ['error: Load key "C:/k": incorrect passphrase supplied to decrypt private key?\n\nfatal: failed to write commit object', '맞는 passphrase'],
  ['error: Load key "C:/k": No such file or directory?\n\nfatal: failed to write commit object', '서명에 실패했습니다'],
  ["error: invalid path 'a:b.txt'\nfatal: unable to checkout working tree\nwarning: Clone succeeded, but checkout failed.", 'Windows 에서 쓸 수 없는 이름'],
  ['error: could not write index\na.txt: needs merge', '충돌을 아직 해결하지 않은 파일'],
  ['a.txt: needs merge\nerror: cannot rebase: You have unstaged changes.\nerror: Please commit or stash them.', '충돌을 아직 해결하지 않은 파일'],
  ["error: Committing is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'", '충돌을 아직 해결하지 않은 파일'],
  ['error: The following untracked working tree files would be overwritten by checkout:\n\ta.txt\nPlease move or remove them before you switch branches.\nAborting', '옮기거나 지운 뒤'],
  ['error: Your local changes to the following files would be overwritten by merge:\n  s.txt\nMerge with strategy ort failed.', 'stage한 변경이 있으면 merge'],
  ['error: Your local changes to the following files would be overwritten by merge:\n\ta.txt\nPlease commit your changes or stash them before you merge.\nerror: The following untracked working tree files would be overwritten by merge:\n\tb.txt\nPlease move or remove them before you merge.\nAborting', '다시 하세요. 작업 중인 변경이 겹쳐서'],
  ["fatal: could not create work tree dir 'C:\\r\\a?b': Invalid argument", '폴더 이름으로 쓸 수 없는'],
  ["fatal: could not create leading directories of 'C:/r/a?b/.git': Invalid argument", '폴더 이름으로 쓸 수 없는'],
  ['error: the following file has staged content different from both the\nfile and the HEAD:\n    a.txt\n(use -f to force removal)', 'stage한 내용이 지금 파일과도'],
  ['fatal: Not a valid object name HEAD', '현재 branch에 아직 commit이 없어'],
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
  ["fatal: cannot lock ref 'refs/heads/feature': 'refs/heads/feature/x' exists; cannot create 'refs/heads/feature'", '이름이 겹치는 branch'],
  [' ! [remote rejected] feature -> feature (refname conflict)', '이름이 겹치는 branch'],
  [' ! [remote rejected] feature -> feature (directory file conflict)', '이름이 겹치는 branch'],
  [' ! [remote rejected] main (deletion of the current branch prohibited)', '원격의 기본 branch라'],
  [' ! [remote rejected] main (refusing to delete the current branch: refs/heads/main)', '원격의 기본 branch라'],
  ['fatal: Not possible to fast-forward, aborting.', 'fast-forward할 수 있을 때만'],
  ['fatal: .git/index: index file smaller than expected', 'index 파일이 깨졌습니다'],
  ['error: bad signature 0x67617262\nfatal: index file corrupt', 'index 파일이 깨졌습니다'],
  ['u already exists, no checkout\nerror: could not restore untracked files from stash', 'stash에 든 새 파일과 같은 이름'],
  ['git stash apply\nCONFLICT (content): Merge conflict in a\nu already exists, no checkout', 'stash를 꺼내다 충돌했습니다'],
  ["error: cannot lock ref 'refs/remotes/origin/feature/x': 'refs/remotes/origin/feature' exists; cannot create 'refs/remotes/origin/feature/x'", 'fetch를 눌러 옛 기록을 정리'],
  ["fatal: the requested upstream branch 'origin/none' does not exist\nhint: ... an upstream branch that already exists at the remote", ''],
  ['fatal: bad object refs/heads/main', 'branch나 tag의 기록이 깨져'],
  ['error: object file .git/objects/ab/cd is empty\nfatal: bad object refs/heads/main', '.git 폴더에 든 파일이 깨졌거나'],
  ['fatal: bad config line 3 in file .git/config', '그 줄을 git이 읽지 못합니다'],
  ['fatal: unknown repository extension found:\n\trefstorage', 'Git for Windows를 최신 버전으로'],
  ["error: unable to unlink old 'b.xlsx': Invalid argument", '이미 바뀌어 변경으로'],
  ['a.txt: 다른 프로세스가 파일을 사용 중이기 때문에 프로세스가 액세스 할 수 없습니다. (os error 32)', '다른 프로그램이 파일을 쓰고 있어'],
  ["error: failed to delete 'C:/x/wt': Permission denied", 'worktree 기록은 이미 지워졌으니'],
  ['warning: failed to remove n.xlsx: Invalid argument\nSaved working directory and index state WIP on main: 1a2b3c4 x', 'stash에는 저장되었지만'],
  ['warning: failed to remove n.xlsx: Invalid argument', '다른 프로그램이 파일을 쓰고 있어'],
  ['error: Your local changes to the following files would be overwritten by checkout:\n\ta.txt\nAborting\n\n넣어 둔 변경은 stash 목록에 그대로 있습니다.', '넣어 둔 변경은 stash 목록에'],
  ['Applying autostash resulted in conflicts.\nYour changes are safe in the stash.', '넣어 둔 변경은 stash 목록에'],
  ["error: external filter 'git-lfs filter-process' failed\nfatal: big.bin: smudge filter lfs failed", '이미 바뀌어 변경으로'],
  ["fatal: could not create work tree dir 'x': Permission denied", '폴더를 만들 권한이 없습니다'],
  ["fatal: could not create leading directories of 'C:/Program Files/x/.git': Permission denied", '폴더를 만들 권한이 없습니다'],
  ['error: RPC failed; curl 56 Recv failure: Connection was reset\nfatal: early EOF', '도중에 연결이 끊겼습니다'],
  ['husky - pre-commit script failed (code 1)', '검사(hook)가 통과하지 않아'],
  ['.husky/pre-commit: line 1: npx: command not found\nhusky - pre-commit script failed (code 127)', 'hook이 쓰는 프로그램'],
  ["remote: The 'x' organization has enabled or enforced SAML SSO.\nfatal: unable to access 'https://github.com/x/y/': The requested URL returned error: 403", 'SSO 로그인'],
  ['something else', ''],
];
for (const [msg, want] of cases) {
  const got = gitErrorHint(msg, (s) => s);
  assert.ok(want ? got.includes(want) : got === '', `${msg}\n-> ${got}`);
}
// 작업 폴더를 바꾸지 않는 add 와 파일 삭제에는 '이미 바뀌어' 를 붙이지 않음
for (const m of ['error: open("a.txt"): Permission denied', 'x (os error 32)']) assert.ok(!gitErrorHint(m, (s) => s).includes('이미 바뀌어'), m);
// 앱의 안내와 함께 보일 원문에는 git 의 터미널용 도움말이 없음. 도움말뿐인 원문은 그대로. 줄 끝 경고는 늘 뺌
const crlf = "warning: in the working copy of 'a', LF will be replaced by CRLF the next time Git touches it\n";
assert.equal(shown('error: could not apply 1\nhint: run "git rebase --skip".\nhint: more\nCONFLICT a\nhint: last', true), 'error: could not apply 1\nCONFLICT a');
assert.equal(shown(`${crlf}${crlf}lint 실패\nhint: x`, false), 'lint 실패\nhint: x');
assert.equal(shown('hint: only', true), 'hint: only');
// 잠깐의 실패만, 읽기 명령만 다시 함
assert.ok(momentary(['log', '-n', '5'], 'fatal: bad object refs/heads/agent/1'));
assert.ok(momentary(['status', '--porcelain'], 'fatal: C:/r/.git/index: index file open failed: Permission denied'));
assert.ok(momentary(['status'], "fatal: your current branch 'agent/11' does not have any commits yet"));
assert.ok(!momentary(['log'], "fatal: your current branch 'main' does not have any commits yet"));
assert.ok(!momentary(['commit', '-m', 'x'], 'fatal: .git/index: index file open failed: Permission denied'));
assert.ok(!momentary(['stash', 'push'], 'fatal: bad object refs/stash') && momentary(['stash', 'list'], 'fatal: bad object refs/stash'));
assert.ok(!momentary(['log'], 'fatal: not a git repository'));
for (const args of [['remote'], ['remote', '-v']]) assert.ok(momentary(args, "warning: unable to access 'C:/r/.git/config': Permission denied\nfatal: unknown error occurred while reading the configuration files"));
assert.ok(!momentary(['remote', 'remove', 'x'], "warning: unable to access 'C:/r/.git/config': Permission denied\nfatal: unknown error occurred while reading the configuration files"));
// 같은 글자로 시작하는 git add, git rm 의 실패는 commit 과 상관없음
const say = (m: string) => gitErrorHint(m, (s) => s);
assert.ok(say("error: pathspec 'a.txt' did not match any file(s) known to git"));
assert.ok(!say("fatal: pathspec 'gone.txt' did not match any files"));
assert.ok(say("fatal: branch refs/heads/side is being rebased at C:/r").startsWith('rebase'));
// 메시지를 써도 충돌이 남아 있으면 commit 할 수 없음
const why = (n: number, amend: boolean, msg: string, left: number, op = '') => commitWhy(op, n, amend, msg, left, (s) => s);
assert.ok(why(1, false, 'm', 2).startsWith('충돌') && why(0, true, 'm', 1).startsWith('충돌'));
assert.ok(why(0, false, 'm', 0) && why(1, false, ' ', 0) && !why(1, false, 'm', 0) && !why(0, true, 'm', 0));
assert.ok(why(1, false, 'm', 0, 'rebase').includes('계속을') && !why(1, false, 'm', 0, 'merge') && !why(1, false, 'm', 0, 'stash')); // rebase 는 띠의 계속으로, merge 는 commit 으로도 마침
// 메시지가 빈 commit 을 cherry-pick 하다 충돌을 풀고 계속하면 git 이 거부함
assert.ok(gitErrorHint('Aborting commit due to empty commit message.', (s) => s).includes('메시지 칸'));
// 사용자 설정(tag.gpgSign, core.safecrlf) 때문에 거부된 것
assert.ok(gitErrorHint('fatal: no tag message?', (s) => s).includes('tag.gpgSign') && gitErrorHint('fatal: LF would be replaced by CRLF in a.txt', (s) => s).includes('core.safecrlf'));
assert.ok(!gitErrorHint("warning: in the working copy of 'a.txt', LF will be replaced by CRLF the next time Git touches it", (s) => s));
assert.ok(gitErrorHint("fatal: 'C:/x.git' does not appear to be a git repository\nfatal: Could not read from remote repository.\nfatal: could not fetch 85b500ed from promisor remote", (s) => s).includes('--filter'));
console.log('hint ok');

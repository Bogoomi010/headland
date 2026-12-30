// 자주 나는 git 오류 → 할 일 한 줄 (모르는 오류는 '')
// 위에서부터 처음 맞는 것을 씀: git 은 HTTP 오류를 거의 모두 'unable to access' 로 시작하므로 뜻이 분명한 것을 먼저 둠
export function gitErrorHint(raw: string, t: (ko: string) => string): string {
  const kept = t('넣어 둔 변경은 stash 목록에 그대로 있습니다.'), held = raw.includes(kept);
  // 변경을 stash 에 넣고도 전환이 실패한 글(App 의 switchTo): 'stash 한 뒤 다시' 안내는 틀림
  if (held && /would be overwritten by checkout/i.test(raw)) return kept;
  const why = pick(raw, t);
  // clone 은 끝났는데 파일을 꺼내다 멈춘 것: 까닭의 안내대로 다시 clone 하면 폴더가 이미 있다고 또 막힘
  const hint = /Clone succeeded, but checkout failed/.test(raw) ? [t('저장소는 다 받았고, 파일을 꺼내다 멈췄습니다. 다시 clone하지 말고 그 폴더를 여세요. 까닭을 해결한 뒤 "폐기"에서 전체를 골라 폐기하면 파일이 나옵니다.'), why].filter(Boolean).join(' ') : why;
  // autostash 를 되돌리지 못하고 실패한 것도 변경이 어디 있는지 알림
  if (!held && !/Your changes are safe in the stash/i.test(raw)) return hint;
  return hint.includes(kept) ? hint : [hint, kept].filter(Boolean).join(' ');
}

function pick(raw: string, t: (ko: string) => string): string {
  // 파일을 쓰다 멈춘 실패(잠긴 파일, LFS 받기)에 함께 붙임
  const some = () => t('그사이 일부 파일은 이미 바뀌어 변경으로 남았을 수 있습니다. 하기 전에 없던 변경이면 폐기한 뒤 다시 하세요.');
  const msg = shown(raw, true); // git 의 도움말에 든 글자(already exists 등)로 다른 안내가 골라지지 않게
  if (hookSaid(msg)) return t('git이 할 일은 끝났고, 그 뒤에 도는 hook만 실패했습니다. 그 hook이 하던 일(의존성 설치, LFS 파일 처리 등)은 되지 않았을 수 있습니다.'); // hook 의 글에 든 말로 다른 안내가 골라지지 않게 맨 먼저
  if (/^program not found$/im.test(msg)) return t('이 PC 에서 git 을 찾지 못했습니다. Git for Windows(git-scm.com)를 설치한 뒤 앱을 껐다가 다시 켜세요.');
  if (/cannot change to .*No such file/i.test(msg)) return t('저장소 폴더를 찾을 수 없습니다. 폴더를 옮기거나 지웠는지, 드라이브나 네트워크 폴더의 연결이 끊겼는지 확인하세요.');
  // LFS 서버의 오류는 인증, 연결 문구를 함께 담고 있어 먼저 둠
  if (/smudge filter lfs failed|Error downloading object/i.test(msg)) return `${t('Git LFS로 보관한 큰 파일을 서버에서 받지 못했습니다. 네트워크와 그 저장소에 대한 권한을 확인한 뒤 다시 하세요.')} ${some()}`;
  if (/Please tell me who you are|empty ident name|no (name|email) was given/i.test(msg))
    return t('commit 작성자의 이름과 이메일이 정해져 있지 않습니다. 화면 오른쪽 위의 작성자 단추를 눌러 작성자를 추가한 뒤 다시 하세요.');
  // 이때 git 이 함께 내는 'stash 하라'는 안내도 거부되므로 아래의 commit, stash 안내보다 먼저 둠
  if (/: needs merge$|because you have unmerged files|Cannot do a .* reset in the middle of a merge/im.test(msg)) return t('충돌을 아직 해결하지 않은 파일이 있어 할 수 없습니다. 변경을 열어 충돌 파일(! 표시)을 우클릭하고 충돌 해결에서 고른 뒤 다시 하세요.');
  if (/staged content different from both the/i.test(msg)) return t('stage한 내용이 지금 파일과도, 마지막 commit과도 다릅니다. 지금 내용을 stage하거나 unstage한 뒤 다시 하세요.');
  // 겹치지 않아도 stage 한 것이 있으면 merge 를 시작하지 않음 (fast-forward 만 됨). 겹친 파일은 탭으로, 이것은 빈칸 둘로 들여 씀
  if (/would be overwritten by merge:\r?\n {2}\S/.test(msg)) return t('stage한 변경이 있으면 merge할 수 없습니다. commit하거나 unstage(또는 stash)한 뒤 다시 하세요.');
  // 새 파일과 고친 파일이 함께 막기도 함: 한쪽만 알리면 치우고 다시 했을 때 또 막힘
  const inWay = [/untracked working tree files would be (overwritten|removed)/i.test(msg) && t('추적하지 않는 같은 이름의 파일이 있습니다. 옮기거나 지운 뒤 다시 하세요.'),
    /(?<!untracked working tree files )would be overwritten by (merge|checkout)|Please commit your changes or stash them/i.test(msg) && t('작업 중인 변경이 겹쳐서 멈췄습니다. 그 파일들을 commit하거나 stash(또는 폐기)한 뒤 다시 하세요.')].filter(Boolean);
  if (/could not fetch \w+ from promisor remote/i.test(msg)) return t('필요한 내용을 그때그때 원격에서 받는 저장소입니다 (git clone --filter). 지금은 원격에서 받지 못해 이 내용이 이 PC에 없습니다. 네트워크 연결과 저장소 설정의 원격 주소를 확인한 뒤 다시 하세요.');
  if (inWay.length) return inWay.join(' ');
  if (/would be overwritten by (cherry-pick|revert)/i.test(msg))
    return t('stage한 변경이 있으면 cherry-pick이나 revert를 할 수 없습니다. commit하거나 unstage(또는 stash)한 뒤 다시 하세요.');
  if (/cannot rebase: |Your index contains uncommitted changes/i.test(msg))
    return t('commit하지 않은 변경이 있으면 rebase할 수 없습니다. commit하거나 stash(또는 폐기)한 뒤 다시 하세요.');
  if (/rejected[\s\S]*(fetch first|non-fast-forward)/i.test(msg))
    return t('원격에 내 쪽에 없는 commit이 있습니다. pull 로 먼저 받은 뒤 push 하세요.');
  if (/no such ref was fetched/i.test(msg)) return t('추적하던 원격 branch가 없습니다 (원격에서 지워졌거나 이름이 바뀜). branch 우클릭 메뉴의 원격 branch 추적에서 다른 원격 branch를 고르거나 추적을 해제하세요.');
  if (/divergent branches|Need to specify how to reconcile/i.test(msg))
    return t('로컬과 원격이 갈라졌습니다. pull 을 다시 누르면 merge 와 rebase 중에서 고를 수 있습니다.');
  if (/cannot delete branch .* (used by worktree|checked out) at/i.test(msg)) return t('다른 worktree 에서 checkout 중인 branch는 지울 수 없습니다. 그 worktree 를 열어 다른 branch로 전환하거나, branch 목록에서 그 worktree 를 제거한 뒤 다시 하세요.');
  if (/not a git repository: .*worktrees/i.test(msg)) return t('본 저장소와의 연결이 끊긴 worktree 입니다 (본 저장소 폴더를 옮겼거나 지웠음). 옮긴 것이면 터미널로 본 저장소 폴더에 가서 git worktree repair <이 worktree 의 폴더> 를 실행하세요.');
  if (/cannot (remove|move) a locked working tree/i.test(msg)) return t('잠겨 있는 worktree 라서 옮기거나 제거할 수 없습니다. 터미널에서 git worktree unlock <폴더> 로 잠금을 푼 뒤 다시 하세요.');
  if (/is being (rebased|bisected) at/i.test(msg)) return t('rebase나 bisect를 하는 중인 branch는 이름을 바꿀 수 없습니다. 그 작업을 마치거나 취소한 뒤 다시 하세요.');
  if (/already (used by worktree|checked out) at/i.test(msg)) return t('이 branch는 다른 worktree 에서 checkout 중입니다. branch 목록의 우클릭 메뉴에서 그 worktree 를 열 수 있습니다.');
  // git am 은 3-way 가 아니면 충돌 표시 없이 멈춤: 아래의 건너뛰기 안내를 따르면 패치의 변경을 잃음. 'git am --continue' 는 hint: 줄일 수 있어 원문에서 찾음
  if (/No changes - did you forget to use 'git add'/i.test(msg) && /git am --continue/.test(raw)) return t('git am 이 패치를 적용하지 못하고 멈췄습니다. 그 패치의 변경은 아직 파일에 들어가지 않았습니다. 변경을 직접 넣고 stage한 뒤 화면 위쪽 띠의 계속을 누르세요. 건너뛰기를 누르면 그 변경은 빠집니다.');
  // 충돌을 한쪽으로만 해결해 남는 변경이 없으면 --continue 가 거부됨: 건너뛰기로 넘어가야 함
  if (/is now empty|No changes - did you forget to use 'git add'/i.test(msg)) return t('충돌을 해결하고 나니 이 commit에 남는 변경이 없습니다. 화면 위쪽 띠의 건너뛰기를 누르면 이 commit을 빼고 이어서 진행합니다.');
  if (/Aborting commit due to empty commit message/i.test(msg)) return t('commit 메시지가 비어 있어 git 이 멈췄습니다. 변경의 commit 메시지 칸에 메시지를 적은 뒤 다시 하세요.');
  if (/fatal: no tag message/i.test(msg)) return t('tag에 서명하도록 설정되어 있어 (git 설정 tag.gpgSign) 메시지 없는 tag는 만들 수 없습니다. 메시지를 적은 뒤 다시 하세요.');
  if (/fatal: (LF|CRLF) would be replaced by/i.test(msg)) return t('줄바꿈(LF, CRLF)이 바뀔 파일은 담지 않도록 설정되어 있습니다 (git 설정 core.safecrlf=true). 편집기에서 그 파일의 줄바꿈을 맞추거나, 터미널에서 git config core.safecrlf warn 을 실행한 뒤 다시 하세요.');
  if (/pathspec .* did not match any file\(s\) known to git/i.test(msg)) return t('그 commit에는 이 파일이 없습니다 (그 commit에서 지웠거나 이름을 바꾼 파일).');
  if (/do not have the initial commit yet|does not have any commits yet|Not a valid object name HEAD/i.test(msg)) return t('현재 branch에 아직 commit이 없어 할 수 없습니다. 먼저 첫 commit을 만드세요.');
  if (/must be run in a work tree|cannot use bare repository/i.test(msg)) return t('작업 폴더가 없는 저장소입니다 (bare 저장소이거나 .git 폴더 안). 파일이 있는 작업 폴더를 여세요.');
  if (/^git stash\b[\s\S]*CONFLICT/.test(msg)) return `${t('stash를 꺼내다 충돌했습니다. 변경을 열어 충돌 파일(! 표시)을 우클릭하고 충돌 해결에서 고르세요.')} ${t('넣어 둔 변경은 stash 목록에 그대로 있습니다.')}`;
  if (/CONFLICT/.test(msg)) return t('충돌이 생겼습니다. 변경을 열어 충돌 파일(! 표시)을 우클릭하고 충돌 해결에서 고르세요. 멈춘 작업(merge, rebase, cherry-pick, revert)은 화면 위쪽 띠에서 계속하거나 취소할 수 있습니다.');
  // stash 의 변경을 다 꺼낸 뒤 새 파일에서만 막힌 것 (충돌까지 났으면 위의 충돌 안내가 먼저)
  if (/already exists, no checkout/i.test(msg)) return t('stash에 든 새 파일과 같은 이름의 파일이 이미 있어 그 파일은 꺼내지 못했습니다. 나머지 변경은 이미 꺼내졌을 수 있습니다. 다시 하려면 그 파일을 옮기거나 지우고, 꺼내진 변경은 폐기하세요. stash는 목록에 그대로 있습니다.');
  // 아래 인증 안내의 'Permission denied' 보다 먼저: 파일을 못 쓴 오류에도 그 글자가 들어 있음
  if (/index\.lock|Another git process seems to be running/i.test(msg)) return t('다른 git 작업이 실행 중입니다. 끝난 뒤 다시 하세요. 실행 중인 git 이 없는데도 되풀이되면 저장소의 .git 폴더에 남은 index.lock 파일을 지우세요.');
  if (/unknown error occurred while reading the configuration files|could not lock config file/i.test(msg)) return t('다른 git 작업이 저장소 설정을 쓰는 중이라 읽지 못했습니다. 잠시 뒤 다시 하세요.');
  if (/dubious ownership/i.test(msg)) return t('이 폴더의 소유자가 지금 Windows 사용자와 달라서 git 이 거부했습니다. 오류 내용에 적힌 git config --global --add safe.directory 명령을 터미널에서 한 번 실행하면 열립니다.');
  if (/cannot switch branch (while|in the middle)/i.test(msg)) return t('merge나 rebase 같은 작업이 멈춰 있는 동안에는 branch를 전환할 수 없습니다. 화면 위쪽 띠에서 계속하거나 취소한 뒤 다시 하세요.');
  if (/Not possible to fast-forward/i.test(msg)) return t('fast-forward할 수 있을 때만 merge하도록 설정되어 있습니다 (git 설정 merge.ff=only). 서로 갈라져 있으니 rebase하거나, merge 창에서 "fast-forward할 수 있어도 merge commit 만들기 (--no-ff)"를 켜고 merge하세요.');
  if (/refusing to merge unrelated histories/i.test(msg)) return t('두 쪽에 공통 조상 commit이 없습니다. 기록의 일부만 받은 저장소(git clone --depth)라면 터미널에서 git fetch --unshallow 를 실행한 뒤 다시 하세요. 서로 다른 저장소에서 시작한 기록이면 이 앱에서는 합칠 수 없습니다.');
  if (/(index file '|indexing |remove |lstat ')(\S*\/)?(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.[^\s'/]*)?(['\s:]|$)/im.test(msg)) return t('Windows가 장치 이름으로 쓰는 이름(nul, con, aux 등)의 파일이 있어 git이 담지 못했습니다. 명령을 잘못 적어 생긴 파일일 때가 많습니다. 변경에서 그 파일을 우클릭해 파일 삭제로 지운 뒤 다시 하세요.');
  if (/does not have a commit checked out/i.test(msg)) return t('안에 commit이 하나도 없는 다른 git 저장소가 있는 폴더라 담을 수 없습니다. 그 저장소가 필요 없으면 폴더 안의 .git 폴더를 지우고, 따로 쓰는 저장소면 .gitignore에 추가한 뒤 다시 하세요.');
  if (/invalid path '/i.test(msg)) return t('Windows 에서 쓸 수 없는 이름의 파일이 저장소에 있습니다 (오류 내용의 invalid path). 이 PC 에서는 그 파일을 꺼낼 수 없으니, 다른 운영체제에서 이름을 바꾼 commit을 원격에 올린 뒤 다시 하세요.');
  if (/Filename too long/i.test(msg)) return t('경로가 Windows 의 길이 제한(260자)을 넘습니다. 저장소를 더 짧은 경로로 옮기거나, 터미널에서 git config --global core.longpaths true 를 실행하세요.');
  // git stash push 는 저장한 뒤에 파일을 지우지 못하면 실패로 끝남: '다시 하세요'만 따르면 stash 가 겹침
  if (/failed to remove /i.test(msg) && /Saved working directory/.test(msg)) return t('stash에는 저장되었지만 다른 프로그램이 쓰고 있는 파일이 있어 작업 폴더의 변경은 그대로 남았습니다. 그 프로그램을 닫은 뒤 남은 변경을 폐기하거나, 방금 생긴 stash를 지우고 다시 하세요.');
  // git worktree remove 는 폴더를 다 못 지워도 기록은 지움: 다시 할 수 없으니 아래의 잠긴 파일 안내보다 먼저
  if (/failed to delete '/.test(msg)) return t('그 폴더를 다른 프로그램(터미널, 편집기 등)이 쓰고 있어 다 지우지 못했습니다. worktree 기록은 이미 지워졌으니, 그 프로그램을 닫고 남은 폴더를 탐색기에서 지우세요.');
  // 작업 폴더를 바꾸는 명령(merge, pull, switch, rebase)은 일부 파일을 이미 바꿨을 수 있어 그 말을 덧붙임. add, clean, rm, 파일 삭제(os error 32)는 첫 문장만
  const locked = () => t('다른 프로그램이 파일을 쓰고 있어 바꾸지 못했습니다. 그 파일을 연 프로그램(편집기, 실행 중인 빌드 등)을 닫은 뒤 다시 하세요.');
  if (/unable to unlink|Unlink of file|unable to (create|write) file|Device or resource busy/i.test(msg)) return `${locked()} ${some()}`;
  if (/error: open\(".*"\): Permission denied|git rm: '.*': Invalid argument|failed to remove .*: (Invalid argument|Permission denied)|os error 32\)/i.test(msg)) return locked();
  if (/No space left on device/i.test(msg)) return t('디스크에 남은 공간이 없습니다. 공간을 비운 뒤 다시 하세요.');
  if (/no tag message\?/i.test(msg)) return t('tag에 서명하도록 설정되어 있어 (git 설정 tag.gpgSign) 메시지가 필요합니다. 메시지를 입력하고 다시 만드세요.');
  if (/incorrect passphrase/i.test(msg)) return t('키의 passphrase 가 맞지 않습니다. 다시 해서 맞는 passphrase 를 입력하세요.');
  if (/failed to sign the data|unable to sign the tag|failed to write commit object/i.test(msg)) return t('commit 서명에 실패했습니다. 서명에 쓰는 키(git 설정 user.signingkey)가 이 PC 에 있는지, 작성자 이메일의 키가 맞는지 확인하세요. 서명이 필요 없는 저장소라면 터미널에서 git config commit.gpgsign false 를 실행하면 됩니다.');
  if (/exceeds .*file size limit|Large files detected|HTTP 413|returned error: 413/i.test(msg))
    return t('서버가 받아 주는 크기보다 큰 파일이 commit에 들어 있습니다. 그 파일이 들어간 commit에서 빼야 push할 수 있습니다 (다음 commit에서 지우는 것으로는 빠지지 않습니다).');
  if (/'refs\/remotes\/\S+' exists; cannot create '/i.test(msg)) return t('원격에서 지워진 branch의 옛 기록과 새 branch의 이름이 겹칩니다. fetch를 눌러 옛 기록을 정리한 뒤 다시 하세요.');
  if (/' exists; cannot create '|\(refname conflict\)|directory file conflict/i.test(msg)) return t('이름이 겹치는 branch나 tag가 있습니다. git은 feature 와 feature/x 처럼 한쪽이 다른 쪽의 폴더가 되는 이름을 함께 둘 수 없습니다. 다른 이름으로 하거나 있던 것을 먼저 지우세요.');
  if (/deletion of the current branch prohibited|refusing to delete the current branch|deleting the current branch is denied/i.test(msg)) return t('원격의 기본 branch라 지울 수 없습니다. 서버의 저장소 설정에서 기본 branch를 다른 것으로 바꾼 뒤 지우세요.');
  if (/index file (smaller than expected|corrupt)|bad (index file sha1 )?signature 0x|bad index (file|version)/i.test(msg)) return t('저장소의 .git\\index 파일이 깨졌습니다 (PC가 갑자기 꺼졌을 때 생깁니다). 그 파일을 지운 뒤 터미널에서 git reset 을 실행하면 다시 만들어집니다. stage한 것만 풀리고 파일의 내용은 그대로입니다. 따로 만든 worktree의 index는 본 저장소의 .git\\worktrees\\<이름>\\index 입니다.');
  if (/remote rejected|hook declined/i.test(msg))
    return t('원격 서버의 규칙이 이 push를 받지 않았습니다. 오류 내용의 remote: 줄에 이유가 있습니다. 보호된 branch라면 새 branch로 push한 뒤 서버에서 merge를 요청하세요.');
  if (/REMOTE HOST IDENTIFICATION HAS CHANGED/i.test(msg))
    return t('서버의 SSH 호스트 키가 전에 연결했을 때와 다릅니다. 서버를 바꾼 것이 맞는지 관리자에게 확인하세요. 맞으면 사용자 폴더의 .ssh\\known_hosts 파일에서 그 서버의 줄을 지운 뒤 다시 하세요.');
  if (/SSL certificate|certificate verify failed|SEC_E_(UNTRUSTED|CERT|WRONG_PRINCIPAL)|CERT_E_|CRYPT_E_/i.test(msg))
    return t('서버의 보안 인증서를 확인하지 못했습니다. 회사가 발급한 인증서를 쓰는 서버라면 그 인증서를 Windows 에 설치하고, 터미널에서 git config --global http.sslBackend schannel 을 한 번 실행한 뒤 다시 하세요.');
  if (/enabled or enforced SAML SSO/i.test(msg)) return t('이 조직은 SSO 로그인을 요구합니다. 오류 내용에 있는 주소를 브라우저에서 열어 로그인한 뒤 다시 하세요.');
  if (/returned error: 403|Permission to .* denied/i.test(msg))
    return t('로그인은 되었지만 이 계정에는 그 저장소에 대한 권한이 없습니다. 저장소 관리자에게 권한을 요청하세요. 다른 계정으로 로그인된 것이면 Windows 자격 증명 관리자에서 그 서버의 항목을 지운 뒤 다시 하세요.');
  if (/returned error: (429|5\d\d)/i.test(msg)) return t('원격 서버가 요청을 처리하지 못했습니다 (서버 쪽 문제이거나 요청이 너무 많음). 잠시 뒤 다시 하세요.');
  if (/repository .*not found|does not appear to be a git repository|repository '.*' does not exist|'remote-[^']*' is not a git command|protocol '[^']*' is not supported/i.test(msg)) return t('그 주소에서 저장소를 찾지 못했습니다. 주소가 맞는지, 그 저장소를 볼 권한이 있는지 확인하세요. 이미 연 저장소의 원격 주소는 저장소 설정에서 고칩니다.');
  if (/could not create (work tree dir|leading directories|directory of) .*: Invalid argument/i.test(msg)) return t('Windows에서 폴더 이름으로 쓸 수 없는 이름입니다 (: * ? " < > | 글자, 끝의 점, con이나 nul 같은 이름). 폴더 이름을 바꾼 뒤 다시 하세요.');
  // 아래 인증 안내의 'Permission denied' 보다 먼저: Program Files 같은 곳에 clone
  if (/could not create (work tree dir|leading directories).*Permission denied/i.test(msg)) return t('그 자리에 폴더를 만들 권한이 없습니다. 저장 위치를 문서 폴더처럼 쓸 수 있는 곳으로 바꾼 뒤 다시 하세요.');
  if (/Permission denied \(publickey/i.test(msg)) return t('서버가 이 PC 의 SSH 키를 모릅니다. 공개 키를 서버에 등록한 뒤 다시 하세요.');
  if (/Authentication failed|could not read Username|Permission denied|terminal prompts disabled/i.test(msg))
    return t('인증에 실패했습니다. 사용자 이름과 비밀번호(GitHub 처럼 비밀번호를 받지 않는 서버는 토큰)를 확인한 뒤 다시 하세요.');
  if (/Could not resolve host|unable to access|Connection (refused|timed out)/i.test(msg)) return t('원격 서버에 연결하지 못했습니다. 네트워크와 원격 주소를 확인하세요.');
  if (/\[rejected\].*\(already exists\)/i.test(msg)) return t('원격에 같은 이름의 tag가 이미 있고 다른 commit을 가리킵니다. 원격의 tag를 옮기려면 tag 우클릭 메뉴에서 원격 서버의 tag를 먼저 삭제한 뒤 다시 push하세요.');
  if (/would clobber existing tag/i.test(msg)) return t('원격에서 다른 commit으로 옮긴 tag가 있는데, git은 이 PC에 있는 같은 이름의 tag를 덮어쓰지 않습니다. 오류 내용의 tag를 이 PC에서 삭제한 뒤 다시 하세요.');
  if (/already exists/i.test(msg)) return t('같은 이름이 이미 있습니다. 다른 이름으로 하거나, 있던 것을 먼저 지우세요.');
  if (/invalid reference: |not a valid object name: '|Failed to resolve '.*' as a valid ref/i.test(msg)) return t('그 이름이나 해시의 commit이 이 저장소에 없습니다. 철자를 확인하고, 원격에 방금 올라온 것이면 먼저 fetch하세요.');
  if (/bad config line \d+ in file|unexpected line in .*packed-refs/i.test(msg)) return t('오류 내용에 적힌 파일의 그 줄을 git이 읽지 못합니다. 메모장으로 그 파일을 열어 그 줄을 고치거나 지운 뒤 다시 하세요.');
  if (/Expected git repo version|unknown repository extensions? found/i.test(msg)) return t('이 PC의 Git이 읽지 못하는 새 형식의 저장소입니다. Git for Windows를 최신 버전으로 업데이트한 뒤 다시 여세요.');
  // 깨진 저장소의 안내는 네트워크, 인증 안내 뒤에: 부분 clone 이 내용을 받다가 실패한 것이 이쪽으로 오지 않게. ref 보다 내용(object)이 깨진 것을 먼저
  if (/object file .* is empty|loose object .* is corrupt|Could not read [0-9a-f]{40,64}|unable to read (tree )?\(?[0-9a-f]{40,64}|bad tree object|bad object HEAD|revision walk setup failed/i.test(msg)) return t('저장소의 .git 폴더에 든 파일이 깨졌거나 없습니다 (PC가 갑자기 꺼졌을 때 생깁니다). 작업 폴더의 파일은 그대로입니다. 원격에 올려 둔 저장소라면 이 폴더는 그대로 두고 다른 폴더에 새로 clone한 뒤, 아직 올리지 않은 파일을 옮겨 오세요.');
  if (/bad object refs\/|reference broken/i.test(msg)) return t('오류 내용에 적힌 branch나 tag의 기록이 깨져 있습니다 (PC가 갑자기 꺼졌을 때 생깁니다). commit은 대개 남아 있습니다. .git\\logs 폴더에서 같은 이름의 파일을 열어 마지막 줄의 두 번째 해시를 .git 폴더의 그 이름 파일(예: .git\\refs\\heads\\이름)에 적으면 돌아옵니다. 그 전에도 "현재 branch"를 누르면 현재 branch의 commit은 볼 수 있습니다.');
  // hook 과 끊긴 전송의 글자는 다른 오류에도 덧붙으므로 뜻이 분명한 안내가 모두 안 맞을 때만
  if (/husky - [\w-]+ (script failed|hook exited)|\.husky\/[\w-]+: line \d+/i.test(msg)) return /command not found/i.test(msg) ? t('hook이 쓰는 프로그램을 이 PC 에서 찾지 못했습니다. 그 프로그램(Node.js 등)을 설치한 뒤 앱을 껐다 켜세요.') : t('저장소에 걸어 둔 검사(hook)가 통과하지 않아 멈췄습니다. 아래 내용에서 고칠 것을 확인한 뒤 다시 하세요.');
  if (/RPC failed; curl|curl (18|56|92) |transfer closed|early EOF|unexpected disconnect while reading sideband packet|invalid index-pack output|the remote end hung up unexpectedly|kex_exchange_identification/i.test(msg)) return t('서버와 주고받는 도중에 연결이 끊겼습니다. 네트워크를 확인하고 다시 하세요. 큰 저장소에서 되풀이되면 더 안정된 네트워크(유선 등)에서 하세요.');
  return '';
}

// 끝난 명령의 출력에 Rust(hooked)가 붙인 post-checkout hook 의 실패 글 ('' = 실패하지 않음)
export const hookSaid = (out: string) => /post-checkout hook:\n[\s\S]*/.exec(out)?.[0] ?? '';

// 창에 보일 원문: 파일마다 나오는 줄 끝 경고는 뺌 (수백 줄에 묻혀 진짜 오류가 보이지 않음). 앱의 안내가 있으면(hinted) 그와 겹치는 git 의 터미널용 도움말(hint: 줄)도 뺌
export const shown = (msg: string, hinted: boolean) => msg.replace(hinted ? /^(hint:|warning: in the working copy of ).*(\n|$)/gm : /^warning: in the working copy of .*(\n|$)/gm, '').trimEnd() || msg;

// 지금 commit 할 수 없는 까닭 ('' = 할 수 있음). 충돌이 남은 파일이 하나라도 있으면 git 은 다른 파일만의 commit 도 거부함. amend 는 메시지만 고칠 수도 있음
export const commitWhy = (op: string, staged: number, amend: boolean, msg: string, conflicts: number, t: (s: string, v?: Record<string, string | number>) => string) =>
  conflicts ? t('충돌 파일 {n}개를 해결한 뒤 stage하세요. 파일 우클릭 메뉴에 충돌 해결이 있습니다.', { n: conflicts })
    : op === 'rebase' || op === 'am' ? t('{op} 진행 중에는 commit 버튼 대신 화면 위쪽 띠의 계속을 누르세요. 여기서 commit하면 옮기던 commit의 작성자와 메시지가 바뀝니다.', { op })
    : !staged && !amend ? t('먼저 commit할 파일을 stage하세요')
      : !msg.trim() ? t('commit 메시지를 쓰면 commit할 수 있습니다') : '';

// 바깥의 git 이 ref 나 index 를 이름 바꾸기로 갈아 끼우는 순간에 읽으면 Windows 에서는 한 번 실패하고 바로 다시 하면 됨 (여러 worktree 에서 함께 commit, rebase 할 때).
// 저장소를 바꿀 수 없는 읽기 명령만 다시 함. status 는 갓 만든 저장소에서도 'does not have any commits yet' 로 실패하지 않으므로 그것도 잠깐의 실패
export function momentary(args: string[], err: string): boolean {
  const [cmd, sub] = args;
  const reads = (cmd === 'remote' && (args.length === 1 || (args.length === 2 && sub === '-v'))) || ['log', 'for-each-ref', 'status', 'diff', 'show', 'rev-parse'].includes(cmd) || (cmd === 'branch' && sub === '--show-current') || ((cmd === 'stash' || cmd === 'worktree') && sub === 'list');
  return reads && (/bad object refs\/|index file open failed|unknown error occurred while reading the configuration files|unable to (read|open)\b.*\b(index|refs)\b|Permission denied.*\.git\b|\.git\b.*Permission denied/i.test(err) || (cmd === 'status' && /does not have any commits yet/.test(err)));
}

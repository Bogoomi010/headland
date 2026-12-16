# Bonsai

범용 git 클라이언트. 커밋 연결 구조 가시화 중심. (이전 이름 GitAssist. 저장소 폴더, 설정 키 `ga.*`, 앱 식별자 `com.bogoomi010.gitassist` 는 그대로)

## 화면 종류
화면은 두 가지이고 타이틀바 ⚙ 설정의 "심플 화면" 토글로 바꿈 (고른 적이 없으면 심플). 상태와 git 흐름은 같고 배치만 다름 (`App` 의 `simple`), 바꿔도 열린 저장소와 선택은 그대로.
- 노멀: 큰 아이콘 도구 막대, 왼쪽 브랜치 지도. 아래 "기능" 절이 이 화면 기준
- 심플: 히스토리가 가운데(그림), 조작은 위아래 테두리에만 (`SimpleFrame`)
  - 위 테두리: 저장소 선택(열린 저장소, 최근 저장소, 저장소 열기, 클론, 경로 입력), 브랜치 버튼(누르면 브랜치 지도), 범위 선택(모든 branch, 현재 branch), 커밋 검색(최대 176px), fetch, 더 보기(브랜치, 병합, 태그, 변경 폐기, 무시 목록, 저장소 설정, 탐색기, 터미널)
  - 저장소 열기 창(`src/OpenerWindow.tsx`): 저장소를 보는 중에 "+ clone"(노멀 화면은 "저장소 열기, clone")을 누르면 보던 화면은 그대로 두고 따로 뜨는 창이 열림 (같은 화면을 `?win=opener` 로 띄운 두 번째 창, 권한은 `capabilities/opener.json`). 메인 창 밖으로도 옮길 수 있고, 메인 창을 누르면 닫힘(폴더를 고르는 중과 clone 중은 제외). 고른 저장소는 이벤트(`opener-open`)로 메인 창에 넘김. 열어 둔 저장소가 없을 때는 전처럼 메인 창의 화면 전체로 나옴
  - 브랜치 지도의 추적 칩: 심플 화면은 글자 없이 구름 아이콘만 (원격 이름이 로컬과 다르면 그 이름은 표시, 툴팁에 원격 이름)
  - 브랜치 지도 팝오버(심플 화면, 시안): 왼쪽에 구역(로컬 branch, 원격 branch, tag) 체크박스와 개수, 체크한 구역마다 오른쪽에 목록 창이 하나씩 붙어 팝오버가 옆으로 늘어남. 창마다 오른쪽 끝을 끌어 너비 조절(`ga.rail.simple.w.<구역>`, 더블클릭으로 기본값), 창 밖으로 넘치면 창들이 비율대로 줄어듦. 체크한 구역은 `ga.rail.simple.open` 에 기억. 노멀 화면의 옆 기둥은 전처럼 구역을 위아래로 쌓음
  - 검색 접기(심플 화면): 위 띠의 검색 자리가 520px 보다 좁으면 검색 묶음이 돋보기 버튼 하나로 접힘(일치 수가 있으면 옆에 숫자). 누르거나 Ctrl+F 로 아래에 같은 검색 칸이 펼쳐지고, 바깥 클릭이나 입력란의 Esc 로 닫힘. 컨테이너 쿼리(`@container/sbar`)로 판정
  - 아래 테두리: 왼쪽에 변경(파일 상태, stage, unstage, 변경 내용, commit 을 하는 변경사항 창), pull, push(둘은 보라 채움), 오른쪽에 stash, stash 목록(적용 = `stash apply`, 제거 = `stash drop`)
  - 변경 창(`SimpleChanges`): stage, unstage, commit, 고른 파일의 변경 폐기와 파일 삭제를 하는 창. 제목 표시줄 아래를 모두 덮고(닫기는 ✕ 와 Esc), 왼쪽 Unstaged 와 오른쪽 Staged 카드를 나란히 놓음. 카드는 칸 높이를 채우고 줄이 많으면 카드 안에서 스크롤 (노멀 화면 변경사항 창과 같은 카드 모양: 중립 테두리, 굵은 제목, 색은 개수 배지에만) (일부만 stage 된 파일은 양쪽에 모두 나옴)
    - 체크는 선택만 함 (체크해도 stage 되지 않음). 체크박스를 눌러야만 체크됨 (줄을 한 번 누르는 것은 아무 동작 없음, 더블클릭은 코드 뷰). 체크박스 Shift 클릭은 범위, 카드 머리의 체크는 그 카드 전체 (일부만 체크되면 − 표시), Ctrl+A 는 모두, Esc 는 해제. 목록이 새로 불려오면 남아 있는 줄의 체크만 유지
    - 카드 머리의 버튼이 그 카드에서 체크한 파일에 실행: Staged 는 unstage, Unstaged 는 stage, 폐기, 삭제. 폐기는 마지막 commit 상태로 되돌리고(새 파일은 삭제. stage 한 뒤 또 고친 새 파일도 삭제된다고 알림. 이름을 바꾼 파일은 옛 이름의 파일로 돌아감. commit 이 없는 저장소에서는 stage 를 풀고 지움), 삭제는 디스크에서 파일을 지움(`delete_files`, 추적 파일은 삭제 변경으로 남고 이미 지워진 파일은 건너뜀). 폐기와 삭제는 실행 전에 앱 모달(Dialog, 빨간 확인 버튼, 대상 파일 목록)로 한 번 더 물음. 노멀 화면 파일 메뉴의 변경 폐기도 같은 모달
    - 머리 버튼의 자리와 색: stage(unstage)는 제목 옆 왼쪽에 보라(`Button` 의 `subtle`), 폐기와 삭제는 오른쪽 끝에 빨강(`danger`). 붙어 있으면 잘못 누르기 쉬워 떨어뜨림
    - 줄을 다른 카드로 끌어 놓으면 stage 또는 unstage (체크한 줄을 끌면 그 카드에서 체크한 것 전부). HTML 끌어 놓기는 Tauri 가 창 단위로 가로채므로 포인터 이벤트로 직접 처리
    - 체크박스에서 누른 채 위아래로 끌면 지나간 줄을 한꺼번에 체크 (처음 줄이 체크돼 있었으면 해제). 같은 카드 안에서만, 되돌아가면 그만큼 되돌림. 끄는 동안 목록 자동 스크롤은 없음
    - 부분 폐기: stage 하지 않은 쪽의 코드 뷰에서 구간 머리의 `hunk 폐기`, 또는 고른 줄에 대한 "선택한 줄 폐기 (n)" 로 그 줄의 변경만 작업 폴더에서 되돌림(확인 후. index 는 그대로). Rust(`discard_lines`)가 부분 unstage 와 같은 패치를 `git apply --reverse` 로 작업 폴더에 적용. 지운 파일은 전부 고를 때만 됨(파일이 되살아남)
    - 부분 stage: 코드 뷰에서 한 파일의 일부만 stage 또는 unstage. 구간 머리의 `stage hunk`(Staged 쪽은 `unstage hunk`)는 그 구간 전체, 통합 보기에서 줄 번호 쪽을 눌러 고른 줄(Shift 는 범위)은 머리 줄의 "선택한 줄 stage (n)" 버튼으로. 나란히 보기에는 hunk 버튼만. 새 파일(untracked)은 통째로만. 노멀 화면의 변경 내용 패널도 같음
      - 화면은 고른 줄의 번호만 보내고, Rust(`stage_lines`)가 `git diff` 원본 바이트에서 그 줄만 남긴 패치를 만들어 `git apply --cached`(unstage 는 `--reverse`)에 넘김. 글자를 다시 만들지 않으므로 CP949, CRLF 파일도 그대로 맞음. 그사이 변경 내용의 줄 수가 달라졌으면 실행하지 않음
    - 우클릭 메뉴: stage, unstage, 충돌 해결(충돌 파일 하나일 때), stash(고른 파일만, `git stash push -u -- <파일>`), .gitignore 에 추가(새 파일만 골랐을 때), 변경 폐기, 파일 삭제. 체크한 줄에서 열면 체크한 것 전부, 아니면 그 줄 하나
    - 아래에 메시지(왼쪽)와 commit 버튼(오른쪽)을 한 줄로. 메시지 줄의 위 경계를 끌어 메시지 칸 높이 조절(더블클릭은 기본값, `ga.msg.simple.height` 저장, 노멀 화면의 변경사항 창도 같은 방식으로 `ga.msg.height`). 정렬, 그림 미리보기는 없음 (노멀 화면의 변경사항 창에 있음)
    - 노멀 화면의 변경사항 창도 좌우 배치만 빼고 같음: 체크는 체크박스로만(끌어서 여러 줄, Shift 범위, 머리의 전체 선택), 머리 버튼(stage 또는 unstage, 폐기, 삭제), 줄을 다른 카드로 끌어 옮기기, 우클릭 메뉴의 파일 삭제, 폐기와 삭제 확인 모달, 부분 stage, 메시지 칸 높이 조절, 카드 사이 화살표 아이콘. 체크와 끌기는 두 화면이 같은 훅(`src/ui/useFileChecks.tsx`)을 씀. 노멀 화면에만 있는 것: 줄을 누르면 변경 내용이 옆에 열림, 줄마다 stage ↑ 버튼, 모두 stage, 정렬과 변경량. Ctrl 이나 Shift 로 줄을 눌러 여러 개 고르던 방식은 체크박스로 대신함
  - 코드 뷰: 변경 창의 줄을 더블클릭하거나 commit 상세의 파일을 누르면 창 전체를 덮는 모달(`DiffModal`)로 열림. 머리 줄에는 상태 아이콘, 경로, 줄 수, 통합과 나란히 전환, 닫기만. Esc 나 어두운 바깥으로 닫음
  - stash: 버튼 한 번(`git stash push -u`, 이름 없음. 이름을 붙이려면 stash 창에서)
  - 그림 안 표시: 점선 원 = 커밋 안 한 변경(맨 위 한 줄, 누르면 변경사항 창), 고리 두른 점 = push 안 한 커밋, 점선 원과 점선 = pull 안 한 커밋(원격에만 있음). 아래 테두리 버튼 앞에 같은 모양
  - 끝 가까이 내리면 400개씩 자동으로 더 불러옴
  - 커밋 줄의 시간은 날짜와 시각(`2026-11-23 16:34`)으로 표시 (노멀은 "3분 전" 식)
  - 작은 창(960x515)으로 시작 (`lib.rs` 의 `SIMPLE_SIZE`). 노멀은 1280x820 (`NORMAL_SIZE`)
  - 창 고정: 타이틀바의 압정 버튼으로 창을 다른 창들 위에 항상 띄움 (`setAlwaysOnTop`, 권한 `core:window:allow-set-always-on-top`). 켜면 버튼이 보라색. 켠 상태는 저장하지 않아 앱을 다시 열면 꺼져 있음. 버튼의 처음 상태는 창에 물어 맞춤(`isAlwaysOnTop`, 권한 `core:window:allow-is-always-on-top`): 언어를 바꾸거나 화면을 전환해 제목 표시줄이 다시 만들어져도 어긋나지 않음
  - 설치할 때마다 처음 값으로: NSIS 설치 프로그램(`src-tauri/windows/hooks.nsh`)이 설치 끝에 `ui-mode.txt` 를 지워 심플 화면으로 되돌리고, 표시 파일 `install-reset.txt` 를 남김. 앱은 다음 실행 때 표시를 보고(`take_install_reset`) 배경 투명도를 20%로 되돌린 뒤 표시를 지움. 업데이트로 설치될 때(`/UPDATE`)는 되돌리지 않음
- 고른 값: 앱 설정 폴더(`%APPDATA%com.bogoomi010.gitassist`)의 `ui-mode.txt` (`simple` 또는 `normal`). 웹뷰 저장소가 아니라 파일인 이유는 창이 뜨기 전에 Rust 가 읽어 창 크기를 맞추기 위해서. 개발 빌드는 `ui-mode-dev.txt` 를 써서 설치본의 설정과 섞이지 않음
- 토글하면 창 크기도 그 화면의 크기로 바뀜 (최대화된 창은 그대로)
| 층 | 구성 |
|---|---|
| 앱, 시스템 | Tauri v2 (Rust) |
| 화면 | TypeScript + React 19 |
| 빌드, 개발 서버 | Vite |
| 스타일 | Tailwind v4, 디자인 토큰 `src/theme.css` (DESIGN-kraken.md 기준) |
| 패키지 관리 | Yarn 4 (`nodeLinker: node-modules`) |

## 기능
- 저장소
  - 저장소 선택 버튼: 현재 저장소 이름, 열린 개수, 누르면 아래로 목록(전환, × 또는 가운데 클릭으로 닫기 — 확인 창, 폴더는 안 지움), 맨 아래 저장소 열기, 클론, 열린 목록, 현재 저장소 기억
  - 폴더 열기: 폴더 선택 창 → 저장소 최상위 경로로 변환해 탭 추가 (이미 열렸으면 해당 탭 활성화)
  - 끌어다 놓기: 탐색기에서 폴더를 앱 창에 끌어다 놓으면 그 폴더를 저장소로 엶 (여러 개면 첫째만. 저장소가 아니면 아래의 새 저장소 물음으로 이어짐)
  - 새 저장소: 저장소가 아닌 폴더를 열면(폴더 선택, 경로 입력, 저장소 열기 창 모두) 그 폴더에 새 저장소를 만들지 물음(`git init`, Rust `git_init`). 없는 폴더는 묻지 않고 오류만. 본 저장소가 옮겨진 worktree 처럼 저장소이긴 한데 열 수 없는 폴더도 묻지 않고 git 의 오류를 그대로 보임. commit 이 아직 없는 저장소는 오류 없이 빈 히스토리로 열리고, 변경 창에서 첫 commit 을 만들 수 있음
  - 클론: 주소 + 저장 위치 + 폴더 이름 (주소에서 자동 채움, 수정 가능), 최종 경로 미리보기
  - 최근 저장소: 최대 10개, 목록에서 제거 가능, 경로 직접 입력 열기
- 커밋 그래프
  - 색 100개(색상 황금각 분산 × 밝기 3단계, 테마별 채도, 밝기): 새 레인은 시작 커밋 해시로, 브랜치 머리 커밋부터는 그 브랜치 이름으로 색을 골라 브랜치마다 다른 색(같은 커밋을 가리키는 브랜치끼리만 같은 색). 다른 브랜치, 살아 있는 레인이 쓴 색은 비켜 감, 새로고침해도 같은 색
  - 병합, 분기 곡선, 병합 커밋 빈 원, HEAD 강조
  - 포커스 모드: 선택 커밋의 조상, 자손만 강조, 나머지 흐림
  - 키보드: commit 을 고른 상태에서 ↑, ↓ 로 위아래 줄로 선택 이동, PageUp 과 PageDown 은 10줄씩, Home 과 End 는 불러온 범위의 처음과 끝으로 (입력 칸 안이거나 창, 메뉴가 떠 있으면 무시)
  - 삭제된 브랜치 이름 복원: `Merge branch 'X'` 커밋 제목 기준
  - 모든 브랜치 / 현재 브랜치 전환, 400개씩 더 불러오기
  - 커밋 줄 우클릭 메뉴(두 화면 공통): 그 커밋의 로컬 branch checkout(다섯 개를 넘으면 하위 메뉴로 묶음), 이 commit을 checkout(HEAD 분리, `switch --detach`), 현재 branch로 merge, 현재 branch를 이 commit 위로 rebase, 여기에 tag, 여기에서 새 branch, 현재 branch를 이 commit으로 reset(soft 또는 mixed, hard 는 없음), revert(`--no-edit`), cherry-pick, SHA 복사. 모두 명령을 보여 주는 확인 창 뒤 실행하고, merge, revert, cherry-pick 이 충돌로 멈추면 취소(`--abort`)할지 물음. merge commit 에는 revert 와 cherry-pick 비활성(어느 부모 기준인지 정하는 `-m` 이 필요해 늘 실패). cherry-pick 할 변경이 이미 현재 branch 에 들어 있으면 충돌로 다루지 않고 멈춘 cherry-pick 을 정리한 뒤 알림
  - 멈춘 작업 띠(두 화면 공통, `OpBanner`): merge, rebase, cherry-pick, revert 가 충돌로 멈춰 있으면 히스토리 위에 띠가 뜸 (앱 밖 터미널에서 멈춘 것도 같음). 버튼은 변경 보기, 계속(`--continue`), 건너뛰기(`--skip`, merge 에는 없음), 취소(`--abort`). 충돌 파일이 남아 있으면 빨강 바탕에 계속이 잠기고, 모두 stage 되면 초록 바탕으로 바뀜. 건너뛰기와 취소는 명령을 보여 주는 확인 창 뒤 실행
    - 판정: Rust `repo_state` 가 git 폴더의 표시 파일(`MERGE_HEAD`, `CHERRY_PICK_HEAD`, `REVERT_HEAD`, `rebase-merge`, `rebase-apply`)을 봄. 충돌 파일 수는 `git status` 의 unmerged 짝(`UU`, `AA`, `DU` 등)
    - 계속은 편집기를 띄우지 않고 준비된 메시지를 그대로 씀 (모든 git 호출에 `GIT_EDITOR=true`)
    - 멈춘 작업이 있는 동안 막는 것: 다른 merge, rebase, cherry-pick, revert 시작, reset, stash 저장(전체, 고른 파일 모두). git 이 거부하며 내는 문장을 충돌로 읽어 취소를 권하거나(받아들이면 먼저 하던 작업의 해결 내용이 사라짐), reset 과 stash 가 멈춘 작업을 말없이 없애기 때문. rebase 가 멈춘 동안의 commit 버튼도 막고 계속을 안내함(여기서 commit 하면 옮기던 commit 의 작성자와 메시지가 바뀜)
    - 취소를 권하는 때: 이번 명령이 실제로 충돌로 멈췄을 때만(git 출력의 `CONFLICT (`, `Automatic merge failed`, `could not apply`, `could not revert`)
    - 해결한 결과가 지금 내용과 같아 commit 할 것이 없는 cherry-pick, revert 는 계속을 누르면 건너뛰어 마침(`--skip`, 작업 중인 다른 변경은 그대로). 되돌릴 변경이 이미 없는 revert 는 오류 대신 그렇다고 알림
    - 사용자 git 설정(`rebase.autoStash`, `merge.autoStash`, `pull.autostash`)으로 넣어 둔 변경을 꺼내다 충돌한 경우에도, 변경이 stash 목록에 남아 있다고 알림 (merge 창, branch 메뉴의 merge, rebase, pull 모두)
  - 브랜치 지도에서 클릭: 그 커밋으로 이동, 첫 부모 줄기 굵게, 나머지 흐리게 + 행 레인 색 물들이기 1.4초 (상세 패널은 안 열림)
  - 브랜치 지도에서 원격 branch 더블클릭: 원격 branch 이름이 채워진 새 branch 창(기준은 그 원격 branch). 이름을 그대로 두고 만들면 그 원격 branch 를 추적(`--track`), 이름을 바꾸면 추적하지 않음(`--no-track`)
- 커밋 검색 (Ctrl+F)
  - 내용: 메시지, 작성자, 해시(4자 이상), 공백 구분 단어 모두 일치
  - 파일: 경로 기준, `\` 경로 허용. 파일 하나를 적으면 이름이 바뀌기 전의 기록까지 따라감(`git log --follow`). `*.ts`, `src/*.ts` 처럼 `*`, `?` 가 든 검색어는 패턴으로 보고, 없으면 글자 그대로의 경로로 봄(`pages/[id].tsx` 의 기록에 `i.tsx` 의 commit 이 섞이지 않음). 파일, 코드 검색은 히스토리와 같은 순서(`--topo-order`)로 세어, 일치가 불러온 개수보다 많아도 불러온 commit 의 일치가 빠지지 않음
  - 코드: 적은 글자를 넣거나 뺀 commit (`git log -S<글자>`, 그 글자의 개수가 달라진 commit. 대소문자 구분). 기록 전체의 변경 내용을 훑으므로 입력이 멈추고 0.5초 뒤에 찾음
  - 일치 강조, Enter / Shift+Enter 이동
- 상세 패널: 전체 메시지, 부모, 자식 이동, 파일별 +/−. 노멀 화면은 히스토리 옆에 나란히(400px), 심플 화면은 히스토리 위를 덮고 기본 너비는 절반(200px, 히스토리 폭은 그대로이고 선택 알림은 `--ga-side` 만큼 비켜섬). 두 화면 모두 왼쪽 가장자리를 끌어 너비 조절(더블클릭은 기본값, `ga.side.width` 와 `ga.side.simple.width` 저장). 파일을 누르면 변경사항 시트와 같은 변경 내용 패널이 상세 패널 왼쪽으로 펼쳐짐(통합 또는 나란히 보기, 줄 번호, 너비 조절, 같은 파일을 다시 누르거나 Esc 로 닫기). 파일 우클릭 메뉴: blame(그 commit 시점의 내용으로), 이 파일 기록 보기, 이 commit 의 내용으로 파일 되돌리기(확인 후 `git checkout <commit> -- <파일>`. 그 파일의 commit 하지 않은 변경은 사라지고 되돌린 내용은 stage 됨. 그 commit 이 지운 파일이면 지우기 직전의 내용으로 되살릴지 다시 물음: `git checkout <commit>^ -- <파일>`), 경로 복사
- 여러 branch 에 걸친 변경 보기 (두 화면 공통. 기준 형상 없이 branch 가 오래 갈라져 있는 저장소용. git 이 주는 정보만 씀)
  - 변경이 든 branch 창(`SpreadDialog`): commit 줄 우클릭 메뉴의 "이 변경이 든 branch…". 그 commit 의 변경이 로컬, 원격 branch 마다 어떤지 보임
    - 들어 있음: 그 commit 자체가 branch 기록에 있음 (`for-each-ref --contains`)
    - 같은 변경: 해시는 다르지만 바뀐 줄이 같은 commit 이 있음 (cherry-pick 으로 옮긴 것). 앞뒤 줄을 뺀 변경 내용의 지문으로 견줌(`git log -p -U0 --full-index | git patch-id --stable`). branch 마다 주변 줄이 달라도 찾음
    - 옮겼지만 내용 다름: 작성 시각, 작성자 이메일, 제목이 같거나 메시지에 `(cherry picked from commit …)` 줄이 있는 commit 이 있지만 변경 내용은 다름 (충돌을 풀며 고친 것)
    - 아직 없음: 위의 어느 것도 아님. 로컬 branch 는 옮기면 충돌하는지 미리 알아봐 적음(충돌하는 파일 이름까지). 아무것도 바꾸지 않고 git 안에서만 합쳐 봄(`merge-tree --write-tree`, git 2.40 이상)
    - 옮기기: 충돌 없이 옮길 수 있는 로컬 branch 를 골라 한 번에 옮김. 확인 창에 branch 목록과 `git cherry-pick <해시>` 를 보임. branch 마다 새 commit 이 하나 생기고(작성자와 작성 시각은 그대로) push 는 하지 않음. checkout 하지 않은 branch 는 작업 폴더를 거치지 않고 옮기고(`commit-tree`, `update-ref` 는 옮기기 전 commit 을 확인), 어느 worktree 가 checkout 한 branch 는 그 worktree 에서 `cherry-pick` 을 실행하되 commit 하지 않은 변경이 있으면 옮기지 않음. 충돌하는 branch 는 고를 수 없음 (그 branch 에서 직접 cherry-pick 해 해결)
    - merge commit 과 첫 commit 은 들어 있는 branch 만 보이고 옮기지 않음. 같은 변경을 찾을 때 후보는 그 commit 이 건드린 첫 파일의 기록으로 좁힘
    - 작업 폴더 없이 옮길 때는 commit hook 이 돌지 않고, 서명은 `commit.gpgsign` 이 켜져 있을 때만 함
  - branch 비교표(`BranchTableDialog`): branch 우클릭 메뉴의 "{이름} 기준 branch 비교표…". 기준 branch 하나와 나머지 branch 를 견줘 줄마다 기준에만 있는 commit 수, 그 branch 에만 있는 commit 수, 갈라진 때를 보임. 괄호 안은 그중 반대쪽에 같은 변경이 없는 수 (옮겨 간 commit 을 뺀 실제 차이). 기준은 창 안에서 바꿀 수 있고, 줄을 누르면 두 branch 의 비교 창이 열림. 공통 조상이 없으면 그렇게 적음. 한쪽에만 있는 commit 이 3000개를 넘으면 괄호 안의 수는 세지 않음
  - branch 별로 보기(`FileSpreadModal`): 변경 목록과 commit 상세의 파일 우클릭 메뉴. 파일 하나가 branch 마다 어떤지를 내용이 같은 것끼리 묶어 보임(`ls-tree` 의 blob 해시. 파일이 없는 branch 는 따로 묶음). 묶음을 누르면 기준 묶음과의 diff 가 나오고, 기준은 바꿀 수 있음. 처음 기준은 현재 branch 가 든 묶음
- 비교 창(`CompareModal`): commit 줄 우클릭 메뉴의 "선택한 commit과 비교"(지금 고른 commit 과 우클릭한 commit. 목록에서 아래쪽인 옛 commit 이 이전, 위쪽이 이후)와 "작업 폴더와 비교"(그 commit 과 작업 폴더의 지금 내용. 새 파일은 빠짐), branch 우클릭 메뉴(로컬, 원격)의 "현재 branch와 비교"(현재 branch 가 이전, 그 branch 가 이후. `git diff <현재> <그 branch>`)로 엶. 왼쪽에 달라진 파일 목록과 줄 수 합계(`git diff --no-renames --numstat A [B]`), 오른쪽에 고른 파일의 변경 내용(상세 패널과 같은 코드 뷰, 통합 또는 나란히). 열면 첫 파일이 바로 보임. 이름이 바뀐 파일은 삭제 하나와 추가 하나로 나옴. Esc 나 어두운 바깥으로 닫음
- 충돌 파일의 자리: 충돌이 풀리지 않은 파일은 stage 안 됨 쪽에만 한 줄로 나옴(빨간 느낌표). stage(`git add`)가 "해결했음" 표시. stage 됨 쪽에 두지 않는 까닭: unstage(`git reset -- <파일>`)가 index 의 충돌 기록을 지워 충돌이 없는 것처럼 보이게 만들기 때문. 충돌 파일의 변경 내용은 내 쪽(HEAD)과 견줘 보여 주고(`git diff --ours`), 줄이나 hunk 단위 stage 버튼은 없음
- unstage 는 `git reset -q -- <파일>`: commit 이 아직 없는 저장소에서도 됨. stage 된 이름 변경은 옛 경로와 새 경로를 함께 풀어 이름 변경 전체가 풀림. 그 변경 내용은 옛 경로와 견준 바뀐 줄만 보이고(`git diff --cached -M -- <새 경로> <옛 경로>`), 줄이나 hunk 를 골라 unstage 하는 버튼은 없음(새 경로만 풀면 옛 경로의 삭제가 stage 에 남음). stage 된 삭제도 파일 전체로만 unstage
- 충돌 표시 확인: 멈춘 작업의 "계속"과 commit 전에, 충돌 표시(`<<<<<<<`, `>>>>>>>`)가 남은 파일이 있는지 봄(`git diff [--cached] --name-only -G…`. commit 은 stage 한 파일만, "계속"은 stage 하지 않은 파일까지). 남았으면 파일 목록과 함께 진행할지 물음 (충돌을 고치지 않고 stage 하면 git 은 그 표시째로 commit 하므로)
- 큰 파일 확인: commit 전에 stage 한 파일 중 100 MB 넘는 것이 있으면 이름과 크기를 보여 주고 물음(GitHub 등은 이런 파일이 든 push 를 거부하고, commit 뒤에는 기록에서 빼기가 번거로움. 크기는 index 에 든 내용 기준, `git ls-files --format=%(objectsize)`, git 2.38 이상)
- 충돌 해결 창(`ConflictModal`): 충돌 파일 우클릭 메뉴의 충돌 해결 → "구간별로 고르기…" 로 엶(두 화면 공통). 파일의 충돌 표시(`<<<<<<<`, `=======`, `>>>>>>>`)를 읽어 충돌마다 위쪽 내용과 아래쪽 내용을 나란히 쌓아 보여 주고(머리에는 표시 줄에 적힌 이름, 예: `HEAD`, branch 이름. rebase 중에도 git 이 적은 그대로), "이쪽 사용" 또는 "둘 다 사용"(위쪽 먼저)으로 고름. 고르지 않은 쪽은 흐려짐. 충돌 사이의 그대로인 줄은 앞뒤 3줄만 보이고 나머지는 접힘. 모두 고르면 "해결하고 stage" 가 켜지고, 누르면 파일을 고쳐 쓴 뒤 `git add`. 화면은 고른 쪽의 번호만 보내고 Rust(`resolve_conflict`)가 파일을 바이트 그대로 고쳐서 CP949, CRLF 파일도 그대로 맞음(diff3 방식의 원본 구간은 버림). 그사이 파일이 바뀌어 충돌 수가 다르면 거부. 충돌 표시가 없는 충돌(한쪽에서 지움, 바이너리)과, 한 구간에 `=======` 줄이 둘 이상이라 경계를 알 수 없는 충돌(내용에 그 줄이 든 파일, 예: Markdown 제목 밑줄)은 안내만 보이고 메뉴의 파일 전체 고르기를 씀. 파일 끝의 충돌에서 고른 쪽에 끝 줄바꿈이 없었으면 없는 채로 씀(git 이 표시 줄 때문에 넣은 줄바꿈을 남기지 않음)
- blame 창(`BlameModal`): 파일의 줄마다 그 줄을 마지막으로 고친 commit 을 보여 줌(`git blame --porcelain [commit] -- 파일`). 변경 파일 우클릭 메뉴(두 화면 모두, 작업 폴더의 지금 내용 기준. 새 파일과 삭제된 파일은 꺼짐)와 commit 상세의 파일 우클릭 메뉴(그 commit 기준)에서 엶. 창 전체를 덮고 Esc 나 어두운 바깥으로 닫음. 왼쪽 칸에 짧은 해시, 작성자, 날짜를 적는데, 같은 commit 이 이어지는 줄은 한 묶음으로 첫 줄에만 적고 묶음마다 바탕을 번갈아 칠함. 칸에 마우스를 올리면 commit 제목, 시각, 전체 해시. 칸을 누르면 창을 닫고 히스토리에서 그 commit 을 고름(지금 불려 온 commit 일 때만). 아직 commit 하지 않은 줄은 "commit 안 됨". 칸을 우클릭하면 "이 commit 직전의 내용으로 blame"으로 그 줄을 그보다 앞서 고친 commit 을 따라갈 수 있고(직전 판은 blame 출력의 `previous` 줄이 알려 주는 부모 commit 과 그때의 파일 이름이라, 그 commit 이 파일 이름을 바꿨어도 옛 이름으로 따라감. 그 commit 이 파일을 처음 만들었으면 꺼짐), 머리의 "← 뒤로" 로 보던 판에 돌아옴
- 섬 지도 (⚙ 설정의 "섬 지도"를 켜면, 두 화면 공통). 켜면 히스토리와 상세 패널 자리를 지도(`IslandMap`, 계산은 `src/islands.ts`)가 쓰고, 멈춘 작업의 띠는 지도 위에 그대로. 바꾸면 열린 창에 바로 반영
  - branch 하나가 섬 하나(그 branch 에만 있는 commit, 첫 부모 줄기 기준), commit 하나가 육각형 칸 하나. 섬 가운데가 오래된 commit, 바닷가가 최근 commit. 섬 모양은 branch 이름마다 다른 대륙 모양(늘 같은 모양, commit 이 늘면 바닷가에만 칸이 붙음, 섬 안에 빈 호수 없음). 갈라져 나온 섬은 갈라진 칸과 살짝 휜 점선 다리로 이어짐. 모든 branch 를 합쳐 최근 3000 commit 기준
  - 움직이기: 휠로 확대, 축소(가리키는 칸을 제자리에, 터치패드처럼 잘게 오는 휠은 잘게), 가운데 버튼(휠)을 누른 채 끌거나 빈 바다를 왼쪽 버튼으로 끌어 옮기기(가운데 버튼은 칸, 이름표 위 어디서든, 지도 밖으로는 못 나감, 빠르게 밀고 놓으면 조금 더 미끄러짐, 끄는 동안 Esc 는 제자리로), 빈 바다 더블클릭은 지도 전체로. 확대, 옮기기, 맞추기는 모두 짧게 미끄러지며 움직임(동작 줄이기 설정이면 바로). commit, checkout, fetch 로 지도를 다시 그려도 확대한 범위는 그대로. 칸을 누르면 왼쪽에서 기록 줄, 오른쪽에서 commit 세부가 밀려 나옴. Esc 는 끌던 것을 놓지 않고 취소, 그다음 오른쪽, 왼쪽 패널 순으로 닫음. 지도 우클릭은 현재 branch 의 메뉴
    - 더블클릭: 다른 branch 의 섬이면 그 branch 로 checkout(원격에만 있는 섬은 같은 이름의 로컬 branch 만들기 창. 브랜치 지도의 더블클릭과 같음), 현재 branch 의 섬이면 그 섬에 맞춰 확대
    - 칸에 마우스를 올리면 옆에 카드: branch(섬 색 점), 그 칸을 가리키는 다른 branch, 제목, 해시, 날짜, 작성자, push 안 됨이나 원격에만 있음. 이름표에 올리면 그 섬에 옅은 띠, 왼쪽 기록 줄에 올리면 그 commit 칸에 고리
    - 브랜치 지도(노멀 화면의 왼쪽 목록)와 함께: 목록의 branch 를 클릭하면 그 섬이 보이게 옮기고(안 들어가면 맞춰 확대) 고름(섬 없이 다른 섬의 칸에만 있는 branch 는 그 칸), 올리면 그 섬에 옅은 띠. 지도에 없으면 상태 줄에 알림. 목록 위 검색 칸에 적으면 이름에 그 글자가 없는 섬은 흐려짐
    - 본섬: 원격의 기본 branch(`origin/HEAD` 가 가리키는 곳, 그 로컬 branch 가 있으면 그쪽). 없으면 처음 열 때 고른 branch 를 저장소마다 기억해(`ga.map.main`, 최근 50개 저장소) 그 branch 가 있는 동안 본섬으로 둠. 앱을 다시 켜거나 checkout, HEAD 분리를 해도 그대로. 처음 고를 때: 현재 branch 가 upstream 을 추적하면 그것, 아니면 추적하는 로컬 branch 중 줄기가 가장 긴 것(현재 branch 보다 뒤처진 것은 빼고), 그것도 없으면 현재 branch. HEAD 분리에 추적하는 branch 도 없으면 고르지 않음
    - 함께 쓰는 기록의 주인: 본섬 다음으로 공개된 branch(upstream 을 추적하는 로컬 branch, 로컬 짝이 없는 원격 branch)가 추적하지 않는 로컬 branch 보다 먼저, 그다음 첫 부모 줄기가 긴 branch 먼저(한 branch 가 다른 branch 의 줄기 위에 있으면 앞선 쪽이 기록을 갖고 뒤처진 쪽은 깃발), 그다음 로컬, 이름 순
    - 표시: push 안 한 commit 은 점선 테두리의 빈 칸(push 중에는 깜빡임), 원격에만 있는 branch 는 흐린 섬(fetch, pull 중에는 깜빡임), merge 는 들어온 commit 칸에서 merge commit 칸으로 가는 살짝 휜 실선(고른 섬이나 commit 에 닿는 것만 진하게), 같은 변경(작성자, 작성 시각, 제목이 같은 commit)은 고른 칸에서 짝 칸으로 가는 점선. 다른 branch 가 가리키는 칸에 흰 점. 칸 색은 섬마다 바닷가(그 branch 의 최근 commit)가 진하고 가운데로 갈수록 옅음(날짜가 아니라 섬 안 순서, 작은 섬은 옅어지는 폭이 좁음). 새로 생기거나 섬이 바뀐 칸, 방금 push 된 칸은 솟아오름. 처음 열 때는 섬들이 차례로 떠오르고, 섬 둘레에 옅은 얕은 바다 띠
    - 현재 branch: 그 섬에 늘 진한 보라 테두리(고른 섬의 검은 띠, 놓을 섬의 보라 띠와 함께 보임), 이름표에 "현재" 배지(이름표 중 가장 먼저 자리를 잡음), HEAD 칸에 진한 보라 점과 고리(HEAD 가 옮기면 새 칸으로 미끄러지고 물결이 세 번 퍼짐). 현재 branch 가 자기 섬 없이 다른 섬의 칸에만 있으면 그 칸에 점과 고리, 배지 단 이름표(남의 섬엔 테두리 없음). HEAD 분리면 HEAD commit 칸에 같은 점과 고리, 배지 모양의 "detached HEAD" 이름표(현재 배지 없음, 위 줄도 같음). 지도 위 줄에 현재 branch 이름과 배지: 누르면 그 섬(또는 칸)이 보이게 옮기고(안 들어가면 맞춰 확대) 그 섬을 고름. 현재 branch 나 HEAD commit 이 지도에 없으면 표시가 없고 위 줄 항목은 꺼짐
    - 섬 색: branch 이름에서 고른 레인 색(늘 같은 색, 히스토리의 레인이나 checkout 과 상관없음). 섬 이름은 화면 크기 그대로, 바닷가 둘레 12 방향(위, 아래, 오른쪽, 왼쪽 먼저) 중 겹치거나 다른 섬을 덮거나 화면 밖으로 잘리지 않는 첫 자리, 없으면 자기 땅 위에 놓고 그래도 없으면 적지 않음(현재 branch, 고른 섬, 큰 섬 순)
    - 끌어다 놓기: 섬의 칸, 바탕 땅, 이름표 어디서든 왼쪽 버튼으로 끌면 섬 전체가 반투명하게 따라옴(화면에서 180px 넘는 섬은 누른 점을 중심으로 줄임). 받을 수 없는 섬(끄는 섬 자신, 원격에만 있는 섬)은 흐려지고, 지도 가장자리 가까이 가면 그쪽으로 지도가 흘러감. 놓을 곳이 없으면 사본이 제자리로 돌아감. 다른 로컬 branch 의 섬에 놓으면 메뉴: 그 branch 가 현재 branch 면 "{받는 branch}로 {끈 branch} merge"(merge 창), 아니면 "{받는 branch} checkout 후 {끈 branch} merge"(checkout 을 거절하거나 실패하면 멈춤, 다른 worktree 에서 checkout 중이면 꺼짐). 칸에서 시작했고 받는 쪽이 현재 branch 면 "이 commit을 cherry-pick" 도. 원격에만 있는 섬은 끌 수만 있고 받지 않음. 끄는 동안 받을 섬에 보라 띠, 포인터 옆에 branch 이름과 지금 놓으면 무엇을 하는지 적음. 멈춘 작업이 있는 동안 merge 와 cherry-pick 은 막음
    - 패널에서 고른 commit 이 화면 밖이면 그 칸이 보이게 옮김(확대 배율은 그대로), 빈 바다 클릭은 선택을 지움
- 브랜치 지도
  - 이름으로 찾기: 목록 위의 검색 칸에 적으면 로컬 branch, 원격 branch, tag 중 이름에 그 글자가 든 것만 남김 (대소문자 구분 없음, 찾는 동안 폴더와 구역은 모두 펼침, Esc 는 먼저 검색어를 지움). 심플 화면의 팝오버는 열자마자 검색 칸에 포커스가 가서 바로 입력
  - 폴더 트리: 이름의 `/` 기준 접기, 펼치기(SourceTree식, 폴더, 항목 함께 자연 정렬), 폴더별 개수
  - 로컬, 원격, 태그 세 구역, 접힘 상태 저장, 현재 브랜치가 든 폴더는 자동 펼침
  - 점 색: 그 브랜치 머리 커밋이 그려진 레인 색 (불러온 로그에 없으면 회색)
  - 로컬: 원격 대비 push↑, pull↓ 수, 원격 삭제됨 표시, 현재 브랜치 배지 (지도 너비가 240px 아래로 좁아지면 배지는 숨고 줄 배경색만 남음. 이름은 몇 글자는 늘 보이고, 모자라면 추적 칩이 줄어듦)
  - 원격 추적 표시: 추적 중 = 하늘색 ☁ 칩(같은 이름이면 "추적", 다르면 원격 이름. 목록이 280px 아래로 좁으면 "추적" 글자는 빼고 구름만), 추적 없음 = 점선 칩 안에 노트북 아이콘 (글자 없음, 툴팁에 설명)
  - 변경이 겹칠 때의 전환: 로컬 branch 로 전환(`git switch`)이 작업 중인 변경과 겹쳐 거부되면, 변경을 stash 에 넣고 전환한 뒤 다시 꺼낼지 물음(`git stash push -u` → `git switch` → `git stash pop`). 꺼내다 충돌하면 충돌 파일이 변경에 나오고 넣어 둔 변경은 stash 목록에 그대로 남음. 전환이 다시 실패하면 넣은 변경을 바로 되돌려 놓음
  - HEAD 가 분리된 채 만든 commit: 어느 branch, tag, 원격 branch 에도 속하지 않는 commit 이 HEAD 에 있을 때 다른 곳으로 전환(branch, tag, commit checkout)하려 하면, 전환하면 그 commit 은 reflog 에서만 찾을 수 있다고 먼저 물음(`git log -1 HEAD --not --branches --tags --remotes`. git 은 경고만 찍고 전환함). branch 창에서 다른 commit 을 기준으로 새 branch 를 만들며 전환할 때도 같음. 옮겨 갈 곳에서 지금 commit 에 닿으면 묻지 않음
  - worktree: 다른 worktree 에서 checkout 중인 로컬 branch 에는 `worktree` 배지(마우스를 올리면 그 폴더 경로. `for-each-ref` 의 `%(worktreepath)`). 그런 branch 는 git 이 checkout 을 거부하므로 우클릭 메뉴의 checkout 은 꺼지고 "worktree 열기 (경로)" 가 맨 위에 나와 그 폴더를 저장소로 엶. 더블클릭 등으로 checkout 을 시도해 거부되면 오류 창이 이유를 알려 줌
  - worktree 구역: worktree 가 둘 이상인 저장소에만 지도의 넷째 구역으로 나옴(`git worktree list --porcelain`, 두 화면 공통). 줄마다 폴더 이름과 거기서 checkout 중인 branch(HEAD 분리면 짧은 해시), 지금 연 폴더에는 "현재", 폴더가 없어진 것에는 "폴더 없음". 클릭은 그 branch 의 commit 으로 이동, 더블클릭은 그 폴더를 저장소로 엶. 우클릭 메뉴: worktree 열기, 탐색기에서 보기, 경로 복사, worktree 제거(`git worktree remove`. commit 하지 않은 변경이나 추적하지 않는 파일이 있어 git 이 거부하면 한 번 더 묻고 `--force`. 주 worktree 와 지금 연 폴더는 꺼짐. 제거한 폴더는 열린 저장소 목록에서도 빠짐), 폴더가 없어진 것은 기록 정리(`git worktree prune`)
  - 새 worktree(`WorktreeDialog`): 로컬 branch 우클릭 메뉴의 "새 worktree 로 열기…" (현재 branch 와 이미 다른 worktree 에서 checkout 중인 branch 는 꺼짐). 저장 위치(기본은 지금 저장소 폴더의 상위 폴더)와 폴더 이름(기본 `<저장소 이름>-<branch>`)을 정하면 `git worktree add <폴더> <branch>` 를 실행하고 그 폴더를 저장소로 엶. 새 branch 로 만들려면 먼저 branch 창에서 checkout 을 끄고 branch 를 만든 뒤 이 메뉴를 씀
  - 우클릭 메뉴(로컬): 체크아웃, 이 브랜치에서 새 브랜치(브랜치 창이 기준을 채운 채로 열림, 추적 설정 없음), 현재 브랜치로 병합, 재배치(rebase, 충돌 시 취소 제안), Fetch, 가져오기, 푸시하기(추적됨), 푸시 하기…, 원격 브랜치 추적(하위 메뉴, 추적 해제. 추적하던 원격 branch 가 지워졌을 때도 해제할 수 있음), 이름 변경, 삭제(병합 안 됐으면 강제 삭제 재확인. 여러 개를 지울 때는 거부된 branch 만 다시 지움). tag 와 이름이 같은 branch 도 그대로 다룸. 현재 브랜치는 체크아웃, 병합, 재배치, 삭제 비활성
  - 우클릭 메뉴(원격): 추적 로컬 브랜치로 체크아웃, 이 브랜치에서 새 브랜치, 병합, 재배치, Fetch, 원격 서버에서 삭제(`git push <원격> --delete refs/heads/<이름>`. 원격에 이름이 같은 tag 가 있어도 branch 만 지움)
  - 원격: 최상위 폴더 = 원격 이름(`origin`)
  - 태그: 전체 표시, 접두어 폴더로 묶음
    - 클릭: 그 commit 으로 이동. 불러온 범위 밖이면 지금 보기와 같은 순서로 위치를 세어(`git log --format=%H`) 필요한 만큼 한 번에 불러온 뒤 이동, 1000개 넘게 더 불러와야 하면 먼저 물음(불러온 수는 저장소를 바꿀 때까지 남음). "현재 branch" 보기에서 닿지 않는 tag 는 안내만
    - 우클릭 메뉴: 이 tag 에서 새 branch…(branch 창 기준 칸에 `refs/tags/<이름>`), checkout (HEAD 분리, 확인 창), 원격에 push(`git push <원격> refs/tags/<이름>`), tag 이름 복사, 삭제(`git tag -d`, 이 PC 의 tag 만), 원격 서버에서 삭제(`git push <원격> --delete refs/tags/<이름>`). 원격이 여럿이면 push 와 원격 삭제는 하위 메뉴에서 원격을 고름. 모두 명령을 보여 주는 확인 창 뒤 실행
    - tag 는 늘 `refs/tags/<이름>` 으로 git 에 넘김: branch 와 이름이 같거나 `-` 로 시작하는 tag(예: `-f`)가 다른 ref 나 옵션으로 읽히지 않게
- 변경사항
  - 커밋에 포함(스테이징) / 작업 중 두 구역, 파일, 전체 올리기, 내리기
  - 파일 상태는 아이콘으로 (`StatusIcon`: 수정 = 연필, 새 파일과 추가 = 더하기, 삭제 = 빼기, 이름 변경 = 화살표, 충돌 = 느낌표. 이름은 툴팁). 변경 폐기 창과 stash 창도 같은 아이콘
  - 파일별 +/− 줄 수, 바이너리 표시, 새 폴더는 파일 단위로 펼침
  - 탐색기식 정렬: 이름, 유형, 경로, 변경량, 오름차순, 내림차순
  - diff 슬라이드 패널: 옛/새 줄 번호, ↑/↓ 파일 이동
  - 큰 변경 내용: 한 번에 앞 3000줄만 그리고, 아래의 "더 보기"를 누를 때마다 9000줄씩 이어 그림 (수만 줄을 통째로 그리면 화면이 멈추므로. 줄 수는 구간 머리와 안내 줄 포함)
  - 줄 안의 바뀐 부분 강조: 지운 줄 묶음 바로 뒤에 같은 수의 추가 줄 묶음이 오면 차례로 짝지어, 앞뒤의 같은 글자를 뺀 가운데만 더 진하게 칠함(두 보기 모두, 변경 내용 패널을 쓰는 곳 전부. `inlineMarks`). 줄 수가 다른 묶음과 같은 글자가 절반에 못 미치는 줄은 칠하지 않음. 짝의 차이가 줄 끝뿐이면(글자는 같고 CRLF 와 LF 만 다름) 줄 끝에 `CRLF` 또는 `LF` 를 적어, 똑같아 보이는 두 줄이 왜 바뀐 것으로 나오는지 알림
  - 보기 방식 두 가지(머리 오른쪽 토글, `ga.diff.view` 저장): 통합(한 줄씩 위아래) / 나란히(왼쪽 이전, 오른쪽 이후, 지운 줄과 추가 줄을 같은 높이로 짝지음, 긴 줄은 접음)
  - 인코딩 자동 판별(표시용, 파일은 바꾸지 않음): 줄마다 UTF-8 이면 그대로, 아니면 Windows 시스템 코드 페이지(한국어 Windows 는 CP949)로 읽음. UTF-16 파일은 git 이 바이너리로 취급해 내용이 나오지 않음
  - 패널 너비: 왼쪽 가장자리 드래그(280px부터 남는 폭까지), 더블클릭은 기본 820px, `ga.diff.width` 저장
  - 미리보기: 그림(png, jpg, gif, webp, bmp, ico, avif, svg)은 이전과 지금을 나란히(크기, 용량 표시), HTML 은 미리보기와 코드 변경 탭(스크립트 실행 안 함, sandbox), PDF 는 웹뷰 내장 보기. 작업 중 = 스테이징된 버전 → 작업 폴더, 커밋에 포함 = 마지막 커밋 → 스테이징된 버전. 50MB 넘으면 안 읽음
  - 창 너비: 왼쪽 가장자리를 드래그해 조절(420px부터 창 폭 -120px까지), 더블클릭은 기본 560px, `ga.sheet.width` 저장. diff 패널은 남는 폭에 맞춤. 스태시 창도 같은 너비
  - 커밋 버튼: 메시지가 비어 있지 않고 스테이징된 파일이 있을 때만 활성. 메시지 칸에서 Ctrl+Enter 로도 commit. 쓰다 만 메시지는 저장소마다 따로 둠(다른 저장소 탭으로 넘어가면 그 저장소의 초안이 나오고, 돌아오면 쓰던 글이 되살아남. 앱을 끄면 사라짐)
  - 마지막 commit 수정(amend, 두 화면 공통, `src/ui/AmendCheck.tsx`): commit 버튼 옆의 체크를 켜면 새 commit 대신 마지막 commit 을 바꿈(`git commit --amend -m`). 메시지 칸이 비어 있으면 마지막 commit 메시지를 채우고, stage 한 파일이 없어도 메시지만 고칠 수 있음. 마지막 commit 이 이미 원격에 있으면(추적 중이고 push 할 commit 이 0개) 원격과 어긋난다고 먼저 물음. HEAD 가 바뀌면(commit, branch 전환) 체크가 꺼지고, 멈춘 작업(merge 등) 중에는 잠김. HEAD 는 git 에 직접 물어(`rev-parse --verify HEAD`), 모든 branch 보기에서 HEAD 가 불러온 범위 밖이어도 쓸 수 있음
  - 파일 우클릭 메뉴: 올리기 또는 내리기, 열기(기본 프로그램, 실행 파일은 거부), 탐색기에서 보기(파일 선택된 채로), 경로 복사(저장소 기준), stash(그 파일만. 여러 파일을 골랐으면 고른 것만), 변경 폐기(새 파일은 삭제, 확인 후), 무시(새 파일만: 이 파일, 같은 확장자, 폴더 중 골라 .gitignore 에 추가), 추적 중지(`rm --cached`, 파일은 남김), 충돌 해결(충돌 파일만: 구간별로 고르기, 또는 파일 전체를 내 것 또는 상대 것 사용 후 stage. 한쪽에서 지운 충돌은 그쪽을 고르면 파일을 지우는 것으로 해결(`git rm --cached` 뒤 파일 삭제)하고 구간별로 고르기는 꺼짐. rebase 중에는 git 의 ours 와 theirs 가 뒤바뀌므로 "내 commit 쪽", "기준 쪽" 으로 표시. 심플 화면의 변경 창 메뉴에도 있음), 이 파일 기록 보기(그래프 파일 검색으로), blame
  - 여러 파일 선택 (한 구역 안에서): Shift+클릭 범위, Ctrl+클릭 하나씩 더하기 또는 빼기, Shift+↑/↓ 범위 늘리기, Esc 해제. 구역 머리에 "N개 선택", 선택 올리기 또는 내리기
  - 여러 파일 우클릭 메뉴: 올리기 또는 내리기, 경로 복사(줄마다 하나), 변경 폐기, 무시(전부 새 파일일 때: 각 파일 또는 같은 확장자), 추적 중지(전부 추적 파일일 때). 선택 밖 줄을 우클릭하면 그 한 줄만
- 원격: fetch(`--prune`), pull ↓N(확인 후 `git pull`), push ↑N, 강제 push 없음
  - 갈라진 branch 의 pull: 로컬과 원격에 서로 없는 commit 이 있으면(push 할 것과 pull 할 것이 모두 있음) 확인 창 대신 방법을 고르는 창(`PullDialog`)이 뜸. merge(`git pull --no-rebase`) 또는 rebase(`git pull --rebase`), 고른 값은 다음 기본값(`ga.pull.how`). git 은 방법이 정해져 있지 않으면 갈라진 pull 을 거부하므로 설정 없이도 되게 함. 충돌로 멈추면 히스토리 위의 멈춘 작업 띠에서 이어 감
  - 작업 중인 변경이 있을 때의 pull: 작업 중인 변경 때문에 pull 이 거부되면(겹치는 파일을 고쳤거나, rebase 방식인데 commit 하지 않은 변경이 있음) 변경을 잠시 stash 에 넣고 pull 한 뒤 다시 꺼낼지 물음(`git pull --autostash`, 넣고 꺼내는 일은 git 이 함). 꺼내다 충돌하면 충돌 파일이 변경에 나오고 넣어 둔 변경은 stash 목록에 그대로 남으며 그 사실을 알림(git 은 이때도 성공으로 끝나므로 stash 목록의 머리가 바뀌었는지로 앎. pull 이 충돌로 멈춘 경우에는 git 이 꺼내기를 뒤이은 commit 이나 "계속" 때로 미루므로 그때도 같은 확인을 함). 추적하지 않는 파일이 겹쳐 거부된 pull 은 이 방법으로 풀리지 않아 묻지 않음
  - 등록된 원격이 없는 저장소에서 fetch, push 를 누르면 실행하지 않고 원격이 없다고 알림(fetch 는 아무것도 하지 않고 성공으로 끝나고, push 는 없는 `origin` 으로 가려다 실패하므로)
  - push 창: 원격 브랜치 선택(추적 중이면 기본 선택, 없으면 빈값) / 같은 이름으로 새로 만들기 / 다른 이름으로 새로 만들기(이름 검사). 새로 만들 원격은 추적 중인 원격, 없으면 등록된 첫 원격(`git remote`. 이름이 `origin` 이 아니어도 됨). tag 와 이름이 같은 branch 는 `refs/heads/` 로 적어 보냄(이름만으로는 git 이 어느 쪽인지 정하지 못해 거부)
  - 새로 만들면 추적 연결(`-u`), 기존 원격 브랜치를 고르면 추적은 그대로
- 스태시: 목록, 파일, diff, 적용(`stash apply`, 작업 폴더에만 되살리고 목록에는 남음), 제거(`stash drop`), 새 스태시(추적 안 된 파일 포함 선택). pop 버튼은 없음 적용, 제거 전에 그 번호(`stash@{n}`)가 목록에 그려진 stash 와 같은지 확인하고(다른 곳에서 stash 를 넣고 빼 번호가 밀린 경우), 다르면 목록을 다시 불러오고 멈춤. 이름을 바꿔 stage 한 파일은 파일 메뉴에서 따로 stash 할 수 없음(옛 이름의 삭제가 stage 된 채 남아 꺼낼 때 충돌).
- 상단 바 (SourceTree 툴바 기준, 높이 64px): 큰 아이콘 위에 이름, 개수는 오른쪽 위 배지, 원격 작업 중에는 아이콘 자리에 스피너와 "fetch 중"
  - 묶음: fetch, pull, push | 변경, 스태시 | 브랜치, 병합, 태그, reflog, 폐기 | 무시 목록, 저장소 설정, 탐색기, 터미널
  - 아이콘: `src/ui/icons.tsx` 인라인 SVG (16 격자, currentColor)
  - 브랜치 창: 새 브랜치(작업 사본 부모 / 명시된 커밋 — 그래프 선택 커밋 자동 채움, 새 브랜치 체크아웃), 브랜치 삭제(로컬, 원격 다중 선택, 강제 삭제, 현재 브랜치 제외. 추적하던 원격 branch 가 서버에서 지워진 로컬 branch 에는 "원격 삭제됨" 표시가 붙고, 그런 branch 가 있으면 목록 위의 버튼으로 한 번에 고름)
  - 병합: 로컬, 원격 브랜치를 현재 브랜치로, `--no-ff` 선택, commit 하나로 합쳐 가져오기(`--squash`: merge commit 없이 가져올 branch 의 변경 전체를 stage 만 함. 직접 commit 하면 commit 하나가 됨. git 이 준비해 둔 메시지(가져온 commit 들의 목록, `.git/SQUASH_MSG`)를 빈 commit 메시지 칸에 채워 줌(stage 된 변경이 있을 때만. 합쳐 가져온 변경을 폐기해도 git 은 이 파일을 남겨 둠). `--no-ff` 와 함께 쓸 수 없어 켜면 그 체크가 잠김. 합쳐 가져오다 충돌하면 취소는 `reset --merge`), 충돌 시 병합 취소(`merge --abort`) 버튼
  - 태그: HEAD 또는 명시된 커밋, 메시지 입력 시 주석 태그, 만든 뒤 원격에 push 선택(등록된 첫 원격. 원격이 없으면 이 선택이 나오지 않음)
  - reflog(`ReflogDialog`, 심플 화면은 더 보기 메뉴): HEAD 가 거쳐 온 기록을 최근 300개까지 보여 줌(`git log -g --date=unix`). 줄마다 번호(`HEAD@{n}` 의 n), 한 일(`reset: moving to …`, `commit (amend): …` 등), 그때, 짧은 해시. reset, rebase, amend 로 branch 에서 빠진 commit 도 여기에 남아 있어, 줄을 고르고 "여기에서 새 branch…" 를 누르면 그 commit 에서 새 branch 창이 열려 되살릴 수 있음. SHA 복사, 히스토리에서 보기(지금 불려 온 commit 일 때만)
  - 폐기: 변경 파일 선택 → HEAD 상태로 되돌림. 추적 안 된 파일, 스테이징된 새 파일은 디스크에서 삭제(표시, 확인)
  - 무시 목록: 무시 파일을 앱 안에서 고치고 저장 (`IgnoreDialog`). 넣고 뺀 것은 저장을 눌러야 파일에 씀. 규칙 줄은 × 나 우클릭 메뉴(목록에서 제거, 추적 중지)로 빼고, 아래 후보 줄은 + 나 우클릭 메뉴(이 항목, 폴더 전체, 같은 확장자)로 넣음
  - 모달 창 공통(`Dialog`): 오른쪽 위 ✕, Esc, 바깥 클릭으로 닫음. 제목과 버튼 줄은 늘 보이고 가운데 내용만 줄어들거나 스크롤해서 심플 화면의 기본 창(960x515)에서도 버튼이 잘리지 않음
  - 버튼(`src/ui/Button.tsx`): 누르는 순간 어두워짐(`enabled:active:brightness-85`). 시작 화면의 clone 은 입력 칸을 펼치는 토글이라 펼쳐져 있으면 채운 모양(`aria-pressed`)
  - 우클릭 메뉴가 있는 목록: 커밋, 브랜치, 변경 파일(두 화면), 무시 목록의 규칙과 후보, stash 목록(두 화면). 줄에 붙은 버튼과 같은 동작을 메뉴로도 냄 (`useMenu`)
    - 고칠 파일 선택: 맨 위 `.gitignore`, 하위 폴더의 `.gitignore`, 나만 무시(`.git/info/exclude`, 커밋되지 않음)
    - 위 목록(무시 규칙): 줄마다 × 로 빼기, 지금 걸리는 파일과 폴더 수(0개는 흐리게, 새로 넣은 줄은 저장 뒤 계산), 추적 중인 파일이 걸리면 "추적 중 n개" 와 추적 중지 버튼
    - 아래 목록(아직 무시하지 않은 새 파일과 폴더, git 의 추적 안 된 항목): + 로 그 항목 넣기, 옆 버튼으로 폴더 전체 또는 같은 확장자 전체 넣기. 두 목록은 같은 줄끼리 짝으로 읽히지 않게 위아래로 둠
    - 넣기 줄: 직접 입력, 파일 고르기, 폴더 고르기(Windows 선택 창, 무시 파일의 폴더 밖 경로는 거부), 기본 묶음(Node, Rust, Python, Visual Studio 등, 없는 줄만 붙임)
    - 글로 편집: 같은 내용을 글 상자로 (주석, 줄 순서 고치기)
    - 경로 시험: 경로를 적으면 무시되는지와 어느 파일 몇 번째 줄 때문인지 (`git check-ignore -v`, 저장한 내용 기준)
    - 줄 끝(CRLF)과 BOM 은 원래 파일대로, UTF-8 이 아닌 파일은 고치지 않고 편집기로 열기만, 창을 연 뒤 바깥에서 바뀐 파일은 덮어쓰지 않음
  - 저장소 설정: 탭 세 개
    - 원격: 목록, 추가, 주소 변경, 제거
    - 사용자 정보: 이 저장소만의 커밋 작성자(이름, 이메일). "전역 사용자 설정 사용"을 켜면 저장소 값을 지우고 전역 값을 따름
    - 고급: 원격 상태 자동 확인(자동 fetch, 5, 10, 30분마다, 모든 저장소에 같은 값으로 `ga.autofetch` 에 저장, 기본은 꺼짐, 인증 입력 창은 띄우지 않고 실패는 조용히 넘김), 설정 파일(`.git/config`) 열기
  - 탐색기, 터미널: 저장소 폴더 열기 (터미널은 Windows Terminal, 없으면 cmd)
- 실시간 반영: 저장소 파일 감시(.git, 작업 폴더), 바깥에서 한 커밋, push, pull, 브랜치 전환, 스테이징, 파일 수정 자동 반영, 창 포커스 시 새로고침. 새로고침 버튼은 감시 시작에 실패했을 때만 표시. F5 와 Ctrl+R 은 저장소 새로고침과 감시 다시 시작(열어 둔 저장소 폴더를 바깥에서 지웠다 다시 만들면 감시가 끊기므로. 웹뷰가 화면을 통째로 다시 불러와 쓰던 commit 메시지가 사라지는 것을 막음). Ctrl+P(인쇄 창)와 F7(캐럿 브라우징)은 끔
  - git 폴더가 작업 폴더 밖에 있는 저장소도 감시: linked worktree 는 본 저장소의 git 폴더(바깥에서 만든 branch, tag 가 거기에 적힘, 다른 worktree 의 폴더는 무시), submodule 은 `gitdir: ../.git/modules/…` 가 가리키는 폴더
  - 감시에서 빼는 것: `.git` 의 `objects`, `logs`, `hooks`, `info`, `*.lock`, 작업 폴더의 `node_modules`, 그리고 `fsmonitor--daemon`(git 의 내장 fsmonitor 를 켠 저장소는 status, diff 마다 그 안에 파일이 생겼다 지워져, 변경으로 보면 새로고침이 끝없이 돎)
- 탐색기 창에 붙기(`src-tauri/src/dock.rs`): Bonsai 창을 끌어 탐색기 폴더 창 위나 바로 옆에 놓으면 그 창의 가까운 변에 붙음. 끄는 동안 붙을 자리를 미리 보여 줌
  - 좌우에 붙으면 세로 패널(탐색기 창과 같은 높이), 위아래에 붙으면 가로 띠(같은 너비, 목록이나 창이 열려 있는 동안은 키움)
  - 붙어 있는 동안 탐색기 창을 따라 움직임(자리, 크기, 최소화, 앞뒤 순서). Bonsai 창을 끌어 다른 곳에 놓으면 떨어져 원래 크기로 돌아감
  - 탐색기 창이 git 저장소 안의 폴더를 보고 있으면 그 저장소를 엶. 붙은 뒤 탐색기에서 다른 저장소의 폴더로 옮겨도 따라 엶. 단, Bonsai 에 창(확인, 입력)이 떠 있는 동안에는 따라 열지 않음(확인을 기다리는 동작이 다른 저장소에 적용되지 않게). 그 뒤 탐색기가 그 저장소 안에서 폴더를 옮기면 그때 엶
- 인증 입력 창(`src-tauri/src/askpass.rs`, `AskpassDialog`): ssh 가 키 passphrase 나 처음 보는 서버 확인을 물을 때, git 이 HTTPS 사용자 이름과 비밀번호를 물을 때 앱 안의 창으로 받음(git 실행 때 `SSH_ASKPASS` 에 bonsai.exe 자신을 넣고, 그렇게 실행된 쪽이 켜져 있는 앱에 127.0.0.1 로 질문을 넘김). 사용자가 정해 둔 `SSH_ASKPASS` 가 있으면 그대로 둠
  - 다른 창(branch 삭제, tag push 처럼 창을 연 채 도는 작업) 위에 뜸. clone 은 저장소 열기 창에서 하므로 그 창에도 뜨고, 한쪽에서 답하면 다른 쪽 것은 닫힘
  - 자동 fetch 는 묻지 않고 바로 실패
- SSH 키 등록 창(`SshKeyDialog`, `src-tauri/src/sshkey.rs`): 이 PC 의 공개 키(`~/.ssh/*.pub`)를 골라 복사하고 서버의 키 등록 페이지를 엶(https 주소만). `id_ed25519` 가 없으면 새로 만듦(있으면 덮어쓰지 않음). 인증 실패 오류 창과 설정 메뉴에서 엶
  - GitHub, gitlab.com 로그인으로 바로 등록(`keylogin.rs`, 브라우저에서 코드 승인, 토큰은 한 번 쓰고 버림)은 앱 ID 를 넣은 빌드에서만 버튼이 보임. 지금은 앱 ID 가 비어 있어 보이지 않음
- 작성자 전환(`AuthorMenu`, 제목 표시줄): commit 에 실제로 쓰이는 작성자를 보이고, 누르면 등록해 둔 작성자 중에서 고름. 작성자를 고르면 그 작성자의 저장소만 탭과 최근 목록에 보이고, 전역 설정 작성자를 고르면 모두 보임
  - 줄의 폴더 버튼: 지금 연 저장소의 작성자를 그 줄의 작성자로 정함(전역 설정 줄이면 저장소 값을 지워 전역 설정을 따름)
  - 추가(전역 설정으로 쓸지 고름), 수정(전역 설정과, 그 작성자를 쓰는 저장소의 git 설정까지 바꿈), 삭제(그 작성자를 쓰는 저장소는 전역 설정을 따르게 됨). 닿는 범위는 Bonsai 가 아는 저장소(열어 둔 것, 최근 것). 이름이나 이메일 하나만 저장소에 둔 저장소도 실제로 쓰이는 짝으로 찾아 함께 바꿈
- 현재 브랜치 표시: 그래프 HEAD 잔물결, 사이드바 숨쉬는 점, 브랜치 전환 시 강조, 자동 스크롤, 동작 줄이기 설정 존중
- 화면: 커스텀 타이틀바, 다크 모드(타이틀바 ⚙ 설정, 첫 실행은 Windows 테마)
- 배경: ⚙ 설정의 "이미지" 버튼으로 이미지 파일(PNG, JPEG, GIF, WebP)을 골라 히스토리 영역 뒤에 깔기 (두 화면 공통, 글자가 읽히게 테마 바탕색을 덮음), 오른쪽의 초기화 아이콘(배경이 있을 때만 보임)으로 지움. 덮는 정도는 그 아래 "투명도" 슬라이더로 0~100% 조절(0 이면 그림 그대로, 100 이면 안 보임, 기본 20, `localStorage` 의 `ga-bg-dim`). 글자색 자동 전환: 그림에 바탕색을 투명도만큼 덮은 결과의 평균 밝기를 재서(16x16 캔버스, GIF 는 첫 장면), 밝으면 히스토리 영역만 라이트 테마 색(어두운 글자), 어두우면 다크 테마 색을 씀(`data-bg-tone`, 판정은 `src/tone.ts`). 그림, 투명도, 테마가 바뀔 때마다 다시 판정하고, 그림 위의 ref 알약은 불투명 바탕으로 그림. 그래프 선 색은 바탕 평균색의 색상 둘레 ±50도를 빼고 남은 범위에 배치해 바탕과 겹치지 않게 함(`tone.ts` 의 `laneArc`, `--lane-h0` 과 `--lane-k`, 바탕이 무채색에 가까우면 원래 배치). 히스토리 줄의 호버 띠는 그 자리 글자색의 14% 반투명이라 밝은 바탕에서는 어둡게, 어두운 바탕에서는 밝게 보임(배경 그림이 없을 때도 같음). 고른 파일은 앱 설정 폴더에 `background.gif` 로 복사해 둠(최대 20MB, 파일 머리의 서명으로 형식 확인, 저장 이름은 형식과 상관없이 `background.gif`)
- 섬 지도: ⚙ 설정의 "섬 지도" 스위치로 가운데를 히스토리(기본, 꺼짐)와 섬 지도(켜짐) 중에 고름 (두 화면 공통, `ga.center` 에 `history`, `island` 로 저장, 고른 적이 없거나 예전에 고른 폴더 지도(`folder`)면 히스토리). 바꾸면 열린 창의 가운데가 바로 바뀜
- 언어: 한국어, English, 日本語, 中文 (⚙ 설정의 언어 버튼을 눌러 목록에서 선택, 고른 적이 없으면 영어, `ga.lang` 저장). 바꾸면 앱을 다시 그리고 열린 저장소는 그대로 다시 열림
  - git 용어는 모든 언어에서 영어 그대로: commit, stash, branch, merge, tag, checkout, rebase, clone, stage, unstage, fetch, pull, push (stash 의 apply 와 drop 버튼만 사용자 지시로 "적용", "제거". 한국어 원문에도 영어로 적고, 일본어와 중국어 번역에도 옮기지 않음). 이 문서의 기능 설명은 예전 한국어 표기가 섞여 있음
  - 화면 문구 전부와 Rust 쪽 오류 문장까지 번역(오류 창의 제목 포함, 저장소 열기 창의 안내 줄 포함). git 자체 출력(예: `! [rejected]`)은 git 원문 그대로
- 원격 작업 진행 표시(fetch, pull, push, 우클릭 Fetch, 푸시): 누른 버튼에 스피너 + 다른 원격 버튼 잠금, 상단 바 아래 진행 줄, 오른쪽 아래 알림(진행 → ✓ 완료)
- 오류: 상태줄 대신 모달(확인으로 닫기), 줄바꿈 유지 원문, 복사, 자주 나는 오류(로컬 변경 겹침, push 거부, 갈라진 브랜치, 충돌, 인증, 연결, 다른 git 작업의 잠금(index.lock), 폴더 소유자 다름(safe.directory), 공통 조상 없는 merge, 긴 경로, 다른 프로그램이 쓰는 파일, 없는 원격 저장소, commit 이 없는 저장소에서 못 하는 작업)는 할 일 안내
- 웹뷰 기본 우클릭 메뉴(뒤로, 새로 고침, 인쇄) 끔. 입력칸, 텍스트 선택 중에는 복사, 붙여넣기용으로 유지

## 실행
```
yarn install
yarn tauri dev
```
배포 빌드: `yarn tauri build` (업데이트 서명 때문에 환경 변수 `TAURI_SIGNING_PRIVATE_KEY` 에 개인키 내용이 있어야 함. 키는 레포 밖 `%USERPROFILE%\.tauri\bonsai-updater.key`)

## 배포와 자동 업데이트
- 소스는 비공개 `Bogoomi010/bonsai`, 설치 파일은 공개 `Bogoomi010/bonsai-releases` 의 Releases
- 내보내기: `tauri.conf.json`, `package.json`, `Cargo.toml` 의 version 을 올리고 패치 노트 `release-notes/v버전.md`(개선, 버그 수정만 짧게)를 써서 커밋, 같은 버전의 태그(`v0.1.1`)를 push 하면 `.github/workflows/release.yml` 이 빌드해서 bonsai-releases 에 릴리스와 `latest.json` 을 올림
- 앱은 켤 때와 창에 다시 들어올 때(5분에 한 번까지) `releases/latest/download/latest.json` 을 보고, 새 버전이면 뒤에서 받아 둔 뒤 제목줄에 녹색 다운로드 버튼을 띄움. 누르면 설치하고 다시 켬 (`TitleBar.tsx`, 개발 빌드는 확인 안 함)
- 설치 위치는 사용자 폴더(`currentUser`)라 업데이트에 관리자 권한 창이 뜨지 않음. 업데이트로 설치될 때(`/UPDATE`)는 화면 설정을 초기화하지 않음
- 업데이트 서명 개인키를 잃으면 이미 깔린 앱은 다음 업데이트를 받지 못함

## 구조
| 위치 | 내용 |
|---|---|
| `src-tauri/src/lib.rs` | Rust 명령: `git`(허용 목록), `read_repo_file`, `line_counts`, `repo_root`, `git_clone`, `watch_repo`/`unwatch_repo`(파일 감시, `repo-changed` 이벤트), `open_folder`, `open_terminal`, `open_path`, `reveal_path`, `add_gitignore`, `read_gitignore`/`write_gitignore`(무시 목록 창, 무시 파일 여러 개), `ignore_hits`(패턴 줄마다 걸리는 항목), `repo_identity`/`set_repo_identity`(저장소별 커밋 작성자), `auto_fetch`, `read_repo_bytes`, `git_blob`(미리보기용 바이트, ArrayBuffer 로 전달), `ui_mode`/`set_ui_mode`(화면 종류 읽기, 저장과 창 크기 맞춤), `background`/`set_background`(배경 그림 읽기, 저장과 지우기), `stage_lines`/`discard_lines`(고른 줄만 stage, unstage, 폐기), `resolve_conflict`(충돌 구간을 고른 쪽으로 고쳐 쓰기), `repo_state`(멈춘 작업 판정), `delete_files` |
| `src-tauri/src/spread.rs` | Rust 명령: `same_change`(같은 변경을 담은 commit 찾기), `branch_gap`(두 branch 의 차이), `port_commit`(commit 을 여러 branch 에 옮기거나, 옮기면 어떻게 되는지 알아봄) |
| `src/spread.ts` | branch 목록 만들기, branch 마다 변경이 든 정도 판정, 같은 내용끼리 묶기, 몇 개씩 함께 실행 |
| `src/lib/uiMode.ts` | 화면 종류의 현재 값과 구독 (타이틀바 토글과 `main.tsx` 가 씀) |
| `src/lib/background.ts` | 배경 그림 읽어 적용하기, 바꾸기 (깔리는 자리는 `styles.css` 의 `.ga-bg`) |
| `src/tree.ts` | 이름을 `/` 기준 폴더 트리로 묶기(자연 정렬, 폴더별 개수) |
| `src/lib/repos.ts` | 저장소 탭, 최근 저장소 저장(localStorage), 이름, 경로 보조 |
| `src/graph.ts` | 로그 파싱, 레인 배치, 조상, 자손 계산 |
| `src/islands.ts` | 섬 지도 계산: 육각 칸 좌표, 섬 나누기(첫 부모 줄기), 섬 모양과 칸 배치, push 여부, 같은 변경, merge 선, 섬 이름 자리 |
| `src/sort.ts`, `src/search.ts`, `src/track.ts` | 파일 정렬, 커밋 검색, 원격 대비 push/pull 수 해석 |
| `src/push.ts` | push 대상 → `git push` 인자(tag 와 이름이 같은 branch 는 `refs/heads/` 로 적음), 브랜치 이름 검사 |
| `src/i18n.ts`, `src/i18nCore.ts` | 다국어: `t('한국어 원문', { 자리 })` 가 키 겸 기본 문구, `tc('맥락', 원문)` 은 같은 한국어가 뜻이 둘일 때, `tx()` 는 Rust 오류 문장 번역 |
| `src/locales/*.ts` | 영어, 일본어, 중국어 번역 (화면 묶음별 파일, `rust.ts` 는 Rust 오류 문장). 새 문구는 `t()` 로 감싸고 여기에 3개 언어 추가 |
| `src/theme.css` | 디자인 토큰, 다크 모드 재정의 |
| `src/App.tsx` | 앱 상태, git 호출 흐름 |
| `src/components/` | 타이틀바, 상단 바(저장소 선택), 시작 화면, 브랜치 지도, 그래프, 섬 지도(`IslandMap`, 확대와 옮기기, 옆 패널 포함), 상세, 변경사항, diff, 스태시, push, 브랜치, 병합/태그/폐기/pull/새 worktree 창(`OpsDialogs`), blame 창(`BlameModal`), 비교 창(`CompareModal`), 충돌 해결 창(`ConflictModal`), reflog 창(`ReflogDialog`), 무시 목록 창(`IgnoreDialog`), 저장소 설정 창(`RepoSettings`), 심플 화면의 위아래 테두리(`SimpleFrame`) |
| `src/ui/` | 공용 부품: Button, Badge, Segmented, Sheet, Dialog(모달, 선택 카드, 한 줄 입력), ContextMenu, Switch, 아이콘 |
| `src/lib/` | git 호출 래퍼, 상태 파싱, 테마, 검색 훅 |

## 자체 검사
그래프, 정렬, 검색 순수 로직 검사. 로직 수정 뒤 실행.
```
node src/graph.check.ts
node src/sort.check.ts
node src/search.check.ts
node src/track.check.ts
node src/tree.check.ts
node src/push.check.ts
node src/spread.check.ts # branch 마다 변경이 든 정도 판정, 같은 내용끼리 묶기
node src/tone.check.ts   # 배경 그림 위 글자색 톤 판정
node src/i18n.check.ts   # 번역 누락, {자리} 불일치, 파일끼리 다른 번역, t() 밖에 남은 한국어 (일부러 둔 줄은 // i18n-ok), 번역 없는 Rust 오류 문장
node src/split.check.ts  # 나란히 보기 줄 짝짓기, 줄 안의 바뀐 부분, 상태, blame, 충돌 구간, reflog, worktree 목록 파싱
node src/islands.check.ts # 섬 지도의 섬 나누기, 섬 모양과 칸 배치, push 여부, 같은 변경, merge 선, 섬 이름 자리
```

## 안전장치
- 화면의 콘텐츠 보안 정책(CSP, `tauri.conf.json`): 스크립트와 스타일은 앱에 든 파일만, 그림과 미리보기는 앱 파일과 `blob:`(Rust 가 읽어 준 내용)만, 바깥 서버 연결 없음. 화면에 끼어든 스크립트나 바깥 자원은 실행되거나 불려 오지 않음
- 클론 주소 검사: `ext::`, `fd::` 전송 방식, `-` 로 시작하는 주소 거부
- git 호출은 비차단: 클론, fetch 중에도 화면 응답
- Rust `git` 명령: 서브커맨드 허용 목록만 실행, `-c`, `reset --hard` 거부, 빈 저장소 경로 거부
  - 명령을 실행하는 옵션(`--upload-pack`, `--receive-pack`, `--exec`, `--config`)과 저장소 밖 파일을 쓰고 읽는 옵션(`--output`, `diff --no-index`, `--file`, `-F`, `--template`, `--contents`, `--pathspec-from-file`) 거부. git 은 긴 옵션을 앞부분만 써도 받으므로(`--exe`) 줄여 쓴 것도 함께 거부. `--` 뒤의 인자도 똑같이 검사(git 은 `pull -- --upload-pack=…` 처럼 `--` 뒤를 다시 옵션으로 읽는 경우가 있음). `diff` 에 절대 경로나 `..` 이 든 경로를 주는 것도 거부(저장소 밖 파일 둘을 주면 `--no-index` 처럼 동작해 그 내용을 보여 줌)
  - 넘긴 경로는 패턴이 아니라 글자 그대로 봄(`--` 뒤에 경로를 넘기는 호출에 `GIT_LITERAL_PATHSPECS=1`): 이름에 `[ ]`, `*`, `?` 가 든 파일을 폐기, stage 할 때 비슷한 이름의 다른 파일이 함께 걸리지 않음
  - 출력 형식을 바꾸는 사용자 git 설정은 호출마다 고정: `log.showSignature`(서명 확인 줄이 commit 목록에 섞임), `log.decorate`(`full` 이면 branch, tag 이름이 `refs/heads/…` 로 나옴), `column.ui`(`always` 면 tag 목록이 한 줄로 묶여 나옴), `color.ui`, `color.diff`(`always` 면 색 코드가 섞여 변경 내용이 비어 보임), `diff.noprefix`, `diff.mnemonicPrefix`, `diff.context`, `diff.interHunkContext`(줄 단위 stage 의 패치가 어긋남). 외부 diff 도구(`diff.external`, 예: difftastic)는 `git diff` 호출마다 `--no-ext-diff` 로 끔
  - `safe.bareRepository=explicit`: 받아 온 저장소 안에 들어 있는 bare 저장소 폴더는 저장소로 다루지 않음
  - 경로가 아주 많은 호출(수백 개 파일을 한 번에 stage, 폐기 등)은 명령줄 한도를 넘지 않게 경로를 표준 입력으로 넘김. 아주 긴 commit 메시지(`merge --squash` 뒤 git 이 준비한 commit 목록 등)도 표준 입력으로 넘김
  - `remote`: 목록, `add`, `set-url`, `remove` 만, 주소는 클론과 같은 검사
  - `clean`: `clean -f -- <파일>` 만 (폴더, 무시 파일 일괄 삭제 금지)
  - `rm`: `rm --cached -- <파일>` 만 (작업 폴더 파일 삭제 금지)
  - `worktree`: `list --porcelain`, `add <폴더> <branch>`, `remove [--force] <폴더>`, `prune` 만
  - `ls-files`, `check-ignore`: 읽기 전용 (무시 목록 창이 씀)
  - `config` 는 허용 목록에 없음. 커밋 작성자는 `user.name`, `user.email` 두 키만 다루는 전용 명령으로 읽고 씀
- 파일 열기, 탐색기, .gitignore 명령: 저장소 밖 경로 거부(`..`, 절대 경로, `C:x` 같은 드라이브 상대 경로), 실행 파일(.exe, .bat, .cmd, .ps1, .py, .jar, .url 등. 이름 끝에 점이나 공백을 붙인 것 포함)은 '열기'로 실행하지 않음, 파일 삭제와 충돌 해결은 `.git` 폴더 안을 건드리지 않음(`.git.`, `GIT~1` 같은 다른 표기 포함), 무시 패턴은 한 줄만(줄바꿈과 `..` 거부, 중복 줄은 추가 안 함)
  - `rebase`: 대화형(`-i`), 명령 실행(`-x`) 거부. `GIT_MERGE_AUTOEDIT=no` 로 병합 메시지 편집기 안 띄움
- 파일 읽기: 저장소 밖 경로(`..`, 절대 경로) 거부
- 모든 git 호출에 `GIT_OPTIONAL_LOCKS=0`: 읽기 명령이 `.git/index` 를 다시 쓰지 않아 감시(`watch_repo`) 무한 반복 방지
- push, pull: 확인 창 뒤 실행, 강제 push(`--force`) 버튼 없음. 도는 동안 진행 알림(clone 은 clone 버튼 옆)의 "취소"로 그만둘 수 있음: 서버가 답하지 않아 멈춰 있을 때 앱을 끄지 않아도 됨(`net_cancel`: git 과 딸린 ssh, git-remote-https 프로세스를 끝냄. 취소한 clone 은 받다 만 폴더를 지움. 창을 연 채 도는 원격 branch 삭제, tag push 에는 없음). 저장된 자격 증명을 먼저 쓰고, git 이나 ssh 가 물으면 앱 안의 인증 입력 창으로 받음(값은 저장하지 않음). 자동 fetch 를 기다리는 사이 저장소를 바꾸면 확인해 둔 명령은 실행하지 않음
- 되돌리기 어려운 동작(브랜치, 원격 브랜치 삭제, 폐기, 재배치, 원격 제거, 스태시 삭제): 대상과 명령을 보여 주는 확인 창 뒤 실행

## 남은 작업
- `src/graph.ts` `pickOwnerRef`: 같은 커밋에 ref가 여러 개일 때 레인 이름 우선순위 (`TODO(human)`)

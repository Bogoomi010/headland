# 실제 앱 시험 규칙

## 시험은 VM 에서

- 실제 앱 시험(앱 창 띄우기, 마우스로 끌기, 탐색기 창 열기, 화면 찍기)은 Hyper-V VM `bonsai-test` 안에서 한다. 사용자 PC 의 화면, 마우스, 창은 쓰지 않는다.
- 사용자가 설치한 앱(`%LOCALAPPDATA%\Headland\headland.exe`)과 그 설정, 사용자의 다른 VM 은 건드리지 않는다. 사용자가 시험을 직접 부탁한 경우만 예외다.
- 사용자가 `yarn tauri dev` 로 띄워 둔 앱이 `target\debug` 를 잠그므로, 시험 빌드는 `CARGO_TARGET_DIR` 를 임시 폴더로 둔다.
- 단위 검사(`yarn tsc --noEmit`, `node src/*.check.ts`, `cargo test`)는 호스트에서 그대로 돌린다.

## VM

- Windows 11 Enterprise 평가판(한국어), 화면 1920x1080, 계정 `tester`(자동 로그인). 파일은 `D:\VM\bonsai-test`, 계정 암호는 그 폴더의 `guest-password.txt` 에 있고 레포에 넣지 않는다.
- 게스트의 `C:\ga` 가 시험 폴더다: `python\`(Python), `win.py`(창과 마우스 도우미). Git for Windows 가 깔려 있다.
- 검사점 `clean` 이 깨끗한 상태다. 시험은 늘 여기로 되돌린 뒤 시작하므로 게스트에 남긴 것은 다음 시험에 없다. 게스트에 계속 둘 것이 생기면 넣은 뒤 `clean` 을 다시 찍는다.
- 검사점 `clean` 은 CPU 6개, 메모리 8GB 이고, 게스트의 Windows Update, Edge 업데이트, 색인(WSearch), SysMain, 예약 작업(Defender 예약 검사, 조각 모음, 디스크 정리, NGEN, 호환성 검사)과 자동 유지 관리를 꺼 둔 상태다. `C:\ga`, Git 폴더, `git.exe`, `bonsai.exe`(앱의 옛 이름), `msedgewebview2.exe`, `python.exe` 는 Defender 검사에서 뺐다. 켜 두면 디스크가 밀려 프로세스 하나 띄우는 데 몇 분씩 걸려 앱이 멈춘 것처럼 보이기 때문이다. `vm.ps1 up` 도 켠 뒤 업데이트 서비스를 한 번 더 멈춘다.
- 이전 검사점은 `clean-old` 로 남아 있다 (CPU 4개, 메모리 6GB, 위 설정 없음). `clean` 이 잘못되면 `clean-old` 로 되돌려 다시 찍는다.
- 파일이 HDD(`D:`)에 있어 `vm.ps1 up` 이 몇 분 걸린다.
- 평가판은 설치 90일 뒤(2027-03-10 무렵) 만료된다. 만료되면 VM 을 지우고 `tools\vm\setup.ps1` 로 다시 만든다 (준비물은 그 파일 머리말).

## 시험 순서

`tools\vm\vm.ps1` 로 VM 을 다룬다 (명령 목록은 그 파일 머리말).

1. 빌드: `CARGO_TARGET_DIR`(임시) 를 두고 `yarn tauri build --debug --no-bundle`. 화면이 exe 안에 들어가므로 dev 서버 없이 `<임시>\debug\headland.exe` 하나로 돈다.
2. `vm.ps1 up`: `clean` 으로 되돌려 켜고 게스트 IP 를 돌려준다.
3. `vm.ps1 push <exe>` 로 exe 를 넣는다. 시험 저장소는 `vm.ps1 ps` 로 `C:\ga` 아래에 새로 `git init` 해서 쓴다.
4. 앱 띄우기: `vm.ps1 run 'set "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222" && headland.exe' -NoWait`
5. 조작
   - 화면 안(DOM): 호스트에서 `CDP_HOST=<게스트 IP>:9223 node tools/vm/cdp.mjs '<식>'`. 저장소 열기 창은 `CDP_WIN=opener`. 붙을 자리 미리 보기 창은 Rust 가 직접 그려(`dock/ghost.rs`) DOM 이 없으므로 화면 캡처로 봅니다.
   - 창과 마우스: `vm.ps1 run 'python\python.exe win.py <명령>'` (명령 목록은 `tools\vm\win.py` 머리말).
   - 화면 찍기: `vm.ps1 shot <png>`.
6. 끝나면 `vm.ps1 down`.

## 앱 다루기

- 저장소는 앱의 정식 입구로 연다: `window.__TAURI__.event.emitTo('main', 'opener-open', 경로)`. localStorage 를 직접 바꾸면 앱이 닫힐 때 자기 상태로 덮어쓴다.
- 강제 종료하면 시험 창의 localStorage 가 저장되지 않는다. 닫을 때는 `getCurrentWindow().close()` 를 쓴다 (창이 닫히며 연결이 끊겨 `cdp.mjs` 는 TIMEOUT 으로 끝난다).
- `up` 직후의 첫 실행은 웹뷰가 뜨는 데 1~3분 걸린다. 그동안 창은 비어 있고 페이지는 `about:blank` 이다. 죽은 것이 아니니 기다린다.
- 앱을 다시 띄우기 전에 이전 `headland.exe` 와 그 웹뷰(`msedgewebview2.exe` 중 명령줄에 `com.bogoomi010.gitassist` 가 든 것)가 끝났는지 본다. 웹뷰 옵션(`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`)이 다른 인스턴스가 겹치면 새 앱이 `failed to create webview ... 0x8007139F` 로 바로 죽는다 (이벤트 로그에는 0xc0000409).
- `vm.ps1 run` 은 콘솔 창 없이 돌린다. 콘솔 창이 뜨면 시험하는 창을 가리고 포커스를 가져가 마우스 시험이 빗나간다.

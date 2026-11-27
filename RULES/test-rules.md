# 실제 앱 시험 규칙

## 사용자 앱과 분리

- 사용자가 설치한 앱(`%LOCALAPPDATA%\Bonsai\bonsai.exe`)과 그 설정은 건드리지 않는다. 사용자가 시험을 직접 부탁한 경우만 예외다.
- 시험용 프로세스를 끌 때는 실행 파일 경로에 `ga_e2e_target` 이 들어간 것만 끈다.
- 사용자가 `yarn tauri dev` 로 띄워 둔 앱이 `target\debug` 를 잠그므로, 시험 빌드는 `CARGO_TARGET_DIR` 를 임시 폴더로 둔다.

## dev 창 시험 (CDP)

- `CARGO_TARGET_DIR`(임시), `WEBVIEW2_USER_DATA_FOLDER`(임시, 사용자 localStorage 와 분리), `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` 로 아래처럼 띄운 뒤 node 내장 WebSocket 으로 CDP 에 붙는다.
  `yarn tauri dev --config '{"build":{"devUrl":"http://localhost:1430","beforeDevCommand":"yarn vite --port 1430 --strictPort"}}'`
- 시험 저장소는 임시 폴더에 새로 `git init` 해서 쓴다.
- 저장소는 앱의 정식 입구로 연다: `window.__TAURI__.event.emitTo('main', 'opener-open', 경로)`. localStorage 를 직접 바꾸면 앱이 닫힐 때 자기 상태로 덮어쓴다.
- 강제 종료하면 시험 창의 localStorage 가 저장되지 않는다. 닫을 때는 `getCurrentWindow().close()` 를 쓴다.

## 누르지 않는 것

- "탐색기에서 보기", "열기", "터미널" 은 사용자 화면에 실제 창을 띄우므로 시험에서 누르지 않는다.

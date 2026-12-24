# 빌드와 릴리스 규칙

## 빌드

- 기능 수정, 검사, 실제 앱 확인이 끝나면 묻지 않고 같은 작업에서 `yarn tauri build` 까지 한다. 빌드 여부를 묻는 질문이나 버튼을 내지 않는다.
- 끝나면 산출물 경로(exe, NSIS setup.exe)와 새 코드가 들어갔는지 알린다.
- 로컬 빌드에는 업데이트 서명 키가 필요하다: `TAURI_SIGNING_PRIVATE_KEY` 에 `%USERPROFILE%\.tauri\bonsai-updater.key` 의 내용을 넣는다. 키 내용은 출력하지 않는다.
- 검사: `yarn tsc --noEmit`, `node src/*.check.ts`, `cargo test` (CARGO_TARGET_DIR 는 시험용 폴더).

## 릴리스

- 버전은 세 곳을 함께 올린다: `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` (그리고 `Cargo.lock` 의 headland 항목).
- 패치 노트 `release-notes/v<버전>.md` 를 같이 commit 한 뒤 `v<버전>` 태그를 push 하면 `.github/workflows/release.yml` 이 빌드해서 `Bogoomi010/headland-releases` 에 릴리스와 `latest.json` 을 올리고, 개발 레포 `Bogoomi010/headland` 에도 같은 패치 노트로 릴리스(노트만)를 만든다.
- 릴리스가 성공적으로 배포되면 패치 노트를 작성해서 올린다.
  - 개선한 것과 고친 버그만 짧게 쓴다 (`## 개선`, `## 버그 수정`, 해당 없는 칸은 뺀다). 배포된 적 없는 문제를 미리 막은 것은 버그 수정에 넣지 않는다.
  - 배포 뒤 두 레포의 릴리스 설명에 들어갔는지 확인하고, 빠졌으면 `gh release edit v<버전> -R Bogoomi010/headland-releases --notes-file release-notes/v<버전>.md` 로 올린다 (개발 레포는 `-R Bogoomi010/headland`, 릴리스가 없으면 `gh release create`).
- 업데이트 서명 개인키(`bonsai-updater.key`)를 잃으면 깔린 앱이 업데이트를 받지 못한다. 레포에 넣지 않는다.

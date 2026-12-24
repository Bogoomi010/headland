# Headland 작업 규칙

작업 규칙의 진입점입니다. 규칙 본문은 이 파일에 쓰지 않고 `RULES/` 아래 문서에 둡니다.

## 확인 순서

작업 전 1번은 늘 확인하고, 2번은 작업 유형에 맞는 것을 확인합니다.

1. `RULES/common-work-rules.md`: 프로젝트 작업 간 공통 규칙 (만들 범위, 파일과 글, git)
2. 작업 유형별
   - 화면 문구, 번역: `RULES/ui-text-rules.md`
   - 빌드, 버전, 릴리스, 패치 노트: `RULES/build-release-rules.md`
   - 실제 앱 시험(Hyper-V VM): `RULES/test-rules.md`

`RULES/` 에 규칙 문서를 추가하거나 지우면 이 목록도 같은 작업에서 고칩니다.

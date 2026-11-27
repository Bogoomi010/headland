# 화면 문구와 번역 규칙

## git 용어

- git 용어는 모든 언어(한국어, 영어, 일본어, 중국어)에서 영어 그대로 쓴다: commit, stash, branch, merge, tag, checkout, rebase, clone, stage, unstage, fetch, pull, push, pop, apply, drop.
  - "커밋", "브랜치", "병합", "コミット", "提交" 같은 표기나 번역을 쓰지 않는다.
  - 한국어 문장 안에서는 조사만 붙인다 ("commit할", "branch를"). 영어 번역은 문장에 맞게 대문자를 써도 된다.
  - 저장소, 원격, 변경, 추적 같은 일반 말은 각 언어로 둔다.
- 예외: stash 목록의 버튼은 "적용"(`stash apply`), "제거"(`stash drop`) 두 개만 둔다. pop 버튼은 없다.

## 번역

- 화면 문구는 모두 `t('한국어 원문')` 으로 감싸고, `src/locales/*.ts` 에 en, ja, zh 를 함께 넣는다.
- 같은 한국어가 뜻이 둘이면 `tc('맥락', 원문)` 을 쓴다.
- 끝나면 `node src/i18n.check.ts` 가 번역 없음 0, 자리 불일치 0 이어야 한다.
- 앱은 언어를 고른 적이 없으면 영어로 시작한다.

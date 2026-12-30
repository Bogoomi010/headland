# Headland 이름과 로고 사용 정책 (English below)

Headland 의 소스와 그림은 GPL-3.0 으로 공개합니다. 그러나 GPL-3.0 은 이름과 로고를 상표로 쓸 권리까지 주지 않습니다. GPL-3.0 제7조 (e)항에 따라 "Headland" 이름과 Headland 로고(앱 아이콘)를 상표로 쓰는 것은 아래 범위에서만 허락합니다. 이 정책은 GPL-3.0 이 코드와 그림에 주는 권리를 제한하지 않습니다.

## 허락 없이 할 수 있는 것
- Headland 를 소개, 리뷰, 비교하거나 공식 페이지를 링크하면서 이름과 로고를 쓰는 것
- 고치지 않은 공식 설치 파일을 Headland 라는 이름으로 그대로 재배포하는 것
- 고친 버전이 "Headland 를 바탕으로 만들었다"고 사실대로 밝히는 것
- 혼자 쓰거나 변경을 제안하려고 이름과 로고를 그대로 둔 채 빌드하는 것

## 먼저 허락받아야 하는 것
- 고친 버전을 Headland 나 헷갈리기 쉬운 이름, 로고로 배포하는 것
- 공식 배포판이거나 Bogoomi010 이 보증, 제휴한 것처럼 보이게 하는 것
- 이름이나 로고를 다른 제품, 서비스, 회사, 도메인, 계정의 이름으로 쓰는 것

## 고친 버전을 배포할 때 바꿀 것
- 이름: `src-tauri/tauri.conf.json` 의 `productName`, `identifier`, `publisher` 와 창 제목, 화면에 나오는 Headland 이름
- 로고: `src-tauri/icons`
- 업데이트: `src-tauri/tauri.conf.json` 의 `plugins.updater` 주소와 공개키 (그대로 두면 공식판으로 업데이트됨)

문의: https://github.com/Bogoomi010/headland-releases/issues

------------------------------------------------------------

# Headland name and logo policy

The Headland source code and artwork are released under GPL-3.0. GPL-3.0 does not give you the right to use the name and logo as trademarks. Under section 7(e) of GPL-3.0, trademark use of the name "Headland" and the Headland logo (the app icon) is allowed only as described below. This policy does not limit the rights GPL-3.0 gives you in the code and artwork.

## You may, without asking
- use the name and logo to write about, review, compare or link to Headland.
- redistribute the unmodified official installer under the name Headland.
- state truthfully that your modified version is based on Headland.
- build it with the name and logo in place for your own use or to propose a change.

## Ask first
- to distribute a modified version under the name Headland, or under a confusingly similar name or logo.
- to suggest that something is an official release, or is endorsed by or affiliated with Bogoomi010.
- to use the name or logo as the name of another product, service, company, domain or account.

## What to change when you distribute a modified version
- Name: `productName`, `identifier` and `publisher` in `src-tauri/tauri.conf.json`, the window title, and the Headland name shown in the app
- Logo: `src-tauri/icons`
- Updates: the `plugins.updater` address and public key in `src-tauri/tauri.conf.json` (if left as is, your version updates itself to the official one)

Contact: https://github.com/Bogoomi010/headland-releases/issues

If the Korean and English texts differ, the Korean text prevails.

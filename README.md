# 파일다이어트 — 사진·PDF 원클릭 줄이기·변환 도구

브라우저 안에서만 동작하는 사진·PDF 도구 프로토타입입니다.
**파일을 서버로 보내는 코드가 한 줄도 없습니다.** 서버비 0원, 회원가입 0.

- 사진 용량 줄이기(목표 100KB·200KB·500KB·1MB / 품질 직접) → 전후 비교 · 단일/ZIP 다운로드
- 이미지 포맷 변환(PNG ↔ JPG ↔ WebP) + 가로 픽셀 리사이즈
- PDF 합치기(순서 변경) · 쪽 나누기(범위 추출 / N쪽마다 → ZIP)

## 파일 구성

```
index.html           메인 페이지 (한국어 원본 · 3개 도구 + 신뢰 섹션 + 제출처별 기준 표 + FAQ)
en/index.html        영문 정적 페이지 (tools/build_en.py 로 index.html을 영문 렌더해 생성)
i18n.js              KR/EN 문자열 사전 (UI·메타·JSON-LD 문구 전체)
style.css            디자인 시스템 (청약 계산기와 같은 계열, 초록 계열 브랜드)
app.js               모든 처리 로직 (Canvas · pdf-lib · JSZip) + 언어 전환·메타 동기화. 네트워크 전송 없음
privacy.html         개인정보처리방침 (한국어) · en/privacy.html (English)
vendor/pdf-lib.min.js  PDF 합치기·나누기 (MIT, 1.17.1, 로컬 번들 — CDN 요청 없음)
vendor/jszip.min.js    ZIP 묶기 (MIT, 3.10.1, 로컬 번들)
ads.txt              google.com, pub-3132562341790872, DIRECT, f08c47fec0942fa0
robots.txt / sitemap.xml / _headers / og-image.png
tests/test_ui.py     실제 파일로 압축·변환·PDF를 돌려 결과까지 검증 (Playwright) + EN/KR·SEO 검증
tests/make_fixtures.py  테스트용 사진 3장 + PDF 2개 생성
tools/make_og.py     og-image.png 생성
tools/build_en.py    en/index.html 정적 영문 페이지 생성기
screenshots/         PC·모바일 스크린샷
```

## 다국어 (KR / EN) · 글로벌 SEO

- **언어 결정 우선순위**: ① URL 경로 `/en/`(또는 `/en/index.html`) · 쿼리 `?lang=en` / `?lang=ko` → ② `localStorage['filediet.lang']` → ③ `navigator.language`(`ko`로 시작하면 한국어, 그 외 기본 영어)
- 헤더 우측 상단 `KR / EN` 토글: 클릭 즉시 전체 UI·`<html lang>`·`<title>`·`<meta name="description">`·OG/Twitter 메타·JSON-LD가 전환되고 `localStorage`에 저장, URL도 `/en/` ↔ `/` 로 동기화
- `/en/`은 `en/index.html` 정적 페이지(서버 응답 HTML부터 영문)이고, 루트의 `?lang=en` 진입도 JS가 즉시 메타·본문을 영문화
- `hreflang` ko / en / x-default + canonical, `sitemap.xml`에 `/en/`·hreflang 반영, 영문 개인정보처리방침 `/en/privacy.html`
- `index.html`이나 `i18n.js` 문구를 고친 뒤에는 `python3 tools/build_en.py`로 `en/index.html`을 다시 생성할 것

## 처리 방식

| 기능 | 구현 | 비고 |
| --- | --- | --- |
| 사진 압축 | `createImageBitmap` → `canvas.toBlob` | 목표 용량에 맞춰 품질 이진 탐색 → 필요할 때만 해상도 축소. 축소 시 결과에 "가로 OOpx로 축소" 표시 |
| PNG 목표 압축 | PNG 재인코딩 실패 시 WebP(투명 지원)로 자동 전환 후 비교 | 전환하면 `PNG→WebP` 태그 표시 |
| 원본보다 커지는 경우 | 원본 그대로 사용 | "원본 유지" 태그. 작은 PNG 재인코딩이 커지는 문제 방지 |
| 포맷 변환 | Canvas 재인코딩, 투명 배경은 JPG 저장 시 흰색 | 원본보다 크게 늘리지 않음 |
| PDF | `pdf-lib` 로드 → `copyPages`/`save` | 암호화 PDF는 열 수 없다는 안내 |
| ZIP | `JSZip` (STORE) | 이미 압축된 사진을 다시 압축하지 않아 빠름 |

처리 중 파일은 브라우저 메모리에만 있고, 저장하지 않습니다. 브라우저 저장소에는 언어 선택(`localStorage['filediet.lang']`)만 기억합니다.

## 검증 (2026-12-20)

```bash
LD_LIBRARY_PATH=/workspace/.libs/usr/lib/x86_64-linux-gnu python3 tools/build_en.py   # 문구 변경 후 en/index.html 갱신
LD_LIBRARY_PATH=/workspace/.libs/usr/lib/x86_64-linux-gnu python3 tests/test_ui.py
```

한국어 기본 흐름(2026-12-15 기준 74개 항목) + 다국어·글로벌 SEO 검증(EN 기본·토글·localStorage/URL 우선순위·영문 압축/PDF 결과·`/en/` 정적 페이지·hreflang·sitemap·한글 잔여 0)까지 모두 통과 ✅

- 5.4MB JPG → 목표 200KB에서 202,017B(197KB, 1215×810) / 목표 100KB에서 95,774B
- 724KB PNG → 200KB에서 WebP 201,590B(1600×1200, `PNG→WebP`), 100KB에서 100,636B
- 작은 PNG(2.1KB)는 원본 유지(재인코딩 시 커지므로)
- 3장 ZIP: `photo_big_94KB.jpg`, `shot_98KB.webp`, `small.png` 모두 100KB 이하
- 포맷 변환: PNG→JPG 413×310(여권형), PNG→WebP(`RIFF…WEBP`), JPG→PNG(1600×1200)
- PDF 합치기: 2쪽+3쪽 → 5쪽, 순서를 바꾸면 첫 쪽이 `B-1`(pypdf로 내용 확인)
- PDF 나누기: `1-3` → 3쪽, `2` → 1쪽(B-2), `3-` → 1쪽(B-3), `1쪽마다` → ZIP 3개
- 업로드 요청 **0건**, 외부 요청은 광고 도메인(`pagead2.googlesyndication.com`)뿐
- 1440/768/390px 가로 넘침 없음, 콘솔 오류 0

## 배포 전에 사람이 정할 것

1. **도메인** — `https://file.1yeol.com/` 로 가정해 canonical·og:url·sitemap을 넣었습니다. 실제 주소가 다르면 `index.html`, `privacy.html`, `sitemap.xml`, `robots.txt`의 주소를 바꿔 주세요(파일 4개, 문자열 치환).
2. **애드센스 광고 단위** — 이 사이트 전용 반응형 단위 `파일다이어트 반응형 file.1yeol.com`(슬롯 `1132751591`)을 3곳(`index.html`의 `ins.adsbygoogle`)에 넣었습니다. `ads.txt`의 게시자 ID는 `pub-3132562341790872`입니다.
3. **배포** — 정적 파일만 있으므로 Cloudflare Pages/GitHub Pages 어디든 됩니다. `_headers`는 Cloudflare Pages 형식입니다.
4. Git 푸시·배포는 이번 작업 범위가 아니어서 하지 않았습니다.

## 알려진 한계

- HEIC(아이폰 기본) 원본은 브라우저가 디코딩하지 못합니다 → JPG/PNG로 바꾼 뒤 사용하도록 안내합니다.
- PDF 기능은 합치기·나누기만이며 **PDF 내부 사진을 재압축하지 않습니다**(용량이 줄지 않음). FAQ에 명시했습니다.
- 목표 용량이 너무 작으면 해상도가 크게 줄어듭니다(예: 5.4MB → 100KB는 917px). 결과에 표시됩니다.
- 아주 큰 이미지(수천만 화소)는 기기 메모리에 따라 느려질 수 있습니다.

---

배포: Cloudflare Pages · Git 자동배포(`main` 푸시 시 자동 반영, 빌드 명령 없음) · 2026-12-15 연결

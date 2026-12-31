# 파일다이어트 (file.1yeol.com) — 사진·PDF·글자·QR 무료 도구 6종

브라우저 안에서만 동작하는 6가지 도구 모음입니다.
**파일과 글을 서버로 보내는 코드가 한 줄도 없습니다.** 서버비 0원, 회원가입 0.

| 도구 | 주소 | 하는 일 |
| --- | --- | --- |
| 사진 압축 | `/image-compress/` | JPG·PNG·WebP를 목표 용량(100KB·200KB·500KB·1MB)에 맞춰 압축, 전후 비교, ZIP |
| WebP 변환 | `/webp/` | PNG·JPG → WebP, WebP → JPG·PNG 역변환, 가로 픽셀·품질 |
| PDF | `/pdf-merge/` | 합치기(순서 변경)·쪽 범위 추출·N쪽마다 나누기·구조 최적화 |
| 글자수 세기 | `/char-count/` | 공백 포함/제외, NEIS·EUC-KR·UTF-8 바이트, 단어·줄·문장, 목표 게이지 |
| 맞춤법 점검 | `/spell-check/` | 규칙 사전 204개(활성)로 흔한 표기 오류 탐지 + 항목별/원클릭 교정 |
| QR 생성 | `/qr/` | URL·텍스트·Wi-Fi QR, 크기·색·오류 보정, PNG·SVG 다운로드 |

- 허브(홈): `/` · 영문: `/en/`, `/en/<도구>/`
- 옛 해시 링크(`/#shrink`·`/#convert`·`/#pdf`)는 홈에서 해당 도구 페이지로 자동 이동합니다.
- `text.1yeol.com`·`qr.1yeol.com`·`hub.1yeol.com`은 **건드리지 않고** 링크로만 연결했습니다.

## 파일 구성

```
index.html, image-compress/ … qr/      빌드 산출물(ko) — 직접 수정하지 말 것
en/index.html, en/<도구>/index.html    빌드 산출물(en)
tools/strings.py      한국어/영어 문구 사전(단일 원본) → i18n.js + 정적 라벨
tools/content.py      홈·사진·WebP 페이지 본문(제목·설명·TL;DR·표·단계·FAQ)
tools/content2.py     PDF·글자수·맞춤법·QR 페이지 본문
tools/shell.py        공통 껍데기(head·header·footer·광고·JSON-LD·공통 섹션)
tools/markup.py       도구 UI 마크업 + 페이지 조립
tools/build_site.py   ko/en 페이지·sitemap.xml·i18n.js 생성 (진입점)
tools/make_og.py      og-image.png 생성
app.js                6개 도구 실행 로직(Canvas · pdf-lib · JSZip · qrcode) + 해시 이동
spell-rules.js        맞춤법 규칙 사전(204개 활성 패턴)
i18n.js               실행 중 문구(태그·오류·안내) — build_site.py가 생성
style.css             디자인 시스템(초록 브랜드, KR/EN 공통)
vendor/               pdf-lib 1.17.1 · JSZip 3.10.1 · qrcode 1.4.4 (모두 MIT, 로컬 번들)
tests/test_site.py    기능·SEO/AEO 검증 366항목 (Playwright + pypdf + zxing-cpp)
tests/make_fixtures.py 테스트용 사진 3장 + PDF 2개 생성
```

## 빌드 · 검증

```bash
python3 tools/build_site.py          # 페이지 16개(ko 7 + en 7 + privacy 2) + sitemap + i18n.js
python3 tests/make_fixtures.py       # (필요할 때) 테스트 원본 생성
LD_LIBRARY_PATH=/workspace/.libs/usr/lib/x86_64-linux-gnu python3 tests/test_site.py
```

- 문구·본문을 고친 뒤에는 반드시 `tools/build_site.py`를 다시 실행합니다. 산출 HTML을 직접 고치면 다음 빌드에서 사라집니다.
- `tools/strings.py`는 문구 사전, `tools/content*.py`는 페이지 본문, `tools/markup.py`는 도구 UI입니다.

## 검증 결과 (2026-12-31)

`tests/test_site.py` **366항목 전부 통과** (ko/en 7페이지 × 구조·SEO·JSON-LD + 도구 6종 실동작 + 스크린샷).

- 구조·SEO: HTTP 200, `<title>` 키워드 앞배치, description 140~155자, canonical·hreflang(ko/en/x-default), OG/Twitter, 네이버 확인 태그, h1 1개, 애드센스 3슬롯(슬롯 `1132751591`), TL;DR, 비교표, FAQ 5문항, 내부링크(text/qr/hub + 도구 5곳)
- JSON-LD: `WebApplication`+`SoftwareApplication`(price 0)·`FAQPage`·`HowTo`·`BreadcrumbList` — 전 페이지 문법 오류 0
- 영문 페이지 본문 한글 0자(예시 표기 제외), 모바일 390px 가로 넘침 0px
- 사진: 5.67MB → 202,017B(197KB, 1215×810) 목표 200KB / 95,774B 목표 100KB, 다운로드 JPEG 유효·용량 일치, 3장 ZIP
- WebP: PNG→WebP `RIFF…WEBP` 시그니처 확인, WebP→JPG 역변환, 가로 413px 리사이즈
- PDF: 2쪽+3쪽 → 5쪽(pypdf로 첫 쪽 A-1 확인), 순서 변경 시 B-1, 범위 `1-2` → 2쪽, 1쪽마다 → ZIP 3개, 구조 최적화 재저장
- 글자수: 32자 텍스트에서 EUC-KR 48B·NEIS 65B·UTF-8 64B·단어 7·줄 2·문장 3 일치, 게이지 320% 초과 표시
- 맞춤법: 204개 규칙 로드, `안되요→안 돼요`·`왠만→웬만`·`할께→할게`·`몇일→며칠`·`뵈요→봬요`·`컨텐츠→콘텐츠`·`메세지→메시지`·`역활→역할` 검출, 전체 교정 후 잔여 0건, 올바른 문장 0건
- QR: 기본 URL·텍스트·Wi-Fi(`WIFI:T:WPA;S:1yeol-home;P:pass1234;;`) 모두 zxing-cpp로 디코드 일치, PNG/SVG 다운로드, 색·크기 변경 후에도 디코드
- 업로드(POST/PUT) 요청 **0건**, 외부 요청은 광고 도메인뿐, 콘솔 오류 0건
- 스크린샷: `screenshots/01-home.png` … `07-qr.png`, `08-home-mobile.png`

## SEO · AEO / GEO 설계

- 도구마다 독립 URL(`/이미지압축/` … `/qr/`)이라 검색엔진이 기능 키워드로 따로 색인합니다. 홈은 6종 허브 + `ItemList` 성격의 카드 목록입니다.
- 각 페이지 상단에 **2~3문장 직답(TL;DR)** 을 두고 `FAQPage`의 답변과 같은 사실을 담았습니다(AI Overview 인용 대응).
- `HowTo`(3~4단계), `BreadcrumbList`(가시 브레드크럼과 동일), 실용 비교표 1개 이상, 도구 간 내부링크.
- `sitemap.xml`에 ko/en 16개 URL + hreflang, `robots.txt`는 `/tests/`·`/tools/`만 차단, `_headers`는 캐시·보안 헤더.
- 애드센스는 도구 UI 바깥(상단·중간·하단)에만 배치해 버튼을 가리지 않고 CLS를 만들지 않습니다.

## 처리 방식

| 기능 | 구현 | 비고 |
| --- | --- | --- |
| 사진 압축 | `createImageBitmap` → `canvas.toBlob`, 품질 이진 탐색 후 필요할 때만 해상도 축소 | PNG 목표 압축은 WebP(투명 유지)와 비교해 더 나은 쪽 선택 |
| 포맷 변환 | Canvas 재인코딩, JPG는 투명 배경을 흰색으로 | WebP 미지원 브라우저는 JPG로 대체 |
| PDF | `pdf-lib` `copyPages`/`save` | 암호화 PDF는 안내 후 중단, 원본은 읽기만 |
| PDF 최적화 | `save({ useObjectStreams: true })` | 이미지 재압축 없음(스캔 PDF는 크게 안 줄어듦, 화면에 명시) |
| 글자수 | `Intl.Segmenter` 그래프 클러스터, NEIS(한글 3B·줄바꿈 2B)·EUC-KR(한글 2B)·UTF-8 | 이모지 1개 = 1자 |
| 맞춤법 | `spell-rules.js` 규칙 204개, 겹치는 구간은 첫 규칙만 채택 | 문맥 판단 없음 — 화면에 "기본 규칙 기반" 명시 |
| QR | `qrcode` 라이브러리로 인코딩, 모듈 경계를 픽셀에 맞춰 직접 그려 선명하게 | 정적 QR(만료 없음), 대비 경고 |

## 알려진 한계

- HEIC(아이폰 기본)는 브라우저가 디코딩하지 못합니다 → JPG로 변환 후 사용 안내.
- PDF는 사진 재압축을 하지 않아 스캔 PDF 용량이 크게 줄지 않습니다.
- 맞춤법은 규칙 기반이라 동음이의어·문맥 오류를 잡지 못하고, 제안이 틀릴 수 있습니다.
- 아주 큰 이미지·PDF는 기기 메모리에 따라 느려질 수 있습니다.

---

배포: Cloudflare Pages · GitHub `stst12345/media-tool` `main` 푸시 시 자동 배포(빌드 명령 없음, 정적 파일 그대로)

## 라이브 검증 (2026-12-31)

```bash
LD_LIBRARY_PATH=/workspace/.libs/usr/lib/x86_64-linux-gnu python3 tests/live_check.py
```

배포 후 `https://file.1yeol.com`의 16개 경로를 실제로 열어 HTTP 200, JSON-LD 문법, 애드센스 3슬롯, 글자수·맞춤법·QR·사진 압축 동작, 콘솔 오류 0까지 확인하고 실서버 스크린샷을 남깁니다. (전부 통과)

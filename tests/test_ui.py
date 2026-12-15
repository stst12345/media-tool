#!/usr/bin/env python3
"""파일다이어트 — 브라우저 기능 검증 + 스크린샷.

실행:
  LD_LIBRARY_PATH=/workspace/.libs/usr/lib/x86_64-linux-gnu python3 tests/test_ui.py
"""
import functools
import http.server
import json
import pathlib
import re
import socketserver
import sys
import threading
import zipfile

from pypdf import PdfReader
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
FIX = ROOT / "tests" / "fixtures"
SHOTS = ROOT / "screenshots"
TMP = ROOT / "tests" / "_out"
fails = []


def check(name, ok, detail=""):
    ok = bool(ok)
    print(("  PASS " if ok else "  FAIL ") + name + (f" — {detail}" if detail else ""))
    if not ok:
        fails.append(name)


def pages_of(blob_or_path):
    path = pathlib.Path(blob_or_path)
    return len(PdfReader(str(path)).pages)


def page_text(path, index):
    return (PdfReader(str(path)).pages[index].extract_text() or "").strip()


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(ROOT))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def wait_state(pg, kind="both", settle=420):
    """설정 변경 → 디바운스 → 새 실행이 끝날 때까지 기다린다."""
    pg.wait_for_timeout(settle)
    cond = {
        "shrink": "s.run.shrinkStarted > 0 && s.run.shrinkDone === s.run.shrinkStarted && s.shrink.every(x => x.done || x.error)",
        "convert": "s.run.convertStarted > 0 && s.run.convertDone === s.run.convertStarted && s.convert.every(x => x.done || x.error)",
        "both": "s.run.shrinkDone === s.run.shrinkStarted && s.run.convertDone === s.run.convertStarted && s.shrink.every(x => x.done || x.error) && s.convert.every(x => x.done || x.error)",
    }[kind]
    pg.wait_for_function(
        "() => { const s = window.__FILEDIET && window.__FILEDIET.getState(); if (!s) return false; return " + cond + "; }",
        timeout=60000,
    )
    pg.wait_for_timeout(150)


def grab_download(pg, locator):
    with pg.expect_download(timeout=20000) as dl:
        locator.click()
    path = TMP / dl.value.suggested_filename
    dl.value.save_as(str(path))
    return path


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    TMP.mkdir(parents=True, exist_ok=True)
    for f in TMP.glob("*"):
        f.unlink()

    httpd = serve()
    url = f"http://127.0.0.1:{httpd.server_address[1]}/"
    requests = []
    errors = []

    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 1440, "height": 1000}, accept_downloads=True)

        def route(r):
            u = r.request.url
            if "127.0.0.1" in u:
                r.continue_()
            elif "googlesyndication.com" in u or "doubleclick.net" in u or "google.com" in u:
                r.fulfill(status=200, content_type="application/javascript", body="/* ad blocked in test */")
            else:
                r.abort()

        ctx.route("**/*", route)
        pg = ctx.new_page()
        pg.on("request", lambda req: requests.append((req.method, req.url)))
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        pg.goto(url)
        pg.wait_for_timeout(500)

        print("\n[A] 첫 화면")
        check("제목", "파일다이어트" in pg.title(), pg.title())
        check("히어로 문구", "서버로 안 보내고" in pg.inner_text("h1"))
        check("상단 안심 문구", "브라우저 안에서 1초 만에" in pg.inner_text(".hero-lead"))
        check("광고 영역 3곳", pg.eval_on_selector_all("ins.adsbygoogle", "els => els.length") == 3,
              str(pg.eval_on_selector_all("ins.adsbygoogle", "els => els.length")))
        check("FAQ 8개", pg.eval_on_selector_all(".faq-item", "els => els.length") == 8)
        check("도구 섹션 3개", pg.eval_on_selector_all("section.tool", "els => els.length") == 3)
        ld = json.loads(pg.eval_on_selector("script[type='application/ld+json']", "el => el.textContent"))
        types = sorted(n.get("@type") for n in ld.get("@graph", []))
        check("JSON-LD WebApplication + FAQPage", types == ["FAQPage", "WebApplication"], str(types))
        faq_n = len(ld["@graph"][1]["mainEntity"])
        check("JSON-LD FAQ 문항 8개", faq_n == 8, str(faq_n))
        check("ads.txt 게시자 일치", "pub-3132562341790872" in (ROOT / "ads.txt").read_text())
        check("개인정보처리방침 링크", pg.get_attribute(".foot-legal a", "href") == "privacy.html")
        check("파일 input 모두 label 연결",
              pg.eval_on_selector_all("input[type=file]", "els => els.every(e => !!e.closest('label'))"))

        pv = b.new_page()
        pv.goto(url + "privacy.html")
        pv.wait_for_timeout(300)
        check("privacy 페이지 제목", "개인정보처리방침" in pv.title(), pv.title())
        check("privacy 핵심 문구", "서버로 전송되지 않습니다" in pv.inner_text("main"))
        pv.close()
        for path, needle in [("robots.txt", "Sitemap:"), ("sitemap.xml", "<urlset"), ("ads.txt", "pub-3132562341790872"), ("_headers", "X-Content-Type-Options")]:
            r = pg.request.get(url + path)
            check(f"{path} 응답", r.status == 200 and needle in r.text(), str(r.status))

        print("\n[B] 사진 용량 줄이기 — 목표 200KB")
        pg.set_input_files("#shrink-input", [str(FIX / "photo_big.jpg"), str(FIX / "shot.png"), str(FIX / "small.png")])
        wait_state(pg)
        st = pg.evaluate("() => window.__FILEDIET.getState().shrink")
        check("3장 처리", len(st) == 3 and all(x["done"] for x in st), json.dumps([(x["name"], x["out"], x.get("error")) for x in st], ensure_ascii=False))
        target200 = 200 * 1024
        for x in st:
            check(f"{x['name']} 200KB 이하", x["out"] is not None and x["out"] <= target200, f"{x['out']} bytes")
            check(f"{x['name']} 원본보다 커지지 않음", x["out"] is not None and x["out"] <= x["size"], f"{x['size']} → {x['out']}")
        photo = st[0]
        check("JPG 원본 → JPG 유지", photo["ext"] == "jpg", photo["ext"])
        check("JPG 해상도 원본 이하", photo["w"] <= 3000 and abs(photo["h"] - round(photo["w"] * 2000 / 3000)) <= 2, f"{photo['w']}x{photo['h']}")
        check("축소 시 화면에 표시", ("가로 %dpx로 축소" % photo["w"]) in pg.inner_text("#shrink-list"), pg.inner_text("#shrink-list")[:120])
        check("PNG 200KB → 축소 또는 WebP", st[1]["ext"] in ("webp", "png"), st[1]["ext"])
        check("결과 파일명에 KB 표시", re.match(r"photo_big_\d+KB\.jpg", photo["fileName"] or "") is not None, photo["fileName"])
        saved_pct = pg.inner_text("#shrink-saved")
        check("절감률 표시", saved_pct.isdigit() and int(saved_pct) > 80, saved_pct + "%")
        check("처리 시간 배지", "완료" in pg.inner_text("#shrink-time"), pg.inner_text("#shrink-time"))

        # 내려받은 JPG 실제 검증
        dl = grab_download(pg, pg.locator("#shrink-list .f-row").nth(0).locator(".f-dl"))
        data = dl.read_bytes()
        check("내려받은 JPG 크기 일치", len(data) == photo["out"], f"{len(data)} vs {photo['out']}")
        check("내려받은 JPG 시그니처", data[:2] == b"\xff\xd8", str(data[:2]))
        check("내려받은 JPG 200KB 이하", len(data) <= target200, f"{len(data)}")
        from PIL import Image
        im = Image.open(dl)
        check("내려받은 JPG 해상도 = 표시값", im.size == (photo["w"], photo["h"]), f"{im.size} vs {photo['w']}x{photo['h']}")

        # 두 번째 행(PNG 원본) 결과 컨테이너가 확장자와 일치하는지
        shot = st[1]
        dl2 = grab_download(pg, pg.locator("#shrink-list .f-row").nth(1).locator(".f-dl"))
        d2 = dl2.read_bytes()
        magic = {".jpg": b"\xff\xd8", ".png": b"\x89PNG", ".webp": b"RIFF"}[pathlib.Path(shot["fileName"]).suffix]
        check(f"PNG 결과 확장자·내용 일치 ({shot['ext']})", d2.startswith(magic), str(d2[:8]))
        check("PNG 결과 200KB 이하", len(d2) <= target200, str(len(d2)))

        print("\n[C] 목표 100KB + ZIP 일괄")
        pg.click("#shrink .chip[data-target='100']")
        wait_state(pg, "shrink")
        st = pg.evaluate("() => window.__FILEDIET.getState().shrink")
        check("100KB 목표 반영", all(x["out"] <= 100 * 1024 for x in st), str([x["out"] for x in st]))
        zpath = grab_download(pg, pg.locator("#shrink-zip"))
        with zipfile.ZipFile(zpath) as z:
            names = z.namelist()
            check("ZIP에 3개 파일", len(names) == 3, str(names))
            check("ZIP 항목이 100KB 이하", all(i.file_size <= 100 * 1024 for i in z.infolist()),
                  str([(n, i.file_size) for n, i in zip(names, z.infolist())]))

        print("\n[D] 품질 직접 모드")
        pg.click("input[name='shrink-mode'][value='quality']")
        pg.wait_for_timeout(200)
        check("품질 상자 표시", pg.is_visible("#shrink-quality-box"))
        check("목표 상자 숨김", not pg.is_visible("#shrink-target-box"))
        pg.eval_on_selector("#shrink-quality", "el => { el.value = '55'; el.dispatchEvent(new Event('input', {bubbles:true})); }")
        wait_state(pg, "shrink")
        st = pg.evaluate("() => window.__FILEDIET.getState().shrink")
        check("품질 55% 결과 생성", all(x["done"] and x["out"] for x in st), str([x["out"] for x in st]))

        print("\n[E] 포맷 변환")
        # 원래대로 목표 모드 복구
        pg.click("input[name='shrink-mode'][value='target']")
        pg.wait_for_timeout(200)
        pg.set_input_files("#convert-input", [str(FIX / "shot.png")])
        wait_state(pg, "convert")
        cv = pg.evaluate("() => window.__FILEDIET.getState().convert")
        check("PNG→JPG 변환", cv[0]["ext"] == "jpg", cv[0]["ext"])
        pg.fill("#convert-width", "413")
        wait_state(pg, "convert")
        cv = pg.evaluate("() => window.__FILEDIET.getState().convert")
        check("가로 413px", cv[0]["w"] == 413, f"{cv[0]['w']}x{cv[0]['h']}")
        check("세로 비율 유지", abs(cv[0]["h"] - round(1200 * 413 / 1600)) <= 1, str(cv[0]["h"]))
        dl = grab_download(pg, pg.locator("#convert-list .f-row .f-dl"))
        data = dl.read_bytes()
        check("변환 JPG 시그니처", data[:2] == b"\xff\xd8", str(data[:2]))
        check("변환 JPG 해상도", Image.open(dl).size == (413, 310), str(Image.open(dl).size))

        pg.click("input[name='convert-format'][value='image/webp']")
        wait_state(pg, "convert")
        dl = grab_download(pg, pg.locator("#convert-list .f-row .f-dl"))
        data = dl.read_bytes()
        check("WebP 변환", data[:4] == b"RIFF" and data[8:12] == b"WEBP", str(data[:12]))

        pg.click("input[name='convert-format'][value='image/png']")
        pg.fill("#convert-width", "0")
        wait_state(pg, "convert")
        dl = grab_download(pg, pg.locator("#convert-list .f-row .f-dl"))
        data = dl.read_bytes()
        check("PNG 변환", data[:8] == b"\x89PNG\r\n\x1a\n", str(data[:8]))
        check("PNG 해상도 원본 유지", Image.open(dl).size == (1600, 1200), str(Image.open(dl).size))

        print("\n[F] PDF 합치기")
        pg.set_input_files("#merge-input", [str(FIX / "scan_a.pdf"), str(FIX / "scan_b.pdf")])
        pg.wait_for_function("() => window.__FILEDIET.getState().merge.length === 2 && window.__FILEDIET.getState().merge.every(m => m.pages > 0)", timeout=20000)
        mg = pg.evaluate("() => window.__FILEDIET.getState().merge")
        check("쪽 수 읽기 (2·3쪽)", [m["pages"] for m in mg] == [2, 3], str([m["pages"] for m in mg]))
        check("합치기 버튼 활성", pg.is_enabled("#merge-run"))
        # 두 번째 파일(A)을 위로 → B 다음 A 순서? 먼저 순서 뒤집기 확인
        pg.locator("#merge-list .f-row").nth(1).locator(".f-ico-btn").first.click()
        pg.wait_for_timeout(200)
        order = pg.eval_on_selector_all("#merge-list .f-name", "els => els.map(e => e.textContent)")
        check("순서 바꾸기 동작", order[0] == "scan_b.pdf", str(order))
        dl = grab_download(pg, pg.locator("#merge-run"))
        check("합친 PDF 5쪽", pages_of(dl) == 5, str(pages_of(dl)))
        check("첫 쪽이 먼저 놓은 파일", page_text(dl, 0).startswith("B-1"), page_text(dl, 0)[:20])
        check("마지막 쪽이 뒤 파일", page_text(dl, 4).startswith("A-2"), page_text(dl, 4)[:20])
        check("합치기 결과 행 표시", pg.eval_on_selector_all("#merge-result .f-row", "els => els.length") == 1)

        print("\n[G] PDF 쪽 나누기")
        pg.set_input_files("#split-input", [str(FIX / "scan_b.pdf")])
        pg.wait_for_function("() => window.__FILEDIET.getState().split.pages === 3", timeout=20000)
        check("전체 3쪽 안내", "3쪽" in pg.inner_text("#split-info"), pg.inner_text("#split-info"))
        pg.fill("#split-range", "1-3")
        dl = grab_download(pg, pg.locator("#split-run"))
        check("범위 1-3 → 3쪽", pages_of(dl) == 3, str(pages_of(dl)))
        check("범위 결과 첫 쪽 B-1", page_text(dl, 0).startswith("B-1"), page_text(dl, 0)[:12])

        pg.fill("#split-range", "2")
        pg.wait_for_timeout(150)
        dl = grab_download(pg, pg.locator("#split-run"))
        check("2쪽만 뽑기", pages_of(dl) == 1 and page_text(dl, 0).startswith("B-2"), page_text(dl, 0)[:12])

        pg.fill("#split-range", "3-")
        pg.wait_for_timeout(150)
        dl = grab_download(pg, pg.locator("#split-run"))
        check("3- → 끝까지(1쪽)", pages_of(dl) == 1 and page_text(dl, 0).startswith("B-3"), page_text(dl, 0)[:12])

        pg.click("input[name='split-mode'][value='every']")
        pg.fill("#split-every", "1")
        pg.wait_for_timeout(150)
        zpath = grab_download(pg, pg.locator("#split-run"))
        check("N쪽마다 → ZIP", zpath.suffix == ".zip", zpath.name)
        with zipfile.ZipFile(zpath) as z:
            pdfs = [n for n in z.namelist() if n.endswith(".pdf")]
            check("ZIP에 3개 PDF", len(pdfs) == 3, str(pdfs))
            tmp_pdf = TMP / "part0.pdf"
            tmp_pdf.write_bytes(z.read(pdfs[0]))
            check("나눈 첫 파일 1쪽", pages_of(tmp_pdf) == 1)
        check("나누기 목록 표시", pg.eval_on_selector_all("#split-list .f-row", "els => els.length") >= 1)

        print("\n[H] 서버 전송 여부")
        posts = [r for r in requests if r[0] != "GET"]
        check("파일 업로드 요청 0건", len(posts) == 0, str(posts[:3]))
        extern = sorted({r[1].split("/")[2] for r in requests if "127.0.0.1" not in r[1]})
        check("외부 요청은 광고 도메인뿐", all(("googlesyndication" in h or "doubleclick" in h or "google.com" in h) for h in extern), str(extern))
        check("업로드 관련 경로 없음", not any(re.search(r"upload|multipart|blobstore", r[1], re.I) for r in requests))

        # ---- 스크린샷 (처리 결과가 화면에 있는 상태) ----
        print("\n[SHOT] 데스크톱")
        pg.evaluate("() => window.scrollTo(0, 0)")
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(SHOTS / "01-desktop-hero.png"), clip={"x": 0, "y": 0, "width": 1440, "height": 980})
        pg.screenshot(path=str(SHOTS / "02-desktop-full.png"), full_page=True)
        pg.locator("#shrink").screenshot(path=str(SHOTS / "03-desktop-shrink.png"))
        pg.locator("#convert").screenshot(path=str(SHOTS / "04-desktop-convert.png"))
        pg.locator("#pdf").screenshot(path=str(SHOTS / "05-desktop-pdf.png"))
        pg.locator("#how").screenshot(path=str(SHOTS / "06-desktop-privacy.png"))
        pg.locator("#tips").screenshot(path=str(SHOTS / "07-desktop-tips.png"))
        pg.locator("#faq").screenshot(path=str(SHOTS / "12-desktop-faq.png"))
        for f in sorted(SHOTS.glob("0*.png")):
            print("  saved", f.name)

        print("\n[I] 레이아웃 (가로 넘침)")
        for w, label in [(1440, "데스크톱"), (768, "태블릿"), (390, "모바일")]:
            pg.set_viewport_size({"width": w, "height": 900})
            pg.reload()
            pg.wait_for_timeout(600)
            over = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
            check(f"{label} 가로 넘침 없음", over <= 0, f"{over}px")

        check("콘솔 오류 없음", errors == [], str(errors[:3]))
        ctx.close()

        # ---- 모바일 스크린샷 (파일 넣고 처리한 상태) ----
        print("\n[SHOT] 모바일")
        ctx2 = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                             is_mobile=True, has_touch=True, accept_downloads=True)
        pg2 = ctx2.new_page()
        pg2.goto(url)
        pg2.wait_for_timeout(500)
        pg2.screenshot(path=str(SHOTS / "08-mobile-hero.png"), clip={"x": 0, "y": 0, "width": 390, "height": 844})
        pg2.set_input_files("#shrink-input", [str(FIX / "photo_big.jpg")])
        pg2.wait_for_function("() => { const s = window.__FILEDIET.getState(); return s.run.shrinkDone === s.run.shrinkStarted && s.shrink.every(x => x.done || x.error); }", timeout=45000)
        pg2.wait_for_timeout(300)
        pg2.locator("#shrink").screenshot(path=str(SHOTS / "09-mobile-shrink.png"))
        pg2.screenshot(path=str(SHOTS / "10-mobile-full.png"), full_page=True)
        pg2.set_input_files("#split-input", [str(FIX / "scan_b.pdf")])
        pg2.wait_for_function("() => window.__FILEDIET.getState().split.pages === 3", timeout=20000)
        pg2.wait_for_timeout(300)
        pg2.locator("#pdf").screenshot(path=str(SHOTS / "11-mobile-pdf.png"))
        for f in sorted(SHOTS.glob("1*.png")):
            print("  saved", f.name)
        ctx2.close()
        b.close()

    httpd.shutdown()
    print("\n" + ("UI 테스트 통과 ✅" if not fails else f"실패 {len(fails)}건: {fails}"))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())

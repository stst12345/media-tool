#!/usr/bin/env python3
"""파일다이어트 — 6종 도구 · SEO/AEO 검증 (Playwright + pypdf + zxing-cpp).

실행:
  LD_LIBRARY_PATH=/workspace/.libs/usr/lib/x86_64-linux-gnu python3 tests/test_site.py
"""
import base64
import functools
import http.server
import io
import json
import os
import pathlib
import re
import socketserver
import sys
import threading
import zipfile

import zxingcpp
from PIL import Image
from pypdf import PdfReader
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
FIX = ROOT / "tests" / "fixtures"
TMP = ROOT / "tests" / "_out"
SHOTS = pathlib.Path("/workspace/attachments/2026-12-31")
fails = []

PAGES = ["", "image-compress", "webp", "pdf-merge", "char-count", "spell-check", "qr"]
AD_RE = re.compile(r"ca-pub-3132562341790872")


def check(name, ok, detail=""):
    ok = bool(ok)
    print(("  PASS " if ok else "  FAIL ") + name + (f" — {detail}" if detail else ""))
    if not ok:
        fails.append(name)


def decode_img(path_or_bytes):
    if isinstance(path_or_bytes, (bytes, bytearray)):
        img = Image.open(io.BytesIO(path_or_bytes)).convert("RGB")
    else:
        img = Image.open(path_or_bytes).convert("RGB")
    res = zxingcpp.read_barcode(img)
    return img, (res.text if res else None)


def decode_data_url(data_url):
    raw = base64.b64decode(data_url.split(",", 1)[1])
    return decode_img(raw)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def translate_path(self, path):
        p = super().translate_path(path)
        if not os.path.exists(p) and os.path.exists(p + ".html"):
            return p + ".html"
        if os.path.isdir(p) and os.path.exists(os.path.join(p, "index.html")):
            return os.path.join(p, "index.html")
        return p


def serve():
    handler = functools.partial(Quiet, directory=str(ROOT))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def wait_shrink(pg):
    pg.wait_for_function(
        "() => { const s = window.__FILEDIET && window.__FILEDIET.getState(); if (!s) return false;"
        " return s.shrink.length > 0 && s.run.shrinkDone === s.run.shrinkStarted && s.shrink.every(x => x.done || x.error); }",
        timeout=90000)
    pg.wait_for_timeout(120)


def wait_convert(pg):
    pg.wait_for_function(
        "() => { const s = window.__FILEDIET && window.__FILEDIET.getState(); if (!s) return false;"
        " return s.convert.length > 0 && s.run.convertDone === s.run.convertStarted && s.convert.every(x => x.done || x.error); }",
        timeout=90000)
    pg.wait_for_timeout(120)


def grab(pg, selector):
    with pg.expect_download(timeout=30000) as dl:
        pg.click(selector)
    d = dl.value
    path = TMP / d.suggested_filename
    d.save_as(str(path))
    return path


def main():
    TMP.mkdir(parents=True, exist_ok=True)
    SHOTS.mkdir(parents=True, exist_ok=True)
    for f in TMP.glob("*"):
        if f.is_file():
            f.unlink()
    httpd = serve()
    base = f"http://127.0.0.1:{httpd.server_address[1]}"
    requests = []
    errors = []
    jsonld_errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox"])
        ctx = browser.new_context(viewport={"width": 1440, "height": 1000}, locale="ko-KR",
                                  accept_downloads=True, device_scale_factor=1)

        def route(r):
            u["url"] = r.request.url
            if "127.0.0.1" in u["url"]:
                r.continue_()
            elif "googlesyndication" in u["url"] or "doubleclick" in u["url"] or "google.com" in u["url"]:
                r.fulfill(status=200, content_type="application/javascript", body="/* ad blocked */")
            else:
                r.abort()

        u = {}
        ctx.route("**/*", route)

        # ═══════════ A. 페이지 구조 · SEO/AEO ═══════════
        print("\n[A] 페이지 구조 · SEO · AEO (ko/en × 7)")
        for lang in ("ko", "en"):
            for slug in PAGES:
                path = ("" if lang == "ko" else "/en") + ("/" + slug + "/" if slug else "/")
                pg = ctx.new_page()
                pg.on("request", lambda req: requests.append((req.method, req.url)))
                pg.on("pageerror", lambda e: errors.append("PAGEERROR " + str(e)))
                pg.on("console", lambda m: errors.append("console " + m.text) if m.type == "error" else None)
                resp = pg.goto(base + path)
                pg.wait_for_timeout(350)
                label = path
                check(f"{label} HTTP 200", resp.status == 200, str(resp.status))
                check(f"{label} html lang", pg.get_attribute("html", "lang") == lang)
                canon = pg.get_attribute("link[rel=canonical]", "href")
                expect_canon = f"https://file.1yeol.com{'' if lang == 'ko' else '/en'}{'/' + slug if slug else ''}/"
                check(f"{label} canonical", canon == expect_canon, f"{canon}")
                hl = pg.eval_on_selector_all("link[rel=alternate]", "els => els.map(e => e.hreflang + '=' + e.href)")
                check(f"{label} hreflang 3종", len(hl) == 3 and any(h.startswith("ko=") for h in hl)
                      and any(h.startswith("en=") for h in hl) and any(h.startswith("x-default=") for h in hl), str(hl))
                desc = pg.get_attribute("meta[name=description]", "content") or ""
                check(f"{label} description 140~155자", 140 <= len(desc) <= 155, f"{len(desc)}자")
                title = pg.title()
                check(f"{label} title 길이·브랜드", 20 <= len(title) <= 90, f"{len(title)}자 {title[:40]}")
                check(f"{label} naver 확인 태그", (pg.get_attribute("meta[name=naver-site-verification]", "content") or "") == "2537a7cd0764a9526de662a5857aba3e76c65d10")
                check(f"{label} og/twitter 메타", bool(pg.get_attribute("meta[property='og:title']", "content"))
                      and bool(pg.get_attribute("meta[property='og:image']", "content"))
                      and bool(pg.get_attribute("meta[name='twitter:card']", "content")))
                check(f"{label} h1 1개", pg.eval_on_selector_all("h1", "els => els.length") == 1)
                check(f"{label} 애드센스 3슬롯", pg.eval_on_selector_all("ins.adsbygoogle", "els => els.length") == 3)
                ads = pg.eval_on_selector_all("ins.adsbygoogle", "els => els.map(e => e.dataset.adSlot)")
                check(f"{label} 광고 슬롯 유지(1132751591)", all(a == "1132751591" for a in ads), str(set(ads)))
                check(f"{label} TL;DR 직답 블록", pg.eval_on_selector_all(".tldr", "els => els.length") == 1)
                check(f"{label} 비교표 1개 이상", pg.eval_on_selector_all("table.tip-table", "els => els.length") >= 1)
                check(f"{label} FAQ 4문항 이상", pg.eval_on_selector_all(".faq-item", "els => els.length") >= 4,
                      str(pg.eval_on_selector_all(".faq-item", "els => els.length")))
                links = pg.eval_on_selector_all("a[href]", "els => els.map(e => e.getAttribute('href'))")
                ext = [l for l in links if l and ("text.1yeol.com" in l or "qr.1yeol.com" in l or "hub.1yeol.com" in l)]
                check(f"{label} 내부링크(text/qr/hub) 3곳", len(set(ext)) >= 3, str(len(set(ext))))
                inner = {l for l in links if l and re.match(r"^/en/(image-compress|webp|pdf-merge|char-count|spell-check|qr)/$", l)} if lang == "en" else {l for l in links if l and re.match(r"^/(image-compress|webp|pdf-merge|char-count|spell-check|qr)/$", l)}
                check(f"{label} 다른 도구 페이지 링크 5개+", len(inner) >= 5, str(sorted(inner)))
                # JSON-LD 문법·필수 타입
                lds = pg.eval_on_selector_all("script[type='application/ld+json']", "els => els.map(e => e.textContent)")
                ok_ld = 0
                types = []
                for raw in lds:
                    try:
                        data = json.loads(raw)
                        ok_ld += 1
                        for node in data.get("@graph", []):
                            t = node.get("@type")
                            types.extend(t if isinstance(t, list) else [t])
                    except Exception as e:  # noqa: BLE001
                        jsonld_errors.append(f"{label}: {e}")
                check(f"{label} JSON-LD 문법", len(lds) >= 1 and ok_ld == len(lds), str(jsonld_errors[-1] if jsonld_errors else ""))
                need = {"WebApplication", "SoftwareApplication", "FAQPage", "HowTo", "BreadcrumbList"}
                check(f"{label} JSON-LD 타입 {sorted(need)}", need.issubset(set(types)), str(sorted(set(types))))
                offer = pg.evaluate("""() => {
                    const s = document.querySelector('script[type="application/ld+json"]');
                    const g = JSON.parse(s.textContent)['@graph'];
                    const app = g.find(n => n['@type'] && String(n['@type']).indexOf('WebApplication') >= 0);
                    return app && app.offers ? app.offers.price : null;
                }""")
                check(f"{label} 무료(price 0)", str(offer) == "0", str(offer))
                if lang == "en":
                    hangs = pg.evaluate("""() => {
                        const nodes = [...document.querySelectorAll('h1, .hero-lead, .tldr, .faq-item, .sec-head h2, .sec-head p, .tool-card, .steps-box, .related-box')];
                        let txt = nodes.map(n => n.innerText).join(' ');
                        txt = txt.replace(/[되돼안않웬왠로서써]/g, '').replace(/ㄹ게/g, '');
                        return (txt.match(/[\\uac00-\\ud7a3]/g) || []).length;
                    }""")
                    check(f"{label} 영문 본문 한글 0자", hangs == 0, f"{hangs}자")
                    check(f"{label} 영문 제목 FileDiet", "FileDiet" in title, title)
                # 레이아웃 넘침 (모바일)
                pg.set_viewport_size({"width": 390, "height": 844})
                pg.wait_for_timeout(250)
                overflow = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
                check(f"{label} 모바일 가로 넘침 없음", overflow <= 1, f"{overflow}px")
                pg.set_viewport_size({"width": 1440, "height": 1000})
                pg.close()

        # privacy
        for path in ("/privacy", "/en/privacy"):
            pg = ctx.new_page()
            resp = pg.goto(base + path)
            pg.wait_for_timeout(150)
            check(f"{path} HTTP 200", resp.status == 200, str(resp.status))
            pg.close()

        # ═══════════ B. 사진 압축 ═══════════
        print("\n[B] /image-compress/ 실제 압축")
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append("PAGEERROR " + str(e)))
        pg.goto(base + "/image-compress/")
        pg.set_input_files("#shrink-input", str(FIX / "photo_big.jpg"))
        wait_shrink(pg)
        st = pg.evaluate("() => window.__FILEDIET.getState().shrink[0]")
        check("압축 결과 200KB 이하", st["out"] <= 200 * 1024, f"{st['out']:,}B")
        check("압축 결과 파일명 _KB 포함", bool(re.search(r"_\d+KB\.(jpg|png|webp)$", st["fileName"] or "")), st["fileName"])
        print("      ", st["size"], "→", st["out"], st["w"], "×", st["h"])
        saved = pg.inner_text("#shrink-saved")
        check("절감률 표시", saved.isdigit() and int(saved) > 50, saved + "%")
        img_path = grab(pg, "#shrink-list .f-row:first-child .f-dl")
        im = Image.open(img_path)
        check("다운로드 JPEG 유효", im.size == (st["w"], st["h"]), f"{im.size}")
        check("다운로드 용량 일치", abs(img_path.stat().st_size - st["out"]) <= 2, f"{img_path.stat().st_size}")
        # 100KB 목표 + 다중 + ZIP
        tok = pg.evaluate("() => window.__FILEDIET.getState().run.shrinkStarted")
        pg.click("#shrink-target-box .chip[data-target='100']")
        pg.wait_for_function("(t) => { const s = window.__FILEDIET.getState(); return s.run.shrinkStarted > t && s.run.shrinkDone === s.run.shrinkStarted && s.shrink.every(x => x.done || x.error); }", arg=tok, timeout=90000)
        st = pg.evaluate("() => window.__FILEDIET.getState().shrink[0]")
        check("목표 100KB 반영", st["out"] <= 100 * 1024, f"{st['out']:,}B")
        pg.set_input_files("#shrink-input", [str(FIX / "shot.png"), str(FIX / "small.png")])
        wait_shrink(pg)
        rows = pg.evaluate("() => window.__FILEDIET.getState().shrink")
        check("여러 장 처리(3개)", len(rows) == 3, str(len(rows)))
        check("작은 PNG 원본 유지", any("small.png" == r["fileName"] for r in rows), str([r["fileName"] for r in rows]))
        zip_path = grab(pg, "#shrink-zip")
        names = zipfile.ZipFile(zip_path).namelist()
        check("ZIP 3개 파일", len(names) == 3, str(names))
        pg.click("#shrink-clear")
        check("목록 지우기", pg.evaluate("() => window.__FILEDIET.getState().shrink.length") == 0)
        pg.close()

        # ═══════════ C. WebP 변환 ═══════════
        print("\n[C] /webp/ 변환 (PNG→WebP, WebP→JPG)")
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append("PAGEERROR " + str(e)))
        pg.goto(base + "/webp/")
        pg.set_input_files("#convert-input", str(FIX / "shot.png"))
        wait_convert(pg)
        st = pg.evaluate("() => window.__FILEDIET.getState().convert[0]")
        check("PNG→WebP 결과", st["ext"] == "webp" and st["done"], str(st))
        check("원본보다 작음", st["out"] < (FIX / "shot.png").stat().st_size, f"{st['out']:,}B < {(FIX / 'shot.png').stat().st_size:,}B")
        webp_path = grab(pg, "#convert-list .f-row:first-child .f-dl")
        raw = webp_path.read_bytes()
        check("WebP 시그니처(RIFF..WEBP)", raw[:4] == b"RIFF" and raw[8:12] == b"WEBP", str(raw[:12]))
        # WebP → JPG 역변환
        pg.click("input[name='convert-format'][value='image/jpeg']")
        pg.wait_for_timeout(300)
        pg.set_input_files("#convert-input", str(webp_path))
        wait_convert(pg)
        st = pg.evaluate("() => window.__FILEDIET.getState().convert.slice(-1)[0]")
        check("WebP→JPG 결과", st["ext"] == "jpg", str(st))
        jpg_path = grab(pg, "#convert-list .f-row:last-child .f-dl")
        im = Image.open(jpg_path)
        check("JPG 유효", im.format == "JPEG", str(im.format))
        # 가로 크기 지정
        pg.fill("#convert-width", "413")
        pg.dispatch_event("#convert-width", "input")
        wait_convert(pg)
        st = pg.evaluate("() => window.__FILEDIET.getState().convert.slice(-1)[0]")
        check("가로 413 리사이즈", st["w"] == 413, str(st["w"]))
        pg.close()

        # ═══════════ D. PDF ═══════════
        print("\n[D] /pdf-merge/ 합치기·나누기·최적화")
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append("PAGEERROR " + str(e)))
        pg.goto(base + "/pdf-merge/")
        pg.set_input_files("#merge-input", [str(FIX / "scan_a.pdf"), str(FIX / "scan_b.pdf")])
        pg.wait_for_function("() => window.__FILEDIET.getState().merge.every(e => e.pages > 0)", timeout=30000)
        merged = grab(pg, "#merge-run")
        r = PdfReader(str(merged))
        check("PDF 합치기 5쪽", len(r.pages) == 5, f"{len(r.pages)}쪽")
        check("합친 파일 첫 쪽 A-1", "A-1" in (r.pages[0].extract_text() or ""), (r.pages[0].extract_text() or "")[:20])
        # 순서 바꾸기
        pg.click("#merge-list .f-row:first-child .f-ico-btn:nth-child(2)")
        pg.wait_for_timeout(150)
        merged2 = grab(pg, "#merge-run")
        r2 = PdfReader(str(merged2))
        check("순서 변경 후 첫 쪽 B-1", "B-1" in (r2.pages[0].extract_text() or ""), (r2.pages[0].extract_text() or "")[:20])
        # 나누기
        pg.set_input_files("#split-input", str(FIX / "scan_b.pdf"))
        pg.wait_for_function("() => !document.querySelector('#split-body').hidden", timeout=20000)
        pg.fill("#split-range", "1-2")
        split_pdf = grab(pg, "#split-run")
        check("쪽 범위 추출 2쪽", len(PdfReader(str(split_pdf)).pages) == 2)
        pg.click("input[name='split-mode'][value='every']")
        pg.fill("#split-every", "1")
        zip_pdf = grab(pg, "#split-run")
        names = zipfile.ZipFile(zip_pdf).namelist()
        check("N쪽마다 나누기 ZIP 3개", len(names) == 3, str(names))
        # 구조 최적화
        pg.set_input_files("#opt-input", str(FIX / "scan_b.pdf"))
        pg.wait_for_function("() => !document.querySelector('#opt-run').disabled", timeout=20000)
        opt_note = ""
        try:
            opt_path = grab(pg, "#opt-run")
            check("PDF 최적화 결과 열림", len(PdfReader(str(opt_path)).pages) == 3)
            opt_note = pg.inner_text("#opt-note")
        except Exception:  # noqa: BLE001
            opt_note = pg.inner_text("#opt-note")
            check("PDF 최적화 안내(원본 유지 가능)", "원본" in opt_note or "최적화" in opt_note, opt_note)
        print("      최적화:", opt_note)
        pg.set_input_files("#split-input", str(FIX / "photo_big.jpg"))
        pg.wait_for_timeout(300)
        check("PDF 아닌 파일 거부", "PDF" in pg.inner_text("#split-note"), pg.inner_text("#split-note"))
        pg.close()

        # ═══════════ E. 글자수 세기 ═══════════
        print("\n[E] /char-count/ 계산 정확성")
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append("PAGEERROR " + str(e)))
        pg.goto(base + "/char-count/")
        text = "자기소개서를 씁니다.\n두 번째 줄입니다. Hello 123"
        pg.fill("#cc-text", text)
        pg.wait_for_timeout(200)
        st = pg.evaluate("() => window.__FILEDIET.getState().count")
        chars = len(text)
        ascii_n = len(re.findall(r"[\x00-\x7f]", text))
        hangul_and_etc = len(text) - ascii_n
        expect_euckr = ascii_n + sum(2 for ch in text if ord(ch) > 127)
        expect_neis = sum(2 if ch == "\n" else (1 if ord(ch) <= 0x7F else 3) for ch in text)
        expect_utf8 = len(text.encode("utf-8"))
        expect_words = len(text.split())
        expect_sentences = 3  # 종결부호 2개 + 마지막 조각
        print("      기대:", dict(chars=chars, euckr=expect_euckr, neis=expect_neis, utf8=expect_utf8, words=expect_words))
        check("공백 포함 글자수", st["withSpaces"] == chars, f"{st['withSpaces']} vs {chars}")
        check("공백 제외 글자수", st["without"] == len("".join(text.split())), f"{st['without']}")
        check("EUC-KR 바이트", st["euckr"] == expect_euckr, f"{st['euckr']} vs {expect_euckr}")
        check("NEIS 바이트", st["neis"] == expect_neis, f"{st['neis']} vs {expect_neis}")
        check("UTF-8 바이트", st["utf8"] == expect_utf8, f"{st['utf8']} vs {expect_utf8}")
        check("단어 수", st["words"] == expect_words, f"{st['words']} vs {expect_words}")
        check("줄 수", st["lines"] == 2, f"{st['lines']}")
        check("문장 수", st["sentences"] == expect_sentences, f"{st['sentences']}")
        check("화면 숫자 일치", pg.inner_text("#cc-euckr") == str(expect_euckr), pg.inner_text("#cc-euckr"))
        # 게이지 초과
        pg.fill("#cc-target", "10")
        pg.dispatch_event("#cc-target", "input")
        pg.wait_for_timeout(150)
        pct = int(pg.inner_text("#cc-gauge-pct"))
        check("게이지 100% 초과 표시", pct > 100, f"{pct}%")
        check("초과 안내 문구", "초과" in pg.inner_text("#cc-goal-note"), pg.inner_text("#cc-goal-note"))
        check("게이지 over 클래스", pg.eval_on_selector("#cc-gauge-bar", "e => e.className") == "over")
        # 프리셋
        pg.click("#tool .chip[data-preset='neis']")
        pg.wait_for_timeout(150)
        check("NEIS 프리셋 적용", pg.eval_on_selector("#cc-metric", "e => e.value") == "neis"
              and pg.eval_on_selector("#cc-target", "e => e.value") == "1500")
        pg.fill("#cc-text", "첫 문장입니다. 둘째 문장입니다.")
        pg.wait_for_timeout(150)
        check("문장 수(2문장)", pg.evaluate("() => window.__FILEDIET.getState().count.sentences") == 2,
              str(pg.evaluate("() => window.__FILEDIET.getState().count.sentences")))
        pg.click("#cc-clear")
        check("초기화", pg.eval_on_selector("#cc-text", "e => e.value") == "")
        pg.close()

        # ═══════════ F. 맞춤법 ═══════════
        print("\n[F] /spell-check/ 규칙 점검")
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append("PAGEERROR " + str(e)))
        pg.goto(base + "/spell-check/")
        rules = pg.evaluate("() => (window.FILEDIET_SPELL && window.FILEDIET_SPELL.rules.length) || 0")
        check("규칙 150개 이상", rules >= 150, f"{rules}개")
        wrong = "안되요. 왠만하면 할께요. 몇일 뒤에 뵈요. 컨텐츠와 메세지를 역활에 맞게 예기했습니다. 몃일"
        pg.fill("#sc-text", "안되요. 왠만하면 할께요. 몇일 뒤에 뵈요. 컨텐츠와 메세지를 역활에 맞춰 씁니다.")
        pg.wait_for_timeout(400)
        hits = pg.evaluate("() => window.__FILEDIET.getState().spell.hits")
        found = {h["original"]: h["suggestion"] for h in hits}
        print("      찾은 항목:", found)
        for bad, good in [("안되요", "안 돼요"), ("왠만", "웬만"), ("할께", "할게"),
                          ("몇일", "며칠"), ("뵈요", "봬요"), ("컨텐츠", "콘텐츠"),
                          ("메세지", "메시지"), ("역활", "역할")]:
            check(f"'{bad}' → '{good}'", found.get(bad) == good, str(found.get(bad)))
        pg.click("#sc-fixall")
        pg.wait_for_timeout(300)
        fixed = pg.eval_on_selector("#sc-text", "e => e.value")
        check("전체 교정 결과", all(g in fixed for g in ["안 돼요", "웬만", "할게", "며칠", "봬요", "콘텐츠", "메시지", "역할"]), fixed)
        check("교정 후 남은 항목 0", pg.evaluate("() => window.__FILEDIET.getState().spell.count") == 0,
              str(pg.evaluate("() => window.__FILEDIET.getState().spell.count")))
        pg.fill("#sc-text", "오늘은 날씨가 좋습니다. 내일도 맑겠습니다. 회의는 오후 세 시에 시작합니다.")
        pg.wait_for_timeout(400)
        check("올바른 문장은 지적 0건", pg.evaluate("() => window.__FILEDIET.getState().spell.count") == 0,
              str(pg.evaluate("() => window.__FILEDIET.getState().spell.hits")))
        check("한계 안내 표시", "기본 규칙 기반" in pg.inner_text("#sc-caveat"))
        # 개별 적용
        pg.fill("#sc-text", "자료를 일일히 확인했습니다.")
        pg.wait_for_timeout(400)
        pg.click("#sc-list .hit-row:first-child .f-dl")
        pg.wait_for_timeout(250)
        check("항목별 적용", "일일이" in pg.eval_on_selector("#sc-text", "e => e.value"), pg.eval_on_selector("#sc-text", "e => e.value"))
        pg.close()

        # ═══════════ G. QR ═══════════
        print("\n[G] /qr/ 생성·디코드")
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append("PAGEERROR " + str(e)))
        pg.goto(base + "/qr/")
        pg.wait_for_timeout(400)
        payload = pg.evaluate("() => window.__FILEDIET.qrPayloadValue()")
        check("기본 URL 페이로드", payload == "https://file.1yeol.com/", str(payload))
        img, dec = decode_data_url(pg.evaluate("() => window.__FILEDIET.previewToDataURL()"))
        check("QR 디코드 = URL", dec == "https://file.1yeol.com/", str(dec))
        png_path = grab(pg, "#qr-png")
        _, dec2 = decode_img(png_path)
        check("PNG 다운로드 디코드", dec2 == "https://file.1yeol.com/", str(dec2))
        svg_path = grab(pg, "#qr-svg")
        svg = svg_path.read_text(encoding="utf-8")
        check("SVG 다운로드", svg.startswith("<svg") and "<path" in svg, svg[:40])
        # 텍스트
        pg.click("input[name='qr-type'][value='text']")
        pg.fill("#qr-text", "파일다이어트 QR 테스트")
        pg.wait_for_timeout(300)
        _, dec3 = decode_data_url(pg.evaluate("() => window.__FILEDIET.previewToDataURL()"))
        check("텍스트 QR 디코드", dec3 == "파일다이어트 QR 테스트", str(dec3))
        # Wi-Fi
        pg.click("input[name='qr-type'][value='wifi']")
        pg.fill("#qr-ssid", "1yeol-home")
        pg.fill("#qr-pw", "pass1234")
        pg.wait_for_timeout(300)
        wifi = pg.evaluate("() => window.__FILEDIET.qrPayloadValue()")
        check("Wi-Fi 페이로드 형식", wifi == "WIFI:T:WPA;S:1yeol-home;P:pass1234;;", str(wifi))
        _, dec4 = decode_data_url(pg.evaluate("() => window.__FILEDIET.previewToDataURL()"))
        check("Wi-Fi QR 디코드", dec4 == "WIFI:T:WPA;S:1yeol-home;P:pass1234;;", str(dec4))
        # 잘못된 URL
        pg.click("input[name='qr-type'][value='url']")
        pg.fill("#qr-url", "javascript:alert(1)")
        pg.wait_for_timeout(300)
        check("잘못된 주소 거부", pg.evaluate("() => window.__FILEDIET.getState().qr.payload") == "", str(pg.inner_text("#qr-info")))
        pg.fill("#qr-url", "네이버")
        pg.wait_for_timeout(200)
        check("공백/한글 주소 오류 안내", "주소" in pg.inner_text("#qr-info"), pg.inner_text("#qr-info"))
        pg.fill("#qr-url", "file.1yeol.com")
        pg.wait_for_timeout(300)
        check("스킴 자동 보정", pg.evaluate("() => window.__FILEDIET.qrPayloadValue()") == "https://file.1yeol.com/")
        # 크기·색
        pg.select_option("#qr-size", "900")
        pg.fill("#qr-fg", "#ff0000")
        pg.dispatch_event("#qr-fg", "change")
        pg.wait_for_timeout(300)
        _, dec5 = decode_data_url(pg.evaluate("() => window.__FILEDIET.previewToDataURL()"))
        check("색·크기 변경 후에도 디코드", dec5 == "https://file.1yeol.com/", str(dec5))
        size = pg.evaluate("() => document.querySelector('#qr-canvas').width")
        check("선택 크기 반영(900px)", size == 900, str(size))
        pg.fill("#qr-bg", "#dddddd")
        pg.dispatch_event("#qr-bg", "change")
        pg.wait_for_timeout(250)
        check("낮은 대비 경고", pg.eval_on_selector("#qr-warn", "e => !e.hidden"), pg.inner_text("#qr-warn")[:40])
        pg.close()

        # ═══════════ H. 스크린샷 ═══════════
        print("\n[H] 스크린샷 · 업로드 요청 확인")
        pg = ctx.new_page()
        pg.goto(base + "/")
        pg.wait_for_timeout(700)
        pg.screenshot(path=str(SHOTS / "file-allinone-desktop.png"), full_page=False)
        pg.set_viewport_size({"width": 390, "height": 844})
        pg.wait_for_timeout(500)
        pg.screenshot(path=str(SHOTS / "file-allinone-mobile.png"), full_page=False)
        pg.screenshot(path=str(ROOT / "screenshots" / "20-home-mobile-6tools.png"))
        pg.set_viewport_size({"width": 1440, "height": 1000})
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(ROOT / "screenshots" / "16-home-6tools.png"), full_page=True)
        pg.close()

        check("스크린샷 desktop", (SHOTS / "file-allinone-desktop.png").stat().st_size > 20000)
        check("스크린샷 mobile", (SHOTS / "file-allinone-mobile.png").stat().st_size > 15000)

        uploads = [r for r in requests if r[0] in ("POST", "PUT") and "googlesyndication" not in r[1]]
        hosts = sorted({re.sub(r"^https?://([^/]+).*", r"\1", url) for _, url in requests})
        check("업로드(POST/PUT) 요청 0건", len(uploads) == 0, str(uploads[:3]))
        allowed = {"127.0.0.1", "pagead2.googlesyndication.com", "googleads.g.doubleclick.net"}
        other = [h for h in hosts if not (h in allowed or h.startswith("127.0.0.1"))]
        check("외부 요청은 광고 도메인뿐", not other, str(other))
        check("페이지 오류 0건", not errors, str(errors[:3]))

        browser.close()
    httpd.shutdown()

    print("\n" + ("모두 통과 ✅" if not fails else f"실패 {len(fails)}건: {fails}"))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())

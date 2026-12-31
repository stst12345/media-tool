#!/usr/bin/env python3
"""라이브(file.1yeol.com) 검증 — 배포 후 실서버 확인."""
import base64, io, json, pathlib, sys, time
import zxingcpp
from PIL import Image
from playwright.sync_api import sync_playwright

BASE = "https://file.1yeol.com"
SHOTS = pathlib.Path("/workspace/attachments/2026-12-31")
FIX = pathlib.Path(__file__).resolve().parent / "fixtures"
fails = []

def check(name, ok, detail=""):
    ok = bool(ok)
    print(("  PASS " if ok else "  FAIL ") + name + (f" — {detail}" if detail else ""))
    if not ok: fails.append(name)

def decode_b64(data_url):
    raw = base64.b64decode(data_url.split(",", 1)[1])
    img = Image.open(io.BytesIO(raw)).convert("RGB")
    r = zxingcpp.read_barcode(img)
    return r.text if r else None

PATHS = ["/", "/image-compress/", "/webp/", "/pdf-merge/", "/char-count/", "/spell-check/", "/qr/",
         "/en/", "/en/image-compress/", "/en/webp/", "/en/pdf-merge/", "/en/char-count/", "/en/spell-check/", "/en/qr/",
         "/privacy", "/en/privacy"]

with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1440, "height": 1000}, locale="ko-KR", accept_downloads=True)
    pageerrs, consoleerrs = [], []
    for path in PATHS:
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: pageerrs.append(str(e)))
        pg.on("console", lambda m: consoleerrs.append(m.text) if m.type == "error" else None)
        r = pg.goto(BASE + path, wait_until="load")
        pg.wait_for_timeout(500)
        st = pg.evaluate("() => window.__FILEDIET && window.__FILEDIET.version")
        ok = r.status == 200 and st == "2026-12-31"
        if path.startswith("/privacy") or path.startswith("/en/privacy"):
            ok = r.status == 200
        check(f"live {path} 200", ok, f"{r.status} state={st}")
        if not path.startswith("/p") and "/privacy" not in path:
            lds = pg.eval_on_selector_all("script[type='application/ld+json']", "els => els.map(e => e.textContent)")
            good = 0
            for raw in lds:
                try: json.loads(raw); good += 1
                except Exception: pass
            check(f"live {path} JSON-LD", lds and good == len(lds), f"{good}/{len(lds)}")
            html = pg.content()
            check(f"live {path} 애드센스 3슬롯", html.count('data-ad-slot="1132751591"') == 3 and "adsbygoogle.js?client=ca-pub-3132562341790872" in html,
                  str(html.count('data-ad-slot="1132751591"')))
        pg.close()

    # 글자수
    pg = ctx.new_page(); pg.goto(BASE + "/char-count/"); pg.wait_for_timeout(400)
    t = "자기소개서를 씁니다.\n두 번째 줄입니다. Hello 123"
    pg.fill("#cc-text", t); pg.wait_for_timeout(250)
    st = pg.evaluate("() => window.__FILEDIET.getState().count")
    check("live 글자수(공백 포함)", st["withSpaces"] == len(t), str(st["withSpaces"]))
    check("live NEIS 바이트", st["neis"] == 65, str(st["neis"]))
    pg.close()

    # 맞춤법
    pg = ctx.new_page(); pg.goto(BASE + "/spell-check/"); pg.wait_for_timeout(400)
    pg.fill("#sc-text", "안되요. 왠만하면 할께요. 몇일 뒤에 뵈요. 컨텐츠와 메세지를 역활에 맞춰 씁니다.")
    pg.wait_for_timeout(500)
    n = pg.evaluate("() => window.__FILEDIET.getState().spell.count")
    pg.click("#sc-fixall"); pg.wait_for_timeout(300)
    fixed = pg.eval_on_selector("#sc-text", "e => e.value")
    check("live 맞춤법 검출 8건", n >= 8, str(n))
    check("live 맞춤법 교정", "안 돼요" in fixed and "웬만" in fixed and "며칠" in fixed and "콘텐츠" in fixed, fixed)
    pg.close()

    # QR
    pg = ctx.new_page(); pg.goto(BASE + "/qr/"); pg.wait_for_timeout(600)
    dec = decode_b64(pg.evaluate("() => window.__FILEDIET.previewToDataURL()"))
    check("live QR 디코드", dec == "https://file.1yeol.com/", str(dec))
    pg.close()

    # 사진 압축
    pg = ctx.new_page(); pg.goto(BASE + "/image-compress/"); pg.wait_for_timeout(400)
    pg.set_input_files("#shrink-input", str(FIX / "photo_big.jpg"))
    pg.wait_for_function("() => { const s = window.__FILEDIET.getState(); return s.shrink.length && s.run.shrinkDone === s.run.shrinkStarted && s.shrink.every(x => x.done || x.error); }", timeout=90000)
    s0 = pg.evaluate("() => window.__FILEDIET.getState().shrink[0]")
    check("live 사진 압축 200KB 이하", s0["out"] <= 200 * 1024, f"{s0['out']:,}B {s0['w']}×{s0['h']}")
    pg.close()

    # 스크린샷 (실서버)
    SHOTS.mkdir(parents=True, exist_ok=True)
    pg = ctx.new_page(); pg.goto(BASE + "/", wait_until="load"); pg.wait_for_timeout(1500)
    pg.screenshot(path=str(SHOTS / "file-allinone-desktop.png"))
    pg.screenshot(path=str(SHOTS / "file-allinone-desktop-full.png"), full_page=True)
    pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(900)
    pg.screenshot(path=str(SHOTS / "file-allinone-mobile.png"))
    pg.screenshot(path=str(SHOTS / "file-allinone-mobile-full.png"), full_page=True)
    pg.close()
    pg = ctx.new_page(); pg.set_viewport_size({"width": 1440, "height": 1000})
    for name, path in [("file-tool-qr", "/qr/"), ("file-tool-spell", "/spell-check/"), ("file-tool-char", "/char-count/"), ("file-tool-pdf", "/pdf-merge/")]:
        pg.goto(BASE + path, wait_until="load"); pg.wait_for_timeout(1200)
        pg.screenshot(path=str(SHOTS / f"{name}.png")); 
    pg.close()
    b.close()

check("live JS 예외 0", not pageerrs, str(pageerrs[:3]))
site_errs = [e for e in consoleerrs if "Failed to load resource" not in e]
check("live 콘솔 오류 0(광고 네트워크 제외)", not site_errs, str(site_errs[:3]))
print("      (광고 네트워크 리소스 실패", len(consoleerrs) - len(site_errs), "건은 헤드리스 환경 특성)")
print("\n" + ("라이브 검증 모두 통과 ✅" if not fails else f"실패 {len(fails)}건: {fails}"))
sys.exit(1 if fails else 0)

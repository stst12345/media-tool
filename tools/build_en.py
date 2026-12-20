#!/usr/bin/env python3
"""en/index.html 정적 영문 페이지 생성기.

index.html(한국어 원본)을 브라우저에서 ?lang=en 으로 렌더한 뒤 그 DOM을 그대로
저장해 /en/ 정적 페이지를 만든다. 런타임 JS(app.js + i18n.js)와 같은 번역을
사용하므로 두 페이지의 문구·메타·JSON-LD가 항상 일치한다.

실행:
  LD_LIBRARY_PATH=/workspace/.libs/usr/lib/x86_64-linux-gnu python3 tools/build_en.py
"""
import functools
import http.server
import pathlib
import re
import socketserver
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "en" / "index.html"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(ROOT))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def main():
    httpd = serve()
    url = f"http://127.0.0.1:{httpd.server_address[1]}/"
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 1440, "height": 1000}, locale="en-US")

        def route(r):
            u = r.request.url
            if "127.0.0.1" in u:
                r.continue_()
            elif "googlesyndication.com" in u or "doubleclick.net" in u or "google.com" in u:
                r.fulfill(status=200, content_type="application/javascript", body="/* ad blocked in build */")
            else:
                r.abort()

        ctx.route("**/*", route)
        pg = ctx.new_page()
        pg.goto(url + "?lang=en")
        pg.wait_for_function(
            "() => document.documentElement.lang === 'en' && document.title.indexOf('FileDiet') >= 0",
            timeout=15000,
        )
        pg.wait_for_timeout(300)
        state = pg.evaluate("() => window.__FILEDIET && window.__FILEDIET.getState().lang")
        if state != "en":
            raise SystemExit(f"EN 렌더 실패: lang={state!r}")
        html = pg.evaluate("() => '<!doctype html>\\n' + document.documentElement.outerHTML")
        ctx.close()
        b.close()
    httpd.shutdown()

    # 한국어 주석은 정적 영문 페이지에서 제거한다 (화면·SEO에는 영향 없음).
    html = re.sub(r"<!--[\s\S]*?-->", "", html)
    # /en/ 하위 경로에서도 동작하도록 정적 자산 경로를 루트 기준으로 바꾼다.
    html = html.replace('href="style.css?', 'href="/style.css?')
    html = html.replace('src="i18n.js?', 'src="/i18n.js?')
    html = html.replace('src="app.js?', 'src="/app.js?')
    html = html.replace('src="vendor/', 'src="/vendor/')

    # 방문자 브라우저에서 JS가 즉시 같은 EN 상태로 하이드레이션하도록 언어/URL 단서를 확인.
    if '<html lang="en"' not in html:
        raise SystemExit("생성된 HTML에 <html lang=\"en\"> 이 없습니다.")
    if "https://file.1yeol.com/en/" not in html:
        raise SystemExit("생성된 HTML에 영문 canonical URL 이 없습니다.")
    if re.search(r"[\uac00-\ud7a3]", re.sub(r"<script[\s\S]*?</script>", "", html)):
        raise SystemExit("영문 정적 페이지에 한글 잔여 문자열이 있습니다.")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)} ({len(html.encode('utf-8')):,} bytes)")


if __name__ == "__main__":
    main()

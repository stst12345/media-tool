#!/usr/bin/env python3
"""파일다이어트 — ko/en 정적 페이지·sitemap·robots·i18n.js 생성.

실행: python3 tools/build_site.py
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

from content import PAGE  # noqa: E402
from content2 import PAGE2  # noqa: E402
from strings import STRINGS  # noqa: E402
import markup  # noqa: E402
import shell  # noqa: E402

ALL = {**PAGE, **PAGE2}
ORDER = ["", "image-compress", "webp", "pdf-merge", "char-count", "spell-check", "qr"]
LANGS = ("ko", "en")


def ld_graph(lang, slug, d):
    graph = [shell.app_ld(lang, slug, d["ld_name"], d["ld_desc"], d["features"])]
    graph.append(shell.faq_ld(d["faqs"]))
    graph.append(shell.howto_ld(lang, ("이렇게 쓰면 됩니다" if lang == "ko" else "How to use it") + " — " + d["ld_name"], d["steps"]))
    graph.append(shell.breadcrumb(lang, slug, d["ld_name"]))
    return {"@context": "https://schema.org", "@graph": graph}


def out_path(lang, slug):
    base = ROOT if lang == "ko" else ROOT / "en"
    if not slug:
        return base / "index.html"
    return base / slug / "index.html"


def render(lang, slug):
    d = ALL[slug][lang]
    body = markup.home_body(lang, d) if slug == "" else markup.tool_body(lang, slug, d)
    html = (
        shell.head(
            lang,
            slug=slug,
            title=d["title"],
            desc=d["desc"],
            keywords=d["keywords"],
            og_title=d["title"],
            og_desc=d["desc"],
            ld=shell.jsonld(ld_graph(lang, slug, d)),
        )
        + "\n"
        + shell.header(lang, slug)
        + "\n"
        + body
        + shell.footer(lang)
    )
    return html


def write_sitemap():
    rows = []
    for lang in LANGS:
        for slug in ORDER:
            alt = "".join(
                f'\n    <xhtml:link rel="alternate" hreflang="{l}" href="{shell.page_url(l, slug)}"/>'
                for l in LANGS)
            alt += f'\n    <xhtml:link rel="alternate" hreflang="x-default" href="{shell.page_url("ko", slug)}"/>'
            rows.append(f"""  <url>
    <loc>{shell.page_url(lang, slug)}</loc>
    <lastmod>2026-12-31</lastmod>
    <changefreq>{'weekly' if slug == '' else 'monthly'}</changefreq>
    <priority>{'1.0' if slug == '' else '0.8'}</priority>{alt}
  </url>""")
    # 개인정보처리방침 (확장자 없이 제공)
    for lang in LANGS:
        priv = shell.BASE + "/privacy" if lang == "ko" else shell.BASE + "/en/privacy"
        rows.append(f"""  <url>
    <loc>{priv}</loc>
    <lastmod>2026-12-31</lastmod>
    <changefreq>yearly</changefreq>
    <priority>0.3</priority>
  </url>""")
    xml = ('<?xml version="1.0" encoding="UTF-8"?>\n'
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n'
           '        xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
           + "\n".join(rows) + "\n</urlset>\n")
    (ROOT / "sitemap.xml").write_text(xml, encoding="utf-8")


def write_i18n():
    """런타임 문구 사전(i18n.js)을 strings.py 에서 생성."""
    lines = ["/* 파일다이어트 — 도구 실행 중 문구(태그·오류·안내) 사전.",
             "   정적 페이지 문구는 tools/build_site.py 가 미리 렌더한다. 수정은 tools/strings.py 에서. */",
             "(function () {", "  'use strict';", ""]
    for lang in LANGS:
        lines.append("  const %s = {" % lang)
        items = list(STRINGS[lang].items())
        for i, (k, v) in enumerate(items):
            esc = v.replace("\\", "\\\\").replace("'", "\\'")
            lines.append("    '%s': '%s'%s" % (k, esc, "," if i < len(items) - 1 else ""))
        lines.append("  };")
        lines.append("")
    lines.append("  window.FILEDIET_I18N = { ko: ko, en: en };")
    lines.append("})();")
    lines.append("")
    (ROOT / "i18n.js").write_text("\n".join(lines), encoding="utf-8")


def main():
    for lang in LANGS:
        for slug in ORDER:
            p = out_path(lang, slug)
            p.parent.mkdir(parents=True, exist_ok=True)
            html = render(lang, slug)
            p.write_text(html, encoding="utf-8")
            print("wrote", p.relative_to(ROOT), len(html))
    write_sitemap()
    write_i18n()
    print("wrote sitemap.xml, i18n.js")


if __name__ == "__main__":
    main()

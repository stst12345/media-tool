#!/usr/bin/env python3
"""파일다이어트 사이트 생성기 — 공통 껍데기(헤드·헤더·푸터·광고)와 허브 페이지.

- 페이지 정의: PAGES(여기) + tools/pages_tools.py(도구 6종)
- 빌드: tools/build_site.py 가 ko/en 정적 HTML, sitemap.xml, robots.txt, _headers, i18n.js 를 쓴다.
- 모든 페이지는 언어별로 완성된 HTML을 미리 만들어 두므로 JS 없이도 본문·메타가 온전하다.
"""
import json

BASE = "https://file.1yeol.com"
ADS_CLIENT = "ca-pub-3132562341790872"
ADS_SLOT = "1132751591"
NAVER_VERIFY = "2537a7cd0764a9526de662a5857aba3e76c65d10"
ASSET_V = "20261231b"
BRAND = {"ko": "파일다이어트", "en": "FileDiet"}
BRAND_TAG = {"ko": "사진·PDF·글자·QR 도구", "en": "Photo · PDF · text · QR tools"}

# (slug, ko 라벨, en 라벨)
NAV = [
    ("", "홈", "Home"),
    ("image-compress", "사진 압축", "Compress"),
    ("webp", "WebP 변환", "WebP"),
    ("pdf-merge", "PDF 합치기", "PDF"),
    ("char-count", "글자수 세기", "Char count"),
    ("spell-check", "맞춤법 점검", "Spell check"),
    ("qr", "QR 생성", "QR"),
]

TOOL_LABELS = {
    "image-compress": {"ko": "사진 용량 줄이기", "en": "Compress photos"},
    "webp": {"ko": "WebP 변환", "en": "Convert to WebP"},
    "pdf-merge": {"ko": "PDF 합치기·나누기", "en": "Merge & split PDFs"},
    "char-count": {"ko": "글자수 세기", "en": "Character counter"},
    "spell-check": {"ko": "맞춤법·띄어쓰기 점검", "en": "Spelling & spacing check"},
    "qr": {"ko": "QR코드 생성", "en": "QR code generator"},
}


def page_url(lang, slug=""):
    if lang == "ko":
        return BASE + "/" + (slug + "/" if slug else "")
    return BASE + "/en/" + (slug + "/" if slug else "")


def sibling(lang, slug):
    """같은 페이지의 다른 언어 URL."""
    other = "en" if lang == "ko" else "ko"
    return page_url(other, slug)


def ad_block(lang, label):
    lbl = "광고" if lang == "ko" else "AD"
    return f"""    <aside class="ad-wrap" aria-label="{lbl}">
      <ins class="adsbygoogle" style="display:block" data-ad-client="{ADS_CLIENT}"
           data-ad-slot="{ADS_SLOT}" data-ad-format="auto" data-full-width-responsive="true"></ins>
      <script>(adsbygoogle = window.adsbygoogle || []).push({{}});</script>
    </aside>"""


def jsonld(data):
    return ('<script type="application/ld+json">\n'
            + json.dumps(data, ensure_ascii=False, indent=2)
            + "\n</script>")


def head(lang, *, slug, title, desc, keywords, og_title, og_desc, ld, extra=""):
    canon = page_url(lang, slug)
    ko = page_url("ko", slug)
    en = page_url("en", slug)
    html_lang = "ko" if lang == "ko" else "en"
    og_locale = "ko_KR" if lang == "ko" else "en_US"
    og_alt = "en_US" if lang == "ko" else "ko_KR"
    brand = BRAND[lang]
    return f"""<!doctype html>
<html lang="{html_lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0e4a43">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta name="keywords" content="{keywords}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta name="naver-site-verification" content="{NAVER_VERIFY}" />
<link rel="canonical" href="{canon}">
<link rel="alternate" hreflang="ko" href="{ko}">
<link rel="alternate" hreflang="en" href="{en}">
<link rel="alternate" hreflang="x-default" href="{ko}">
<meta property="og:type" content="website">
<meta property="og:locale" content="{og_locale}">
<meta property="og:locale:alternate" content="{og_alt}">
<meta property="og:site_name" content="{brand}">
<meta property="og:title" content="{og_title}">
<meta property="og:description" content="{og_desc}">
<meta property="og:url" content="{canon}">
<meta property="og:image" content="{BASE}/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{og_title}">
<meta name="twitter:description" content="{og_desc}">
<meta name="twitter:image" content="{BASE}/og-image.png">
{extra}<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%230e4a43'/%3E%3Cpath d='M32 14v26m0 0 9-9m-9 9-9-9' fill='none' stroke='%23f4c15d' stroke-width='4.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3Cpath d='M18 46h28' stroke='%23f4c15d' stroke-width='4.5' stroke-linecap='round'/%3E%3C/svg%3E">
<link rel="stylesheet" href="/style.css?v={ASSET_V}">
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client={ADS_CLIENT}" crossorigin="anonymous"></script>
{ld}
</head>"""


def brand_icon(cls="brand-mark"):
    return (f'<span class="{cls}" aria-hidden="true">'
            '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" '
            'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
            '<path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5"/><path d="M5 19h14"/></svg></span>')


def header(lang, slug):
    nav_items = []
    for s, ko, en in NAV:
        label = ko if lang == "ko" else en
        href = page_url(lang, s).replace(BASE, "") or "/"
        cls = ' class="is-here"' if s == slug else ""
        nav_items.append(f'<a href="{href}"{cls}>{label}</a>')
    nav = "\n      ".join(nav_items)
    other_href = sibling(lang, slug).replace(BASE, "")
    if lang == "ko":
        lang_switch = (f'<a class="lang-btn" href="{other_href}" aria-pressed="true" aria-label="한국어로 보기">KR</a>'
                       '<span class="lang-sep" aria-hidden="true">/</span>'
                       f'<a class="lang-btn" href="{other_href}" hreflang="en" aria-label="영어로 보기">EN</a>')
        # KR 은 현재 페이지 자신으로
        self_href = page_url(lang, slug).replace(BASE, "") or "/"
        lang_switch = (f'<a class="lang-btn" href="{self_href}" aria-pressed="true" aria-current="page">KR</a>'
                       '<span class="lang-sep" aria-hidden="true">/</span>'
                       f'<a class="lang-btn" href="{other_href}" hreflang="en">EN</a>')
        badge = "서버 전송 0"
        skip = "본문으로 바로가기"
        navlabel = "주요 메뉴"
        brand_home = "파일다이어트 홈"
    else:
        self_href = page_url(lang, slug).replace(BASE, "") or "/"
        lang_switch = (f'<a class="lang-btn" href="{sibling("ko", slug).replace(BASE, "")}" hreflang="ko">KR</a>'
                       '<span class="lang-sep" aria-hidden="true">/</span>'
                       f'<a class="lang-btn" href="{self_href}" aria-pressed="true" aria-current="page">EN</a>')
        badge = "No upload"
        skip = "Skip to content"
        navlabel = "Main menu"
        brand_home = "FileDiet home"
    mob_items = []
    for s_, ko_, en_ in NAV:
        label2 = ko_ if lang == "ko" else en_
        href2 = page_url(lang, s_).replace(BASE, "") or "/"
        cls2 = ' class="is-here"' if s_ == slug else ""
        mob_items.append(f'<a href="{href2}"{cls2}>{label2}</a>')
    mob_items = "".join(mob_items)
    brand = BRAND[lang]
    return f"""<body id="top" data-page="{slug or 'home'}">
<a class="skip-link" href="#main">{skip}</a>

<header class="site-head">
  <div class="wrap head-in">
    <a class="brand" href="{'/' if lang == 'ko' else '/en/'}" aria-label="{brand_home}">
      {brand_icon()}
      <span class="brand-text">{brand}</span>
    </a>
    <nav class="head-nav" aria-label="{navlabel}">
      {nav}
    </nav>
    <span class="head-badge" title="{'파일 전송 없음' if lang == 'ko' else 'No file is uploaded'}">{badge}</span>
    <div class="lang-switch" role="group" aria-label="{'언어' if lang == 'ko' else 'Language'}">
      {lang_switch}
    </div>
    <nav class="mob-nav" aria-label="{navlabel}">
      {mob_items}
    </nav>
  </div>
</header>

<main id="main">"""


def footer(lang):
    if lang == "ko":
        note = ("사진·PDF·글자·QR 도구입니다. 모든 처리는 이용자의 브라우저에서 이루어지며 파일과 입력 내용은 서버로 전송·저장되지 않습니다. "
                "결과의 화질·용량은 원본과 설정에 따라 달라지므로, 중요한 제출 전에는 내려받은 파일을 한 번 열어 확인하세요.")
        sources = ("<li>이미지 처리 <span>브라우저 Canvas API</span></li>"
                   "<li>PDF 처리 <span>pdf-lib (MIT)</span></li>"
                   "<li>ZIP 묶기 <span>JSZip (MIT)</span></li>"
                   "<li>QR 생성 <span>qrcode (MIT)</span></li>")
        copy = "© 2026 파일다이어트 · 파일과 글은 이 브라우저 안에서만 처리됩니다."
        privacy = '<a href="/privacy">개인정보처리방침</a>'
        more = ('<p class="foot-more">함께 쓰면 좋은 곳 — '
                '<a href="https://text.1yeol.com/" target="_blank" rel="noopener">글자수·바이트 세기 text.1yeol.com</a> · '
                '<a href="https://qr.1yeol.com/" target="_blank" rel="noopener">만료 없는 QR qr.1yeol.com</a> · '
                '<a href="https://hub.1yeol.com/" target="_blank" rel="noopener">모두의 도구함 hub.1yeol.com</a></p>')
        home = "/"
    else:
        note = ("Photo, PDF, text and QR tools. Everything runs in your browser and no file or text is uploaded or stored. "
                "Quality and size depend on the original and settings — open your downloaded file once before an important submission.")
        sources = ("<li>Image processing <span>Browser Canvas API</span></li>"
                   "<li>PDF processing <span>pdf-lib (MIT)</span></li>"
                   "<li>ZIP packaging <span>JSZip (MIT)</span></li>"
                   "<li>QR generation <span>qrcode (MIT)</span></li>")
        copy = "© 2026 FileDiet · Files and text are processed only in your browser."
        privacy = '<a href="/en/privacy">Privacy Policy</a>'
        more = ('<p class="foot-more">Also useful — '
                '<a href="https://text.1yeol.com/en/" target="_blank" rel="noopener">text.1yeol.com</a> · '
                '<a href="https://qr.1yeol.com/en/" target="_blank" rel="noopener">qr.1yeol.com</a> · '
                '<a href="https://hub.1yeol.com/en/" target="_blank" rel="noopener">hub.1yeol.com</a></p>')
        home = "/en/"
    return f"""
</main>

<footer class="site-foot">
  <div class="wrap foot-in">
    <div class="foot-brand">
      {brand_icon()}
      <span>{BRAND[lang]}</span>
    </div>
    <p class="foot-note">{note}</p>
    <ul class="foot-sources">
      {sources}
    </ul>
    {more}
    <p class="foot-copy">{copy}</p>
    <p class="foot-legal">{privacy} · <a href="{home}">{'홈' if lang == 'ko' else 'Home'}</a></p>
  </div>
</footer>

<script src="/vendor/pdf-lib.min.js?v={ASSET_V}" defer></script>
<script src="/vendor/jszip.min.js?v={ASSET_V}" defer></script>
<script src="/vendor/qrcode.min.js?v={ASSET_V}" defer></script>
<script src="/i18n.js?v={ASSET_V}" defer></script>
<script src="/spell-rules.js?v={ASSET_V}" defer></script>
<script src="/app.js?v={ASSET_V}" defer></script>
</body>
</html>
"""


def breadcrumb(lang, slug, name):
    items = [{"@type": "ListItem", "position": 1, "name": "홈" if lang == "ko" else "Home",
              "item": page_url(lang, "")}]
    if slug:
        items.append({"@type": "ListItem", "position": 2, "name": name,
                      "item": page_url(lang, slug)})
    return {"@type": "BreadcrumbList", "@id": page_url(lang, slug) + "#breadcrumb", "itemListElement": items}


def visible_crumbs(lang, slug, name):
    if not slug:
        return ""
    home = "/" if lang == "ko" else "/en/"
    sep = "›"
    return (f'<nav class="crumbs" aria-label="{"현재 위치" if lang == "ko" else "Breadcrumb"}">'
            f'<a href="{home}">{"홈" if lang == "ko" else "Home"}</a>'
            f'<span aria-hidden="true">{sep}</span><span aria-current="page">{name}</span></nav>')


def howto_ld(lang, name, steps):
    return {
        "@type": "HowTo",
        "@id": page_url(lang, "") + "#howto-" + name,
        "name": name,
        "inLanguage": "ko" if lang == "ko" else "en",
        "step": [{"@type": "HowToStep", "position": i + 1, "name": s[0], "text": s[1]}
                 for i, s in enumerate(steps)],
    }


def faq_ld(faqs):
    return {"@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}}
        for q, a in faqs]}


def app_ld(lang, slug, name, desc, features, category="UtilitiesApplication"):
    return {
        "@type": ["WebApplication", "SoftwareApplication"],
        "@id": page_url(lang, slug) + "#app",
        "name": name,
        "url": page_url(lang, slug),
        "applicationCategory": category,
        "operatingSystem": "Web",
        "inLanguage": "ko" if lang == "ko" else "en",
        "browserRequirements": ("JavaScript와 Canvas를 지원하는 최신 브라우저 (Chrome, Edge, Safari, Firefox)"
                                if lang == "ko" else
                                "A modern browser with JavaScript and Canvas (Chrome, Edge, Safari, Firefox)"),
        "description": desc,
        "isAccessibleForFree": True,
        "offers": {"@type": "Offer", "price": "0", "priceCurrency": "KRW" if lang == "ko" else "USD"},
        "featureList": features,
        "publisher": {"@type": "Organization", "name": BRAND[lang], "url": BASE + "/"},
    }


def section_tldr(lang, text):
    title = "3초 요약" if lang == "ko" else "Quick answer"
    return f"""      <div class="tldr">
        <p class="tldr-label">{title}</p>
        <p>{text}</p>
      </div>"""


def section_table(lang, caption, headers, rows, fine=""):
    th = "".join(f'<th scope="col">{h}</th>' for h in headers)
    body = "\n".join(
        "<tr>" + f'<th scope="row">{r[0]}</th>' + "".join(f"<td>{c}</td>" for c in r[1:]) + "</tr>"
        for r in rows)
    fine_html = f'\n      <p class="fine">{fine}</p>' if fine else ""
    return f"""      <div class="tip-table-wrap">
        <table class="tip-table">
          <caption>{caption}</caption>
          <thead>
            <tr>{th}</tr>
          </thead>
          <tbody>
            {body}
          </tbody>
        </table>
      </div>{fine_html}"""


def section_steps(lang, steps):
    title = "이렇게 쓰면 됩니다" if lang == "ko" else "How to use it"
    items = "".join(f"<li><b>{i+1}.</b> {s}</li>" for i, s in enumerate(steps))
    return f"""      <div class="steps-box">
        <h3>{title}</h3>
        <ol class="steps">{items}</ol>
      </div>"""


def section_related(lang, slug):
    title = "다른 도구" if lang == "ko" else "Other tools"
    links = []
    for s, ko, en in NAV:
        if s in ("", slug):
            continue
        label = TOOL_LABELS[s][lang]
        links.append(f'<a href="{page_url(lang, s).replace(BASE, "")}">{label}</a>')
    ext = []
    if lang == "ko":
        ext = ['<a href="https://text.1yeol.com/" target="_blank" rel="noopener">글자수·바이트 세기 (text.1yeol.com)</a>',
               '<a href="https://qr.1yeol.com/" target="_blank" rel="noopener">만료 없는 QR 생성기 (qr.1yeol.com)</a>',
               '<a href="https://hub.1yeol.com/" target="_blank" rel="noopener">모두의 도구함 (hub.1yeol.com)</a>']
        lead = ("이 밖에 글자수·바이트만 빠르게 세고 싶다면 <a href=\"https://text.1yeol.com/\">text.1yeol.com</a>, "
                "QR만 만들고 싶다면 <a href=\"https://qr.1yeol.com/\">qr.1yeol.com</a>에서 같은 방식(브라우저 로컬)으로 쓸 수 있습니다. "
                "도구가 30가지 넘게 모인 목록은 <a href=\"https://hub.1yeol.com/\">hub.1yeol.com</a>에 있습니다.")
    else:
        ext = ['<a href="https://text.1yeol.com/en/" target="_blank" rel="noopener">text.1yeol.com</a>',
               '<a href="https://qr.1yeol.com/en/" target="_blank" rel="noopener">qr.1yeol.com</a>',
               '<a href="https://hub.1yeol.com/en/" target="_blank" rel="noopener">hub.1yeol.com</a>']
        lead = ("For character and byte counts alone, <a href=\"https://text.1yeol.com/en/\">text.1yeol.com</a> does the same thing, and "
                "<a href=\"https://qr.1yeol.com/en/\">qr.1yeol.com</a> is the dedicated QR generator — both run fully in your browser. "
                "See <a href=\"https://hub.1yeol.com/en/\">hub.1yeol.com</a> for the full list of tools.")
    return f"""      <div class="related-box">
        <h3>{title}</h3>
        <div class="related-links">{''.join(links)}{''.join(ext)}</div>
        <p class="fine">{lead}</p>
      </div>"""


def section_faq(lang, faqs, slug=""):
    title = "자주 묻는 질문" if lang == "ko" else "Frequently asked questions"
    items = []
    for i, (q, a) in enumerate(faqs):
        open_attr = " open" if i == 0 else ""
        items.append(f"""        <details class="faq-item"{open_attr}>
          <summary><span>{q}</span><span class="faq-icon" aria-hidden="true"></span></summary>
          <div class="faq-body"><p>{a}</p></div>
        </details>""")
    return f"""  <section id="faq" class="section alt">
    <div class="wrap">
      <div class="sec-head">
        <span class="sec-num">FAQ</span>
        <div>
          <h2>{title}</h2>
          <p>{'실제로 가장 많이 나오는 질문만 모았습니다.' if lang == 'ko' else 'The questions that come up most.'}</p>
        </div>
      </div>
      <div class="faq-list">
{chr(10).join(items)}
      </div>
    </div>
  </section>"""


def safety_section(lang):
    if lang == "ko":
        h = "그래서, 파일이 어디로 가나요? <span class=\"h2-sub\">가지 않습니다</span>"
        lead = ("사진과 PDF, 자소서에는 얼굴·주민등록번호·계약 내용이 담겨 있습니다. 그래서 이 사이트는 파일과 글을 "
                "어디에도 보내지 않는 방식으로 만들었습니다.")
        cards = [
            ("처리는 내 브라우저가 합니다",
             "압축·변환은 브라우저에 이미 들어 있는 <strong>Canvas</strong>, PDF는 이 페이지에 함께 실려 오는 라이브러리가 담당합니다. 내 컴퓨터의 CPU가 일합니다."),
            ("업로드 요청이 생기지 않습니다",
             "파일을 읽고 쓰는 동안 서버로 보내는 요청이 하나도 만들어지지 않습니다. 개발자 도구의 <strong>Network</strong> 탭에서 직접 확인할 수 있습니다."),
            ("남는 것도 없습니다",
             "올린 파일도 결과도 서버에 저장되지 않고, 새로고침하면 브라우저 메모리에서 사라집니다."),
        ]
        strip = ("<strong>확인 방법</strong> — 페이지에서 <kbd>F12</kbd>(맥은 <kbd>⌥⌘I</kbd>)를 눌러 개발자 도구를 열고 "
                 "<em>Network</em> 탭에서 <em>Fetch/XHR</em>을 골라 두세요. 파일을 넣고 처리해도 업로드 요청이 하나도 생기지 않습니다.")
    else:
        h = "So where do my files go? <span class=\"h2-sub\">Nowhere</span>"
        lead = ("Photos, PDFs and cover letters carry faces, ID numbers and contract details. That is why this site is built "
                "so that no file or text is ever sent anywhere.")
        cards = [
            ("Your browser does the work",
             "Compression and conversion use the browser's built-in <strong>Canvas</strong>; PDF work uses a library that ships with this page. Your own CPU does the job."),
            ("No upload requests are made",
             "While files are read and written, not one request leaves for a server. You can confirm it in the <strong>Network</strong> tab of your dev tools."),
            ("Nothing is left behind",
             "Neither files nor results are stored on a server; a refresh clears them from browser memory."),
        ]
        strip = ("<strong>How to check</strong> — Press <kbd>F12</kbd> (<kbd>⌥⌘I</kbd> on Mac), open the developer tools and pick "
                 "<em>Fetch/XHR</em> in <em>Network</em>. Add a file and process it; no upload request appears.")
    cards_html = "\n".join(
        f"""        <article class="how-card">
          <span class="how-ico" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4.5 6v6c0 4.3 3.1 7.6 7.5 9 4.4-1.4 7.5-4.7 7.5-9V6z"/><path d="m9 12 2.2 2.2L15.5 10"/></svg>
          </span>
          <h3>{c[0]}</h3>
          <p>{c[1]}</p>
        </article>""" for c in cards)
    return f"""  <section id="how" class="section">
    <div class="wrap">
      <div class="sec-head">
        <span class="sec-num">SAFE</span>
        <div>
          <h2>{h}</h2>
          <p>{lead}</p>
        </div>
      </div>
      <div class="how-grid">
{cards_html}
      </div>
      <div class="how-strip">
        <p>{strip}</p>
      </div>
    </div>
  </section>"""

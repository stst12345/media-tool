#!/usr/bin/env python3
"""파일다이어트 — 페이지 본문 마크업 생성 (도구 UI + 섹션)."""
from shell import (ad_block, breadcrumb, brand_icon, howto_ld, page_url, section_faq,
                   section_related, section_steps, section_table, section_tldr, safety_section,
                   TOOL_LABELS, BASE, faq_ld, app_ld, howto_ld, visible_crumbs)
from strings import STRINGS


def S(lang, key):
    return STRINGS[lang][key]

EYEBROW = {
    "ko": {
        "default": "올리기 전에 한 번 깎으세요",
        "char-count": "붙여넣으면 바로 세어 드립니다",
        "spell-check": "제출 전에 한 번 훑어보세요",
        "qr": "만료 없는 정적 QR",
    },
    "en": {
        "default": "Lighten it before you upload",
        "char-count": "Paste it and see the count",
        "spell-check": "One last read before you send",
        "qr": "Static, no expiry",
    },
}


def hero(lang, slug, d, cta=None):
    crumbs = visible_crumbs(lang, slug, TOOL_LABELS.get(slug, {lang: d["h1"]})[lang]) if slug else ""
    if cta is None:
        if lang == "ko":
            cta = ('<a class="btn btn-primary" href="#tool">도구 바로 쓰기</a>'
                   '<a class="btn btn-ghost" href="#compare">한눈에 비교</a>')
        else:
            cta = ('<a class="btn btn-primary" href="#tool">Open the tool</a>'
                   '<a class="btn btn-ghost" href="#compare">Compare at a glance</a>')
    facts = ""
    if lang == "ko":
        facts = ('<li><span>0 B</span>서버로 간 파일</li><li><span>0원</span>회원가입·이용료</li>'
                 '<li><span>즉시</span>브라우저에서 처리</li>')
    else:
        facts = ('<li><span>0 B</span>uploaded</li><li><span>Free</span>no sign-up</li>'
                 '<li><span>Instant</span>runs in your browser</li>')
    has_side = " has-side" if slug == "" else ""
    return f"""  <section class="hero">
    <div class="wrap{has_side}">
      {crumbs}
      <div class="hero-main">
      <div class="hero-copy">
        <p class="eyebrow">{EYEBROW[lang][slug if slug in EYEBROW[lang] else 'default']}</p>
        <h1>{d['h1']}</h1>
        <p class="hero-lead">{d['lead']}</p>
        <div class="hero-cta">{cta}</div>
        <ul class="hero-facts">{facts}</ul>
      </div>
      {section_tldr(lang, d['tldr'])}
      </div>
      {hero_side(lang) if slug == '' else ''}
    </div>
  </section>"""


def hero_side(lang):
    """홈 히어로 오른쪽 — 전송 0 B 모니터 + 6종 목록."""
    if lang == "ko":
        head, cap, note = "전송 모니터", "서버로 올라간 파일", "업로드 <b>0 B</b> · 회원가입 <b>없음</b>"
        rows = [("사진 압축", "100KB"), ("WebP 변환", "PNG↔JPG"), ("PDF", "병합·나누기"),
                ("글자수", "NEIS·EUC-KR"), ("맞춤법", "200규칙"), ("QR", "URL·Wi-Fi")]
    else:
        head, cap, note = "Upload monitor", "files sent to a server", "Upload <b>0 B</b> · Sign-up <b>none</b>"
        rows = [("Compress", "100KB"), ("WebP", "PNG↔JPG"), ("PDF", "merge·split"),
                ("Count", "NEIS·EUC-KR"), ("Spelling", "200 rules"), ("QR", "URL·Wi-Fi")]
    chips = "".join(f'<span class="hs-chip"><b>{a}</b>{b}</span>' for a, b in rows)
    live = "실시간" if lang == "ko" else "Live"
    return f"""      <div class="hero-side" aria-hidden="true">
        <div class="hs-card">
          <div class="hs-head"><span class="mon-dot"></span>{head}<span class="hs-live">{live}</span></div>
          <p class="hs-zero">0<small>{'개' if lang == 'ko' else 'files'}</small></p>
          <p class="hs-cap">{cap}</p>
          <div class="hs-grid">{chips}</div>
          <p class="hs-note">{note}</p>
        </div>
      </div>"""


def section_head(num, title, lead):
    return f"""      <div class="sec-head">
        <span class="sec-num">{num}</span>
        <div>
          <h2>{title}</h2>
          <p>{lead}</p>
        </div>
      </div>"""


def compare_section(lang, d):
    t = d["table"]
    return f"""  <section id="compare" class="section alt">
    <div class="wrap">
      {section_head('INFO', S(lang, 'sec.compare'), S(lang, 'sec.compare') and ('숫자와 기준을 먼저 확인하고 도구를 쓰면 결과가 흔들리지 않습니다.' if lang == 'ko' else 'Check the numbers first, then use the tool.') )}
{section_table(lang, t['caption'], t['head'], t['rows'], t.get('fine', ''))}
{section_steps(lang, [s[1] for s in d['steps']])}
    </div>
  </section>"""


# ───────────────────────── 01 사진 압축 ─────────────────────────
def tool_shrink(lang):
    b = lambda k: S(lang, k)
    chips = "".join(
        f'<button type="button" class="chip{" is-on" if v == "200" else ""}" data-target="{v}">{lab}</button>'
        for v, lab in [("100", "100KB"), ("200", "200KB"), ("500", "500KB"), ("1000", "1MB"),
                       ("custom", b("s1.chipCustom"))])
    return f"""  <section id="tool" class="tool">
    <div class="wrap">
      {section_head('01', b('s1.title'), b('s1.lead'))}
      <div class="tool-grid">
        <div class="card form-card">
          <label class="drop" id="shrink-drop" for="shrink-input">
            <input type="file" id="shrink-input" accept="image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp" multiple>
            <span class="drop-ico" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4m0 0 4 4m-4-4L8 8"/><path d="M4 16v2.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V16"/></svg>
            </span>
            <span class="drop-title">{b('drop.shrink.title')}</span>
            <span class="drop-sub">{b('drop.shrink.sub')}</span>
          </label>

          <fieldset class="field">
            <legend>{b('s1.modeLegend')}</legend>
            <div class="seg seg-2" role="radiogroup" aria-label="{b('s1.modeAria')}">
              <label><input type="radio" name="shrink-mode" value="target" checked><span>{b('s1.modeTarget')}</span></label>
              <label><input type="radio" name="shrink-mode" value="quality"><span>{b('s1.modeQuality')}</span></label>
            </div>
          </fieldset>

          <div id="shrink-target-box">
            <div class="field">
              <div class="chips" aria-label="{b('s1.chipsAria')}">{chips}</div>
              <div class="input-suffix" style="margin-top:10px">
                <input type="number" id="shrink-target" value="200" min="10" max="20000" step="10" inputmode="numeric" aria-label="{b('s1.targetAria')}">
                <span>KB</span>
              </div>
              <p class="hint">{b('s1.targetHint')}</p>
            </div>
          </div>

          <div id="shrink-quality-box" hidden>
            <div class="field">
              <label for="shrink-quality">{b('s1.qualityLabel')}</label>
              <div class="range-row">
                <input type="range" id="shrink-quality" min="20" max="100" step="1" value="78">
                <output id="shrink-quality-out" for="shrink-quality">78%</output>
              </div>
              <p class="hint">{b('s1.qualityHint')}</p>
            </div>
          </div>

          <div class="field-row">
            <div class="field">
              <label for="shrink-format">{b('s1.formatLabel')}</label>
              <select id="shrink-format">
                <option value="auto" selected>{b('s1.optAuto')}</option>
                <option value="image/jpeg">{b('s1.optJpg')}</option>
                <option value="image/webp">{b('s1.optWebp')}</option>
                <option value="image/png">{b('s1.optPng')}</option>
              </select>
              <p class="hint">{b('s1.formatHint')}</p>
            </div>
            <div class="field">
              <label for="shrink-width">{b('s1.widthLabel')}</label>
              <div class="input-suffix">
                <input type="number" id="shrink-width" value="0" min="0" max="12000" step="10" inputmode="numeric">
                <span>px</span>
              </div>
              <p class="hint">{b('s1.widthHint')}</p>
            </div>
          </div>

          <div class="form-actions">
            <button type="button" class="btn btn-primary btn-sm" id="shrink-run">{b('s1.run')}</button>
            <button type="button" class="btn btn-text btn-sm" id="shrink-clear">{b('s1.clear')}</button>
            <span class="action-note" id="shrink-note" role="status" aria-live="polite"></span>
          </div>
        </div>

        <div class="card result-card">
          <div class="result-top">
            <p class="result-label">{b('shrink.resultLabel')}</p>
            <p class="big-amount"><span id="shrink-saved">–</span><small id="shrink-saved-unit">{b('shrink.savedUnit')}</small></p>
            <p class="result-sub" id="shrink-sum">{b('shrink.sumIdle')}</p>
          </div>
          <div class="result-actions">
            <button type="button" class="btn btn-primary btn-sm" id="shrink-zip" disabled>{b('shrink.zip')}</button>
            <span class="time-badge" id="shrink-time" hidden></span>
          </div>
          <ul class="file-list" id="shrink-list" aria-live="polite"></ul>
          <p class="fine" id="shrink-fine">{b('shrink.fine')}</p>
        </div>
      </div>
    </div>
  </section>"""


# ───────────────────────── 02 WebP 변환 ─────────────────────────
def tool_webp(lang):
    b = lambda k: S(lang, k)
    wchips = "".join(
        f'<button type="button" class="chip" data-width="{v}">{lab}</button>'
        for v, lab in [("413", b("s2.chip413")), ("354", b("s2.chip354")),
                       ("1200", b("s2.chip1200")), ("0", b("s2.chipOrig"))])
    return f"""  <section id="tool" class="tool">
    <div class="wrap">
      {section_head('02', b('s2.title'), b('s2.lead'))}
      <div class="tool-grid">
        <div class="card form-card">
          <label class="drop" id="convert-drop" for="convert-input">
            <input type="file" id="convert-input" accept="image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp" multiple>
            <span class="drop-ico" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h11l-3-3m3 3-3 3"/><path d="M20 16H9l3-3m-3 3 3 3"/></svg>
            </span>
            <span class="drop-title">{b('drop.convert.title')}</span>
            <span class="drop-sub">{b('drop.convert.sub')}</span>
          </label>

          <fieldset class="field">
            <legend>{b('s2.legend')}</legend>
            <div class="seg seg-3" role="radiogroup" aria-label="{b('s2.legendAria')}">
              <label><input type="radio" name="convert-format" value="image/webp" checked><span>WebP</span></label>
              <label><input type="radio" name="convert-format" value="image/jpeg"><span>JPG</span></label>
              <label><input type="radio" name="convert-format" value="image/png"><span>PNG</span></label>
            </div>
            <p class="hint">{b('s2.formatHint')}</p>
          </fieldset>

          <div class="field-row">
            <div class="field">
              <label for="convert-width">{b('s2.widthLabel')}</label>
              <div class="input-suffix">
                <input type="number" id="convert-width" value="0" min="0" max="12000" step="1" inputmode="numeric">
                <span>px</span>
              </div>
              <div class="chips" aria-label="{b('s2.chipsAria')}">{wchips}</div>
            </div>
            <div class="field">
              <label for="convert-quality">{b('s2.qualityLabel')}</label>
              <div class="range-row">
                <input type="range" id="convert-quality" min="40" max="100" step="1" value="88">
                <output id="convert-quality-out" for="convert-quality">88%</output>
              </div>
              <p class="hint">{b('s2.qualityHint')}</p>
            </div>
          </div>

          <div class="form-actions">
            <button type="button" class="btn btn-primary btn-sm" id="convert-run">{b('s2.run')}</button>
            <button type="button" class="btn btn-text btn-sm" id="convert-clear">{b('s2.clear')}</button>
            <span class="action-note" id="convert-note" role="status" aria-live="polite"></span>
          </div>
        </div>

        <div class="card result-card">
          <div class="result-top">
            <p class="result-label">{b('convert.resultLabel')}</p>
            <p class="big-amount"><span id="convert-count">0</span><small id="convert-count-unit">{b('convert.countUnit')}</small></p>
            <p class="result-sub" id="convert-sum">{b('convert.sumIdle')}</p>
          </div>
          <div class="result-actions">
            <button type="button" class="btn btn-primary btn-sm" id="convert-zip" disabled>{b('convert.zip')}</button>
            <span class="time-badge" id="convert-time" hidden></span>
          </div>
          <ul class="file-list" id="convert-list" aria-live="polite"></ul>
          <p class="fine">{b('convert.fine')}</p>
          <p class="fine">{b('s2.tipWebp')}</p>
        </div>
      </div>
    </div>
  </section>"""


# ───────────────────────── 03 PDF ─────────────────────────
def tool_pdf(lang):
    b = lambda k: S(lang, k)
    return f"""  <section id="tool" class="tool">
    <div class="wrap">
      {section_head('03', b('s3.title'), b('s3.lead'))}
      <div class="pdf-grid">
        <div class="card form-card">
          <h3 class="card-h3">{b('merge.title')}</h3>
          <label class="drop drop-sm" id="merge-drop" for="merge-input">
            <input type="file" id="merge-input" accept="application/pdf,.pdf" multiple>
            <span class="drop-ico" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3h6l4 4v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M14 3v4h4"/><path d="M9.5 13h5M12 10.5v5" stroke-width="1.6"/></svg>
            </span>
            <span class="drop-title">{b('drop.merge.title')}</span>
            <span class="drop-sub">{b('drop.merge.sub')}</span>
          </label>
          <ul class="file-list" id="merge-list" aria-live="polite"></ul>
          <p class="result-mini" id="merge-result-label" hidden>{b('merge.resultLabel')}</p>
          <ul class="file-list" id="merge-result" aria-live="polite"></ul>
          <div class="form-actions">
            <button type="button" class="btn btn-primary btn-sm" id="merge-run" disabled>{b('merge.run')}</button>
            <button type="button" class="btn btn-text btn-sm" id="merge-clear">{b('merge.clear')}</button>
            <span class="action-note" id="merge-note" role="status" aria-live="polite"></span>
          </div>
        </div>

        <div class="card form-card">
          <h3 class="card-h3">{b('split.title')}</h3>
          <label class="drop drop-sm" id="split-drop" for="split-input">
            <input type="file" id="split-input" accept="application/pdf,.pdf">
            <span class="drop-ico" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5H9z"/><path d="M13 3v6h5"/><path d="M12 11v7m0 0 3-3m-3 3-3-3"/></svg>
            </span>
            <span class="drop-title">{b('drop.split.title')}</span>
            <span class="drop-sub">{b('drop.split.sub')}</span>
          </label>

          <div id="split-body" hidden>
            <p class="split-info" id="split-info"></p>
            <fieldset class="field">
              <legend>{b('split.legend')}</legend>
              <div class="seg seg-2" role="radiogroup" aria-label="{b('split.modeAria')}">
                <label><input type="radio" name="split-mode" value="range" checked><span>{b('split.modeRange')}</span></label>
                <label><input type="radio" name="split-mode" value="every"><span>{b('split.modeEvery')}</span></label>
              </div>
            </fieldset>
            <div class="field" id="split-range-box">
              <label for="split-range">{b('split.rangeLabel')}</label>
              <input type="text" id="split-range" value="1-2" inputmode="text" placeholder="{b('split.rangePlaceholder')}">
              <p class="hint">{b('split.rangeHint')}</p>
            </div>
            <div class="field" id="split-every-box" hidden>
              <label for="split-every">{b('split.everyLabel')}</label>
              <div class="input-suffix">
                <input type="number" id="split-every" value="1" min="1" max="500" step="1" inputmode="numeric">
                <span>{b('split.everyUnit')}</span>
              </div>
              <p class="hint">{b('split.everyHint')}</p>
            </div>
            <div class="form-actions">
              <button type="button" class="btn btn-primary btn-sm" id="split-run">{b('split.run')}</button>
              <button type="button" class="btn btn-text btn-sm" id="split-clear">{b('split.clear')}</button>
              <span class="action-note" id="split-note" role="status" aria-live="polite"></span>
            </div>
          </div>
          <ul class="file-list" id="split-list" aria-live="polite"></ul>
          <p class="fine">{b('split.fine')}</p>
        </div>

        <div class="card form-card">
          <h3 class="card-h3">{b('opt.title')}</h3>
          <label class="drop drop-sm" id="opt-drop" for="opt-input">
            <input type="file" id="opt-input" accept="application/pdf,.pdf">
            <span class="drop-ico" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h10M4 18h13"/><path d="M18 10v4m0 0 2-2m-2 2-2-2"/></svg>
            </span>
            <span class="drop-title">{b('opt.drop.title')}</span>
            <span class="drop-sub">{b('opt.drop.sub')}</span>
          </label>
          <ul class="file-list" id="opt-list" aria-live="polite"></ul>
          <div class="form-actions">
            <button type="button" class="btn btn-primary btn-sm" id="opt-run" disabled>{b('opt.run')}</button>
            <button type="button" class="btn btn-text btn-sm" id="opt-clear">{b('opt.clear')}</button>
            <span class="action-note" id="opt-note" role="status" aria-live="polite"></span>
          </div>
          <p class="fine">{b('opt.fine')}</p>
        </div>
      </div>
    </div>
  </section>"""


# ───────────────────────── 04 글자수 세기 ─────────────────────────
def tool_char(lang):
    b = lambda k: S(lang, k)
    presets = "".join(
        f'<button type="button" class="chip"{"" if i else ""} data-preset="{pid}" data-metric="{m}" data-target="{v}">{lab}</button>'
        for i, (pid, m, v, lab) in enumerate([
            ("gonggong", "euckr", "1000", b("cc.preset1")),
            ("jaso", "chars", "1000", b("cc.preset2")),
            ("neis", "neis", "1500", b("cc.preset3")),
            ("five", "chars", "500", b("cc.preset4")),
        ]))
    metric_opts = "".join(
        f'<option value="{m}">{lab}</option>'
        for m, lab in [("chars", b("cc.metric.chars")), ("charsNo", b("cc.metric.charsNo")),
                       ("euckr", b("cc.metric.euckr")), ("neis", b("cc.metric.neis")),
                       ("utf8", b("cc.metric.utf8"))])
    stats = "".join(
        f'<li><span>{lab}</span><b id="{sid}">0</b></li>'
        for sid, lab in [("cc-with", b("cc.st.with")), ("cc-without", b("cc.st.without")),
                         ("cc-euckr", b("cc.st.euckr")), ("cc-neis", b("cc.st.neis")),
                         ("cc-utf8", b("cc.st.utf8")), ("cc-words", b("cc.st.words")),
                         ("cc-lines", b("cc.st.lines")), ("cc-sentences", b("cc.st.sentences"))])
    return f"""  <section id="tool" class="tool">
    <div class="wrap">
      {section_head('04', b('cc.title'), b('cc.lead'))}
      <div class="tool-grid">
        <div class="card form-card">
          <div class="field">
            <label for="cc-text">{b('cc.inputLabel')}</label>
            <textarea id="cc-text" class="text-area" rows="12" placeholder="{b('cc.placeholder')}" spellcheck="false"></textarea>
          </div>
          <div class="chips" aria-label="{b('cc.presetsAria')}">{presets}</div>
          <div class="field-row">
            <div class="field">
              <label for="cc-metric">{b('cc.metricLabel')}</label>
              <select id="cc-metric">{metric_opts}</select>
              <p class="hint">{b('cc.hint')}</p>
            </div>
            <div class="field">
              <label for="cc-target">{b('cc.targetLabel')}</label>
              <input type="number" id="cc-target" value="1000" min="1" max="200000" step="10" inputmode="numeric">
              <p class="hint">{b('cc.neisHint')}</p>
            </div>
          </div>
          <div class="form-actions">
            <button type="button" class="btn btn-primary btn-sm" id="cc-copy">{b('cc.copy')}</button>
            <button type="button" class="btn btn-text btn-sm" id="cc-clear">{b('cc.clear')}</button>
            <span class="action-note" id="cc-note" role="status" aria-live="polite"></span>
          </div>
        </div>

        <div class="card result-card">
          <div class="result-top">
            <p class="result-label">{b('cc.resultLabel')}</p>
            <p class="big-amount"><span id="cc-gauge-pct">0</span><small>%</small></p>
            <p class="result-sub" id="cc-goal-note">{b('cc.goalIdle')}</p>
            <div class="gauge" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="cc-gauge">
              <i id="cc-gauge-bar"></i>
            </div>
          </div>
          <ul class="stat-grid" id="cc-stats">{stats}</ul>
          <p class="fine">{b('cc.fine')}</p>
        </div>
      </div>
    </div>
  </section>"""


# ───────────────────────── 05 맞춤법 점검 ─────────────────────────
def tool_spell(lang):
    b = lambda k: S(lang, k)
    return f"""  <section id="tool" class="tool">
    <div class="wrap">
      {section_head('05', b('sc.title'), b('sc.lead'))}
      <div class="tool-grid">
        <div class="card form-card">
          <div class="field">
            <label for="sc-text">{b('cc.inputLabel')}</label>
            <textarea id="sc-text" class="text-area" rows="12" placeholder="{b('sc.placeholder')}" spellcheck="false"></textarea>
          </div>
          <p class="caveat" id="sc-caveat">{b('sc.caveat')}</p>
          <div class="form-actions">
            <button type="button" class="btn btn-primary btn-sm" id="sc-fixall">{b('sc.fixAll')}</button>
            <button type="button" class="btn btn-text btn-sm" id="sc-copy">{b('sc.copy')}</button>
            <button type="button" class="btn btn-text btn-sm" id="sc-clear">{b('sc.clear')}</button>
            <span class="action-note" id="sc-note" role="status" aria-live="polite"></span>
          </div>
        </div>

        <div class="card result-card">
          <div class="result-top">
            <p class="result-label">{b('sc.resultLabel')}</p>
            <p class="big-amount"><span id="sc-count">0</span><small>{b('sc.countUnit')}</small></p>
            <p class="result-sub" id="sc-sum">{b('sc.sumIdle')}</p>
          </div>
          <ul class="hit-list" id="sc-list" aria-live="polite"></ul>
          <p class="fine">{b('sc.fine')}</p>
        </div>
      </div>
    </div>
  </section>"""


# ───────────────────────── 06 QR ─────────────────────────
def tool_qr(lang):
    b = lambda k: S(lang, k)
    sec_opts = "".join(
        f'<option value="{v}">{lab}</option>'
        for v, lab in [("WPA", b("qr.secWpa")), ("WEP", b("qr.secWep")), ("nopass", b("qr.secOpen"))])
    return f"""  <section id="tool" class="tool">
    <div class="wrap">
      {section_head('06', b('qr.title'), b('qr.lead'))}
      <div class="tool-grid">
        <div class="card form-card">
          <fieldset class="field">
            <legend>{b('qr.typeLegend')}</legend>
            <div class="seg seg-3" role="radiogroup" aria-label="{b('qr.typeLegend')}">
              <label><input type="radio" name="qr-type" value="url" checked><span>{b('qr.type.url')}</span></label>
              <label><input type="radio" name="qr-type" value="text"><span>{b('qr.type.text')}</span></label>
              <label><input type="radio" name="qr-type" value="wifi"><span>{b('qr.type.wifi')}</span></label>
            </div>
          </fieldset>

          <div id="qr-url-box" class="field">
            <label for="qr-url">{b('qr.urlLabel')}</label>
            <input type="text" id="qr-url" value="https://file.1yeol.com/" inputmode="url" placeholder="{b('qr.urlPlaceholder')}" spellcheck="false">
            <p class="hint">{b('qr.urlHint')}</p>
          </div>

          <div id="qr-text-box" class="field" hidden>
            <label for="qr-text">{b('qr.textLabel')}</label>
            <textarea id="qr-text" class="text-area" rows="4" placeholder="{b('qr.textPlaceholder')}"></textarea>
          </div>

          <div id="qr-wifi-box" hidden>
            <div class="field">
              <label for="qr-ssid">{b('qr.ssidLabel')}</label>
              <input type="text" id="qr-ssid" spellcheck="false" autocomplete="off">
            </div>
            <div class="field-row">
              <div class="field">
                <label for="qr-sec">{b('qr.secLabel')}</label>
                <select id="qr-sec">{sec_opts}</select>
              </div>
              <div class="field">
                <label for="qr-pw">{b('qr.pwLabel')}</label>
                <input type="text" id="qr-pw" spellcheck="false" autocomplete="off">
              </div>
            </div>
            <label class="check-row"><input type="checkbox" id="qr-hidden"> {b('qr.hiddenLabel')}</label>
          </div>

          <div class="field-row">
            <div class="field">
              <label for="qr-size">{b('qr.sizeLabel')}</label>
              <select id="qr-size">
                <option value="300">300 px</option>
                <option value="600" selected>600 px</option>
                <option value="900">900 px</option>
                <option value="1200">1200 px</option>
              </select>
            </div>
            <div class="field">
              <label for="qr-ecc">{b('qr.eccLabel')}</label>
              <select id="qr-ecc">
                <option value="L">L (7%)</option>
                <option value="M" selected>M (15%)</option>
                <option value="Q">Q (25%)</option>
                <option value="H">H (30%)</option>
              </select>
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="qr-fg">{b('qr.fgLabel')}</label>
              <input type="color" id="qr-fg" value="#0e4a43">
            </div>
            <div class="field">
              <label for="qr-bg">{b('qr.bgLabel')}</label>
              <input type="color" id="qr-bg" value="#ffffff">
            </div>
          </div>

          <div class="form-actions">
            <button type="button" class="btn btn-primary btn-sm" id="qr-png">{b('qr.png')}</button>
            <button type="button" class="btn btn-text btn-sm" id="qr-svg">{b('qr.svg')}</button>
            <button type="button" class="btn btn-text btn-sm" id="qr-clear">{b('qr.clear')}</button>
            <span class="action-note" id="qr-note" role="status" aria-live="polite"></span>
          </div>
        </div>

        <div class="card result-card">
          <div class="result-top">
            <p class="result-label">{b('qr.previewLabel')}</p>
            <div class="qr-stage">
              <canvas id="qr-canvas" width="600" height="600" aria-label="{b('qr.previewLabel')}" role="img"></canvas>
            </div>
            <p class="result-sub" id="qr-info">{b('qr.infoIdle')}</p>
            <p class="caveat" id="qr-warn" hidden></p>
          </div>
          <p class="fine">{b('qr.fine')}</p>
        </div>
      </div>
    </div>
  </section>"""


TOOL_BUILDERS = {
    "image-compress": tool_shrink,
    "webp": tool_webp,
    "pdf-merge": tool_pdf,
    "char-count": tool_char,
    "spell-check": tool_spell,
    "qr": tool_qr,
}


def home_body(lang, d):
    cards = []
    for slug, name, desc, fmt in d["cards"]:
        cards.append(f"""        <a class="tool-card" href="{page_url(lang, slug).replace(BASE, '')}">
          <span class="tc-fmt">{fmt}</span>
          <h3>{name}</h3>
          <p>{desc}</p>
          <span class="tc-go">{'열기' if lang == 'ko' else 'Open'} →</span>
        </a>""")
    ad = ad_block(lang, "ad")
    return f"""{hero(lang, "", d)}
  <div class="wrap">
{ad}
  </div>

  <section id="tools" class="section">
    <div class="wrap">
      {section_head('TOOLS', d['cards_title'], d['cards_lead'])}
      <div class="tool-cards">
{chr(10).join(cards)}
      </div>
    </div>
  </section>

  <div class="wrap">
{ad}
  </div>

{compare_section(lang, d)}

  <div class="wrap">
{ad}
  </div>

{safety_section(lang)}
{section_related(lang, "")}
{section_faq(lang, d['faqs'])}
"""


def tool_body(lang, slug, d):
    ad = ad_block(lang, "ad")
    build = TOOL_BUILDERS[slug]
    return f"""{hero(lang, slug, d)}
  <div class="wrap">
{ad}
  </div>

{build(lang)}

  <div class="wrap">
{ad}
  </div>

{compare_section(lang, d)}

  <div class="wrap">
{ad}
  </div>

{safety_section(lang)}

  <div class="wrap">
{section_related(lang, slug)}
  </div>
{section_faq(lang, d['faqs'])}
"""

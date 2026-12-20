/* 파일다이어트 — 사진·PDF 도구 (100% 브라우저 로컬 처리)
   서버로 파일을 보내는 코드는 한 줄도 없습니다. */
(function () {
  'use strict';

  /* ---------- 공통 유틸 ---------- */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function fmtBytes(n) {
    if (!isFinite(n) || n < 0) return '–';
    if (n < 1024) return n + ' B';
    const kb = n / 1024;
    if (kb < 1000) return (kb < 10 ? kb.toFixed(1) : Math.round(kb)) + ' KB';
    return (n / 1048576).toFixed(n < 10485760 ? 2 : 1) + ' MB';
  }

  function baseName(name) {
    const i = name.lastIndexOf('.');
    return i > 0 ? name.slice(0, i) : name;
  }

  function extOf(name) {
    const i = name.lastIndexOf('.');
    return i > 0 ? name.slice(i + 1).toLowerCase() : '';
  }

  function extForMime(mime) {
    return mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : mime === 'image/png' ? 'png' : 'img';
  }

  function uniqueName(name, used) {
    if (!used[name]) { used[name] = 1; return name; }
    const base = baseName(name), ext = name.slice(base.length);
    let i = 2;
    while (used[base + '-' + i + ext]) i++;
    const out = base + '-' + i + ext;
    used[out] = 1;
    return out;
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  /* ---------- 다국어 (KR / EN) ---------- */
  const I18N = window.FILEDIET_I18N || { ko: {}, en: {} };
  const LANG_KEY = 'filediet.lang';
  let LANG = 'ko';

  function t(key, vars) {
    const d = I18N[LANG] || I18N.ko || {};
    let s = d[key] != null ? d[key] : (I18N.ko && I18N.ko[key] != null ? I18N.ko[key] : key);
    if (vars) {
      s = String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
    }
    return s;
  }

  function stripHtml(s) {
    return String(s)
      .replace(/<[^>]*>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  }

  function pagesLabel(n) { return LANG === 'ko' ? n + '쪽' : n + ' ' + (n === 1 ? 'page' : 'pages'); }
  function filesLabel(n) { return LANG === 'ko' ? n + '장' : n + ' ' + (n === 1 ? 'file' : 'files'); }
  function partsLabel(n) { return LANG === 'ko' ? n + '개 파일' : n + ' ' + (n === 1 ? 'file' : 'files'); }

  function timeLabel(ms) {
    return ms < 1000
      ? t('time.ms', { ms: Math.round(ms) })
      : t('time.sec', { s: (ms / 1000).toFixed(1) });
  }

  function i18nError(key, vars) {
    const err = new Error(t(key, vars));
    err.i18nKey = key;
    err.i18nVars = vars || null;
    return err;
  }

  function setEntryError(entry, err, fallbackKey) {
    entry.errorKey = (err && err.i18nKey) || fallbackKey;
    entry.errorVars = (err && err.i18nVars) || null;
  }

  function setNote(node, key, vars, warn) {
    node._i18n = key ? { key: key, vars: vars || null, warn: !!warn } : null;
    renderNote(node);
  }

  function renderNote(node) {
    const s = node._i18n;
    node.textContent = s ? t(s.key, s.vars) : '';
    node.classList.toggle('is-warn', !!(s && s.warn));
  }

  function setMeta(selector, value) {
    const node = document.head.querySelector(selector);
    if (node) node.setAttribute('content', value);
  }

  function detectLang() {
    const path = location.pathname || '/';
    if (/^\/en(\/|$)/.test(path)) return { lang: 'en', source: 'url' };
    try {
      const q = new URLSearchParams(location.search).get('lang');
      if (q === 'en' || q === 'ko') return { lang: q, source: 'url' };
    } catch (e) { /* ignore */ }
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === 'en' || saved === 'ko') return { lang: saved, source: 'storage' };
    } catch (e) { /* ignore */ }
    let nav = '';
    try {
      nav = (navigator.language || (navigator.languages && navigator.languages[0]) || 'en').toLowerCase();
    } catch (e) { nav = 'en'; }
    return { lang: nav.indexOf('ko') === 0 ? 'ko' : 'en', source: 'navigator' };
  }

  function saveLang(lang) {
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) { /* ignore */ }
  }

  function buildJsonLd() {
    const isEn = LANG === 'en';
    const base = isEn ? 'https://file.1yeol.com/en/' : 'https://file.1yeol.com/';
    const faqs = [];
    for (let i = 1; i <= 8; i++) {
      faqs.push({
        '@type': 'Question',
        name: stripHtml(t('faq.q' + i)),
        acceptedAnswer: { '@type': 'Answer', text: stripHtml(t('faq.a' + i)) }
      });
    }
    return {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebApplication',
          '@id': base + '#app',
          name: t('ld.name'),
          url: base,
          applicationCategory: 'MultimediaApplication',
          operatingSystem: 'Web',
          inLanguage: isEn ? 'en' : 'ko-KR',
          browserRequirements: t('ld.req'),
          description: t('ld.description'),
          offers: { '@type': 'Offer', price: '0', priceCurrency: isEn ? 'USD' : 'KRW' },
          featureList: [t('ld.f1'), t('ld.f2'), t('ld.f3'), t('ld.f4'), t('ld.f5'), t('ld.f6')]
        },
        { '@type': 'FAQPage', '@id': base + '#faq', mainEntity: faqs }
      ]
    };
  }

  function applyStaticI18n() {
    $$('[data-i18n]').forEach((node) => {
      const key = node.getAttribute('data-i18n');
      const s = I18N[LANG] && I18N[LANG][key];
      if (s == null) return;
      if (node.tagName === 'OPTION') node.textContent = stripHtml(s);
      else node.innerHTML = s;
    });
    $$('[data-i18n-attr]').forEach((node) => {
      node.getAttribute('data-i18n-attr').split(';').forEach((pair) => {
        const i = pair.indexOf(':');
        if (i < 0) return;
        const attr = pair.slice(0, i).trim();
        const key = pair.slice(i + 1).trim();
        const s = I18N[LANG] && I18N[LANG][key];
        if (s != null) node.setAttribute(attr, stripHtml(s));
      });
    });
  }

  function canonicalForLocation() {
    const path = location.pathname || '/';
    if (/^\/en(\/|$)/.test(path)) return 'https://file.1yeol.com/en/';
    try {
      const q = new URLSearchParams(location.search).get('lang');
      if (q === 'en') return 'https://file.1yeol.com/en/';
    } catch (e) { /* ignore */ }
    return 'https://file.1yeol.com/';
  }

  function applyLang(lang, opts) {
    LANG = lang === 'ko' ? 'ko' : 'en';
    document.documentElement.lang = LANG;
    document.documentElement.setAttribute('data-lang', LANG);

    applyStaticI18n();

    /* <title> · 메타 · OG · Twitter */
    const canonical = canonicalForLocation();
    document.title = t('meta.title');
    setMeta('meta[name="description"]', t('meta.description'));
    setMeta('meta[name="keywords"]', t('meta.keywords'));
    setMeta('meta[property="og:site_name"]', t('meta.ogSiteName'));
    setMeta('meta[property="og:title"]', t('meta.ogTitle'));
    setMeta('meta[property="og:description"]', t('meta.ogDescription'));
    setMeta('meta[property="og:locale"]', t('meta.ogLocale'));
    setMeta('meta[property="og:locale:alternate"]', LANG === 'en' ? 'ko_KR' : 'en_US');
    setMeta('meta[property="og:url"]', canonical);
    setMeta('meta[name="twitter:title"]', t('meta.twitterTitle'));
    setMeta('meta[name="twitter:description"]', t('meta.twitterDescription'));
    const canonLink = document.head.querySelector('link[rel="canonical"]');
    if (canonLink) canonLink.setAttribute('href', canonical);

    /* JSON-LD */
    const ld = $('script[type="application/ld+json"]');
    if (ld) ld.textContent = JSON.stringify(buildJsonLd(), null, 2);

    /* 토글 상태 */
    $$('.lang-btn[data-lang-set]').forEach((b) => {
      b.setAttribute('aria-pressed', b.getAttribute('data-lang-set') === LANG ? 'true' : 'false');
    });

    /* 푸터 개인정보처리방침 링크 */
    const priv = $('.foot-legal a');
    if (priv) priv.setAttribute('href', LANG === 'en' ? '/en/privacy.html' : 'privacy.html');

    refreshDynamic();

    if (opts && opts.persist) saveLang(LANG);
  }

  function syncUrlLanguage(lang) {
    try {
      const cur = location.pathname + location.search + location.hash;
      const url = new URL(location.href);
      const isEnPath = /^\/en(\/|$)/.test(url.pathname);
      if (url.searchParams.has('lang')) {
        url.searchParams.set('lang', lang);
      } else if (lang === 'en' && !isEnPath) {
        url.pathname = '/en/';
      } else if (lang === 'ko' && isEnPath) {
        url.pathname = '/';
      }
      const qs = url.searchParams.toString();
      const next = url.pathname + (qs ? '?' + qs : '') + url.hash;
      if (next !== cur) history.replaceState(null, '', next);
    } catch (e) { /* ignore */ }
  }

  /* 이미지 코덱 지원 확인 */
  const support = (function () {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const ok = {};
    ['image/jpeg', 'image/png', 'image/webp'].forEach((t) => {
      try { ok[t] = c.toDataURL(t).indexOf('data:' + t) === 0; } catch (e) { ok[t] = false; }
    });
    return ok;
  })();

  const LOSSY = { 'image/jpeg': 1, 'image/webp': 1 };

  /* 이미지 디코딩 (EXIF 회전 반영, 실패 시 폴백) */
  async function decodeImage(file) {
    if (window.createImageBitmap) {
      try {
        return await createImageBitmap(file, { imageOrientation: 'from-image' });
      } catch (e) { /* 폴백 */ }
      try {
        return await createImageBitmap(file);
      } catch (e) { /* 폴백 */ }
    }
    return await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(i18nError('err.imgOpen')); };
      img.src = url;
    });
  }

  function encodeCanvas(source, w, h, mime, quality) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w));
    canvas.height = Math.max(1, Math.round(h));
    const ctx = canvas.getContext('2d');
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(i18nError('err.encode'));
      }, mime, LOSSY[mime] ? quality : undefined);
    });
  }

  /* 목표 용량에 맞는 최고 품질 찾기 (이 해상도에서 안 되면 best=null + 가장 작은 결과 반환) */
  async function searchQuality(source, w, h, mime, target, minQ) {
    let hi = 0.95;
    let blob = await encodeCanvas(source, w, h, mime, hi);
    if (blob.size <= target) return { best: { blob, w, h, q: hi } };
    let lo = minQ;
    let best = null;
    for (let i = 0; i < 5; i++) {
      const q = (lo + hi) / 2;
      blob = await encodeCanvas(source, w, h, mime, q);
      if (blob.size <= target) { best = { blob, w, h, q }; lo = q; } else { hi = q; }
    }
    const floorBlob = await encodeCanvas(source, w, h, mime, minQ);
    return { best, floorBlob };
  }

  /* 해상도를 지키며 목표 용량까지: 품질 우선 → 필요할 때만 해상도 축소 */
  async function compressToTarget(source, mime, target, maxWidth) {
    const sw = source.width || source.naturalWidth;
    const sh = source.height || source.naturalHeight;
    let scale = maxWidth > 0 ? Math.min(1, maxWidth / sw) : 1;
    let last = null;
    for (let iter = 0; iter < 5; iter++) {
      const w = Math.max(24, Math.round(sw * scale));
      const h = Math.max(24, Math.round(sh * scale));
      const minQ = iter <= 1 ? 0.55 : 0.42;
      if (LOSSY[mime]) {
        const res = await searchQuality(source, w, h, mime, target, minQ);
        if (res.best) return res.best;
        last = { blob: res.floorBlob, w, h, q: minQ, missed: true };
        // 품질을 더 낮추지 않고, 목표에 맞는 해상도를 한 번에 추정해 내려간다
        const factor = Math.min(0.9, Math.max(0.45, Math.sqrt(target / res.floorBlob.size) * 0.97));
        scale *= factor;
      } else {
        const blob = await encodeCanvas(source, w, h, mime);
        if (blob.size <= target) return { blob, w, h, q: null };
        last = { blob, w, h, q: null, missed: true };
        const factor = Math.min(0.9, Math.max(0.45, Math.sqrt(target / blob.size) * 0.97));
        scale *= factor;
      }
      if (scale * sw < 64) break;
    }
    return last;
  }

  /* 여러 파일을 제한된 동시성으로 처리 */
  async function pool(items, limit, worker) {
    let i = 0;
    const runners = [];
    const n = Math.min(limit, items.length);
    for (let r = 0; r < n; r++) {
      runners.push((async () => {
        while (i < items.length) {
          const idx = i++;
          await worker(items[idx], idx);
        }
      })());
    }
    await Promise.all(runners);
  }

  /* ---------- 드롭존 ---------- */
  function wireDrop(dropEl, inputEl, onFiles) {
    ['dragenter', 'dragover'].forEach((ev) => {
      dropEl.addEventListener(ev, (e) => {
        e.preventDefault();
        dropEl.classList.add('is-over');
      });
    });
    ['dragleave', 'dragend'].forEach((ev) => {
      dropEl.addEventListener(ev, () => dropEl.classList.remove('is-over'));
    });
    dropEl.addEventListener('drop', (e) => {
      e.preventDefault();
      dropEl.classList.remove('is-over');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        onFiles(e.dataTransfer.files);
      }
    });
    inputEl.addEventListener('change', () => {
      if (inputEl.files && inputEl.files.length) onFiles(inputEl.files);
      inputEl.value = '';
    });
  }

  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  /* ---------- 01 사진 용량 줄이기 ---------- */
  const shrink = { files: [], token: 0, timer: 0, done: 0, ms: null, fineMissed: false };
  const shrinkList = $('#shrink-list');
  const shrinkNote = $('#shrink-note');

  function shrinkSettings() {
    const mode = ($('input[name="shrink-mode"]:checked') || {}).value || 'target';
    const targetKB = clamp(parseFloat($('#shrink-target').value) || 200, 10, 20000);
    const quality = clamp(parseInt($('#shrink-quality').value, 10) || 78, 20, 100) / 100;
    const fmt = $('#shrink-format').value;
    const width = Math.max(0, parseInt($('#shrink-width').value, 10) || 0);
    return { mode, targetKB, quality, fmt, width };
  }

  function makeImgRow(entry) {
    const li = el('li', 'f-row');
    const thumb = el('span', 'f-thumb');
    const main = el('div', 'f-main');
    const name = el('span', 'f-name', entry.name);
    const meta = el('div', 'f-meta');
    main.appendChild(name);
    main.appendChild(meta);
    const side = el('div', 'f-side');
    li.appendChild(thumb);
    li.appendChild(main);
    li.appendChild(side);
    entry.el = { li, thumb, name, meta, side };
    if (entry.previewUrl) thumb.style.backgroundImage = 'url("' + entry.previewUrl + '")';
    else thumb.textContent = (extOf(entry.name) || 'IMG').toUpperCase().slice(0, 4);
    li.dataset.id = entry.id;
    return li;
  }

  function addShrinkFiles(fileList) {
    const files = Array.prototype.slice.call(fileList);
    const imgs = files.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(f.name));
    if (!imgs.length) {
      setNote(shrinkNote, 'note.imagesOnlyShrink', null, true);
      return;
    }
    const skipped = files.length - imgs.length;
    imgs.slice(0, 40).forEach((f) => {
      const entry = {
        id: 's' + Math.random().toString(36).slice(2, 9),
        file: f,
        name: f.name,
        size: f.size,
        type: f.type,
        result: null,
        previewUrl: URL.createObjectURL(f),
        busy: false,
        errorKey: null,
        errorVars: null
      };
      shrink.files.push(entry);
      shrinkList.appendChild(makeImgRow(entry));
    });
    setNote(shrinkNote, skipped ? 'note.skipped' : null, skipped ? { n: skipped } : null, skipped > 0);
    runShrink();
  }

  function renderShrinkRow(entry, onRemove) {
    const { meta, side, li } = entry.el;
    const r = entry.result;
    const remove = onRemove || (() => removeShrink(entry));
    meta.innerHTML = '';
    if (entry.busy) {
      li.classList.remove('is-fail');
      li.classList.add('is-busy');
      meta.appendChild(el('span', 'f-tag', t('tag.processing')));
      side.innerHTML = '';
      return;
    }
    if (entry.errorKey) {
      li.classList.add('is-fail');
      li.classList.remove('is-busy');
      meta.appendChild(el('span', 'f-err', t(entry.errorKey, entry.errorVars)));
      side.innerHTML = '';
      const rm = el('button', 'f-ico-btn', '✕');
      rm.type = 'button';
      rm.title = t('row.remove');
      rm.addEventListener('click', remove);
      side.appendChild(rm);
      return;
    }
    if (!r) return;
    li.classList.remove('is-fail');
    li.classList.remove('is-busy');
    const tag = el('span', 'f-tag ok', t('tag.done'));
    if (r.missed) { tag.className = 'f-tag warn'; tag.textContent = t('tag.nearTarget'); }
    else if (r.convertedKey) { tag.className = 'f-tag'; tag.textContent = t(r.convertedKey); }
    else if (r.converted) { tag.className = 'f-tag'; tag.textContent = r.converted; }

    meta.appendChild(el('span', '', fmtBytes(entry.size)));
    meta.appendChild(el('span', 'arrow', '→'));
    meta.appendChild(el('b', '', fmtBytes(r.blob.size)));
    const pct = entry.size > 0 ? Math.round((1 - r.blob.size / entry.size) * 100) : 0;
    if (r.unchanged) {
      meta.appendChild(el('span', 'f-tag', t('tag.unchanged')));
    } else {
      const pctTag = el('span', pct > 0 ? 'f-tag ok' : pct < 0 ? 'f-tag warn' : 'f-tag',
        pct > 0 ? '-' + pct + '%' : pct < 0 ? '+' + (-pct) + '%' : '0%');
      meta.appendChild(pctTag);
      meta.appendChild(tag);
    }
    meta.appendChild(el('span', '', r.w + '×' + r.h + 'px'));
    if (r.srcW && r.w < r.srcW * 0.92) {
      meta.appendChild(el('span', 'f-tag warn', t('tag.scaled', { w: r.w })));
    }
    side.innerHTML = '';
    if (r.url) {
      const a = el('a', 'f-dl', t('row.download'));
      a.href = r.url;
      a.download = r.fileName;
      side.appendChild(a);
    }
    const rm = el('button', 'f-ico-btn', '✕');
    rm.type = 'button';
    rm.title = t('row.remove');
    rm.addEventListener('click', remove);
    side.appendChild(rm);
  }

  function removeConvert(entry) {
    const i = convert.files.indexOf(entry);
    if (i >= 0) convert.files.splice(i, 1);
    if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
    if (entry.result && entry.result.url) URL.revokeObjectURL(entry.result.url);
    if (entry.el && entry.el.li.parentNode) entry.el.li.parentNode.removeChild(entry.el.li);
    updateConvertSummary();
  }

  function removeShrink(entry) {
    const i = shrink.files.indexOf(entry);
    if (i >= 0) shrink.files.splice(i, 1);
    if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
    if (entry.result && entry.result.url) URL.revokeObjectURL(entry.result.url);
    if (entry.el && entry.el.li.parentNode) entry.el.li.parentNode.removeChild(entry.el.li);
    updateShrinkSummary();
  }

  function renderShrinkFine() {
    $('#shrink-fine').textContent = t(shrink.fineMissed ? 'shrink.fineMissed' : 'shrink.fine');
  }

  function renderTimeBadge(sel, ms) {
    const badge = $(sel);
    if (!badge) return;
    if (ms == null) { badge.hidden = true; badge.textContent = ''; return; }
    badge.textContent = timeLabel(ms);
    badge.hidden = false;
  }

  function updateShrinkSummary() {
    const done = shrink.files.filter((e) => e.result);
    const totalIn = done.reduce((a, e) => a + e.size, 0);
    const totalOut = done.reduce((a, e) => a + e.result.blob.size, 0);
    const saved = $('#shrink-saved');
    const unit = $('#shrink-saved-unit');
    const sum = $('#shrink-sum');
    if (!done.length) {
      saved.textContent = '–';
      unit.textContent = t('shrink.savedUnit');
      sum.textContent = shrink.files.length ? t('shrink.sumBusy') : t('shrink.sumIdle');
      $('#shrink-zip').disabled = true;
      return;
    }
    const pct = totalIn > 0 ? Math.round((1 - totalOut / totalIn) * 100) : 0;
    saved.textContent = String(pct);
    unit.textContent = t('shrink.savedUnit');
    sum.textContent = t('shrink.sum', { 'in': fmtBytes(totalIn), out: fmtBytes(totalOut), files: filesLabel(done.length) });
    $('#shrink-zip').disabled = done.length === 0;
  }

  async function runShrink() {
    const entries = shrink.files.slice();
    if (!entries.length) return;
    const token = ++shrink.token;
    const cfg = shrinkSettings();
    const t0 = performance.now();
    shrink.ms = null;
    renderTimeBadge('#shrink-time', null);
    $('#shrink-zip').disabled = true;
    shrink.fineMissed = false;
    renderShrinkFine();
    setNote(shrinkNote, 'note.shrinking');

    await pool(entries, 2, async (entry) => {
      if (shrink.token !== token) return;
      entry.busy = true;
      entry.errorKey = null;
      entry.errorVars = null;
      renderShrinkRow(entry);
      try {
        if (!entry.bitmap) {
          try {
            entry.bitmap = await decodeImage(entry.file);
          } catch (e) {
            throw i18nError(/heic|heif/i.test(entry.name) ? 'err.heic' : 'err.imgOpenFallback');
          }
        }
        const bmp = entry.bitmap;
        const srcW = bmp.width, srcH = bmp.height;
        let mime = cfg.fmt;
        let converted = null;
        let convertedKey = null;
        if (cfg.fmt === 'auto') {
          mime = entry.type === 'image/png' ? 'image/png'
            : entry.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
          if (entry.type && mime !== entry.type) converted = extOf(entry.name).toUpperCase() + '→' + extForMime(mime).toUpperCase();
        } else if (entry.type && entry.type !== cfg.fmt) {
          converted = extOf(entry.name).toUpperCase() + '→' + extForMime(cfg.fmt).toUpperCase();
        }
        if (mime === 'image/webp' && !support['image/webp']) {
          mime = 'image/jpeg';
          converted = null;
          convertedKey = 'tag.unsupportedWebp';
        }
        if (mime === 'image/png' && !support['image/png']) mime = 'image/jpeg';

        let res;
        if (cfg.mode === 'target') {
          const target = cfg.targetKB * 1024 * 0.99;
          res = await compressToTarget(bmp, mime, target, cfg.width);
          // PNG 원본은 목표 용량에 맞추면 해상도가 크게 깎인다 → WebP(투명 지원)와 비교
          if (cfg.fmt === 'auto' && mime === 'image/png' && support['image/webp']) {
            const alt = await compressToTarget(bmp, 'image/webp', target, cfg.width);
            if (alt && !alt.missed) {
              const keepPng = res && !res.missed && res.w >= alt.w * 0.7;
              if (!keepPng) {
                res = alt;
                mime = 'image/webp';
                converted = 'PNG→WebP';
                convertedKey = null;
              }
            }
          }
        } else {
          let w = srcW, h = srcH;
          if (cfg.width > 0 && cfg.width < srcW) {
            w = cfg.width;
            h = Math.max(1, Math.round(srcH * cfg.width / srcW));
          }
          const blob = await encodeCanvas(bmp, w, h, mime, cfg.quality);
          res = { blob, w: Math.round(w), h: Math.round(h), q: cfg.quality };
        }
        if (shrink.token !== token) return;
        if (!res) throw i18nError('err.cantProcess');
        if (entry.result && entry.result.url) URL.revokeObjectURL(entry.result.url);
        // 이미 작은 파일을 다시 저장하면 오히려 커지는 경우가 있다 → 원본 그대로
        const targetBytes = cfg.mode === 'target' ? cfg.targetKB * 1024 * 0.99 : Infinity;
        if (res.blob.size >= entry.size && entry.size <= targetBytes) {
          entry.result = {
            blob: entry.file,
            w: srcW,
            h: srcH,
            srcW: srcW,
            missed: false,
            unchanged: true,
            converted: null,
            convertedKey: null,
            ext: extOf(entry.name) || extForMime(mime),
            fileName: entry.name
          };
        } else {
          const ext = extForMime(mime);
          const kb = Math.max(1, Math.round(res.blob.size / 1024));
          entry.result = {
            blob: res.blob,
            w: res.w,
            h: res.h,
            srcW: srcW,
            missed: !!res.missed,
            converted: converted,
            convertedKey: convertedKey,
            ext,
            fileName: baseName(entry.name) + '_' + kb + 'KB.' + ext
          };
        }
        entry.result.url = URL.createObjectURL(entry.result.blob);
        entry.busy = false;
      } catch (err) {
        entry.busy = false;
        setEntryError(entry, err, 'err.genericShrink');
      }
      if (shrink.token !== token) return;
      renderShrinkRow(entry);
      updateShrinkSummary();
    });

    if (shrink.token !== token) return;
    shrink.done = token;
    shrink.ms = performance.now() - t0;
    renderTimeBadge('#shrink-time', shrink.ms);
    const fails = entries.filter((e) => e.errorKey).length;
    const missed = entries.filter((e) => e.result && e.result.missed).length;
    setNote(shrinkNote,
      fails ? 'note.shrinkFail' : missed ? 'note.shrinkMissed' : 'note.doneDownload',
      fails ? { n: fails } : missed ? { n: missed } : null,
      fails > 0);
    if (shrink.files.some((e) => e.result && e.result.missed)) {
      shrink.fineMissed = true;
      renderShrinkFine();
    }
  }

  wireDrop($('#shrink-drop'), $('#shrink-input'), addShrinkFiles);

  // 설정이 바뀌면 자동으로 다시 압축 (디바운스)
  function scheduleShrink() {
    if (!shrink.files.length) return;
    clearTimeout(shrink.timer);
    shrink.timer = setTimeout(runShrink, 260);
  }
  $$('input[name="shrink-mode"]').forEach((r) => r.addEventListener('change', () => {
    const mode = r.value;
    $('#shrink-target-box').hidden = mode !== 'target';
    $('#shrink-quality-box').hidden = mode !== 'quality';
    scheduleShrink();
  }));
  $$('#shrink .chip[data-target]').forEach((chip) => {
    chip.addEventListener('click', () => {
      $$('#shrink .chip[data-target]').forEach((c) => c.classList.remove('is-on'));
      chip.classList.add('is-on');
      if (chip.dataset.target !== 'custom') $('#shrink-target').value = chip.dataset.target;
      else { $('#shrink-target').focus(); $('#shrink-target').select(); }
      const radio = $('input[name="shrink-mode"][value="target"]');
      if (radio && !radio.checked) { radio.checked = true; $('#shrink-target-box').hidden = false; $('#shrink-quality-box').hidden = true; }
      scheduleShrink();
    });
  });
  $('#shrink-target').addEventListener('input', scheduleShrink);
  $('#shrink-format').addEventListener('change', scheduleShrink);
  $('#shrink-width').addEventListener('input', scheduleShrink);
  $('#shrink-quality').addEventListener('input', () => {
    $('#shrink-quality-out').textContent = $('#shrink-quality').value + '%';
    scheduleShrink();
  });
  $('#shrink-run').addEventListener('click', runShrink);
  $('#shrink-clear').addEventListener('click', () => {
    shrink.token++;
    shrink.files.forEach((e) => {
      if (e.previewUrl) URL.revokeObjectURL(e.previewUrl);
      if (e.result && e.result.url) URL.revokeObjectURL(e.result.url);
      if (e.bitmap && e.bitmap.close) e.bitmap.close();
    });
    shrink.files = [];
    shrinkList.innerHTML = '';
    shrink.ms = null;
    renderTimeBadge('#shrink-time', null);
    setNote(shrinkNote, null);
    shrink.fineMissed = false;
    renderShrinkFine();
    updateShrinkSummary();
  });
  $('#shrink-zip').addEventListener('click', async () => {
    const done = shrink.files.filter((e) => e.result);
    if (!done.length) return;
    const btn = $('#shrink-zip');
    btn.disabled = true;
    btn.textContent = t('note.zipBuilding');
    try {
      const zip = new JSZip();
      const used = {};
      done.forEach((e) => zip.file(uniqueName(e.result.fileName, used), e.result.blob));
      const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      download(blob, t('file.shrinkZip', { n: done.length }));
      setNote(shrinkNote, 'note.zipDone');
    } catch (err) {
      setNote(shrinkNote, 'note.zipFail', { msg: err.message }, true);
    }
    btn.textContent = t('shrink.zip');
    btn.disabled = false;
  });

  /* ---------- 02 포맷 변환 ---------- */
  const convert = { files: [], token: 0, done: 0, ms: null };
  const convertNote = $('#convert-note');

  function updateConvertSummary() {
    const done = convert.files.filter((e) => e.result);
    const totalOut = done.reduce((a, e) => a + e.result.blob.size, 0);
    $('#convert-count').textContent = String(done.length);
    const unit = $('#convert-count-unit');
    if (unit) unit.textContent = LANG === 'ko' ? '장' : (done.length === 1 ? 'file' : 'files');
    $('#convert-sum').textContent = done.length
      ? t('convert.sum', { bytes: fmtBytes(totalOut), files: filesLabel(done.length) })
      : t('convert.sumIdle');
    $('#convert-zip').disabled = done.length === 0;
  }

  function addConvertFiles(fileList) {
    const files = Array.prototype.slice.call(fileList);
    const imgs = files.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(f.name));
    if (!imgs.length) {
      setNote(convertNote, 'note.imagesOnlyConvert', null, true);
      return;
    }
    imgs.slice(0, 40).forEach((f) => {
      const entry = {
        id: 'c' + Math.random().toString(36).slice(2, 9),
        file: f,
        name: f.name,
        size: f.size,
        type: f.type,
        result: null,
        previewUrl: URL.createObjectURL(f),
        busy: false,
        errorKey: null,
        errorVars: null
      };
      convert.files.push(entry);
      $('#convert-list').appendChild(makeImgRow(entry));
    });
    runConvert();
  }

  async function runConvert() {
    const entries = convert.files.slice();
    if (!entries.length) return;
    const token = ++convert.token;
    const fmt = ($('input[name="convert-format"]:checked') || {}).value || 'image/jpeg';
    const quality = clamp(parseInt($('#convert-quality').value, 10) || 88, 40, 100) / 100;
    const width = Math.max(0, parseInt($('#convert-width').value, 10) || 0);
    const t0 = performance.now();
    convert.ms = null;
    renderTimeBadge('#convert-time', null);
    $('#convert-zip').disabled = true;
    setNote(convertNote, 'note.converting');

    await pool(entries, 2, async (entry) => {
      if (convert.token !== token) return;
      entry.busy = true;
      entry.errorKey = null;
      entry.errorVars = null;
      renderShrinkRow(entry, () => removeConvert(entry));
      try {
        if (!entry.bitmap) {
          try {
            entry.bitmap = await decodeImage(entry.file);
          } catch (e) {
            throw i18nError(/heic|heif/i.test(entry.name) ? 'err.heic' : 'err.imgOpenFallback');
          }
        }
        const bmp = entry.bitmap;
        const srcW = bmp.width, srcH = bmp.height;
        let w = srcW, h = srcH;
        if (width > 0 && width < srcW) {
          w = width;
          h = Math.max(1, Math.round(srcH * width / srcW));
        }
        const blob = await encodeCanvas(bmp, w, h, fmt, quality);
        if (convert.token !== token) return;
        if (entry.result && entry.result.url) URL.revokeObjectURL(entry.result.url);
        const ext = extForMime(fmt);
        entry.result = {
          blob,
          w: Math.round(w),
          h: Math.round(h),
          srcW,
          ext,
          converted: (extOf(entry.name) || '').toLowerCase() === ext
            ? null
            : (extOf(entry.name) || '?').toUpperCase() + '→' + ext.toUpperCase(),
          convertedKey: null,
          fileName: baseName(entry.name) + '.' + ext
        };
        entry.result.url = URL.createObjectURL(blob);
        entry.busy = false;
      } catch (err) {
        entry.busy = false;
        setEntryError(entry, err, 'err.genericConvert');
      }
      if (convert.token !== token) return;
      renderShrinkRow(entry, () => removeConvert(entry));
      updateConvertSummary();
    });

    if (convert.token !== token) return;
    convert.done = token;
    convert.ms = performance.now() - t0;
    renderTimeBadge('#convert-time', convert.ms);
    const fails = entries.filter((e) => e.errorKey).length;
    setNote(convertNote, fails ? 'note.convertFail' : 'note.doneDownload', fails ? { n: fails } : null, fails > 0);
  }

  wireDrop($('#convert-drop'), $('#convert-input'), addConvertFiles);
  $$('input[name="convert-format"]').forEach((r) => r.addEventListener('change', () => { if (convert.files.length) runConvert(); }));
  $('#convert-width').addEventListener('input', () => { if (convert.files.length) runConvert(); });
  $$('#convert .chip[data-width]').forEach((chip) => {
    chip.addEventListener('click', () => {
      $$('#convert .chip[data-width]').forEach((c) => c.classList.remove('is-on'));
      chip.classList.add('is-on');
      $('#convert-width').value = chip.dataset.width;
      if (convert.files.length) runConvert();
    });
  });
  $('#convert-quality').addEventListener('input', () => {
    $('#convert-quality-out').textContent = $('#convert-quality').value + '%';
  });
  $('#convert-run').addEventListener('click', runConvert);
  $('#convert-clear').addEventListener('click', () => {
    convert.token++;
    convert.files.forEach((e) => {
      if (e.previewUrl) URL.revokeObjectURL(e.previewUrl);
      if (e.result && e.result.url) URL.revokeObjectURL(e.result.url);
      if (e.bitmap && e.bitmap.close) e.bitmap.close();
    });
    convert.files = [];
    $('#convert-list').innerHTML = '';
    convert.ms = null;
    renderTimeBadge('#convert-time', null);
    setNote(convertNote, null);
    updateConvertSummary();
  });
  $('#convert-zip').addEventListener('click', async () => {
    const done = convert.files.filter((e) => e.result);
    if (!done.length) return;
    const btn = $('#convert-zip');
    btn.disabled = true;
    btn.textContent = t('note.zipBuilding');
    try {
      const zip = new JSZip();
      const used = {};
      done.forEach((e) => zip.file(uniqueName(e.result.fileName, used), e.result.blob));
      download(await zip.generateAsync({ type: 'blob' }), t('file.convertZip', { n: done.length }));
      setNote(convertNote, 'note.zipDone');
    } catch (err) {
      setNote(convertNote, 'note.zipFail', { msg: err.message }, true);
    }
    btn.textContent = t('convert.zip');
    btn.disabled = false;
  });

  /* ---------- 03 PDF ---------- */
  const PDF = () => window.PDFLib;

  function pdfErrorInfo(err) {
    const msg = String((err && err.message) || err);
    if (/encrypt/i.test(msg)) return { key: 'pdf.errEncrypted' };
    if (/no pdf header|invalid pdf|FailedToParse/i.test(msg)) return { key: 'pdf.errNotPdf' };
    return { key: 'pdf.errGeneric', vars: { msg: msg } };
  }

  /* --- 합치기 --- */
  const merge = { files: [], result: null };
  const mergeList = $('#merge-list');
  const mergeNote = $('#merge-note');

  function renderMergeList() {
    mergeList.innerHTML = '';
    merge.files.forEach((entry, idx) => {
      const li = el('li', 'f-row');
      const thumb = el('span', 'f-thumb', 'PDF');
      const main = el('div', 'f-main');
      main.appendChild(el('span', 'f-name', entry.file.name));
      const meta = el('div', 'f-meta');
      meta.appendChild(el('span', '', fmtBytes(entry.file.size)));
      const tag = el('span', 'f-tag', entry.pages ? pagesLabel(entry.pages) : t('tag.reading'));
      meta.appendChild(tag);
      if (entry.errorKey) {
        const e = el('span', 'f-err', t(entry.errorKey, entry.errorVars));
        meta.appendChild(e);
        li.classList.add('is-fail');
        tag.className = 'f-tag warn';
        tag.textContent = t('tag.error');
      } else if (entry.pages) {
        tag.className = 'f-tag ok';
      }
      main.appendChild(meta);
      const side = el('div', 'f-side');
      const up = el('button', 'f-ico-btn', '↑');
      up.type = 'button';
      up.title = t('btn.up');
      up.disabled = idx === 0;
      up.addEventListener('click', () => {
        const tmp = merge.files[idx - 1];
        merge.files[idx - 1] = merge.files[idx];
        merge.files[idx] = tmp;
        renderMergeList();
      });
      const down = el('button', 'f-ico-btn', '↓');
      down.type = 'button';
      down.title = t('btn.down');
      down.disabled = idx === merge.files.length - 1;
      down.addEventListener('click', () => {
        const tmp = merge.files[idx + 1];
        merge.files[idx + 1] = merge.files[idx];
        merge.files[idx] = tmp;
        renderMergeList();
      });
      const rm = el('button', 'f-ico-btn', '✕');
      rm.type = 'button';
      rm.title = t('btn.remove');
      rm.addEventListener('click', () => {
        merge.files.splice(idx, 1);
        renderMergeList();
      });
      side.appendChild(up);
      side.appendChild(down);
      side.appendChild(rm);
      li.appendChild(thumb);
      li.appendChild(main);
      li.appendChild(side);
      mergeList.appendChild(li);
    });
    const ok = merge.files.filter((e) => e.pages && !e.errorKey).length;
    $('#merge-run').disabled = ok < 1;
  }

  function renderMergeResult() {
    const list = $('#merge-result');
    const label = $('#merge-result-label');
    list.innerHTML = '';
    if (!merge.result) { label.hidden = true; return; }
    label.hidden = false;
    const r = merge.result;
    const li = el('li', 'f-row');
    li.appendChild(el('span', 'f-thumb', 'PDF'));
    const main = el('div', 'f-main');
    main.appendChild(el('span', 'f-name', r.name));
    const meta = el('div', 'f-meta');
    meta.appendChild(el('b', '', pagesLabel(r.pages)));
    meta.appendChild(el('span', 'f-tag ok', t('tag.mergeDone')));
    meta.appendChild(el('span', '', fmtBytes(r.blob.size)));
    main.appendChild(meta);
    li.appendChild(main);
    const side = el('div', 'f-side');
    const a = el('a', 'f-dl', t('row.download'));
    a.href = r.url;
    a.download = r.name;
    side.appendChild(a);
    li.appendChild(side);
    list.appendChild(li);
  }

  async function addMergeFiles(fileList) {
    const files = Array.prototype.slice.call(fileList).filter((f) => /pdf$/i.test(f.name) || f.type === 'application/pdf');
    if (!files.length) {
      setNote(mergeNote, 'note.pdfOnly', null, true);
      return;
    }
    for (const f of files.slice(0, 20)) {
      const entry = { file: f, pages: 0, errorKey: null, errorVars: null };
      merge.files.push(entry);
      renderMergeList();
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const doc = await PDF().PDFDocument.load(bytes, { updateMetadata: false });
        entry.pages = doc.getPageCount();
      } catch (err) {
        const info = pdfErrorInfo(err);
        entry.errorKey = info.key;
        entry.errorVars = info.vars || null;
      }
      renderMergeList();
    }
    setNote(mergeNote, 'note.mergeCount', { n: merge.files.length });
  }

  wireDrop($('#merge-drop'), $('#merge-input'), addMergeFiles);
  $('#merge-clear').addEventListener('click', () => {
    merge.files = [];
    merge.result = null;
    renderMergeList();
    renderMergeResult();
    setNote(mergeNote, null);
  });
  $('#merge-run').addEventListener('click', async () => {
    const list = merge.files.filter((e) => e.pages && !e.errorKey);
    if (!list.length) return;
    const btn = $('#merge-run');
    btn.disabled = true;
    setNote(mergeNote, 'note.merging');
    const t0 = performance.now();
    try {
      const out = await PDF().PDFDocument.create();
      let total = 0;
      for (const entry of list) {
        const bytes = new Uint8Array(await entry.file.arrayBuffer());
        const src = await PDF().PDFDocument.load(bytes, { updateMetadata: false });
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach((p) => out.addPage(p));
        total += pages.length;
      }
      const data = await out.save();
      const blob = new Blob([data], { type: 'application/pdf' });
      const name = t('file.merge', { n: total });
      download(blob, name);
      if (merge.result && merge.result.url) URL.revokeObjectURL(merge.result.url);
      merge.result = { name: name, blob: blob, pages: total, url: URL.createObjectURL(blob) };
      renderMergeResult();
      setNote(mergeNote, 'note.mergeDone', { pages: pagesLabel(total), time: timeLabel(performance.now() - t0) });
    } catch (err) {
      const info = pdfErrorInfo(err);
      setNote(mergeNote, info.key, info.vars, true);
    }
    btn.disabled = false;
  });

  /* --- 나누기 --- */
  const split = { file: null, doc: null, pages: 0, rows: [] };
  const splitNote = $('#split-note');

  function parseRange(str, n) {
    const out = [];
    const seen = {};
    String(str).split(',').forEach((raw) => {
      const part = raw.trim();
      if (!part) return;
      const m = part.match(/^(\d*)\s*[-~]\s*(\d*)$/);
      if (m) {
        let a = m[1] ? parseInt(m[1], 10) : 1;
        let b = m[2] ? parseInt(m[2], 10) : n;
        if (isNaN(a) || isNaN(b)) return;
        if (a > b) { const tmp = a; a = b; b = tmp; }
        for (let p = a; p <= b; p++) {
          if (p >= 1 && p <= n && !seen[p]) { seen[p] = 1; out.push(p); }
        }
      } else if (/^\d+$/.test(part)) {
        const p = parseInt(part, 10);
        if (p >= 1 && p <= n && !seen[p]) { seen[p] = 1; out.push(p); }
      }
    });
    return out;
  }

  function renderSplitInfo() {
    const info = $('#split-info');
    if (!split.file || !split.pages) { info.textContent = ''; return; }
    info.textContent = t('split.info', {
      name: split.file.name,
      pages: pagesLabel(split.pages),
      size: fmtBytes(split.file.size)
    });
  }

  function splitRowVars(row) {
    if (row.labelKey === 'tag.extracted' || row.labelKey === 'split.fileRow') {
      return { pages: pagesLabel(row.n) };
    }
    if (row.labelKey === 'tag.partFiles') {
      return { partsLabel: partsLabel(row.parts), pages: pagesLabel(row.pages) };
    }
    return row.vars || null;
  }

  function renderSplitList() {
    const list = $('#split-list');
    list.innerHTML = '';
    split.rows.forEach((row) => {
      const li = el('li', 'f-row');
      li.appendChild(el('span', 'f-thumb', 'PDF'));
      const main = el('div', 'f-main');
      main.appendChild(el('span', 'f-name', row.name));
      const meta = el('div', 'f-meta');
      meta.appendChild(el('span', 'f-tag ok', t(row.labelKey, splitRowVars(row))));
      meta.appendChild(el('span', '', fmtBytes(row.blob.size)));
      main.appendChild(meta);
      li.appendChild(main);
      const side = el('div', 'f-side');
      if (!row.url) row.url = URL.createObjectURL(row.blob);
      const a = el('a', 'f-dl', t('row.download'));
      a.href = row.url;
      a.download = row.name;
      side.appendChild(a);
      li.appendChild(side);
      list.appendChild(li);
    });
  }

  async function loadSplitFile(file) {
    split.file = file;
    split.doc = null;
    split.pages = 0;
    split.rows = [];
    $('#split-body').hidden = true;
    renderSplitList();
    renderSplitInfo();
    setNote(splitNote, null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const doc = await PDF().PDFDocument.load(bytes, { updateMetadata: false });
      split.doc = doc;
      split.pages = doc.getPageCount();
      renderSplitInfo();
      $('#split-range').value = split.pages >= 2 ? '1-2' : '1';
      $('#split-every').value = '1';
      $('#split-body').hidden = false;
      setNote(splitNote, null);
    } catch (err) {
      const info = pdfErrorInfo(err);
      setNote(splitNote, info.key, info.vars, true);
    }
  }

  wireDrop($('#split-drop'), $('#split-input'), async (files) => {
    const f = Array.prototype.slice.call(files)[0];
    if (!f) return;
    if (!/pdf$/i.test(f.name) && f.type !== 'application/pdf') {
      setNote(splitNote, 'note.pdfOnly', null, true);
      return;
    }
    await loadSplitFile(f);
  });
  $$('input[name="split-mode"]').forEach((r) => r.addEventListener('change', () => {
    const isRange = r.value === 'range';
    $('#split-range-box').hidden = !isRange;
    $('#split-every-box').hidden = isRange;
  }));
  $('#split-clear').addEventListener('click', () => {
    split.file = null;
    split.doc = null;
    split.pages = 0;
    split.rows = [];
    $('#split-body').hidden = true;
    $('#split-input').value = '';
    renderSplitList();
    renderSplitInfo();
    setNote(splitNote, null);
  });

  $('#split-run').addEventListener('click', async () => {
    if (!split.doc) return;
    const mode = ($('input[name="split-mode"]:checked') || {}).value || 'range';
    const n = split.pages;
    const base = baseName(split.file.name);
    const t0 = performance.now();
    const btn = $('#split-run');
    btn.disabled = true;
    setNote(splitNote, 'note.splitting');
    try {
      if (mode === 'range') {
        const pages = parseRange($('#split-range').value, n);
        if (!pages.length) {
          setNote(splitNote, 'note.splitRangeInvalid', { pages: pagesLabel(n) }, true);
          btn.disabled = false;
          return;
        }
        const out = await PDF().PDFDocument.create();
        const copied = await out.copyPages(split.doc, pages.map((p) => p - 1));
        copied.forEach((p) => out.addPage(p));
        const data = await out.save();
        const blob = new Blob([data], { type: 'application/pdf' });
        const ranges = pages.length > 1 ? pages[0] + '-' + pages[pages.length - 1] : String(pages[0]);
        const name = base + '_p' + ranges + '.pdf';
        download(blob, name);
        split.rows = [{ name: name, blob: blob, labelKey: 'tag.extracted', n: pages.length, url: null }];
        renderSplitList();
        setNote(splitNote, 'note.splitExtracted', { pages: pagesLabel(pages.length), time: timeLabel(performance.now() - t0) });
      } else {
        const step = clamp(parseInt($('#split-every').value, 10) || 1, 1, 500);
        const parts = [];
        for (let start = 0; start < n; start += step) {
          const idx = [];
          for (let p = start; p < Math.min(start + step, n); p++) idx.push(p);
          const out = await PDF().PDFDocument.create();
          const copied = await out.copyPages(split.doc, idx);
          copied.forEach((p) => out.addPage(p));
          const data = await out.save();
          parts.push({
            name: t('file.splitPart', { base: base, first: idx[0] + 1, last: idx[idx.length - 1] + 1 }),
            blob: new Blob([data], { type: 'application/pdf' }),
            pages: idx.length
          });
        }
        if (parts.length === 1) {
          download(parts[0].blob, parts[0].name);
          split.rows = [{ name: parts[0].name, blob: parts[0].blob, labelKey: 'split.fileRow', n: parts[0].pages, url: null }];
          renderSplitList();
        } else {
          const zip = new JSZip();
          const used = {};
          parts.forEach((p) => zip.file(uniqueName(p.name, used), p.blob));
          const zblob = await zip.generateAsync({ type: 'blob' });
          const zipName = t('file.splitZip', { base: base, step: step, parts: parts.length });
          download(zblob, zipName);
          const totalPages = parts.reduce((a, p) => a + p.pages, 0);
          split.rows = [{ name: zipName, blob: zblob, labelKey: 'tag.partFiles', parts: parts.length, pages: totalPages, url: null }]
            .concat(parts.map((p) => ({ name: p.name, blob: p.blob, labelKey: 'split.fileRow', n: p.pages, url: null })));
          renderSplitList();
        }
        setNote(splitNote, 'note.splitParts', { files: partsLabel(parts.length), time: timeLabel(performance.now() - t0) });
      }
    } catch (err) {
      const info = pdfErrorInfo(err);
      setNote(splitNote, info.key, info.vars, true);
    }
    btn.disabled = false;
  });

  /* ---------- 클립보드 붙여넣기 (사진) ---------- */
  document.addEventListener('paste', (e) => {
    if (!e.clipboardData) return;
    const items = Array.prototype.slice.call(e.clipboardData.items || []);
    const files = items.filter((i) => i.kind === 'file' && /^image\//.test(i.type)).map((i) => i.getAsFile()).filter(Boolean);
    if (files.length) {
      e.preventDefault();
      addShrinkFiles(files);
      document.getElementById('shrink').scrollIntoView({ block: 'start' });
    }
  });

  /* ---------- 언어 전환 시 동적 UI 다시 그리기 ---------- */
  function refreshDynamic() {
    shrink.files.forEach((e) => renderShrinkRow(e));
    convert.files.forEach((e) => renderShrinkRow(e, () => removeConvert(e)));
    renderMergeList();
    renderMergeResult();
    renderSplitInfo();
    renderSplitList();
    renderShrinkFine();
    updateShrinkSummary();
    updateConvertSummary();
    renderTimeBadge('#shrink-time', shrink.ms);
    renderTimeBadge('#convert-time', convert.ms);
    [shrinkNote, convertNote, mergeNote, splitNote].forEach(renderNote);
  }

  /* ---------- KR / EN 토글 ---------- */
  $$('.lang-btn[data-lang-set]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-lang-set') === 'ko' ? 'ko' : 'en';
      if (next === LANG) return;
      syncUrlLanguage(next);
      applyLang(next, { persist: true });
    });
  });

  /* ---------- 테스트/디버그용 상태 (읽기 전용) ---------- */
  window.__FILEDIET = {
    version: '2026-12-20',
    getState() {
      return {
        lang: LANG,
        shrink: shrink.files.map((e) => ({
          name: e.name, size: e.size, done: !!e.result,
          out: e.result ? e.result.blob.size : null,
          w: e.result ? e.result.w : null, h: e.result ? e.result.h : null,
          srcW: e.result ? e.result.srcW : null,
          ext: e.result ? e.result.ext : null,
          missed: e.result ? e.result.missed : false,
          fileName: e.result ? e.result.fileName : null,
          error: e.errorKey ? t(e.errorKey, e.errorVars) : null
        })),
        convert: convert.files.map((e) => ({
          name: e.name, done: !!e.result,
          out: e.result ? e.result.blob.size : null,
          w: e.result ? e.result.w : null, h: e.result ? e.result.h : null,
          ext: e.result ? e.result.ext : null,
          fileName: e.result ? e.result.fileName : null,
          error: e.errorKey ? t(e.errorKey, e.errorVars) : null
        })),
        merge: merge.files.map((e) => ({ name: e.file.name, pages: e.pages, error: e.errorKey ? t(e.errorKey, e.errorVars) : null })),
        split: { name: split.file ? split.file.name : null, pages: split.pages },
        run: {
          shrinkStarted: shrink.token, shrinkDone: shrink.done,
          convertStarted: convert.token, convertDone: convert.done
        }
      };
    }
  };

  /* ---------- 시작: 언어 결정 (URL > 저장값 > 브라우저 언어) ---------- */
  const detected = detectLang();
  if (detected.source === 'url') saveLang(detected.lang);
  applyLang(detected.lang, { persist: false });
})();

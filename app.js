/* 파일다이어트 — 6가지 도구 (사진 압축 · WebP 변환 · PDF · 글자수 · 맞춤법 · QR)
   100% 브라우저 로컬 처리. 서버로 파일이나 글을 보내는 코드는 한 줄도 없습니다. */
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

  function downloadUrl(url, name) {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /* ---------- 문구 ---------- */
  const LANG = document.documentElement.lang === 'en' ? 'en' : 'ko';
  const I18N = window.FILEDIET_I18N || { ko: {}, en: {} };

  function t(key, vars) {
    const d = I18N[LANG] || {};
    let s = d[key] != null ? d[key] : (I18N.ko && I18N.ko[key] != null ? I18N.ko[key] : key);
    if (vars) s = String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
    return s;
  }

  function stripHtml(s) {
    return String(s).replace(/<[^>]*>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  }

  const pagesLabel = (n) => LANG === 'ko' ? n + '쪽' : n + ' ' + (n === 1 ? 'page' : 'pages');
  const filesLabel = (n) => LANG === 'ko' ? n + '장' : n + ' ' + (n === 1 ? 'file' : 'files');
  const partsLabel = (n) => LANG === 'ko' ? n + '개 파일' : n + ' ' + (n === 1 ? 'file' : 'files');

  function timeLabel(ms) {
    return ms < 1000 ? t('time.ms', { ms: Math.round(ms) }) : t('time.sec', { s: (ms / 1000).toFixed(1) });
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
    if (!node) return;
    node._i18n = key ? { key: key, vars: vars || null, warn: !!warn } : null;
    node.textContent = key ? t(key, vars) : '';
    node.classList.toggle('is-warn', !!warn);
  }

  /* 이미지 코덱 지원 확인 */
  const support = (function () {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const ok = {};
    ['image/jpeg', 'image/png', 'image/webp'].forEach((m) => {
      try { ok[m] = c.toDataURL(m).indexOf('data:' + m) === 0; } catch (e) { ok[m] = false; }
    });
    return ok;
  })();

  const LOSSY = { 'image/jpeg': 1, 'image/webp': 1 };

  async function decodeImage(file) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* 폴백 */ }
      try { return await createImageBitmap(file); } catch (e) { /* 폴백 */ }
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

  function wireDrop(dropEl, inputEl, onFiles) {
    if (!dropEl || !inputEl) return;
    ['dragenter', 'dragover'].forEach((ev) => {
      dropEl.addEventListener(ev, (e) => { e.preventDefault(); dropEl.classList.add('is-over'); });
    });
    ['dragleave', 'dragend'].forEach((ev) => {
      dropEl.addEventListener(ev, () => dropEl.classList.remove('is-over'));
    });
    dropEl.addEventListener('drop', (e) => {
      e.preventDefault();
      dropEl.classList.remove('is-over');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) onFiles(e.dataTransfer.files);
    });
    inputEl.addEventListener('change', () => {
      if (inputEl.files && inputEl.files.length) onFiles(inputEl.files);
      inputEl.value = '';
    });
  }

  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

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

  function renderImgRow(entry, onRemove) {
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
    if (r.srcW && r.w < r.srcW * 0.92) meta.appendChild(el('span', 'f-tag warn', t('tag.scaled', { w: r.w })));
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

  function renderTimeBadge(sel, ms) {
    const badge = $(sel);
    if (!badge) return;
    if (ms == null) { badge.hidden = true; badge.textContent = ''; return; }
    badge.textContent = timeLabel(ms);
    badge.hidden = false;
  }

  /* ═════════════════════ 01 사진 용량 줄이기 ═════════════════════ */
  const shrink = { files: [], token: 0, timer: 0, done: 0, ms: null, fineMissed: false };
  const hasShrink = !!$('#shrink-drop');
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

  function addShrinkFiles(fileList) {
    const files = Array.prototype.slice.call(fileList);
    const imgs = files.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(f.name));
    if (!imgs.length) { setNote(shrinkNote, 'note.imagesOnlyShrink', null, true); return; }
    const skipped = files.length - imgs.length;
    imgs.slice(0, 40).forEach((f) => {
      const entry = {
        id: 's' + Math.random().toString(36).slice(2, 9),
        file: f, name: f.name, size: f.size, type: f.type,
        result: null, previewUrl: URL.createObjectURL(f), busy: false, errorKey: null, errorVars: null
      };
      shrink.files.push(entry);
      shrinkList.appendChild(makeImgRow(entry));
    });
    setNote(shrinkNote, skipped ? 'note.skipped' : null, skipped ? { n: skipped } : null, skipped > 0);
    runShrink();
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
    const node = $('#shrink-fine');
    if (!node) return;
    node.textContent = t(shrink.fineMissed ? 'shrink.fineMissed' : 'shrink.fine');
  }

  function updateShrinkSummary() {
    const done = shrink.files.filter((e) => e.result);
    const totalIn = done.reduce((a, e) => a + e.size, 0);
    const totalOut = done.reduce((a, e) => a + e.result.blob.size, 0);
    const saved = $('#shrink-saved');
    const unit = $('#shrink-saved-unit');
    const sum = $('#shrink-sum');
    if (!saved) return;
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
    $('#shrink-zip').disabled = false;
  }

  async function runShrink() {
    if (!hasShrink) return;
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
      renderImgRow(entry);
      try {
        if (!entry.bitmap) {
          try { entry.bitmap = await decodeImage(entry.file); }
          catch (e) { throw i18nError(/heic|heif/i.test(entry.name) ? 'err.heic' : 'err.imgOpenFallback'); }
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
        if (mime === 'image/webp' && !support['image/webp']) { mime = 'image/jpeg'; converted = null; convertedKey = 'tag.unsupportedWebp'; }
        if (mime === 'image/png' && !support['image/png']) mime = 'image/jpeg';

        let res;
        if (cfg.mode === 'target') {
          const target = cfg.targetKB * 1024 * 0.99;
          res = await compressToTarget(bmp, mime, target, cfg.width);
          if (cfg.fmt === 'auto' && mime === 'image/png' && support['image/webp']) {
            const alt = await compressToTarget(bmp, 'image/webp', target, cfg.width);
            if (alt && !alt.missed) {
              const keepPng = res && !res.missed && res.w >= alt.w * 0.7;
              if (!keepPng) { res = alt; mime = 'image/webp'; converted = 'PNG→WebP'; convertedKey = null; }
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
        const targetBytes = cfg.mode === 'target' ? cfg.targetKB * 1024 * 0.99 : Infinity;
        if (res.blob.size >= entry.size && entry.size <= targetBytes) {
          entry.result = {
            blob: entry.file, w: srcW, h: srcH, srcW, missed: false, unchanged: true,
            converted: null, convertedKey: null, ext: extOf(entry.name) || extForMime(mime), fileName: entry.name
          };
        } else {
          const ext = extForMime(mime);
          const kb = Math.max(1, Math.round(res.blob.size / 1024));
          entry.result = {
            blob: res.blob, w: res.w, h: res.h, srcW, missed: !!res.missed,
            converted, convertedKey, ext, fileName: baseName(entry.name) + '_' + kb + 'KB.' + ext
          };
        }
        entry.result.url = URL.createObjectURL(entry.result.blob);
        entry.busy = false;
      } catch (err) {
        entry.busy = false;
        setEntryError(entry, err, 'err.genericShrink');
      }
      if (shrink.token !== token) return;
      renderImgRow(entry);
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
      fails ? { n: fails } : missed ? { n: missed } : null, fails > 0);
    if (shrink.files.some((e) => e.result && e.result.missed)) {
      shrink.fineMissed = true;
      renderShrinkFine();
    }
  }

  if (hasShrink) {
    wireDrop($('#shrink-drop'), $('#shrink-input'), addShrinkFiles);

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
    $$('#tool .chip[data-target]').forEach((chip) => {
      chip.addEventListener('click', () => {
        $$('#tool .chip[data-target]').forEach((c) => c.classList.remove('is-on'));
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
        download(await zip.generateAsync({ type: 'blob', compression: 'STORE' }), t('file.shrinkZip', { n: done.length }));
        setNote(shrinkNote, 'note.zipDone');
      } catch (err) {
        setNote(shrinkNote, 'note.zipFail', { msg: err.message }, true);
      }
      btn.textContent = t('shrink.zip');
      btn.disabled = false;
    });

    document.addEventListener('paste', (e) => {
      if (!e.clipboardData) return;
      const items = Array.prototype.slice.call(e.clipboardData.items || []);
      const files = items.filter((i) => i.kind === 'file' && /^image\//.test(i.type)).map((i) => i.getAsFile()).filter(Boolean);
      if (files.length) {
        e.preventDefault();
        addShrinkFiles(files);
      }
    });
  }

  /* ═════════════════════ 02 WebP 변환 ═════════════════════ */
  const convert = { files: [], token: 0, done: 0, ms: null };
  const hasConvert = !!$('#convert-drop');
  const convertNote = $('#convert-note');

  function updateConvertSummary() {
    const done = convert.files.filter((e) => e.result);
    const totalOut = done.reduce((a, e) => a + e.result.blob.size, 0);
    if (!$('#convert-count')) return;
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
    if (!imgs.length) { setNote(convertNote, 'note.imagesOnlyConvert', null, true); return; }
    imgs.slice(0, 40).forEach((f) => {
      const entry = {
        id: 'c' + Math.random().toString(36).slice(2, 9),
        file: f, name: f.name, size: f.size, type: f.type,
        result: null, previewUrl: URL.createObjectURL(f), busy: false, errorKey: null, errorVars: null
      };
      convert.files.push(entry);
      $('#convert-list').appendChild(makeImgRow(entry));
    });
    runConvert();
  }

  function removeConvert(entry) {
    const i = convert.files.indexOf(entry);
    if (i >= 0) convert.files.splice(i, 1);
    if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
    if (entry.result && entry.result.url) URL.revokeObjectURL(entry.result.url);
    if (entry.el && entry.el.li.parentNode) entry.el.li.parentNode.removeChild(entry.el.li);
    updateConvertSummary();
  }

  async function runConvert() {
    if (!hasConvert) return;
    const entries = convert.files.slice();
    if (!entries.length) return;
    const token = ++convert.token;
    const fmt = ($('input[name="convert-format"]:checked') || {}).value || 'image/webp';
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
      renderImgRow(entry, () => removeConvert(entry));
      try {
        if (!entry.bitmap) {
          try { entry.bitmap = await decodeImage(entry.file); }
          catch (e) { throw i18nError(/heic|heif/i.test(entry.name) ? 'err.heic' : 'err.imgOpenFallback'); }
        }
        const bmp = entry.bitmap;
        const srcW = bmp.width, srcH = bmp.height;
        let w = srcW, h = srcH;
        if (width > 0 && width < srcW) {
          w = width;
          h = Math.max(1, Math.round(srcH * width / srcW));
        }
        let outFmt = fmt;
        if (outFmt === 'image/webp' && !support['image/webp']) outFmt = 'image/jpeg';
        const blob = await encodeCanvas(bmp, w, h, outFmt, quality);
        if (convert.token !== token) return;
        if (entry.result && entry.result.url) URL.revokeObjectURL(entry.result.url);
        const ext = extForMime(outFmt);
        entry.result = {
          blob, w: Math.round(w), h: Math.round(h), srcW, ext,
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
      renderImgRow(entry, () => removeConvert(entry));
      updateConvertSummary();
    });

    if (convert.token !== token) return;
    convert.done = token;
    convert.ms = performance.now() - t0;
    renderTimeBadge('#convert-time', convert.ms);
    const fails = entries.filter((e) => e.errorKey).length;
    setNote(convertNote, fails ? 'note.convertFail' : 'note.doneDownload', fails ? { n: fails } : null, fails > 0);
  }

  if (hasConvert) {
    wireDrop($('#convert-drop'), $('#convert-input'), addConvertFiles);
    $$('input[name="convert-format"]').forEach((r) => r.addEventListener('change', () => { if (convert.files.length) runConvert(); }));
    $('#convert-width').addEventListener('input', () => { if (convert.files.length) runConvert(); });
    $$('#tool .chip[data-width]').forEach((chip) => {
      chip.addEventListener('click', () => {
        $$('#tool .chip[data-width]').forEach((c) => c.classList.remove('is-on'));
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
  }

  /* ═════════════════════ 03 PDF ═════════════════════ */
  const PDF = () => window.PDFLib;

  function pdfErrorInfo(err) {
    const msg = String((err && err.message) || err);
    if (/encrypt/i.test(msg)) return { key: 'pdf.errEncrypted' };
    if (/no pdf header|invalid pdf|FailedToParse/i.test(msg)) return { key: 'pdf.errNotPdf' };
    return { key: 'pdf.errGeneric', vars: { msg: msg } };
  }

  /* --- 합치기 --- */
  const merge = { files: [], result: null };
  const hasMerge = !!$('#merge-drop');
  const mergeList = $('#merge-list');
  const mergeNote = $('#merge-note');

  function renderMergeList() {
    if (!mergeList) return;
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
        meta.appendChild(el('span', 'f-err', t(entry.errorKey, entry.errorVars)));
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
      rm.addEventListener('click', () => { merge.files.splice(idx, 1); renderMergeList(); });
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
    if (!list) return;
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
    if (!files.length) { setNote(mergeNote, 'note.pdfOnly', null, true); return; }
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

  if (hasMerge) {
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
        merge.result = { name, blob, pages: total, url: URL.createObjectURL(blob) };
        renderMergeResult();
        setNote(mergeNote, 'note.mergeDone', { pages: pagesLabel(total), time: timeLabel(performance.now() - t0) });
      } catch (err) {
        const info = pdfErrorInfo(err);
        setNote(mergeNote, info.key, info.vars, true);
      }
      btn.disabled = false;
    });
  }

  /* --- 나누기 --- */
  const split = { file: null, doc: null, pages: 0, rows: [] };
  const hasSplit = !!$('#split-drop');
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
        for (let p = a; p <= b; p++) if (p >= 1 && p <= n && !seen[p]) { seen[p] = 1; out.push(p); }
      } else if (/^\d+$/.test(part)) {
        const p = parseInt(part, 10);
        if (p >= 1 && p <= n && !seen[p]) { seen[p] = 1; out.push(p); }
      }
    });
    return out;
  }

  function renderSplitInfo() {
    const info = $('#split-info');
    if (!info) return;
    if (!split.file || !split.pages) { info.textContent = ''; return; }
    info.textContent = t('split.info', { name: split.file.name, pages: pagesLabel(split.pages), size: fmtBytes(split.file.size) });
  }

  function splitRowVars(row) {
    if (row.labelKey === 'tag.extracted' || row.labelKey === 'split.fileRow') return { pages: pagesLabel(row.n) };
    if (row.labelKey === 'tag.partFiles') return { partsLabel: partsLabel(row.parts), pages: pagesLabel(row.pages) };
    return row.vars || null;
  }

  function renderSplitList() {
    const list = $('#split-list');
    if (!list) return;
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
    } catch (err) {
      const info = pdfErrorInfo(err);
      setNote(splitNote, info.key, info.vars, true);
    }
  }

  if (hasSplit) {
    wireDrop($('#split-drop'), $('#split-input'), async (files) => {
      const f = Array.prototype.slice.call(files)[0];
      if (!f) return;
      if (!/pdf$/i.test(f.name) && f.type !== 'application/pdf') { setNote(splitNote, 'note.pdfOnly', null, true); return; }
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
          split.rows = [{ name, blob, labelKey: 'tag.extracted', n: pages.length, url: null }];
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
              name: t('file.splitPart', { base, first: idx[0] + 1, last: idx[idx.length - 1] + 1 }),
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
            const zipName = t('file.splitZip', { base, step, parts: parts.length });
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
  }

  /* --- 구조 최적화 --- */
  const optimize = { file: null, result: null };
  const hasOpt = !!$('#opt-drop');
  const optNote = $('#opt-note');

  function renderOptList() {
    const list = $('#opt-list');
    if (!list) return;
    list.innerHTML = '';
    if (!optimize.result) return;
    const r = optimize.result;
    const li = el('li', 'f-row');
    li.appendChild(el('span', 'f-thumb', 'PDF'));
    const main = el('div', 'f-main');
    main.appendChild(el('span', 'f-name', r.name));
    const meta = el('div', 'f-meta');
    meta.appendChild(el('span', '', fmtBytes(r.before)));
    meta.appendChild(el('span', 'arrow', '→'));
    meta.appendChild(el('b', '', fmtBytes(r.blob.size)));
    meta.appendChild(el('span', 'f-tag ok', t('opt.tag')));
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

  if (hasOpt) {
    wireDrop($('#opt-drop'), $('#opt-input'), async (files) => {
      const f = Array.prototype.slice.call(files)[0];
      if (!f) return;
      if (!/pdf$/i.test(f.name) && f.type !== 'application/pdf') { setNote(optNote, 'note.pdfOnly', null, true); return; }
      optimize.file = f;
      optimize.result = null;
      renderOptList();
      $('#opt-run').disabled = false;
      setNote(optNote, null);
    });
    $('#opt-clear').addEventListener('click', () => {
      optimize.file = null;
      optimize.result = null;
      $('#opt-input').value = '';
      $('#opt-run').disabled = true;
      renderOptList();
      setNote(optNote, null);
    });
    $('#opt-run').addEventListener('click', async () => {
      if (!optimize.file) return;
      const btn = $('#opt-run');
      btn.disabled = true;
      setNote(optNote, 'opt.busy');
      const t0 = performance.now();
      try {
        const bytes = new Uint8Array(await optimize.file.arrayBuffer());
        const doc = await PDF().PDFDocument.load(bytes, { updateMetadata: false });
        const data = await doc.save({ useObjectStreams: true, addDefaultPage: false });
        const blob = new Blob([data], { type: 'application/pdf' });
        const before = optimize.file.size;
        if (blob.size >= before) {
          setNote(optNote, 'opt.same', { time: timeLabel(performance.now() - t0) });
          optimize.result = null;
          renderOptList();
        } else {
          const pct = Math.round((1 - blob.size / before) * 100);
          const name = t('file.optimized', { base: baseName(optimize.file.name) });
          download(blob, name);
          if (optimize.result && optimize.result.url) URL.revokeObjectURL(optimize.result.url);
          optimize.result = { name, blob, before, url: URL.createObjectURL(blob) };
          renderOptList();
          setNote(optNote, 'opt.done', { before: fmtBytes(before), after: fmtBytes(blob.size), pct, time: timeLabel(performance.now() - t0) });
        }
      } catch (err) {
        const info = pdfErrorInfo(err);
        setNote(optNote, info.key, info.vars, true);
      }
      btn.disabled = false;
    });
  }

  /* ═════════════════════ 04 글자수 세기 ═════════════════════ */
  const hasCount = !!$('#cc-text');

  function normalizeText(v) { return String(v == null ? '' : v).replace(/\r\n?/g, '\n'); }

  function graphemes(s) {
    if (window.Intl && Intl.Segmenter) {
      try {
        const seg = new Intl.Segmenter(LANG === 'en' ? 'en' : 'ko', { granularity: 'grapheme' });
        return Array.from(seg.segment(s), (x) => x.segment);
      } catch (e) { /* 폴백 */ }
    }
    return Array.from(s);
  }

  function countStats(text) {
    const s = normalizeText(text);
    const gs = graphemes(s);
    let withSpaces = 0, without = 0, euckr = 0, utf8 = 0, neis = 0, words = 0, lines = 0;
    gs.forEach((g) => {
      withSpaces += 1;
      const isSpace = /^\s+$/.test(g);
      if (!isSpace) without += 1;
      for (const ch of g) {
        const cp = ch.codePointAt(0);
        // EUC-KR: ASCII 1바이트, 그 외 2바이트 (줄바꿈 1바이트)
        euckr += cp <= 0x7F ? 1 : 2;
        // NEIS: 한글·한자 3바이트, ASCII 1바이트, 줄바꿈 2바이트, 그 외 다국어 3바이트
        if (cp === 0x0A) neis += 2;
        else if (cp <= 0x7F) neis += 1;
        else neis += 3;
        // UTF-8
        utf8 += cp <= 0x7F ? 1 : cp <= 0x7FF ? 2 : cp <= 0xFFFF ? 3 : 4;
      }
    });
    const trimmed = s.trim();
    words = trimmed ? trimmed.split(/\s+/).length : 0;
    lines = s === '' ? 0 : s.split('\n').length;
    // 문장: 마침표·물음표·느낌표(전각 포함)로 끝나는 덩어리
    let sentences = 0;
    s.split(/[.!?。！？]+/).forEach((part) => { if (part.trim()) sentences += 1; });
    return { withSpaces, without, euckr, neis, utf8, words, lines, sentences, chars: gs.length };
  }

  function metricValue(st, metric) {
    if (metric === 'charsNo') return st.without;
    if (metric === 'euckr') return st.euckr;
    if (metric === 'neis') return st.neis;
    if (metric === 'utf8') return st.utf8;
    return st.withSpaces;
  }

  const UNIT = { chars: { ko: '자', en: ' chars' }, charsNo: { ko: '자', en: ' chars' }, euckr: { ko: 'B', en: 'B' }, neis: { ko: 'B', en: 'B' }, utf8: { ko: 'B', en: 'B' } };

  function renderCount() {
    if (!hasCount) return;
    const st = countStats($('#cc-text').value);
    const set = (id, v) => { const n = $('#' + id); if (n) n.textContent = String(v); };
    set('cc-with', st.withSpaces);
    set('cc-without', st.without);
    set('cc-euckr', st.euckr);
    set('cc-neis', st.neis);
    set('cc-utf8', st.utf8);
    set('cc-words', st.words);
    set('cc-lines', st.lines);
    set('cc-sentences', st.sentences);

    const metric = $('#cc-metric').value;
    const target = Math.max(1, parseInt($('#cc-target').value, 10) || 1);
    const value = metricValue(st, metric);
    const pct = Math.min(999, Math.round(value / target * 100));
    $('#cc-gauge-pct').textContent = String(pct);
    const bar = $('#cc-gauge-bar');
    if (bar) {
      bar.style.width = Math.min(100, pct) + '%';
      bar.className = pct > 100 ? 'over' : pct >= 80 ? 'near' : '';
    }
    const gauge = $('#cc-gauge');
    if (gauge) gauge.setAttribute('aria-valuenow', String(Math.min(100, pct)));
    const unit = UNIT[metric][LANG];
    const note = $('#cc-goal-note');
    if (!st.withSpaces) note.textContent = t('cc.goalIdle');
    else if (value > target) note.textContent = t('cc.goalOver', { over: value - target, unit });
    else if (value === target) note.textContent = t('cc.goalExact');
    else note.textContent = t('cc.goalOk', { left: target - value, unit });
  }

  if (hasCount) {
    const ta = $('#cc-text');
    ta.addEventListener('input', renderCount);
    $('#cc-metric').addEventListener('change', renderCount);
    $('#cc-target').addEventListener('input', renderCount);
    $$('#tool .chip[data-preset]').forEach((chip) => {
      chip.addEventListener('click', () => {
        $$('#tool .chip[data-preset]').forEach((c) => c.classList.remove('is-on'));
        chip.classList.add('is-on');
        $('#cc-metric').value = chip.dataset.metric;
        $('#cc-target').value = chip.dataset.target;
        renderCount();
      });
    });
    $('#cc-copy').addEventListener('click', async () => {
      const v = ta.value;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(v);
        else { ta.select(); document.execCommand('copy'); ta.setSelectionRange(v.length, v.length); }
        setNote($('#cc-note'), 'cc.copied');
      } catch (e) {
        setNote($('#cc-note'), 'cc.copyFail', null, true);
      }
    });
    $('#cc-clear').addEventListener('click', () => {
      ta.value = '';
      renderCount();
      setNote($('#cc-note'), null);
      ta.focus();
    });
    renderCount();
  }

  /* ═════════════════════ 05 맞춤법·띄어쓰기 ═════════════════════ */
  const hasSpell = !!$('#sc-text');
  const spellRules = (window.FILEDIET_SPELL && window.FILEDIET_SPELL.rules) || [];

  function spellCheck(text) {
    const src = normalizeText(text);
    const hits = [];
    const used = [];
    const overlaps = (a, b) => used.some((u) => a < u[1] && b > u[0]);
    spellRules.forEach((rule) => {
      let re;
      try { re = new RegExp(rule.wrong, rule.flags || 'g'); } catch (e) { return; }
      let m;
      let guard = 0;
      while ((m = re.exec(src)) !== null && guard < 500) {
        guard++;
        const start = m.index;
        const end = start + m[0].length;
        if (m[0].length === 0) { re.lastIndex++; continue; }
        if (!overlaps(start, end)) {
          const suggestion = m[0].replace(new RegExp(rule.wrong, (rule.flags || 'g').replace('g', '')), rule.right);
          if (suggestion !== m[0]) {
            hits.push({
              ruleId: rule.id, cat: rule.cat, start, end,
              original: m[0], suggestion, note: rule.note || ''
            });
            used.push([start, end]);
          }
        }
      }
    });
    hits.sort((a, b) => a.start - b.start);
    return hits;
  }

  let spellHits = [];

  function renderSpell() {
    if (!hasSpell) return;
    const src = $('#sc-text').value;
    spellHits = src.trim() ? spellCheck(src) : [];
    const list = $('#sc-list');
    list.innerHTML = '';
    $('#sc-count').textContent = String(spellHits.length);
    const sum = $('#sc-sum');
    if (!src.trim()) sum.textContent = t('sc.sumIdle');
    else if (!spellHits.length) sum.textContent = t('sc.sumOk');
    else sum.textContent = t('sc.sumFound', { n: spellHits.length });

    spellHits.forEach((hit, idx) => {
      const li = el('li', 'hit-row');
      const head = el('div', 'hit-head');
      head.appendChild(el('span', 'hit-cat', t('sc.cat.' + hit.cat)));
      const pair = el('p', 'hit-pair');
      pair.appendChild(el('span', 'hit-wrong', hit.original));
      pair.appendChild(el('span', 'hit-arrow', '→'));
      pair.appendChild(el('span', 'hit-right', hit.suggestion));
      head.appendChild(pair);
      li.appendChild(head);
      if (hit.note) li.appendChild(el('p', 'hit-note', hit.note));
      const side = el('div', 'hit-side');
      const apply = el('button', 'f-dl', t('sc.apply'));
      apply.type = 'button';
      apply.addEventListener('click', () => applyHit(hit));
      side.appendChild(apply);
      li.appendChild(side);
      list.appendChild(li);
    });
  }

  function applyHit(hit) {
    const ta = $('#sc-text');
    const v = ta.value;
    const caret = ta.selectionStart;
    ta.value = v.slice(0, hit.start) + hit.suggestion + v.slice(hit.end);
    const delta = hit.suggestion.length - (hit.end - hit.start);
    const next = caret >= hit.end ? caret + delta : caret;
    ta.setSelectionRange(next, next);
    renderSpell();
    setNote($('#sc-note'), 'sc.appliedOne');
  }

  function applyAllHits() {
    const ta = $('#sc-text');
    if (!spellHits.length) { setNote($('#sc-note'), 'sc.nothing'); return; }
    let out = ta.value;
    const n = spellHits.length;
    for (let i = spellHits.length - 1; i >= 0; i--) {
      const h = spellHits[i];
      out = out.slice(0, h.start) + h.suggestion + out.slice(h.end);
    }
    ta.value = out;
    renderSpell();
    setNote($('#sc-note'), 'sc.appliedAll', { n });
  }

  if (hasSpell) {
    const ta = $('#sc-text');
    let timer = 0;
    ta.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(renderSpell, 180);
    });
    $('#sc-fixall').addEventListener('click', applyAllHits);
    $('#sc-copy').addEventListener('click', async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(ta.value);
        else { ta.select(); document.execCommand('copy'); }
        setNote($('#sc-note'), 'sc.copied');
      } catch (e) {
        setNote($('#sc-note'), 'sc.copyFail', null, true);
      }
    });
    $('#sc-clear').addEventListener('click', () => {
      ta.value = '';
      renderSpell();
      setNote($('#sc-note'), null);
      ta.focus();
    });
    renderSpell();
  }

  /* ═════════════════════ 06 QR코드 ═════════════════════ */
  const hasQr = !!$('#qr-canvas');
  const QR_STATE = { type: 'url', payload: '', lastError: null };

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return [0, 0, 0];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function luminance(rgb) {
    const a = rgb.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  }

  function contrastRatio(a, b) {
    const l1 = luminance(a), l2 = luminance(b);
    const hi = Math.max(l1, l2), lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  }

  function escapeWifi(s) {
    return String(s == null ? '' : s).replace(/([\\;,":])/g, '\\$1');
  }

  function qrPayload() {
    const type = QR_STATE.type;
    if (type === 'text') {
      const v = $('#qr-text').value;
      if (!v.trim()) return { ok: false, error: t('qr.errTextEmpty') };
      return { ok: true, value: v };
    }
    if (type === 'wifi') {
      const ssid = $('#qr-ssid').value.trim();
      const sec = $('#qr-sec').value;
      if (!ssid) return { ok: false, error: t('qr.errSsid') };
      let out = 'WIFI:T:' + (sec === 'nopass' ? 'nopass' : sec) + ';S:' + escapeWifi(ssid) + ';';
      if (sec !== 'nopass') {
        const pw = $('#qr-pw').value;
        if (!pw) return { ok: false, error: t('qr.errPw') };
        out += 'P:' + escapeWifi(pw) + ';';
      }
      if ($('#qr-hidden').checked) out += 'H:true;';
      out += ';';
      return { ok: true, value: out };
    }
    let v = String($('#qr-url').value || '').trim();
    if (!v) return { ok: false, error: t('qr.errUrlEmpty') };
    if (/\s/.test(v)) return { ok: false, error: t('qr.errUrlSpace') };
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(v)) v = 'https://' + v;
    let u;
    try { u = new URL(v); } catch (e) { return { ok: false, error: t('qr.errUrlBad') }; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, error: t('qr.errUrlBad') };
    if (!u.hostname || (u.hostname.indexOf('.') === -1 && u.hostname !== 'localhost')) return { ok: false, error: t('qr.errUrlBad') };
    return { ok: true, value: u.href };
  }

  function qrModel(text, ecc) {
    if (typeof QRCode === 'undefined' || typeof QRCode.create !== 'function') throw new Error(t('qr.errLib'));
    const level = ['L', 'M', 'Q', 'H'].indexOf(ecc) >= 0 ? ecc : 'M';
    const qr = QRCode.create(text, { errorCorrectionLevel: level });
    return { version: qr.version, count: qr.modules.size, data: qr.modules.data };
  }

  function renderQrCanvas(text) {
    const canvas = $('#qr-canvas');
    const model = qrModel(text, $('#qr-ecc').value);
    const margin = 4;
    const total = model.count + margin * 2;
    const px = clamp(parseInt($('#qr-size').value, 10) || 600, 120, 2000);
    const fg = $('#qr-fg').value, bg = $('#qr-bg').value;
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = fg;
    for (let r = 0; r < model.count; r++) {
      const y0 = Math.round((margin + r) * px / total);
      const y1 = Math.round((margin + r + 1) * px / total);
      for (let c = 0; c < model.count; c++) {
        if (!model.data[r * model.count + c]) continue;
        const x0 = Math.round((margin + c) * px / total);
        const x1 = Math.round((margin + c + 1) * px / total);
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
    }
    return { version: model.version, modules: model.count, px };
  }

  function qrSvg(text) {
    const model = qrModel(text, $('#qr-ecc').value);
    const margin = 4;
    const n = model.count;
    const total = n + margin * 2;
    const fg = $('#qr-fg').value.replace('#', '%23');
    const bg = $('#qr-bg').value;
    let d = '';
    for (let r = 0; r < n; r++) {
      let c = 0;
      while (c < n) {
        if (!model.data[r * n + c]) { c++; continue; }
        const start = c;
        while (c < n && model.data[r * n + c]) c++;
        d += 'M' + (margin + start) + ' ' + (margin + r) + 'h' + (c - start) + 'v1h-' + (c - start) + 'z';
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '" shape-rendering="crispEdges" role="img" aria-label="QR code">'
      + '<rect width="' + total + '" height="' + total + '" fill="' + bg + '"/>'
      + '<path fill="#' + fg + '" d="' + d + '"/></svg>';
  }

  function renderQr() {
    if (!hasQr) return;
    const res = qrPayload();
    const warn = $('#qr-warn');
    const info = $('#qr-info');
    if (!res.ok) {
      QR_STATE.lastError = res.error;
      QR_STATE.payload = '';
      const canvas = $('#qr-canvas');
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#f4f6f5';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      info.textContent = res.error;
      warn.hidden = true;
      $('#qr-png').disabled = true;
      $('#qr-svg').disabled = true;
      return;
    }
    QR_STATE.lastError = null;
    QR_STATE.payload = res.value;
    let out;
    try {
      out = renderQrCanvas(res.value);
    } catch (err) {
      const canvas = $('#qr-canvas');
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      info.textContent = t('qr.errTooLong');
      warn.hidden = true;
      $('#qr-png').disabled = true;
      $('#qr-svg').disabled = true;
      return;
    }
    const bytes = new TextEncoder().encode(res.value).length;
    info.textContent = t('qr.info', { v: out.version, m: out.modules, bytes });
    const ratio = contrastRatio(hexToRgb($('#qr-fg').value), hexToRgb($('#qr-bg').value));
    warn.hidden = ratio >= 3;
    if (!warn.hidden) warn.textContent = t('qr.lowContrast');
    $('#qr-png').disabled = false;
    $('#qr-svg').disabled = false;
  }

  if (hasQr) {
    $$('input[name="qr-type"]').forEach((r) => r.addEventListener('change', () => {
      QR_STATE.type = r.value;
      $('#qr-url-box').hidden = r.value !== 'url';
      $('#qr-text-box').hidden = r.value !== 'text';
      $('#qr-wifi-box').hidden = r.value !== 'wifi';
      renderQr();
    }));
    ['#qr-url', '#qr-text', '#qr-ssid', '#qr-pw'].forEach((sel) => {
      const node = $(sel);
      if (node) node.addEventListener('input', renderQr);
    });
    ['#qr-sec', '#qr-ecc', '#qr-size', '#qr-fg', '#qr-bg'].forEach((sel) => {
      const node = $(sel);
      if (node) node.addEventListener('change', renderQr);
    });
    $('#qr-hidden').addEventListener('change', renderQr);
    $('#qr-png').addEventListener('click', () => {
      if (!QR_STATE.payload) return;
      const canvas = $('#qr-canvas');
      canvas.toBlob((blob) => {
        if (blob) {
          download(blob, 'qrcode-' + canvas.width + '.png');
          setNote($('#qr-note'), 'qr.png');
        }
      }, 'image/png');
    });
    $('#qr-svg').addEventListener('click', () => {
      if (!QR_STATE.payload) return;
      const svg = qrSvg(QR_STATE.payload);
      download(new Blob([svg], { type: 'image/svg+xml' }), 'qrcode.svg');
      setNote($('#qr-note'), 'qr.svg');
    });
    $('#qr-clear').addEventListener('click', () => {
      $('#qr-url').value = 'https://file.1yeol.com/';
      $('#qr-text').value = '';
      $('#qr-ssid').value = '';
      $('#qr-pw').value = '';
      $('#qr-hidden').checked = false;
      $('#qr-fg').value = '#0e4a43';
      $('#qr-bg').value = '#ffffff';
      $('#qr-ecc').value = 'M';
      $('#qr-size').value = '600';
      renderQr();
      setNote($('#qr-note'), null);
    });
    renderQr();
  }

  /* ---------- 옛 링크 호환: ?lang=en · 해시 도구 링크 ---------- */
  (function redirectOldLang() {
    let q;
    try { q = new URLSearchParams(location.search).get('lang'); } catch (e) { return; }
    if (q !== 'en' && q !== 'ko') return;
    if (q === LANG) return;
    const path = location.pathname.replace(/^\/en(?=\/|$)/, '') || '/';
    const next = (q === 'en' ? '/en' : '') + (path === '/' ? '/' : path);
    location.replace(next + location.hash);
  })();

  /* ---------- 옛 해시 링크를 새 주소로 (예: /#shrink → /image-compress/) ---------- */
  (function redirectOldHash() {
    const map = { '#shrink': '/image-compress/', '#convert': '/webp/', '#pdf': '/pdf-merge/',
                  '#tools': '/', '#tips': '/image-compress/', '#char': '/char-count/',
                  '#spell': '/spell-check/', '#qr': '/qr/' };
    const target = map[(location.hash || '').toLowerCase()];
    if (!target) return;
    const pageName = document.body.getAttribute('data-page') || 'home';
    if (pageName !== 'home') return;
    if (location.hash === '#tools') return;
    location.replace((LANG === 'en' ? '/en' : '') + target);
  })();

  window.addEventListener('hashchange', function () {
    if ((document.body.getAttribute('data-page') || 'home') !== 'home') return;
    const map = { '#shrink': '/image-compress/', '#convert': '/webp/', '#pdf': '/pdf-merge/',
                  '#tips': '/image-compress/', '#char': '/char-count/',
                  '#spell': '/spell-check/', '#qr': '/qr/' };
    const target = map[(location.hash || '').toLowerCase()];
    if (target) location.replace((LANG === 'en' ? '/en' : '') + target);
  });

  /* ---------- 테스트/디버그용 상태 (읽기 전용) ---------- */
  window.__FILEDIET = {
    version: '2026-12-31',
    lang: LANG,
    countText: (v) => countStats(v),
    spellCheck: (v) => spellCheck(v),
    qrPayloadValue: () => QR_STATE.payload,
    qrSvgString: () => (QR_STATE.payload ? qrSvg(QR_STATE.payload) : ''),
    previewToDataURL: () => $('#qr-canvas').toDataURL('image/png'),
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
        count: hasCount ? countStats($('#cc-text').value) : null,
        spell: hasSpell ? { count: spellHits.length, hits: spellHits.map((h) => ({ original: h.original, suggestion: h.suggestion, cat: h.cat })) } : null,
        qr: hasQr ? { payload: QR_STATE.payload, error: QR_STATE.lastError } : null,
        run: {
          shrinkStarted: shrink.token, shrinkDone: shrink.done,
          convertStarted: convert.token, convertDone: convert.done
        }
      };
    }
  };
})();

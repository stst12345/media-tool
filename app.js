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

  function timeLabel(ms) {
    return ms < 1000 ? Math.round(ms) + 'ms 만에 완료' : (ms / 1000).toFixed(1) + '초 만에 완료';
  }

  function setNote(node, msg, warn) {
    node.textContent = msg || '';
    node.classList.toggle('is-warn', !!warn);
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
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('이미지를 열 수 없습니다')); };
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
        else reject(new Error('이 형식으로 저장할 수 없습니다'));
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
  const shrink = { files: [], token: 0, timer: 0, done: 0 };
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
      setNote(shrinkNote, '이미지 파일만 넣을 수 있습니다 (JPG·PNG·WebP).', true);
      return;
    }
    let skipped = files.length - imgs.length;
    imgs.slice(0, 40).forEach((f) => {
      const entry = {
        id: 's' + Math.random().toString(36).slice(2, 9),
        file: f,
        name: f.name,
        size: f.size,
        type: f.type,
        result: null,
        previewUrl: URL.createObjectURL(f)
      };
      shrink.files.push(entry);
      shrinkList.appendChild(makeImgRow(entry));
    });
    setNote(shrinkNote, skipped ? '이미지가 아닌 ' + skipped + '개는 건너뛰었습니다.' : '', skipped > 0);
    runShrink();
  }

  function renderShrinkRow(entry, onRemove) {
    const { meta, side, li } = entry.el;
    const r = entry.result;
    const remove = onRemove || (() => removeShrink(entry));
    meta.innerHTML = '';
    if (entry.error) {
      li.classList.add('is-fail');
      li.classList.remove('is-busy');
      meta.appendChild(el('span', 'f-err', entry.error));
      side.innerHTML = '';
      const rm = el('button', 'f-ico-btn', '✕');
      rm.type = 'button';
      rm.title = '목록에서 빼기';
      rm.addEventListener('click', remove);
      side.appendChild(rm);
      return;
    }
    if (!r) return;
    li.classList.remove('is-fail');
    li.classList.remove('is-busy');
    const tag = el('span', 'f-tag ok', '완료');
    if (r.missed) { tag.className = 'f-tag warn'; tag.textContent = '목표 근접'; }
    else if (r.converted) { tag.className = 'f-tag'; tag.textContent = r.converted; }

    meta.appendChild(el('span', '', fmtBytes(entry.size)));
    meta.appendChild(el('span', 'arrow', '→'));
    const out = el('b', '', fmtBytes(r.blob.size));
    meta.appendChild(out);
    const pct = entry.size > 0 ? Math.round((1 - r.blob.size / entry.size) * 100) : 0;
    if (r.unchanged) {
      meta.appendChild(el('span', 'f-tag', '원본 유지'));
    } else {
      const pctTag = el('span', pct > 0 ? 'f-tag ok' : pct < 0 ? 'f-tag warn' : 'f-tag',
        pct > 0 ? '-' + pct + '%' : pct < 0 ? '+' + (-pct) + '%' : '0%');
      meta.appendChild(pctTag);
      meta.appendChild(tag);
    }
    meta.appendChild(el('span', '', r.w + '×' + r.h + 'px'));
    if (r.srcW && r.w < r.srcW * 0.92) {
      meta.appendChild(el('span', 'f-tag warn', '가로 ' + r.w + 'px로 축소'));
    }
    side.innerHTML = '';
    if (r.url) {
      const a = el('a', 'f-dl', '받기');
      a.href = r.url;
      a.download = r.fileName;
      side.appendChild(a);
    }
    const rm = el('button', 'f-ico-btn', '✕');
    rm.type = 'button';
    rm.title = '목록에서 빼기';
    rm.addEventListener('click', remove);
    side.appendChild(rm);
  }

  function removeConvert(entry) {
    const i = convert.files.indexOf(entry);
    if (i >= 0) convert.files.splice(i, 1);
    if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
    if (entry.result && entry.result.url) URL.revokeObjectURL(entry.result.url);
    if (entry.el && entry.el.li.parentNode) entry.el.li.parentNode.removeChild(entry.el.li);
    const done = convert.files.filter((e) => e.result).length;
    $('#convert-count').textContent = String(done);
    $('#convert-zip').disabled = done === 0;
  }

  function removeShrink(entry) {
    const i = shrink.files.indexOf(entry);
    if (i >= 0) shrink.files.splice(i, 1);
    if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
    if (entry.result && entry.result.url) URL.revokeObjectURL(entry.result.url);
    if (entry.el && entry.el.li.parentNode) entry.el.li.parentNode.removeChild(entry.el.li);
    updateShrinkSummary();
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
      unit.textContent = '% 절감';
      sum.textContent = shrink.files.length ? '압축하는 중…' : '사진을 넣으면 바로 압축합니다.';
      $('#shrink-zip').disabled = true;
      return;
    }
    const pct = totalIn > 0 ? Math.round((1 - totalOut / totalIn) * 100) : 0;
    saved.textContent = String(pct);
    unit.textContent = '% 절감';
    sum.textContent = fmtBytes(totalIn) + ' → ' + fmtBytes(totalOut) + ' · ' + done.length + '장';
    $('#shrink-zip').disabled = done.length === 0;
  }

  async function runShrink() {
    const entries = shrink.files.slice();
    if (!entries.length) return;
    const token = ++shrink.token;
    const cfg = shrinkSettings();
    const t0 = performance.now();
    $('#shrink-time').hidden = true;
    $('#shrink-zip').disabled = true;
    $('#shrink-fine').textContent = '파일은 이 브라우저 안에서만 처리되고 어디에도 저장되지 않습니다. 창을 닫으면 결과도 사라지니, 받을 파일은 바로 내려받으세요.';
    setNote(shrinkNote, '압축 중…');

    await pool(entries, 2, async (entry) => {
      if (shrink.token !== token) return;
      entry.el.li.classList.add('is-busy');
      entry.el.meta.innerHTML = '';
      entry.el.meta.appendChild(el('span', 'f-tag', '처리 중'));
      entry.el.side.innerHTML = '';
      try {
        if (!entry.bitmap) {
          try {
            entry.bitmap = await decodeImage(entry.file);
          } catch (e) {
            throw new Error(/heic|heif/i.test(entry.name)
              ? 'HEIC 사진은 브라우저가 열 수 없습니다. 아이폰 사진 앱에서 JPG로 변환한 뒤 다시 시도하세요.'
              : '이미지를 열 수 없습니다. 다른 형식으로 저장한 뒤 다시 시도하세요.');
          }
        }
        const bmp = entry.bitmap;
        const srcW = bmp.width, srcH = bmp.height;
        let mime = cfg.fmt;
        let converted = null;
        if (cfg.fmt === 'auto') {
          mime = entry.type === 'image/png' ? 'image/png'
            : entry.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
          if (entry.type && mime !== entry.type) converted = extOf(entry.name).toUpperCase() + '→' + extForMime(mime).toUpperCase();
        } else if (entry.type && entry.type !== cfg.fmt) {
          converted = extOf(entry.name).toUpperCase() + '→' + extForMime(cfg.fmt).toUpperCase();
        }
        if (mime === 'image/webp' && !support['image/webp']) {
          mime = 'image/jpeg';
          converted = 'WebP 미지원→JPG';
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
        if (!res) throw new Error('이 파일은 처리할 수 없습니다');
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
            ext,
            fileName: baseName(entry.name) + '_' + kb + 'KB.' + ext
          };
        }
        entry.result.url = URL.createObjectURL(entry.result.blob);
      } catch (err) {
        entry.error = (err && err.message) ? err.message : '처리하지 못했습니다';
      }
      if (shrink.token !== token) return;
      renderShrinkRow(entry, cfg);
      updateShrinkSummary();
    });

    if (shrink.token !== token) return;
    shrink.done = token;
    const ms = performance.now() - t0;
    const badge = $('#shrink-time');
    badge.textContent = timeLabel(ms);
    badge.hidden = false;
    const fails = entries.filter((e) => e.error).length;
    const missed = entries.filter((e) => e.result && e.result.missed).length;
    setNote(shrinkNote, fails ? fails + '개 파일을 처리하지 못했습니다.' : missed ? missed + '개는 목표 용량에 딱 맞추지 못했습니다.' : '완료했습니다. 받기를 눌러 저장하세요.', fails > 0);
    if (shrink.files.some((e) => e.result && e.result.missed)) {
      $('#shrink-fine').textContent = '목표 용량이 너무 작으면 원본보다 흐려질 수 있습니다. 목표를 조금 키우거나 가로 크기를 줄여 다시 시도해 보세요.';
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
    $('#shrink-time').hidden = true;
    setNote(shrinkNote, '');
    $('#shrink-fine').textContent = '파일은 이 브라우저 안에서만 처리되고 어디에도 저장되지 않습니다. 창을 닫으면 결과도 사라지니, 받을 파일은 바로 내려받으세요.';
    updateShrinkSummary();
  });
  $('#shrink-zip').addEventListener('click', async () => {
    const done = shrink.files.filter((e) => e.result);
    if (!done.length) return;
    const btn = $('#shrink-zip');
    const old = btn.textContent;
    btn.disabled = true;
    btn.textContent = '묶는 중…';
    try {
      const zip = new JSZip();
      const used = {};
      done.forEach((e) => zip.file(uniqueName(e.result.fileName, used), e.result.blob));
      const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      download(blob, '줄인사진_' + done.length + '장.zip');
      setNote(shrinkNote, 'ZIP 파일을 만들었습니다.');
    } catch (err) {
      setNote(shrinkNote, 'ZIP을 만들지 못했습니다: ' + err.message, true);
    }
    btn.textContent = old;
    btn.disabled = false;
  });

  /* ---------- 02 포맷 변환 ---------- */
  const convert = { files: [], token: 0, done: 0 };

  function addConvertFiles(fileList) {
    const files = Array.prototype.slice.call(fileList);
    const imgs = files.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(f.name));
    if (!imgs.length) {
      setNote($('#convert-note'), '이미지 파일만 넣을 수 있습니다.', true);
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
        previewUrl: URL.createObjectURL(f)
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
    $('#convert-time').hidden = true;
    $('#convert-zip').disabled = true;
    setNote($('#convert-note'), '변환 중…');

    await pool(entries, 2, async (entry) => {
      if (convert.token !== token) return;
      entry.el.li.classList.add('is-busy');
      entry.el.meta.innerHTML = '';
      entry.el.meta.appendChild(el('span', 'f-tag', '처리 중'));
      entry.el.side.innerHTML = '';
      try {
        if (!entry.bitmap) {
          try {
            entry.bitmap = await decodeImage(entry.file);
          } catch (e) {
            throw new Error(/heic|heif/i.test(entry.name)
              ? 'HEIC 사진은 브라우저가 열 수 없습니다. 아이폰 사진 앱에서 JPG로 변환한 뒤 다시 시도하세요.'
              : '이미지를 열 수 없습니다. 다른 형식으로 저장한 뒤 다시 시도하세요.');
          }
        }
        const bmp = entry.bitmap;
        const srcW = bmp.width, srcH = bmp.height;
        let w = srcW, h = srcH, note = null;
        if (width > 0 && width < srcW) {
          w = width;
          h = Math.max(1, Math.round(srcH * width / srcW));
        } else if (width > srcW) {
          note = '원본보다 크게 늘리지 않음';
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
          note,
          fileName: baseName(entry.name) + '.' + ext
        };
        entry.result.url = URL.createObjectURL(blob);
        entry.error = null;
      } catch (err) {
        entry.error = (err && err.message) ? err.message : '변환하지 못했습니다';
      }
      if (convert.token !== token) return;
      renderShrinkRow(entry, () => removeConvert(entry));
      const done = convert.files.filter((e) => e.result).length;
      $('#convert-count').textContent = String(done);
      const totalOut = convert.files.reduce((a, e) => a + (e.result ? e.result.blob.size : 0), 0);
      $('#convert-sum').textContent = done ? fmtBytes(totalOut) + ' · ' + done + '장 변환' : '이미지를 넣으면 바로 변환합니다.';
      $('#convert-zip').disabled = done === 0;
    });

    if (convert.token !== token) return;
    convert.done = token;
    const badge = $('#convert-time');
    badge.textContent = timeLabel(performance.now() - t0);
    badge.hidden = false;
    const fails = entries.filter((e) => e.error).length;
    setNote($('#convert-note'), fails ? fails + '개 파일을 변환하지 못했습니다.' : '완료했습니다. 받기를 눌러 저장하세요.', fails > 0);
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
    $('#convert-count').textContent = '0';
    $('#convert-sum').textContent = '이미지를 넣으면 바로 변환합니다.';
    $('#convert-time').hidden = true;
    $('#convert-zip').disabled = true;
    setNote($('#convert-note'), '');
  });
  $('#convert-zip').addEventListener('click', async () => {
    const done = convert.files.filter((e) => e.result);
    if (!done.length) return;
    const btn = $('#convert-zip');
    const old = btn.textContent;
    btn.disabled = true;
    btn.textContent = '묶는 중…';
    try {
      const zip = new JSZip();
      const used = {};
      done.forEach((e) => zip.file(uniqueName(e.result.fileName, used), e.result.blob));
      download(await zip.generateAsync({ type: 'blob' }), '변환한이미지_' + done.length + '장.zip');
      setNote($('#convert-note'), 'ZIP 파일을 만들었습니다.');
    } catch (err) {
      setNote($('#convert-note'), 'ZIP을 만들지 못했습니다: ' + err.message, true);
    }
    btn.textContent = old;
    btn.disabled = false;
  });

  /* ---------- 03 PDF ---------- */
  const PDF = () => window.PDFLib;

  function pdfError(err) {
    const msg = String((err && err.message) || err);
    if (/encrypt/i.test(msg)) return '암호가 걸린 PDF는 열 수 없습니다. 잠금을 푼 뒤 다시 시도하세요.';
    if (/no pdf header|invalid pdf|FailedToParse/i.test(msg)) return 'PDF 파일이 아니거나 손상된 파일입니다.';
    return 'PDF를 처리하지 못했습니다: ' + msg;
  }

  /* --- 합치기 --- */
  const merge = { files: [] };
  const mergeList = $('#merge-list');

  function renderMergeList() {
    mergeList.innerHTML = '';
    merge.files.forEach((entry, idx) => {
      const li = el('li', 'f-row');
      const thumb = el('span', 'f-thumb', 'PDF');
      const main = el('div', 'f-main');
      main.appendChild(el('span', 'f-name', entry.file.name));
      const meta = el('div', 'f-meta');
      meta.appendChild(el('span', '', fmtBytes(entry.file.size)));
      const tag = el('span', 'f-tag', entry.pages ? entry.pages + '쪽' : '읽는 중');
      meta.appendChild(tag);
      if (entry.error) {
        const e = el('span', 'f-err', entry.error);
        meta.appendChild(e);
        li.classList.add('is-fail');
        tag.className = 'f-tag warn';
        tag.textContent = '오류';
      } else if (entry.pages) {
        tag.className = 'f-tag ok';
      }
      main.appendChild(meta);
      const side = el('div', 'f-side');
      const up = el('button', 'f-ico-btn', '↑');
      up.type = 'button';
      up.title = '위로';
      up.disabled = idx === 0;
      up.addEventListener('click', () => {
        const t = merge.files[idx - 1];
        merge.files[idx - 1] = merge.files[idx];
        merge.files[idx] = t;
        renderMergeList();
      });
      const down = el('button', 'f-ico-btn', '↓');
      down.type = 'button';
      down.title = '아래로';
      down.disabled = idx === merge.files.length - 1;
      down.addEventListener('click', () => {
        const t = merge.files[idx + 1];
        merge.files[idx + 1] = merge.files[idx];
        merge.files[idx] = t;
        renderMergeList();
      });
      const rm = el('button', 'f-ico-btn', '✕');
      rm.type = 'button';
      rm.title = '빼기';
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
    const ok = merge.files.filter((e) => e.pages && !e.error).length;
    $('#merge-run').disabled = ok < 1;
  }

  async function addMergeFiles(fileList) {
    const files = Array.prototype.slice.call(fileList).filter((f) => /pdf$/i.test(f.name) || f.type === 'application/pdf');
    if (!files.length) {
      setNote($('#merge-note'), 'PDF 파일만 넣을 수 있습니다.', true);
      return;
    }
    for (const f of files.slice(0, 20)) {
      const entry = { file: f, pages: 0, error: null };
      merge.files.push(entry);
      renderMergeList();
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const doc = await PDF().PDFDocument.load(bytes, { updateMetadata: false });
        entry.pages = doc.getPageCount();
      } catch (err) {
        entry.error = pdfError(err);
      }
      renderMergeList();
    }
    setNote($('#merge-note'), merge.files.length + '개 파일 · 합치기를 누르면 한 파일이 됩니다.');
  }

  wireDrop($('#merge-drop'), $('#merge-input'), addMergeFiles);
  $('#merge-clear').addEventListener('click', () => {
    merge.files = [];
    renderMergeList();
    $('#merge-result').innerHTML = '';
    $('#merge-result-label').hidden = true;
    setNote($('#merge-note'), '');
  });
  $('#merge-run').addEventListener('click', async () => {
    const list = merge.files.filter((e) => e.pages && !e.error);
    if (!list.length) return;
    const btn = $('#merge-run');
    btn.disabled = true;
    setNote($('#merge-note'), '합치는 중…');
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
      const name = '합친파일_' + total + '쪽.pdf';
      download(blob, name);
      $('#merge-result').innerHTML = '';
      $('#merge-result-label').hidden = false;
      const li = el('li', 'f-row');
      li.appendChild(el('span', 'f-thumb', 'PDF'));
      const main = el('div', 'f-main');
      main.appendChild(el('span', 'f-name', name));
      const meta = el('div', 'f-meta');
      meta.appendChild(el('b', '', total + '쪽'));
      meta.appendChild(el('span', 'f-tag ok', '합치기 완료'));
      meta.appendChild(el('span', '', fmtBytes(blob.size)));
      main.appendChild(meta);
      li.appendChild(main);
      const side = el('div', 'f-side');
      const a = el('a', 'f-dl', '받기');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      side.appendChild(a);
      li.appendChild(side);
      $('#merge-result').appendChild(li);
      setNote($('#merge-note'), total + '쪽을 하나로 합쳤습니다 (' + timeLabel(performance.now() - t0) + ').');
    } catch (err) {
      setNote($('#merge-note'), pdfError(err), true);
    }
    btn.disabled = false;
  });

  /* --- 나누기 --- */
  const split = { file: null, doc: null, pages: 0 };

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
        if (a > b) { const t = a; a = b; b = t; }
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

  async function loadSplitFile(file) {
    split.file = file;
    split.doc = null;
    split.pages = 0;
    $('#split-body').hidden = true;
    $('#split-list').innerHTML = '';
    setNote($('#split-note'), '');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const doc = await PDF().PDFDocument.load(bytes, { updateMetadata: false });
      split.doc = doc;
      split.pages = doc.getPageCount();
      $('#split-info').textContent = '「' + file.name + '」 · 전체 ' + split.pages + '쪽 · ' + fmtBytes(file.size);
      $('#split-range').value = split.pages >= 2 ? '1-2' : '1';
      $('#split-every').value = '1';
      $('#split-body').hidden = false;
      setNote($('#split-note'), '');
    } catch (err) {
      setNote($('#split-note'), pdfError(err), true);
    }
  }

  wireDrop($('#split-drop'), $('#split-input'), async (files) => {
    const f = Array.prototype.slice.call(files)[0];
    if (!f) return;
    if (!/pdf$/i.test(f.name) && f.type !== 'application/pdf') {
      setNote($('#split-note'), 'PDF 파일만 넣을 수 있습니다.', true);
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
    $('#split-body').hidden = true;
    $('#split-input').value = '';
    $('#split-list').innerHTML = '';
    setNote($('#split-note'), '');
  });

  function splitRow(name, blob, label) {
    const li = el('li', 'f-row');
    li.appendChild(el('span', 'f-thumb', 'PDF'));
    const main = el('div', 'f-main');
    main.appendChild(el('span', 'f-name', name));
    const meta = el('div', 'f-meta');
    meta.appendChild(el('span', 'f-tag ok', label));
    meta.appendChild(el('span', '', fmtBytes(blob.size)));
    main.appendChild(meta);
    li.appendChild(main);
    const side = el('div', 'f-side');
    const a = el('a', 'f-dl', '받기');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    side.appendChild(a);
    li.appendChild(side);
    return li;
  }

  $('#split-run').addEventListener('click', async () => {
    if (!split.doc) return;
    const mode = ($('input[name="split-mode"]:checked') || {}).value || 'range';
    const n = split.pages;
    const base = baseName(split.file.name);
    const t0 = performance.now();
    const btn = $('#split-run');
    btn.disabled = true;
    setNote($('#split-note'), '나누는 중…');
    try {
      if (mode === 'range') {
        const pages = parseRange($('#split-range').value, n);
        if (!pages.length) {
          setNote($('#split-note'), '쪽 범위를 확인하세요. 예: 1-3,5 (전체 ' + n + '쪽)', true);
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
        $('#split-list').innerHTML = '';
        $('#split-list').appendChild(splitRow(name, blob, pages.length + '쪽 추출'));
        setNote($('#split-note'), pages.length + '쪽을 뽑았습니다 (' + timeLabel(performance.now() - t0) + ').');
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
            name: base + '_' + (idx[0] + 1) + '-' + (idx[idx.length - 1] + 1) + '쪽.pdf',
            blob: new Blob([data], { type: 'application/pdf' }),
            pages: idx.length
          });
        }
        $('#split-list').innerHTML = '';
        if (parts.length === 1) {
          download(parts[0].blob, parts[0].name);
          $('#split-list').appendChild(splitRow(parts[0].name, parts[0].blob, parts[0].pages + '쪽'));
        } else {
          const zip = new JSZip();
          const used = {};
          parts.forEach((p) => zip.file(uniqueName(p.name, used), p.blob));
          const zblob = await zip.generateAsync({ type: 'blob' });
          const zipName = base + '_' + step + '쪽씩_' + parts.length + '개.zip';
          download(zblob, zipName);
          $('#split-list').innerHTML = '';
          const totalPages = parts.reduce((a, p) => a + p.pages, 0);
          $('#split-list').appendChild(splitRow(zipName, zblob, parts.length + '개 파일 · ' + totalPages + '쪽'));
          parts.forEach((p) => $('#split-list').appendChild(splitRow(p.name, p.blob, p.pages + '쪽')));
        }
        setNote($('#split-note'), parts.length + '개 파일로 나눴습니다 (' + timeLabel(performance.now() - t0) + ').');
      }
    } catch (err) {
      setNote($('#split-note'), pdfError(err), true);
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

  /* ---------- 테스트/디버그용 상태 (읽기 전용) ---------- */
  window.__FILEDIET = {
    version: '2026-12-15',
    getState() {
      return {
        shrink: shrink.files.map((e) => ({
          name: e.name, size: e.size, done: !!e.result,
          out: e.result ? e.result.blob.size : null,
          w: e.result ? e.result.w : null, h: e.result ? e.result.h : null,
          srcW: e.result ? e.result.srcW : null,
          ext: e.result ? e.result.ext : null,
          missed: e.result ? e.result.missed : false,
          fileName: e.result ? e.result.fileName : null,
          error: e.error || null
        })),
        convert: convert.files.map((e) => ({
          name: e.name, done: !!e.result,
          out: e.result ? e.result.blob.size : null,
          w: e.result ? e.result.w : null, h: e.result ? e.result.h : null,
          ext: e.result ? e.result.ext : null,
          fileName: e.result ? e.result.fileName : null,
          error: e.error || null
        })),
        merge: merge.files.map((e) => ({ name: e.file.name, pages: e.pages, error: e.error })),
        split: { name: split.file ? split.file.name : null, pages: split.pages },
        run: {
          shrinkStarted: shrink.token, shrinkDone: shrink.done,
          convertStarted: convert.token, convertDone: convert.done
        }
      };
    }
  };

  updateShrinkSummary();
})();

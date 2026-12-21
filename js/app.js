/* HomeShift HK app — local-first, BYOK, no backend, no tracking. */
(function () {
  'use strict';
  var Core = window.HSCore, Ad = window.HSAdapters, I18N = window.HSI18N;
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var VERSION = '1.1.0';

  var state = {
    lang: localStorage.getItem('hs-lang') || 'zh-Hant',
    mode: localStorage.getItem('hs-mode') || 'general',
    original: null,      /* dataURL as uploaded */
    photo: null,         /* working dataURL (after local edits) */
    baseImage: null,     /* image sent to AI (photo or chosen result) */
    baseResultId: null,
    pins: [],
    answers: { housing: 'private', room: 'living', area: '', tenure: 'own', budget: '',
      occupants: [], needs: [], style: 'muji', keep: '', remove: '', colours: '', notes: '' },
    promptEdited: false,
    plan: Core.defaultPlan('studio'),
    selectedItemId: null,
    photoMode: 'pin',
    maskTool: 'brush',
    maskHas: false,
    maskDataUrl: '',
    maskUndo: [],
    maskRedo: [],
    results: [],
    slots: loadSlots(),
    usage: JSON.parse(localStorage.getItem('hs-usage') || '{}'),
    budgetCap: +(localStorage.getItem('hs-budget-cap') || 0),
    pendingGen: null
  };
  function t(key) { return I18N.t(state.lang, key); }
  function briefLang() { return state.lang === 'en' ? 'en' : (state.lang === 'zh-Hans' ? 'hans' : 'hant'); }
  function toast(msg) {
    var el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
    el.setAttribute('role', 'status'); document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 2600);
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- slots (keys) storage ---------- */
  function blankSlot(i) {
    return { label: '', provider: ['cloudflare', 'gemini', 'openai', 'openrouter', 'comfyui'][i] || 'gemini',
      key: '', model: '', endpoint: '', accountId: '', workflow: null, remember: false };
  }
  function loadSlots() {
    var slots = [];
    var remembered = [];
    try { remembered = JSON.parse(localStorage.getItem('hs-slots-remembered') || '[]'); } catch (e) { remembered = []; }
    var session = [];
    try { session = JSON.parse(sessionStorage.getItem('hs-slots-session') || '[]'); } catch (e) { session = []; }
    for (var i = 0; i < 5; i++) {
      var s = Object.assign(blankSlot(i), remembered[i] || {}, session[i] || {});
      slots.push(s);
    }
    return slots;
  }
  function saveSlots() {
    var remembered = state.slots.map(function (s) {
      return s.remember ? s : { label: s.label, provider: s.provider, model: s.model, endpoint: s.endpoint, accountId: s.accountId, workflow: s.workflow, remember: false, key: '' };
    });
    var session = state.slots.map(function (s) { return s.remember ? {} : s; });
    try {
      localStorage.setItem('hs-slots-remembered', JSON.stringify(remembered));
      sessionStorage.setItem('hs-slots-session', JSON.stringify(session));
    } catch (e) { /* storage full/blocked: keep in memory */ }
  }
  function slotReady(s) {
    var p = Ad.PROVIDERS[s.provider];
    if (!p) return false;
    if (p.needsKey && !s.key) return false;
    if (p.needsAccount && !s.accountId) return false;
    if (s.provider === 'proxy' && !s.endpoint) return false;
    if (s.provider === 'comfyui' && !s.workflow) return false;
    return true;
  }

  /* ---------- i18n ---------- */
  function applyLang() {
    document.documentElement.lang = state.lang;
    $$('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    $$('[data-i18n-ph]').forEach(function (el) { el.placeholder = t(el.getAttribute('data-i18n-ph')); });
    $$('[data-i18n-aria]').forEach(function (el) { el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria'))); });
    $$('[data-i18n-alt]').forEach(function (el) { el.alt = t(el.getAttribute('data-i18n-alt')); });
    $('#langSelect').value = state.lang;
    renderQuestionnaire(); renderRefineChips(); renderSlots(); renderActiveSlots();
    renderResults(); renderProjects(); renderPlanAll(); renderMaskStatus();
    refreshPromptAndBrief(false); renderUsage();
  }
  function applyMode() {
    document.body.classList.toggle('mode-advanced', state.mode === 'advanced');
    $('#modeGeneralBtn').setAttribute('aria-pressed', state.mode === 'general');
    $('#modeAdvancedBtn').setAttribute('aria-pressed', state.mode === 'advanced');
    localStorage.setItem('hs-mode', state.mode);
  }

  /* ---------- hero compare ---------- */
  $('#heroSlider').addEventListener('input', function (e) {
    $('#heroAfter').style.clipPath = 'inset(0 0 0 ' + e.target.value + '%)';
  });

  /* ---------- display settings ---------- */
  function applyDisplay() {
    var font = localStorage.getItem('hs-font') || 'normal';
    document.body.classList.toggle('font-large', font === 'large');
    document.body.classList.toggle('font-xl', font === 'xl');
    $('#fontSelect').value = font;
    var hc = localStorage.getItem('hs-contrast') === '1';
    document.body.classList.toggle('high-contrast', hc); $('#contrastToggle').checked = hc;
    var rm = localStorage.getItem('hs-motion') === '1';
    document.body.classList.toggle('reduce-motion', rm); $('#motionToggle').checked = rm;
  }
  $('#fontSelect').addEventListener('change', function (e) { localStorage.setItem('hs-font', e.target.value); applyDisplay(); });
  $('#contrastToggle').addEventListener('change', function (e) { localStorage.setItem('hs-contrast', e.target.checked ? '1' : '0'); applyDisplay(); });
  $('#motionToggle').addEventListener('change', function (e) { localStorage.setItem('hs-motion', e.target.checked ? '1' : '0'); applyDisplay(); });

  var speaking = false;
  $('#readAloudBtn').addEventListener('click', function () {
    if (!('speechSynthesis' in window)) return;
    if (speaking) { speechSynthesis.cancel(); speaking = false; this.textContent = t('readAloud'); return; }
    var text = t('tagline') + '。' + t('heroSub') + ' ' + t('step1Hint') + ' ' + t('step3Hint');
    var u = new SpeechSynthesisUtterance(text);
    u.lang = state.lang === 'en' ? 'en-US' : (state.lang === 'zh-Hans' ? 'zh-CN' : 'zh-HK');
    u.onend = function () { speaking = false; $('#readAloudBtn').textContent = t('readAloud'); };
    speaking = true; this.textContent = t('stopReading');
    speechSynthesis.speak(u);
  });

  /* ---------- photo handling (all local) ---------- */
  function setPhoto(dataUrl, isOriginal, keepMask) {
    if (isOriginal) state.original = dataUrl;
    state.photo = dataUrl; state.baseImage = dataUrl; state.baseResultId = null;
    $('#photoImg').src = dataUrl;
    $('#photoArea').hidden = false; $('#noPhotoHint').hidden = true;
    renderPins(); extractPalette(); initMaskForPhoto(!!keepMask);
  }
  function loadImageFile(file) {
    if (!file || !/^image\//.test(file.type)) { toast(t('err_fileType')); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var max = 1600, scale = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        setPhoto(c.toDataURL('image/jpeg', 0.9), true);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }
  $('#chooseBtn').addEventListener('click', function () { $('#fileInput').click(); });
  $('#cameraBtn').addEventListener('click', function () { $('#cameraInput').click(); });
  $('#fileInput').addEventListener('change', function (e) { loadImageFile(e.target.files[0]); });
  $('#cameraInput').addEventListener('change', function (e) { loadImageFile(e.target.files[0]); });
  var drop = $('#dropZone');
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('drag'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('drag'); }); });
  drop.addEventListener('drop', function (e) { loadImageFile(e.dataTransfer.files[0]); });
  document.addEventListener('paste', function (e) {
    var items = (e.clipboardData || {}).items || [];
    for (var i = 0; i < items.length; i++) if (/^image\//.test(items[i].type)) { loadImageFile(items[i].getAsFile()); break; }
  });
  $('#demoBtn').addEventListener('click', function () {
    fetch('assets/demo-room-before.svg').then(function (r) { return r.text(); }).then(function (svg) {
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas'); c.width = 1024; c.height = 768;
        c.getContext('2d').drawImage(img, 0, 0, 1024, 768);
        setPhoto(c.toDataURL('image/png'), true);
        toast(t('demoLabel'));
      };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  });

  function transformPhoto(fn, keepMask) {
    if (!state.photo) return;
    var img = new Image();
    img.onload = function () { setPhoto(fn(img), false, keepMask); };
    img.src = state.photo;
  }
  $('#rotateBtn').addEventListener('click', function () {
    transformPhoto(function (img) {
      var c = document.createElement('canvas'); c.width = img.height; c.height = img.width;
      var ctx = c.getContext('2d'); ctx.translate(c.width / 2, c.height / 2); ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      return c.toDataURL('image/jpeg', 0.9);
    });
  });
  $$('[data-crop]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var ratio = +btn.getAttribute('data-crop');
      transformPhoto(function (img) {
        var w = img.width, h = img.height;
        if (w / h > ratio) w = Math.round(h * ratio); else h = Math.round(w / ratio);
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, 0, 0, w, h);
        return c.toDataURL('image/jpeg', 0.9);
      });
    });
  });
  $('#applyAdjustBtn').addEventListener('click', function () {
    var b = $('#brightRange').value, ct = $('#contrastRange').value, s = $('#satRange').value;
    transformPhoto(function (img) {
      var c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      var ctx = c.getContext('2d');
      ctx.filter = 'brightness(' + b + '%) contrast(' + ct + '%) saturate(' + s + '%)';
      ctx.drawImage(img, 0, 0);
      return c.toDataURL('image/jpeg', 0.9);
    }, true);
  });
  $('#resetPhotoBtn').addEventListener('click', function () { if (state.original) setPhoto(state.original, false); });

  /* pins */
  $('#photoImg').addEventListener('click', function (e) {
    if (state.photoMode !== 'pin') return;
    var rect = e.target.getBoundingClientRect();
    var x = +(((e.clientX - rect.left) / rect.width) * 100).toFixed(1);
    var y = +(((e.clientY - rect.top) / rect.height) * 100).toFixed(1);
    state.pins.push({ x: x, y: y, note: '' });
    renderPins(); refreshPromptAndBrief(false);
    var inputs = $$('#pinList input'); if (inputs.length) inputs[inputs.length - 1].focus();
  });
  function renderPins() {
    var layer = $('#pinLayer'); layer.innerHTML = '';
    state.pins.forEach(function (p, i) {
      var el = document.createElement('button');
      el.type = 'button'; el.className = 'pin'; el.textContent = i + 1;
      el.style.left = p.x + '%'; el.style.top = p.y + '%';
      el.setAttribute('aria-label', t('deletePin') + ' ' + (i + 1));
      el.addEventListener('click', function (ev) {
        ev.stopPropagation();
        state.pins.splice(i, 1); renderPins(); refreshPromptAndBrief(false);
      });
      layer.appendChild(el);
    });
    var list = $('#pinList'); list.innerHTML = '';
    state.pins.forEach(function (p, i) {
      var row = document.createElement('div');
      row.innerHTML = '<label>' + (i + 1) + '. <input type="text" placeholder="' + esc(t('pinNotePlaceholder')) + '" value="' + esc(p.note) + '"></label>';
      row.querySelector('input').addEventListener('input', function (e) { p.note = e.target.value; refreshPromptAndBrief(false); });
      list.appendChild(row);
    });
  }
  function extractPalette() {
    if (!state.photo) return;
    var img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas'); c.width = 80; c.height = 80;
      var ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, 80, 80);
      var colours = Core.extractPalette(ctx.getImageData(0, 0, 80, 80).data, 6);
      var box = $('#paletteBox'); box.innerHTML = '';
      colours.forEach(function (hex) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'swatch';
        b.innerHTML = '<span class="box" style="background:' + hex + ';display:block"></span><span class="hex">' + hex + '</span>';
        b.addEventListener('click', function () {
          if (navigator.clipboard) navigator.clipboard.writeText(hex);
          toast(t('copied') + ' ' + hex);
        });
        box.appendChild(b);
      });
    };
    img.src = state.photo;
  }


  /* ---------- mask editing (local canvas) ---------- */
  var maskCanvas = $('#maskCanvas');
  var maskCtx = maskCanvas.getContext('2d');
  var maskDrawing = false, maskLast = null;
  function setPhotoMode(mode) {
    state.photoMode = mode;
    document.body.classList.toggle('mask-mode', mode === 'mask');
    $('#pinModeBtn').setAttribute('aria-pressed', mode === 'pin');
    $('#maskModeBtn').setAttribute('aria-pressed', mode === 'mask');
    $('#maskTools').hidden = mode !== 'mask';
  }
  $('#pinModeBtn').addEventListener('click', function () { setPhotoMode('pin'); });
  $('#maskModeBtn').addEventListener('click', function () { setPhotoMode('mask'); });
  function setMaskTool(tool) {
    state.maskTool = tool;
    $('#maskBrushBtn').setAttribute('aria-pressed', tool === 'brush');
    $('#maskEraserBtn').setAttribute('aria-pressed', tool === 'eraser');
  }
  $('#maskBrushBtn').addEventListener('click', function () { setMaskTool('brush'); });
  $('#maskEraserBtn').addEventListener('click', function () { setMaskTool('eraser'); });
  $('#maskOpacityRange').addEventListener('input', function (e) {
    maskCanvas.style.opacity = (+e.target.value / 100).toFixed(2);
  });
  function maskSnapshot() {
    if (!maskCanvas.width) return;
    state.maskUndo.push(maskCanvas.toDataURL('image/png'));
    if (state.maskUndo.length > 20) state.maskUndo.shift();
    state.maskRedo = [];
  }
  function restoreMaskDataUrl(dataUrl, done) {
    if (!maskCanvas.width) { if (done) done(); return; }
    maskCtx.save();
    maskCtx.globalCompositeOperation = 'source-over';
    maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    if (!dataUrl) { maskCtx.restore(); updateMaskState(); if (done) done(); return; }
    var img = new Image();
    img.onload = function () {
      maskCtx.drawImage(img, 0, 0, maskCanvas.width, maskCanvas.height);
      maskCtx.restore(); updateMaskState(); if (done) done();
    };
    img.onerror = function () { maskCtx.restore(); updateMaskState(); if (done) done(); };
    img.src = dataUrl;
  }
  function scaledMaskDataUrl(maxDim) {
    if (!maskCanvas.width) return '';
    var scale = Math.min(1, maxDim / Math.max(maskCanvas.width, maskCanvas.height));
    if (scale === 1) return maskCanvas.toDataURL('image/png');
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(maskCanvas.width * scale));
    c.height = Math.max(1, Math.round(maskCanvas.height * scale));
    c.getContext('2d').drawImage(maskCanvas, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  }
  function updateMaskState() {
    var has = false;
    if (maskCanvas.width) {
      var c = document.createElement('canvas'); c.width = 128; c.height = 128;
      var ctx = c.getContext('2d');
      ctx.drawImage(maskCanvas, 0, 0, 128, 128);
      var data = ctx.getImageData(0, 0, 128, 128).data;
      for (var i = 3; i < data.length; i += 4) if (data[i] > 8) { has = true; break; }
    }
    state.maskHas = has;
    state.maskDataUrl = has ? scaledMaskDataUrl(768) : '';
    renderMaskStatus();
    refreshPromptAndBrief(false);
  }
  function renderMaskStatus() {
    var el = $('#maskStatus');
    if (el) el.textContent = state.maskHas ? t('maskReady') : t('maskNone');
    var undo = $('#maskUndoBtn'), redo = $('#maskRedoBtn');
    if (undo) undo.disabled = !state.maskUndo.length;
    if (redo) redo.disabled = !state.maskRedo.length;
  }
  function initMaskForPhoto(keepMask) {
    if (!state.photo) return;
    var hadMask = state.maskHas;
    var img = new Image();
    img.onload = function () {
      var scale = Math.min(1, 1024 / Math.max(img.width, img.height));
      var w = Math.max(1, Math.round(img.width * scale));
      var h = Math.max(1, Math.round(img.height * scale));
      var sizeChanged = maskCanvas.width !== w || maskCanvas.height !== h;
      if (sizeChanged) { maskCanvas.width = w; maskCanvas.height = h; }
      if (keepMask && state.maskDataUrl) {
        restoreMaskDataUrl(state.maskDataUrl);
      } else {
        maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
        state.maskUndo = []; state.maskRedo = []; state.maskHas = false; state.maskDataUrl = '';
        renderMaskStatus(); refreshPromptAndBrief(false);
        if (hadMask && !keepMask) toast(t('maskClearedByPhotoEdit'));
      }
    };
    img.src = state.photo;
  }
  function maskPoint(e) {
    var rect = maskCanvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / rect.width * maskCanvas.width,
             y: (e.clientY - rect.top) / rect.height * maskCanvas.height,
             scale: maskCanvas.width / rect.width };
  }
  function drawMaskLine(from, to, scale) {
    maskCtx.save();
    maskCtx.lineCap = 'round'; maskCtx.lineJoin = 'round';
    maskCtx.lineWidth = Math.max(2, +$('#brushSizeRange').value * scale);
    if (state.maskTool === 'eraser') maskCtx.globalCompositeOperation = 'destination-out';
    else { maskCtx.globalCompositeOperation = 'source-over'; maskCtx.strokeStyle = 'rgba(201,111,74,1)'; }
    maskCtx.beginPath(); maskCtx.moveTo(from.x, from.y); maskCtx.lineTo(to.x, to.y); maskCtx.stroke();
    maskCtx.restore();
  }
  maskCanvas.addEventListener('pointerdown', function (e) {
    if (state.photoMode !== 'mask' || !maskCanvas.width) return;
    e.preventDefault();
    maskSnapshot();
    maskDrawing = true;
    maskLast = maskPoint(e);
    drawMaskLine(maskLast, maskLast, maskLast.scale);
    if (maskCanvas.setPointerCapture) maskCanvas.setPointerCapture(e.pointerId);
  });
  maskCanvas.addEventListener('pointermove', function (e) {
    if (!maskDrawing) return;
    e.preventDefault();
    var pt = maskPoint(e);
    drawMaskLine(maskLast, pt, pt.scale);
    maskLast = pt;
  });
  ['pointerup', 'pointercancel'].forEach(function (ev) {
    maskCanvas.addEventListener(ev, function () {
      if (!maskDrawing) return;
      maskDrawing = false; maskLast = null; updateMaskState();
    });
  });
  $('#maskUndoBtn').addEventListener('click', function () {
    if (!state.maskUndo.length) return;
    state.maskRedo.push(maskCanvas.toDataURL('image/png'));
    restoreMaskDataUrl(state.maskUndo.pop());
  });
  $('#maskRedoBtn').addEventListener('click', function () {
    if (!state.maskRedo.length) return;
    state.maskUndo.push(maskCanvas.toDataURL('image/png'));
    restoreMaskDataUrl(state.maskRedo.pop());
  });
  $('#maskClearBtn').addEventListener('click', function () {
    maskSnapshot();
    maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    updateMaskState();
  });
  $('#maskInvertBtn').addEventListener('click', function () {
    if (!maskCanvas.width) return;
    maskSnapshot();
    var tmp = document.createElement('canvas');
    tmp.width = maskCanvas.width; tmp.height = maskCanvas.height;
    tmp.getContext('2d').drawImage(maskCanvas, 0, 0);
    maskCtx.save();
    maskCtx.globalCompositeOperation = 'source-over';
    maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    maskCtx.fillStyle = 'rgba(201,111,74,1)';
    maskCtx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);
    maskCtx.globalCompositeOperation = 'destination-out';
    maskCtx.drawImage(tmp, 0, 0);
    maskCtx.restore();
    updateMaskState();
  });
  /* OpenAI/proxy mask file: same size as base image, transparent = edit. */
  function providerMaskDataUrl() {
    return new Promise(function (resolve) {
      if (!state.maskHas || !state.baseImage) { resolve(null); return; }
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        var ctx = c.getContext('2d');
        ctx.fillStyle = 'rgba(255,255,255,1)';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(maskCanvas, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/png'));
      };
      img.onerror = function () { resolve(null); };
      img.src = state.baseImage;
    });
  }
  $('#maskDownloadBtn').addEventListener('click', function () {
    providerMaskDataUrl().then(function (url) {
      if (url) download(url, 'homeshift-mask.png');
      else toast(t('maskNone'));
    });
  });

  /* ---------- 2D floor plan ---------- */
  var CATEGORY_COLOURS = { seating: '#E9C9B8', sleep: '#C9D8CE', storage: '#D8C7A8',
    tables: '#BFD3D0', appliances: '#CBD5E1', kids: '#F2D8A7' };
  function itemName(item) {
    var f = Core.furnitureById(item.catalogId);
    return f ? (f.name[briefLang()] || f.name.hant) : item.catalogId;
  }
  function selectedItem() {
    return state.plan.items.filter(function (it) { return it.id === state.selectedItemId; })[0] || null;
  }
  function planChanged(renderList) {
    state.plan = Core.normalizePlan(state.plan);
    renderPlanSvg(); renderPlanMetrics(); renderSelectedItem();
    if (renderList) renderOpeningList();
    $('#planConversion').textContent = planConversionText();
    refreshPromptAndBrief(false);
  }
  function planConversionText() {
    var c = Core.areaConversions(state.plan.roomW, state.plan.roomD);
    return state.plan.roomW + '×' + state.plan.roomD + 'cm（' +
      Core.cmToFeet(state.plan.roomW) + '×' + Core.cmToFeet(state.plan.roomD) + ' ft）· ' +
      c.sqft + ' ' + (state.lang === 'en' ? 'sq ft' : '呎') + ' · ' + c.m2 + 'm²';
  }
  function renderPlanPresets() {
    chipGroup($('#planPresetChips'),
      Core.PLAN_PRESETS.map(function (p) { return [p.id, t('planPreset_' + p.id)]; })
        .concat(state.plan.preset === 'custom' ? [['custom', t('planPreset_custom')]] : []),
      [state.plan.preset], function (id) {
        if (id === 'custom') return;
        state.plan = Core.defaultPlan(id);
        state.selectedItemId = state.plan.items.length ? state.plan.items[0].id : null;
        renderPlanAll(); refreshPromptAndBrief(false);
      });
  }
  function openingCoords(plan, o) {
    if (o.wall === 'top') return { x1: o.pos, y1: 0, x2: o.pos + o.width, y2: 0 };
    if (o.wall === 'bottom') return { x1: o.pos, y1: plan.roomD, x2: o.pos + o.width, y2: plan.roomD };
    if (o.wall === 'left') return { x1: 0, y1: o.pos, x2: 0, y2: o.pos + o.width };
    return { x1: plan.roomW, y1: o.pos, x2: plan.roomW, y2: o.pos + o.width };
  }
  function renderPlanSvg() {
    var plan = state.plan, pad = 58;
    var parts = [];
    parts.push('<svg id="planSvg" viewBox="' + (-pad) + ' ' + (-pad) + ' ' + (plan.roomW + pad * 2) + ' ' +
      (plan.roomD + pad * 2) + '" role="img" aria-label="' + esc(t('planSvgLabel')) + '">');
    parts.push('<defs>' +
      '<pattern id="grid10" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" stroke="#E7DCC8" stroke-width="0.7"/></pattern>' +
      '<pattern id="grid50" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="#CDBFA5" stroke-width="1.4"/></pattern>' +
      '</defs>');
    parts.push('<rect x="0" y="0" width="' + plan.roomW + '" height="' + plan.roomD + '" fill="#FFFDF8"/>');
    parts.push('<rect x="0" y="0" width="' + plan.roomW + '" height="' + plan.roomD + '" fill="url(#grid10)"/>');
    parts.push('<rect x="0" y="0" width="' + plan.roomW + '" height="' + plan.roomD + '" fill="url(#grid50)"/>');
    parts.push('<text x="' + (plan.roomW / 2) + '" y="-18" text-anchor="middle" font-size="23" font-weight="700" fill="#22302C">' +
      plan.roomW + 'cm</text>');
    parts.push('<text x="-18" y="' + (plan.roomD / 2) + '" text-anchor="middle" font-size="23" font-weight="700" fill="#22302C" transform="rotate(-90 -18 ' +
      (plan.roomD / 2) + ')">' + plan.roomD + 'cm</text>');
    plan.items.forEach(function (it) {
      var selected = it.id === state.selectedItemId;
      var name = itemName(it);
      parts.push('<g class="plan-item" data-item-id="' + esc(it.id) + '" tabindex="0" role="button" aria-label="' +
        esc(name + ' ' + it.w + '×' + it.d + 'cm') + '"><title>' + esc(name) + '</title>' +
        '<rect class="body" x="' + it.x + '" y="' + it.y + '" width="' + it.w + '" height="' + it.d +
        '" rx="6" fill="' + (CATEGORY_COLOURS[it.category] || '#EFE6D8') + '" stroke="' +
        (selected ? '#A9552F' : '#14665A') + '" stroke-width="' + (selected ? 5 : 2.5) + '"/>');
      if (it.w >= 70 && it.d >= 42) {
        parts.push('<text x="' + (it.x + it.w / 2) + '" y="' + (it.y + it.d / 2 - 3) +
          '" text-anchor="middle" font-size="21" font-weight="700" fill="#22302C" pointer-events="none" textLength="' +
          Math.min(it.w - 14, Math.max(40, name.length * 21)) + '" lengthAdjust="spacingAndGlyphs">' + esc(name) + '</text>' +
          '<text x="' + (it.x + it.w / 2) + '" y="' + (it.y + it.d / 2 + 20) +
          '" text-anchor="middle" font-size="17" fill="#5C6B64" pointer-events="none">' + it.w + '×' + it.d + '</text>');
      }
      parts.push('</g>');
    });
    parts.push('<rect x="0" y="0" width="' + plan.roomW + '" height="' + plan.roomD +
      '" fill="none" stroke="#22302C" stroke-width="8" pointer-events="none"/>');
    plan.openings.forEach(function (o) {
      var c = openingCoords(plan, o);
      var label = (o.type === 'door' ? t('openingDoor') : t('openingWindow')) + ' ' + o.width + 'cm';
      parts.push('<g class="plan-opening" data-opening-id="' + esc(o.id) + '" tabindex="0" role="button" aria-label="' + esc(label) + '"><title>' + esc(label) + '</title>');
      if (o.type === 'window') {
        var off = (o.wall === 'top' || o.wall === 'bottom') ? { x: 0, y: 7 } : { x: 7, y: 0 };
        parts.push('<line x1="' + c.x1 + '" y1="' + c.y1 + '" x2="' + c.x2 + '" y2="' + c.y2 + '" stroke="#FFFDF8" stroke-width="13"/>');
        parts.push('<line x1="' + (c.x1 + off.x) + '" y1="' + (c.y1 + off.y) + '" x2="' + (c.x2 + off.x) + '" y2="' + (c.y2 + off.y) + '" stroke="#2E7FA8" stroke-width="4"/>');
        parts.push('<line x1="' + (c.x1 - off.x) + '" y1="' + (c.y1 - off.y) + '" x2="' + (c.x2 - off.x) + '" y2="' + (c.y2 - off.y) + '" stroke="#2E7FA8" stroke-width="4"/>');
      } else {
        parts.push('<line x1="' + c.x1 + '" y1="' + c.y1 + '" x2="' + c.x2 + '" y2="' + c.y2 + '" stroke="#FFFDF8" stroke-width="14"/>');
        var leaf = doorLeaf(plan, o);
        parts.push('<line x1="' + leaf.x1 + '" y1="' + leaf.y1 + '" x2="' + leaf.x2 + '" y2="' + leaf.y2 + '" stroke="#A9552F" stroke-width="5"/>');
        parts.push('<path d="' + leaf.arc + '" fill="none" stroke="#A9552F" stroke-width="2.5" stroke-dasharray="7 6"/>');
      }
      parts.push('</g>');
    });
    parts.push('</svg>');
    $('#planWrap').innerHTML = parts.join('');
    bindPlanSvgEvents();
  }
  function doorLeaf(plan, o) {
    var w = o.width;
    if (o.wall === 'bottom') return { x1: o.pos, y1: plan.roomD, x2: o.pos, y2: plan.roomD - w,
      arc: 'M' + o.pos + ' ' + (plan.roomD - w) + ' A' + w + ' ' + w + ' 0 0 1 ' + (o.pos + w) + ' ' + plan.roomD };
    if (o.wall === 'top') return { x1: o.pos, y1: 0, x2: o.pos, y2: w,
      arc: 'M' + o.pos + ' ' + w + ' A' + w + ' ' + w + ' 0 0 0 ' + (o.pos + w) + ' 0' };
    if (o.wall === 'left') return { x1: 0, y1: o.pos, x2: w, y2: o.pos,
      arc: 'M' + w + ' ' + o.pos + ' A' + w + ' ' + w + ' 0 0 1 0 ' + (o.pos + w) };
    return { x1: plan.roomW, y1: o.pos, x2: plan.roomW - w, y2: o.pos,
      arc: 'M' + (plan.roomW - w) + ' ' + o.pos + ' A' + w + ' ' + w + ' 0 0 0 ' + plan.roomW + ' ' + (o.pos + w) };
  }
  function svgPoint(e) {
    var svg = $('#planSvg'), rect = svg.getBoundingClientRect(), pad = 58;
    return { x: (e.clientX - rect.left) / rect.width * (state.plan.roomW + pad * 2) - pad,
             y: (e.clientY - rect.top) / rect.height * (state.plan.roomD + pad * 2) - pad };
  }
  function snap5(v) { return Math.round(v / 5) * 5; }
  function bindPlanSvgEvents() {
    $$('#planSvg .plan-item').forEach(function (el) {
      var id = el.getAttribute('data-item-id');
      el.addEventListener('pointerdown', function (e) {
        var item = state.plan.items.filter(function (it) { return it.id === id; })[0];
        if (!item) return;
        e.preventDefault();
        state.selectedItemId = id;
        var start = svgPoint(e), origX = item.x, origY = item.y;
        el.setPointerCapture && el.setPointerCapture(e.pointerId);
        function move(ev) {
          var pt = svgPoint(ev);
          item.x = snap5(origX + pt.x - start.x);
          item.y = snap5(origY + pt.y - start.y);
          el.setAttribute('transform', 'translate(' + (item.x - origX) + ' ' + (item.y - origY) + ')');
          renderPlanMetrics();
        }
        function up() {
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
          planChanged(false);
          var again = document.querySelector('[data-item-id="' + id + '"]');
          if (again) again.focus();
        }
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
        renderSelectedItem();
      });
      el.addEventListener('keydown', function (e) {
        var item = state.plan.items.filter(function (it) { return it.id === id; })[0];
        if (!item) return;
        var step = e.shiftKey ? 25 : 5, used = true;
        state.selectedItemId = id;
        if (e.key === 'ArrowLeft') item.x -= step;
        else if (e.key === 'ArrowRight') item.x += step;
        else if (e.key === 'ArrowUp') item.y -= step;
        else if (e.key === 'ArrowDown') item.y += step;
        else if (e.key === 'r' || e.key === 'R') rotateItem(item);
        else if (e.key === 'Delete' || e.key === 'Backspace') {
          state.plan.items = state.plan.items.filter(function (it) { return it.id !== id; });
          state.selectedItemId = null;
        } else used = false;
        if (used) {
          e.preventDefault(); planChanged(false);
          var again = document.querySelector('[data-item-id="' + id + '"]');
          if (again) again.focus();
        }
      });
      el.addEventListener('focus', function () {
        if (state.selectedItemId !== id) { state.selectedItemId = id; renderSelectedItem(); }
      });
    });
    $$('#planSvg .plan-opening').forEach(function (el) {
      var id = el.getAttribute('data-opening-id');
      el.addEventListener('pointerdown', function (e) {
        var opening = state.plan.openings.filter(function (o) { return o.id === id; })[0];
        if (!opening) return;
        e.preventDefault();
        var start = svgPoint(e), orig = opening.pos;
        el.setPointerCapture && el.setPointerCapture(e.pointerId);
        function move(ev) {
          var pt = svgPoint(ev);
          var delta = (opening.wall === 'top' || opening.wall === 'bottom') ? pt.x - start.x : pt.y - start.y;
          var wallLen = (opening.wall === 'top' || opening.wall === 'bottom') ? state.plan.roomW : state.plan.roomD;
          opening.pos = Math.max(0, Math.min(wallLen - opening.width, snap5(orig + delta)));
          var applied = opening.pos - orig;
          el.setAttribute('transform', (opening.wall === 'top' || opening.wall === 'bottom')
            ? 'translate(' + applied + ' 0)' : 'translate(0 ' + applied + ')');
        }
        function up() {
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
          planChanged(true);
        }
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      });
      el.addEventListener('keydown', function (e) {
        var opening = state.plan.openings.filter(function (o) { return o.id === id; })[0];
        if (!opening) return;
        var step = e.shiftKey ? 25 : 5, used = true;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') opening.pos -= step;
        else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') opening.pos += step;
        else used = false;
        if (used) { e.preventDefault(); planChanged(true); }
      });
    });
  }
  function rotateItem(item) {
    var tmp = item.w; item.w = item.d; item.d = tmp;
    item.rotation = ((item.rotation || 0) + 90) % 360;
  }
  function renderPlanMetrics() {
    var m = Core.planMetrics(state.plan);
    var html = '<p><strong>' + esc(t('footprint')) + '</strong>：' + m.footprintPercent + '%</p>' +
      '<p><strong>' + esc(t('freeSpace')) + '</strong>：' + m.freeAreaM2 + 'm²</p>';
    var warnings = [];
    if (m.overlaps.length) warnings.push(t('planOverlap'));
    if (m.outOfBounds.length) warnings.push(t('planOutOfBounds'));
    if (m.blockedDoors.length) warnings.push(t('planDoorBlocked'));
    if (warnings.length) html += warnings.map(function (w) { return '<p class="warn">⚠ ' + esc(w) + '</p>'; }).join('');
    else html += '<p class="ok">✓ ' + esc(t('planOk')) + '</p>';
    if (m.tightGaps.length) {
      var minGap = Math.min.apply(null, m.tightGaps.map(function (g) { return g.gap; }));
      html += '<p>' + esc(t('planTightGap')) + ' ' + minGap + 'cm。</p>';
    }
    html += '<p>' + esc(m.wheelchairTurningSpace ? t('planTurningYes') : t('planTurningNo')) + '</p>';
    html += '<p class="hint">' + esc(t('planGapAdvice')) + '</p>';
    $('#planMetricsBox').innerHTML = html;
    $('#planConversion').textContent = planConversionText();
  }
  function renderOpeningList() {
    var box = $('#openingList'); box.innerHTML = '';
    state.plan.openings.forEach(function (o) {
      var wallLen = (o.wall === 'top' || o.wall === 'bottom') ? state.plan.roomW : state.plan.roomD;
      var row = document.createElement('div'); row.className = 'opening-row';
      row.innerHTML = '<strong class="opening-name">' + esc(o.type === 'door' ? t('openingDoor') : t('openingWindow')) + '</strong>' +
        '<label>' + esc(t('openingWall')) + '<select data-f="wall">' +
        ['top', 'bottom', 'left', 'right'].map(function (w) {
          return '<option value="' + w + '"' + (w === o.wall ? ' selected' : '') + '>' +
            esc(t('wall' + w.charAt(0).toUpperCase() + w.slice(1))) + '</option>';
        }).join('') + '</select></label>' +
        '<label>' + esc(t('openingPos')) + ' <span data-role="posVal">' + o.pos + '</span>' +
        '<input type="range" data-f="pos" min="0" max="' + Math.max(0, wallLen - o.width) + '" step="5" value="' + o.pos + '"></label>' +
        '<div class="adv-only"><label>' + esc(t('openingWidth')) +
        '<input type="number" data-f="width" min="40" max="300" step="5" value="' + o.width + '"></label></div>' +
        '<button type="button" class="btn small danger" data-act="del">' + esc(t('deleteOpening')) + '</button>';
      row.querySelector('[data-f="wall"]').addEventListener('change', function (e) {
        o.wall = e.target.value; planChanged(true);
      });
      row.querySelector('[data-f="pos"]').addEventListener('input', function (e) {
        o.pos = +e.target.value;
        row.querySelector('[data-role="posVal"]').textContent = o.pos;
        state.plan = Core.normalizePlan(state.plan);
        renderPlanSvg(); renderPlanMetrics(); refreshPromptAndBrief(false);
      });
      row.querySelector('[data-f="width"]').addEventListener('change', function (e) {
        o.width = +e.target.value; planChanged(true);
      });
      row.querySelector('[data-act="del"]').addEventListener('click', function () {
        state.plan.openings = state.plan.openings.filter(function (x) { return x.id !== o.id; });
        planChanged(true);
      });
      box.appendChild(row);
    });
  }
  function renderSelectedItem() {
    var box = $('#selectedItemBox'), item = selectedItem();
    if (!item) { box.innerHTML = '<p class="hint">' + esc(t('noFurnitureSelected')) + '</p>'; return; }
    var f = Core.furnitureById(item.catalogId);
    box.innerHTML = '<p><strong>' + esc(itemName(item)) + '</strong> · ' + item.w + '×' + item.d + '×' + item.h + 'cm</p>' +
      '<p class="hint">' + esc(f.note[briefLang()] || f.note.hant) + '</p>' +
      '<div class="selected-actions">' +
      '<button type="button" class="btn small" data-act="rotate">' + esc(t('rotateFurniture')) + '</button>' +
      '<button type="button" class="btn small" data-act="duplicate">' + esc(t('duplicateFurniture')) + '</button>' +
      '<button type="button" class="btn small danger" data-act="delete">' + esc(t('deleteFurniture')) + '</button></div>' +
      '<div class="adv-only"><div class="adv-grid">' +
      [['x', 'itemX'], ['y', 'itemY'], ['w', 'itemWidth'], ['d', 'itemDepth'], ['h', 'itemHeight']].map(function (spec) {
        return '<label>' + esc(t(spec[1])) + '<input type="number" data-f="' + spec[0] + '" value="' + item[spec[0]] + '" step="5"></label>';
      }).join('') + '</div></div>';
    box.querySelector('[data-act="rotate"]').addEventListener('click', function () { rotateItem(item); planChanged(false); });
    box.querySelector('[data-act="duplicate"]').addEventListener('click', function () {
      var copy = Core.createPlanItem(item.catalogId, item.x + 25, item.y + 25,
        { w: item.w, d: item.d, h: item.h, rotation: item.rotation });
      copy.id = 'item-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
      state.plan.items.push(copy); state.selectedItemId = copy.id; planChanged(false);
    });
    box.querySelector('[data-act="delete"]').addEventListener('click', function () {
      state.plan.items = state.plan.items.filter(function (it) { return it.id !== item.id; });
      state.selectedItemId = null; planChanged(false);
    });
    box.querySelectorAll('[data-f]').forEach(function (input) {
      input.addEventListener('change', function () {
        item[input.getAttribute('data-f')] = +input.value;
        planChanged(false);
      });
    });
  }
  function renderFurnitureFilters() {
    var sel = $('#furnitureCategory'), prev = sel.value || 'all';
    sel.innerHTML = ['all'].concat(Core.FURNITURE_CATEGORIES).map(function (c) {
      return '<option value="' + c + '"' + (c === prev ? ' selected' : '') + '>' + esc(t('furnCat_' + c)) + '</option>';
    }).join('');
  }
  function renderFurnitureGrid() {
    var query = ($('#furnitureSearch').value || '').trim().toLowerCase();
    var category = $('#furnitureCategory').value || 'all';
    var grid = $('#furnitureGrid'); grid.innerHTML = '';
    var shown = 0;
    Core.FURNITURE_LIBRARY.forEach(function (f) {
      if (category !== 'all' && f.category !== category) return;
      var hay = (f.name.hant + ' ' + f.name.hans + ' ' + f.name.en + ' ' + f.note.hant + ' ' + f.note.en).toLowerCase();
      if (query && hay.indexOf(query) === -1) return;
      shown++;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'furniture-card';
      b.setAttribute('aria-label', t('addFurniture') + ' ' + (f.name[briefLang()] || f.name.hant));
      b.innerHTML = '<strong>' + esc(f.name[briefLang()] || f.name.hant) + '</strong>' +
        '<span class="dims">' + f.w + '×' + f.d + '×' + f.h + 'cm</span>' +
        '<span class="note">' + esc(f.note[briefLang()] || f.note.hant) + '</span>';
      b.addEventListener('click', function () {
        var n = state.plan.items.length;
        var item = Core.createPlanItem(f.id,
          Math.max(0, Math.min(state.plan.roomW - f.w, 25 + (n % 5) * 30)),
          Math.max(0, Math.min(state.plan.roomD - f.d, 25 + (n % 4) * 30)));
        item.id = 'item-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
        state.plan.items.push(item);
        state.selectedItemId = item.id;
        planChanged(false);
        toast(t('planAdded'));
      });
      grid.appendChild(b);
    });
    if (!shown) grid.innerHTML = '<p class="hint">' + esc(t('noFurnitureFound')) + '</p>';
  }
  function renderPlanAll() {
    state.plan = Core.normalizePlan(state.plan);
    if (!selectedItem() && state.plan.items.length) state.selectedItemId = state.plan.items[0].id;
    $('#roomWidthInput').value = state.plan.roomW;
    $('#roomDepthInput').value = state.plan.roomD;
    renderPlanPresets(); renderPlanSvg(); renderOpeningList();
    renderFurnitureFilters(); renderFurnitureGrid();
    renderSelectedItem(); renderPlanMetrics();
  }
  $('#roomWidthInput').addEventListener('change', function (e) {
    state.plan.roomW = +e.target.value; state.plan.preset = 'custom'; renderPlanAll(); refreshPromptAndBrief(false);
  });
  $('#roomDepthInput').addEventListener('change', function (e) {
    state.plan.roomD = +e.target.value; state.plan.preset = 'custom'; renderPlanAll(); refreshPromptAndBrief(false);
  });
  $('#addDoorBtn').addEventListener('click', function () {
    state.plan.openings.push({ id: 'opening-' + Date.now(), type: 'door', wall: 'bottom',
      pos: Math.max(0, Math.round(state.plan.roomW / 2 - 45)), width: 90 });
    planChanged(true);
  });
  $('#addWindowBtn').addEventListener('click', function () {
    state.plan.openings.push({ id: 'opening-' + Date.now(), type: 'window', wall: 'top',
      pos: Math.max(0, Math.round(state.plan.roomW / 2 - 60)), width: 120 });
    planChanged(true);
  });
  $('#furnitureSearch').addEventListener('input', renderFurnitureGrid);
  $('#furnitureCategory').addEventListener('change', renderFurnitureGrid);
  function planSvgString() {
    var svg = $('#planSvg').cloneNode(true);
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    var pad = 58, w = state.plan.roomW + pad * 2, d = state.plan.roomD + pad * 2;
    svg.setAttribute('width', '1400');
    svg.setAttribute('height', String(Math.round(1400 * d / w)));
    var bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('x', -pad); bg.setAttribute('y', -pad);
    bg.setAttribute('width', w); bg.setAttribute('height', d);
    bg.setAttribute('fill', '#FFFDF8');
    svg.insertBefore(bg, svg.firstChild);
    return new XMLSerializer().serializeToString(svg);
  }
  $('#downloadPlanSvgBtn').addEventListener('click', function () {
    download(URL.createObjectURL(new Blob([planSvgString()], { type: 'image/svg+xml' })), 'homeshift-floor-plan.svg');
  });
  $('#downloadPlanPngBtn').addEventListener('click', function () {
    var img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas');
      c.width = 1600; c.height = Math.round(1600 * img.height / img.width);
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#FFFDF8'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      download(c.toDataURL('image/png'), 'homeshift-floor-plan.png');
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(planSvgString());
  });


  /* ---------- questionnaire ---------- */
  function fillSelect(el, items, value) {
    el.innerHTML = items.map(function (it) {
      return '<option value="' + esc(it[0]) + '"' + (it[0] === value ? ' selected' : '') + '>' + esc(it[1]) + '</option>';
    }).join('');
  }
  function chipGroup(el, items, selected, onToggle) {
    el.innerHTML = '';
    items.forEach(function (it) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.textContent = it[1];
      b.setAttribute('aria-pressed', selected.indexOf(it[0]) > -1);
      b.addEventListener('click', function () { onToggle(it[0]); });
      el.appendChild(b);
    });
  }
  function renderQuestionnaire() {
    var a = state.answers;
    fillSelect($('#housingSelect'), Object.keys(Core.HOUSING).map(function (k) { return [k, t('housing_' + k)]; }), a.housing);
    fillSelect($('#roomSelect'), Object.keys(Core.ROOMS).map(function (k) { return [k, t('room_' + k)]; }), a.room);
    fillSelect($('#tenureSelect'), [['own', t('tenure_own')], ['rent', t('tenure_rent')]], a.tenure);
    fillSelect($('#budgetSelect'), [['', '—'], ['low', t('budget_low')], ['mid', t('budget_mid')], ['high', t('budget_high')]], a.budget);
    $('#areaInput').value = a.area; $('#keepInput').value = a.keep; $('#removeInput').value = a.remove;
    $('#coloursInput').value = a.colours; $('#notesInput').value = a.notes;
    chipGroup($('#occupantChips'),
      ['adults', 'kids', 'elderly', 'wheelchair', 'pet'].map(function (k) { return [k, t('occ_' + k)]; }),
      a.occupants, function (k) { toggleIn(a.occupants, k); renderQuestionnaire(); refreshPromptAndBrief(false); });
    chipGroup($('#needChips'),
      Object.keys(Core.NEEDS).map(function (k) { return [k, t('need_' + k)]; }),
      a.needs, function (k) { toggleIn(a.needs, k); renderQuestionnaire(); refreshPromptAndBrief(false); });
    var grid = $('#styleGrid'); grid.innerHTML = '';
    Core.STYLES.forEach(function (s) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'style-card';
      b.setAttribute('aria-pressed', a.style === s.id);
      b.innerHTML = '<span class="swatches">' + s.palette.map(function (c) {
        return '<span style="background:' + c + '"></span>'; }).join('') +
        '</span><span class="sname">' + esc(t('style_' + s.id)) + '</span>';
      b.addEventListener('click', function () { a.style = s.id; renderQuestionnaire(); refreshPromptAndBrief(false); });
      grid.appendChild(b);
    });
  }
  function toggleIn(arr, v) { var i = arr.indexOf(v); if (i > -1) arr.splice(i, 1); else arr.push(v); }
  function bindAnswer(id, key) {
    $(id).addEventListener('input', function (e) { state.answers[key] = e.target.value; refreshPromptAndBrief(false); });
    $(id).addEventListener('change', function (e) { state.answers[key] = e.target.value; refreshPromptAndBrief(false); });
  }
  bindAnswer('#housingSelect', 'housing'); bindAnswer('#roomSelect', 'room');
  bindAnswer('#areaInput', 'area'); bindAnswer('#tenureSelect', 'tenure');
  bindAnswer('#budgetSelect', 'budget'); bindAnswer('#keepInput', 'keep');
  bindAnswer('#removeInput', 'remove'); bindAnswer('#coloursInput', 'colours');
  bindAnswer('#notesInput', 'notes');

  function answersForPrompt() {
    var a = Object.assign({}, state.answers);
    a.budget = a.budget ? t('budget_' + a.budget) : '';
    a.occupants = a.occupants.map(function (k) { return t('occ_' + k); });
    var pinNotes = state.pins.filter(function (p) { return p.note; })
      .map(function (p, i) { return '(' + (i + 1) + ') ' + p.note; }).join('; ');
    if (pinNotes) a.notes = (a.notes ? a.notes + '; ' : '') + 'Marked spots: ' + pinNotes;
    a.plan = state.plan;
    a.mask = state.maskHas;
    return a;
  }
  function refreshPromptAndBrief(force) {
    var p = Core.buildPrompt(answersForPrompt());
    if (force || !state.promptEdited) { $('#promptEn').value = p.en; $('#promptZh').value = p.zh; }
    $('#briefBox').textContent = Core.buildBrief(Object.assign({}, state.answers, { plan: state.plan }), briefLang());
  }
  $('#promptEn').addEventListener('input', function () { state.promptEdited = true; });
  $('#regenPromptBtn').addEventListener('click', function () { state.promptEdited = false; refreshPromptAndBrief(true); });
  $('#copyPromptBtn').addEventListener('click', function () {
    if (navigator.clipboard) navigator.clipboard.writeText($('#promptEn').value);
    toast(t('copied'));
  });
  $('#copyBriefBtn').addEventListener('click', function () {
    if (navigator.clipboard) navigator.clipboard.writeText($('#briefBox').textContent);
    toast(t('copied'));
  });
  $('#printBtn').addEventListener('click', function () { window.print(); });

  /* ---------- refine chips ---------- */
  function renderRefineChips() {
    var chips = [['removeChair', 'Remove one chair'], ['warmLight', 'Warmer lighting'],
      ['moreStorage', 'Add a full-height storage cabinet'], ['brighter', 'Make the room brighter'],
      ['plants', 'Add indoor plants'], ['declutter', 'Declutter and tidy more']];
    chipGroup($('#refineChips'), chips.map(function (c) { return [c[1], t('chip_' + c[0])]; }), [],
      function (v) { $('#refineInput').value = v; });
  }

  /* ---------- key slots UI ---------- */
  var PROVIDER_NAMES = { gemini: 'Google Gemini', openai: 'OpenAI', openrouter: 'OpenRouter',
    cloudflare: 'Cloudflare Workers AI', comfyui: 'ComfyUI（本機）', proxy: '自訂 proxy（fal／Replicate 等）' };
  function renderSlots() {
    var box = $('#slotsBox'); box.innerHTML = '';
    state.slots.forEach(function (s, i) {
      var p = Ad.PROVIDERS[s.provider];
      var div = document.createElement('div'); div.className = 'slot';
      var html = '<h3>' + esc(t('slot')) + ' ' + (i + 1) + ' — ' + esc(PROVIDER_NAMES[s.provider]) + '</h3>';
      html += '<div class="grid2"><div><label>' + esc(t('slotLabel')) +
        '<input type="text" data-f="label" value="' + esc(s.label) + '"></label></div>';
      html += '<div><label>' + esc(t('provider')) + '<select data-f="provider">' +
        Object.keys(Ad.PROVIDERS).map(function (k) {
          return '<option value="' + k + '"' + (k === s.provider ? ' selected' : '') + '>' + esc(PROVIDER_NAMES[k]) + '</option>';
        }).join('') + '</select></label></div></div>';
      if (p.needsKey) {
        html += '<label>' + esc(t('apiKey')) + '</label><div class="keyrow">' +
          '<input type="password" data-f="key" autocomplete="off" value="' + esc(s.key) + '" placeholder="' +
          (s.key ? esc(Core.maskKey(s.key)) : '') + '">' +
          '<button type="button" class="btn small" data-act="show">' + esc(t('showKey')) + '</button></div>' +
          '<p class="hint" data-role="guess"></p>';
      }
      if (p.needsAccount) {
        html += '<label>' + esc(t('accountId')) + '<input type="text" data-f="accountId" value="' + esc(s.accountId) + '"></label>';
      }
      if (p.needsEndpoint || s.provider === 'comfyui') {
        html += '<label>' + esc(t('endpoint')) + '<input type="url" data-f="endpoint" value="' +
          esc(s.endpoint || (s.provider === 'comfyui' ? 'http://127.0.0.1:8188' : '')) +
          '" placeholder="https://…"></label>';
      }
      if (s.provider === 'comfyui') {
        html += '<label>' + esc(t('workflowJson')) + '<textarea data-f="workflow" rows="4" placeholder=\'{"3":{...}}\'>' +
          (s.workflow ? esc(JSON.stringify(s.workflow)) : '') + '</textarea></label>' +
          '<button type="button" class="btn small" data-act="importWf">' + esc(t('importWorkflow')) + '</button>' +
          '<input type="file" accept="application/json" hidden data-role="wfFile">';
      } else {
        html += '<label>' + esc(t('modelId')) + '<input type="text" data-f="model" list="models-' + i +
          '" value="' + esc(s.model || p.defaultModel) + '"></label>' +
          '<datalist id="models-' + i + '">' + p.models.map(function (m) { return '<option value="' + esc(m) + '">'; }).join('') + '</datalist>';
      }
      html += '<p class="hint">' + esc(t('freeNote_' + s.provider)) + '</p>';
      html += '<details><summary>' + esc(t('applyGuide')) + '</summary><p>' + esc(t('guide_' + s.provider)) + '</p>' +
        '<p><a href="' + p.keyUrl + '" target="_blank" rel="noopener noreferrer">' + esc(t('officialSite')) + '</a>' +
        (p.pricingUrl ? ' · <a href="' + p.pricingUrl + '" target="_blank" rel="noopener noreferrer">' + esc(t('pricingPage')) + '</a>' : '') +
        '</p></details>';
      html += '<label class="check"><input type="checkbox" data-f="remember"' + (s.remember ? ' checked' : '') +
        '><span>' + esc(t('rememberDevice')) + '</span></label>';
      html += '<div class="meta"><button type="button" class="btn small" data-act="test">' + esc(t('testConn')) + '</button>' +
        '<button type="button" class="btn small danger" data-act="del">' + esc(t('deleteKey')) + '</button>' +
        '<span class="hint" data-role="status" role="status"></span></div>';
      div.innerHTML = html;
      div.querySelectorAll('[data-f]').forEach(function (input) {
        input.addEventListener('input', function () {
          var f = input.getAttribute('data-f');
          if (f === 'remember') s.remember = input.checked;
          else if (f === 'workflow') { try { s.workflow = JSON.parse(input.value); } catch (e) { s.workflow = null; } }
          else s[f] = input.value;
          if (f === 'provider') { s.model = Ad.PROVIDERS[s.provider].defaultModel; renderSlots(); renderActiveSlots(); }
          if (f === 'key') {
            var guess = Core.guessProvider(input.value.trim());
            var gEl = div.querySelector('[data-role="guess"]');
            if (guess && guess !== s.provider) {
              s.provider = guess; s.model = Ad.PROVIDERS[guess].defaultModel;
              renderSlots(); renderActiveSlots(); toast(t('guessedProvider'));
            } else if (gEl) gEl.textContent = '';
          }
          saveSlots(); renderActiveSlots();
        });
      });
      var showBtn = div.querySelector('[data-act="show"]');
      if (showBtn) showBtn.addEventListener('click', function () {
        var input = div.querySelector('[data-f="key"]');
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        showBtn.textContent = show ? t('hideKey') : t('showKey');
      });
      div.querySelector('[data-act="test"]').addEventListener('click', function () {
        var status = div.querySelector('[data-role="status"]');
        status.textContent = t('testing');
        Ad.testConnection(normaliseSlot(s)).then(function () { status.textContent = t('testOk'); })
          .catch(function (err) { status.textContent = t('err_' + (err.code || 'unknown')); });
      });
      div.querySelector('[data-act="del"]').addEventListener('click', function () {
        state.slots[i] = blankSlot(i); saveSlots(); renderSlots(); renderActiveSlots();
      });
      var wfBtn = div.querySelector('[data-act="importWf"]');
      if (wfBtn) {
        var wfFile = div.querySelector('[data-role="wfFile"]');
        wfBtn.addEventListener('click', function () { wfFile.click(); });
        wfFile.addEventListener('change', function () {
          var f = wfFile.files[0]; if (!f) return;
          f.text().then(function (text) {
            try { s.workflow = JSON.parse(text); saveSlots(); renderSlots(); toast(t('saved')); }
            catch (e) { toast(t('err_import')); }
          });
        });
      }
      box.appendChild(div);
    });
    renderUsage();
  }
  function normaliseSlot(s) {
    var copy = Object.assign({}, s);
    if (!copy.model) copy.model = Ad.PROVIDERS[s.provider].defaultModel;
    if (s.provider === 'comfyui' && !copy.endpoint) copy.endpoint = 'http://127.0.0.1:8188';
    return copy;
  }
  function renderActiveSlots() {
    var sel = $('#activeSlotSelect');
    var prev = sel.value;
    sel.innerHTML = state.slots.map(function (s, i) {
      var ready = slotReady(s);
      return '<option value="' + i + '"' + (ready ? '' : ' disabled') + '>' +
        esc(t('slot') + ' ' + (i + 1) + ' · ' + (s.label || PROVIDER_NAMES[s.provider])) +
        (ready ? '' : ' —') + '</option>';
    }).join('');
    var firstReady = state.slots.findIndex(slotReady);
    sel.value = (prev !== '' && state.slots[+prev] && slotReady(state.slots[+prev])) ? prev : String(Math.max(0, firstReady));
    $('#noKeyNotice').hidden = firstReady > -1;
  }
  function renderUsage() {
    var parts = Object.keys(state.usage).map(function (k) {
      var u = state.usage[k];
      return PROVIDER_NAMES[k] + ': ' + u.count + ' ' + t('usageTimes') + ' · ' + t('estCost') + ' US$' + u.usd.toFixed(2);
    });
    var total = Object.keys(state.usage).reduce(function (sum, k) { return sum + state.usage[k].usd; }, 0);
    var text = t('usage') + '：' + (parts.length ? parts.join('；') : '0');
    if (state.budgetCap > 0) {
      text += ' / US$' + state.budgetCap;
      if (total >= state.budgetCap * 0.9) text += ' — ' + t('budgetWarn');
    }
    $('#usageSummary').textContent = text;
    $('#budgetCapInput').value = state.budgetCap || '';
  }
  $('#budgetCapInput').addEventListener('input', function (e) {
    state.budgetCap = +e.target.value || 0;
    localStorage.setItem('hs-budget-cap', String(state.budgetCap));
    renderUsage();
  });
  $('#clearKeysBtn').addEventListener('click', function () {
    if (!confirm(t('clearConfirm'))) return;
    state.slots = state.slots.map(function (_, i) { return blankSlot(i); });
    saveSlots(); renderSlots(); renderActiveSlots();
  });

  /* ---------- generation ---------- */
  function downscale(dataUrl, maxDim) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        if (Math.max(img.width, img.height) <= maxDim) { resolve(dataUrl); return; }
        var scale = maxDim / Math.max(img.width, img.height);
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/png'));
      };
      img.src = dataUrl;
    });
  }
  function requestGeneration(prompt, isRefine) {
    var errBox = $('#genError'); errBox.hidden = true;
    if (!state.baseImage) { errBox.textContent = t('err_noPhoto'); errBox.hidden = false; return; }
    var startIdx = +($('#activeSlotSelect').value || 0);
    var order = [];
    for (var i = 0; i < 5; i++) {
      var idx = (startIdx + i) % 5;
      if (slotReady(state.slots[idx])) order.push(idx);
    }
    if (!order.length) { errBox.textContent = t('err_noKey'); errBox.hidden = false; return; }
    var slot = normaliseSlot(state.slots[order[0]]);
    if (state.maskHas) prompt = Core.withMaskInstruction(prompt, 'en');
    var count = +$('#variantSelect').value || 1;
    var est = Core.estimateCost(slot.provider, count);
    state.pendingGen = { prompt: prompt, order: order, count: count, isRefine: isRefine };
    $('#confirmImg').src = state.baseImage;
    $('#confirmProvider').textContent = PROVIDER_NAMES[slot.provider];
    $('#confirmModel').textContent = slot.model || '—';
    $('#confirmCost').textContent = est.usd === null ? t('variesCost')
      : (est.usd === 0 ? t('freeAllowance') : 'US$' + est.usd.toFixed(3) + ' · ' + t('estCostNote'));
    var maskSupport = Ad.PROVIDERS[slot.provider].maskSupport;
    $('#confirmMask').textContent = !state.maskHas ? t('confirmMaskNone')
      : (maskSupport === 'native' ? t('confirmMaskNative')
        : (maskSupport === 'proxy' ? t('confirmMaskProxy') : t('confirmMaskPromptOnly')))
        + (order.length > 1 && state.maskHas ? ' ' + t('confirmMaskFallback') : '');
    $('#confirmPrompt').textContent = prompt;
    var dlg = $('#confirmDialog');
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }
  $('#confirmCancelBtn').addEventListener('click', function () { $('#confirmDialog').close(); state.pendingGen = null; });
  $('#confirmSendBtn').addEventListener('click', function () {
    $('#confirmDialog').close();
    if (state.pendingGen) runGeneration(state.pendingGen);
    state.pendingGen = null;
  });
  $('#generateBtn').addEventListener('click', function () { requestGeneration($('#promptEn').value, false); });
  $('#refineBtn').addEventListener('click', function () {
    var ins = $('#refineInput').value.trim();
    if (!ins) { $('#refineInput').focus(); return; }
    requestGeneration(Core.buildRefinePrompt($('#promptEn').value, ins), true);
  });

  function runGeneration(job) {
    var status = $('#genStatus'), errBox = $('#genError');
    errBox.hidden = true;
    status.textContent = t('generating');
    $('#generateBtn').disabled = true; $('#refineBtn').disabled = true;
    var seedVal = $('#seedInput').value === '' ? undefined : +$('#seedInput').value;
    function attempt(pos) {
      if (pos >= job.order.length) return Promise.reject({ code: 'unknown' });
      var slot = normaliseSlot(state.slots[job.order[pos]]);
      var prep = slot.provider === 'cloudflare' ? downscale(state.baseImage, 511) : Promise.resolve(state.baseImage);
      var maskPrep = (state.maskHas && (slot.provider === 'openai' || slot.provider === 'proxy'))
        ? providerMaskDataUrl() : Promise.resolve(null);
      return Promise.all([prep, maskPrep]).then(function (prepared) {
        var img = prepared[0];
        var req = { prompt: job.prompt, imageDataUrl: img, maskDataUrl: prepared[1], count: job.count,
          size: $('#sizeSelect').value || undefined, quality: $('#qualitySelect').value,
          aspect: $('#aspectSelect').value || undefined, seed: seedVal };
        /* Providers without native n: call repeatedly for variants. */
        var calls = (slot.provider === 'openai') ? 1 : job.count;
        var chain = Promise.resolve([]);
        for (var c = 0; c < calls; c++) {
          (function () {
            chain = chain.then(function (acc) {
              return Ad.runGeneration(slot, req).then(function (r) { return acc.concat(r.images); });
            });
          })();
        }
        return chain.then(function (images) { return { images: images, slot: slot }; });
      }).catch(function (err) {
        if (pos + 1 < job.order.length) return attempt(pos + 1);
        throw err;
      });
    }
    attempt(0).then(function (res) {
      status.textContent = '';
      var est = Core.estimateCost(res.slot.provider, res.images.length);
      var u = state.usage[res.slot.provider] || { count: 0, usd: 0 };
      u.count += res.images.length; u.usd += est.usd || 0;
      state.usage[res.slot.provider] = u;
      localStorage.setItem('hs-usage', JSON.stringify(state.usage));
      renderUsage();
      res.images.forEach(function (img) {
        state.results.unshift({
          id: 'r' + Date.now() + Math.random().toString(36).slice(2, 7),
          image: img, prompt: job.prompt, provider: res.slot.provider,
          model: res.slot.model || '', time: new Date().toISOString(),
          parentId: job.isRefine ? state.baseResultId : null, favourite: false
        });
      });
      renderResults();
      document.getElementById('resultsBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function (err) {
      status.textContent = '';
      errBox.textContent = t('err_' + (err.code || 'unknown')) +
        (err.detail ? ' (' + String(err.detail).slice(0, 160) + ')' : '');
      errBox.hidden = false;
    }).then(function () {
      $('#generateBtn').disabled = false; $('#refineBtn').disabled = false;
    });
  }

  /* ---------- results ---------- */
  function download(dataUrl, name) {
    var a = document.createElement('a'); a.href = dataUrl; a.download = name; a.click();
  }
  function convertAndDownload(dataUrl, type, name) {
    var img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      var ctx = c.getContext('2d');
      if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
      ctx.drawImage(img, 0, 0);
      download(c.toDataURL(type, 0.92), name);
    };
    img.src = dataUrl;
  }
  function renderResults() {
    var box = $('#resultsBox'); box.innerHTML = '';
    $('#noResultsHint').hidden = state.results.length > 0;
    state.results.forEach(function (r) {
      var card = document.createElement('article'); card.className = 'result';
      var when = new Date(r.time).toLocaleString(state.lang === 'en' ? 'en-GB' : 'zh-HK');
      card.innerHTML =
        '<div class="compare"><img class="main" alt="' + esc(t('resultAlt')) + '">' +
        (state.original ? '<div class="after-wrap" style="clip-path:inset(0 0 0 50%)"><img alt=""></div>' +
          '<span class="tag before">' + esc(t('originalLabel')) + '</span>' +
          '<span class="tag after">' + esc(t('after')) + '</span>' +
          '<input type="range" min="0" max="100" value="50" aria-label="' + esc(t('compareSlider')) + '">' : '') +
        '</div><div class="body">' +
        '<p class="meta">' + esc(t('resultMeta')) + '：' + esc(PROVIDER_NAMES[r.provider] || r.provider) +
        ' · ' + esc(r.model) + ' · ' + esc(when) + (r.parentId ? '<br>' + esc(t('historyChain')) : '') + '</p>' +
        '<details><summary>' + esc(t('promptEn')) + '</summary><p class="hint">' + esc(r.prompt) + '</p></details>' +
        '<div class="side-by-side" hidden></div>' +
        '<div class="actions">' +
        '<button type="button" class="btn small" data-act="fav">' + esc(r.favourite ? '★ ' + t('unfavourite') : '☆ ' + t('favourite')) + '</button>' +
        '<button type="button" class="btn small" data-act="base">' + esc(t('useAsBase')) + '</button>' +
        '<button type="button" class="btn small" data-act="side">' + esc(t('compareWith')) + '</button>' +
        '<button type="button" class="btn small" data-act="png">' + esc(t('downloadPng')) + '</button>' +
        '<button type="button" class="btn small" data-act="jpg">' + esc(t('downloadJpg')) + '</button>' +
        '<button type="button" class="btn small danger" data-act="del">' + esc(t('deleteResult')) + '</button>' +
        '</div></div>';
      card.querySelector('img.main').src = r.image;
      var wrap = card.querySelector('.after-wrap');
      if (wrap) {
        /* slider reveals ORIGINAL on the right side of the handle */
        wrap.querySelector('img').src = r.image;
        card.querySelector('img.main').src = state.original;
        card.querySelector('input[type="range"]').addEventListener('input', function (e) {
          wrap.style.clipPath = 'inset(0 0 0 ' + e.target.value + '%)';
        });
      }
      card.querySelector('[data-act="fav"]').addEventListener('click', function () { r.favourite = !r.favourite; renderResults(); });
      card.querySelector('[data-act="base"]').addEventListener('click', function () {
        state.baseImage = r.image; state.baseResultId = r.id;
        toast(t('baseLabel')); $('#refineInput').focus();
      });
      card.querySelector('[data-act="side"]').addEventListener('click', function () {
        var sb = card.querySelector('.side-by-side');
        if (!sb.hidden) { sb.hidden = true; return; }
        sb.innerHTML = '<figure><img alt=""><figcaption>' + esc(t('originalLabel')) + '</figcaption></figure>' +
          '<figure><img alt=""><figcaption>' + esc(t('after')) + '</figcaption></figure>';
        sb.querySelectorAll('img')[0].src = state.original || r.image;
        sb.querySelectorAll('img')[1].src = r.image;
        sb.hidden = false;
      });
      card.querySelector('[data-act="png"]').addEventListener('click', function () { convertAndDownload(r.image, 'image/png', 'homeshift-' + r.id + '.png'); });
      card.querySelector('[data-act="jpg"]').addEventListener('click', function () { convertAndDownload(r.image, 'image/jpeg', 'homeshift-' + r.id + '.jpg'); });
      card.querySelector('[data-act="del"]').addEventListener('click', function () {
        state.results = state.results.filter(function (x) { return x.id !== r.id; });
        renderResults();
      });
      box.appendChild(card);
    });
  }

  /* ---------- projects ---------- */
  function loadProjects() {
    try { return JSON.parse(localStorage.getItem('hs-projects') || '[]'); } catch (e) { return []; }
  }
  function projectSnapshot(name) {
    return Core.sanitiseForExport({
      app: 'homeshift-hk', version: VERSION, name: name || 'untitled',
      savedAt: new Date().toISOString(),
      answers: state.answers, pins: state.pins, plan: state.plan,
      mask: { dataUrl: state.maskDataUrl, width: maskCanvas.width, height: maskCanvas.height, hasMask: state.maskHas },
      promptEn: $('#promptEn').value, promptZh: $('#promptZh').value,
      photo: state.photo, original: state.original,
      results: state.results
    });
  }
  function applyProject(p) {
    state.answers = Object.assign(state.answers, p.answers || {});
    state.pins = p.pins || [];
    state.results = p.results || [];
    if (p.photo) setPhoto(p.photo, false);
    if (p.original) state.original = p.original;
    state.promptEdited = true;
    renderQuestionnaire(); renderPins(); renderResults();
    $('#promptEn').value = p.promptEn || ''; $('#promptZh').value = p.promptZh || '';
    $('#briefBox').textContent = Core.buildBrief(Object.assign({}, state.answers, { plan: state.plan }), briefLang());
    toast(t('loaded'));
  }
  function renderProjects() {
    var list = $('#projectList'); list.innerHTML = '';
    loadProjects().forEach(function (p, i) {
      var row = document.createElement('div'); row.className = 'meta';
      row.style.cssText = 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:10px 0';
      row.innerHTML = '<strong>' + esc(p.name) + '</strong><span class="hint">' +
        esc(new Date(p.savedAt).toLocaleString()) + '</span>' +
        '<button type="button" class="btn small" data-act="open">' + esc(t('loadProject')) + '</button>' +
        '<button type="button" class="btn small danger" data-act="del">' + esc(t('deleteProject')) + '</button>';
      row.querySelector('[data-act="open"]').addEventListener('click', function () { applyProject(p); });
      row.querySelector('[data-act="del"]').addEventListener('click', function () {
        var all = loadProjects(); all.splice(i, 1);
        localStorage.setItem('hs-projects', JSON.stringify(all)); renderProjects();
      });
      list.appendChild(row);
    });
  }
  $('#saveProjectBtn').addEventListener('click', function () {
    var name = $('#projectNameInput').value.trim() || ('HomeShift ' + new Date().toLocaleDateString());
    var all = loadProjects();
    all.unshift(projectSnapshot(name));
    try { localStorage.setItem('hs-projects', JSON.stringify(all.slice(0, 20))); toast(t('saved')); }
    catch (e) { toast(t('err_storageFull')); }
    renderProjects();
  });
  $('#exportBtn').addEventListener('click', function () {
    var name = $('#projectNameInput').value.trim() || 'homeshift-project';
    var blob = new Blob([JSON.stringify(projectSnapshot(name), null, 2)], { type: 'application/json' });
    download(URL.createObjectURL(blob), name.replace(/[^\w\- ]/g, '') + '.json');
  });
  $('#importBtn').addEventListener('click', function () { $('#importInput').click(); });
  $('#importInput').addEventListener('change', function (e) {
    var f = e.target.files[0]; if (!f) return;
    f.text().then(function (text) {
      try {
        var p = JSON.parse(text);
        if (!p || p.app !== 'homeshift-hk') throw new Error('bad');
        applyProject(Core.sanitiseForExport(p));
      } catch (err) { toast(t('err_import')); }
    });
  });
  $('#clearAllBtn').addEventListener('click', function () {
    if (!confirm(t('clearConfirm'))) return;
    Object.keys(localStorage).filter(function (k) { return k.indexOf('hs-') === 0; })
      .forEach(function (k) { localStorage.removeItem(k); });
    sessionStorage.removeItem('hs-slots-session');
    location.reload();
  });

  /* ---------- language / mode wiring ---------- */
  $('#langSelect').addEventListener('change', function (e) {
    state.lang = e.target.value; localStorage.setItem('hs-lang', state.lang); applyLang();
  });
  $('#modeGeneralBtn').addEventListener('click', function () { state.mode = 'general'; applyMode(); });
  $('#modeAdvancedBtn').addEventListener('click', function () { state.mode = 'advanced'; applyMode(); });

  /* ---------- gentle update check (same-origin version.json only) ---------- */
  function checkUpdate() {
    if (location.protocol === 'file:') return;
    var last = +(localStorage.getItem('hs-update-check') || 0);
    if (Date.now() - last < 24 * 3600 * 1000) return;
    localStorage.setItem('hs-update-check', String(Date.now()));
    fetch('version.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (v) {
      if (!v || v.version === VERSION) return;
      if (localStorage.getItem('hs-update-skip') === v.version) return;
      if (Date.now() < +(localStorage.getItem('hs-update-later') || 0)) return;
      var bar = $('#updateBar'); bar.hidden = false;
      $('#updateNowBtn').onclick = function () { location.reload(true); };
      $('#updateLaterBtn').onclick = function () {
        localStorage.setItem('hs-update-later', String(Date.now() + 7 * 24 * 3600 * 1000)); bar.hidden = true;
      };
      $('#updateSkipBtn').onclick = function () {
        localStorage.setItem('hs-update-skip', v.version); bar.hidden = true;
      };
    }).catch(function () { /* offline: stay silent */ });
  }

  /* ---------- init ---------- */
  $('#versionLabel').textContent = VERSION;
  applyDisplay(); applyMode(); applyLang(); checkUpdate();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () { /* PWA optional */ });
  }
})();

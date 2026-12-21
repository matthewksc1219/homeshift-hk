/* HomeShift HK app — local-first, BYOK, no backend, no tracking. */
(function () {
  'use strict';
  var Core = window.HSCore, Ad = window.HSAdapters, I18N = window.HSI18N;
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var VERSION = '1.0.0';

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
    renderResults(); renderProjects(); refreshPromptAndBrief(false); renderUsage();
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
  function setPhoto(dataUrl, isOriginal) {
    if (isOriginal) state.original = dataUrl;
    state.photo = dataUrl; state.baseImage = dataUrl; state.baseResultId = null;
    $('#photoImg').src = dataUrl;
    $('#photoArea').hidden = false; $('#noPhotoHint').hidden = true;
    renderPins(); extractPalette();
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

  function transformPhoto(fn) {
    if (!state.photo) return;
    var img = new Image();
    img.onload = function () { setPhoto(fn(img), false); };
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
    });
  });
  $('#resetPhotoBtn').addEventListener('click', function () { if (state.original) setPhoto(state.original, false); });

  /* pins */
  $('#photoImg').addEventListener('click', function (e) {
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
    return a;
  }
  function refreshPromptAndBrief(force) {
    var p = Core.buildPrompt(answersForPrompt());
    if (force || !state.promptEdited) { $('#promptEn').value = p.en; $('#promptZh').value = p.zh; }
    $('#briefBox').textContent = Core.buildBrief(state.answers, briefLang());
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
    var count = +$('#variantSelect').value || 1;
    var est = Core.estimateCost(slot.provider, count);
    state.pendingGen = { prompt: prompt, order: order, count: count, isRefine: isRefine };
    $('#confirmImg').src = state.baseImage;
    $('#confirmProvider').textContent = PROVIDER_NAMES[slot.provider];
    $('#confirmModel').textContent = slot.model || '—';
    $('#confirmCost').textContent = est.usd === null ? t('variesCost')
      : (est.usd === 0 ? t('freeAllowance') : 'US$' + est.usd.toFixed(3) + ' · ' + t('estCostNote'));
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
      return prep.then(function (img) {
        var req = { prompt: job.prompt, imageDataUrl: img, count: job.count,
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
      answers: state.answers, pins: state.pins,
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
    $('#briefBox').textContent = Core.buildBrief(state.answers, briefLang());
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
    catch (e) { toast(t('err_unknown')); }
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

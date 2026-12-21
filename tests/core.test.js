'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Core = require('../js/core.js');
const I18N = require('../js/i18n.js');

test('prompt includes HK context, keep/remove, rental no-drill', () => {
  const p = Core.buildPrompt({ housing: 'public', room: 'livingdining', area: 320, style: 'muji',
    needs: ['storage', 'wfh', 'wheelchair'], tenure: 'rent', keep: '藤椅', remove: '舊梳化', budget: 'low' });
  assert.match(p.en, /public rental housing/);
  assert.match(p.en, /320 sq ft/);
  assert.match(p.en, /1500mm turning circle/);
  assert.match(p.en, /no drilling/);
  assert.match(p.en, /藤椅/);
  assert.match(p.en, /Keep the original room layout/);
  assert.match(p.zh, /公屋/);
  assert.match(p.zh, /免鑽牆/);
});

test('refine prompt keeps everything else', () => {
  const r = Core.buildRefinePrompt('base', 'remove the chair');
  assert.match(r, /remove the chair/);
  assert.match(r, /exactly the same/);
  assert.strictEqual(Core.buildRefinePrompt('base', '  '), 'base');
});

test('brief has shopping, works, safety in all languages', () => {
  for (const lang of ['hant', 'hans', 'en']) {
    const b = Core.buildBrief({ housing: 'hos', room: 'living', area: 450, style: 'scandi',
      needs: ['elderly', 'pet'], tenure: 'own' }, lang);
    assert.match(b, /- \[ \]/);
    assert.ok(b.length > 300);
  }
  assert.match(Core.buildBrief({ needs: ['elderly'] }, 'hant'), /扶手/);
  assert.match(Core.buildBrief({ needs: ['elderly'] }, 'en'), /Grab rails/);
});

test('export sanitiser strips keys recursively', () => {
  const dirty = { name: 'x', apiKey: 'sk-secret', slots: [{ key: 'k' }],
    nested: { token: 't', password: 'p', keep: 'yes', deep: { authorization: 'Bearer x', ok: 1 } },
    results: [{ image: 'data:,', secret: 's' }] };
  const clean = Core.sanitiseForExport(dirty);
  const text = JSON.stringify(clean);
  assert.ok(!/sk-secret|Bearer/.test(text));
  assert.strictEqual(clean.nested.keep, 'yes');
  assert.strictEqual(clean.nested.deep.ok, 1);
  assert.strictEqual(clean.slots, undefined);
});

test('error classification', () => {
  assert.strictEqual(Core.classifyError(401, ''), 'auth');
  assert.strictEqual(Core.classifyError(429, ''), 'rate');
  assert.strictEqual(Core.classifyError(400, 'safety policy blocked'), 'policy');
  assert.strictEqual(Core.classifyError(402, ''), 'quota');
  assert.strictEqual(Core.classifyError(500, ''), 'server');
  assert.strictEqual(Core.classifyError(0, ''), 'network');
});

test('cost estimates honest about free routes', () => {
  assert.strictEqual(Core.estimateCost('cloudflare', 3).usd, 0);
  assert.strictEqual(Core.estimateCost('comfyui', 3).usd, 0);
  assert.strictEqual(Core.estimateCost('proxy', 1).usd, null);
  assert.ok(Core.estimateCost('gemini', 2).usd > 0);
});

test('palette extraction', () => {
  const px = new Uint8ClampedArray(80 * 80 * 4);
  for (let i = 0; i < px.length; i += 4) { px[i] = 200; px[i + 1] = 100; px[i + 2] = 50; px[i + 3] = 255; }
  const pal = Core.extractPalette(px, 6);
  assert.strictEqual(pal[0], '#C86432');
});

test('key masking and provider guess', () => {
  assert.strictEqual(Core.maskKey('sk-1234567890abcd'), 'sk-1••••abcd');
  assert.strictEqual(Core.guessProvider('sk-or-v1-xyz'), 'openrouter');
  assert.strictEqual(Core.guessProvider('sk-xyz'), 'openai');
  assert.strictEqual(Core.guessProvider('AIzaSyxyz'), 'gemini');
  assert.strictEqual(Core.guessProvider('whatever'), null);
});

test('i18n triples complete, no partial translation', () => {
  const keys = Object.keys(I18N.T);
  assert.ok(keys.length > 150, 'expected >150 keys, got ' + keys.length);
  for (const k of keys) {
    assert.strictEqual(I18N.T[k].length, 3, k + ' must have 3 languages');
    for (const v of I18N.T[k]) assert.ok(typeof v === 'string' && v.trim().length > 0, k + ' empty');
  }
  for (const lang of I18N.LANGS) {
    assert.strictEqual(Object.keys(I18N.dicts[lang]).length, keys.length);
  }
});

test('every style/need/housing/room has i18n label', () => {
  for (const s of Core.STYLES) assert.ok(I18N.T['style_' + s.id], s.id);
  for (const n of Object.keys(Core.NEEDS)) assert.ok(I18N.T['need_' + n], n);
  for (const h of Object.keys(Core.HOUSING)) assert.ok(I18N.T['housing_' + h], h);
  for (const r of Object.keys(Core.ROOMS)) assert.ok(I18N.T['room_' + r], r);
  for (const p of ['gemini', 'openai', 'openrouter', 'cloudflare', 'comfyui', 'proxy']) {
    assert.ok(I18N.T['freeNote_' + p] && I18N.T['guide_' + p], p);
  }
});

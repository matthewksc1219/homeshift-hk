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

test('v1.1 unit conversions and plan presets', () => {
  assert.strictEqual(Core.cmToFeet(304.8), 10);
  assert.deepStrictEqual(Core.areaConversions(420, 320), { cm2: 134400, m2: 13.44, sqft: 145 });
  assert.strictEqual(Core.PLAN_PRESETS.length, 4);
  for (const preset of Core.PLAN_PRESETS) {
    const plan = Core.defaultPlan(preset.id);
    assert.ok(plan.items.length >= 3, preset.id);
    assert.ok(plan.openings.some(o => o.type === 'door'), preset.id + ' door');
    assert.ok(plan.openings.some(o => o.type === 'window'), preset.id + ' window');
    assert.deepStrictEqual(Core.planMetrics(plan).overlaps, [], preset.id + ' starter overlap');
    assert.deepStrictEqual(Core.planMetrics(plan).outOfBounds, [], preset.id + ' starter bounds');
  }
});

test('v1.1 furniture library completeness', () => {
  assert.ok(Core.FURNITURE_LIBRARY.length >= 14);
  const ids = new Set();
  for (const f of Core.FURNITURE_LIBRARY) {
    assert.ok(!ids.has(f.id), 'duplicate ' + f.id); ids.add(f.id);
    assert.ok(Core.FURNITURE_CATEGORIES.includes(f.category), f.id);
    assert.ok(f.w > 0 && f.d > 0 && f.h > 0, f.id + ' dims');
    for (const lang of ['hant', 'hans', 'en']) {
      assert.ok(f.name[lang].trim(), f.id + ' name ' + lang);
      assert.ok(f.note[lang].trim(), f.id + ' note ' + lang);
    }
  }
  for (const id of ['sofa2','sofa3','singlebed','doublebed','bunkbed','wardrobe','shoecabinet',
    'tvcabinet','diningtable','desk','officechair','coffeetable','storagecabinet','washer','fridge','cot']) {
    assert.ok(Core.furnitureById(id), id);
  }
});

test('v1.1 plan metrics: overlap, bounds, footprint, blocked door, turning', () => {
  const plan = { preset: 'custom', roomW: 400, roomD: 300,
    openings: [{ id: 'd1', type: 'door', wall: 'bottom', pos: 20, width: 90 }],
    items: [
      Core.createPlanItem('sofa2', 0, 0, { id: 'a' }),
      Core.createPlanItem('coffeetable', 50, 30, { id: 'b' }),
      Core.createPlanItem('wardrobe', 350, 220, { id: 'c' })
    ] };
  const m = Core.planMetrics(plan);
  assert.strictEqual(m.overlaps.length, 1);
  assert.ok(m.outOfBounds.includes('c'));
  assert.ok(m.blockedDoors.some(d => d.opening === 'd1' && d.items.includes('c')) === false);
  assert.ok(m.footprintPercent > 0 && m.freeAreaM2 < m.roomAreaM2);
  const empty = Core.planMetrics({ roomW: 400, roomD: 300, openings: [], items: [] });
  assert.strictEqual(empty.wheelchairTurningSpace, true);
  assert.strictEqual(empty.footprintPercent, 0);
  const blocked = Core.planMetrics({ roomW: 300, roomD: 300,
    openings: [{ id: 'd', type: 'door', wall: 'bottom', pos: 20, width: 90 }],
    items: [Core.createPlanItem('shoecabinet', 25, 240, { id: 'shoe' })] });
  assert.strictEqual(blocked.blockedDoors.length, 1);
});

test('v1.1 plan summary feeds prompt and brief in both languages', () => {
  const plan = Core.defaultPlan('bedroom');
  const summaryEn = Core.planSummary(plan, 'en');
  assert.match(summaryEn, /340×300cm/);
  assert.match(summaryEn, /Double bed/);
  assert.match(summaryEn, /not an architectural drawing/);
  const p = Core.buildPrompt({ housing: 'public', room: 'bedroom', style: 'muji', plan, mask: true });
  assert.match(p.en, /2D floor-plan sketch/);
  assert.match(p.en, /masked area/);
  assert.match(p.zh, /平面草圖/);
  assert.match(p.zh, /遮罩標示位置/);
  const brief = Core.buildBrief({ housing: 'public', room: 'bedroom', style: 'muji', needs: [], plan }, 'hant');
  assert.match(brief, /2D 平面草圖摘要/);
  assert.match(brief, /雙人床（4呎半） 140×190×45cm/);
  assert.match(brief, /自行格價/);
  assert.ok(!/HK\$|US\$/.test(brief.split('購物清單')[1].split('施工')[0]), 'no invented prices');
});

test('v1.1 project migration keeps v1.0 projects working', () => {
  const old = { app: 'homeshift-hk', version: '1.0.0', name: 'old',
    answers: { room: 'bedroom' }, pins: [{ x: 1, y: 2, note: 'x' }], results: [] };
  const migrated = Core.migrateProject(old);
  assert.strictEqual(migrated.plan.preset, 'bedroom');
  assert.ok(migrated.plan.items.length > 0);
  assert.deepStrictEqual(migrated.mask, { dataUrl: '', width: 0, height: 0, hasMask: false });
  assert.strictEqual(old.plan, undefined, 'migration must not mutate the imported object');
  const roundTrip = Core.migrateProject(JSON.parse(JSON.stringify(
    Object.assign({}, migrated, { mask: { dataUrl: 'data:image/png;base64,AAA', width: 10, height: 10, hasMask: true } }))));
  assert.strictEqual(roundTrip.mask.hasMask, true);
  assert.strictEqual(roundTrip.plan.roomW, migrated.plan.roomW);
  const clean = Core.sanitiseForExport(Object.assign({}, migrated, { apiKey: 'secret' }));
  assert.ok(clean.plan && !JSON.stringify(clean).includes('secret'));
});

test('v1.1 mask instruction is idempotent and trilingual', () => {
  const once = Core.withMaskInstruction('Edit this room.', 'en');
  assert.match(once, /masked area/);
  assert.strictEqual(Core.withMaskInstruction(once, 'en'), once);
  assert.match(Core.withMaskInstruction('改呢間房。', 'hant'), /只改遮罩標示位置/);
  assert.match(Core.withMaskInstruction('改这间房。', 'hans'), /只改遮罩标示位置/);
});

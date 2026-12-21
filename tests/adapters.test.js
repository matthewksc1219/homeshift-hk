'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Ad = require('../js/adapters.js');

const IMG = 'data:image/png;base64,iVBORw0KGgo=';
const slot = (provider, extra) => Object.assign(
  { provider, key: 'TESTKEY-not-real', model: '', endpoint: '', accountId: 'acct123' }, extra || {});
const req = { prompt: 'make it muji', imageDataUrl: IMG, count: 2, seed: 42, aspect: '4:3' };

function mockFetch(handler) {
  const calls = [];
  const fn = (url, opts) => { calls.push({ url, opts }); return Promise.resolve(handler(url, opts)); };
  fn.calls = calls;
  return fn;
}
const jsonRes = (obj, ok = true, status = 200) => ({
  ok, status, text: () => Promise.resolve(JSON.stringify(obj)), json: () => Promise.resolve(obj)
});

test('gemini request shape (Interactions API)', () => {
  const built = Ad.buildGemini(slot('gemini'), req);
  assert.strictEqual(built.url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
  assert.strictEqual(built.options.headers['x-goog-api-key'], 'TESTKEY-not-real');
  const body = JSON.parse(built.options.body);
  assert.strictEqual(body.model, 'gemini-nano-banana-2.1');
  assert.strictEqual(body.input[0].type, 'text');
  assert.strictEqual(body.input[1].type, 'image');
  assert.strictEqual(body.input[1].mime_type, 'image/png');
});

test('gemini parse: output_image and candidates fallback', () => {
  assert.deepStrictEqual(
    Ad.parseGemini({ output_image: { data: 'AAA', mime_type: 'image/png' } }),
    ['data:image/png;base64,AAA']);
  assert.deepStrictEqual(
    Ad.parseGemini({ candidates: [{ content: { parts: [{ inlineData: { data: 'BBB', mimeType: 'image/jpeg' } }] } }] }),
    ['data:image/jpeg;base64,BBB']);
});

test('openai request is multipart with n and model', () => {
  const built = Ad.buildOpenAI(slot('openai'), req);
  assert.strictEqual(built.url, 'https://api.openai.com/v1/images/edits');
  assert.strictEqual(built.options.headers.Authorization, 'Bearer TESTKEY-not-real');
  assert.strictEqual(built.options.body.get('model'), 'gpt-image-1.5');
  assert.strictEqual(built.options.body.get('n'), '2');
  assert.ok(built.options.body.get('image'));
  assert.deepStrictEqual(Ad.parseOpenAI({ data: [{ b64_json: 'CCC' }] }), ['data:image/png;base64,CCC']);
});

test('openrouter request has modalities and image_url', () => {
  const built = Ad.buildOpenRouter(slot('openrouter'), req);
  const body = JSON.parse(built.options.body);
  assert.deepStrictEqual(body.modalities, ['image', 'text']);
  assert.strictEqual(body.messages[0].content[1].image_url.url, IMG);
  assert.strictEqual(body.image_config.aspect_ratio, '4:3');
  assert.strictEqual(body.seed, 42);
  assert.deepStrictEqual(
    Ad.parseOpenRouter({ choices: [{ message: { images: [{ image_url: { url: 'data:image/png;base64,DDD' } }] } }] }),
    ['data:image/png;base64,DDD']);
});

test('cloudflare request targets account + flux model, multipart input_image_0', () => {
  const built = Ad.buildCloudflare(slot('cloudflare'), req);
  assert.match(built.url, /accounts\/acct123\/ai\/run\/@cf\/black-forest-labs\/flux-2-klein-4b$/);
  assert.ok(built.options.body.get('input_image_0'));
  assert.deepStrictEqual(Ad.parseCloudflare({ result: { image: 'EEE' } }), ['data:image/png;base64,EEE']);
});

test('proxy request follows documented contract', () => {
  const built = Ad.buildProxy(slot('proxy', { endpoint: 'https://proxy.example/gen' }), req);
  const body = JSON.parse(built.options.body);
  assert.strictEqual(body.image_data_url, IMG);
  assert.strictEqual(body.prompt, 'make it muji');
  assert.deepStrictEqual(Ad.parseProxy({ images: ['data:,x'] }), ['data:,x']);
});

test('runGeneration with mock fetch returns images, key only in header', async () => {
  const f = mockFetch(() => jsonRes({ output_image: { data: 'AAA', mime_type: 'image/png' } }));
  const r = await Ad.runGeneration(slot('gemini'), req, f);
  assert.strictEqual(r.images.length, 1);
  assert.ok(!f.calls[0].url.includes('TESTKEY'), 'key must not be in URL');
});

test('runGeneration error codes: auth, quota, policy, cors', async () => {
  await assert.rejects(
    Ad.runGeneration(slot('openai'), req, mockFetch(() => jsonRes({ error: { message: 'invalid api key' } }, false, 401))),
    e => e.code === 'auth');
  await assert.rejects(
    Ad.runGeneration(slot('cloudflare'), req, mockFetch(() => jsonRes({ errors: [{ message: 'used up your daily free allocation' }] }, false, 429))),
    e => ['quota', 'rate'].includes(e.code));
  await assert.rejects(
    Ad.runGeneration(slot('gemini'), req, mockFetch(() => jsonRes({ error: { message: 'blocked by safety policy' } }, false, 400))),
    e => e.code === 'policy');
  await assert.rejects(
    Ad.runGeneration(slot('openrouter'), req, () => Promise.reject(new TypeError('Failed to fetch'))),
    e => e.code === 'corsOrNetwork');
  await assert.rejects(
    Ad.runGeneration(slot('gemini'), req, mockFetch(() => jsonRes({}))),
    e => e.code === 'empty');
});

test('comfyui workflow placeholder filling', () => {
  const wf = { 3: { inputs: { text: '{{PROMPT}}', seed: '{{SEED}}' } },
               10: { inputs: { image: '{{IMAGE}}' } } };
  const filled = Ad.fillWorkflow(wf, { prompt: 'warm "muji" room', imageName: 'room.png', seed: 7 });
  assert.strictEqual(filled[3].inputs.text, 'warm "muji" room');
  assert.strictEqual(filled[3].inputs.seed, 7);
  assert.strictEqual(filled[10].inputs.image, 'room.png');
});

test('comfyui full flow with mock fetch', async () => {
  const wf = { 3: { inputs: { text: '{{PROMPT}}' } }, 10: { inputs: { image: '{{IMAGE}}' } } };
  const f = mockFetch((url) => {
    if (url.endsWith('/upload/image')) return jsonRes({ name: 'room.png' });
    if (url.endsWith('/prompt')) return jsonRes({ prompt_id: 'abc' });
    if (url.includes('/history/')) return jsonRes({ abc: { outputs: { 9: { images: [{ filename: 'out.png', subfolder: '', type: 'output' }] } } } });
    if (url.includes('/view')) return { ok: true, status: 200, blob: () => Promise.resolve(new Blob(['x'], { type: 'image/png' })) };
    throw new Error('unexpected ' + url);
  });
  global.FileReader = class {
    readAsDataURL() { this.result = 'data:image/png;base64,eA=='; setTimeout(() => this.onload(), 0); }
  };
  const r = await Ad.runGeneration(
    slot('comfyui', { endpoint: 'http://127.0.0.1:8188', workflow: wf, key: '' }), req, f);
  assert.strictEqual(r.images[0], 'data:image/png;base64,eA==');
  assert.strictEqual(f.calls.length, 4);
});

test('testConnection endpoints per provider', async () => {
  for (const p of ['gemini', 'openai', 'openrouter', 'cloudflare', 'comfyui', 'proxy']) {
    const f = mockFetch(() => jsonRes({ ok: true }));
    const r = await Ad.testConnection(slot(p, { endpoint: 'https://proxy.example' }), f);
    assert.strictEqual(r.ok, true, p);
    assert.ok(!f.calls[0].url.includes('TESTKEY'), p + ' key not in URL');
  }
});

test('v1.1 openai mask multipart uses mask file field', () => {
  const mask = 'data:image/png;base64,iVBORw0KGgo=';
  const built = Ad.buildOpenAI(slot('openai'), Object.assign({}, req, { maskDataUrl: mask }));
  const maskPart = built.options.body.get('mask');
  assert.ok(maskPart, 'mask part present');
  assert.strictEqual(maskPart.type, 'image/png');
  assert.ok(built.options.body.get('image'));
  const noMask = Ad.buildOpenAI(slot('openai'), req);
  assert.strictEqual(noMask.options.body.get('mask'), null);
  assert.strictEqual(Ad.PROVIDERS.openai.maskSupport, 'native');
  assert.strictEqual(Ad.PROVIDERS.gemini.maskSupport, 'prompt-only');
});

test('v1.1 proxy contract carries mask_data_url', () => {
  const mask = 'data:image/png;base64,iVBORw0KGgo=';
  const built = Ad.buildProxy(slot('proxy', { endpoint: 'https://proxy.example/gen' }),
    Object.assign({}, req, { maskDataUrl: mask }));
  assert.strictEqual(JSON.parse(built.options.body).mask_data_url, mask);
  const noMask = Ad.buildProxy(slot('proxy', { endpoint: 'https://proxy.example/gen' }), req);
  assert.strictEqual(JSON.parse(noMask.options.body).mask_data_url, null);
  assert.strictEqual(Ad.PROVIDERS.proxy.maskSupport, 'proxy');
});

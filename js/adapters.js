/* HomeShift HK provider adapters.
   Every adapter talks DIRECTLY from the user's browser to the provider the
   user chose, with the user's own key. There is no HomeShift backend.
   Request builders + response parsers are pure and unit-tested with mock fetch.
   Provider facts checked against official docs on 2026-12-21:
   - Gemini: POST generativelanguage.googleapis.com/v1beta/interactions
     (x-goog-api-key header, Api-Revision 2026-05-20). Image models have
     NO free API tier; paid per image. Default model gemini-nano-banana-2.1.
   - OpenAI: POST api.openai.com/v1/images/edits (multipart). Paid only.
     Default model gpt-image-1.5 (gpt-image-1 shut down 2026-10-23).
   - OpenRouter: POST openrouter.ai/api/v1/chat/completions with
     modalities ["image","text"]; image returned in message.images[].
   - Cloudflare Workers AI: POST api.cloudflare.com/client/v4/accounts/{id}/ai/run/{model}
     10,000 free Neurons/day; FLUX.2 klein input images must be <512x512.
     Browser-direct CORS is NOT officially documented -> experimental.
   - ComfyUI: local server /upload/image + /prompt + /history + /view.
     Needs --enable-cors-header for browser calls. No login: never expose.
   - Proxy (fal / Replicate etc.): user deploys their own proxy; see
     docs/proxy-contract.md. The key passes through that proxy only. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HSAdapters = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PROVIDERS = {
    gemini: {
      id: 'gemini', maskSupport: 'prompt-only', direct: true, needsKey: true,
      defaultModel: 'gemini-nano-banana-2.1',
      models: ['gemini-nano-banana-2.1', 'gemini-nano-banana-3', 'gemini-3.1-flash-lite-image', 'gemini-3.1-flash-image', 'gemini-3-pro-image', 'gemini-2.5-flash-image'],
      keyUrl: 'https://aistudio.google.com/apikey',
      docsUrl: 'https://ai.google.dev/gemini-api/docs/image-generation',
      pricingUrl: 'https://ai.google.dev/gemini-api/docs/pricing'
    },
    openai: {
      id: 'openai', maskSupport: 'native', direct: true, needsKey: true,
      defaultModel: 'gpt-image-1.5',
      models: ['gpt-image-1.5', 'gpt-image-1-mini', 'gpt-image-2.5-sunburst', 'gpt-image-2.5-flare', 'chatgpt-image-latest'],
      keyUrl: 'https://platform.openai.com/api-keys',
      docsUrl: 'https://developers.openai.com/api/docs/guides/image-generation',
      pricingUrl: 'https://platform.openai.com/docs/pricing'
    },
    openrouter: {
      id: 'openrouter', maskSupport: 'prompt-only', direct: true, needsKey: true,
      defaultModel: 'google/gemini-2.5-flash-image',
      models: ['google/gemini-2.5-flash-image', 'google/gemini-3.1-flash-image-preview', 'google/gemini-3-pro-image-preview', 'openai/gpt-5-image-mini', 'openai/gpt-5-image'],
      keyUrl: 'https://openrouter.ai/keys',
      docsUrl: 'https://openrouter.ai/docs/guides/overview/multimodal/image-generation',
      pricingUrl: 'https://openrouter.ai/models'
    },
    cloudflare: {
      id: 'cloudflare', maskSupport: 'prompt-only', direct: false, experimental: true, needsKey: true, needsAccount: true,
      defaultModel: '@cf/black-forest-labs/flux-2-klein-4b',
      models: ['@cf/black-forest-labs/flux-2-klein-4b', '@cf/black-forest-labs/flux-2-klein-9b', '@cf/black-forest-labs/flux-2-dev'],
      keyUrl: 'https://dash.cloudflare.com/',
      docsUrl: 'https://developers.cloudflare.com/workers-ai/',
      pricingUrl: 'https://developers.cloudflare.com/workers-ai/platform/pricing/'
    },
    comfyui: {
      id: 'comfyui', maskSupport: 'prompt-only', direct: true, local: true, needsKey: false, needsEndpoint: true,
      defaultModel: '', models: [],
      keyUrl: 'https://docs.comfy.org/',
      docsUrl: 'https://docs.comfy.org/',
      pricingUrl: ''
    },
    proxy: {
      id: 'proxy', maskSupport: 'proxy', direct: false, needsKey: true, needsEndpoint: true,
      defaultModel: '', models: [],
      keyUrl: 'https://fal.ai/dashboard/keys',
      docsUrl: 'https://docs.fal.ai/',
      pricingUrl: 'https://fal.ai/pricing'
    }
  };

  function splitDataUrl(dataUrl) {
    var m = /^data:([^;]+);base64,(.*)$/.exec(dataUrl || '');
    if (!m) return { mime: 'image/png', base64: '' };
    return { mime: m[1], base64: m[2] };
  }
  function dataUrlToBlob(dataUrl) {
    var p = splitDataUrl(dataUrl);
    var bin = atob(p.base64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: p.mime });
  }

  /* ---- Request builders (pure) ---- */
  function buildGemini(slot, req) {
    var img = splitDataUrl(req.imageDataUrl);
    return {
      url: 'https://generativelanguage.googleapis.com/v1beta/interactions',
      options: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': slot.key, 'Api-Revision': '2026-05-20' },
        body: JSON.stringify({
          model: slot.model || PROVIDERS.gemini.defaultModel,
          input: [
            { type: 'text', text: req.prompt },
            { type: 'image', mime_type: img.mime, data: img.base64 }
          ]
        })
      }
    };
  }
  function buildOpenAI(slot, req) {
    var form = new FormData();
    form.append('model', slot.model || PROVIDERS.openai.defaultModel);
    form.append('prompt', req.prompt);
    form.append('image', dataUrlToBlob(req.imageDataUrl), 'room.png');
    /* OpenAI mask convention: transparent pixels mark the edit area,
       opaque pixels are preserved. Caller supplies a same-size PNG. */
    if (req.maskDataUrl) form.append('mask', dataUrlToBlob(req.maskDataUrl), 'mask.png');
    form.append('n', String(Math.min(4, Math.max(1, req.count || 1))));
    if (req.size) form.append('size', req.size);
    if (req.quality) form.append('quality', req.quality);
    form.append('output_format', 'png');
    return {
      url: 'https://api.openai.com/v1/images/edits',
      options: { method: 'POST', headers: { Authorization: 'Bearer ' + slot.key }, body: form }
    };
  }
  function buildOpenRouter(slot, req) {
    var body = {
      model: slot.model || PROVIDERS.openrouter.defaultModel,
      modalities: ['image', 'text'],
      messages: [{ role: 'user', content: [
        { type: 'text', text: req.prompt },
        { type: 'image_url', image_url: { url: req.imageDataUrl } }
      ] }]
    };
    if (req.aspect) body.image_config = { aspect_ratio: req.aspect };
    if (typeof req.seed === 'number') body.seed = req.seed;
    return {
      url: 'https://openrouter.ai/api/v1/chat/completions',
      options: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + slot.key },
        body: JSON.stringify(body)
      }
    };
  }
  function buildCloudflare(slot, req) {
    /* Caller must downscale input to <512x512 for FLUX.2 models. */
    var form = new FormData();
    form.append('prompt', req.prompt);
    form.append('input_image_0', dataUrlToBlob(req.imageDataUrl), 'room.png');
    form.append('width', String(req.width || 1024));
    form.append('height', String(req.height || 1024));
    if (typeof req.seed === 'number') form.append('seed', String(req.seed));
    var model = slot.model || PROVIDERS.cloudflare.defaultModel;
    return {
      url: 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(slot.accountId || '') + '/ai/run/' + model,
      options: { method: 'POST', headers: { Authorization: 'Bearer ' + slot.key }, body: form }
    };
  }
  function buildProxy(slot, req) {
    return {
      url: slot.endpoint,
      options: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + slot.key },
        body: JSON.stringify({
          provider: slot.proxyProvider || 'fal',
          model: slot.model || '',
          prompt: req.prompt,
          image_data_url: req.imageDataUrl,
          mask_data_url: req.maskDataUrl || null,
          count: req.count || 1,
          seed: typeof req.seed === 'number' ? req.seed : null,
          aspect: req.aspect || null
        })
      }
    };
  }
  var BUILDERS = { gemini: buildGemini, openai: buildOpenAI, openrouter: buildOpenRouter, cloudflare: buildCloudflare, proxy: buildProxy };

  /* ---- Response parsers (pure) -> array of data URLs ---- */
  function parseGemini(json) {
    var out = [];
    if (json && json.output_image && json.output_image.data) {
      out.push('data:' + (json.output_image.mime_type || 'image/png') + ';base64,' + json.output_image.data);
    }
    var steps = (json && (json.steps || json.outputs)) || [];
    steps.forEach(function (s) {
      var parts = s.content || s.parts || [];
      parts.forEach(function (p) {
        if (p.type === 'image' && p.data) out.push('data:' + (p.mime_type || 'image/png') + ';base64,' + p.data);
        if (p.inlineData && p.inlineData.data) out.push('data:' + (p.inlineData.mimeType || 'image/png') + ';base64,' + p.inlineData.data);
      });
    });
    var cands = (json && json.candidates) || [];
    cands.forEach(function (c) {
      ((c.content && c.content.parts) || []).forEach(function (p) {
        if (p.inlineData && p.inlineData.data) out.push('data:' + (p.inlineData.mimeType || 'image/png') + ';base64,' + p.inlineData.data);
      });
    });
    return out;
  }
  function parseOpenAI(json) {
    return ((json && json.data) || []).filter(function (d) { return d.b64_json; })
      .map(function (d) { return 'data:image/png;base64,' + d.b64_json; });
  }
  function parseOpenRouter(json) {
    var msg = json && json.choices && json.choices[0] && json.choices[0].message;
    return ((msg && msg.images) || []).map(function (im) { return im.image_url && im.image_url.url; }).filter(Boolean);
  }
  function parseCloudflare(json) {
    var img = json && json.result && json.result.image;
    return img ? ['data:image/png;base64,' + img] : [];
  }
  function parseProxy(json) {
    if (!json) return [];
    if (Array.isArray(json.images)) return json.images.filter(Boolean);
    if (json.image) return [json.image];
    if (Array.isArray(json.data)) return json.data.map(function (d) { return d.b64_json ? 'data:image/png;base64,' + d.b64_json : d.url; }).filter(Boolean);
    return [];
  }
  var PARSERS = { gemini: parseGemini, openai: parseOpenAI, openrouter: parseOpenRouter, cloudflare: parseCloudflare, proxy: parseProxy };

  function ProviderError(code, status, detail) {
    var e = new Error(code); e.code = code; e.status = status || 0; e.detail = (detail || '').slice(0, 300); return e;
  }

  /* Run one generation. fetchImpl injectable for tests. Never logs keys. */
  function runGeneration(slot, req, fetchImpl) {
    var f = fetchImpl || (typeof fetch !== 'undefined' ? fetch : null);
    if (!f) return Promise.reject(ProviderError('network', 0, 'no fetch'));
    if (slot.provider === 'comfyui') return runComfy(slot, req, f);
    var built = BUILDERS[slot.provider](slot, req);
    return f(built.url, built.options).then(function (res) {
      return res.text().then(function (text) {
        var json = null; try { json = JSON.parse(text); } catch (e) { /* keep null */ }
        if (!res.ok) {
          var msg = (json && json.error && (json.error.message || json.error)) || text || '';
          throw ProviderError(classify(res.status, String(msg)), res.status, String(msg));
        }
        var images = PARSERS[slot.provider](json);
        if (!images.length) throw ProviderError('empty', res.status, 'no image in response');
        return { images: images, provider: slot.provider, model: slot.model || '' };
      });
    }).catch(function (err) {
      if (err && err.code) throw err;
      /* fetch TypeError usually = CORS block or offline; cannot distinguish. */
      throw ProviderError('corsOrNetwork', 0, String(err && err.message || err));
    });
  }

  function classify(status, text) {
    var t = (text || '').toLowerCase();
    if (status === 401 || (status === 403 && /key|auth|invalid|permission/.test(t))) return 'auth';
    if (status === 402 || /insufficient|quota|billing|credit|balance|free allocation|used up/.test(t)) return 'quota';
    if (status === 429) return 'rate';
    if (/safety|policy|blocked|moderation|prohibited/.test(t)) return 'policy';
    if (status === 400 || status === 404 || status === 422) return 'badrequest';
    if (status >= 500) return 'server';
    return 'unknown';
  }

  /* ComfyUI: upload -> substitute placeholders -> queue -> poll -> view.
     Workflow JSON must contain {{PROMPT}}, {{IMAGE}} and optionally {{SEED}}. */
  function fillWorkflow(workflow, values) {
    var text = JSON.stringify(workflow);
    text = text.split('{{PROMPT}}').join(JSON.stringify(values.prompt).slice(1, -1));
    text = text.split('{{IMAGE}}').join(values.imageName || '');
    text = text.split('"{{SEED}}"').join(String(values.seed || 0));
    text = text.split('{{SEED}}').join(String(values.seed || 0));
    return JSON.parse(text);
  }
  function runComfy(slot, req, f) {
    var base = (slot.endpoint || 'http://127.0.0.1:8188').replace(/\/$/, '');
    if (!slot.workflow) return Promise.reject(ProviderError('badrequest', 0, 'no workflow'));
    var form = new FormData();
    form.append('image', dataUrlToBlob(req.imageDataUrl), 'homeshift-room.png');
    form.append('overwrite', 'true');
    return f(base + '/upload/image', { method: 'POST', body: form })
      .then(function (r) { if (!r.ok) throw ProviderError(classify(r.status, ''), r.status, 'upload'); return r.json(); })
      .then(function (up) {
        var graph = fillWorkflow(slot.workflow, { prompt: req.prompt, imageName: up.name, seed: req.seed });
        return f(base + '/prompt', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: graph, client_id: 'homeshift-hk' })
        });
      })
      .then(function (r) { if (!r.ok) throw ProviderError(classify(r.status, ''), r.status, 'queue'); return r.json(); })
      .then(function (queued) {
        var id = queued.prompt_id;
        var tries = 0;
        function poll() {
          tries++;
          return f(base + '/history/' + id).then(function (r) { return r.json(); }).then(function (hist) {
            var entry = hist && hist[id];
            if (entry && entry.outputs) {
              var files = [];
              Object.keys(entry.outputs).forEach(function (k) {
                (entry.outputs[k].images || []).forEach(function (im) { files.push(im); });
              });
              if (files.length) {
                return Promise.all(files.map(function (im) {
                  var q = '?filename=' + encodeURIComponent(im.filename) + '&subfolder=' + encodeURIComponent(im.subfolder || '') + '&type=' + encodeURIComponent(im.type || 'output');
                  return f(base + '/view' + q).then(function (r) { return r.blob(); }).then(blobToDataUrl);
                })).then(function (images) { return { images: images, provider: 'comfyui', model: 'local workflow' }; });
              }
            }
            if (tries > 120) throw ProviderError('server', 0, 'timeout');
            return new Promise(function (res) { setTimeout(res, 2000); }).then(poll);
          });
        }
        return poll();
      })
      .catch(function (err) {
        if (err && err.code) throw err;
        throw ProviderError('corsOrNetwork', 0, String(err && err.message || err));
      });
  }
  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }

  /* Lightweight connection test: list models / queue status. No image cost
     for gemini/openai/openrouter/comfyui; cloudflare uses token verify. */
  function testConnection(slot, fetchImpl) {
    var f = fetchImpl || fetch;
    var url, opts = { headers: {} };
    if (slot.provider === 'gemini') { url = 'https://generativelanguage.googleapis.com/v1beta/models'; opts.headers['x-goog-api-key'] = slot.key; }
    else if (slot.provider === 'openai') { url = 'https://api.openai.com/v1/models'; opts.headers.Authorization = 'Bearer ' + slot.key; }
    else if (slot.provider === 'openrouter') { url = 'https://openrouter.ai/api/v1/auth/key'; opts.headers.Authorization = 'Bearer ' + slot.key; }
    else if (slot.provider === 'cloudflare') { url = 'https://api.cloudflare.com/client/v4/user/tokens/verify'; opts.headers.Authorization = 'Bearer ' + slot.key; }
    else if (slot.provider === 'comfyui') { url = (slot.endpoint || 'http://127.0.0.1:8188').replace(/\/$/, '') + '/queue'; }
    else if (slot.provider === 'proxy') { url = slot.endpoint; opts.method = 'GET'; opts.headers.Authorization = 'Bearer ' + slot.key; }
    else return Promise.reject(ProviderError('badrequest', 0, 'unknown provider'));
    return f(url, opts).then(function (res) {
      if (res.ok) return { ok: true, status: res.status };
      return res.text().then(function (t) { throw ProviderError(classify(res.status, t), res.status, t); });
    }).catch(function (err) {
      if (err && err.code) throw err;
      throw ProviderError('corsOrNetwork', 0, String(err && err.message || err));
    });
  }

  return {
    PROVIDERS: PROVIDERS, BUILDERS: BUILDERS, PARSERS: PARSERS,
    buildGemini: buildGemini, buildOpenAI: buildOpenAI, buildOpenRouter: buildOpenRouter,
    buildCloudflare: buildCloudflare, buildProxy: buildProxy,
    parseGemini: parseGemini, parseOpenAI: parseOpenAI, parseOpenRouter: parseOpenRouter,
    parseCloudflare: parseCloudflare, parseProxy: parseProxy,
    runGeneration: runGeneration, testConnection: testConnection,
    fillWorkflow: fillWorkflow, classify: classify, splitDataUrl: splitDataUrl
  };
});

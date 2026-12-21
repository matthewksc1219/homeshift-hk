# 自備 Proxy 合約 Proxy Contract — fal／Replicate／Cloudflare 後備

點解要 proxy：fal、Replicate 等供應商嘅 API 唔俾瀏覽器跨域直連（CORS），
Cloudflare Workers AI 直連亦未獲官方證實。居變通無後端、唔會代你轉發，
所以要你自己部署一個細 proxy。⚠️ 你嘅 Key 會經呢個 proxy 傳送——
只用你自己控制、信得過嘅 proxy，唔好用陌生人提供嘅 endpoint。

## 合約

`POST <你的 proxy URL>`
Header：`Authorization: Bearer <你的供應商 Key>`、`Content-Type: application/json`

Request body：
```json
{
  "provider": "fal",
  "model": "fal-ai/flux-kontext/dev",
  "prompt": "Redesign this room...",
  "image_data_url": "data:image/jpeg;base64,...",
  "mask_data_url": null,
  "count": 1,
  "seed": null,
  "aspect": null
}
```

Response（200）：
```json
{ "images": ["data:image/png;base64,..."] }
```
亦接受 `{ "image": "data:..." }` 或 OpenAI 式 `{ "data": [{ "b64_json": "..." }] }`。

`mask_data_url`（v1.1 新增）：用戶塗咗局部遮罩先有值，否則 `null`。格式同 OpenAI mask 約定：
PNG、尺寸同原圖相同、**透明位置＝要編輯區域、不透明位置＝保留**。Proxy 應將遮罩轉交支援
mask／inpainting 嘅供應商；如供應商唔支援，proxy 應忽略並喺自己文件講明，唔好假裝已用遮罩。
遮罩同相片一樣屬用戶私人內容，唔好入 log。

錯誤：回非 200 狀態碼＋JSON `{"error":{"message":"..."}}`，本程式會按狀態碼翻譯成人話。
`GET <proxy URL>` 用作測試連線，回 200 即通。

Proxy 必須回 CORS header：`Access-Control-Allow-Origin: <你部署居變通嘅 origin>`
同處理 `OPTIONS` preflight（Allow-Headers: Authorization, Content-Type）。

## 範例（Cloudflare Worker，轉發去 fal）

```js
export default {
  async fetch(request) {
    const cors = {
      'Access-Control-Allow-Origin': 'https://your-homeshift-origin.example',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method === 'GET') return Response.json({ ok: true }, { headers: cors });
    const key = (request.headers.get('Authorization') || '').replace('Bearer ', '');
    const body = await request.json();
    // 按你用嘅供應商文件組裝請求；以下為示意，模型同參數以官方文件為準
    const res = await fetch('https://fal.run/' + body.model, {
      method: 'POST',
      headers: { Authorization: 'Key ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: body.prompt, image_url: body.image_data_url, mask_url: body.mask_data_url || undefined, seed: body.seed })
    });
    const data = await res.json();
    if (!res.ok) return Response.json({ error: { message: JSON.stringify(data) } }, { status: res.status, headers: cors });
    const images = (data.images || []).map(i => i.url);
    return Response.json({ images }, { headers: cors });
  }
};
```

注意：唔好喺 proxy log 入面記錄 Key 或相片；限制 Allow-Origin 唔好用 `*`；
供應商參數同回應格式以其官方文件為準（fal：https://docs.fal.ai/ ；Replicate：https://replicate.com/docs ）。

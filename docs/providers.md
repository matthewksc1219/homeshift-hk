# AI 供應商指南 Providers — 居變通 HomeShift HK

查核日期：2026-12-21，以各供應商官方文件／收費頁為準。模型同收費變得快，程式內模型 ID 可改。
原則：免費優先但誠實——唔承諾免費出圖。Key 只存用戶裝置，直連供應商，費用由用戶帳戶承擔。

## 總覽

| 供應商 | 直連方式 | 免費？ | 每張約 | 備註 |
|---|---|---|---|---|
| Cloudflare Workers AI | REST（實驗，CORS 未證實） | 每日 10,000 Neurons 免費 | 免費額度內 $0 | FLUX.2 輸入圖 <512×512 |
| ComfyUI（本機） | 本機 endpoint | 免費（自己硬件） | $0 | 要 GPU／記憶體，唔好公開端口 |
| Google Gemini | Interactions API 直連 | 圖像模型無免費層 | 約 US$0.034 起 | 要付費帳單 |
| OpenRouter | Chat completions 直連 | 按模型，唔好假設免費 | 視乎模型 | 一個 Key 多模型 |
| OpenAI | Images Edit 直連 | 無免費圖像 API | 約 US$0.02–0.19 | 視乎質素 |
| fal／Replicate（經自備 proxy） | 用戶自己 proxy | 按供應商 | 視乎模型 | Key 經用戶 proxy |

## Google Gemini
- Endpoint：`POST https://generativelanguage.googleapis.com/v1beta/interactions`
  Header：`x-goog-api-key: <KEY>`、`Api-Revision: 2026-05-20`
  Body：`{model, input:[{type:"text",text},{type:"image",mime_type,data(base64)}]}`
  回應：`output_image.data`（base64）。
- 現行圖像模型（官方文件 2026-12-21）：`gemini-nano-banana-3`（最新）、`gemini-nano-banana-2.1`（高效，本程式預設）、`gemini-3.1-flash-lite-image`（最平最快）、`gemini-3.1-flash-image`、`gemini-3-pro-image`（專業）、`gemini-2.5-flash-image`（舊版，官方建議遷移）。
- 收費：圖像模型無免費 API 層；2.1 約 US$0.0336/張（1K）、2K 約 US$0.0504；舊 2.5 約 US$0.039/張。
- 申請：https://aistudio.google.com/apikey ；文件 https://ai.google.dev/gemini-api/docs/image-generation ；收費 https://ai.google.dev/gemini-api/docs/pricing
- 生成圖含 SynthID 水印（官方說明）。

## OpenAI Images Edit
- Endpoint：`POST https://api.openai.com/v1/images/edits`（multipart：image、prompt、model、n、size、quality、output_format）
- 模型：預設 `gpt-image-1.5`；另有 `gpt-image-1-mini`、`gpt-image-2.5-sunburst`、`gpt-image-2.5-flare`、`chatgpt-image-latest`。`gpt-image-1` 已於 2026-10-23 停用。
- 收費：無免費圖像 API；按質素約 US$0.02（low）至 US$0.19（high）/張，輸入 token 另計。
- 申請：https://platform.openai.com/api-keys ；文件 https://developers.openai.com/api/docs/guides/image-generation

## OpenRouter
- Endpoint：`POST https://openrouter.ai/api/v1/chat/completions`
  Body 要 `modalities:["image","text"]`，messages 內容含 text 同 `image_url`（data URL 可）；
  回應圖片喺 `choices[0].message.images[].image_url.url`。
- 模型 ID 可設定，例如 `google/gemini-2.5-flash-image`、`google/gemini-3.1-flash-image-preview`、`openai/gpt-5-image-mini`；價錢逐模型睇 https://openrouter.ai/models 。
- 申請：https://openrouter.ai/keys ；文件 https://openrouter.ai/docs/guides/overview/multimodal/image-generation

## Cloudflare Workers AI（實驗直連）
- Endpoint：`POST https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{model}`
  FLUX.2 模型用 multipart：`prompt`、`input_image_0`（必須細過 512×512，本程式自動縮細）、`width`、`height`。
  預設模型 `@cf/black-forest-labs/flux-2-klein-4b`（約 110 Neurons/張 1024×1024，免費額度約 90 張/日）。
- 免費：每個帳戶每日 10,000 Neurons，00:00 UTC 重置；免費計劃用完即失敗、唔自動收費。Workers Paid 超額 US$0.011/1,000 Neurons。
- ⚠️ 瀏覽器直連 CORS 未獲官方文件證實，本程式列作實驗：如被擋，改用自備 proxy（見 proxy-contract.md）。
- 申請：https://dash.cloudflare.com/ → Workers AI → Use REST API；收費 https://developers.cloudflare.com/workers-ai/platform/pricing/

## ComfyUI（本機）
- 流程：`POST /upload/image` → `POST /prompt`（API format workflow）→ 輪詢 `GET /history/{id}` → `GET /view` 攞圖。
- 瀏覽器連接要啟動旗標 `--enable-cors-header`（最好指定單一 origin）；預設端口 8188。
- 硬件：圖像模型檔幾 GB 起，要足夠 GPU VRAM／系統記憶體；無硬件就用雲端供應商。
- ⚠️ ComfyUI 無登入：任何連到端口嘅人都可以跑 workflow。只限本機／可信內聯網，千祈唔好公開去互聯網；HTTPS 網頁連 http://127.0.0.1 可能被瀏覽器混合內容政策擋，咁就用本機開程式或自備 HTTPS 反向代理。
- Workflow JSON 要含 `{{PROMPT}}`、`{{IMAGE}}`（可選 `{{SEED}}`）佔位符。
- 文件：https://docs.comfy.org/

## fal／Replicate 等（經自備 proxy）
瀏覽器 CORS 問題令呢類供應商唔可以直連。本程式只支援經用戶自己部署嘅 proxy endpoint，
合約見 `docs/proxy-contract.md`。警告：Key 會經該 proxy 傳送（唔經我哋伺服器），只用自己控制、信得過嘅 proxy。

## 安全清單（所有供應商）
1. Key 等同銀包：唔貼聊天、唔截圖、唔入公開倉庫。
2. 喺供應商後台設定用量／預算上限同警報。
3. 本程式預設 Key 只存 session；共用裝置唔好勾「記住」。
4. 懷疑外洩：即刻去供應商刪除 Key 再重建。
5. 送出前預覽：相片會離開裝置去供應商，確認先送。

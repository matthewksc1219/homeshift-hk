# 居變通 HomeShift HK

一張相，睇見香港細單位嘅另一種可能。AI 室內設計 BYOK WebApp：
上載空間相 → 揀需要／風格 → AI 生成改造概念圖 → 文字微調 → 儲存。
定位香港細單位：公屋／居屋／私樓／唐樓／村屋、實用面積、儲物、WFH、親子、
長者／輪椅通道、寵物、租屋免鑽牆、低預算改造，連保留／移除清單、色板、
購物同施工 brief——唔止靚圖，要可落地。

**冇廣告、免費、任何人可用、MIT 開源。無後端、無追蹤、無帳戶。**

## 點用
1. 開正式主站（Cloudflare Pages），或下載源碼後開 `index.html`／部署去任何靜態網站空間。
2. 無 Key 照用：相片裁切旋轉調色、pin 標註、抽色板、需要問卷、風格預設、
   中英提示詞、設計 brief＋購物／施工清單、項目本機儲存、匯出入 JSON、列印 PDF、
   原創示範房間前後對照。
3. 想 AI 出圖：去「AI Key 設定」加入你自己嘅 Key（最多 5 槽、後備次序）。
   送出前會預覽相片、提示詞、供應商、模型同估計費用，你確認先直連供應商。
   Key 預設只存 session；勾「記住喺呢部裝置」先存裝置。費用由你帳戶承擔。

## 支援供應商（詳見 docs/providers.md，2026-12-21 查核）
- **Cloudflare Workers AI**（實驗直連）：每日 10,000 Neurons 免費額度，FLUX.2 輸入 <512×512。
- **ComfyUI 本機**：免費但要自己硬件；`--enable-cors-header`，唔好公開端口。
- **Google Gemini**（Interactions API）：圖像模型無免費層，約 US$0.034 起/張。
- **OpenRouter**：一個 Key 多模型，按模型收費。
- **OpenAI Images Edit**：無免費圖像 API，約 US$0.02–0.19/張。
- **fal／Replicate 等**：經你自己部署嘅 proxy（docs/proxy-contract.md），Key 經你嘅 proxy。

唔承諾免費出圖；免費優先路線係 Cloudflare 免費額度同本機 ComfyUI。

## 私隱同安全
- 相片同項目預設只存你部裝置；只有你確認送出嗰陣，先直連你揀嘅供應商。
- Key 絕不上傳我哋後端（無後端）、唔入 log、匯出 JSON 自動剔除。
- 無追蹤、無廣告、無第三方字體／CDN（除你主動連供應商）。
- AI 效果圖只作概念，唔保證尺寸、結構或裝修合規；施工前量尺，專業工程搵合資格人士核實。

## 模式同語言
一般模式（大字大掣、3 步）＋進階模式（模型、尺寸、seed、提示詞、歷史、用量）；
繁體中文（香港，預設）／简体中文／English 即時切換並記住選擇；
鍵盤、螢幕閱讀器、大字／高對比／減少動畫、朗讀主要說明；PWA 可加入主畫面。

## 開發
```bash
node --test tests/core.test.js tests/adapters.test.js   # 單元測試（mock fetch，唔用真 Key）
python3 -m http.server 8000                              # 本機預覽
```
部署：GitHub 公開倉庫作源碼，Cloudflare Pages 作正式主站；`_headers` 提供 CSP 等安全標頭。
結構：`index.html`、`css/app.css`、`js/core.js`（純邏輯）、`js/adapters.js`（供應商）、
`js/i18n.js`（三語 244 keys）、`js/app.js`（介面）、`docs/`（產品比較、供應商、proxy 合約）。

## English summary
HomeShift HK is a free, ad-free, MIT-licensed, backend-free AI interior-design
web app for small Hong Kong flats. Local tools (photo editing, pins, palette, questionnaire,
bilingual prompts, design brief, shopping/works checklists, projects) work with no key.
Add your own API key (BYOK, up to 5 slots with fallback) to generate redesign concepts via
Gemini, OpenAI, OpenRouter, Cloudflare Workers AI (experimental), local ComfyUI, or your own
proxy for fal/Replicate. Keys stay on your device; photos go directly to your chosen provider
only after a preview you confirm. AI images are concepts only.

## 简体中文摘要
居变通 HomeShift HK 是免费、无广告、MIT 开源、无后端的 AI 室内设计 WebApp，
专为香港小单位而设。无 Key 可用本机工具（相片编辑、标注、色板、问卷、中英提示词、
设计 brief、购物／施工清单、项目储存）；加入自己的 API Key（最多 5 槽、后备次序）
即可经 Gemini、OpenAI、OpenRouter、Cloudflare Workers AI（实验）、本机 ComfyUI
或自备 proxy 生成改造概念图。Key 只存装置，相片经你确认才直连供应商。AI 图只作概念参考。

## 授權
MIT License，見 `LICENSE`。示範房間插畫同圖示為原創，隨程式以 MIT 釋出。

/* HomeShift HK core logic — pure functions, testable in Node and browser.
   No network, no storage, no keys handled here except export sanitising. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HSCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STYLES = [
    { id: 'muji', palette: ['#F3EDE2', '#C8A87E', '#7A8B6F', '#4A4238'], en: 'warm Japanese muji style, light oak, linen, low furniture, calm negative space', zh: '日式無印風，淺橡木、麻布、低矮家具、留白' },
    { id: 'scandi', palette: ['#FAF7F2', '#D9C7B0', '#8FA6A0', '#2F3E46'], en: 'Scandinavian style, white walls, pale wood, soft textiles, bright daylight', zh: '北歐風，白牆、淺木、柔軟織物、明亮日光' },
    { id: 'hkretro', palette: ['#F6E8D8', '#B5542D', '#2E6E63', '#E9C46A'], en: 'Hong Kong retro cha chaan teng inspired accents, terrazzo, rattan, green tiles, warm nostalgic mood', zh: '港式復古，茶餐廳元素、水磨石、藤器、綠磚、懷舊暖意' },
    { id: 'modern', palette: ['#F5F5F4', '#3A3A3A', '#B08D57', '#D6D3D1'], en: 'modern minimalist, clean lines, matte black accents, brushed brass, uncluttered', zh: '現代簡約，俐落線條、啞黑點綴、拉絲黃銅、整潔' },
    { id: 'industrial', palette: ['#E8E3DC', '#5B5348', '#A65A38', '#26221F'], en: 'soft industrial, concrete texture, dark metal, warm wood to balance', zh: '柔和工業風，水泥質感、深色金屬、暖木平衡' },
    { id: 'luxury', palette: ['#F7F2EA', '#8C6D3F', '#31473C', '#E4D5BE'], en: 'quiet luxury hotel style, marble-look surfaces, bouclé, layered warm lighting', zh: '低調奢華酒店風，仿雲石面、圈圈紗、層次暖光' },
    { id: 'kids', palette: ['#FFF6E9', '#F2B880', '#7FB5A8', '#E8836B'], en: 'playful family style, rounded corners, washable fabrics, colourful but calm storage', zh: '親子玩樂風，圓角、可洗布料、繽紛而平靜嘅收納' },
    { id: 'elder', palette: ['#FBF6EC', '#A8BFA5', '#C98A5E', '#4A5568'], en: 'elder-friendly calm style, high contrast edges, warm non-slip look, clear pathways, supportive seating', zh: '長者友善平靜風，高對比邊緣、暖色防滑感、通道清晰、有扶手座椅' }
  ];

  var NEEDS = {
    storage: { en: 'much more hidden storage using full-height cabinets and under-bed / under-sofa space', zh: '大幅增加隱藏儲物，用盡到頂櫃同床下／梳化下空間' },
    wfh: { en: 'a proper work-from-home desk with ergonomic chair, task light and cable management', zh: '正規在家工作書桌，連人體工學椅、工作燈同走線收納' },
    kids: { en: 'a safe kids play and reading corner with rounded, washable, low furniture', zh: '安全兒童玩樂閱讀角，圓角、可洗、低矮家具' },
    elderly: { en: 'elderly safety: grab rails, non-slip flooring look, night lighting, no trip hazards, supportive seating', zh: '長者安全：扶手、防滑地面感、夜燈、無絆倒物、有承托座椅' },
    wheelchair: { en: 'wheelchair accessible layout with at least 1500mm turning circle, wide clear pathways, reachable storage', zh: '輪椅無障礙佈局，至少 1500mm 迴轉空間、通道寬闊、儲物伸手可及' },
    pet: { en: 'pet-friendly scratch-resistant washable fabrics and a dedicated pet corner', zh: '寵物友善防抓可洗布料，同專屬寵物角' },
    laundry: { en: 'indoor laundry drying solution that does not block the window light', zh: '室內晾衣方案，唔遮擋窗光' },
    study: { en: 'a focused study corner for students with good task lighting and book storage', zh: '專注溫習角，良好工作燈同書本儲物' },
    guest: { en: 'flexible guest sleeping option such as a sofa bed that folds away neatly', zh: '彈性客人留宿方案，例如可整齊收起嘅梳化床' },
    dining: { en: 'a compact dining setup that seats the household daily and extends for guests', zh: '緊湊餐區，平日夠全家用、客人嚟可伸延' }
  };

  var HOUSING = {
    public: { en: 'Hong Kong public rental housing flat (small, practical, budget-conscious)', zh: '香港公屋單位（細小實用、預算為先）' },
    hos: { en: 'Hong Kong Home Ownership Scheme flat', zh: '香港居屋單位' },
    private: { en: 'Hong Kong private residential flat', zh: '香港私樓單位' },
    tong: { en: 'Hong Kong tong lau walk-up flat with character, high ceiling', zh: '香港唐樓單位，有特色、高樓底' },
    village: { en: 'Hong Kong village house floor', zh: '香港村屋一層' },
    studio: { en: 'Hong Kong studio / subdivided-style small unit, every inch counts', zh: '香港開放式／劏房式細單位，寸金尺土' }
  };

  var ROOMS = {
    living: { en: 'living room', zh: '客廳' }, bedroom: { en: 'bedroom', zh: '睡房' },
    livingdining: { en: 'combined living and dining room', zh: '客飯廳' },
    kitchen: { en: 'kitchen', zh: '廚房' }, bathroom: { en: 'bathroom', zh: '浴室' },
    kidsroom: { en: "children's room", zh: '兒童房' }, study: { en: 'study / home office', zh: '書房／工作間' },
    whole: { en: 'whole flat open-plan view', zh: '全屋開放式視角' }
  };

  function styleById(id) { for (var i = 0; i < STYLES.length; i++) if (STYLES[i].id === id) return STYLES[i]; return STYLES[0]; }

  /* Build EN + ZH prompts from questionnaire answers. */
  function buildPrompt(a) {
    a = a || {};
    var style = styleById(a.style);
    var room = ROOMS[a.room] || ROOMS.living;
    var housing = HOUSING[a.housing] || HOUSING.private;
    var needs = (a.needs || []).filter(function (n) { return NEEDS[n]; });
    var en = [], zh = [];
    en.push('Redesign this photo of a ' + room.en + ' in a ' + housing.en + '.');
    zh.push('重新設計呢張相入面嘅' + room.zh + '（' + housing.zh + '）。');
    en.push('Keep the original room layout, walls, windows, doors, ceiling height and camera angle exactly; only restyle furniture, colours, lighting and decor.');
    zh.push('保留原有格局、牆身、窗、門、樓底高度同拍攝角度，只改變家具、顏色、燈光同裝飾。');
    if (a.area) { en.push('The usable floor area is about ' + a.area + ' sq ft, so use compact, multi-functional, space-saving furniture at realistic Hong Kong flat scale.'); zh.push('實用面積約 ' + a.area + ' 呎，要用緊湊多功能慳位家具，比例要符合香港細單位真實尺度。'); }
    en.push('Style: ' + style.en + '.');
    zh.push('風格：' + style.zh + '。');
    if (needs.length) {
      en.push('Must include: ' + needs.map(function (n) { return NEEDS[n].en; }).join('; ') + '.');
      zh.push('必須包括：' + needs.map(function (n) { return NEEDS[n].zh; }).join('；') + '。');
    }
    if (a.occupants && a.occupants.length) { en.push('Household: ' + a.occupants.join(', ') + '.'); zh.push('住戶：' + a.occupants.join('、') + '。'); }
    if (a.tenure === 'rent') { en.push('Rental friendly: no drilling, no permanent fixtures, use freestanding furniture, tension poles and removable adhesive solutions only.'); zh.push('租屋友善：免鑽牆、無永久固定，只用獨立家具、頂天立地架同可移除膠貼方案。'); }
    if (a.budget) { en.push('Budget level: ' + a.budget + ' — favour affordable, widely available furniture and paint over bespoke joinery.'); zh.push('預算水平：' + a.budget + '——優先平價、易買到嘅家具同油漆，唔好訂造木工為主。'); }
    if (a.keep) { en.push('Keep these existing items: ' + a.keep + '.'); zh.push('保留現有物品：' + a.keep + '。'); }
    if (a.remove) { en.push('Remove these items: ' + a.remove + '.'); zh.push('移除物品：' + a.remove + '。'); }
    if (a.colours) { en.push('Preferred colours / materials: ' + a.colours + '.'); zh.push('偏好顏色／物料：' + a.colours + '。'); }
    if (a.notes) { en.push('Extra wishes: ' + a.notes); zh.push('其他要求：' + a.notes); }
    en.push('Photorealistic interior photography, natural daylight, tidy and lived-in but uncluttered, no people, no text, no watermark.');
    zh.push('寫實室內攝影感、自然日光、整潔有生活感但唔雜亂、無人物、無文字、無水印。');
    return { en: en.join(' '), zh: zh.join('') };
  }

  function buildRefinePrompt(base, instruction) {
    var ins = (instruction || '').trim();
    if (!ins) return base || '';
    return 'Edit the previous interior design image with this change only: ' + ins +
      '. Keep everything else — layout, windows, doors, camera angle, furniture positions and style — exactly the same. Photorealistic, no people, no text, no watermark.';
  }

  /* Design brief / shopping / works lists from answers. lang: 'hant'|'hans'|'en' — text tables below. */
  var BRIEF = {
    hant: { title: '設計 brief', room: '空間', housing: '房屋類型', area: '實用面積', sqft: '呎', style: '風格方向', needs: '必須需要', keep: '保留清單', remove: '移除清單', budget: '預算水平', tenure: '住屋狀況', rent: '租住（免鑽牆）', own: '自置', colours: '顏色／物料偏好', notes: '其他要求', palette: '建議色板', shop: '購物清單（按優先次序）', works: '施工／動手清單', safety: '安全與核實', safetyBody: 'AI 效果圖只作概念參考，唔保證尺寸、結構或裝修合規。買家具前逐件量尺（門闊、升降機、走廊轉角），涉及水電、結構、煤氣、窗框同消防嘅工程要搵合資格專業人士核實，並遵守大廈公契同法例。' },
    hans: { title: '设计 brief', room: '空间', housing: '房屋类型', area: '实用面积', sqft: '呎', style: '风格方向', needs: '必须需要', keep: '保留清单', remove: '移除清单', budget: '预算水平', tenure: '住屋状况', rent: '租住（免钻墙）', own: '自置', colours: '颜色／物料偏好', notes: '其他要求', palette: '建议色板', shop: '购物清单（按优先次序）', works: '施工／动手清单', safety: '安全与核实', safetyBody: 'AI 效果图只作概念参考，不保证尺寸、结构或装修合规。买家具前逐件量尺（门阔、升降机、走廊转角），涉及水电、结构、煤气、窗框和消防的工程要找合资格专业人士核实，并遵守大厦公契和法例。' },
    en: { title: 'Design brief', room: 'Space', housing: 'Housing type', area: 'Usable area', sqft: 'sq ft', style: 'Style direction', needs: 'Must-haves', keep: 'Keep list', remove: 'Remove list', budget: 'Budget level', tenure: 'Tenure', rent: 'Renting (no drilling)', own: 'Owner-occupied', colours: 'Colour / material preference', notes: 'Other wishes', palette: 'Suggested palette', shop: 'Shopping list (priority order)', works: 'Works / DIY checklist', safety: 'Safety & verification', safetyBody: 'AI images are concepts only and do not guarantee dimensions, structure or renovation compliance. Measure every item before buying (door width, lift, corridor turns). Electrical, structural, gas, window-frame and fire-safety work must be checked by qualified professionals and comply with the deed of mutual covenant and the law.' }
  };

  var SHOP = {
    storage: { hant: '到頂儲物櫃／床下收納箱（先量尺）', hans: '到顶储物柜／床下收纳箱（先量尺）', en: 'Full-height storage / under-bed boxes (measure first)' },
    wfh: { hant: '書桌（深 60cm 起）＋人體工學椅＋工作燈＋理線盒', hans: '书桌（深 60cm 起）＋人体工学椅＋工作灯＋理线盒', en: 'Desk (60cm+ deep) + ergonomic chair + task light + cable box' },
    kids: { hant: '圓角矮書架＋可洗地墊＋玩具收納箱', hans: '圆角矮书架＋可洗地垫＋玩具收纳箱', en: 'Rounded low bookcase + washable mat + toy storage boxes' },
    elderly: { hant: '扶手（浴室／走廊）＋防滑墊＋感應夜燈＋有扶手座椅', hans: '扶手（浴室／走廊）＋防滑垫＋感应夜灯＋有扶手座椅', en: 'Grab rails (bathroom/corridor) + anti-slip mats + sensor night lights + supportive chair' },
    wheelchair: { hant: '低身抽屜櫃＋門檻斜台＋可調高度桌', hans: '低身抽屉柜＋门槛斜台＋可调高度桌', en: 'Low drawer units + threshold ramp + height-adjustable table' },
    pet: { hant: '防抓可洗梳化套＋寵物床＋封閉式貓砂盆／狗廁所', hans: '防抓可洗梳化套＋宠物床＋封闭式猫砂盆／狗厕所', en: 'Scratch-resistant washable sofa cover + pet bed + enclosed litter tray / dog toilet' },
    laundry: { hant: '頂天立地晾衣架／摺疊晾衫架＋除濕機', hans: '顶天立地晾衣架／折叠晾衫架＋除湿机', en: 'Tension-pole drying rack / folding airer + dehumidifier' },
    study: { hant: '書枱＋護眼燈＋書架／文件盒', hans: '书枱＋护眼灯＋书架／文件盒', en: 'Study desk + eye-care lamp + bookcase / file boxes' },
    guest: { hant: '梳化床／摺疊床褥＋後備被鋪收納袋', hans: '梳化床／折叠床褥＋后备被铺收纳袋', en: 'Sofa bed / folding mattress + spare bedding storage bag' },
    dining: { hant: '伸縮餐枱＋可疊起餐椅', hans: '伸缩餐枱＋可叠起餐椅', en: 'Extending dining table + stackable chairs' }
  };
  var WORKS = {
    hant: ['影相記錄現況同量尺（長×闊×高、門窗位置、插蘇位）', '清走移除清單物品，分類捐贈／回收／棄置', '牆身修補同油漆（如租住先問業主）', '燈光：主燈＋工作燈＋夜燈三層', '窗簾／窗貼（隔熱同私隱）', '家具入屋次序：大件先、細件後，預留通道', '最後軟裝：地毯、咕𠱸、植物、掛畫（租住用免釘掛鉤）'],
    hans: ['拍照记录现况和量尺（长×阔×高、门窗位置、插座位）', '清走移除清单物品，分类捐赠／回收／弃置', '墙身修补和油漆（如租住先问业主）', '灯光：主灯＋工作灯＋夜灯三层', '窗帘／窗贴（隔热和私隐）', '家具入屋次序：大件先、细件后，预留通道', '最后软装：地毯、抱枕、植物、挂画（租住用免钉挂钩）'],
    en: ['Photograph the current state and measure (L×W×H, doors/windows, sockets)', 'Clear the remove-list items: donate / recycle / dispose', 'Wall patching and paint (ask landlord first if renting)', 'Lighting in three layers: main + task + night light', 'Curtains / window film (heat and privacy)', 'Furniture move-in order: large pieces first, keep a clear path', 'Finishing touches: rug, cushions, plants, art (damage-free hooks if renting)']
  };

  function buildBrief(a, lang) {
    var L = BRIEF[lang] || BRIEF.hant;
    var style = styleById(a.style);
    var lines = [];
    lines.push('# ' + L.title);
    lines.push('- ' + L.room + '：' + ((ROOMS[a.room] || {}).zh || a.room || '-'));
    lines.push('- ' + L.housing + '：' + ((HOUSING[a.housing] || {}).zh || a.housing || '-'));
    if (a.area) lines.push('- ' + L.area + '：' + a.area + ' ' + L.sqft);
    lines.push('- ' + L.style + '：' + style.id + ' — ' + (lang === 'en' ? style.en : style.zh));
    lines.push('- ' + L.palette + '：' + style.palette.join('  '));
    if (a.needs && a.needs.length) lines.push('- ' + L.needs + '：' + a.needs.map(function (n) { return NEEDS[n] ? (lang === 'en' ? NEEDS[n].en : NEEDS[n].zh) : n; }).join('；'));
    if (a.keep) lines.push('- ' + L.keep + '：' + a.keep);
    if (a.remove) lines.push('- ' + L.remove + '：' + a.remove);
    if (a.budget) lines.push('- ' + L.budget + '：' + a.budget);
    lines.push('- ' + L.tenure + '：' + (a.tenure === 'rent' ? L.rent : L.own));
    if (a.colours) lines.push('- ' + L.colours + '：' + a.colours);
    if (a.notes) lines.push('- ' + L.notes + '：' + a.notes);
    lines.push('');
    lines.push('## ' + L.shop);
    (a.needs || []).forEach(function (n) { if (SHOP[n]) lines.push('- [ ] ' + (SHOP[n][lang] || SHOP[n].hant)); });
    lines.push('');
    lines.push('## ' + L.works);
    (WORKS[lang] || WORKS.hant).forEach(function (w) { lines.push('- [ ] ' + w); });
    lines.push('');
    lines.push('## ' + L.safety);
    lines.push(L.safetyBody);
    return lines.join('\n');
  }

  /* Deep-remove anything that looks like a credential before export. */
  var SECRET_KEY = /(api[-_ ]?key|secret|token|password|authorization|credential)/i;
  function sanitiseForExport(value) {
    if (Array.isArray(value)) return value.map(sanitiseForExport);
    if (value && typeof value === 'object') {
      var out = {};
      Object.keys(value).forEach(function (k) {
        if (SECRET_KEY.test(k)) return;
        if (k === 'slots' || k === 'keys') return;
        out[k] = sanitiseForExport(value[k]);
      });
      return out;
    }
    return value;
  }

  /* Classify provider errors into stable codes for trilingual messages. */
  function classifyError(status, bodyText) {
    var t = (bodyText || '').toLowerCase();
    if (status === 401 || status === 403 && /key|auth|invalid/.test(t)) return 'auth';
    if (status === 402 || /insufficient|quota|billing|credit|balance|free allocation/.test(t)) return 'quota';
    if (status === 429) return 'rate';
    if (/safety|policy|blocked|moderation|prohibited/.test(t)) return 'policy';
    if (status === 400) return 'badrequest';
    if (status >= 500) return 'server';
    if (!status) return 'network';
    return 'unknown';
  }

  /* Rough per-image cost estimates (USD) for preview + usage log.
     Checked 2026-12-21 against provider pricing pages; estimates only. */
  var COST = {
    gemini: { perImage: 0.034, note: 'paid' },
    openai: { perImage: 0.07, note: 'paid' },
    openrouter: { perImage: 0.04, note: 'varies' },
    cloudflare: { perImage: 0, note: 'freeNeurons' },
    comfyui: { perImage: 0, note: 'local' },
    proxy: { perImage: null, note: 'varies' }
  };
  function estimateCost(provider, count) {
    var c = COST[provider] || { perImage: null, note: 'varies' };
    return { usd: c.perImage == null ? null : +(c.perImage * (count || 1)).toFixed(3), note: c.note };
  }

  /* Palette extraction from RGBA pixel array (pure, testable). */
  function extractPalette(pixels, count) {
    count = count || 6;
    var buckets = {};
    for (var i = 0; i + 3 < pixels.length; i += 16) { /* sample every 4th pixel */
      var r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], a = pixels[i + 3];
      if (a < 200) continue;
      var key = (r >> 5) + ',' + (g >> 5) + ',' + (b >> 5);
      if (!buckets[key]) buckets[key] = { n: 0, r: 0, g: 0, b: 0 };
      var bk = buckets[key]; bk.n++; bk.r += r; bk.g += g; bk.b += b;
    }
    return Object.keys(buckets).map(function (k) {
      var bk = buckets[k];
      var hex = '#' + [bk.r / bk.n, bk.g / bk.n, bk.b / bk.n].map(function (v) {
        var s = Math.round(v).toString(16); return s.length < 2 ? '0' + s : s;
      }).join('').toUpperCase();
      return { hex: hex, n: bk.n };
    }).sort(function (x, y) { return y.n - x.n; }).slice(0, count).map(function (x) { return x.hex; });
  }

  function maskKey(key) {
    if (!key) return '';
    if (key.length <= 8) return '••••';
    return key.slice(0, 4) + '••••' + key.slice(-4);
  }

  function guessProvider(key) {
    if (!key) return null;
    if (/^sk-or-/.test(key)) return 'openrouter';
    if (/^sk-/.test(key)) return 'openai';
    if (/^AIza/.test(key)) return 'gemini';
    if (/^r8_/.test(key)) return 'proxy';
    return null;
  }

  return {
    STYLES: STYLES, NEEDS: NEEDS, HOUSING: HOUSING, ROOMS: ROOMS,
    styleById: styleById, buildPrompt: buildPrompt, buildRefinePrompt: buildRefinePrompt,
    buildBrief: buildBrief, sanitiseForExport: sanitiseForExport,
    classifyError: classifyError, estimateCost: estimateCost, COST: COST,
    extractPalette: extractPalette, maskKey: maskKey, guessProvider: guessProvider
  };
});

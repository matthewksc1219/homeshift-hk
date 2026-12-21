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


  /* ---------- 2D floor plan + Hong Kong furniture library (v1.1) ----------
     All dimensions are centimetres. Sizes are common planning references,
     not brand measurements and not architectural drawings. */
  var FURNITURE_CATEGORIES = ['seating', 'sleep', 'storage', 'tables', 'appliances', 'kids'];
  function furn(id, category, w, d, h, hant, hans, en, noteHant, noteHans, noteEn) {
    return { id: id, category: category, w: w, d: d, h: h,
      name: { hant: hant, hans: hans, en: en },
      note: { hant: noteHant, hans: noteHans, en: noteEn } };
  }
  var FURNITURE_LIBRARY = [
    furn('sofa2','seating',150,85,80,'二人梳化','二人梳化','2-seat sofa','細單位常用闊度','小单位常用宽度','Common compact width'),
    furn('sofa3','seating',190,85,85,'三人梳化','三人梳化','3-seat sofa','先量電梯同門口轉角','先量电梯和门口转角','Check lift and door turns first'),
    furn('sofabed','seating',160,90,85,'梳化床','梳化床','Sofa bed','打開床位要另預留約 110cm 深','打开床位要另预留约 110cm 深','Allow about 110cm extra depth when opened'),
    furn('singlebed','sleep',95,190,45,'單人床','单人床','Single bed','連床架常見尺寸','连床架常见尺寸','Typical size including frame'),
    furn('doublebed','sleep',140,190,45,'雙人床（4呎半）','双人床（4呎半）','Double bed (4.5 ft)','香港細睡房常用','香港小睡房常用','Common in small Hong Kong bedrooms'),
    furn('bunkbed','sleep',100,200,170,'碌架床','碌架床','Bunk bed','留意樓底同上格安全欄','留意楼底和上格安全栏','Check ceiling height and top-bunk guard'),
    furn('wardrobe','storage',120,60,210,'衣櫃','衣柜','Wardrobe','到頂款要量樓底同喉管位','到顶款要量楼底和喉管位','Measure ceiling and pipes for full-height units'),
    furn('shoecabinet','storage',80,30,110,'薄身鞋櫃','薄身鞋柜','Slim shoe cabinet','玄關慳位；固定防傾倒','玄关省位；固定防倾倒','Space-saving entryway depth; anchor against tipping'),
    furn('tvcabinet','storage',140,40,45,'電視櫃','电视柜','TV cabinet','預留插蘇同走線位','预留插座和走线位','Allow socket and cable space'),
    furn('storagecabinet','storage',80,40,180,'儲物櫃','储物柜','Storage cabinet','高櫃要固定防傾倒','高柜要固定防倾倒','Anchor tall cabinets against tipping'),
    furn('bookshelf','storage',80,30,180,'書架','书架','Bookcase','薄身款適合細房','薄身款适合小房','Slim depth suits small rooms'),
    furn('diningtable','tables',120,75,75,'餐枱（四人）','餐枱（四人）','Dining table (4 seats)','拉椅要另預留約 60cm','拉椅要另预留约 60cm','Allow about 60cm to pull chairs out'),
    furn('foldingtable','tables',80,60,75,'摺枱','折枱','Folding table','可收起騰出活動空間','可收起腾出活动空间','Folds away to free floor space'),
    furn('desk','tables',120,60,75,'書枱／工作枱','书枱／工作枱','Desk / work table','WFH 建議深 60cm 起','WFH 建议深 60cm 起','60cm+ depth recommended for WFH'),
    furn('officechair','seating',60,60,95,'辦公椅','办公椅','Office chair','連轆活動範圍要預留','连轮活动范围要预留','Allow rolling space'),
    furn('coffeetable','tables',90,50,40,'茶几','茶几','Coffee table','同梳化之間預留通道','和梳化之间预留通道','Leave a walkway from the sofa'),
    furn('washer','appliances',60,60,85,'洗衣機','洗衣机','Washing machine','另計喉管同開門位','另计喉管和开门位','Allow hoses and door swing'),
    furn('fridge','appliances',60,65,170,'雪櫃','雪柜','Fridge','散熱同開門角度要預留','散热和开门角度要预留','Allow ventilation and door swing'),
    furn('cot','kids',120,65,90,'BB 床','BB 床','Cot','留意安全標準同床欄間距','留意安全标准和床栏间距','Check safety standards and rail spacing'),
    furn('kidsdesk','kids',90,55,70,'兒童書枱','儿童书枱',"Children's desk",'高度跟小朋友成長調節','高度跟小朋友成长调节','Adjust height as the child grows')
  ];
  function furnitureById(id) {
    for (var i = 0; i < FURNITURE_LIBRARY.length; i++) if (FURNITURE_LIBRARY[i].id === id) return FURNITURE_LIBRARY[i];
    return null;
  }
  var PLAN_PRESETS = [
    { id: 'studio', roomW: 420, roomD: 320,
      openings: [ { type: 'door', wall: 'bottom', pos: 30, width: 85 }, { type: 'window', wall: 'top', pos: 150, width: 160 } ],
      items: [ ['sofa2', 25, 25], ['coffeetable', 55, 130], ['desk', 285, 20], ['officechair', 315, 90], ['singlebed', 215, 215, 90] ] },
    { id: 'livingdining', roomW: 480, roomD: 340,
      openings: [ { type: 'door', wall: 'bottom', pos: 365, width: 90 }, { type: 'window', wall: 'top', pos: 160, width: 180 } ],
      items: [ ['sofa3', 30, 30], ['coffeetable', 80, 135], ['tvcabinet', 55, 255], ['diningtable', 330, 120] ] },
    { id: 'bedroom', roomW: 340, roomD: 300,
      openings: [ { type: 'door', wall: 'bottom', pos: 25, width: 80 }, { type: 'window', wall: 'top', pos: 110, width: 130 } ],
      items: [ ['doublebed', 25, 25], ['wardrobe', 205, 25], ['desk', 205, 205] ] },
    { id: 'studykids', roomW: 320, roomD: 280,
      openings: [ { type: 'door', wall: 'bottom', pos: 120, width: 80 }, { type: 'window', wall: 'top', pos: 100, width: 120 } ],
      items: [ ['singlebed', 20, 20], ['kidsdesk', 190, 25], ['bookshelf', 230, 110] ] }
  ];
  function clampNum(v, min, max, fallback) {
    v = +v; if (!isFinite(v)) v = fallback;
    return Math.min(max, Math.max(min, v));
  }
  var planSeq = 0;
  function createPlanItem(catalogId, x, y, overrides) {
    var f = furnitureById(catalogId) || FURNITURE_LIBRARY[0];
    var item = { id: 'item-' + (++planSeq) + '-' + catalogId, catalogId: f.id, category: f.category,
      x: Math.round(clampNum(x, -200, 1200, 20)), y: Math.round(clampNum(y, -200, 1200, 20)),
      w: f.w, d: f.d, h: f.h, rotation: 0 };
    if (overrides) Object.keys(overrides).forEach(function (k) { item[k] = overrides[k]; });
    item.w = Math.round(clampNum(item.w, 20, 500, f.w));
    item.d = Math.round(clampNum(item.d, 20, 500, f.d));
    item.h = Math.round(clampNum(item.h, 0, 300, f.h));
    item.rotation = ((Math.round((item.rotation || 0) / 90) % 4) + 4) % 4 * 90;
    return item;
  }
  function defaultPlan(presetId) {
    var preset = PLAN_PRESETS[0];
    PLAN_PRESETS.forEach(function (p) { if (p.id === presetId) preset = p; });
    return {
      preset: preset.id, roomW: preset.roomW, roomD: preset.roomD,
      openings: preset.openings.map(function (o, i) {
        return { id: 'opening-' + preset.id + '-' + i, type: o.type, wall: o.wall, pos: o.pos, width: o.width };
      }),
      items: preset.items.map(function (spec) {
        var item = createPlanItem(spec[0], spec[1], spec[2]);
        if (spec[3]) { var tmp = item.w; item.w = item.d; item.d = tmp; item.rotation = spec[3]; }
        return item;
      })
    };
  }
  function normalizePlan(plan) {
    if (!plan || typeof plan !== 'object') return defaultPlan('studio');
    var out = {
      preset: typeof plan.preset === 'string' ? plan.preset : 'custom',
      roomW: Math.round(clampNum(plan.roomW, 180, 900, 420)),
      roomD: Math.round(clampNum(plan.roomD, 180, 900, 320)),
      openings: [], items: []
    };
    (Array.isArray(plan.openings) ? plan.openings : []).slice(0, 12).forEach(function (o, i) {
      if (!o || (o.type !== 'door' && o.type !== 'window')) return;
      var wall = ['top', 'bottom', 'left', 'right'].indexOf(o.wall) > -1 ? o.wall : 'bottom';
      var wallLen = (wall === 'top' || wall === 'bottom') ? out.roomW : out.roomD;
      out.openings.push({ id: String(o.id || ('opening-' + i)), type: o.type, wall: wall,
        width: Math.round(clampNum(o.width, 40, 300, o.type === 'door' ? 85 : 120)),
        pos: Math.round(clampNum(o.pos, 0, Math.max(0, wallLen - 40), 30)) });
    });
    (Array.isArray(plan.items) ? plan.items : []).slice(0, 80).forEach(function (it) {
      if (!it || !furnitureById(it.catalogId)) return;
      out.items.push(createPlanItem(it.catalogId, it.x, it.y,
        { id: String(it.id || ('item-' + out.items.length)), w: it.w, d: it.d, h: it.h, rotation: it.rotation }));
    });
    return out;
  }
  function cmToFeet(cm) { return +(cm / 30.48).toFixed(2); }
  function areaConversions(roomW, roomD) {
    var cm2 = roomW * roomD;
    return { cm2: cm2, m2: +(cm2 / 10000).toFixed(2), sqft: Math.round(cm2 / 929.0304) };
  }
  function rectOverlap(a, b) {
    var w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    var d = Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y);
    return (w > 0 && d > 0) ? w * d : 0;
  }
  function doorZone(plan, opening) {
    var depth = Math.min(opening.width, 90);
    if (opening.wall === 'bottom') return { x: opening.pos, y: plan.roomD - depth, w: opening.width, d: depth };
    if (opening.wall === 'top') return { x: opening.pos, y: 0, w: opening.width, d: depth };
    if (opening.wall === 'left') return { x: 0, y: opening.pos, w: depth, d: opening.width };
    return { x: plan.roomW - depth, y: opening.pos, w: depth, d: opening.width };
  }
  function planMetrics(rawPlan) {
    var plan = normalizePlan(rawPlan);
    var conv = areaConversions(plan.roomW, plan.roomD);
    var footprint = plan.items.reduce(function (sum, it) { return sum + it.w * it.d; }, 0);
    var overlaps = [], outOfBounds = [], tightGaps = [], blockedDoors = [];
    plan.items.forEach(function (it) {
      if (it.x < 0 || it.y < 0 || it.x + it.w > plan.roomW || it.y + it.d > plan.roomD) outOfBounds.push(it.id);
      /* A 35–89cm slot is too narrow to use as a walkway (90cm planning guide). */
      [['left', it.x], ['top', it.y], ['right', plan.roomW - it.x - it.w], ['bottom', plan.roomD - it.y - it.d]]
        .forEach(function (g) {
          if (g[1] >= 35 && g[1] < 90) tightGaps.push({ kind: 'wall', a: it.id, b: g[0], gap: Math.round(g[1]) });
        });
    });
    for (var i = 0; i < plan.items.length; i++) for (var j = i + 1; j < plan.items.length; j++) {
      var a = plan.items[i], b = plan.items[j], area = rectOverlap(a, b);
      if (area > 0) overlaps.push({ a: a.id, b: b.id, areaCm2: area });
      var xGap = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
      var yOverlap = Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y);
      var yGap = Math.max(b.y - (a.y + a.d), a.y - (b.y + b.d));
      var xOverlap = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      if (yOverlap > 20 && xGap >= 35 && xGap < 90) tightGaps.push({ kind: 'pair', a: a.id, b: b.id, gap: Math.round(xGap) });
      if (xOverlap > 20 && yGap >= 35 && yGap < 90) tightGaps.push({ kind: 'pair', a: a.id, b: b.id, gap: Math.round(yGap) });
    }
    plan.openings.filter(function (o) { return o.type === 'door'; }).forEach(function (o) {
      var zone = doorZone(plan, o);
      var blockers = plan.items.filter(function (it) { return rectOverlap(it, zone) > 0; })
        .map(function (it) { return it.id; });
      if (blockers.length) blockedDoors.push({ opening: o.id, items: blockers });
    });
    var turning = false;
    if (plan.roomW >= 150 && plan.roomD >= 150) {
      outer: for (var tx = 0; tx + 150 <= plan.roomW; tx += 10) {
        for (var ty = 0; ty + 150 <= plan.roomD; ty += 10) {
          var sq = { x: tx, y: ty, w: 150, d: 150 };
          if (!plan.items.some(function (it) { return rectOverlap(it, sq) > 0; })) { turning = true; break outer; }
        }
      }
    }
    return {
      roomAreaCm2: conv.cm2, roomAreaM2: conv.m2, roomAreaSqft: conv.sqft,
      footprintCm2: footprint,
      footprintPercent: Math.round(footprint / conv.cm2 * 1000) / 10,
      freeAreaM2: Math.max(0, Math.round((conv.cm2 - footprint) / 100) / 100),
      overlaps: overlaps, outOfBounds: outOfBounds, tightGaps: tightGaps,
      blockedDoors: blockedDoors, wheelchairTurningSpace: turning
    };
  }
  var PLAN_TEXT = {
    hant: { room: '房間', area: '約', sqft: '呎', door: '門', window: '窗', wall: { top: '上牆', bottom: '下牆', left: '左牆', right: '右牆' },
      furniture: '傢俬（左上角 x,y；闊×深×高 cm）', occupied: '傢俬佔地', free: '剩餘活動空間', turningYes: '平面上搵到 150×150cm 迴轉位（只作規劃參考）',
      turningNo: '平面上搵唔到完整 150×150cm 迴轉位', note: '平面草圖只作規劃參考，唔係建築圖；施工／購買前逐件量尺。' },
    hans: { room: '房间', area: '约', sqft: '呎', door: '门', window: '窗', wall: { top: '上墙', bottom: '下墙', left: '左墙', right: '右墙' },
      furniture: '家具（左上角 x,y；阔×深×高 cm）', occupied: '家具占地', free: '剩余活动空间', turningYes: '平面上找到 150×150cm 回转位（只作规划参考）',
      turningNo: '平面上找不到完整 150×150cm 回转位', note: '平面草图只作规划参考，不是建筑图；施工／购买前逐件量尺。' },
    en: { room: 'Room', area: 'about', sqft: 'sq ft', door: 'door', window: 'window', wall: { top: 'top wall', bottom: 'bottom wall', left: 'left wall', right: 'right wall' },
      furniture: 'Furniture (top-left x,y; W×D×H cm)', occupied: 'Furniture footprint', free: 'Remaining activity space', turningYes: 'A 150×150cm turning space fits on the plan (planning reference only)',
      turningNo: 'No clear 150×150cm turning space on the plan', note: 'Floor sketch is a planning reference, not an architectural drawing; measure everything before works or purchases.' }
  };
  function planSummary(rawPlan, lang) {
    var plan = normalizePlan(rawPlan);
    var L = PLAN_TEXT[lang] || PLAN_TEXT.hant;
    var m = planMetrics(plan);
    var lines = [];
    lines.push(L.room + ' ' + plan.roomW + '×' + plan.roomD + 'cm (' + L.area + ' ' + m.roomAreaSqft + ' ' + L.sqft + ' / ' + m.roomAreaM2 + 'm²)');
    if (plan.openings.length) lines.push(plan.openings.map(function (o) {
      return (o.type === 'door' ? L.door : L.window) + ' @ ' + L.wall[o.wall] + ' ' + o.pos + 'cm, ' + o.width + 'cm';
    }).join('; '));
    if (plan.items.length) {
      lines.push(L.furniture + ': ' + plan.items.map(function (it) {
        var f = furnitureById(it.catalogId);
        return (f.name[lang] || f.name.hant) + ' (' + it.x + ',' + it.y + '; ' + it.w + '×' + it.d + '×' + it.h + ')';
      }).join('; '));
    }
    lines.push(L.occupied + ' ' + m.footprintPercent + '%; ' + L.free + ' ' + m.freeAreaM2 + 'm²; ' +
      (m.wheelchairTurningSpace ? L.turningYes : L.turningNo) + '.');
    lines.push(L.note);
    return lines.join('\n');
  }
  function withMaskInstruction(prompt, lang) {
    var p = prompt || '';
    if (/masked area|遮罩標示位置|遮罩标示位置/.test(p)) return p;
    var extra = lang === 'en'
      ? ' Edit only the masked area indicated by the user; keep every unmasked part of the photo unchanged.'
      : (lang === 'hans'
        ? '只改遮罩标示位置，保留其他位置不变。'
        : '只改遮罩標示位置，保留其他位置不變。');
    return p + extra;
  }
  function migrateProject(project) {
    var p = {};
    try { p = JSON.parse(JSON.stringify(project || {})); } catch (e) { p = Object.assign({}, project || {}); }
    var roomPreset = { whole: 'studio', living: 'livingdining', livingdining: 'livingdining',
      bedroom: 'bedroom', kidsroom: 'studykids', study: 'studykids' };
    p.plan = normalizePlan(p.plan || defaultPlan(roomPreset[(p.answers || {}).room] || 'studio'));
    if (!p.mask || typeof p.mask !== 'object') p.mask = { dataUrl: '', width: 0, height: 0, hasMask: false };
    p.mask = { dataUrl: typeof p.mask.dataUrl === 'string' ? p.mask.dataUrl : '',
      width: +p.mask.width || 0, height: +p.mask.height || 0, hasMask: !!p.mask.hasMask && !!p.mask.dataUrl };
    if (!Array.isArray(p.pins)) p.pins = [];
    if (!Array.isArray(p.results)) p.results = [];
    return p;
  }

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
    if (a.plan) {
      en.push('Follow this measured 2D floor-plan sketch as closely as the photo allows: ' + planSummary(a.plan, 'en').replace(/\n/g, ' '));
      zh.push('盡量跟呢個量尺 2D 平面草圖：' + planSummary(a.plan, 'hant').replace(/\n/g, ' '));
    }
    if (a.mask) {
      en.push('Edit only the masked area indicated by the user; keep every unmasked part of the photo unchanged.');
      zh.push('只改遮罩標示位置，保留其他位置不變。');
    }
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
    hant: { title: '設計 brief', room: '空間', housing: '房屋類型', area: '實用面積', sqft: '呎', style: '風格方向', needs: '必須需要', keep: '保留清單', remove: '移除清單', budget: '預算水平', tenure: '住屋狀況', rent: '租住（免鑽牆）', own: '自置', colours: '顏色／物料偏好', notes: '其他要求', palette: '建議色板', plan: '2D 平面草圖摘要', shop: '購物清單（按優先次序）', comparePrices: '自行格價，購買前量度門口／電梯／走廊', works: '施工／動手清單', safety: '安全與核實', safetyBody: 'AI 效果圖只作概念參考，唔保證尺寸、結構或裝修合規。買家具前逐件量尺（門闊、升降機、走廊轉角），涉及水電、結構、煤氣、窗框同消防嘅工程要搵合資格專業人士核實，並遵守大廈公契同法例。' },
    hans: { title: '设计 brief', room: '空间', housing: '房屋类型', area: '实用面积', sqft: '呎', style: '风格方向', needs: '必须需要', keep: '保留清单', remove: '移除清单', budget: '预算水平', tenure: '住屋状况', rent: '租住（免钻墙）', own: '自置', colours: '颜色／物料偏好', notes: '其他要求', palette: '建议色板', plan: '2D 平面草图摘要', shop: '购物清单（按优先次序）', comparePrices: '自行格价，购买前量度门口／电梯／走廊', works: '施工／动手清单', safety: '安全与核实', safetyBody: 'AI 效果图只作概念参考，不保证尺寸、结构或装修合规。买家具前逐件量尺（门阔、升降机、走廊转角），涉及水电、结构、煤气、窗框和消防的工程要找合资格专业人士核实，并遵守大厦公契和法例。' },
    en: { title: 'Design brief', room: 'Space', housing: 'Housing type', area: 'Usable area', sqft: 'sq ft', style: 'Style direction', needs: 'Must-haves', keep: 'Keep list', remove: 'Remove list', budget: 'Budget level', tenure: 'Tenure', rent: 'Renting (no drilling)', own: 'Owner-occupied', colours: 'Colour / material preference', notes: 'Other wishes', palette: 'Suggested palette', plan: '2D floor-plan summary', shop: 'Shopping list (priority order)', comparePrices: 'compare prices yourself; measure door / lift / corridor before buying', works: 'Works / DIY checklist', safety: 'Safety & verification', safetyBody: 'AI images are concepts only and do not guarantee dimensions, structure or renovation compliance. Measure every item before buying (door width, lift, corridor turns). Electrical, structural, gas, window-frame and fire-safety work must be checked by qualified professionals and comply with the deed of mutual covenant and the law.' }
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
    if (a.plan) {
      lines.push('');
      lines.push('## ' + L.plan);
      planSummary(a.plan, lang).split('\n').forEach(function (line) { lines.push('- ' + line); });
    }
    lines.push('');
    lines.push('## ' + L.shop);
    (a.needs || []).forEach(function (n) { if (SHOP[n]) lines.push('- [ ] ' + (SHOP[n][lang] || SHOP[n].hant)); });
    if (a.plan) normalizePlan(a.plan).items.forEach(function (it) {
      var f = furnitureById(it.catalogId);
      lines.push('- [ ] ' + (f.name[lang] || f.name.hant) + ' ' + it.w + '×' + it.d + '×' + it.h + 'cm — ' + L.comparePrices);
    });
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
    extractPalette: extractPalette, maskKey: maskKey, guessProvider: guessProvider,
    FURNITURE_LIBRARY: FURNITURE_LIBRARY, FURNITURE_CATEGORIES: FURNITURE_CATEGORIES,
    PLAN_PRESETS: PLAN_PRESETS, furnitureById: furnitureById, createPlanItem: createPlanItem,
    defaultPlan: defaultPlan, normalizePlan: normalizePlan, cmToFeet: cmToFeet,
    areaConversions: areaConversions, rectOverlap: rectOverlap, planMetrics: planMetrics,
    planSummary: planSummary, withMaskInstruction: withMaskInstruction, migrateProject: migrateProject
  };
});

/* 介面文字（繁體中文 / English）。新增字串時兩種語言都要補上。 */
(function (global) {
  'use strict';

  const STRINGS = {
    zh: {
      'app.title': '香蕉熟度辨識',
      'app.subtitle': 'HSV 色彩 + 褐斑比例 · Bayes / k-NN / 決策樹',
      'app.description': '用手機照片判斷香蕉熟度：未熟、成熟、過熟、腐爛',
      'lang.switch': 'English',
      'lang.switchLabel': '切換為英文',

      'nav.detect': '辨識', 'nav.data': '訓練資料', 'nav.eval': '評估', 'nav.main': '主選單',

      'cls.unripe': '未熟', 'cls.ripe': '成熟', 'cls.overripe': '過熟', 'cls.rotten': '腐爛',
      'advice.unripe': '果皮偏綠，建議常溫放 2–4 天再吃。',
      'advice.ripe': '黃色果皮，現在正好吃！',
      'advice.overripe': '黃中帶褐斑，香甜軟熟，適合做香蕉蛋糕或果昔。',
      'advice.rotten': '大部分褐/黑色，若有異味或出水請勿食用。',

      'model.bayes': 'Gaussian Bayes', 'model.knn': 'k-NN (k=5)', 'model.tree': '決策樹',
      'feat.0': '平均色相 H', 'feat.1': '平均飽和度 S', 'feat.2': '平均明度 V', 'feat.3': '褐斑比例',

      'detect.camera': '拍照', 'detect.upload': '上傳圖片', 'detect.classifier': '分類器',
      'detect.emptyTitle': '拍一張香蕉的照片',
      'detect.tip1': '使用<b>白色或素色背景</b>，香蕉不要碰到照片邊緣',
      'detect.tip2': '室內均勻光線，避免強烈陰影與反光',
      'detect.tip3': '同一張照片可放多根香蕉，會分別辨識',
      'detect.tip4': '電腦上也可以直接按 Ctrl+V（Mac：⌘V）貼上剪貼簿的圖片',
      'detect.paste': '貼上圖片',
      'paste.iosHint': '👆 請點一下按鈕旁跳出的「貼上」小氣泡',
      'paste.noImage': '剪貼簿裡沒有圖片，請先複製一張圖片',
      'paste.zone': '瀏覽器沒有開放直接讀取剪貼簿。請長按（電腦按右鍵）這個框，選「貼上」；電腦也可以直接按 Ctrl+V。',
      'detect.overlay': '顯示遮罩與褐斑',
      'detect.regions': '偵測到 {n} 個香蕉區域',
      'detect.modelNote': '{model}・訓練資料：{source}',
      'detect.noBanana': '照片中找不到香蕉。請改用白色或素色背景，並讓香蕉完整入鏡、不要碰到照片邊緣。',
      'detect.badImage': '無法讀取這個圖片格式',
      'detect.conf.bayes': '後驗機率', 'detect.conf.knn': '鄰居得票', 'detect.conf.tree': '葉節點比例',
      'detect.why': '色相直方圖與決策樹路徑',
      'detect.histNote': '16 bins，0°–360°（綠 ≈ 70–100°、黃 ≈ 45–60°、褐 ≈ 20–40°）',
      'detect.thisPhoto': '本照片 {v}',
      'detect.singleNode': '決策樹只有一個節點',
      'detect.labelPrompt': '結果正確嗎？選擇正確的類別，加入訓練資料：',
      'detect.added': '已加入「{cls}」・共 {n} 筆資料',
      'detect.notBanana': '不像香蕉',
      'detect.noneLike': '找到物體，但形狀或顏色不像香蕉',
      'detect.reason.color': '顏色不像香蕉（香蕉是綠、黃或褐色）。如果背景是彩色的，請改用白色背景。',
      'detect.reason.round': '形狀太圓又太飽滿，比較像柳丁、檸檬或其他圓形物體。',
      'detect.reason.thin': '形狀比香蕉細長太多，比較像筆或筷子。',
      'detect.reason.straight': '長條形但完全沒有彎曲，比較像小黃瓜或棒子。',
      'detect.reason.background': '背景太雜，看起來不是放在白色或素色背景上拍的香蕉。',
      'detect.reason.cropped': '物體被照片邊緣切到。請讓香蕉完整入鏡，不要碰到照片邊緣。',
      'detect.reason.small': '物體太小。請靠近一點拍。',
      'detect.reason.features': '顏色與褐斑的組合和每一種熟度的香蕉都差太多。',
      'detect.rejectNote': '檢查項目：長寬比、實心度（面積 ÷ 凸包面積）、香蕉顏色比例，以及 H、S、V、褐斑與最接近熟度類別的標準化距離（香蕉通常 < 4）。',
      'detect.forceClassify': '這是香蕉，仍然判定',
      'shape.elongation': '長寬比', 'shape.solidity': '實心度', 'shape.colorFit': '香蕉顏色', 'shape.dist': '特徵距離',

      'source.mixed': '內建預設 + 我的資料', 'source.mine': '只用我的資料', 'source.builtin': '只用內建預設',
      'source.summary': '{label}（共 {n} 筆，其中自拍 {own} 筆{pub}）{fallback}',
      'source.public': '、公開資料 {n} 筆',
      'source.fallback': '・自拍資料不足，已加入內建資料',
      'source.current': '目前：{text}',

      'data.title': '訓練資料',
      'data.intro': '計畫每類 20–30 張照片。資料只存在這支手機的瀏覽器裡，可匯出備份。',
      'data.useFor': '訓練時使用',
      'data.opt.auto': '自動',
      'data.autoHint': '自動：每類都有 ≥ 5 筆我的資料時，就不再使用內建預設。',
      'data.opt.mixed': '內建預設 + 我的資料', 'data.opt.mine': '只用我的資料', 'data.opt.builtin': '只用內建預設',
      'data.count': '{n} 筆',
      'data.batchTitle': '批次加入照片',
      'data.batchIntro': '先選類別，再一次選多張同一熟度的照片。每張照片中的每根香蕉都會成為一筆資料。',
      'data.batchPick': '選擇照片…',
      'data.batchProgress': '處理中 {i} / {n}…',
      'data.batchDone': '已加入 {n} 筆「{cls}」',
      'data.batchSkipped': '，{n} 張找不到香蕉已略過',
      'data.mine': '我的資料', 'data.filterLabel': '篩選類別', 'data.all': '全部',
      'data.empty': '還沒有資料。到「辨識」頁拍照後，點選正確的類別即可加入。',
      'data.publicTag': '公開',
      'data.delete': '刪除', 'data.deleted': '已刪除一筆資料',
      'data.backup': '備份', 'data.export': '匯出 JSON', 'data.import': '匯入 JSON', 'data.clear': '清除全部',
      'data.imported': '匯入 {n} 筆資料', 'data.importFail': '無法讀取這個 JSON 檔',
      'data.clearConfirm': '確定要刪除全部 {n} 筆資料嗎？建議先匯出備份。',
      'data.cleared': '已清除',
      'data.storageFull': '儲存空間不足，請先匯出備份後刪除部分資料',

      'eval.cvTitle': '5-fold 交叉驗證',
      'eval.cvIntro': '每個 fold 只用訓練 folds 估計標準化與模型參數；若拍攝日期 ≥ 5 天，同一天的照片會放在同一個 fold。',
      'eval.run': '執行評估', 'eval.running': '計算中…', 'eval.rerun': '重新評估',
      'eval.colClassifier': '分類器', 'eval.colColor': '色彩 (H,S,V)', 'eval.colFull': '色彩 + 褐斑',
      'eval.cm': '混淆矩陣', 'eval.predicted': '預測 →', 'eval.actual': '實際 ↓',
      'eval.meta': '資料：{source}・{k}-fold・{mode}',
      'eval.modeGroup': '依拍攝日分組（公開資料每張一組）', 'eval.modeStrat': '分層抽樣',
      'eval.needMore': '至少需要 5 筆資料才能評估',
      'eval.pcaTitle': 'PCA 2-D 投影',
      'eval.pcaIntro': '標準化後的四個特徵投影到前兩個主成分，檢查哪些類別重疊。',
      'eval.builtin': '內建預設', 'eval.currentPhoto': '✕ 目前照片',
      'eval.treeTitle': '決策樹規則',
      'eval.treeIf': '若 {name} ≤ {thr}：', 'eval.treeElse': '否則（{name} > {thr}）：',
      'eval.treeLeaf': '→ {cls}（{n} 筆，{p}）',
      'eval.bayesTitle': 'Gaussian Bayes 各類參數（MLE）',
      'eval.classN': '類別 (n)', 'eval.noData': '無資料',
    },

    en: {
      'app.title': 'Banana Ripeness',
      'app.subtitle': 'HSV colour + brown-spot ratio · Bayes / k-NN / Decision tree',
      'app.description': 'Tell banana ripeness from a phone photo: unripe, ripe, overripe or rotten',
      'lang.switch': '中文',
      'lang.switchLabel': 'Switch to Chinese',

      'nav.detect': 'Classify', 'nav.data': 'Training data', 'nav.eval': 'Evaluate', 'nav.main': 'Main menu',

      'cls.unripe': 'Unripe', 'cls.ripe': 'Ripe', 'cls.overripe': 'Overripe', 'cls.rotten': 'Rotten',
      'advice.unripe': 'Still greenish. Leave it at room temperature for 2–4 days.',
      'advice.ripe': 'Yellow peel. Perfect to eat now!',
      'advice.overripe': 'Yellow with brown spots. Sweet and soft, great for banana bread or smoothies.',
      'advice.rotten': 'Mostly brown/black. Do not eat it if it smells off or is leaking.',

      'model.bayes': 'Gaussian Bayes', 'model.knn': 'k-NN (k=5)', 'model.tree': 'Decision tree',
      'feat.0': 'Mean hue H', 'feat.1': 'Mean saturation S', 'feat.2': 'Mean value V', 'feat.3': 'Brown-spot ratio',

      'detect.camera': 'Take photo', 'detect.upload': 'Upload image', 'detect.classifier': 'Classifier',
      'detect.emptyTitle': 'Take a photo of a banana',
      'detect.tip1': 'Use a <b>white or plain background</b>; keep the banana away from the photo edges',
      'detect.tip2': 'Even indoor light; avoid strong shadows and glare',
      'detect.tip3': 'Several bananas in one photo are classified separately',
      'detect.tip4': 'On a computer you can also press Ctrl+V (Mac: ⌘V) to paste an image from the clipboard',
      'detect.paste': 'Paste image',
      'paste.iosHint': '👆 Tap the small “Paste” bubble that pops up next to the button',
      'paste.noImage': 'There is no image on the clipboard. Copy an image first.',
      'paste.zone': 'The browser does not allow reading the clipboard directly. Long-press (or right-click) this box and choose “Paste”; on a computer you can also press Ctrl+V.',
      'detect.overlay': 'Show mask and brown spots',
      'detect.regions': '{n} banana region(s) found',
      'detect.modelNote': '{model} · Training data: {source}',
      'detect.noBanana': 'No banana found. Use a white or plain background, and keep the whole banana in frame without touching the edges.',
      'detect.badImage': 'This image format cannot be read',
      'detect.conf.bayes': 'posterior', 'detect.conf.knn': 'neighbour votes', 'detect.conf.tree': 'leaf share',
      'detect.why': 'Hue histogram and decision-tree path',
      'detect.histNote': '16 bins, 0°–360° (green ≈ 70–100°, yellow ≈ 45–60°, brown ≈ 20–40°)',
      'detect.thisPhoto': 'this photo {v}',
      'detect.singleNode': 'The decision tree has a single node',
      'detect.labelPrompt': 'Is this right? Pick the correct class to add it to the training data:',
      'detect.added': 'Added as “{cls}” · {n} samples in total',
      'detect.notBanana': 'Not a banana',
      'detect.noneLike': 'Object found, but its shape or colour does not look like a banana',
      'detect.reason.color': 'The colour does not match a banana (green, yellow or brown). On a coloured background, switch to a white one.',
      'detect.reason.round': 'Too round and solid, more like an orange, a lemon or another round object.',
      'detect.reason.thin': 'Far thinner and longer than a banana, more like a pen or chopstick.',
      'detect.reason.straight': 'Long but perfectly straight, more like a cucumber or a stick.',
      'detect.reason.background': 'The background is busy; this does not look like a banana on a white or plain background.',
      'detect.reason.cropped': 'The object is cut off by the photo edge. Keep the whole banana in frame, away from the edges.',
      'detect.reason.small': 'The object is too small. Move closer.',
      'detect.reason.features': 'Its colour and spot pattern are far from every ripeness class.',
      'detect.rejectNote': 'Checks: elongation, solidity (area ÷ convex-hull area), share of banana-coloured pixels, and the standardized distance of H, S, V and spots to the nearest ripeness class (bananas are usually < 4).',
      'detect.forceClassify': 'It is a banana: classify anyway',
      'shape.elongation': 'Elongation', 'shape.solidity': 'Solidity', 'shape.colorFit': 'Banana colour', 'shape.dist': 'Feature distance',

      'source.mixed': 'Built-in defaults + my data', 'source.mine': 'My data only', 'source.builtin': 'Built-in defaults only',
      'source.summary': '{label} ({n} samples: {own} own photos{pub}){fallback}',
      'source.public': ', {n} public',
      'source.fallback': ' · not enough own data, built-in data added',
      'source.current': 'Now: {text}',

      'data.title': 'Training data',
      'data.intro': 'Aim for 20–30 photos per class. Data stays in this phone’s browser only; export it to back it up.',
      'data.useFor': 'Train with',
      'data.opt.auto': 'Auto',
      'data.autoHint': 'Auto: built-in defaults are dropped once every class has ≥ 5 of my samples.',
      'data.opt.mixed': 'Built-in defaults + my data', 'data.opt.mine': 'My data only', 'data.opt.builtin': 'Built-in defaults only',
      'data.count': '{n}',
      'data.batchTitle': 'Add photos in bulk',
      'data.batchIntro': 'Pick a class, then select several photos of the same ripeness. Every banana in every photo becomes one sample.',
      'data.batchPick': 'Choose photos…',
      'data.batchProgress': 'Processing {i} / {n}…',
      'data.batchDone': 'Added {n} sample(s) as “{cls}”',
      'data.batchSkipped': '; skipped {n} photo(s) with no banana found',
      'data.mine': 'My data', 'data.filterLabel': 'Filter by class', 'data.all': 'All',
      'data.empty': 'No data yet. Classify a photo on the Classify tab, then tap the correct class to add it.',
      'data.publicTag': 'public',
      'data.delete': 'Delete', 'data.deleted': 'Sample deleted',
      'data.backup': 'Backup', 'data.export': 'Export JSON', 'data.import': 'Import JSON', 'data.clear': 'Clear all',
      'data.imported': 'Imported {n} sample(s)', 'data.importFail': 'Could not read this JSON file',
      'data.clearConfirm': 'Delete all {n} samples? Consider exporting a backup first.',
      'data.cleared': 'Cleared',
      'data.storageFull': 'Storage is full. Export a backup, then delete some samples.',

      'eval.cvTitle': '5-fold cross-validation',
      'eval.cvIntro': 'Scaling and model parameters are fitted on the training folds only. With photos from ≥ 5 different days, each day’s photos stay in one fold.',
      'eval.run': 'Run evaluation', 'eval.running': 'Computing…', 'eval.rerun': 'Run again',
      'eval.colClassifier': 'Classifier', 'eval.colColor': 'Colour (H,S,V)', 'eval.colFull': 'Colour + spots',
      'eval.cm': 'Confusion matrix', 'eval.predicted': 'Predicted →', 'eval.actual': 'Actual ↓',
      'eval.meta': 'Data: {source} · {k}-fold · {mode}',
      'eval.modeGroup': 'grouped by photo day (each public image on its own)', 'eval.modeStrat': 'stratified',
      'eval.needMore': 'At least 5 samples are needed to evaluate',
      'eval.pcaTitle': 'PCA 2-D projection',
      'eval.pcaIntro': 'The four standardized features projected onto the first two principal components, to see which classes overlap.',
      'eval.builtin': 'built-in default', 'eval.currentPhoto': '✕ current photo',
      'eval.treeTitle': 'Decision-tree rules',
      'eval.treeIf': 'If {name} ≤ {thr}:', 'eval.treeElse': 'Else ({name} > {thr}):',
      'eval.treeLeaf': '→ {cls} ({n} samples, {p})',
      'eval.bayesTitle': 'Gaussian Bayes class parameters (MLE)',
      'eval.classN': 'Class (n)', 'eval.noData': 'no data',
    },
  };

  const LANG_KEY = 'banana-ripeness-lang';
  let lang = localStorage.getItem(LANG_KEY) ||
    ((navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en');
  if (!STRINGS[lang]) lang = 'zh';

  function t(key, params) {
    let s = STRINGS[lang][key] ?? STRINGS.zh[key] ?? key;
    if (params) s = s.replace(/\{(\w+)\}/g, (_, k) => (k in params ? params[k] : `{${k}}`));
    return s;
  }

  // 套用到靜態 HTML：data-i18n → textContent，data-i18n-html → innerHTML，
  // data-i18n-attr="attr:key;attr2:key2" → 屬性
  function apply(root = document) {
    document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : 'en';
    document.title = t('app.title');
    const desc = document.querySelector('meta[name=description]');
    if (desc) desc.content = t('app.description');
    root.querySelectorAll('[data-i18n]').forEach((e) => { e.textContent = t(e.dataset.i18n); });
    root.querySelectorAll('[data-i18n-html]').forEach((e) => { e.innerHTML = t(e.dataset.i18nHtml); });
    root.querySelectorAll('[data-i18n-attr]').forEach((e) => {
      for (const pair of e.dataset.i18nAttr.split(';')) {
        const [attr, key] = pair.split(':');
        e.setAttribute(attr, t(key));
      }
    });
  }

  function setLang(l) {
    lang = STRINGS[l] ? l : 'zh';
    localStorage.setItem(LANG_KEY, lang);
    apply();
  }

  global.I18N = { t, apply, setLang, get lang() { return lang; }, STRINGS };
})(window);

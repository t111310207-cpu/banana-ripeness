/* 香蕉熟度辨識 — UI 與資料管理 */
(function () {
  'use strict';
  const F = window.BananaFeatures;
  const ML = window.BananaML;

  const CLASS_INFO = {
    unripe:   { zh: '未熟', en: 'Unripe',   color: '#6f9e33', advice: '果皮偏綠，建議常溫放 2–4 天再吃。' },
    ripe:     { zh: '成熟', en: 'Ripe',     color: '#e9b90f', advice: '黃色果皮，現在正好吃！' },
    overripe: { zh: '過熟', en: 'Overripe', color: '#c07f24', advice: '黃中帶褐斑，香甜軟熟，適合做香蕉蛋糕或果昔。' },
    rotten:   { zh: '腐爛', en: 'Rotten',   color: '#4a3426', advice: '大部分褐/黑色，若有異味或出水請勿食用。' },
  };
  const MODEL_NAMES = { bayes: 'Gaussian Bayes', knn: 'k-NN (k=5)', tree: '決策樹' };
  const STORE_KEY = 'banana-ripeness-samples-v1';
  const SETTINGS_KEY = 'banana-ripeness-settings-v1';
  const DISPLAY_MAX = 960;
  const BUILTIN = ML.builtinSamples();

  const $ = (s) => document.querySelector(s);
  const el = (tag, attrs = {}, html = '') => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'style') e.style.cssText = v; else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
    }
    if (html) e.innerHTML = html;
    return e;
  };
  const pct = (v) => `${Math.round(v * 100)}%`;
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  // ---------------- 狀態 ----------------
  let samples = loadSamples();
  let settings = Object.assign({ model: 'bayes', source: 'auto' }, safeJSON(localStorage.getItem(SETTINGS_KEY)));
  let models = null;   // { bayes, knn, tree, info }
  let current = null;  // 目前辨識的照片 { analysis, displayCanvas, scale, results }
  let batchClass = 'ripe';

  function safeJSON(s) { try { return JSON.parse(s) || {}; } catch { return {}; } }
  function loadSamples() {
    try { const a = JSON.parse(localStorage.getItem(STORE_KEY)); return Array.isArray(a) ? a : []; }
    catch { return []; }
  }
  function saveSamples() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(samples)); }
    catch (e) { toast('儲存空間不足，請先匯出備份後刪除部分資料'); }
    models = null;
  }
  function saveSettings() { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  // ---------------- 訓練集 ----------------
  function mineAsTraining() {
    return samples.map((s) => ({ f: s.f, y: ML.CLASSES.indexOf(s.label), group: s.date, id: s.id }));
  }
  function minePerClass() {
    const c = Object.fromEntries(ML.CLASSES.map((k) => [k, 0]));
    samples.forEach((s) => { c[s.label]++; });
    return c;
  }
  function resolveSource() {
    if (settings.source !== 'auto') return settings.source;
    const c = minePerClass();
    return ML.CLASSES.every((k) => c[k] >= 5) ? 'mine' : 'mixed';
  }
  function trainingSet() {
    const src = resolveSource();
    const mine = mineAsTraining();
    if (src === 'mine' && mine.length >= 2) return { data: mine, src };
    if (src === 'builtin') return { data: BUILTIN, src };
    if (src === 'mine') return { data: BUILTIN.concat(mine), src: 'mixed', fallback: true };
    return { data: BUILTIN.concat(mine), src };
  }
  function getModels() {
    if (models) return models;
    const { data, src, fallback } = trainingSet();
    const X = data.map((s) => s.f), y = data.map((s) => s.y);
    models = {
      bayes: ML.makeModel('bayes').fit(X, y),
      knn: ML.makeModel('knn').fit(X, y),
      tree: ML.makeModel('tree').fit(X, y),
      info: { n: data.length, src, fallback, nMine: data.filter((s) => !s.builtin).length },
    };
    return models;
  }
  function sourceText(info) {
    const label = { mixed: '內建預設 + 我的資料', mine: '只用我的資料', builtin: '只用內建預設' }[info.src];
    return `${label}（共 ${info.n} 筆，其中自拍 ${info.nMine} 筆）${info.fallback ? '・自拍資料不足，已加入內建資料' : ''}`;
  }

  // ---------------- 影像載入 ----------------
  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('無法讀取這個圖片格式')); };
      img.src = url;
    });
  }
  function drawScaled(img, maxSide) {
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    const s = Math.min(1, maxSide / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w0 * s));
    c.height = Math.max(1, Math.round(h0 * s));
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  async function analyzeFile(file) {
    const img = await loadImage(file);
    const display = drawScaled(img, DISPLAY_MAX);
    const small = drawScaled(display, F.CONFIG.analysisMaxSide);
    const data = small.getContext('2d').getImageData(0, 0, small.width, small.height);
    const analysis = F.analyze(data);
    return { analysis, display, scale: display.width / small.width };
  }
  function regionThumb(display, region, scale) {
    const pad = 6;
    const x0 = Math.max(0, (region.bbox.x0 - pad) * scale), y0 = Math.max(0, (region.bbox.y0 - pad) * scale);
    const x1 = Math.min(display.width, (region.bbox.x1 + pad + 1) * scale), y1 = Math.min(display.height, (region.bbox.y1 + pad + 1) * scale);
    const side = Math.max(x1 - x0, y1 - y0);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const c = document.createElement('canvas');
    c.width = c.height = 112;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 112, 112);
    ctx.drawImage(display, cx - side / 2, cy - side / 2, side, side, 0, 0, 112, 112);
    return c.toDataURL('image/jpeg', 0.72);
  }

  // ---------------- 辨識 ----------------
  function classify(features) {
    const m = getModels();
    const out = {};
    for (const k of ['bayes', 'knn', 'tree']) {
      const p = m[k].predictProba(features);
      out[k] = { probs: p, cls: ML.CLASSES[ML.argmax(p)] };
    }
    out.treePath = m.tree.explain(features);
    out.neighbors = m.knn.neighbors(features).length;
    return out;
  }

  async function handlePhoto(file) {
    if (!file) return;
    $('#detect-empty').hidden = true;
    $('#detect-error').hidden = true;
    $('#detect-result').hidden = false;
    $('#region-list').innerHTML = '<div class="spinner"></div>';
    try {
      const r = await analyzeFile(file);
      current = { ...r, labeled: {} };
      if (!r.analysis.regions.length) {
        $('#detect-result').hidden = true;
        showError('照片中找不到香蕉。請改用白色或素色背景，並讓香蕉完整入鏡、不要碰到照片邊緣。');
        return;
      }
      renderDetect();
    } catch (e) {
      $('#detect-result').hidden = true;
      showError(e.message || String(e));
    }
  }
  function showError(msg) {
    const box = $('#detect-error');
    box.textContent = msg;
    box.hidden = false;
  }

  function renderPhoto() {
    if (!current) return;
    const { analysis: a, display, scale } = current;
    const cv = $('#photo-canvas');
    cv.width = display.width; cv.height = display.height;
    const ctx = cv.getContext('2d');
    ctx.drawImage(display, 0, 0);
    if (!$('#toggle-overlay').checked) return;

    // 疊圖：背景變暗、輪廓、褐斑以紅色標示（在分析解析度畫好再放大）
    const ov = document.createElement('canvas');
    ov.width = a.width; ov.height = a.height;
    const octx = ov.getContext('2d');
    const img = octx.createImageData(a.width, a.height);
    const regionByLabel = new Map(a.regions.map((r) => [r.label, r]));
    const w = a.width;
    for (let i = 0; i < a.labels.length; i++) {
      const l = a.labels[i];
      const reg = regionByLabel.get(l);
      const o = 4 * i;
      if (!reg) { img.data[o + 3] = 80; continue; }
      const x = i % w;
      const edge = (x > 0 && a.labels[i - 1] !== l) || (x < w - 1 && a.labels[i + 1] !== l) ||
                   a.labels[i - w] !== l || a.labels[i + w] !== l;
      if (edge) {
        const col = hexToRgb(CLASS_INFO[current.results[reg.id].cls].color);
        img.data.set([col[0], col[1], col[2], 255], o);
      } else if (a.spotMask[i]) {
        img.data.set([235, 40, 40, 120], o);
      }
    }
    octx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(ov, 0, 0, cv.width, cv.height);
    ctx.imageSmoothingEnabled = true;

    for (const reg of a.regions) {
      const x = reg.cx * scale, y = reg.cy * scale;
      const rad = Math.max(14, cv.width / 34);
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fillStyle = CLASS_INFO[current.results[reg.id].cls].color;
      ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = `700 ${Math.round(rad * 1.1)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(reg.id), x, y + 1);
    }
  }
  function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }

  function renderDetect() {
    if (!current) return;
    const a = current.analysis;
    current.results = {};
    for (const reg of a.regions) {
      const res = classify(reg.features);
      res.cls = res[settings.model].cls;
      current.results[reg.id] = res;
    }
    renderPhoto();

    const m = getModels();
    $('#photo-meta').textContent = `偵測到 ${a.regions.length} 個香蕉區域`;
    $('#model-note').textContent = `${MODEL_NAMES[settings.model]}・訓練資料：${sourceText(m.info)}`;

    const list = $('#region-list');
    list.innerHTML = '';
    for (const reg of a.regions) list.appendChild(regionCard(reg, current.results[reg.id]));
  }

  function regionCard(reg, res) {
    const main = res[settings.model];
    const info = CLASS_INFO[main.cls];
    const conf = Math.max(...main.probs);
    const [h, s, v, spot] = reg.features;
    const card = el('div', { className: 'card result', style: `--cls:${info.color}` });

    const bars = ML.CLASSES.map((k, i) => `
      <div class="bar" style="--c:${CLASS_INFO[k].color}">
        <span>${CLASS_INFO[k].zh}</span>
        <div class="track"><div class="fill" style="width:${(main.probs[i] * 100).toFixed(1)}%"></div></div>
        <span class="pct">${pct(main.probs[i])}</span>
      </div>`).join('');

    const compare = ['bayes', 'knn', 'tree'].map((k) =>
      `<span class="pill" style="--c:${CLASS_INFO[res[k].cls].color}">${MODEL_NAMES[k]}：<b>${CLASS_INFO[res[k].cls].zh}</b></span>`).join('');

    const hist = reg.hist16.map((p, i) =>
      `<span title="${(i * 22.5).toFixed(0)}°–${((i + 1) * 22.5).toFixed(0)}°" style="height:${Math.max(2, p * 100)}%;background:hsl(${i * 22.5 + 11} 70% 50%)"></span>`).join('');

    const path = res.treePath.map((p) =>
      `<li>${ML.FEATURE_NAMES[p.feature]} ${p.left ? '≤' : '>'} ${fmtFeature(p.feature, p.thr)}（本照片 ${fmtFeature(p.feature, reg.features[p.feature])}）</li>`).join('');

    card.innerHTML = `
      <div class="result-head">
        <div class="region-no">${reg.id}</div>
        <div class="result-title">
          <div class="cls">${info.zh}<span class="en">${info.en}</span></div>
          <div class="advice">${info.advice}</div>
        </div>
        <div class="conf">${pct(conf)}<small>${settings.model === 'knn' ? '鄰居得票' : settings.model === 'tree' ? '葉節點比例' : '後驗機率'}</small></div>
      </div>
      <div class="bars">${bars}</div>
      <div class="compare">${compare}</div>
      <div class="feat-grid">
        <div class="feat"><div class="v">${h.toFixed(1)}°</div><div class="k">平均色相 H</div></div>
        <div class="feat"><div class="v">${s.toFixed(2)}</div><div class="k">平均飽和度 S</div></div>
        <div class="feat"><div class="v">${v.toFixed(2)}</div><div class="k">平均明度 V</div></div>
        <div class="feat"><div class="v">${pct(spot)}</div><div class="k">褐斑比例</div></div>
      </div>
      <details class="why">
        <summary>色相直方圖與決策樹路徑</summary>
        <div class="hue-hist">${hist}</div>
        <div class="small">16 bins，0°–360°（綠 ≈ 70–100°、黃 ≈ 45–60°、褐 ≈ 20–40°）</div>
        <ul>${path || '<li>決策樹只有一個節點</li>'}</ul>
      </details>
      <div class="label-row">
        <p>結果正確嗎？選擇正確的類別，加入訓練資料：</p>
        <div class="chips"></div>
      </div>`;

    const chips = card.querySelector('.chips');
    for (const k of ML.CLASSES) {
      const b = el('button', { className: 'chip', style: `--c:${CLASS_INFO[k].color}`, type: 'button' }, CLASS_INFO[k].zh);
      if (current.labeled[reg.id] === k) b.classList.add('on');
      if (current.labeled[reg.id]) b.classList.add('done');
      b.addEventListener('click', () => {
        addSample(reg, k, current.display, current.scale);
        current.labeled[reg.id] = k;
        chips.querySelectorAll('.chip').forEach((c) => c.classList.add('done'));
        b.classList.add('on');
        toast(`已加入「${CLASS_INFO[k].zh}」・共 ${samples.length} 筆自拍資料`);
      });
      chips.appendChild(b);
    }
    return card;
  }
  function fmtFeature(j, v) {
    if (j === 0) return `${v.toFixed(1)}°`;
    if (j === 3) return pct(v);
    return v.toFixed(2);
  }

  function addSample(reg, label, display, scale) {
    samples.push({
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      label,
      f: reg.features.map((v) => +v.toFixed(5)),
      date: today(),
      thumb: regionThumb(display, reg, scale),
    });
    saveSamples();
    renderData();
  }

  // ---------------- 訓練資料頁 ----------------
  function renderData() {
    const counts = minePerClass();
    const max = Math.max(30, ...Object.values(counts));
    $('#class-counts').innerHTML = ML.CLASSES.map((k) => `
      <div class="count-row" style="--c:${CLASS_INFO[k].color}">
        <span>${CLASS_INFO[k].zh}</span>
        <div class="track"><div class="fill" style="width:${(counts[k] / max) * 100}%"></div><div class="goal" style="left:${(20 / max) * 100}%"></div></div>
        <span class="n">${counts[k]} 筆</span>
      </div>`).join('');

    $('#source-select').value = settings.source;
    $('#source-note').textContent = `目前：${sourceText(getModels().info)}`;

    const filter = $('#filter-class').value;
    const grid = $('#sample-grid');
    grid.innerHTML = '';
    const shown = samples.filter((s) => filter === 'all' || s.label === filter).slice().reverse();
    for (const s of shown) {
      const info = CLASS_INFO[s.label];
      const d = el('div', { className: 'sample', style: `--c:${info.color}`, title: s.f.map((v, j) => `${ML.FEATURE_NAMES[j]} ${fmtFeature(j, v)}`).join('\n') });
      d.innerHTML = `<img src="${s.thumb}" alt="${info.zh}"><span class="tag">${info.zh}</span><span class="date">${s.date.slice(5)}</span>`;
      const del = el('button', { className: 'del', type: 'button', ariaLabel: '刪除' }, '×');
      del.addEventListener('click', () => {
        samples = samples.filter((t) => t.id !== s.id);
        saveSamples();
        renderData();
        toast('已刪除一筆資料');
      });
      d.appendChild(del);
      grid.appendChild(d);
    }
    $('#sample-empty').hidden = shown.length > 0;
  }

  async function handleBatch(files) {
    const status = $('#batch-status');
    let added = 0, skipped = 0;
    for (let i = 0; i < files.length; i++) {
      status.textContent = `處理中 ${i + 1} / ${files.length}…`;
      try {
        const r = await analyzeFile(files[i]);
        if (!r.analysis.regions.length) { skipped++; continue; }
        for (const reg of r.analysis.regions) {
          samples.push({
            id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
            label: batchClass,
            f: reg.features.map((v) => +v.toFixed(5)),
            date: dateOf(files[i]),
            thumb: regionThumb(r.display, reg, r.scale),
          });
          added++;
        }
      } catch { skipped++; }
    }
    saveSamples();
    renderData();
    status.textContent = `已加入 ${added} 筆「${CLASS_INFO[batchClass].zh}」${skipped ? `，${skipped} 張找不到香蕉已略過` : ''}`;
  }
  // 批次匯入時用檔案修改日期當拍攝日（同一天的照片在交叉驗證時放同一個 fold）
  function dateOf(file) {
    if (!file.lastModified) return today();
    const d = new Date(file.lastModified);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // ---------------- 評估頁 ----------------
  let lastEval = null;
  function runEval() {
    const { data, src } = trainingSet();
    if (data.length < 5) { toast('至少需要 5 筆資料才能評估'); return; }
    const rows = {};
    for (const k of ['bayes', 'knn', 'tree']) {
      rows[k] = {
        color: ML.crossValidate(data, k, { featureIdx: [0, 1, 2] }),
        full: ML.crossValidate(data, k),
      };
    }
    lastEval = rows;
    const best = Math.max(...Object.values(rows).map((r) => r.full.acc));
    $('#acc-body').innerHTML = Object.entries(rows).map(([k, r]) => `
      <tr><td>${MODEL_NAMES[k]}</td><td>${pct(r.color.acc)}</td><td class="${r.full.acc === best ? 'best' : ''}">${pct(r.full.acc)}</td></tr>`).join('');
    const any = rows.bayes.full;
    $('#eval-meta').textContent = `資料：${sourceText({ ...getModels().info, src })}・${any.k}-fold・${any.mode === 'group' ? '依拍攝日分組' : '分層抽樣'}`;
    $('#eval-out').hidden = false;
    renderCM();
  }
  function renderCM() {
    if (!lastEval) return;
    const { cm } = lastEval[$('#cm-model').value].full;
    let html = '<table class="cm"><tr><th></th><th colspan="4" class="axis">預測 →</th></tr><tr><th class="axis">實際 ↓</th>';
    html += ML.CLASSES.map((k) => `<th>${CLASS_INFO[k].zh}</th>`).join('') + '</tr>';
    cm.forEach((row, i) => {
      const tot = row.reduce((a, b) => a + b, 0) || 1;
      html += `<tr><th>${CLASS_INFO[ML.CLASSES[i]].zh}</th>`;
      html += row.map((v, j) => {
        const a = v / tot;
        const bg = i === j ? `rgba(111,158,51,${0.12 + a * 0.75})` : v ? `rgba(194,65,45,${0.1 + a * 0.7})` : '#f7f3e8';
        return `<td style="background:${bg};color:${a > 0.55 ? '#fff' : 'inherit'}">${v}</td>`;
      }).join('') + '</tr>';
    });
    $('#cm-wrap').innerHTML = html + '</table>';
  }

  function renderPCA() {
    const { data } = trainingSet();
    const cv = $('#pca-canvas');
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (data.length < 3) return;
    const pca = ML.pca2(data.map((s) => s.f));
    const pts = pca.points;
    if (current) for (const reg of current.analysis.regions) pts.push(pca.project(reg.features));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const pad = 40;
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const sx = (x) => pad + ((x - x0) / (x1 - x0 || 1)) * (cv.width - 2 * pad);
    const sy = (y) => cv.height - pad - ((y - y0) / (y1 - y0 || 1)) * (cv.height - 2 * pad);

    ctx.strokeStyle = '#e6dcc4'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad, cv.height - pad); ctx.lineTo(cv.width - pad / 2, cv.height - pad);
    ctx.moveTo(pad, cv.height - pad); ctx.lineTo(pad, pad / 2); ctx.stroke();
    ctx.fillStyle = '#7d735f'; ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(`PC1 (${pct(pca.explained[0])})`, cv.width - 130, cv.height - 14);
    ctx.save(); ctx.translate(16, 120); ctx.rotate(-Math.PI / 2); ctx.fillText(`PC2 (${pct(pca.explained[1])})`, 0, 0); ctx.restore();

    data.forEach((s, i) => {
      const c = CLASS_INFO[ML.CLASSES[s.y]].color;
      ctx.beginPath();
      ctx.arc(sx(pts[i][0]), sy(pts[i][1]), s.builtin ? 4 : 6, 0, Math.PI * 2);
      if (s.builtin) { ctx.strokeStyle = c; ctx.lineWidth = 1.5; ctx.stroke(); }
      else { ctx.fillStyle = c; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); }
    });
    for (let i = data.length; i < pts.length; i++) {
      const x = sx(pts[i][0]), y = sy(pts[i][1]);
      ctx.strokeStyle = '#c2412d'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x - 8, y - 8); ctx.lineTo(x + 8, y + 8); ctx.moveTo(x + 8, y - 8); ctx.lineTo(x - 8, y + 8); ctx.stroke();
    }
    $('#pca-legend').innerHTML = ML.CLASSES.map((k) => `<span><i style="--c:${CLASS_INFO[k].color}"></i>${CLASS_INFO[k].zh}</span>`).join('') +
      '<span><i class="ring" style="--c:#7d735f"></i>內建預設</span>' + (current ? '<span style="color:#c2412d">✕ 目前照片</span>' : '');
  }

  function renderTree() {
    const tree = getModels().tree;
    const lines = [];
    const walk = (node, indent) => {
      if (!node.left) {
        const k = ML.argmax(node.probs);
        lines.push(`${indent}→ ${CLASS_INFO[ML.CLASSES[k]].zh}（${node.n} 筆，${pct(node.probs[k])}）`);
        return;
      }
      const name = ML.FEATURE_NAMES[node.feature], thr = fmtFeature(node.feature, node.thr);
      lines.push(`${indent}若 ${name} ≤ ${thr}：`);
      walk(node.left, indent + '   ');
      lines.push(`${indent}否則（${name} > ${thr}）：`);
      walk(node.right, indent + '   ');
    };
    walk(tree.root, '');
    $('#tree-rules').textContent = lines.join('\n');
  }

  function renderBayesParams() {
    const sum = getModels().bayes.summary();
    let html = '<table class="param-table"><tr><th>類別 (n)</th>' + ML.FEATURE_NAMES.map((n) => `<th>${n}</th>`).join('') + '</tr>';
    sum.forEach((p, c) => {
      const info = CLASS_INFO[ML.CLASSES[c]];
      if (!p) { html += `<tr><td style="color:${info.color}">${info.zh} (0)</td><td colspan="4">無資料</td></tr>`; return; }
      html += `<tr><td style="color:${info.color};font-weight:700">${info.zh} (${p.n})</td>` +
        p.mean.map((m, j) => `<td>${fmtFeature(j, m)}<br><span class="muted">± ${fmtFeature(j, p.std[j])}</span></td>`).join('') + '</tr>';
    });
    $('#bayes-params').innerHTML = html + '</table>';
  }

  function renderEvalView() {
    renderPCA();
    renderTree();
    renderBayesParams();
  }

  // ---------------- 事件 ----------------
  function bind() {
    document.querySelectorAll('.tabbar button').forEach((b) => b.addEventListener('click', () => {
      document.querySelectorAll('.tabbar button').forEach((x) => x.classList.toggle('on', x === b));
      document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === b.dataset.view));
      if (b.dataset.view === 'view-data') renderData();
      if (b.dataset.view === 'view-eval') renderEvalView();
      window.scrollTo({ top: 0 });
    }));

    for (const id of ['#input-camera', '#input-upload']) {
      $(id).addEventListener('change', (e) => { handlePhoto(e.target.files[0]); e.target.value = ''; });
    }

    document.querySelectorAll('#model-seg button').forEach((b) => {
      b.classList.toggle('on', b.dataset.model === settings.model);
      b.addEventListener('click', () => {
        settings.model = b.dataset.model; saveSettings();
        document.querySelectorAll('#model-seg button').forEach((x) => x.classList.toggle('on', x === b));
        renderDetect();
      });
    });
    $('#toggle-overlay').addEventListener('change', renderPhoto);

    $('#source-select').addEventListener('change', (e) => {
      settings.source = e.target.value; saveSettings(); models = null; lastEval = null;
      $('#eval-out').hidden = true;
      renderData();
    });

    const bc = $('#batch-class');
    for (const k of ML.CLASSES) {
      const b = el('button', { className: 'chip' + (k === batchClass ? ' on' : ''), type: 'button', style: `--c:${CLASS_INFO[k].color}` }, CLASS_INFO[k].zh);
      b.addEventListener('click', () => { batchClass = k; bc.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === b)); });
      bc.appendChild(b);
    }
    $('#input-batch').addEventListener('change', (e) => { handleBatch([...e.target.files]); e.target.value = ''; });

    const fc = $('#filter-class');
    for (const k of ML.CLASSES) fc.appendChild(el('option', { value: k, textContent: CLASS_INFO[k].zh }));
    fc.addEventListener('change', renderData);

    $('#btn-export').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ app: 'banana-ripeness', version: 1, exported: new Date().toISOString(), samples }, null, 1)], { type: 'application/json' });
      const a = el('a', { href: URL.createObjectURL(blob), download: `banana-samples-${today()}.json` });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
    $('#input-import').addEventListener('change', async (e) => {
      const file = e.target.files[0]; e.target.value = '';
      if (!file) return;
      try {
        const obj = JSON.parse(await file.text());
        const list = Array.isArray(obj) ? obj : obj.samples;
        const valid = (list || []).filter((s) => s && ML.CLASSES.includes(s.label) && Array.isArray(s.f) && s.f.length === 4 && s.f.every(Number.isFinite));
        const have = new Set(samples.map((s) => s.id));
        const fresh = valid.filter((s) => !have.has(s.id)).map((s) => ({ id: s.id || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, label: s.label, f: s.f, date: s.date || today(), thumb: s.thumb || '' }));
        samples = samples.concat(fresh);
        saveSamples(); renderData();
        toast(`匯入 ${fresh.length} 筆資料`);
      } catch { toast('無法讀取這個 JSON 檔'); }
    });
    $('#btn-clear').addEventListener('click', () => {
      if (!samples.length) return;
      if (!confirm(`確定要刪除全部 ${samples.length} 筆自拍資料嗎？建議先匯出備份。`)) return;
      samples = []; saveSamples(); renderData(); toast('已清除');
    });

    $('#btn-eval').addEventListener('click', () => {
      $('#btn-eval').textContent = '計算中…';
      setTimeout(() => { runEval(); renderEvalView(); $('#btn-eval').textContent = '重新評估'; }, 30);
    });
    $('#cm-model').addEventListener('change', renderCM);
  }

  bind();
  renderData();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();

/*
 * 特徵擷取：手機照片 → 去背 → RGB 轉 HSV → 每根香蕉區域的特徵
 *   features = [平均色相 H(度), 平均飽和度 S, 平均明度 V, 褐斑比例]
 * 另外計算 16-bin 色相直方圖（提案中的 peel colour 描述，僅供顯示）。
 *
 * 只依賴 {data, width, height} 形式的 ImageData，可在瀏覽器或 Node 測試。
 */
(function (global) {
  'use strict';

  const CONFIG = {
    analysisMaxSide: 320,   // 分析時把照片縮到最長邊 320 px
    // --- 背景門檻（以邊框像素估計背景色） ---
    bgSatMargin: 0.18,      // 飽和度比背景高出這麼多 → 前景
    bgMinDist: 35,          // 且 RGB 距離至少這麼大
    darkRatio: 0.45,        // 明度低於背景明度 × 此值 → 前景（黑/褐色果皮）
    coloredBgSat: 0.25,     // 背景飽和度高於此值時視為彩色背景
    coloredBgDist: 70,      // 彩色背景時只用 RGB 距離判斷
    morphRadius: 2,         // 開/閉運算次數（3x3）
    // --- 以背景做白平衡（背景非彩色時） ---
    whiteBalance: true,
    wbTarget: 240,          // 把背景各通道拉到 240
    wbMinGain: 0.8,
    wbMaxGain: 2.5,
    // --- 褐斑（暗色像素）判斷 ---
    // 褐斑必須「偏褐色」：香蕉側面背光的陰影雖然暗，但色相和果皮一樣（黃綠），不算褐斑
    spotHue: 40,            // 色相 < 40°（或 > 330°）的褐色系像素，且
    spotV: 0.42,            //   V < 0.42（深褐），或
    spotBrownV: 0.58,       //   V < 0.58 且
    spotBrownS: 0.30,       //   S > 0.30（中褐）
    spotBlackV: 0.15,       // 幾乎全黑的像素不論色相都算
    // --- 區域篩選 ---
    minRegionFrac: 0.004,   // 區域面積至少佔整張圖 0.4%
    minRegionRel: 0.15,     // 且至少為最大區域的 15%
    maxRegions: 6,
    // --- 是否像香蕉（形狀 + 顏色） ---
    shapeHueMin: 10,        // 香蕉色相範圍（褐～黃～綠）
    shapeHueMax: 110,
    shapeMinS: 0.15,        // 色相範圍內且飽和度 > 此值才算
    shapeDarkV: 0.35,       // 很暗的像素（腐爛黑褐）不論色相都算
    minColorFit: 0.6,       // 符合顏色的像素比例至少要這麼多
    roundElongation: 1.8,   // 長寬比 < 此值且
    roundSolidity: 0.95,    //   實心度 > 此值 → 圓而實心，不像香蕉（柳丁、檸檬、人臉）
    straightElongation: 2.5, // 長寬比 > 此值且
    straightSolidity: 0.98, //   實心度 > 此值 → 筆直的長條（小黃瓜、棒子）；公開資料 621 根完整香蕉中 0 根
    maxElongation: 12,      // 長寬比 > 此值 → 太細長
    minBgUniform: 0.45,     // 邊框像素中與背景色相近（RGB 距離 < 40）的比例至少要這麼多（風景照多在 0.4 以下）
    minObjectFrac: 0.015,   // 區域至少佔整張圖 1.5% 才判定
    maxClassDist: 4.5,      // 與最近熟度類別的標準化距離上限
  };

  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d > 1e-6) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return [h, max === 0 ? 0 : d / max, max];
  }

  function median(arr) {
    const a = Float64Array.from(arr).sort();
    return a.length ? a[a.length >> 1] : 0;
  }

  // 3x3 侵蝕 / 膨脹（圖外視為 0）
  function erode(m, w, h) {
    const out = new Uint8Array(m.length);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!m[i]) continue;
        if (m[i - 1] && m[i + 1] && m[i - w] && m[i + w] &&
            m[i - w - 1] && m[i - w + 1] && m[i + w - 1] && m[i + w + 1]) out[i] = 1;
      }
    }
    return out;
  }

  function dilate(m, w, h) {
    const out = new Uint8Array(m.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!m[i]) continue;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            out[yy * w + xx] = 1;
          }
        }
      }
    }
    return out;
  }

  function repeat(fn, m, w, h, k) {
    for (let i = 0; i < k; i++) m = fn(m, w, h);
    return m;
  }

  // 從邊框往內淹沒背景，淹不到的洞（香蕉內的褐斑、反光）補成前景
  function fillHoles(m, w, h) {
    const reach = new Uint8Array(m.length);
    const stack = [];
    const seed = (i) => { if (!m[i] && !reach[i]) { reach[i] = 1; stack.push(i); } };
    for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
    while (stack.length) {
      const i = stack.pop();
      const x = i % w, y = (i - x) / w;
      if (x > 0) seed(i - 1);
      if (x < w - 1) seed(i + 1);
      if (y > 0) seed(i - w);
      if (y < h - 1) seed(i + w);
    }
    const out = new Uint8Array(m.length);
    for (let i = 0; i < m.length; i++) out[i] = reach[i] ? 0 : 1;
    return out;
  }

  // 4-連通標記
  function labelComponents(m, w, h) {
    const labels = new Int32Array(m.length);
    const sizes = [0];
    let next = 0;
    const stack = [];
    for (let s = 0; s < m.length; s++) {
      if (!m[s] || labels[s]) continue;
      next++;
      let size = 0;
      labels[s] = next;
      stack.push(s);
      while (stack.length) {
        const i = stack.pop();
        size++;
        const x = i % w, y = (i - x) / w;
        const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
        for (const j of nb) {
          if (j >= 0 && m[j] && !labels[j]) { labels[j] = next; stack.push(j); }
        }
      }
      sizes.push(size);
    }
    return { labels, sizes };
  }

  function isSpot(h, s, v) {
    if (v < CONFIG.spotBlackV) return true;
    const brownish = h < CONFIG.spotHue || h > 330;
    return brownish && (v < CONFIG.spotV || (v < CONFIG.spotBrownV && s > CONFIG.spotBrownS));
  }

  // 香蕉可能出現的顏色（白平衡後）：綠～黃～褐的色相，或很暗（腐爛的黑褐色）
  function isBananaColor(h, s, v) {
    if (v < CONFIG.shapeDarkV) return true;
    return s > CONFIG.shapeMinS && h >= CONFIG.shapeHueMin && h <= CONFIG.shapeHueMax;
  }

  // 凸包面積（Andrew monotone chain；點取每一列最左、最右的像素）
  function hullArea(pts) {
    if (pts.length < 3) return 0;
    pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [], upper = [];
    for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
    const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
    let A = 0;
    for (let i = 0; i < hull.length; i++) { const p = hull[i], q = hull[(i + 1) % hull.length]; A += p[0] * q[1] - q[0] * p[1]; }
    return Math.abs(A) / 2;
  }

  /**
   * 形狀與顏色描述子，用來判斷「這個區域像不像香蕉」：
   *  elongation 長寬比 = sqrt(λ1/λ2)（像素座標共變異數的特徵值）
   *  solidity   實心度 = 面積 / 凸包面積（彎曲的香蕉、張開的一串會小於 1）
   *  colorFit   顏色符合比例（綠、黃、褐或很暗的像素比例）
   */
  function shapeOf(a, w, h) {
    const n = a.n, mx = a.sx / n, my = a.sy / n;
    const cxx = a.sxx / n - mx * mx, cyy = a.syy / n - my * my, cxy = a.sxy / n - mx * my;
    const tr = cxx + cyy, det = cxx * cyy - cxy * cxy;
    const disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
    const l1 = tr / 2 + disc, l2 = Math.max(1e-6, tr / 2 - disc);
    const pts = [];
    // 像素格的四個角都納入，避免細長區域的凸包面積被低估
    for (const [y, x0] of a.rowMin) { const x1 = a.rowMax.get(y); pts.push([x0, y], [x0, y + 1], [x1 + 1, y], [x1 + 1, y + 1]); }
    const hull = hullArea(pts);
    return {
      elongation: Math.sqrt(l1 / l2),
      solidity: hull > 0 ? Math.min(1, n / hull) : 1,
      colorFit: a.color / n,
      areaFrac: n / (w * h),
      // 碰到幾個影像邊緣：香蕉被裁切時，看到的形狀不完整
      edges: (a.x0 <= 3) + (a.y0 <= 3) + (a.x1 >= w - 4) + (a.y1 >= h - 4),   // 形態學會讓邊緣內縮幾 px
    };
  }

  /**
   * 與最接近的熟度類別的距離：各特徵以該類標準差標準化後的歐氏距離（對角 Mahalanobis）。
   * 四個特徵都落在某一類附近才算像香蕉；離所有類別都很遠（例如藍天、膚色、草地）就拒絕判定。
   */
  function classDistance(features, priors) {
    let best = Infinity;
    for (const k of Object.keys(priors)) {
      const { mean, std } = priors[k];
      let d = 0;
      for (let j = 0; j < mean.length; j++) { const z = (features[j] - mean[j]) / std[j]; d += z * z; }
      best = Math.min(best, Math.sqrt(d));
    }
    return best;
  }

  /**
   * 判斷區域是否像香蕉。回傳 { ok, reason, dist }。依序檢查：
   *  background 背景太雜（不是白色或素色背景，例如風景照、室內照）
   *  cropped    區域碰到兩個以上的照片邊緣（物體沒有完整入鏡）
   *  small      區域太小
   *  color      符合香蕉顏色（綠、黃、褐、很暗）的像素太少（例如紅蘋果、藍色杯子）
   *  features   H、S、V、褐斑四個特徵離每個熟度類別都太遠（priors 為各類平均與標準差）
   *  thin       遠比香蕉細長（例如筆、筷子）
   *  round      長寬比小又幾乎沒有凹陷（例如柳丁、檸檬、人臉）
   *  straight   長條但完全沒有彎曲（例如小黃瓜）
   *  只碰到一個邊緣時形狀可能不完整，略過 round / straight 兩項。
   */
  function bananaCheck(region, background, priors) {
    // 也接受直接傳入 shape（舊的呼叫方式），避免新舊檔案混用時檢查失效
    const shape = region && (region.shape || (region.elongation !== undefined ? region : null));
    if (!shape) return { ok: true, reason: null, dist: 0 };
    const no = (reason, dist = 0) => ({ ok: false, reason, dist });
    if (background && background.uniform < CONFIG.minBgUniform) return no('background');
    if (shape.edges >= 2) return no('cropped');
    if (shape.areaFrac < CONFIG.minObjectFrac) return no('small');
    if (shape.colorFit < CONFIG.minColorFit) return no('color');
    const dist = priors && region.features ? classDistance(region.features, priors) : 0;
    if (dist > CONFIG.maxClassDist) return no('features', dist);
    if (shape.elongation > CONFIG.maxElongation) return no('thin', dist);
    if (shape.edges === 0) {
      if (shape.elongation < CONFIG.roundElongation && shape.solidity > CONFIG.roundSolidity) return no('round', dist);
      if (shape.elongation > CONFIG.straightElongation && shape.solidity > CONFIG.straightSolidity) return no('straight', dist);
    }
    return { ok: true, reason: null, dist };
  }

  /**
   * 分析一張 ImageData。
   * 回傳 { width, height, labels, spotMask, background, regions:[{ id, label, area,
   *        features:[H,S,V,spot], hist16, bbox:{x0,y0,x1,y1}, cx, cy }] }
   */
  function analyze(img) {
    const { data, width: w, height: h } = img;
    const n = w * h;
    const H = new Float32Array(n), S = new Float32Array(n), V = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const hsv = rgbToHsv(data[4 * i], data[4 * i + 1], data[4 * i + 2]);
      H[i] = hsv[0]; S[i] = hsv[1]; V[i] = hsv[2];
    }

    // 1) 以邊框（外圈 2px）中位數估計背景色
    const br = [], bgc = [], bb = [], bs = [], bv = [];
    const addB = (i) => { br.push(data[4 * i]); bgc.push(data[4 * i + 1]); bb.push(data[4 * i + 2]); bs.push(S[i]); bv.push(V[i]); };
    for (let k = 0; k < 2; k++) {
      for (let x = 0; x < w; x++) { addB(k * w + x); addB((h - 1 - k) * w + x); }
      for (let y = 0; y < h; y++) { addB(y * w + k); addB(y * w + w - 1 - k); }
    }
    const bg = { r: median(br), g: median(bgc), b: median(bb), s: median(bs), v: median(bv) };
    const colored = bg.s > CONFIG.coloredBgSat;
    // 背景是否單純：邊框像素有多少比例接近背景色
    let near = 0;
    for (let k = 0; k < br.length; k++) {
      const dr = br[k] - bg.r, dg = bgc[k] - bg.g, db = bb[k] - bg.b;
      if (dr * dr + dg * dg + db * db < 1600) near++;
    }
    bg.uniform = near / br.length;

    // 2) 背景門檻 → 前景遮罩
    let fg = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const dr = data[4 * i] - bg.r, dg = data[4 * i + 1] - bg.g, db = data[4 * i + 2] - bg.b;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      if (colored) fg[i] = dist > CONFIG.coloredBgDist ? 1 : 0;
      else fg[i] = ((S[i] - bg.s > CONFIG.bgSatMargin && dist > CONFIG.bgMinDist) ||
                    V[i] < bg.v * CONFIG.darkRatio) ? 1 : 0;
    }

    // 3) 形態學：開運算去雜點、閉運算補縫、補洞
    const r = CONFIG.morphRadius;
    fg = repeat(dilate, repeat(erode, fg, w, h, r), w, h, r);
    fg = repeat(erode, repeat(dilate, fg, w, h, r), w, h, r);
    fg = fillHoles(fg, w, h);

    // 4) 連通區域 → 每根香蕉（或一串）一個區域
    const { labels, sizes } = labelComponents(fg, w, h);
    const largest = Math.max(0, ...sizes.slice(1));
    const minArea = Math.max(n * CONFIG.minRegionFrac, largest * CONFIG.minRegionRel);
    const keep = [];
    for (let l = 1; l < sizes.length; l++) if (sizes[l] >= minArea) keep.push(l);
    keep.sort((a, b) => sizes[b] - sizes[a]);
    keep.length = Math.min(keep.length, CONFIG.maxRegions);

    // 5) 以白色背景做白平衡 + 曝光校正：把背景色拉回白色，再重新計算 HSV。
    //    室內光偏暗或偏色時，果皮的 H/V 與褐斑判斷才不會跟著飄。
    let gain = [1, 1, 1];
    if (CONFIG.whiteBalance && !colored) {
      gain = [bg.r, bg.g, bg.b].map((c) => Math.min(CONFIG.wbMaxGain, Math.max(CONFIG.wbMinGain, CONFIG.wbTarget / Math.max(1, c))));
      for (let i = 0; i < n; i++) {
        const hsv = rgbToHsv(Math.min(255, data[4 * i] * gain[0]), Math.min(255, data[4 * i + 1] * gain[1]), Math.min(255, data[4 * i + 2] * gain[2]));
        H[i] = hsv[0]; S[i] = hsv[1]; V[i] = hsv[2];
      }
    }
    bg.gain = gain;

    // 6) 每個區域的特徵
    const idx = new Map(keep.map((l, k) => [l, k]));
    const acc = keep.map(() => ({ cos: 0, sin: 0, s: 0, v: 0, spot: 0, n: 0, sx: 0, sy: 0,
      sxx: 0, syy: 0, sxy: 0, color: 0, rowMin: new Map(), rowMax: new Map(),
      hist: new Array(16).fill(0), x0: w, y0: h, x1: 0, y1: 0 }));
    const spotMask = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const k = idx.get(labels[i]);
      if (k === undefined) continue;
      const a = acc[k];
      const rad = H[i] * Math.PI / 180;
      a.cos += Math.cos(rad); a.sin += Math.sin(rad);
      a.s += S[i]; a.v += V[i]; a.n++;
      a.hist[Math.min(15, Math.floor(H[i] / 22.5))]++;
      if (isSpot(H[i], S[i], V[i])) { a.spot++; spotMask[i] = 1; }
      const x = i % w, y = (i - x) / w;
      a.sx += x; a.sy += y;
      a.sxx += x * x; a.syy += y * y; a.sxy += x * y;
      if (isBananaColor(H[i], S[i], V[i])) a.color++;
      if (!a.rowMin.has(y) || x < a.rowMin.get(y)) a.rowMin.set(y, x);
      if (!a.rowMax.has(y) || x > a.rowMax.get(y)) a.rowMax.set(y, x);
      if (x < a.x0) a.x0 = x; if (x > a.x1) a.x1 = x;
      if (y < a.y0) a.y0 = y; if (y > a.y1) a.y1 = y;
    }

    const regions = keep.map((l, k) => {
      const a = acc[k];
      let meanH = Math.atan2(a.sin, a.cos) * 180 / Math.PI;
      if (meanH < 0) meanH += 360;
      if (meanH > 300) meanH -= 360;   // 偏紅的色相以負值表示，避免 359° 與 1° 相距很遠
      return {
        id: k + 1,
        label: l,
        area: a.n,
        features: [meanH, a.s / a.n, a.v / a.n, a.spot / a.n],
        hist16: a.hist.map((c) => c / a.n),
        bbox: { x0: a.x0, y0: a.y0, x1: a.x1, y1: a.y1 },
        cx: a.sx / a.n,
        cy: a.sy / a.n,
        shape: shapeOf(a, w, h),
      };
    });

    return { width: w, height: h, labels, spotMask, background: bg, regions };
  }

  const api = { CONFIG, rgbToHsv, analyze, bananaCheck, classDistance };
  global.BananaFeatures = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

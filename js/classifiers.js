/*
 * 分類器（全部在手機上訓練與預測）：
 *   - Gaussian Bayes（MLE 估計各類平均與共變異數）
 *   - k-NN（標準化特徵）
 *   - Decision Tree（CART / Gini，淺樹，不需標準化）
 * 以及 5-fold 交叉驗證、混淆矩陣、PCA 2-D 投影、內建預設資料。
 */
(function (global) {
  'use strict';

  const CLASSES = ['unripe', 'ripe', 'overripe', 'rotten'];
  const FEATURE_NAMES = ['平均色相 H', '平均飽和度 S', '平均明度 V', '褐斑比例'];
  const C = CLASSES.length;

  // ---------- 小工具 ----------
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gaussian(rand) {
    let u = 0, v = 0;
    while (u === 0) u = rand();
    while (v === 0) v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  function shuffle(arr, rand) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  // ---------- 標準化（只用訓練資料估計） ----------
  function fitScaler(X) {
    const d = X[0].length, n = X.length;
    const mu = new Array(d).fill(0), sd = new Array(d).fill(0);
    for (const x of X) for (let j = 0; j < d; j++) mu[j] += x[j] / n;
    for (const x of X) for (let j = 0; j < d; j++) sd[j] += (x[j] - mu[j]) ** 2 / n;
    for (let j = 0; j < d; j++) sd[j] = Math.sqrt(sd[j]) || 1;
    return { mu, sd, transform: (x) => x.map((v, j) => (v - mu[j]) / sd[j]) };
  }

  // ---------- 線性代數 ----------
  function cholesky(A) {
    const n = A.length;
    const L = A.map(() => new Array(n).fill(0));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let s = A[i][j];
        for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
        if (i === j) {
          if (s <= 1e-12) return null;
          L[i][i] = Math.sqrt(s);
        } else {
          L[i][j] = s / L[j][j];
        }
      }
    }
    return L;
  }
  // 回傳 (x-mu)^T Σ^-1 (x-mu) 以及 log|Σ|
  function mahalanobis(L, diff) {
    const n = diff.length, z = new Array(n);
    for (let i = 0; i < n; i++) {
      let s = diff[i];
      for (let k = 0; k < i; k++) s -= L[i][k] * z[k];
      z[i] = s / L[i][i];
    }
    let q = 0, logdet = 0;
    for (let i = 0; i < n; i++) { q += z[i] * z[i]; logdet += 2 * Math.log(L[i][i]); }
    return { q, logdet };
  }
  function covariance(Z, mu) {
    const d = mu.length, S = mu.map(() => new Array(d).fill(0));
    for (const z of Z) for (let i = 0; i < d; i++) for (let j = 0; j < d; j++)
      S[i][j] += (z[i] - mu[i]) * (z[j] - mu[j]) / Z.length;   // MLE：除以 n
    return S;
  }
  function softmaxLog(logs) {
    const m = Math.max(...logs.filter(Number.isFinite));
    const e = logs.map((l) => (Number.isFinite(l) ? Math.exp(l - m) : 0));
    const s = e.reduce((a, b) => a + b, 0);
    return e.map((v) => v / s);
  }

  // ---------- Gaussian Bayes ----------
  class GaussianBayes {
    constructor() { this.name = 'bayes'; }
    fit(X, y) {
      this.scaler = fitScaler(X);
      const Z = X.map(this.scaler.transform);
      const d = Z[0].length;
      const groups = CLASSES.map((_, c) => Z.filter((_, i) => y[i] === c));
      const mus = groups.map((g) => (g.length ? g.reduce((a, z) => a.map((v, j) => v + z[j] / g.length), new Array(d).fill(0)) : null));
      // 合併（pooled）共變異數，用於樣本太少的類別
      let P = Array.from({ length: d }, () => new Array(d).fill(0)), total = 0;
      groups.forEach((g, c) => {
        if (!g.length) return;
        const S = covariance(g, mus[c]);
        for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) P[i][j] += S[i][j] * g.length;
        total += g.length;
      });
      P = P.map((row) => row.map((v) => v / Math.max(1, total)));
      this.params = groups.map((g, c) => {
        if (!g.length) return null;
        const S = covariance(g, mus[c]);
        // 樣本少時往 pooled 收縮，再加小量 ridge 讓矩陣可逆
        const a = g.length > 2 * d ? 0.05 : g.length > d ? 0.4 : 1;
        const R = S.map((row, i) => row.map((v, j) => (1 - a) * v + a * P[i][j] + (i === j ? 0.02 : 0)));
        let L = cholesky(R);
        if (!L) L = cholesky(R.map((row, i) => row.map((v, j) => v + (i === j ? 0.5 : 0))));
        return { mu: mus[c], cov: R, L, n: g.length };
      });
      return this;
    }
    predictProba(x) {
      const z = this.scaler.transform(x);
      const logs = this.params.map((p) => {
        if (!p || !p.L) return -Infinity;
        const { q, logdet } = mahalanobis(p.L, z.map((v, j) => v - p.mu[j]));
        return -0.5 * q - 0.5 * logdet;   // 等先驗（各類別照片數盡量平衡）
      });
      return softmaxLog(logs);
    }
    // 顯示用：還原為原始尺度的各類平均與標準差
    summary() {
      return this.params.map((p) => p && {
        n: p.n,
        mean: p.mu.map((v, j) => v * this.scaler.sd[j] + this.scaler.mu[j]),
        std: p.cov.map((row, j) => Math.sqrt(row[j]) * this.scaler.sd[j]),
      });
    }
  }

  // ---------- k-NN ----------
  class KNN {
    constructor(k = 5) { this.name = 'knn'; this.k = k; }
    fit(X, y) {
      this.scaler = fitScaler(X);
      this.Z = X.map(this.scaler.transform);
      this.y = y.slice();
      return this;
    }
    neighbors(x) {
      const z = this.scaler.transform(x);
      const ds = this.Z.map((t, i) => ({ i, d: Math.hypot(...t.map((v, j) => v - z[j])) }));
      ds.sort((a, b) => a.d - b.d);
      return ds.slice(0, Math.min(this.k, ds.length));
    }
    predictProba(x) {
      const nb = this.neighbors(x);
      const p = new Array(C).fill(0);
      for (const { i } of nb) p[this.y[i]] += 1 / nb.length;
      // 平票時以距離最近的鄰居打破
      const max = Math.max(...p);
      if (p.filter((v) => v === max).length > 1) {
        const first = nb.find(({ i }) => p[this.y[i]] === max);
        p[this.y[first.i]] += 1e-6;
        const s = p.reduce((a, b) => a + b, 0);
        return p.map((v) => v / s);
      }
      return p;
    }
  }

  // ---------- Decision Tree (CART, Gini) ----------
  function gini(counts, n) {
    if (!n) return 0;
    let s = 1;
    for (const c of counts) s -= (c / n) ** 2;
    return s;
  }
  function countsOf(idx, y) {
    const c = new Array(C).fill(0);
    for (const i of idx) c[y[i]]++;
    return c;
  }

  class DecisionTree {
    constructor({ maxDepth = 3, minLeaf = 2, minGain = 0.01 } = {}) {
      this.name = 'tree';
      Object.assign(this, { maxDepth, minLeaf, minGain });
    }
    fit(X, y, featureIdx) {
      this.X = X; this.y = y;
      this.featureIdx = featureIdx || X[0].map((_, j) => j);
      this.root = this.build(X.map((_, i) => i), 0);
      delete this.X; delete this.y;
      return this;
    }
    build(idx, depth) {
      const { X, y } = this;
      const counts = countsOf(idx, y);
      const n = idx.length;
      const node = { n, counts, probs: counts.map((c) => c / n) };
      const imp = gini(counts, n);
      if (depth >= this.maxDepth || n < 2 * this.minLeaf || imp === 0) return node;

      let best = null;
      for (const f of this.featureIdx) {
        const sorted = idx.slice().sort((a, b) => X[a][f] - X[b][f]);
        const left = new Array(C).fill(0), right = counts.slice();
        for (let k = 0; k < n - 1; k++) {
          const c = y[sorted[k]];
          left[c]++; right[c]--;
          const nl = k + 1, nr = n - nl;
          const v1 = X[sorted[k]][f], v2 = X[sorted[k + 1]][f];
          if (v1 === v2 || nl < this.minLeaf || nr < this.minLeaf) continue;
          const g = imp - (nl / n) * gini(left, nl) - (nr / n) * gini(right, nr);
          if (!best || g > best.gain) best = { gain: g, f, thr: (v1 + v2) / 2 };
        }
      }
      // 分裂幾乎不降低不純度時就停止
      if (!best || best.gain < this.minGain) return node;
      node.feature = best.f;
      node.thr = best.thr;
      node.left = this.build(idx.filter((i) => X[i][best.f] <= best.thr), depth + 1);
      node.right = this.build(idx.filter((i) => X[i][best.f] > best.thr), depth + 1);
      return node;
    }
    leaf(x) {
      let node = this.root;
      const path = [];
      while (node.left) {
        const goLeft = x[node.feature] <= node.thr;
        path.push({ feature: node.feature, thr: node.thr, left: goLeft });
        node = goLeft ? node.left : node.right;
      }
      return { node, path };
    }
    predictProba(x) { return this.leaf(x).node.probs.slice(); }
    explain(x) { return this.leaf(x).path; }
  }

  function makeModel(name) {
    if (name === 'knn') return new KNN(5);
    if (name === 'tree') return new DecisionTree();
    return new GaussianBayes();
  }

  const argmax = (p) => p.reduce((bi, v, i) => (v > p[bi] ? i : bi), 0);

  // ---------- 交叉驗證 ----------
  /**
   * samples: [{ f:[...], y:int, group:string }]
   * 若不同 group（拍攝日）數量 ≥ k，採 group k-fold（同一天的照片放同一 fold）；
   * 否則採分層 k-fold。每個 fold 只用訓練 folds 去 fit 模型與標準化。
   */
  function makeFolds(samples, k, seed = 7) {
    const rand = mulberry32(seed);
    const fold = new Array(samples.length);
    const groups = [...new Set(samples.map((s) => s.group))];
    if (groups.length >= k) {
      shuffle(groups.sort(), rand);
      // 依大小貪婪分配，讓各 fold 數量接近
      const size = {};
      samples.forEach((s) => { size[s.group] = (size[s.group] || 0) + 1; });
      groups.sort((a, b) => size[b] - size[a]);
      const load = new Array(k).fill(0), gf = {};
      for (const g of groups) {
        const f = load.indexOf(Math.min(...load));
        gf[g] = f; load[f] += size[g];
      }
      samples.forEach((s, i) => { fold[i] = gf[s.group]; });
      return { fold, mode: 'group' };
    }
    let offset = 0;
    for (let c = 0; c < C; c++) {
      const idx = shuffle(samples.map((s, i) => (s.y === c ? i : -1)).filter((i) => i >= 0), rand);
      idx.forEach((i, r) => { fold[i] = (r + offset) % k; });
      offset += idx.length;
    }
    return { fold, mode: 'stratified' };
  }

  function crossValidate(samples, modelName, { k = 5, featureIdx = null } = {}) {
    const n = samples.length;
    k = Math.min(k, n);
    const pick = (f) => (featureIdx ? featureIdx.map((j) => f[j]) : f);
    const { fold, mode } = makeFolds(samples, k);
    const cm = CLASSES.map(() => new Array(C).fill(0));
    let correct = 0, tested = 0;
    for (let f = 0; f < k; f++) {
      const tr = samples.filter((_, i) => fold[i] !== f);
      const te = samples.filter((_, i) => fold[i] === f);
      if (!te.length || tr.length < 2) continue;
      const model = makeModel(modelName).fit(tr.map((s) => pick(s.f)), tr.map((s) => s.y));
      for (const s of te) {
        const p = argmax(model.predictProba(pick(s.f)));
        cm[s.y][p]++;
        if (p === s.y) correct++;
        tested++;
      }
    }
    return { acc: tested ? correct / tested : NaN, cm, k, mode, tested };
  }

  // ---------- PCA（標準化後，Jacobi 求特徵向量） ----------
  function jacobiEigen(A) {
    const n = A.length;
    const a = A.map((r) => r.slice());
    const V = a.map((_, i) => a.map((_, j) => (i === j ? 1 : 0)));
    for (let sweep = 0; sweep < 50; sweep++) {
      let off = 0;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] ** 2;
      if (off < 1e-12) break;
      for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
        if (Math.abs(a[p][q]) < 1e-15) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = a[k][p], akq = a[k][q];
          a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p][k], aqk = a[q][k];
          a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = V[k][p], vkq = V[k][q];
          V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq;
        }
      }
    }
    const vals = a.map((r, i) => r[i]);
    const order = vals.map((_, i) => i).sort((i, j) => vals[j] - vals[i]);
    return { values: order.map((i) => vals[i]), vectors: order.map((i) => V.map((r) => r[i])) };
  }

  function pca2(X) {
    const scaler = fitScaler(X);
    const Z = X.map(scaler.transform);
    const S = covariance(Z, new Array(Z[0].length).fill(0));
    const { values, vectors } = jacobiEigen(S);
    const total = values.reduce((a, b) => a + b, 0) || 1;
    const proj = (x) => {
      const z = scaler.transform(x);
      return [0, 1].map((k) => vectors[k].reduce((s, v, j) => s + v * z[j], 0));
    };
    return { points: X.map(proj), project: proj, explained: values.slice(0, 2).map((v) => v / total), vectors: vectors.slice(0, 2) };
  }

  // ---------- 內建預設資料 ----------
  // 尚未有自拍資料集時使用：依「白色背景、室內光」下的果皮顏色常識設定各類的
  // 特徵分布（H 度數、S、V、褐斑比例的平均 ± 標準差），每類產生 30 筆。
  // 之後用 APP 自己拍照標記的資料即可取代。
  const DEFAULT_PRIORS = {
    unripe:   { mean: [75, 0.60, 0.60, 0.03], std: [8, 0.10, 0.10, 0.02] },
    ripe:     { mean: [50, 0.70, 0.78, 0.05], std: [5, 0.10, 0.08, 0.03] },
    overripe: { mean: [42, 0.62, 0.62, 0.25], std: [6, 0.10, 0.10, 0.08] },
    rotten:   { mean: [30, 0.45, 0.32, 0.70], std: [8, 0.12, 0.10, 0.15] },
  };
  function builtinSamples(perClass = 30, seed = 2026) {
    const rand = mulberry32(seed);
    const out = [];
    CLASSES.forEach((name, c) => {
      const { mean, std } = DEFAULT_PRIORS[name];
      for (let i = 0; i < perClass; i++) {
        const f = mean.map((m, j) => m + std[j] * gaussian(rand));
        f[1] = clamp(f[1], 0, 1); f[2] = clamp(f[2], 0, 1); f[3] = clamp(f[3], 0, 1);
        out.push({ f, y: c, group: `builtin-${name}-${i}`, builtin: true });
      }
    });
    return out;
  }

  const api = {
    CLASSES, FEATURE_NAMES, DEFAULT_PRIORS,
    GaussianBayes, KNN, DecisionTree, makeModel, argmax,
    crossValidate, makeFolds, pca2, fitScaler, builtinSamples,
  };
  global.BananaML = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

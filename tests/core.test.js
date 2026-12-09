// 用 Node 執行：node tests/core.test.js
const assert = require('assert');
const F = require('../js/features.js');
const ML = require('../js/classifiers.js');

// 合成照片：白底 + 一根香蕉（橢圓）+ 灰色陰影 + 可選褐斑
function makeImage(w, h, peel, spotFrac, spotColor = [90, 55, 25]) {
  const data = new Uint8ClampedArray(w * h * 4);
  let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 4 * (y * w + x);
    let c = [242, 240, 236];
    const sx = (x - w * 0.55) / (w * 0.35), sy = (y - h * 0.62) / (h * 0.18);
    if (sx * sx + sy * sy < 1) c = [170, 168, 165];            // 陰影
    const ex = (x - w / 2) / (w * 0.35), ey = (y - h / 2) / (h * 0.15);
    if (ex * ex + ey * ey < 1) c = rnd() < spotFrac ? spotColor : peel;
    const nz = () => Math.round((rnd() - 0.5) * 10);
    data[i] = c[0] + nz(); data[i + 1] = c[1] + nz(); data[i + 2] = c[2] + nz(); data[i + 3] = 255;
  }
  return { data, width: w, height: h };
}

const cases = [
  ['unripe', [110, 150, 45], 0.0],
  ['ripe', [235, 200, 50], 0.02],
  ['overripe', [215, 170, 60], 0.25],
  ['rotten', [80, 55, 30], 0.6],
];
const train = ML.builtinSamples();
const X = train.map((s) => s.f), y = train.map((s) => s.y);
const models = ['bayes', 'knn', 'tree'].map((n) => ML.makeModel(n).fit(X, y));

for (const [name, peel, spot] of cases) {
  const r = F.analyze(makeImage(240, 180, peel, spot));
  assert.strictEqual(r.regions.length, 1, `${name}: 應只偵測到 1 個區域，得到 ${r.regions.length}`);
  const reg = r.regions[0];
  const ellipse = Math.PI * (240 * 0.35) * (180 * 0.15);
  assert(Math.abs(reg.area - ellipse) / ellipse < 0.12, `${name}: 面積 ${reg.area} vs ${ellipse.toFixed(0)}（陰影不應算進去）`);
  const preds = models.map((m) => ML.CLASSES[ML.argmax(m.predictProba(reg.features))]);
  console.log(name.padEnd(9), reg.features.map((v) => v.toFixed(3)).join(' '), '→', preds.join(', '));
  assert.strictEqual(preds[0], name, `${name}: Bayes 預測為 ${preds[0]}`);
}

// 兩根香蕉 → 兩個區域
{
  const w = 300, h = 200, data = new Uint8ClampedArray(w * h * 4).fill(245);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 4 * (y * w + x);
    if (Math.hypot(x - 80, y - 100) < 40) data.set([110, 150, 45, 255], i);
    else if (Math.hypot(x - 220, y - 100) < 40) data.set([235, 200, 50, 255], i);
  }
  const r = F.analyze({ data, width: w, height: h });
  assert.strictEqual(r.regions.length, 2, '應偵測到 2 個區域');
}

// 空白照片 → 沒有區域
{
  const data = new Uint8ClampedArray(100 * 100 * 4).fill(240);
  assert.strictEqual(F.analyze({ data, width: 100, height: 100 }).regions.length, 0);
}

// 交叉驗證與 PCA
for (const n of ['bayes', 'knn', 'tree']) {
  const cv = ML.crossValidate(train, n);
  const cvColor = ML.crossValidate(train, n, { featureIdx: [0, 1, 2] });
  console.log(`CV ${n}: acc=${cv.acc.toFixed(3)} (色彩 only ${cvColor.acc.toFixed(3)}) mode=${cv.mode} tested=${cv.tested}`);
  assert.strictEqual(cv.tested, train.length);
  assert(cv.acc > 0.8);
}
const pca = ML.pca2(X);
assert(pca.explained[0] >= pca.explained[1] && pca.explained[0] + pca.explained[1] <= 1.0001);
console.log('PCA explained', pca.explained.map((v) => v.toFixed(3)));

// group k-fold：同一天的樣本必在同一 fold
{
  const s = train.map((t, i) => ({ ...t, group: 'day' + (i % 9) }));
  const { fold, mode } = ML.makeFolds(s, 5);
  assert.strictEqual(mode, 'group');
  const g = {};
  s.forEach((t, i) => { if (t.group in g) assert.strictEqual(g[t.group], fold[i]); g[t.group] = fold[i]; });
}

// 少量樣本也不會壞掉
{
  const few = [{ f: [50, .7, .8, .05], y: 1 }, { f: [75, .6, .6, .02], y: 0 }];
  for (const n of ['bayes', 'knn', 'tree']) {
    const p = ML.makeModel(n).fit(few.map((s) => s.f), few.map((s) => s.y)).predictProba([52, .7, .8, .05]);
    assert(p.every(Number.isFinite) && Math.abs(p.reduce((a, b) => a + b) - 1) < 1e-6, `${n}: ${p}`);
  }
}
console.log('全部測試通過');

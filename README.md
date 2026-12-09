# 香蕉熟度辨識 PWA

依照期中提案（pr_Proposal.pdf）與 hw#10 的流程實作的手機網頁 APP：

```
手機照片 → 背景門檻去背 → RGB 轉 HSV → 每根香蕉的特徵 → Gaussian Bayes / k-NN / 決策樹 → 熟度
```

- **特徵（4 個）**：平均色相 H、平均飽和度 S、平均明度 V、褐斑比例（香蕉內暗色/褐色像素 ÷ 香蕉像素）
- **類別**：未熟 / 成熟 / 過熟 / 腐爛
- **分類器**：Gaussian Bayes（MLE 平均與共變異數、等先驗）、k-NN（k=5，標準化特徵）、淺決策樹（CART/Gini，深度 3，分裂幾乎不降低不純度就停止）
- **評估**：5-fold 交叉驗證（拍攝日期 ≥ 5 天時同一天的照片放同一 fold）、混淆矩陣、「色彩 only vs 色彩 + 褐斑」比較、PCA 2-D 投影、決策樹規則、Bayes 各類參數
- 全部運算在手機上完成，照片不會上傳到任何伺服器

## 使用方式

1. **辨識**：按「拍照」、「上傳圖片」或「貼上圖片」（電腦也可直接 Ctrl+V）。建議白色/素色背景、室內均勻光線、香蕉不要碰到照片邊緣。同一張照片的多根香蕉會分別辨識（但互相接觸的香蕉會被當成同一個區域）。
   - **不是香蕉就不判定**：每個區域會先檢查形狀與顏色：長寬比 = √(λ₁/λ₂)（像素座標共變異數的特徵值）、實心度 = 面積 ÷ 凸包面積、香蕉顏色（綠／黃／褐或很暗）像素比例。顏色比例 < 60%、圓而實心（長寬比 < 1.8 且實心度 > 0.95）、筆直實心長條（長寬比 > 2.5 且實心度 > 0.98）或太細長（長寬比 > 12）時顯示「不像香蕉」，可按「這是香蕉，仍然判定」強制判定。區域碰到照片邊緣（特寫）時形狀不完整，只檢查顏色。門檻用公開資料校準：127 筆精選樣本全數通過；1,180 張公開照片中被擋下的 48 個區域多為紅色、深色背景造成的去背失敗。橘色、黃色的長條物（例如紅蘿蔔）仍可能被誤認為香蕉。
2. **加入訓練資料**：辨識結果下方點選正確的類別，該根香蕉的特徵與縮圖就會存起來；也可在「訓練資料」頁批次加入同一類別的多張照片。
3. **訓練來源**：一開始沒有自拍資料時使用「內建預設資料」（依果皮顏色常識產生的每類 30 筆，見 `js/classifiers.js` 的 `DEFAULT_PRIORS`），只是讓 APP 先能用的佔位參數。每類累積 ≥ 5 筆自拍資料後，「自動」模式會改成只用你們自己的資料。
4. **評估**：「評估」頁按「執行評估」即可看到交叉驗證準確率與混淆矩陣。
5. 資料存在手機瀏覽器的 localStorage，可用「匯出 JSON」備份、在另一支手機「匯入 JSON」。

## 放到手機上

這是純靜態網站（不需要後端），任選一種：

- **GitHub Pages / Netlify / Vercel（推薦）**：把整個 `banana-app` 資料夾上傳即可。網址是 HTTPS，手機瀏覽器開啟後可選「加到主畫面」安裝成 APP，並支援離線使用。
- **同一個 Wi-Fi 下測試**：在電腦上執行
  ```
  cd banana-app
  python -m http.server 8000
  ```
  手機開 `http://<電腦的區網 IP>:8000`。拍照與上傳都能用；但非 HTTPS 時無法「安裝」與離線快取。

## 檔案

| 檔案 | 內容 |
|---|---|
| `js/features.js` | 去背、形態學、連通區域、HSV 特徵、褐斑遮罩、色相直方圖（參數集中在 `CONFIG`） |
| `js/classifiers.js` | Gaussian Bayes、k-NN、決策樹、交叉驗證、PCA、內建預設資料 |
| `js/app.js` | 介面、資料儲存、匯入匯出 |
| `sw.js`, `manifest.json`, `icons/` | PWA 安裝與離線快取 |
| `tests/core.test.js` | `node tests/core.test.js`：用合成影像測試特徵與分類器 |
| `tests/samples/` | 測試用的合成香蕉照片（非真實照片） |

## 公開資料（選用）

`PR Final/datasets/public-samples.json`（不在這個 repo 內）是從公開資料集挑選並算好特徵的 127 筆樣本，可在「訓練資料 → 匯入 JSON」載入。
匯入的樣本縮圖右下角標示「公開」，交叉驗證時每張各自成一組，不跟自拍照片的拍攝日分組混在一起。

- 來源：[Banana Ripeness Classification](https://universe.roboflow.com/raresflow/banana-ripeness-classification-jbb6f) by RaresFlow, Roboflow Universe，授權 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- 類別對應：freshunripe+unripe → 未熟、freshripe+ripe → 成熟、overripe → 過熟、rotten → 腐爛
- 依提案定義人工篩選：去除香蕉不完整、深色背景的照片；「過熟」只留黃色帶褐斑的；「腐爛」只留大部分褐／黑的（排除局部傷口）
- 產生方式見 `PR Final/data-tools/`（`prepare_public.py`、`extract_features.js`）

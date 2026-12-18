# 旅程消費記錄 PWA

一個純前端、離線優先嘅旅程記帳 App，可加到 iPhone 主畫面。每筆消費可同時輸入人民幣（CNY）同港幣（HKD）實際金額，自動換算並寫入你自己的 Google Sheet。

> 呢個 repo **不含任何個人資料、Sheet ID 或部署網址**。所有連接設定由使用人自己填入。

## 功能

- 首頁：總支出卡、預算進度、分類統計、交易紀錄（可篩選／刪除）
- 統計：圓餅圖、分類排行、每日支出柱狀圖、實際平均匯率、付款人 AA 結算（邊個應俾返邊個）
- 記一筆：雙幣別同時輸入（CNY + HKD 實際值）、7 個分類、付款人／方式、日期、備註
- 離線優先：localStorage + 待同步隊列（新增同刪除都排隊），回線自動補傳；每筆有唯一 ID，重試唔會重複入賬
- iOS PWA：可加到主畫面、全螢幕、離線可用
- CSV 匯出、預算設定

## 架構

```
瀏覽器 (PWA, localStorage)
   ↓ text/plain POST（避 CORS 預檢）
Google Apps Script Web App
   ↓ SpreadsheetApp
你自己的 Google Sheet
```

## 設定步驟

### 1. 準備 Google Sheet

建立一個試算表，第一行表頭：

| 日期 | 項目 | 類別 | 金額 (HKD) | 金額 (CNY) | 付款人 | 付款方式 | 備註 | ID |
|---|---|---|---|---|---|---|---|---|

ID 欄由 App 自動維護（建議隱藏）；最底加一行「合計」都得，公式會由腳本自動維護，計晒合計以上所有行。付款人喺表入面可以用真名，喺 App 設定填返對應名（「我／同伴」喺表入面叫咩），AA 先計得啱；「公司」付款唔入 AA 同預算。

複製試算表網址入面嘅 ID（`docs.google.com/spreadsheets/d/` 後面嗰段）。

### 2. 部署 Apps Script

1. 去 [script.new](https://script.new)，貼上 `apps-script.gs` 全部內容，儲存
2. 編輯器左邊「設定」（Project Settings）→「指令碼屬性」（Script Properties）→ 新增 `SHEET_ID`，值填入上一步嘅試算表 ID；建議再新增 `SECRET`（自訂一條密鑰），App 連接時填同一條，冇密鑰嘅人攞到網址都讀寫唔到
3. 右上「部署」→「新增部署作業」→ 類型「網頁應用程式」
   - 執行身分：**我**
   - 誰可以存取：**任何人**
4. 授權（彈「未驗證應用程式」→「進階」→「前往…（不安全）」→ 允許）
5. 複製 `/exec` 結尾嘅網址

> ⚠️ 存取權設「任何人」代表攞到條網址嘅人可以讀、寫、刪你張 Sheet。設定 `SECRET` 之後要啱密鑰先得；無論點都唔好將條 `/exec` 網址公開或 commit 入 repo。

### 3. 設定 App

將 `index.html`、`sw.js`、`manifest.webmanifest`、`icon-180.png`、`icon-512.png` 部署到任何靜態 hosting（GitHub Pages、Vercel 等）。

開啟 App → 頂部「未連接 Sheet」→「連接」→ 貼入 `/exec` 網址、密鑰（有設定先填）同付款人名稱對應 →「測試並儲存」。

### 4. 加到 iPhone 主畫面

Safari 開啟 → 分享 → 「加入主畫面」。

## 開發

純靜態，無 build step。改完直接部署。`sw.js` 對導航請求用 network-first，確保改版後用戶睇到新版。

## 免責

個人專案，按需要自行修改。匯率預設 1 CNY ≈ 1.09 HKD，只作估算；實際金額由使用人逐筆填入。

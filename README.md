# 保險商品資料交流平台 · InsurHub

同業截圖上傳 → Gemini AI 自動辨識 → Notion 資料庫儲存 → Excel 一鍵匯出

---

## 技術架構

```
前端（Netlify 靜態托管）
  └─ public/index.html + app.js

後端（Netlify Serverless Functions）
  ├─ /api/analyze-image   → Gemini API 圖片辨識
  ├─ /api/save-to-notion  → Notion 資料儲存
  └─ /api/download-data   → Notion 讀取 + Excel 輸出

資料庫：Notion
AI：Google Gemini 1.5 Flash
```

---

## 事前準備

### 1. 取得 Gemini API Key

1. 前往 [Google AI Studio](https://aistudio.google.com/app/apikey)
2. 點選「Create API key」
3. 複製 API Key 備用

### 2. 建立 Notion Integration

1. 前往 [Notion 我的整合](https://www.notion.so/my-integrations)
2. 點選「+ 新增整合」，輸入名稱（如 `InsurHub`）
3. 選擇要連接的工作區
4. 複製「內部整合密鑰」（格式：`secret_...`）

### 3. 建立 Notion 資料庫

在 Notion 中新增一個**資料庫頁面**，並建立以下欄位（名稱需完全一致）：

| 欄位名稱 | 類型 |
|---------|------|
| 商品名稱 | 標題（Title）⬅ 必須是 Title 類型 |
| 年期 | 文字（Text） |
| 保費 | 數字（Number） |
| 幣別 | 選擇（Select） |
| 上傳時間 | 日期（Date） |
| 檔案名稱 | 文字（Text） |
| 檔案雜湊 | 文字（Text） |
| 上傳者 | 文字（Text） |

#### 取得 Database ID：
- 開啟資料庫頁面，從 URL 複製 ID
- 格式：`https://www.notion.so/{workspace_name}/{DATABASE_ID}?v=...`
- Database ID 是那串 32 位英數字（含連字號）

#### 連接 Integration：
- 在資料庫頁面右上角點「⋯」→「連線」→ 搜尋你建立的 Integration → 點「確認」

---

## 本機開發環境設定

```bash
# 1. 確認已安裝 Node.js 18+
node -v

# 2. 安裝 Netlify CLI（全域）
npm install -g netlify-cli

# 3. 進入專案目錄
cd insurance-exchange-site

# 4. 安裝依賴
npm install

# 5. 複製環境變數範本
cp .env.example .env

# 6. 編輯 .env，填入實際值
# 用 VS Code 開啟：code .env

# 7. 啟動本機開發伺服器
netlify dev
```

瀏覽器開啟：http://localhost:8888

---

## 部署到 GitHub + Netlify

### 步驟一：推送到 GitHub

```bash
# 初始化 Git
git init
git add .
git commit -m "feat: initial commit - InsurHub"

# 建立 GitHub repo 後推送
git remote add origin https://github.com/你的帳號/insurance-exchange-site.git
git branch -M main
git push -u origin main
```

### 步驟二：Netlify 連結部署

1. 登入 [Netlify](https://app.netlify.com)
2. 點選「Add new site」→「Import an existing project」
3. 選擇「GitHub」並授權
4. 選擇你的 repo
5. Build 設定（應已自動偵測）：
   - **Base directory**：（空白）
   - **Build command**：`npm install`
   - **Publish directory**：`public`
6. 點選「Deploy site」

### 步驟三：設定環境變數

在 Netlify 後台：
- 前往 Site → **Environment variables**
- 新增以下三個變數：

| Key | Value |
|-----|-------|
| `GEMINI_API_KEY` | 你的 Gemini API Key |
| `NOTION_API_KEY` | 你的 Notion Integration Token |
| `NOTION_DATABASE_ID` | 你的 Notion 資料庫 ID |

- 儲存後點選「Trigger deploy」重新部署

---

## 功能說明

### 截圖上傳與辨識

- 拖曳或點擊上傳保險商品截圖（PNG/JPG/WEBP）
- 系統自動計算圖檔 SHA-256 雜湊，防止重複處理
- 呼叫 Gemini 1.5 Flash API 辨識：商品名稱、繳費年期、保費、幣別
- 辨識失敗時顯示原因，並將該圖檔加入**本次作業的拒絕清單**（同一頁面不可重複上傳）

### Notion 資料庫

- 辨識成功後，用戶確認資料 → 寫入 Notion
- 重複圖檔（相同 hash）由後端攔截，不會重複寫入
- 支援 TWD / USD 幣別

### Excel 下載

- 點選「下載完整資料庫」，從 Notion 讀取所有紀錄
- 自動產生兩個工作表：**保險商品資料**、**統計摘要**
- 以當日日期命名 Excel 檔案

---

## 檔案結構

```
insurance-exchange-site/
├── netlify/
│   └── functions/
│       ├── analyze-image.js    # Gemini API 圖片辨識
│       ├── save-to-notion.js   # 寫入 Notion 資料庫
│       └── download-data.js    # 讀取 Notion + 輸出 Excel
├── public/
│   ├── index.html              # 前端頁面
│   └── app.js                  # 前端邏輯
├── .env.example                # 環境變數範本
├── .gitignore
├── netlify.toml                # Netlify 部署設定
├── package.json
└── README.md
```

---

## 常見問題

**Q：辨識結果為什麼不準確？**
> 請確保截圖清晰，商品名稱、年期、保費三項資訊明顯可見。避免上傳模糊、過小或有浮水印遮蓋的截圖。

**Q：Notion 欄位名稱可以改嗎？**
> 如要更改，需同步修改 `save-to-notion.js` 和 `download-data.js` 中對應的 property 名稱。

**Q：如何清除拒絕清單？**
> 拒絕清單儲存在瀏覽器 session（不寫入任何儲存），重新整理頁面即可清除。

**Q：可以限制只有特定人員上傳嗎？**
> 目前版本無身分驗證。如需加入認證，可整合 Netlify Identity 或自訂密碼保護。

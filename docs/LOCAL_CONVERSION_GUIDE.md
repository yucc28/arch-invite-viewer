# Windows 本機零月費轉檔與 AES-256 加密上架指南

本指南說明如何在 Windows 本機免 Autodesk 帳號、0 月費將建築原始檔（`.dwg` / `.skp` / `.ifc` / `.3dm`）轉為輕量看圖資產並加密上架。**原始設計檔全程留在本機，永不上傳雲端或提交進 Git。**

---

## 一、原始檔轉輕量資產（本機免費工具鏈）

### 1. AutoCAD `.DWG` -> 2D `.DXF` / `.SVG`
1. **外部參考綁定（Xref Bind）**：在匯出前先將所有外部參考圖檔綁定（`XREF` -> Bind / Insert），避免轉檔後遺失圖塊。
2. **中文字型處理**：將 SHX 或特殊字型轉為標準輪廓／多段線（如 Express Tools `TXTEXP`），或保留乾淨幾何圖層（結構柱、牆、門窗、軸網）。
3. **免付費轉 DXF**：使用免費 **ODA File Converter**（或 LibreCAD / QCAD Community）將 `.dwg` 批次轉存為 **AutoCAD 2018 ASCII DXF**（`.dxf`）或 `.svg`。

### 2. SketchUp `.SKP` -> 3D `.GLB`
1. 使用免費 **Blender**（搭配社群 SketchUp Importer）或 SketchUp 內建匯出為 `.dae` / `.obj`。
2. 匯入 Blender 後，合併重複材質、移除隱藏雜項與過高面數植栽，選擇 `File -> Export -> glTF 2.0 (.glb)`（勾選 `Compress` Draco 或精簡網格，建議單案 ≤ 15 MB）。

### 3. BIM `.IFC` -> 3D `.GLB` + 構件 `elements.json`
1. 使用免費 **Blender + Bonsai (原 BlenderBIM)** 或 **FreeCAD** 開啟 `.ifc`。
2. 匯出輕量 `.glb` 供 3D 檢視，並將主要構件（`IfcColumn`、`IfcWall`、`IfcSlab`、`IfcCurtainWall`、`IfcStairFlight`）之 `GlobalId`、樓層、尺寸與材質整理為 `elements.json`。

### 4. Rhino `.3DM` -> 3D `.GLB`
1. 在 Rhino 或免費 Blender（`import_3dm` 外掛）將 NURBS 曲面轉為適中密度網格（Mesh）。
2. 匯出為 `.glb`，確保法線朝外與單位統一為公尺（Meters）。

---

## 二、本機 AES-256-GCM 加密打包與單鍵驗證

於專案目錄執行（僅使用 Node.js 內建 `node:crypto`，零外部依賴）：

```powershell
# 1. 執行內建示範封包加密＋單鍵解密驗證
npm run verify:encrypt

# 2. 針對自訂專案 JSON 加密打包
npm run pack:encrypt -- --input .\my-project-bundle.json --code ARCH-2027-001 --title "某住宅審圖案" --max-views 10 --expires "2027-12-31T23:59:59+08:00" --verify
```

產出位置預設為 `.local-pack-out/`（已列於 `.gitignore`，不會誤提交進 Git）：
- `<code-slug>.archpack.enc`：可安全放置於 GitHub Pages `public/bundles/` 靜態託管的 AES-256-GCM 密文檔。
- `<code-slug>.invite-record.json`：**含記憶體解密金鑰，嚴禁提交進 Git**；請將欄位寫入 Firebase Firestore 的 `invites/{codeHash}` 文件，注意 `expiresAt` 於 Firestore 請存為 `Timestamp` 型別以配合 `firestore.rules` 之 `request.time < resource.data.expiresAt` 檢查。

---

## 三、Firebase Spark 安全設定提醒

1. **部署安全規則**：將專案根目錄 `firestore.rules` 部署至 Firebase Firestore（禁止 `list` 枚舉，`allow get` 與 `allow update` 皆強制檢核未作廢、未過期、未超次）。
2. **設定 HTTP Referrer 白名單**：前往 Google Cloud Console -> APIs & Services -> Credentials，點擊您的 Firebase Browser API Key，於 **Application restrictions** 選擇 **Websites**，僅加入您的正式網域（如 `https://<your-user>.github.io/*`）與本機開發位址（`http://localhost:5173/*`）。
3. **HTTPS 要求**：瀏覽器 Web Crypto API（`crypto.subtle`）僅在 HTTPS 或 `http://localhost` 可用；若於區網測試請使用 HTTPS 反向代理或 `localhost`。

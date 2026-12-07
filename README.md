# Arch Invite Viewer (L3 MVP)

曜石黑建築工作站（Obsidian Studio）2D/3D 邀請碼看圖平台 MVP，基於 React 19 + TypeScript + Vite 6 + Meta Astryx + Three.js 建置。

## 核心特色

- **零月費路線一架構**：GitHub Pages 純靜態託管 + Firebase Spark 邀請碼驗證 + 本機 AES-256-GCM 加密輕量圖包（無 `.env` 金鑰時自動降級本機示範模式，零白屏報錯）。
- **3D/2D 與 IFC 雙向連動**：並排（50:50 / 60:40）、純 3D、純 2D 切換；Y 軸水平剖切同步 1F/2F 平面；五大圖層同步開關；構件雙向點擊高亮、3D 鏡頭平滑飛越與 IFC 屬性卡；2D 視角小雷達拖曳控制 3D 相機；兩點量距與本機 `.GLB` / `.GLTF` / `.DXF` / `.SVG` 預覽。
- **原檔隔離與安全規則**：原始設計檔（`.dwg` / `.skp` / `.ifc` / `.3dm`）永不上傳雲端；含金鑰打包紀錄預設輸出至 `.local-pack-out/`（已列於 `.gitignore`）。

## 快速啟動

```bash
npm install
npm run dev
```

## 常用指令

- `npm run typecheck`：TypeScript 型別檢查
- `npm run lint`：ESLint 靜態檢查
- `npm run build`：Production 建置
- `npm run verify:encrypt`：本機 AES-256-GCM 加密打包與單鍵還原驗證

詳細本機免付費轉檔與加密上架流程請參閱 `docs/LOCAL_CONVERSION_GUIDE.md`。

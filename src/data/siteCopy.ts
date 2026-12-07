export const SITE_COPY = {
  brand: "OBSIDIAN STUDIO",
  appTitle: "建築 2D/3D 邀請碼看圖工作站",
  gateSubtitle:
    "免安裝軟體、免註冊帳號。輸入單一案件邀請碼，於瀏覽器記憶體解密檢視輕量建築模型與工程平面。",
  telemetrySteps: [
    "1/3 核對邀請碼 SHA-256 雜湊與有效期限...",
    "2/3 扣減剩餘查看次數並取得記憶體解密金鑰...",
    "3/3 執行瀏覽器 AES-256-GCM 解密輕量建築圖包...",
  ],
  localFallbackNotice:
    "目前未偵測到 Firebase .env 金鑰，系統已自動降級為本機安全示範模式（localStorage 模擬次數扣減，並於瀏覽器真實執行 AES-256-GCM 解密）。",
  firebaseActiveNotice:
    "已連線至 Firebase Firestore Spark 雲端邀請碼驗證服務（單筆雜湊查詢，禁止枚舉）。",
  privacyDisclaimer:
    "隱私與免責聲明：本平台不收集看圖者姓名、Email、手機或追蹤 Cookie；邀請碼僅於瀏覽器記憶體解密輕量模型，所有圖面與尺寸僅供設計溝通與審圖參考，施工請以核定正式圖說為準。",
  cryptoUnavailableHelp:
    "目前瀏覽器環境不支援 Web Crypto API（crypto.subtle）。若您透過區網 HTTP IP 開啟，請改用 HTTPS 網址或於本機使用 http://localhost 存取以啟用 AES-256-GCM 解密。",
  adminCloudReminder:
    "雲端模式為防止匿名寫入，已由 firestore.rules 鎖定前端新增與修改。請於本機執行 npm run pack:encrypt 產生加密包與 .local-pack-out/*.invite-record.json，並確認 Google Cloud Console 已為 Firebase Browser Key 設定 HTTP Referrer 網域白名單。",
};

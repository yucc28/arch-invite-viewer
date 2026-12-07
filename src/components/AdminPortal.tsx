import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import type { User } from "firebase/auth";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import {
  addCloudInviteViews,
  deleteCloudInviteAndBundle,
  listCloudInvites,
  publishCloudProjectAndInvite,
  signInAdmin,
  signOutAdmin,
  subscribeAdminAuth,
  toggleCloudInviteRevoke,
} from "../services/adminAuthService";
import { fileToBase64 } from "../services/bundleStorageService";
import {
  createLocalInvite,
  isFirebaseSyncEnabled,
  loadLocalProjects,
  resetLocalProjects,
  toggleLocalRevoke,
} from "../services/inviteService";
import type {
  CloudInviteSummary,
  DecryptedAssetPayload,
  ProjectMode,
  ProjectRecord,
  ThemeMode,
} from "../types/viewer";

interface AdminPortalProps {
  themeMode: ThemeMode;
  onToggleTheme: () => void;
  onBackToViewer: () => void;
}

function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const part = (n: number) =>
    Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  return `ARCH-${part(4)}-${part(4)}`;
}

function defaultExpiryDate(): string {
  const d = new Date(Date.now() + 30 * 86400_000);
  return d.toISOString().slice(0, 10);
}

export function AdminPortal({
  themeMode,
  onToggleTheme,
  onBackToViewer,
}: AdminPortalProps) {
  const firebaseEnabled = isFirebaseSyncEnabled();
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!firebaseEnabled);

  // Login form state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Upload & issue form state
  const [title, setTitle] = useState("");
  const [code, setCode] = useState(() => generateInviteCode());
  const [mode, setMode] = useState<ProjectMode>("ifc-sync");
  const [maxViews, setMaxViews] = useState(10);
  const [expiresDate, setExpiresDate] = useState(() => defaultExpiryDate());
  const [file3D, setFile3D] = useState<File | null>(null);
  const [file2D, setFile2D] = useState<File | null>(null);
  const [elementsFile, setElementsFile] = useState<File | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadStatus, setUploadStatus] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lastIssuedCode, setLastIssuedCode] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  // Invite lists
  const [cloudInvites, setCloudInvites] = useState<CloudInviteSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [localProjects, setLocalProjects] = useState<ProjectRecord[]>(() =>
    loadLocalProjects()
  );

  useEffect(() => {
    if (!firebaseEnabled) return;
    const unsub = subscribeAdminAuth((user) => {
      setAdminUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, [firebaseEnabled]);

  const refreshCloudList = async () => {
    setLoadingList(true);
    try {
      const list = await listCloudInvites();
      setCloudInvites(list);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "讀取雲端邀請碼清單失敗。"
      );
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (firebaseEnabled && adminUser) {
      void refreshCloudList();
    }
  }, [firebaseEnabled, adminUser]);

  async function handleAdminLogin(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInAdmin(email, password);
      setPassword("");
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? `登入失敗：${err.message}`
          : "帳號或密碼錯誤，請確認已在 Firebase Console 建立管理者帳號。"
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function handlePublish(e: FormEvent) {
    e.preventDefault();
    setUploadError(null);
    setLastIssuedCode(null);
    setUploading(true);
    setUploadPct(5);
    setUploadStatus("準備加密上傳...");

    try {
      if (firebaseEnabled) {
        const created = await publishCloudProjectAndInvite({
          code,
          title,
          mode,
          maxViews,
          expiresDate,
          file3D,
          file2D,
          elementsJsonFile: elementsFile,
          onProgress: (pct, msg) => {
            setUploadPct(pct);
            setUploadStatus(msg);
          },
        });
        setLastIssuedCode(created.displayCode);
        setTitle("");
        setCode(generateInviteCode());
        setFile3D(null);
        setFile2D(null);
        setElementsFile(null);
        await refreshCloudList();
      } else {
        const payload: DecryptedAssetPayload = {};
        if (file3D) {
          payload.glbBase64 = await fileToBase64(file3D);
          payload.glbFileName = file3D.name;
        }
        if (file2D) {
          payload.plan2DText = await file2D.text();
          payload.plan2DFileName = file2D.name;
          payload.plan2DFormat = /\.svg$/i.test(file2D.name) ? "svg" : "dxf";
        }
        const updated = createLocalInvite({
          code,
          title: title || `本機測試案 · ${code}`,
          mode,
          maxViews,
          expiresAt: `${expiresDate}T23:59:59+08:00`,
          fileName3D: file3D?.name,
          fileName2D: file2D?.name,
          decryptedAssets: payload,
        });
        setLocalProjects(updated);
        setUploadPct(100);
        setUploadStatus("本機示範模式已建立邀請碼！");
        setLastIssuedCode(code.trim().toUpperCase());
        setCode(generateInviteCode());
        setFile3D(null);
        setFile2D(null);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "加密上傳失敗。");
    } finally {
      setUploading(false);
    }
  }

  const copyShareMessage = async (inviteCode: string) => {
    const shareUrl = `${window.location.origin}${window.location.pathname}`;
    const text = `建築圖面線上檢視連結：${shareUrl}\n案件邀請碼：${inviteCode}\n（免安裝軟體，開啟連結輸入邀請碼即可檢視 3D/2D 圖面）`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2200);
    } catch {
      // Fallback ignored
    }
  };

  const onFilePick =
    (setter: (f: File | null) => void) => (e: ChangeEvent<HTMLInputElement>) => {
      setter(e.target.files?.[0] ?? null);
      e.target.value = "";
    };

  return (
    <div className="portal-shell">
      <header className="top-nav">
        <div className="nav-left">
          <span className="nav-dot" aria-hidden="true" />
          <span className="nav-title">OBSIDIAN STUDIO · 管理者上傳與發碼端</span>
          <Badge
            label={firebaseEnabled ? "Firebase Spark 雲端" : "本機示範模式"}
            variant={firebaseEnabled ? "success" : "info"}
          />
        </div>
        <div className="nav-right">
          <button type="button" className="nav-icon-btn" onClick={onToggleTheme}>
            {themeMode === "dark" ? "亮色" : "深色"}
          </button>
          {firebaseEnabled && adminUser && (
            <button
              type="button"
              className="nav-icon-btn nav-danger-btn"
              onClick={() => void signOutAdmin()}
            >
              登出管理
            </button>
          )}
          <button
            type="button"
            className="nav-icon-btn is-active"
            onClick={onBackToViewer}
          >
            返回查閱端
          </button>
        </div>
      </header>

      <main className="portal-main">
        {!authReady ? (
          <div className="portal-card">正在檢查管理者登入狀態...</div>
        ) : firebaseEnabled && !adminUser ? (
          <section className="portal-login-card" aria-label="管理者密碼登入">
            <div className="gate-eyebrow-row">
              <span className="studio-mark" aria-hidden="true" />
              <span className="studio-brand">ADMIN AUTHENTICATION</span>
            </div>
            <h1 className="portal-heading">管理者上傳端登入</h1>
            <p className="portal-desc">
              使用您於 Firebase Console 建立的管理者 Email 與密碼登入。系統不開放外部註冊，確保僅有您本人可上傳加密圖包與核發邀請碼。
            </p>
            <form className="portal-login-form" onSubmit={handleAdminLogin}>
              <label className="field-col">
                <span>管理者 Email</span>
                <input
                  type="email"
                  required
                  autoComplete="username"
                  placeholder="admin@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="field-col">
                <span>管理者密碼</span>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="請輸入密碼"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              {authError && (
                <div className="gate-error-box" role="alert">
                  {authError}
                </div>
              )}
              <Button
                label={signingIn ? "驗證中..." : "登入上傳工作台"}
                variant="primary"
                type="submit"
                isLoading={signingIn}
                isDisabled={signingIn}
              />
            </form>
          </section>
        ) : (
          <div className="portal-grid">
            {/* Left: Upload & Issue Panel */}
            <section className="portal-card" aria-label="加密上傳與發碼">
              <div className="portal-card-head">
                <h2 className="portal-card-title">1. 上傳模型／圖面並核發邀請碼</h2>
                <span className="mono-val">AES-256-GCM · Spark 0 月費分塊</span>
              </div>

              <form className="portal-upload-form" onSubmit={handlePublish}>
                <div className="admin-form-grid">
                  <label className="field-col">
                    <span>案件名稱</span>
                    <input
                      type="text"
                      required
                      placeholder="例如：信義複層住宅 · 一審模型"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </label>
                  <label className="field-col">
                    <span>案件邀請碼（一案一碼）</span>
                    <div className="inline-code-input">
                      <input
                        type="text"
                        required
                        value={code}
                        onChange={(e) => setCode(e.target.value.toUpperCase())}
                      />
                      <button
                        type="button"
                        className="mini-tag"
                        onClick={() => setCode(generateInviteCode())}
                      >
                        隨機
                      </button>
                    </div>
                  </label>
                  <label className="field-col">
                    <span>預設視圖模式</span>
                    <select
                      value={mode}
                      onChange={(e) => setMode(e.target.value as ProjectMode)}
                    >
                      <option value="ifc-sync">IFC 雙向並排 (50:50)</option>
                      <option value="3d">純 3D 模型</option>
                      <option value="2d">純 2D 平面</option>
                    </select>
                  </label>
                  <label className="field-col">
                    <span>查看次數上限</span>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={maxViews}
                      onChange={(e) => setMaxViews(Number(e.target.value) || 1)}
                    />
                  </label>
                  <label className="field-col">
                    <span>有效期限</span>
                    <input
                      type="date"
                      value={expiresDate}
                      onChange={(e) => setExpiresDate(e.target.value)}
                    />
                  </label>
                </div>

                <div className="dropzone-grid">
                  <label className="portal-dropzone">
                    <span className="dropzone-label">3D 輕量模型（選填）</span>
                    <span className="dropzone-file">
                      {file3D
                        ? `${file3D.name} (${(file3D.size / 1024 / 1024).toFixed(2)} MB)`
                        : "點擊選擇 .GLB / .GLTF（建議 ≤ 12 MB）"}
                    </span>
                    <input
                      type="file"
                      accept=".glb,.gltf"
                      onChange={onFilePick(setFile3D)}
                      hidden
                    />
                  </label>

                  <label className="portal-dropzone">
                    <span className="dropzone-label">2D 工程平面（選填）</span>
                    <span className="dropzone-file">
                      {file2D
                        ? `${file2D.name} (${(file2D.size / 1024).toFixed(0)} KB)`
                        : "點擊選擇 .DXF / .SVG"}
                    </span>
                    <input
                      type="file"
                      accept=".dxf,.svg"
                      onChange={onFilePick(setFile2D)}
                      hidden
                    />
                  </label>

                  <label className="portal-dropzone">
                    <span className="dropzone-label">IFC 構件 JSON（選填）</span>
                    <span className="dropzone-file">
                      {elementsFile
                        ? elementsFile.name
                        : "未上傳時沿用內建示範構件座標"}
                    </span>
                    <input
                      type="file"
                      accept=".json"
                      onChange={onFilePick(setElementsFile)}
                      hidden
                    />
                  </label>
                </div>

                {uploading && (
                  <div className="upload-progress-wrap" aria-live="polite">
                    <div className="upload-progress-bar">
                      <div
                        className="upload-progress-fill"
                        style={{ width: `${uploadPct}%` }}
                      />
                    </div>
                    <span className="mono-val">
                      {uploadPct}% · {uploadStatus}
                    </span>
                  </div>
                )}

                {uploadError && (
                  <div className="gate-error-box" role="alert">
                    {uploadError}
                  </div>
                )}

                {lastIssuedCode && (
                  <div className="issued-success-box">
                    <span>
                      已加密上架並核發邀請碼：<strong>{lastIssuedCode}</strong>
                    </span>
                    <button
                      type="button"
                      className="table-action-btn"
                      onClick={() => void copyShareMessage(lastIssuedCode)}
                    >
                      {copiedNotice ? "已複製！" : "複製看圖連結＋邀請碼"}
                    </button>
                  </div>
                )}

                <div className="admin-form-actions">
                  <Button
                    label={uploading ? "AES-256 加密上傳中..." : "瀏覽器加密並核發邀請碼"}
                    variant="primary"
                    type="submit"
                    isLoading={uploading}
                    isDisabled={uploading}
                  />
                  {!firebaseEnabled && (
                    <Button
                      label="重置本機示範碼"
                      variant="secondary"
                      onClick={() => setLocalProjects(resetLocalProjects())}
                    />
                  )}
                </div>
              </form>
            </section>

            {/* Right: Live Invite Control Table */}
            <section className="portal-card" aria-label="已核發邀請碼清單">
              <div className="portal-card-head">
                <h2 className="portal-card-title">2. 已核發案件與邀請碼控管</h2>
                {firebaseEnabled && (
                  <button
                    type="button"
                    className="mini-tag"
                    onClick={() => void refreshCloudList()}
                    disabled={loadingList}
                  >
                    {loadingList ? "更新中..." : "重新整理"}
                  </button>
                )}
              </div>

              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>邀請碼 / 案名</th>
                      <th>附件</th>
                      <th>次數</th>
                      <th>狀態</th>
                      <th>控管</th>
                    </tr>
                  </thead>
                  <tbody>
                    {firebaseEnabled ? (
                      cloudInvites.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="panel-muted">
                            尚未核發任何雲端邀請碼，請於左側建立第一筆案件。
                          </td>
                        </tr>
                      ) : (
                        cloudInvites.map((item) => {
                          const expired = Date.now() >= Date.parse(item.expiresAtIso);
                          const exhausted = item.usedViews >= item.maxViews;
                          const label = item.revoked
                            ? "已作廢"
                            : expired
                              ? "已過期"
                              : exhausted
                                ? "已額滿"
                                : "有效";
                          const variant = item.revoked
                            ? "error"
                            : expired || exhausted
                              ? "warning"
                              : "success";
                          return (
                            <tr key={item.codeHash}>
                              <td>
                                <div className="mono-cell">{item.displayCode}</div>
                                <div className="table-sub">{item.title}</div>
                              </td>
                              <td className="table-sub">
                                {[item.fileName3D, item.fileName2D]
                                  .filter(Boolean)
                                  .join(" / ") || "內建示範"}
                              </td>
                              <td className="mono-cell">
                                {item.usedViews}/{item.maxViews}
                              </td>
                              <td>
                                <Badge label={label} variant={variant} />
                              </td>
                              <td>
                                <div className="table-actions">
                                  <button
                                    type="button"
                                    className="table-action-btn"
                                    onClick={() =>
                                      void copyShareMessage(item.displayCode)
                                    }
                                  >
                                    複製
                                  </button>
                                  <button
                                    type="button"
                                    className="table-action-btn"
                                    onClick={async () => {
                                      await toggleCloudInviteRevoke(
                                        item.codeHash,
                                        !item.revoked
                                      );
                                      await refreshCloudList();
                                    }}
                                  >
                                    {item.revoked ? "恢復" : "作廢"}
                                  </button>
                                  <button
                                    type="button"
                                    className="table-action-btn"
                                    onClick={async () => {
                                      await addCloudInviteViews(
                                        item.codeHash,
                                        item.maxViews + 5
                                      );
                                      await refreshCloudList();
                                    }}
                                  >
                                    +5次
                                  </button>
                                  <button
                                    type="button"
                                    className="table-action-btn nav-danger-btn"
                                    onClick={async () => {
                                      await deleteCloudInviteAndBundle(item);
                                      await refreshCloudList();
                                    }}
                                  >
                                    刪除
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )
                    ) : (
                      localProjects.map((item) => {
                        const expired = Date.now() >= Date.parse(item.expiresAt);
                        const exhausted = item.usedViews >= item.maxViews;
                        const label = item.revoked
                          ? "已作廢"
                          : expired
                            ? "已過期"
                            : exhausted
                              ? "已額滿"
                              : "有效";
                        const variant = item.revoked
                          ? "error"
                          : expired || exhausted
                            ? "warning"
                            : "success";
                        return (
                          <tr key={item.code}>
                            <td>
                              <div className="mono-cell">{item.code}</div>
                              <div className="table-sub">{item.title}</div>
                            </td>
                            <td className="table-sub">
                              {[item.fileName3D, item.fileName2D]
                                .filter(Boolean)
                                .join(" / ") || "內建示範"}
                            </td>
                            <td className="mono-cell">
                              {item.usedViews}/{item.maxViews}
                            </td>
                            <td>
                              <Badge label={label} variant={variant} />
                            </td>
                            <td>
                              <div className="table-actions">
                                <button
                                  type="button"
                                  className="table-action-btn"
                                  onClick={() => void copyShareMessage(item.code)}
                                >
                                  複製
                                </button>
                                <button
                                  type="button"
                                  className="table-action-btn"
                                  onClick={() =>
                                    setLocalProjects(toggleLocalRevoke(item.code))
                                  }
                                >
                                  {item.revoked ? "恢復" : "作廢"}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

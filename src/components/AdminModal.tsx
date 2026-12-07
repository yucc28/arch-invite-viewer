import { useState, type FormEvent } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { SITE_COPY } from "../data/siteCopy";
import {
  createLocalInvite,
  isFirebaseSyncEnabled,
  loadLocalProjects,
  resetLocalProjects,
  toggleLocalRevoke,
} from "../services/inviteService";
import type { ProjectMode, ProjectRecord } from "../types/viewer";

interface AdminModalProps {
  open: boolean;
  onClose: () => void;
}

export function AdminModal({ open, onClose }: AdminModalProps) {
  const firebaseEnabled = isFirebaseSyncEnabled();
  const [projects, setProjects] = useState<ProjectRecord[]>(() =>
    loadLocalProjects()
  );
  const [newCode, setNewCode] = useState("ARCH-CLIENT-2027");
  const [newTitle, setNewTitle] = useState("業主審圖示範案 · 複層住宅");
  const [newMode, setNewMode] = useState<ProjectMode>("ifc-sync");
  const [newMaxViews, setNewMaxViews] = useState(10);
  const [newExpires, setNewExpires] = useState("2027-12-31");

  if (!open) return null;

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!newCode.trim()) return;
    const updated = createLocalInvite({
      code: newCode,
      title: newTitle,
      mode: newMode,
      maxViews: newMaxViews,
      expiresAt: `${newExpires}T23:59:59+08:00`,
    });
    setProjects(updated);
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="管理者發碼與作廢面板"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <div>
            <h2 className="modal-title">管理者發碼與邀請碼控管</h2>
            <p className="modal-sub">
              {firebaseEnabled
                ? "雲端 Firebase 模式（唯讀與本機指令指引）"
                : "本機降級示範模式（localStorage 即時生效）"}
            </p>
          </div>
          <Button label="關閉" variant="secondary" size="sm" onClick={onClose} />
        </div>

        {firebaseEnabled ? (
          <div className="modal-cloud-guide">
            <p>{SITE_COPY.adminCloudReminder}</p>
            <pre className="modal-code-block">
{`npm run pack:encrypt -- --code ARCH-2027-001 --title "案名" --max-views 10
# 產出 .local-pack-out/*.archpack.enc 與 .local-pack-out/*.invite-record.json`}
            </pre>
          </div>
        ) : (
          <>
            <form className="admin-create-form" onSubmit={handleCreate}>
              <div className="admin-form-grid">
                <label className="field-col">
                  <span>邀請碼</span>
                  <input
                    type="text"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    required
                  />
                </label>
                <label className="field-col">
                  <span>案件名稱</span>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    required
                  />
                </label>
                <label className="field-col">
                  <span>預設模式</span>
                  <select
                    value={newMode}
                    onChange={(e) => setNewMode(e.target.value as ProjectMode)}
                  >
                    <option value="ifc-sync">IFC 並排連動</option>
                    <option value="3d">純 3D</option>
                    <option value="2d">純 2D</option>
                  </select>
                </label>
                <label className="field-col">
                  <span>次數上限</span>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={newMaxViews}
                    onChange={(e) => setNewMaxViews(Number(e.target.value) || 1)}
                  />
                </label>
                <label className="field-col">
                  <span>有效期限</span>
                  <input
                    type="date"
                    value={newExpires}
                    onChange={(e) => setNewExpires(e.target.value)}
                  />
                </label>
              </div>
              <div className="admin-form-actions">
                <Button label="核發新邀請碼" variant="primary" size="sm" type="submit" />
                <Button
                  label="重置預設測試碼"
                  variant="secondary"
                  size="sm"
                  onClick={() => setProjects(resetLocalProjects())}
                />
              </div>
            </form>

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>邀請碼</th>
                    <th>模式</th>
                    <th>已用/上限</th>
                    <th>狀態</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map((item) => {
                    const expired = Date.now() >= Date.parse(item.expiresAt);
                    const exhausted = item.usedViews >= item.maxViews;
                    const statusLabel = item.revoked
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
                        <td className="mono-cell">{item.code}</td>
                        <td>{item.mode}</td>
                        <td className="mono-cell">
                          {item.usedViews}/{item.maxViews}
                        </td>
                        <td>
                          <Badge label={statusLabel} variant={variant} />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="table-action-btn"
                            onClick={() => setProjects(toggleLocalRevoke(item.code))}
                          >
                            {item.revoked ? "恢復" : "一鍵作廢"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

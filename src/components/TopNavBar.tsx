import type { ThemeMode, ViewLayoutMode } from "../types/viewer";

interface TopNavBarProps {
  projectTitle: string;
  inviteCode: string;
  remainingViews: number;
  layout: ViewLayoutMode;
  themeMode: ThemeMode;
  panelOpen: boolean;
  onChangeLayout: (layout: ViewLayoutMode) => void;
  onToggleTheme: () => void;
  onTogglePanel: () => void;
  onOpenAdmin: () => void;
  onLogout: () => void;
}

const LAYOUT_OPTIONS: Array<{ value: ViewLayoutMode; label: string; short: string }> = [
  { value: "split-50", label: "並排 50:50", short: "50:50" },
  { value: "split-60", label: "並排 60:40", short: "60:40" },
  { value: "3d", label: "純 3D", short: "3D" },
  { value: "2d", label: "純 2D", short: "2D" },
];

export function TopNavBar({
  projectTitle,
  inviteCode,
  remainingViews,
  layout,
  themeMode,
  panelOpen,
  onChangeLayout,
  onToggleTheme,
  onTogglePanel,
  onOpenAdmin,
  onLogout,
}: TopNavBarProps) {
  return (
    <header className="top-nav" role="banner">
      <div className="nav-left">
        <span className="nav-dot" aria-hidden="true" />
        <span className="nav-title" title={projectTitle}>
          {projectTitle}
        </span>
        <span className="nav-pill" title={`邀請碼 ${inviteCode} · 剩餘 ${remainingViews} 次`}>
          {inviteCode} · 餘 {remainingViews}
        </span>
      </div>

      <nav className="nav-center" aria-label="檢視視圖切換">
        {LAYOUT_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            className={`nav-seg-btn ${layout === opt.value ? "is-active" : ""}`}
            onClick={() => onChangeLayout(opt.value)}
            aria-pressed={layout === opt.value}
          >
            <span className="label-desktop">{opt.label}</span>
            <span className="label-compact">{opt.short}</span>
          </button>
        ))}
      </nav>

      <div className="nav-right">
        <button
          type="button"
          className="nav-icon-btn"
          onClick={onToggleTheme}
          aria-label={themeMode === "dark" ? "切換為亮色主題" : "切換為深色主題"}
          title="深淺色切換"
        >
          {themeMode === "dark" ? "亮色" : "深色"}
        </button>
        <button
          type="button"
          className={`nav-icon-btn ${panelOpen ? "is-active" : ""}`}
          onClick={onTogglePanel}
          aria-pressed={panelOpen}
          title="開關遙測控制面板"
        >
          面板
        </button>
        <button
          type="button"
          className="nav-icon-btn hide-xs"
          onClick={onOpenAdmin}
          title="管理者發碼與作廢預覽"
        >
          發碼
        </button>
        <button
          type="button"
          className="nav-icon-btn nav-danger-btn"
          onClick={onLogout}
          title="登出並清除記憶體圖資"
        >
          登出
        </button>
      </div>
    </header>
  );
}

import type { ChangeEvent } from "react";
import { LAYER_META } from "../data/demoProjects";
import type {
  BimElementRecord,
  ClippingState,
  LayerKey,
  QuickCameraView,
  StoreyKey,
} from "../types/viewer";

interface ControlPanelProps {
  open: boolean;
  storey: StoreyKey;
  layers: Record<LayerKey, boolean>;
  clipping: ClippingState;
  wireframe: boolean;
  xray: boolean;
  cadDarkBg: boolean;
  measureMode: boolean;
  selectedElement: BimElementRecord | null;
  onChangeStorey: (storey: StoreyKey) => void;
  onResetFullHeight: () => void;
  onToggleLayer: (layer: LayerKey) => void;
  onChangeClipping: (
    axis: "x" | "y" | "z",
    patch: Partial<ClippingState["x"]>
  ) => void;
  onToggleWireframe: () => void;
  onToggleXray: () => void;
  onToggleCadBg: () => void;
  onToggleMeasure: () => void;
  onQuickView: (view: QuickCameraView) => void;
  onLoadGlbFile: (file: File) => void;
  onLoad2DFile: (file: File) => void;
}

const LAYER_KEYS: LayerKey[] = [
  "structure",
  "envelope",
  "openings",
  "interior",
  "site",
];

const QUICK_VIEWS: Array<{ key: QuickCameraView; label: string }> = [
  { key: "iso", label: "等角" },
  { key: "top", label: "頂視" },
  { key: "front", label: "正面" },
  { key: "right", label: "右側" },
  { key: "reset", label: "重置" },
];

export function ControlPanel({
  open,
  storey,
  layers,
  clipping,
  wireframe,
  xray,
  cadDarkBg,
  measureMode,
  selectedElement,
  onChangeStorey,
  onResetFullHeight,
  onToggleLayer,
  onChangeClipping,
  onToggleWireframe,
  onToggleXray,
  onToggleCadBg,
  onToggleMeasure,
  onQuickView,
  onLoadGlbFile,
  onLoad2DFile,
}: ControlPanelProps) {
  if (!open) return null;

  const handleFileChange =
    (kind: "3d" | "2d") => (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (kind === "3d") onLoadGlbFile(file);
      else onLoad2DFile(file);
      e.target.value = "";
    };

  return (
    <aside className="control-panel" aria-label="建築遙測控制面板">
      <div className="panel-section">
        <div className="panel-section-title">快捷視角與工具</div>
        <div className="chip-row">
          {QUICK_VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              className="ctrl-chip"
              onClick={() => onQuickView(v.key)}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="chip-row">
          <button
            type="button"
            className={`ctrl-chip ${wireframe ? "is-active" : ""}`}
            onClick={onToggleWireframe}
          >
            CAD 線框
          </button>
          <button
            type="button"
            className={`ctrl-chip ${xray ? "is-active" : ""}`}
            onClick={onToggleXray}
          >
            X-Ray 透視
          </button>
          <button
            type="button"
            className={`ctrl-chip ${cadDarkBg ? "is-active" : ""}`}
            onClick={onToggleCadBg}
          >
            2D {cadDarkBg ? "深底" : "淺底"}
          </button>
          <button
            type="button"
            className={`ctrl-chip ${measureMode ? "is-cyan" : ""}`}
            onClick={onToggleMeasure}
          >
            {measureMode ? "量距中 (M)" : "兩點量距"}
          </button>
        </div>
      </div>

      <div className="panel-section">
        <div className="panel-section-header">
          <span className="panel-section-title">三軸即時剖切（Y 軸連動 1F/2F）</span>
          <div className="storey-inline">
            <button
              type="button"
              className={`mini-tag ${storey === "1F" && clipping.y.enabled ? "is-active" : ""}`}
              onClick={() => onChangeStorey("1F")}
            >
              1F
            </button>
            <button
              type="button"
              className={`mini-tag ${storey === "2F" && clipping.y.enabled ? "is-active" : ""}`}
              onClick={() => onChangeStorey("2F")}
            >
              2F
            </button>
            <button
              type="button"
              className={`mini-tag ${!clipping.y.enabled ? "is-active" : ""}`}
              onClick={onResetFullHeight}
            >
              全棟
            </button>
          </div>
        </div>

        {(
          [
            { axis: "x", label: "X 軸", min: -8, max: 8 },
            { axis: "y", label: "Y 高程", min: 0.2, max: 7.4 },
            { axis: "z", label: "Z 軸", min: -6, max: 6 },
          ] as const
        ).map((cfg) => {
          const st = clipping[cfg.axis];
          return (
            <div key={cfg.axis} className="clip-row">
              <label className="clip-check">
                <input
                  type="checkbox"
                  checked={st.enabled}
                  onChange={(e) =>
                    onChangeClipping(cfg.axis, { enabled: e.target.checked })
                  }
                />
                <span>{cfg.label}</span>
              </label>
              <input
                type="range"
                min={cfg.min}
                max={cfg.max}
                step={0.1}
                value={st.value}
                onChange={(e) =>
                  onChangeClipping(cfg.axis, {
                    enabled: true,
                    value: Number(e.target.value),
                  })
                }
                aria-label={`${cfg.label}剖切位置`}
              />
              <span className="clip-val">{st.value.toFixed(1)}m</span>
              <button
                type="button"
                className={`mini-tag ${st.inverted ? "is-active" : ""}`}
                onClick={() =>
                  onChangeClipping(cfg.axis, { inverted: !st.inverted })
                }
                title="反轉剖切方向"
              >
                反轉
              </button>
            </div>
          );
        })}
      </div>

      <div className="panel-section">
        <div className="panel-section-title">五大建築圖層（3D/2D 同步）</div>
        <div className="layer-list">
          {LAYER_KEYS.map((key) => (
            <label key={key} className="layer-row">
              <input
                type="checkbox"
                checked={layers[key]}
                onChange={() => onToggleLayer(key)}
              />
              <span
                className="layer-swatch"
                style={{ backgroundColor: LAYER_META[key].colorDark }}
              />
              <span>{LAYER_META[key].label}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="panel-section">
        <div className="panel-section-title">本機檔案即時預覽（不離機）</div>
        <div className="upload-row">
          <label className="upload-btn">
            載入 .GLB / .GLTF
            <input
              type="file"
              accept=".glb,.gltf"
              onChange={handleFileChange("3d")}
              hidden
            />
          </label>
          <label className="upload-btn">
            載入 .DXF / .SVG
            <input
              type="file"
              accept=".dxf,.svg"
              onChange={handleFileChange("2d")}
              hidden
            />
          </label>
        </div>
      </div>

      <div className="panel-section">
        <div className="panel-section-title">IFC 構件屬性卡</div>
        {selectedElement ? (
          <dl className="ifc-card">
            <div className="ifc-row">
              <dt>構件名稱</dt>
              <dd>{selectedElement.name}</dd>
            </div>
            <div className="ifc-row">
              <dt>編號 / 樓層</dt>
              <dd>
                {selectedElement.code} · {selectedElement.storey}
              </dd>
            </div>
            <div className="ifc-row">
              <dt>IfcClass</dt>
              <dd className="mono-val">{selectedElement.ifcClass}</dd>
            </div>
            <div className="ifc-row">
              <dt>GUID</dt>
              <dd className="mono-val">{selectedElement.guid}</dd>
            </div>
            <div className="ifc-row">
              <dt>尺寸</dt>
              <dd className="mono-val">{selectedElement.dimensions}</dd>
            </div>
            <div className="ifc-row">
              <dt>材質</dt>
              <dd>{selectedElement.material}</dd>
            </div>
          </dl>
        ) : (
          <p className="panel-muted">
            點擊 3D 模型或 2D 平面上的任一建築構件，即可雙向高亮、平滑飛越聚焦並檢視 IFC 屬性。
          </p>
        )}
      </div>
    </aside>
  );
}

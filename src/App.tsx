import { useCallback, useEffect, useMemo, useState } from "react";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { AdminPortal } from "./components/AdminPortal";
import { ControlPanel } from "./components/ControlPanel";
import { InviteGate } from "./components/InviteGate";
import { TopNavBar } from "./components/TopNavBar";
import { Viewport2D } from "./components/Viewport2D";
import { Viewport3D } from "./components/Viewport3D";
import { base64ToFile } from "./services/bundleStorageService";
import type {
  CameraRadarState,
  ClippingState,
  InviteValidationResult,
  LayerKey,
  ProjectRecord,
  QuickCameraView,
  StoreyKey,
  ThemeMode,
  ViewLayoutMode,
} from "./types/viewer";

const INITIAL_LAYERS: Record<LayerKey, boolean> = {
  structure: true,
  envelope: true,
  openings: true,
  interior: true,
  site: true,
};

const INITIAL_CLIPPING: ClippingState = {
  x: { enabled: false, value: 7.5, inverted: false },
  y: { enabled: false, value: 6.9, inverted: false },
  z: { enabled: false, value: 5.5, inverted: false },
};

export default function App() {
  const [themeMode, setThemeMode] = useState<ThemeMode>("dark");
  const [adminPortalOpen, setAdminPortalOpen] = useState(false);
  const [activeProject, setActiveProject] = useState<ProjectRecord | null>(null);
  const [remainingViews, setRemainingViews] = useState(0);
  const [telemetryDigest, setTelemetryDigest] = useState<string>("");
  const [watermarkTimestamp, setWatermarkTimestamp] = useState(() =>
    new Date().toISOString().slice(0, 16).replace("T", " ")
  );

  const [layout, setLayout] = useState<ViewLayoutMode>("split-50");
  const [panelOpen, setPanelOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );

  const [storey, setStorey] = useState<StoreyKey>("1F");
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>(INITIAL_LAYERS);
  const [clipping, setClipping] = useState<ClippingState>(INITIAL_CLIPPING);
  const [wireframe, setWireframe] = useState(true);
  const [xray, setXray] = useState(false);
  const [cadDarkBg, setCadDarkBg] = useState(true);
  const [measureMode, setMeasureMode] = useState(false);
  const [selectedGuid, setSelectedGuid] = useState<string | null>(null);

  const [quickViewCmd, setQuickViewCmd] = useState<{
    view: QuickCameraView;
    seq: number;
  } | null>(null);
  const [radar, setRadar] = useState<CameraRadarState>({
    posX: 14.5,
    posZ: 14.5,
    targetX: 0,
    targetZ: 0,
  });
  const [radarDriveCmd, setRadarDriveCmd] = useState<{
    radar: CameraRadarState;
    seq: number;
  } | null>(null);

  const [externalGlbFile, setExternalGlbFile] = useState<File | null>(null);
  const [external2DFile, setExternal2DFile] = useState<File | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", themeMode);
  }, [themeMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === "Escape") {
        setSelectedGuid(null);
        setMeasureMode(false);
      } else if (e.key.toLowerCase() === "m" && activeProject && !adminPortalOpen) {
        setMeasureMode((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeProject, adminPortalOpen]);

  const handleUnlocked = (result: InviteValidationResult) => {
    if (!result.project) return;
    setActiveProject(result.project);
    setRemainingViews(result.remainingViews ?? 0);
    setTelemetryDigest(result.telemetryDigest ?? "");
    setWatermarkTimestamp(new Date().toISOString().slice(0, 16).replace("T", " "));
    setLayout(result.project.defaultLayout);
    setSelectedGuid(null);
    setMeasureMode(false);
    setClipping(INITIAL_CLIPPING);
    setLayers(INITIAL_LAYERS);
    setStorey("1F");
    setAdminPortalOpen(false);

    // Hydrate decrypted 3D (.glb/.gltf) and 2D (.dxf/.svg) files if bundled
    const assets = result.project.decryptedAssets;
    if (assets?.glbBase64 && assets.glbFileName) {
      setExternalGlbFile(
        base64ToFile(assets.glbBase64, assets.glbFileName, "model/gltf-binary")
      );
    } else {
      setExternalGlbFile(null);
    }

    if (assets?.plan2DText && assets.plan2DFileName) {
      setExternal2DFile(
        new File([assets.plan2DText], assets.plan2DFileName, {
          type: assets.plan2DFormat === "svg" ? "image/svg+xml" : "text/plain",
        })
      );
    } else {
      setExternal2DFile(null);
    }
  };

  const handleLogout = () => {
    setActiveProject(null);
    setSelectedGuid(null);
    setMeasureMode(false);
    setExternalGlbFile(null);
    setExternal2DFile(null);
  };

  const handleChangeStorey = useCallback((nextStorey: StoreyKey) => {
    setStorey(nextStorey);
    setClipping((prev) => ({
      ...prev,
      y: {
        ...prev.y,
        enabled: true,
        value: nextStorey === "1F" ? 3.25 : 6.65,
        inverted: false,
      },
    }));
  }, []);

  const handleResetFullHeight = useCallback(() => {
    setClipping((prev) => ({
      ...prev,
      y: { ...prev.y, enabled: false, value: 6.9 },
    }));
  }, []);

  const handleChangeClipping = useCallback(
    (axis: "x" | "y" | "z", patch: Partial<ClippingState["x"]>) => {
      setClipping((prev) => {
        const nextAxis = { ...prev[axis], ...patch };
        if (axis === "y" && nextAxis.enabled) {
          setStorey(nextAxis.value < 3.45 ? "1F" : "2F");
        }
        return { ...prev, [axis]: nextAxis };
      });
    },
    []
  );

  const handleSelectElement = useCallback(
    (guid: string | null) => {
      setSelectedGuid(guid);
      if (!guid || !activeProject) return;
      const el = activeProject.elements.find((item) => item.guid === guid);
      if (el && el.storey !== storey) {
        setStorey(el.storey);
      }
    },
    [activeProject, storey]
  );

  const handleDragRadarFrom2D = useCallback((next: CameraRadarState) => {
    setRadar(next);
    setRadarDriveCmd((prev) => ({ radar: next, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const selectedElement = useMemo(() => {
    if (!activeProject || !selectedGuid) return null;
    return activeProject.elements.find((el) => el.guid === selectedGuid) ?? null;
  }, [activeProject, selectedGuid]);

  const toggleTheme = () => {
    setThemeMode((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      setCadDarkBg(next === "dark");
      return next;
    });
  };

  return (
    <Theme theme={neutralTheme} mode={themeMode}>
      <div className="obsidian-app" data-theme={themeMode}>
        {adminPortalOpen ? (
          <AdminPortal
            themeMode={themeMode}
            onToggleTheme={toggleTheme}
            onBackToViewer={() => setAdminPortalOpen(false)}
          />
        ) : !activeProject ? (
          <InviteGate
            themeMode={themeMode}
            onToggleTheme={toggleTheme}
            onOpenAdminPortal={() => setAdminPortalOpen(true)}
            onUnlocked={handleUnlocked}
          />
        ) : (
          <div className="workspace-shell">
            <TopNavBar
              projectTitle={activeProject.title}
              inviteCode={activeProject.code}
              remainingViews={remainingViews}
              layout={layout}
              themeMode={themeMode}
              panelOpen={panelOpen}
              onChangeLayout={setLayout}
              onToggleTheme={toggleTheme}
              onTogglePanel={() => setPanelOpen((prev) => !prev)}
              onOpenAdmin={() => setAdminPortalOpen(true)}
              onLogout={handleLogout}
            />

            <main className={`workspace-stage layout-${layout}`}>
              {(layout === "split-50" ||
                layout === "split-60" ||
                layout === "3d") && (
                <section className="stage-slot stage-3d">
                  <Viewport3D
                    elements={activeProject.elements}
                    layers={layers}
                    clipping={clipping}
                    wireframe={wireframe}
                    xray={xray}
                    measureMode={measureMode}
                    selectedGuid={selectedGuid}
                    themeMode={themeMode}
                    quickViewCommand={quickViewCmd}
                    externalRadarCommand={radarDriveCmd}
                    externalGlbFile={externalGlbFile}
                    onSelectElement={handleSelectElement}
                    onCameraRadarChange={setRadar}
                    onLoadedCustomModel={() => undefined}
                  />
                </section>
              )}

              {(layout === "split-50" ||
                layout === "split-60" ||
                layout === "2d") && (
                <section className="stage-slot stage-2d">
                  <Viewport2D
                    elements={activeProject.elements}
                    storey={storey}
                    layers={layers}
                    cadDarkBg={cadDarkBg}
                    measureMode={measureMode}
                    selectedGuid={selectedGuid}
                    radar={radar}
                    external2DFile={external2DFile}
                    onChangeStorey={handleChangeStorey}
                    onSelectElement={handleSelectElement}
                    onDragCameraRadar={handleDragRadarFrom2D}
                  />
                </section>
              )}

              <ControlPanel
                open={panelOpen}
                storey={storey}
                layers={layers}
                clipping={clipping}
                wireframe={wireframe}
                xray={xray}
                cadDarkBg={cadDarkBg}
                measureMode={measureMode}
                selectedElement={selectedElement}
                onChangeStorey={handleChangeStorey}
                onResetFullHeight={handleResetFullHeight}
                onToggleLayer={(key) =>
                  setLayers((prev) => ({ ...prev, [key]: !prev[key] }))
                }
                onChangeClipping={handleChangeClipping}
                onToggleWireframe={() => setWireframe((prev) => !prev)}
                onToggleXray={() => setXray((prev) => !prev)}
                onToggleCadBg={() => setCadDarkBg((prev) => !prev)}
                onToggleMeasure={() => setMeasureMode((prev) => !prev)}
                onQuickView={(view) =>
                  setQuickViewCmd((prev) => ({ view, seq: (prev?.seq ?? 0) + 1 }))
                }
                onLoadGlbFile={(file) => setExternalGlbFile(file)}
                onLoad2DFile={(file) => setExternal2DFile(file)}
              />

              <div className="anti-photo-watermark" aria-hidden="true">
                CONFIDENTIAL · {activeProject.code} · {telemetryDigest || "AES-256"} ·{" "}
                {watermarkTimestamp}
              </div>
            </main>
          </div>
        )}
      </div>
    </Theme>
  );
}

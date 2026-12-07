import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent,
} from "react";
import { GRID_AXES, LAYER_META } from "../data/demoProjects";
import { parseDxfText, parseSvgText } from "../engine/dxfParser";
import type {
  BimElementRecord,
  CameraRadarState,
  Custom2DDocument,
  LayerKey,
  StoreyKey,
} from "../types/viewer";

interface Viewport2DProps {
  elements: BimElementRecord[];
  storey: StoreyKey;
  layers: Record<LayerKey, boolean>;
  cadDarkBg: boolean;
  measureMode: boolean;
  selectedGuid: string | null;
  radar: CameraRadarState;
  external2DFile: File | null;
  onChangeStorey: (storey: StoreyKey) => void;
  onSelectElement: (guid: string | null) => void;
  onDragCameraRadar: (next: CameraRadarState) => void;
}

interface ViewTransform {
  offsetX: number;
  offsetY: number;
  scale: number;
}

export function Viewport2D({
  elements,
  storey,
  layers,
  cadDarkBg,
  measureMode,
  selectedGuid,
  radar,
  external2DFile,
  onChangeStorey,
  onSelectElement,
  onDragCameraRadar,
}: Viewport2DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);

  const [transform, setTransform] = useState<ViewTransform>({
    offsetX: 0,
    offsetY: 0,
    scale: 28,
  });
  const [measurePts, setMeasurePts] = useState<Array<[number, number]>>([]);
  const [snapPt, setSnapPt] = useState<[number, number] | null>(null);
  const [customDoc, setCustomDoc] = useState<Custom2DDocument | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const interactionRef = useRef<{
    mode: "none" | "pan" | "radar-cam" | "radar-target";
    startX: number;
    startY: number;
    moved: boolean;
    origOffsetX: number;
    origOffsetY: number;
  }>({
    mode: "none",
    startX: 0,
    startY: 0,
    moved: false,
    origOffsetX: 0,
    origOffsetY: 0,
  });

  const visibleElements = elements.filter(
    (el) => el.storey === storey && layers[el.layer]
  );

  // Collect snap vertices (grid intersections + visible element corners + custom DXF/SVG endpoints)
  const getSnapPoints = (): Array<[number, number]> => {
    const pts: Array<[number, number]> = [];
    if (customDoc) {
      for (const prim of customDoc.primitives) {
        if (prim.points) {
          for (const p of prim.points) pts.push(p);
        }
        if (prim.center) pts.push(prim.center);
      }
      return pts;
    }

    if (layers.site) {
      for (const x of GRID_AXES.xCoords) {
        for (const z of GRID_AXES.zCoords) {
          pts.push([x, z]);
        }
      }
    }
    for (const el of visibleElements) {
      const [cx, , cz] = el.worldCenter;
      const hw = el.size[0] / 2;
      const hd = el.size[2] / 2;
      pts.push(
        [cx - hw, cz - hd],
        [cx + hw, cz - hd],
        [cx + hw, cz + hd],
        [cx - hw, cz + hd],
        [cx, cz]
      );
    }
    return pts;
  };

  const worldToScreen = useCallback(
    (wx: number, wz: number, w: number, h: number): [number, number] => [
      w / 2 + transform.offsetX + wx * transform.scale,
      h / 2 + transform.offsetY + wz * transform.scale,
    ],
    [transform.offsetX, transform.offsetY, transform.scale]
  );

  const screenToWorld = (
    sx: number,
    sy: number,
    w: number,
    h: number
  ): [number, number] => [
    (sx - w / 2 - transform.offsetX) / transform.scale,
    (sy - h / 2 - transform.offsetY) / transform.scale,
  ];

  // Clear measure when measureMode turns off
  useEffect(() => {
    if (!measureMode) {
      setMeasurePts([]);
      setSnapPt(null);
    }
  }, [measureMode]);

  // Parse local .DXF / .SVG file
  const handleLoadFile = async (file: File) => {
    const text = await file.text();
    if (/\.dxf$/i.test(file.name)) {
      const doc = parseDxfText(file.name, text);
      setCustomDoc(doc);
      fitBounds(doc.bounds);
    } else if (/\.svg$/i.test(file.name)) {
      const doc = parseSvgText(file.name, text);
      setCustomDoc(doc);
      fitBounds(doc.bounds);
    }
  };

  const fitBounds = (bounds: Custom2DDocument["bounds"]) => {
    const host = hostRef.current;
    if (!host) return;
    const spanX = Math.max(1, bounds.maxX - bounds.minX);
    const spanY = Math.max(1, bounds.maxY - bounds.minY);
    const scale = Math.min(
      (host.clientWidth * 0.72) / spanX,
      (host.clientHeight * 0.72) / spanY
    );
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    setTransform({
      scale: Math.max(0.05, scale),
      offsetX: -cx * scale,
      offsetY: -cy * scale,
    });
  };

  useEffect(() => {
    if (external2DFile) {
      void handleLoadFile(external2DFile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [external2DFile]);

  // Draw 2D engineering plan + radar + measurement
  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      // Background
      ctx.fillStyle = cadDarkBg ? "#0B0D12" : "#F8FAFC";
      ctx.fillRect(0, 0, w, h);

      // Subtle CAD grid
      const gridStep = Math.max(16, transform.scale);
      ctx.strokeStyle = cadDarkBg
        ? "rgba(148, 163, 184, 0.08)"
        : "rgba(15, 23, 42, 0.07)";
      ctx.lineWidth = 1;
      const startX = ((w / 2 + transform.offsetX) % gridStep + gridStep) % gridStep;
      const startY = ((h / 2 + transform.offsetY) % gridStep + gridStep) % gridStep;
      ctx.beginPath();
      for (let x = startX; x < w; x += gridStep) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = startY; y < h; y += gridStep) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      if (customDoc) {
        ctx.strokeStyle = cadDarkBg ? "#38BDF8" : "#0F172A";
        ctx.lineWidth = 1.4;
        for (const prim of customDoc.primitives) {
          ctx.beginPath();
          if ((prim.kind === "line" || prim.kind === "polyline") && prim.points) {
            prim.points.forEach(([x, y], idx) => {
              const [sx, sy] = worldToScreen(x, y, w, h);
              if (idx === 0) ctx.moveTo(sx, sy);
              else ctx.lineTo(sx, sy);
            });
          } else if (prim.kind === "circle" && prim.center && prim.radius) {
            const [sx, sy] = worldToScreen(prim.center[0], prim.center[1], w, h);
            ctx.arc(sx, sy, prim.radius * transform.scale, 0, Math.PI * 2);
          } else if (prim.kind === "arc" && prim.center && prim.radius) {
            const [sx, sy] = worldToScreen(prim.center[0], prim.center[1], w, h);
            ctx.arc(
              sx,
              sy,
              prim.radius * transform.scale,
              prim.startAngle ?? 0,
              prim.endAngle ?? Math.PI * 2
            );
          }
          ctx.stroke();
        }
      } else {
        // Draw Structural Axes A~D / 1~4
        if (layers.site) {
          ctx.save();
          ctx.setLineDash([6, 4]);
          ctx.strokeStyle = cadDarkBg
            ? "rgba(226, 168, 75, 0.35)"
            : "rgba(166, 106, 20, 0.45)";
          ctx.lineWidth = 1;

          GRID_AXES.xCoords.forEach((x, idx) => {
            const [sx, sy1] = worldToScreen(x, -6.4, w, h);
            const [, sy2] = worldToScreen(x, 6.4, w, h);
            ctx.beginPath();
            ctx.moveTo(sx, sy1);
            ctx.lineTo(sx, sy2);
            ctx.stroke();

            ctx.setLineDash([]);
            ctx.fillStyle = cadDarkBg ? "#E2A84B" : "#9A5B0B";
            ctx.font = "600 11px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(GRID_AXES.xLabels[idx], sx, sy1 - 8);
            ctx.setLineDash([6, 4]);
          });

          GRID_AXES.zCoords.forEach((z, idx) => {
            const [sx1, sy] = worldToScreen(-8.2, z, w, h);
            const [sx2] = worldToScreen(8.2, z, w, h);
            ctx.beginPath();
            ctx.moveTo(sx1, sy);
            ctx.lineTo(sx2, sy);
            ctx.stroke();

            ctx.setLineDash([]);
            ctx.fillStyle = cadDarkBg ? "#38BDF8" : "#0369A1";
            ctx.font = "600 11px system-ui, sans-serif";
            ctx.textAlign = "right";
            ctx.fillText(GRID_AXES.zLabels[idx], sx1 - 8, sy + 4);
            ctx.setLineDash([6, 4]);
          });
          ctx.restore();
        }

        // Draw storey BIM elements
        for (const el of visibleElements) {
          const [cx, , cz] = el.worldCenter;
          const [sx1, sy1] = worldToScreen(
            cx - el.size[0] / 2,
            cz - el.size[2] / 2,
            w,
            h
          );
          const rw = el.size[0] * transform.scale;
          const rh = el.size[2] * transform.scale;
          const isSelected = selectedGuid === el.guid;
          const baseColor = cadDarkBg
            ? LAYER_META[el.layer].colorDark
            : LAYER_META[el.layer].colorLight;

          ctx.fillStyle = isSelected
            ? "rgba(56, 189, 248, 0.38)"
            : el.layer === "site"
              ? cadDarkBg
                ? "rgba(30, 34, 43, 0.45)"
                : "rgba(203, 213, 225, 0.35)"
              : el.layer === "structure" && el.ifcClass === "IfcSlab"
                ? cadDarkBg
                  ? "rgba(100, 116, 139, 0.14)"
                  : "rgba(148, 163, 184, 0.16)"
                : `${baseColor}33`;

          ctx.strokeStyle = isSelected ? "#38BDF8" : baseColor;
          ctx.lineWidth = isSelected ? 2.4 : 1.3;
          ctx.fillRect(sx1, sy1, rw, rh);
          ctx.strokeRect(sx1, sy1, rw, rh);

          // Stair tread lines
          if (el.shape2d === "stair") {
            ctx.beginPath();
            for (let i = 1; i < 10; i += 1) {
              const tx = sx1 + (rw * i) / 10;
              ctx.moveTo(tx, sy1);
              ctx.lineTo(tx, sy1 + rh);
            }
            ctx.stroke();
          }

          if (el.ifcClass !== "IfcSite" && el.ifcClass !== "IfcSlab") {
            ctx.fillStyle = isSelected
              ? "#38BDF8"
              : cadDarkBg
                ? "#E2E8F0"
                : "#0F172A";
            ctx.font = "600 10px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(el.code, sx1 + rw / 2, sy1 + rh / 2 + 3);
          }
        }

        // Draw 2D Camera Radar (3D camera position + view cone)
        const [camSx, camSy] = worldToScreen(radar.posX, radar.posZ, w, h);
        const [tgtSx, tgtSy] = worldToScreen(radar.targetX, radar.targetZ, w, h);
        const angle = Math.atan2(tgtSy - camSy, tgtSx - camSx);

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(camSx, camSy);
        ctx.arc(camSx, camSy, 54, angle - 0.42, angle + 0.42);
        ctx.closePath();
        ctx.fillStyle = cadDarkBg
          ? "rgba(226, 168, 75, 0.2)"
          : "rgba(217, 119, 6, 0.18)";
        ctx.fill();

        ctx.strokeStyle = "#E2A84B";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(camSx, camSy);
        ctx.lineTo(tgtSx, tgtSy);
        ctx.stroke();
        ctx.setLineDash([]);

        // Target node
        ctx.beginPath();
        ctx.arc(tgtSx, tgtSy, 5, 0, Math.PI * 2);
        ctx.fillStyle = "#38BDF8";
        ctx.fill();

        // Camera node
        ctx.beginPath();
        ctx.arc(camSx, camSy, 7, 0, Math.PI * 2);
        ctx.fillStyle = "#E2A84B";
        ctx.fill();
        ctx.strokeStyle = "#08090C";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }

      // Draw snap indicator & 2-point measurement
      if (measureMode && snapPt) {
        const [sx, sy] = worldToScreen(snapPt[0], snapPt[1], w, h);
        ctx.beginPath();
        ctx.arc(sx, sy, 6, 0, Math.PI * 2);
        ctx.strokeStyle = "#38BDF8";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      if (measurePts.length > 0) {
        ctx.save();
        measurePts.forEach(([wx, wz]) => {
          const [sx, sy] = worldToScreen(wx, wz, w, h);
          ctx.beginPath();
          ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = "#38BDF8";
          ctx.fill();
        });
        if (measurePts.length === 2) {
          const [x1, y1] = worldToScreen(measurePts[0][0], measurePts[0][1], w, h);
          const [x2, y2] = worldToScreen(measurePts[1][0], measurePts[1][1], w, h);
          ctx.strokeStyle = "#E2A84B";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          const dist = Math.hypot(
            measurePts[1][0] - measurePts[0][0],
            measurePts[1][1] - measurePts[0][1]
          );
          const mx = (x1 + x2) / 2;
          const my = (y1 + y2) / 2 - 10;
          const label = `${dist.toFixed(2)} m`;
          ctx.font = "600 12px system-ui, sans-serif";
          const tw = ctx.measureText(label).width + 12;
          ctx.fillStyle = "rgba(8, 9, 12, 0.88)";
          ctx.fillRect(mx - tw / 2, my - 11, tw, 20);
          ctx.fillStyle = "#E2A84B";
          ctx.textAlign = "center";
          ctx.fillText(label, mx, my + 3);
        }
        ctx.restore();
      }

      ctx.restore();
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(host);
    return () => ro.disconnect();
  }, [
    visibleElements,
    layers,
    cadDarkBg,
    selectedGuid,
    radar,
    transform,
    measureMode,
    measurePts,
    snapPt,
    customDoc,
    worldToScreen,
  ]);

  const handleWheel = (e: WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setTransform((prev) => ({
      ...prev,
      scale: Math.max(4, Math.min(240, prev.scale * factor)),
    }));
  };

  const findNearestSnap = (
    sx: number,
    sy: number,
    w: number,
    h: number
  ): [number, number] | null => {
    const candidates = getSnapPoints();
    let best: [number, number] | null = null;
    let bestDist = 14;
    for (const pt of candidates) {
      const [px, py] = worldToScreen(pt[0], pt[1], w, h);
      const d = Math.hypot(px - sx, py - sy);
      if (d < bestDist) {
        bestDist = d;
        best = pt;
      }
    }
    return best;
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (!customDoc) {
      const [camSx, camSy] = worldToScreen(radar.posX, radar.posZ, rect.width, rect.height);
      const [tgtSx, tgtSy] = worldToScreen(
        radar.targetX,
        radar.targetZ,
        rect.width,
        rect.height
      );
      if (Math.hypot(sx - camSx, sy - camSy) < 14) {
        interactionRef.current = {
          mode: "radar-cam",
          startX: e.clientX,
          startY: e.clientY,
          moved: false,
          origOffsetX: transform.offsetX,
          origOffsetY: transform.offsetY,
        };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (Math.hypot(sx - tgtSx, sy - tgtSy) < 12) {
        interactionRef.current = {
          mode: "radar-target",
          startX: e.clientX,
          startY: e.clientY,
          moved: false,
          origOffsetX: transform.offsetX,
          origOffsetY: transform.offsetY,
        };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
    }

    interactionRef.current = {
      mode: "pan",
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      origOffsetX: transform.offsetX,
      origOffsetY: transform.offsetY,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (measureMode) {
      setSnapPt(findNearestSnap(sx, sy, rect.width, rect.height));
    }

    const st = interactionRef.current;
    if (st.mode === "none") return;

    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (Math.hypot(dx, dy) > 4) st.moved = true;

    if (st.mode === "pan" && st.moved) {
      setTransform((prev) => ({
        ...prev,
        offsetX: st.origOffsetX + dx,
        offsetY: st.origOffsetY + dy,
      }));
    } else if (st.mode === "radar-cam") {
      const [wx, wz] = screenToWorld(sx, sy, rect.width, rect.height);
      onDragCameraRadar({ ...radar, posX: wx, posZ: wz });
    } else if (st.mode === "radar-target") {
      const [wx, wz] = screenToWorld(sx, sy, rect.width, rect.height);
      onDragCameraRadar({ ...radar, targetX: wx, targetZ: wz });
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const st = interactionRef.current;
    interactionRef.current.mode = "none";

    if (!canvas || st.moved || st.mode === "radar-cam" || st.mode === "radar-target") {
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (measureMode) {
      const snapped =
        findNearestSnap(sx, sy, rect.width, rect.height) ??
        screenToWorld(sx, sy, rect.width, rect.height);
      setMeasurePts((prev) => (prev.length >= 2 ? [snapped] : [...prev, snapped]));
      return;
    }

    if (customDoc) return;

    const [wx, wz] = screenToWorld(sx, sy, rect.width, rect.height);
    // Pick smallest matching element first so columns/walls beat slabs/site
    const candidates = visibleElements
      .filter((el) => {
        const [cx, , cz] = el.worldCenter;
        return (
          wx >= cx - el.size[0] / 2 &&
          wx <= cx + el.size[0] / 2 &&
          wz >= cz - el.size[2] / 2 &&
          wz <= cz + el.size[2] / 2
        );
      })
      .sort((a, b) => a.size[0] * a.size[2] - b.size[0] * b.size[2]);

    onSelectElement(candidates[0]?.guid ?? null);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file && /\.(dxf|svg)$/i.test(file.name)) {
      void handleLoadFile(file);
    }
  };

  return (
    <div
      ref={hostRef}
      className={`viewport-pane ${dragActive ? "is-drag-over" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
      aria-label="2D 工程平面檢視區"
    >
      <div className="pane-badge-row">
        <span className="pane-capsule">
          2D PLAN {customDoc ? `· ${customDoc.fileName}` : `· ${storey} 平面`}
        </span>
        {!customDoc ? (
          <div className="storey-switch-group">
            {(["1F", "2F"] as StoreyKey[]).map((st) => (
              <button
                key={st}
                type="button"
                className={`pane-mini-btn ${storey === st ? "is-active" : ""}`}
                onClick={() => onChangeStorey(st)}
              >
                {st}
              </button>
            ))}
          </div>
        ) : (
          <button
            type="button"
            className="pane-mini-btn"
            onClick={() => {
              setCustomDoc(null);
              setTransform({ offsetX: 0, offsetY: 0, scale: 28 });
            }}
          >
            還原示範
          </button>
        )}
        <button
          type="button"
          className="pane-mini-btn"
          onClick={() => setTransform({ offsetX: 0, offsetY: 0, scale: 28 })}
        >
          置中
        </button>
      </div>

      <canvas
        ref={canvasRef}
        className="canvas-host"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      />
    </div>
  );
}

import DxfParser from "dxf-parser";
import type { Custom2DDocument, Custom2DPrimitive } from "../types/viewer";

function computeBounds(primitives: Custom2DPrimitive[]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const include = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  for (const prim of primitives) {
    if (prim.points) {
      for (const [x, y] of prim.points) include(x, y);
    }
    if (prim.center && prim.radius !== undefined) {
      include(prim.center[0] - prim.radius, prim.center[1] - prim.radius);
      include(prim.center[0] + prim.radius, prim.center[1] + prim.radius);
    }
  }

  if (!Number.isFinite(minX)) {
    return { minX: -10, maxX: 10, minY: -10, maxY: 10 };
  }
  return { minX, maxX, minY, maxY };
}

export function parseDxfText(fileName: string, text: string): Custom2DDocument {
  const parser = new DxfParser();
  const parsed = parser.parseSync(text);
  const primitives: Custom2DPrimitive[] = [];

  for (const entity of parsed?.entities ?? []) {
    const layer = entity.layer || "0";
    if (entity.type === "LINE" && entity.vertices && entity.vertices.length >= 2) {
      primitives.push({
        kind: "line",
        layer,
        points: [
          [entity.vertices[0].x, entity.vertices[0].y],
          [entity.vertices[1].x, entity.vertices[1].y],
        ],
      });
    } else if (
      (entity.type === "LWPOLYLINE" || entity.type === "POLYLINE") &&
      entity.vertices &&
      entity.vertices.length >= 2
    ) {
      const pts: Array<[number, number]> = entity.vertices.map((v) => [v.x, v.y]);
      if (entity.shape && pts.length > 2) {
        pts.push(pts[0]);
      }
      primitives.push({ kind: "polyline", layer, points: pts });
    } else if (entity.type === "CIRCLE" && entity.center && entity.radius) {
      primitives.push({
        kind: "circle",
        layer,
        center: [entity.center.x, entity.center.y],
        radius: entity.radius,
      });
    } else if (entity.type === "ARC" && entity.center && entity.radius) {
      primitives.push({
        kind: "arc",
        layer,
        center: [entity.center.x, entity.center.y],
        radius: entity.radius,
        startAngle: entity.startAngle ?? 0,
        endAngle: entity.endAngle ?? Math.PI * 2,
      });
    }
  }

  return {
    fileName,
    format: "dxf",
    primitives,
    bounds: computeBounds(primitives),
  };
}

export function parseSvgText(fileName: string, text: string): Custom2DDocument {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const primitives: Custom2DPrimitive[] = [];

  doc.querySelectorAll("line").forEach((el) => {
    const x1 = Number(el.getAttribute("x1") ?? 0);
    const y1 = Number(el.getAttribute("y1") ?? 0);
    const x2 = Number(el.getAttribute("x2") ?? 0);
    const y2 = Number(el.getAttribute("y2") ?? 0);
    primitives.push({
      kind: "line",
      layer: el.getAttribute("data-layer") || "SVG",
      points: [
        [x1, -y1],
        [x2, -y2],
      ],
    });
  });

  doc.querySelectorAll("rect").forEach((el) => {
    const x = Number(el.getAttribute("x") ?? 0);
    const y = Number(el.getAttribute("y") ?? 0);
    const w = Number(el.getAttribute("width") ?? 0);
    const h = Number(el.getAttribute("height") ?? 0);
    primitives.push({
      kind: "polyline",
      layer: el.getAttribute("data-layer") || "SVG",
      points: [
        [x, -y],
        [x + w, -y],
        [x + w, -(y + h)],
        [x, -(y + h)],
        [x, -y],
      ],
    });
  });

  doc.querySelectorAll("circle").forEach((el) => {
    const cx = Number(el.getAttribute("cx") ?? 0);
    const cy = Number(el.getAttribute("cy") ?? 0);
    const r = Number(el.getAttribute("r") ?? 0);
    if (r > 0) {
      primitives.push({
        kind: "circle",
        layer: el.getAttribute("data-layer") || "SVG",
        center: [cx, -cy],
        radius: r,
      });
    }
  });

  doc.querySelectorAll("polyline, polygon").forEach((el) => {
    const raw = (el.getAttribute("points") ?? "").trim();
    if (!raw) return;
    const nums = raw
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    const pts: Array<[number, number]> = [];
    for (let i = 0; i + 1 < nums.length; i += 2) {
      pts.push([nums[i], -nums[i + 1]]);
    }
    if (el.tagName.toLowerCase() === "polygon" && pts.length > 2) {
      pts.push(pts[0]);
    }
    if (pts.length >= 2) {
      primitives.push({
        kind: "polyline",
        layer: el.getAttribute("data-layer") || "SVG",
        points: pts,
      });
    }
  });

  return {
    fileName,
    format: "svg",
    primitives,
    bounds: computeBounds(primitives),
  };
}

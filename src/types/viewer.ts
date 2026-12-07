export type ProjectMode = "ifc-sync" | "3d" | "2d";

export type ViewLayoutMode = "split-50" | "split-60" | "3d" | "2d";

export type ThemeMode = "dark" | "light";

export type StoreyKey = "1F" | "2F";

export type LayerKey =
  | "structure"
  | "envelope"
  | "openings"
  | "interior"
  | "site";

export type QuickCameraView = "iso" | "top" | "front" | "right" | "reset";

export interface BimElementRecord {
  guid: string;
  code: string;
  name: string;
  ifcClass: string;
  storey: StoreyKey;
  layer: LayerKey;
  dimensions: string;
  material: string;
  worldCenter: [number, number, number];
  /** [widthX, heightY, depthZ] in meters for procedural 3D/2D geometry */
  size: [number, number, number];
  /** Optional 2D shape hint */
  shape2d?: "rect" | "circle" | "stair";
}

export interface DecryptedAssetPayload {
  glbBase64?: string;
  glbFileName?: string;
  plan2DText?: string;
  plan2DFormat?: "dxf" | "svg";
  plan2DFileName?: string;
  elements?: BimElementRecord[];
}

export interface ProjectRecord {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  mode: ProjectMode;
  defaultLayout: ViewLayoutMode;
  expiresAt: string;
  maxViews: number;
  usedViews: number;
  revoked: boolean;
  encryptedBundleUrl?: string;
  bundleId?: string;
  chunkCount?: number;
  fileName3D?: string;
  fileName2D?: string;
  elements: BimElementRecord[];
  decryptedAssets?: DecryptedAssetPayload;
}

export interface InviteRecord {
  code?: string;
  codeHash: string;
  projectId: string;
  title: string;
  mode: ProjectMode;
  defaultLayout: ViewLayoutMode;
  expiresAt: string | { toDate: () => Date };
  maxViews: number;
  usedViews: number;
  revoked: boolean;
  bundleKeyB64?: string;
  encryptedBundleUrl?: string;
  bundleId?: string;
  chunkCount?: number;
  fileName3D?: string;
  fileName2D?: string;
  createdAt?: string;
}

export interface CloudInviteSummary {
  codeHash: string;
  displayCode: string;
  projectId: string;
  title: string;
  mode: ProjectMode;
  defaultLayout: ViewLayoutMode;
  expiresAtIso: string;
  maxViews: number;
  usedViews: number;
  revoked: boolean;
  bundleId?: string;
  chunkCount?: number;
  fileName3D?: string;
  fileName2D?: string;
}

export interface InviteValidationResult {
  ok: boolean;
  reason?:
    | "invalid"
    | "expired"
    | "limit"
    | "revoked"
    | "crypto-unavailable"
    | "error";
  message: string;
  project?: ProjectRecord;
  remainingViews?: number;
  telemetryDigest?: string;
  sourceMode: "local" | "firebase";
}

export interface ClippingAxisState {
  enabled: boolean;
  value: number;
  inverted: boolean;
}

export interface ClippingState {
  x: ClippingAxisState;
  y: ClippingAxisState;
  z: ClippingAxisState;
}

export interface CameraRadarState {
  posX: number;
  posZ: number;
  targetX: number;
  targetZ: number;
}

export interface Custom2DPrimitive {
  kind: "line" | "polyline" | "circle" | "arc";
  layer: string;
  points?: Array<[number, number]>;
  center?: [number, number];
  radius?: number;
  startAngle?: number;
  endAngle?: number;
}

export interface Custom2DDocument {
  fileName: string;
  format: "dxf" | "svg";
  primitives: Custom2DPrimitive[];
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
}

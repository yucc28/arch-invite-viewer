import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getFirestore,
  setDoc,
  Timestamp,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import { resolveSyncRuntime } from "../config/firebase";
import { DEMO_BIM_ELEMENTS } from "../data/demoProjects";
import type {
  BimElementRecord,
  CloudInviteSummary,
  DecryptedAssetPayload,
  ProjectMode,
  ViewLayoutMode,
} from "../types/viewer";
import {
  deleteBundleChunks,
  encryptAndUploadBundleChunks,
  fileToBase64,
  MAX_UPLOAD_TOTAL_BYTES,
} from "./bundleStorageService";
import { sha256Hex } from "./cryptoService";

function getFirebaseApp(): FirebaseApp {
  const runtime = resolveSyncRuntime();
  if (!runtime.enabled || !runtime.config) {
    throw new Error("目前未設定 Firebase 雲端組態，無法執行雲端管理操作。");
  }
  return getApps().length > 0 ? getApps()[0] : initializeApp(runtime.config);
}

export function getAdminFirestore(): Firestore {
  return getFirestore(getFirebaseApp());
}

export function subscribeAdminAuth(cb: (user: User | null) => void): () => void {
  const runtime = resolveSyncRuntime();
  if (!runtime.enabled) {
    cb(null);
    return () => undefined;
  }
  const auth = getAuth(getFirebaseApp());
  return onAuthStateChanged(auth, cb);
}

export async function signInAdmin(email: string, password: string): Promise<User> {
  const auth = getAuth(getFirebaseApp());
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function signOutAdmin(): Promise<void> {
  const runtime = resolveSyncRuntime();
  if (!runtime.enabled) return;
  const auth = getAuth(getFirebaseApp());
  await signOut(auth);
}

function toDefaultLayout(mode: ProjectMode): ViewLayoutMode {
  if (mode === "3d") return "3d";
  if (mode === "2d") return "2d";
  return "split-50";
}

function normalizeExpiresIso(raw: unknown): string {
  if (raw && typeof raw === "object" && "toDate" in raw) {
    const fn = (raw as { toDate: () => Date }).toDate;
    if (typeof fn === "function") return fn().toISOString();
  }
  return typeof raw === "string" ? raw : new Date().toISOString();
}

export async function listCloudInvites(): Promise<CloudInviteSummary[]> {
  const db = getAdminFirestore();
  const snap = await getDocs(collection(db, "invites"));
  const items: CloudInviteSummary[] = [];
  snap.forEach((docSnap) => {
    const d = docSnap.data();
    items.push({
      codeHash: docSnap.id,
      displayCode: String(d.displayCode || d.code || `${docSnap.id.slice(0, 10)}...`),
      projectId: String(d.projectId || ""),
      title: String(d.title || "未命名案件"),
      mode: (d.mode as ProjectMode) || "ifc-sync",
      defaultLayout: (d.defaultLayout as ViewLayoutMode) || "split-50",
      expiresAtIso: normalizeExpiresIso(d.expiresAt),
      maxViews: Number(d.maxViews ?? 10),
      usedViews: Number(d.usedViews ?? 0),
      revoked: Boolean(d.revoked),
      bundleId: d.bundleId ? String(d.bundleId) : undefined,
      chunkCount: typeof d.chunkCount === "number" ? d.chunkCount : undefined,
      fileName3D: d.fileName3D ? String(d.fileName3D) : undefined,
      fileName2D: d.fileName2D ? String(d.fileName2D) : undefined,
    });
  });
  return items.sort((a, b) => b.expiresAtIso.localeCompare(a.expiresAtIso));
}

export interface PublishCloudProjectInput {
  code: string;
  title: string;
  mode: ProjectMode;
  maxViews: number;
  expiresDate: string; // YYYY-MM-DD
  file3D: File | null;
  file2D: File | null;
  elementsJsonFile: File | null;
  onProgress?: (pct: number, status: string) => void;
}

export async function publishCloudProjectAndInvite(
  input: PublishCloudProjectInput
): Promise<CloudInviteSummary> {
  const code = input.code.trim().toUpperCase();
  if (!code) throw new Error("請輸入邀請碼。");

  const totalSize =
    (input.file3D?.size ?? 0) +
    (input.file2D?.size ?? 0) +
    (input.elementsJsonFile?.size ?? 0);
  if (totalSize > MAX_UPLOAD_TOTAL_BYTES) {
    throw new Error(
      `檔案總容量 ${(totalSize / 1024 / 1024).toFixed(1)} MB 超過免費 Spark 建議上限（14 MB），請先精簡模型再上傳。`
    );
  }

  const db = getAdminFirestore();
  input.onProgress?.(5, "正在讀取本機模型與圖面...");

  const payload: DecryptedAssetPayload = {
    elements: DEMO_BIM_ELEMENTS,
  };

  if (input.file3D) {
    payload.glbBase64 = await fileToBase64(input.file3D);
    payload.glbFileName = input.file3D.name;
  }

  if (input.file2D) {
    payload.plan2DText = await input.file2D.text();
    payload.plan2DFileName = input.file2D.name;
    payload.plan2DFormat = /\.svg$/i.test(input.file2D.name) ? "svg" : "dxf";
  }

  if (input.elementsJsonFile) {
    const parsed = JSON.parse(await input.elementsJsonFile.text()) as
      | BimElementRecord[]
      | { elements?: BimElementRecord[] };
    const list = Array.isArray(parsed) ? parsed : parsed.elements;
    if (Array.isArray(list) && list.length > 0) {
      payload.elements = list;
    }
  }

  const codeHash = await sha256Hex(code);
  const projectId = `proj-${Date.now()}`;
  const bundleId = `bnd-${codeHash.slice(0, 12)}-${Date.now()}`;

  const uploaded = await encryptAndUploadBundleChunks(
    db,
    bundleId,
    payload,
    input.onProgress
  );

  input.onProgress?.(94, "正在寫入 Firebase Firestore 邀請碼控管文件...");

  const expiresDateObj = new Date(`${input.expiresDate}T23:59:59+08:00`);
  const expiresTs = Timestamp.fromDate(
    Number.isNaN(expiresDateObj.getTime())
      ? new Date(Date.now() + 30 * 86400_000)
      : expiresDateObj
  );

  const defaultLayout = toDefaultLayout(input.mode);

  await setDoc(doc(db, "invites", codeHash), {
    displayCode: code,
    projectId,
    title: input.title.trim() || `建築審圖案 · ${code}`,
    mode: input.mode,
    defaultLayout,
    expiresAt: expiresTs,
    maxViews: Math.max(1, input.maxViews),
    usedViews: 0,
    revoked: false,
    bundleId: uploaded.bundleId,
    chunkCount: uploaded.chunkCount,
    bundleKeyB64: uploaded.keyB64,
    fileName3D: input.file3D?.name ?? null,
    fileName2D: input.file2D?.name ?? null,
    createdAt: new Date().toISOString(),
  });

  input.onProgress?.(100, "加密上傳與發碼完成！");

  return {
    codeHash,
    displayCode: code,
    projectId,
    title: input.title.trim() || `建築審圖案 · ${code}`,
    mode: input.mode,
    defaultLayout,
    expiresAtIso: expiresTs.toDate().toISOString(),
    maxViews: Math.max(1, input.maxViews),
    usedViews: 0,
    revoked: false,
    bundleId: uploaded.bundleId,
    chunkCount: uploaded.chunkCount,
    fileName3D: input.file3D?.name,
    fileName2D: input.file2D?.name,
  };
}

export async function toggleCloudInviteRevoke(
  codeHash: string,
  nextRevoked: boolean
): Promise<void> {
  const db = getAdminFirestore();
  await updateDoc(doc(db, "invites", codeHash), { revoked: nextRevoked });
}

export async function addCloudInviteViews(
  codeHash: string,
  nextMaxViews: number
): Promise<void> {
  const db = getAdminFirestore();
  await updateDoc(doc(db, "invites", codeHash), {
    maxViews: Math.max(1, nextMaxViews),
  });
}

export async function deleteCloudInviteAndBundle(
  item: CloudInviteSummary
): Promise<void> {
  const db = getAdminFirestore();
  if (item.bundleId && item.chunkCount) {
    await deleteBundleChunks(db, item.bundleId, item.chunkCount);
  }
  await deleteDoc(doc(db, "invites", item.codeHash));
}

import { initializeApp, getApps } from "firebase/app";
import { doc, getFirestore, runTransaction } from "firebase/firestore";
import { resolveSyncRuntime } from "../config/firebase";
import { DEMO_BIM_ELEMENTS, DEMO_PROJECTS } from "../data/demoProjects";
import { SITE_COPY } from "../data/siteCopy";
import type {
  DecryptedAssetPayload,
  InviteRecord,
  InviteValidationResult,
  ProjectMode,
  ProjectRecord,
  ViewLayoutMode,
} from "../types/viewer";
import { downloadAndDecryptBundleChunks } from "./bundleStorageService";
import {
  CryptoEnvironmentError,
  decryptJsonBundle,
  encryptJsonBundle,
  isWebCryptoAvailable,
  sha256Hex,
} from "./cryptoService";

const STORAGE_KEY = "arch_invite_viewer_local_invites_v1";

function toDefaultLayout(mode: ProjectMode): ViewLayoutMode {
  if (mode === "3d") return "3d";
  if (mode === "2d") return "2d";
  return "split-50";
}

function parseExpiresMs(expiresAt: InviteRecord["expiresAt"]): {
  ms: number;
  iso: string;
} {
  if (expiresAt && typeof expiresAt === "object" && "toDate" in expiresAt) {
    const dt = expiresAt.toDate();
    return { ms: dt.getTime(), iso: dt.toISOString() };
  }
  const iso = String(expiresAt || "");
  return { ms: Date.parse(iso), iso };
}

function buildInitialLocalProjects(): ProjectRecord[] {
  return DEMO_PROJECTS.map((item) => ({
    ...item,
    elements: item.elements.map((el) => ({ ...el })),
  }));
}

export function loadLocalProjects(): ProjectRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = buildInitialLocalProjects();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw) as ProjectRecord[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return buildInitialLocalProjects();
    }
    return parsed;
  } catch {
    return buildInitialLocalProjects();
  }
}

function saveLocalProjects(projects: ProjectRecord[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

export function resetLocalProjects(): ProjectRecord[] {
  const seeded = buildInitialLocalProjects();
  saveLocalProjects(seeded);
  return seeded;
}

export function createLocalInvite(input: {
  code: string;
  title: string;
  mode: ProjectMode;
  maxViews: number;
  expiresAt: string;
  fileName3D?: string;
  fileName2D?: string;
  decryptedAssets?: DecryptedAssetPayload;
}): ProjectRecord[] {
  const normalized = input.code.trim().toUpperCase();
  const projects = loadLocalProjects().filter((p) => p.code !== normalized);
  const newProject: ProjectRecord = {
    id: `proj-custom-${Date.now()}`,
    code: normalized,
    title: input.title.trim() || `自訂建築審圖案 · ${normalized}`,
    subtitle: "本機示範模式即時核發邀請碼",
    mode: input.mode,
    defaultLayout: toDefaultLayout(input.mode),
    expiresAt: input.expiresAt,
    maxViews: Math.max(1, input.maxViews),
    usedViews: 0,
    revoked: false,
    fileName3D: input.fileName3D,
    fileName2D: input.fileName2D,
    elements: input.decryptedAssets?.elements ?? DEMO_BIM_ELEMENTS,
    decryptedAssets: input.decryptedAssets,
  };
  const updated = [newProject, ...projects];
  saveLocalProjects(updated);
  return updated;
}

export function toggleLocalRevoke(code: string): ProjectRecord[] {
  const normalized = code.trim().toUpperCase();
  const updated = loadLocalProjects().map((p) =>
    p.code === normalized ? { ...p, revoked: !p.revoked } : p
  );
  saveLocalProjects(updated);
  return updated;
}

export function isFirebaseSyncEnabled(): boolean {
  return resolveSyncRuntime().enabled;
}

export async function validateAndUnlockInvite(
  rawCode: string,
  onStep?: (stepIndex: number) => void
): Promise<InviteValidationResult> {
  const code = rawCode.trim().toUpperCase();
  const runtime = resolveSyncRuntime();

  if (!code) {
    return {
      ok: false,
      reason: "invalid",
      message: "請輸入有效的案件邀請碼。",
      sourceMode: runtime.mode,
    };
  }

  if (!isWebCryptoAvailable()) {
    return {
      ok: false,
      reason: "crypto-unavailable",
      message: SITE_COPY.cryptoUnavailableHelp,
      sourceMode: runtime.mode,
    };
  }

  try {
    onStep?.(0);
    const codeHash = await sha256Hex(code);

    if (runtime.enabled && runtime.config) {
      return await unlockViaFirebase(code, codeHash, runtime.config, onStep);
    }

    return await unlockViaLocalFallback(code, codeHash, onStep);
  } catch (err) {
    if (err instanceof CryptoEnvironmentError) {
      return {
        ok: false,
        reason: "crypto-unavailable",
        message: err.message,
        sourceMode: runtime.mode,
      };
    }
    return {
      ok: false,
      reason: "error",
      message:
        err instanceof Error
          ? err.message
          : "驗證或解密過程發生未知錯誤，請稍後再試。",
      sourceMode: runtime.mode,
    };
  }
}

async function unlockViaLocalFallback(
  code: string,
  codeHash: string,
  onStep?: (stepIndex: number) => void
): Promise<InviteValidationResult> {
  await delay(220);
  const projects = loadLocalProjects();
  const idx = projects.findIndex((p) => p.code.toUpperCase() === code);

  if (idx === -1) {
    return {
      ok: false,
      reason: "invalid",
      message: `邀請碼「${code}」不存在，請確認大小寫與連字號是否正確。`,
      sourceMode: "local",
    };
  }

  const target = projects[idx];

  if (target.revoked) {
    return {
      ok: false,
      reason: "revoked",
      message: `邀請碼「${code}」已被管理者停用，無法開啟圖面。`,
      sourceMode: "local",
    };
  }

  const now = Date.now();
  const expiresMs = Date.parse(target.expiresAt);
  if (!Number.isNaN(expiresMs) && now >= expiresMs) {
    return {
      ok: false,
      reason: "expired",
      message: `邀請碼「${code}」已於 ${target.expiresAt.slice(0, 10)} 過期失效，請向事務所申請新碼。`,
      sourceMode: "local",
    };
  }

  if (target.usedViews >= target.maxViews) {
    return {
      ok: false,
      reason: "limit",
      message: `邀請碼「${code}」已達查看次數上限（${target.usedViews}/${target.maxViews}），無法再次開啟。`,
      sourceMode: "local",
    };
  }

  onStep?.(1);
  await delay(220);

  const updatedProject: ProjectRecord = {
    ...target,
    usedViews: target.usedViews + 1,
  };
  projects[idx] = updatedProject;
  saveLocalProjects(projects);

  onStep?.(2);
  await delay(240);

  const { encryptedBytes, keyB64 } = await encryptJsonBundle({
    projectId: updatedProject.id,
    title: updatedProject.title,
    elements: updatedProject.elements,
  });
  const decrypted = await decryptJsonBundle<{
    projectId: string;
    title: string;
    elements: ProjectRecord["elements"];
  }>(encryptedBytes, keyB64);

  const verifiedProject: ProjectRecord = {
    ...updatedProject,
    elements: decrypted.elements,
  };

  return {
    ok: true,
    message: "AES-256-GCM 解密完成，已載入建築圖資。",
    project: verifiedProject,
    remainingViews: Math.max(0, verifiedProject.maxViews - verifiedProject.usedViews),
    telemetryDigest: `${codeHash.slice(0, 12)}...`,
    sourceMode: "local",
  };
}

async function unlockViaFirebase(
  code: string,
  codeHash: string,
  config: NonNullable<ReturnType<typeof resolveSyncRuntime>["config"]>,
  onStep?: (stepIndex: number) => void
): Promise<InviteValidationResult> {
  const app = getApps().length > 0 ? getApps()[0] : initializeApp(config);
  const db = getFirestore(app);
  const inviteRef = doc(db, "invites", codeHash);

  onStep?.(1);

  const unlocked = await runTransaction(db, async (tx) => {
    const snap = await tx.get(inviteRef);
    if (!snap.exists()) {
      throw new Error(`邀請碼「${code}」無效、已過期或已被停用。`);
    }
    const data = snap.data() as InviteRecord;
    const { ms: expiresMs, iso: expiresIso } = parseExpiresMs(data.expiresAt);
    if (data.revoked) {
      throw new Error(`邀請碼「${code}」已被停用。`);
    }
    if (!Number.isNaN(expiresMs) && Date.now() >= expiresMs) {
      throw new Error(`邀請碼「${code}」已過期失效。`);
    }
    if (data.usedViews >= data.maxViews) {
      throw new Error(`邀請碼「${code}」已達查看次數上限。`);
    }

    const nextUsed = data.usedViews + 1;
    tx.update(inviteRef, { usedViews: nextUsed });
    return { ...data, expiresIso, usedViews: nextUsed };
  });

  onStep?.(2);

  let elements = DEMO_BIM_ELEMENTS;
  let decryptedAssets: DecryptedAssetPayload | undefined;

  if (unlocked.bundleId && unlocked.chunkCount && unlocked.bundleKeyB64) {
    decryptedAssets = await downloadAndDecryptBundleChunks(
      db,
      unlocked.bundleId,
      unlocked.chunkCount,
      unlocked.bundleKeyB64
    );
    if (Array.isArray(decryptedAssets.elements) && decryptedAssets.elements.length > 0) {
      elements = decryptedAssets.elements;
    }
  } else if (unlocked.encryptedBundleUrl && unlocked.bundleKeyB64) {
    const response = await fetch(unlocked.encryptedBundleUrl);
    if (!response.ok) {
      throw new Error(`無法下載加密圖包（HTTP ${response.status}）。`);
    }
    const buf = new Uint8Array(await response.arrayBuffer());
    const bundle = await decryptJsonBundle<DecryptedAssetPayload>(
      buf,
      unlocked.bundleKeyB64
    );
    decryptedAssets = bundle;
    if (Array.isArray(bundle.elements) && bundle.elements.length > 0) {
      elements = bundle.elements;
    }
  }

  const project: ProjectRecord = {
    id: unlocked.projectId,
    code,
    title: unlocked.title,
    subtitle: "Firebase Spark 雲端驗證＋AES-256-GCM 解密圖資",
    mode: unlocked.mode,
    defaultLayout: unlocked.defaultLayout ?? toDefaultLayout(unlocked.mode),
    expiresAt: unlocked.expiresIso,
    maxViews: unlocked.maxViews,
    usedViews: unlocked.usedViews,
    revoked: false,
    encryptedBundleUrl: unlocked.encryptedBundleUrl,
    bundleId: unlocked.bundleId,
    chunkCount: unlocked.chunkCount,
    fileName3D: unlocked.fileName3D,
    fileName2D: unlocked.fileName2D,
    elements,
    decryptedAssets,
  };

  return {
    ok: true,
    message: "雲端驗證與 AES-256-GCM 解密完成。",
    project,
    remainingViews: Math.max(0, project.maxViews - project.usedViews),
    telemetryDigest: `${codeHash.slice(0, 12)}...`,
    sourceMode: "firebase",
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

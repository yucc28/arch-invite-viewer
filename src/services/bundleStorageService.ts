import {
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  type Firestore,
} from "firebase/firestore";
import type { DecryptedAssetPayload } from "../types/viewer";
import {
  base64ToBytes,
  bytesToBase64,
  decryptJsonBundle,
  encryptJsonBundle,
} from "./cryptoService";

// Keep each Firestore chunk comfortably below the 1 MiB document limit
const CHUNK_CHAR_SIZE = 620_000;
export const MAX_UPLOAD_TOTAL_BYTES = 14 * 1024 * 1024; // 14 MB safe Spark cap

export async function fileToBase64(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  return bytesToBase64(buf);
}

export function base64ToFile(
  b64: string,
  fileName: string,
  mimeType = "application/octet-stream"
): File {
  const bytes = base64ToBytes(b64);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy.buffer], fileName, { type: mimeType });
}

export async function encryptAndUploadBundleChunks(
  db: Firestore,
  bundleId: string,
  payload: DecryptedAssetPayload,
  onProgress?: (pct: number, status: string) => void
): Promise<{
  bundleId: string;
  chunkCount: number;
  keyB64: string;
  encryptedByteLength: number;
}> {
  onProgress?.(15, "正在瀏覽器記憶體執行 AES-256-GCM 加密...");
  const { encryptedBytes, keyB64 } = await encryptJsonBundle(payload);
  const encryptedB64 = bytesToBase64(encryptedBytes);

  const chunks: string[] = [];
  for (let i = 0; i < encryptedB64.length; i += CHUNK_CHAR_SIZE) {
    chunks.push(encryptedB64.slice(i, i + CHUNK_CHAR_SIZE));
  }

  for (let i = 0; i < chunks.length; i += 1) {
    const pct = 25 + Math.round(((i + 1) / chunks.length) * 65);
    onProgress?.(pct, `正在上傳加密分塊 (${i + 1}/${chunks.length})...`);
    const chunkRef = doc(db, "bundles", bundleId, "chunks", String(i));
    await setDoc(chunkRef, {
      index: i,
      total: chunks.length,
      data: chunks[i],
    });
  }

  return {
    bundleId,
    chunkCount: chunks.length,
    keyB64,
    encryptedByteLength: encryptedBytes.byteLength,
  };
}

export async function downloadAndDecryptBundleChunks(
  db: Firestore,
  bundleId: string,
  chunkCount: number,
  keyB64: string
): Promise<DecryptedAssetPayload> {
  const indices = Array.from({ length: chunkCount }, (_, idx) => idx);
  const snaps = await Promise.all(
    indices.map((i) => getDoc(doc(db, "bundles", bundleId, "chunks", String(i))))
  );

  let combinedB64 = "";
  for (let i = 0; i < snaps.length; i += 1) {
    const snap = snaps[i];
    if (!snap.exists()) {
      throw new Error(`加密圖包分塊遺失（chunk ${i}/${chunkCount}）。`);
    }
    const chunkData = snap.data() as { data?: string };
    if (!chunkData.data) {
      throw new Error(`加密圖包分塊內容毀損（chunk ${i}）。`);
    }
    combinedB64 += chunkData.data;
  }

  const encryptedBytes = base64ToBytes(combinedB64);
  return await decryptJsonBundle<DecryptedAssetPayload>(encryptedBytes, keyB64);
}

export async function deleteBundleChunks(
  db: Firestore,
  bundleId: string,
  chunkCount: number
): Promise<void> {
  const indices = Array.from({ length: chunkCount }, (_, idx) => idx);
  await Promise.all(
    indices.map((i) =>
      deleteDoc(doc(db, "bundles", bundleId, "chunks", String(i)))
    )
  );
}

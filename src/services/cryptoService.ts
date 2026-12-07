import { SITE_COPY } from "../data/siteCopy";

export class CryptoEnvironmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CryptoEnvironmentError";
  }
}

export function isWebCryptoAvailable(): boolean {
  return (
    typeof globalThis !== "undefined" &&
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.subtle !== "undefined"
  );
}

function assertWebCrypto(): SubtleCrypto {
  if (!isWebCryptoAvailable()) {
    throw new CryptoEnvironmentError(SITE_COPY.cryptoUnavailableHelp);
  }
  return globalThis.crypto.subtle;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function sha256Hex(input: string): Promise<string> {
  const subtle = assertWebCrypto();
  const data = new TextEncoder().encode(input);
  const digest = await subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Encrypts a JSON-serializable payload with AES-256-GCM.
 * Binary layout: [12-byte IV][ciphertext + 16-byte authTag]
 * Matches scripts/pack-encrypt.mjs byte-for-byte.
 */
export async function encryptJsonBundle(payload: unknown): Promise<{
  encryptedBytes: Uint8Array;
  keyB64: string;
}> {
  const subtle = assertWebCrypto();
  const rawKey = new Uint8Array(32);
  globalThis.crypto.getRandomValues(rawKey);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);

  const cryptoKey = await subtle.importKey(
    "raw",
    rawKey,
    { name: "AES-GCM" },
    false,
    ["encrypt"]
  );
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuffer = await subtle.encrypt(
    { name: "AES-GCM", iv },
    cryptoKey,
    plaintext
  );
  const cipherBytes = new Uint8Array(cipherBuffer);

  const combined = new Uint8Array(iv.length + cipherBytes.length);
  combined.set(iv, 0);
  combined.set(cipherBytes, iv.length);

  return {
    encryptedBytes: combined,
    keyB64: bytesToBase64(rawKey),
  };
}

/**
 * Decrypts [12-byte IV][ciphertext + 16-byte authTag] in browser memory.
 */
export async function decryptJsonBundle<T = unknown>(
  encryptedBytes: Uint8Array,
  keyB64: string
): Promise<T> {
  const subtle = assertWebCrypto();
  if (encryptedBytes.length < 28) {
    throw new Error("加密圖包格式不完整，無法解密。");
  }
  const iv = encryptedBytes.slice(0, 12);
  const ciphertext = encryptedBytes.slice(12);
  const rawKey = base64ToBytes(keyB64);

  const cryptoKey = await subtle.importKey(
    "raw",
    rawKey,
    { name: "AES-GCM" },
    false,
    ["decrypt"]
  );
  const plainBuffer = await subtle.decrypt(
    { name: "AES-GCM", iv },
    cryptoKey,
    ciphertext
  );
  const decoded = new TextDecoder().decode(plainBuffer);
  return JSON.parse(decoded) as T;
}

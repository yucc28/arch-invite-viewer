#!/usr/bin/env node
/**
 * Local Zero-Fee AES-256-GCM Packager & Verifier for arch-invite-viewer
 *
 * Security hygiene:
 * - Original CAD/BIM files (.dwg / .skp / .ifc / .3dm) stay strictly local.
 * - Key-bearing invite records default to `.local-pack-out/` (gitignored).
 * - Binary layout: [12-byte IV][ciphertext][16-byte GCM authTag],
 *   matching browser Web Crypto API (crypto.subtle AES-GCM) byte-for-byte.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DEFAULT_OUT_DIR = path.resolve(process.cwd(), ".local-pack-out");

function parseArgs(argv) {
  const args = {
    demo: false,
    verify: false,
    input: null,
    outDir: DEFAULT_OUT_DIR,
    code: "ARCH-PACK-DEMO",
    title: "本機加密測試建築案",
    mode: "ifc-sync",
    maxViews: 10,
    expiresAt: "2027-12-31T23:59:59+08:00",
    bundleUrl: "./bundles/demo.archpack.enc",
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--demo") args.demo = true;
    else if (token === "--verify") args.verify = true;
    else if (token === "--input") args.input = argv[++i];
    else if (token === "--out-dir") args.outDir = path.resolve(argv[++i]);
    else if (token === "--code") args.code = argv[++i];
    else if (token === "--title") args.title = argv[++i];
    else if (token === "--mode") args.mode = argv[++i];
    else if (token === "--max-views") args.maxViews = Number(argv[++i]) || 10;
    else if (token === "--expires") args.expiresAt = argv[++i];
    else if (token === "--bundle-url") args.bundleUrl = argv[++i];
  }
  return args;
}

function sha256Hex(input) {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

function encryptPayload(jsonPayload) {
  const key = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(jsonPayload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const combined = Buffer.concat([iv, encrypted, authTag]);

  return {
    combined,
    keyB64: key.toString("base64"),
    plainSha256: crypto.createHash("sha256").update(plaintext).digest("hex"),
  };
}

function decryptPayload(combinedBuffer, keyB64) {
  if (combinedBuffer.length < 28) {
    throw new Error("Encrypted bundle is too short (<28 bytes).");
  }
  const key = Buffer.from(keyB64, "base64");
  const iv = combinedBuffer.subarray(0, 12);
  const authTag = combinedBuffer.subarray(combinedBuffer.length - 16);
  const ciphertext = combinedBuffer.subarray(12, combinedBuffer.length - 16);

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return {
    plainText: plain.toString("utf8"),
    plainSha256: crypto.createHash("sha256").update(plain).digest("hex"),
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  let payload;
  if (args.input) {
    const raw = fs.readFileSync(path.resolve(args.input), "utf8");
    payload = JSON.parse(raw);
  } else {
    payload = {
      schemaVersion: 1,
      projectId: "proj-local-smoke",
      title: args.title,
      generatedAt: new Date().toISOString(),
      elements: [
        {
          guid: "2O2Fr$t4X7Zf8NOew3FLOH",
          code: "CB2",
          name: "RC 結構柱 CB2",
          ifcClass: "IfcColumn",
          storey: "1F",
          layer: "structure",
          dimensions: "0.50m x 3.20m x 0.50m",
          material: "清水模混凝土 C35",
          worldCenter: [-2, 1.75, -4.5],
          size: [0.5, 3.2, 0.5],
        },
      ],
    };
  }

  fs.mkdirSync(args.outDir, { recursive: true });

  const normalizedCode = args.code.trim().toUpperCase();
  const codeHash = sha256Hex(normalizedCode);
  const { combined, keyB64, plainSha256 } = encryptPayload(payload);

  const baseName = normalizedCode.toLowerCase().replace(/[^a-z0-9-_]/g, "-");
  const encPath = path.join(args.outDir, `${baseName}.archpack.enc`);
  const recordPath = path.join(args.outDir, `${baseName}.invite-record.json`);

  fs.writeFileSync(encPath, combined);

  const inviteRecord = {
    firestoreDocPath: `invites/${codeHash}`,
    codeHash,
    projectId: payload.projectId || `proj-${baseName}`,
    title: args.title,
    mode: args.mode,
    defaultLayout:
      args.mode === "3d" ? "3d" : args.mode === "2d" ? "2d" : "split-50",
    expiresAt: args.expiresAt,
    maxViews: args.maxViews,
    usedViews: 0,
    revoked: false,
    encryptedBundleUrl: args.bundleUrl,
    bundleKeyB64: keyB64,
    plainSha256,
  };

  fs.writeFileSync(recordPath, `${JSON.stringify(inviteRecord, null, 2)}\n`, "utf8");

  console.log(`[PACK OK] Encrypted bundle : ${encPath} (${combined.length} bytes)`);
  console.log(`[PACK OK] Invite record    : ${recordPath} (gitignored)`);
  console.log(`[PACK OK] Firestore Doc ID : invites/${codeHash}`);

  if (args.verify) {
    const readBack = fs.readFileSync(encPath);
    const decrypted = decryptPayload(readBack, keyB64);
    if (decrypted.plainSha256 !== plainSha256) {
      console.error("[VERIFY FAIL] SHA-256 mismatch after AES-256-GCM decrypt.");
      process.exit(1);
    }
    const parsed = JSON.parse(decrypted.plainText);
    console.log(
      `[VERIFY OK] AES-256-GCM round-trip verified (elements=${parsed.elements?.length ?? 0}, sha256=${decrypted.plainSha256.slice(0, 16)}...)`
    );
  }
}

main();

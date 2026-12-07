import type { FirebaseClientConfig } from "./firebase-config.example";

export interface SyncRuntimeState {
  enabled: boolean;
  mode: "local" | "firebase";
  config: FirebaseClientConfig | null;
}

function isRealValue(value: string | undefined): value is string {
  return Boolean(
    value &&
      value.trim().length > 0 &&
      !value.includes("YOUR_") &&
      !value.includes("placeholder")
  );
}

/**
 * Resolves optional Firebase configuration from Vite env variables.
 * Automatically falls back to local preview mode when unconfigured.
 */
export function resolveSyncRuntime(): SyncRuntimeState {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const storageBucket = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET;
  const messagingSenderId = import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID;
  const appId = import.meta.env.VITE_FIREBASE_APP_ID;

  if (isRealValue(apiKey) && isRealValue(projectId) && isRealValue(appId)) {
    return {
      enabled: true,
      mode: "firebase",
      config: {
        apiKey,
        authDomain: authDomain ?? `${projectId}.firebaseapp.com`,
        projectId,
        storageBucket: storageBucket ?? `${projectId}.appspot.com`,
        messagingSenderId: messagingSenderId ?? "",
        appId,
      },
    };
  }

  return {
    enabled: false,
    mode: "local",
    config: null,
  };
}

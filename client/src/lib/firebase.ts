import { initializeApp } from "firebase/app";
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver,
  connectAuthEmulator, type Auth,
} from "firebase/auth";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache, connectFirestoreEmulator,
} from "firebase/firestore";
import { isNative } from "./platform";

const env = import.meta.env;

export const app = initializeApp({
  apiKey: env.VITE_FB_API_KEY,
  authDomain: env.VITE_FB_AUTH_DOMAIN,
  projectId: env.VITE_FB_PROJECT_ID,
  storageBucket: env.VITE_FB_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FB_SENDER_ID,
  appId: env.VITE_FB_APP_ID,
  measurementId: env.VITE_FB_MEASUREMENT_ID,
});

// Inside the native WebView the default popup resolver hangs, so native apps
// sign in with native Google/Apple tokens and keep the session in IndexedDB.
export const auth: Auth = initializeAuth(app, isNative
  ? { persistence: indexedDBLocalPersistence }
  : { persistence: [indexedDBLocalPersistence, browserLocalPersistence], popupRedirectResolver: browserPopupRedirectResolver });

let cache;
try {
  cache = persistentLocalCache({ tabManager: persistentMultipleTabManager() });
} catch {
  cache = memoryLocalCache();
}
export const db = initializeFirestore(app, { localCache: cache, ignoreUndefinedProperties: true });

if (env.VITE_USE_EMULATORS === "true") {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}

// Analytics only on the web (it is not supported inside the native WebView).
if (!isNative && env.VITE_FB_MEASUREMENT_ID && env.PROD) {
  import("firebase/analytics").then(async ({ getAnalytics, isSupported }) => {
    if (await isSupported()) getAnalytics(app);
  }).catch(() => {});
}

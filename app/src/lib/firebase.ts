/**
 * Firebase client initialisation.
 *
 * The web config is public client configuration (protected by Firestore
 * Security Rules), read from Vite environment variables via src/config/env.ts
 * so no keys live in source code.
 *
 * App Check is initialised before any Firebase service is used:
 * - production: reCAPTCHA Enterprise provider when VITE_APPCHECK_SITE_KEY is set;
 * - local development: debug mode via the FIREBASE_APPCHECK_DEBUG_TOKEN global
 *   (SDK v13 convention). The SDK prints a debug token to the console on
 *   first use; register it in the Firebase console (App Check -> Apps ->
 *   Manage debug tokens) and set it as VITE_APPCHECK_DEBUG_TOKEN in .env.
 *   Debug tokens must never ship to production.
 */
import {
  CustomProvider,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from 'firebase/app-check';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, type Firestore } from 'firebase/firestore';

import { MissingConfigError, isDev, readFirebaseConfig } from '../config/env';

export type FirebaseServices = {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  appCheckEnabled: boolean;
  /** Initialised App Check instance — use getToken() for custom backends. */
  appCheck: AppCheck | null;
};

let services: FirebaseServices | null = null;

export function getFirebaseServices(): FirebaseServices {
  if (services) return services;

  const config = readFirebaseConfig();

  // App Check debug mode must be enabled before initializeAppCheck. When no
  // debug token is configured in .env, leaving the global unset (rather than
  // forcing `true`) keeps the SDK from generating an unregistered random
  // token; set VITE_APPCHECK_DEBUG_TOKEN after registering one in the console.
  if (!config.appCheckSiteKey && isDev && config.appCheckDebugToken) {
    (globalThis as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN =
      config.appCheckDebugToken;
  }

  const app = getApps().length > 0 ? getApp() : initializeApp(config);

  let appCheckEnabled = false;
  let appCheckInstance: AppCheck | null = null;
  // reCAPTCHA Enterprise needs a DOM (recaptcha script); Node test runtimes
  // and other non-browser hosts must not attempt initialization.
  const hasDom = typeof document !== 'undefined';
  if (config.appCheckSiteKey && hasDom) {
    appCheckInstance = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(config.appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
    appCheckEnabled = true;
  } else if (isDev && config.appCheckDebugToken) {
    // Development: perform the documented App Check debug-token exchange
    // (firebaseappcheck.googleapis.com exchangeDebugToken) ourselves and
    // surface the resulting short-lived token through a CustomProvider.
    const debugToken = config.appCheckDebugToken;
    appCheckInstance = initializeAppCheck(app, {
      provider: new CustomProvider({
        getToken: async () => {
          try {
            const response = await fetch(
              `https://firebaseappcheck.googleapis.com/v1/projects/${config.projectId}/apps/${config.appId}:exchangeDebugToken?key=${config.apiKey}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ debug_token: debugToken }),
              },
            );
            if (!response.ok) {
              return { token: '', expireTimeMillis: 0 };
            }
            const data = (await response.json()) as { token?: string; ttl?: string };
            const ttlSeconds = data.ttl ? parseInt(data.ttl, 10) || 3600 : 3600;
            return {
              token: data.token ?? '',
              expireTimeMillis: Date.now() + ttlSeconds * 1000,
            };
          } catch {
            return { token: '', expireTimeMillis: 0 };
          }
        },
      }),
      isTokenAutoRefreshEnabled: true,
    });
    appCheckEnabled = true;
  } else if (isDev) {
    // Dev without a registered debug token: no App Check (services other
    // than Firebase AI Logic work without it).
    appCheckEnabled = false;
  }

  const auth = getAuth(app);
  const db = getFirestore(app);

  // Test isolation: connect to the Firebase emulators when the env vars are
  // set (tests/ci only — production code paths never set these). The dynamic
  // imports keep the emulator code out of the browser bundle.
  const env = (globalThis as Record<string, unknown>).process as
    | { env?: Record<string, string | undefined> }
    | undefined;
  if (env?.env?.FIREBASE_AUTH_EMULATOR_HOST && env.env.FIRESTORE_EMULATOR_HOST) {
    // Connect synchronously — both functions are sync and must complete
    // before any test/client call uses auth or firestore.
    connectAuthEmulator(auth, `http://${env.env.FIREBASE_AUTH_EMULATOR_HOST}`);
    connectFirestoreEmulator(db, 'localhost', 8080);
  }

  services = {
    app,
    auth,
    db,
    appCheckEnabled,
    appCheck: appCheckInstance,
  };
  return services;
}

export { MissingConfigError };

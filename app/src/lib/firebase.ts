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
} from 'firebase/app-check';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

import { MissingConfigError, isDev, readFirebaseConfig } from '../config/env';

export type FirebaseServices = {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  appCheckEnabled: boolean;
};

let services: FirebaseServices | null = null;

export function getFirebaseServices(): FirebaseServices {
  if (services) return services;

  const config = readFirebaseConfig();

  // App Check debug mode must be enabled before initializeAppCheck.
  if (!config.appCheckSiteKey && isDev) {
    const globals = globalThis as Record<string, unknown>;
    if (config.appCheckDebugToken) {
      globals.FIREBASE_APPCHECK_DEBUG_TOKEN = config.appCheckDebugToken;
    } else if (globals.FIREBASE_APPCHECK_DEBUG_TOKEN === undefined) {
      // Let the SDK print a fresh debug token for console registration.
      globals.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    }
  }

  const app = getApps().length > 0 ? getApp() : initializeApp(config);

  let appCheckEnabled = false;
  if (config.appCheckSiteKey) {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(config.appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
    appCheckEnabled = true;
  } else if (isDev) {
    // No site key: use the CustomProvider class with a token function; the
    // FIREBASE_APPCHECK_DEBUG_TOKEN global set above drives debug attestation.
    initializeAppCheck(app, {
      provider: new CustomProvider({
        getToken: async () => ({ token: '', expireTimeMillis: 0 }),
      }),
      isTokenAutoRefreshEnabled: false,
    });
    appCheckEnabled = true;
  }

  const auth = getAuth(app);
  const db = getFirestore(app);

  services = { app, auth, db, appCheckEnabled };
  return services;
}

export { MissingConfigError };

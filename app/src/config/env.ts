/**
 * Central access point for environment configuration.
 * Keeps VITE_ variable access in one place so config gaps are detected once.
 */

export type FirebaseEnvConfig = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  appCheckSiteKey?: string;
  appCheckDebugToken?: string;
};

export class MissingConfigError extends Error {
  constructor(missingKeys: string[]) {
    super(`Missing required environment configuration: ${missingKeys.join(', ')}`);
    this.name = 'MissingConfigError';
  }
}

const REQUIRED_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

export function readFirebaseConfig(): FirebaseEnvConfig {
  const missing = REQUIRED_KEYS.filter((key) => !import.meta.env[key]);
  if (missing.length > 0) {
    throw new MissingConfigError(missing);
  }
  const env = import.meta.env;
  return {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
    appCheckSiteKey: env.VITE_APPCHECK_SITE_KEY || undefined,
    appCheckDebugToken: env.VITE_APPCHECK_DEBUG_TOKEN || undefined,
  };
}

export const isDev = import.meta.env.DEV;

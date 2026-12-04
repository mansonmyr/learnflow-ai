import { describe, expect, it, vi } from 'vitest';

import { readFirebaseConfig, MissingConfigError } from '../src/config/env';

/**
 * import.meta.env is baked in at build time, so these tests stub it via
 * vi.stubEnv (vitest's import.meta.env emulation).
 */

const REQUIRED_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

describe('readFirebaseConfig', () => {
  it('throws MissingConfigError listing every missing key', () => {
    for (const key of REQUIRED_KEYS) {
      vi.stubEnv(key, '');
    }
    expect(() => readFirebaseConfig()).toThrow(MissingConfigError);
    expect(() => readFirebaseConfig()).toThrow(/VITE_FIREBASE_API_KEY/);
    vi.unstubAllEnvs();
  });

  it('returns the config when all required keys are present', () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'test-api-key');
    vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', 'test.firebaseapp.com');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'test-project');
    vi.stubEnv('VITE_FIREBASE_STORAGE_BUCKET', 'test.firebasestorage.app');
    vi.stubEnv('VITE_FIREBASE_MESSAGING_SENDER_ID', '123');
    vi.stubEnv('VITE_FIREBASE_APP_ID', '1:123:web:abc');
    // The real .env now carries a production App Check key; the test env
    // must not inherit it, or this assertion describes the wrong scenario.
    vi.stubEnv('VITE_APPCHECK_SITE_KEY', '');

    const config = readFirebaseConfig();
    expect(config.projectId).toBe('test-project');
    expect(config.appCheckSiteKey).toBeUndefined();
    vi.unstubAllEnvs();
  });
});

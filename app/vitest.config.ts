import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Live provider smoke tests (external network) run only via
    // `npm run test:live` — the default suite stays hermetic.
    exclude: ['tests/microsoftLearnAdapter.test.ts', 'tests/netlifyLiveSmoke.test.ts', 'tests/courseraEndToEnd.test.ts', 'node_modules/**'],
    // Rules tests hit the local emulator; unit tests are pure.
    testTimeout: 60000,
    hookTimeout: 60000,
  },
  resolve: {
    alias: {
      // Let tests import src modules that reference import.meta.env.
      '@': '/src',
    },
  },
});

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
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

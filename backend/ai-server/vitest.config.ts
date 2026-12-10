import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // The tests live at the repo root while the source lives in this package;
    // dedupe keeps both sides on the same AWS SDK command classes.
    dedupe: ['@aws-sdk/client-s3'],
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['../../tests/backend/ai-server/unit/**/*.test.ts'],
    testTimeout: 10000,
  },
});

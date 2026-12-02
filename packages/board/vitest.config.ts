import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'board',
    root: import.meta.dirname,
    include: ['./{domain,server,web}/test/**/*.test.ts', './test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
  },
});

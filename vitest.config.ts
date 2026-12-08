import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'terminal/src'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/terminal/**/*.test.ts'],
    passWithNoTests: true,
  },
});

import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const dropUnusedOrtAsyncifyAsset = {
  name: 'drop-unused-ort-asyncify-wasm',
  generateBundle(_: unknown, bundle: Record<string, unknown>) {
    for (const key of Object.keys(bundle)) {
      if (/ort-wasm-simd-threaded\.asyncify.*\.(wasm|mjs)$/.test(key)) delete bundle[key];
    }
  },
};

export default defineConfig({
  root: resolve(__dirname, 'terminal'),
  plugins: [react(), tailwindcss(), dropUnusedOrtAsyncifyAsset],
  clearScreen: false,
  resolve: {
    alias: {
      '@': resolve(__dirname, 'terminal/src'),
    },
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['onnxruntime-web'],
  },
  build: {
    outDir: resolve(__dirname, 'terminal/dist'),
    emptyOutDir: true,
  },
  server: {
    port: 1420,
    strictPort: true,
    host: '127.0.0.1',
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
    watch: {
      ignored: ['**/engine/**'],
    },
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
});

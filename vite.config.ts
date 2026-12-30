/// <reference types="vitest/config" />
import { defaultClientConditions, defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// WebAssembly threads need a cross-origin isolated page; config/nginx.conf sends the same headers.
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  plugins: [react()],
  server: { headers },
  preview: { headers },
  // The worker points ONNX Runtime at public/ort/; without this Vite would ship a second copy of its 28 MB
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions] },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    // The Docker build runs the suite several times slower than a workstation.
    testTimeout: 20000,
  },
});

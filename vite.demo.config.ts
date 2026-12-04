import { resolve } from 'node:path';
import { defineConfig } from 'vite';

/** Página de demonstração independente (npm run dev). */
export default defineConfig({
  root: resolve(import.meta.dirname, 'demo'),
  publicDir: resolve(import.meta.dirname, 'demo/public'),
  server: { port: 3001, host: '127.0.0.1' },
  build: { outDir: resolve(import.meta.dirname, 'dist-demo'), emptyOutDir: true },
});

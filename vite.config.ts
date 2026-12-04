import { resolve } from 'node:path';
import { defineConfig } from 'vite';

/** Build da biblioteca: ESM, com React externo e o CSS em dist/styles.css. */
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    target: 'es2022',
    cssCodeSplit: false,
    lib: {
      entry: {
        index: resolve(import.meta.dirname, 'src/index.ts'),
        react: resolve(import.meta.dirname, 'src/react/ChatComposer.tsx'),
      },
      formats: ['es'],
      cssFileName: 'styles',
    },
    rolldownOptions: {
      external: ['react', 'react/jsx-runtime', 'react-dom'],
    },
  },
});

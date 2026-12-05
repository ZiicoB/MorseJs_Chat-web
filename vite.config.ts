import { copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

/**
 * Build da biblioteca: ESM, com React e Shiki externos; o CSS vai sem mudanças para dist/styles.css.
 * O Shiki fica fora do dist: o bundler do app resolve os import() dinâmicos e só baixa cada parte
 * quando o primeiro bloco de código aparece.
 */
export default defineConfig({
  publicDir: false,
  plugins: [{
    name: 'copiar-css',
    closeBundle() { copyFileSync(resolve(import.meta.dirname, 'src/styles/composer.css'), resolve(import.meta.dirname, 'dist/styles.css')); },
  }],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    minify: false,
    target: 'es2022',
    lib: {
      entry: {
        index: resolve(import.meta.dirname, 'src/index.ts'),
        react: resolve(import.meta.dirname, 'src/react/ChatComposer.tsx'),
      },
      formats: ['es'],
    },
    rolldownOptions: {
      external: ['react', 'react/jsx-runtime', 'react-dom', /^shiki(\/|$)/, /^pdfjs-dist(\/|$)/],
    },
  },
});

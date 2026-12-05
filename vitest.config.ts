import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    restoreMocks: true,
    setupFiles: ['tests/setup.ts'],
    // O primeiro realce do Shiki baixa a gramática e o tema: com a máquina ocupada, passa de 5 s.
    testTimeout: 20000,
  },
});

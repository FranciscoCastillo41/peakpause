import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  plugins: [react()],
  test: { include: ['tests/*.test.ts'] },
  build: { rolldownOptions: { input: 'index.html' } },
});

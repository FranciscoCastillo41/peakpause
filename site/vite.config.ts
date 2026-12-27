import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  plugins: [react()],
  test: { include: ['tests/*.test.ts'] },
  build: {
    rolldownOptions: {
      input: 'index.html',
      // Everything but the screens opened later in one file, so the first visit makes no extra request.
      output: {
        codeSplitting: { groups: [{ name: 'page', test: /^(?!.*\/src\/(now|bill|rates)\/)/ }] },
      },
    },
  },
});

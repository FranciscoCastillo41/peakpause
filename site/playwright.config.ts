import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testMatch: ['page.spec.ts', 'live.spec.ts', 'livePrices.spec.ts'],
  forbidOnly: true,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173' },
  webServer: {
    // Built without the real log, which grows every evening and would change what the page opens on.
    command: 'node build.ts /dev/null && vite preview --strictPort',
    url: 'http://localhost:4173/',
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // Waits for the others, because tests running beside it would slow down what it times.
    {
      name: 'speed',
      testMatch: 'speed.spec.ts',
      dependencies: ['phone', 'desktop'],
      use: { ...devices['Pixel 7'] },
    },
  ],
});

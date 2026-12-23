import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testMatch: '**/*.spec.ts',
  forbidOnly: true,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173' },
  webServer: { command: 'vite preview --strictPort', url: 'http://localhost:4173/sample.html' },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
});

import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  fullyParallel: true,
  workers: 6,
  reporter: [['list']],
  use: { baseURL: process.env.BASE_URL ?? 'http://127.0.0.1:4173', trace: 'off' },
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: 'cd packages/web && HARNESS=1 npx vite build --logLevel warn && npx vite preview --outDir dist-test --port 4173 --strictPort --host 127.0.0.1',
        url: 'http://127.0.0.1:4173/',
        reuseExistingServer: false,
        timeout: 120_000,
      },
  // headless browsers must never play sound out loud on the test machine (the run also hides the sound server)
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, launchOptions: { args: ['--mute-audio'] } } },
    { name: 'webkit-desktop', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } } },
    { name: 'chromium-1280', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 }, launchOptions: { args: ['--mute-audio'] } }, testMatch: /app\.spec/ },
    { name: 'chromium-1920', use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 }, launchOptions: { args: ['--mute-audio'] } } },
  ],
});

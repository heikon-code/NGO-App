import { defineConfig, devices } from '@playwright/test';

const APP = 'http://127.0.0.1:4173/';

export default defineConfig({
  testDir: '.',
  workers: 1,                       // alle Tests teilen sich eine Testdatenbank
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,                       // ein wackeliger Test soll auffallen, nicht untergehen
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: APP,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    screenshot: 'only-on-failure',
  },
  projects: [
    // Spielt schema.sql ein. Alle anderen Tests bauen darauf auf.
    { name: 'einspielen', testDir: 'einspielen' },
    { name: 'datenbank', testDir: 'datenbank', dependencies: ['einspielen'] },
    { name: 'app', testDir: 'app', dependencies: ['einspielen'], use: { ...devices['Desktop Chrome'] } },
    // Der wichtigste Ablauf noch einmal in Handygröße
    { name: 'handy', testDir: 'app', testMatch: 'buchen.spec.mjs', dependencies: ['einspielen'], use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'python3 -m http.server 4173 --bind 127.0.0.1 --directory ..',
    url: APP,
    reuseExistingServer: !process.env.CI,
    stdout: 'ignore',
    stderr: 'ignore',
  },
});

import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
/** Та сама збірка, але з вигаданим App key Dropbox (tests/e2e/dropbox-config.ts). */
const DROPBOX_PORT = 4174;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${PORT}/health-app/`,
    // Мобільний viewport зі SPEC §9
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'uk-UA',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'mobile-chromium', use: { browserName: 'chromium' } },
    {
      // iPhone у Safari (WebKit): основна платформа мами. Viewport 393×852 — повний екран iPhone 15.
      name: 'mobile-webkit',
      use: { ...devices['iPhone 15'], viewport: { width: 393, height: 852 }, locale: 'uk-UA' },
    },
  ],
  webServer: [
    {
      // Тестуємо продакшн-збірку: з CSP, service worker і base '/health-app/'.
      command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}/health-app/`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      command: `npx vite build --mode dropbox-e2e --outDir dist-dropbox && npx vite preview --outDir dist-dropbox --port ${DROPBOX_PORT} --strictPort`,
      url: `http://localhost:${DROPBOX_PORT}/health-app/`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});

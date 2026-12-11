import os from 'os';
import path from 'path';
import type { PlaywrightTestConfig } from '@playwright/test';

const rootPath = path.resolve(__dirname, '..');
const serverScript = path.resolve(rootPath, 'e2e/setup/ceo-aop-preview-server.mjs');
const port = Number(process.env.CEO_AOP_E2E_PORT || 4189);

const config: PlaywrightTestConfig = {
  testDir: path.resolve(__dirname, 'specs'),
  outputDir: path.join(os.tmpdir(), 'ceo-aop-playwright-results'),
  testMatch: /ceo-(aop-unified|chat-intake-v2)\.spec\.ts$/,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 1440, height: 900 },
    headless: true,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium' },
    },
  ],
  webServer: {
    command: `node "${serverScript}"`,
    cwd: rootPath,
    url: `http://127.0.0.1:${port}/plan/today`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
};

export default config;

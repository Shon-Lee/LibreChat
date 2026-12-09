import path from 'path';
import type { PlaywrightTestConfig } from '@playwright/test';

/**
 * Layout checks against a built edge worker: `wrangler dev` in deploy/cloudflare by default, or
 * the deployed worker through CEO_EDGE_URL.
 */
const baseURL = process.env.CEO_EDGE_URL || 'http://127.0.0.1:8787';

const config: PlaywrightTestConfig = {
  testDir: path.resolve(__dirname, 'specs'),
  testMatch: /ceo-edge-layout\.spec\.ts$/,
  timeout: 45_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    headless: true,
  },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium' },
    },
  ],
};

export default config;

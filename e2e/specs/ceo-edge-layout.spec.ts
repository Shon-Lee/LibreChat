import { expect, test } from '@playwright/test';
import { ceoScreenSpan } from './ceo-layout';

/**
 * Runs the real app shell (Ceo/index.tsx inside LibreChat's Root) from the edge build, which the
 * preview harness does not mount. Read-only: it opens /chat on whatever the shared demo account
 * shows and never answers or saves, so it is safe against the live worker too.
 */
test('the CEO screen fills 1440x900 on the edge build with no empty banner above it', async ({
  page,
}) => {
  await page.goto('/chat', { waitUntil: 'networkidle' });
  await expect(page.locator('.ci-root[data-intake-stage]')).toBeVisible();

  expect(await ceoScreenSpan(page)).toBeGreaterThanOrEqual(1400);
  expect((await page.locator('.cos').boundingBox())?.y).toBe(0);
});

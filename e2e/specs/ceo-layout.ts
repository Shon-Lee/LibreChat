import type { Page } from '@playwright/test';

/**
 * Horizontal span the CEO screen covers: from the document sidebar (or the screen root when no
 * sidebar shows) to the right edge of the document stage (or the screen root). A sibling that
 * steals width from `.cos-main` shrinks this, even when `.cos` itself is full width.
 */
export const ceoScreenSpan = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector('.ci-root[data-intake-stage]');
    const left = document.querySelector('.ci-art-sidebar') ?? root;
    const right = document.querySelector('.ci-artifact-stage') ?? root;
    if (!left || !right) {
      return 0;
    }
    return Math.round(right.getBoundingClientRect().right - left.getBoundingClientRect().left);
  });

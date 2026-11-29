#!/usr/bin/env node
// Full CEO OS flow in real Chrome at desktop and phone widths, with screenshots.
// Needs the stack running (npm run ceo:backend + Vite on :3390). Usage:
//   node scripts/ceo/e2e-flow.mjs [--base http://localhost:3390] [--out docs/ux-chat-artifact/png]
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { repoRoot } from './env.mjs';

const arg = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index > 0 ? process.argv[index + 1] : fallback;
};
const BASE = arg('base', 'http://localhost:3390');
const OUT = path.resolve(repoRoot, arg('out', 'docs/ux-chat-artifact/png'));
const EMAIL = process.env.CEO_OS_DEMO_EMAIL || 'demo@ceo-os.local';
const PASSWORD = process.env.CEO_OS_DEMO_PASSWORD || 'CeoOs!2026';
const SAMPLE = path.join(repoRoot, 'docs/ux-chat-artifact/sample/bao-cao-kinh-doanh-2026.xlsx');
const YEAR = new Date().getFullYear() + 1;
const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900, phone: false },
  { name: '390', width: 390, height: 844, phone: true },
];
const extraWidths = (arg('also', '') || '').split(',').filter(Boolean).map(Number);

mkdirSync(OUT, { recursive: true });
const results = [];
let current = null;

async function overflow(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const offenders = [];
    if (doc.scrollWidth > doc.clientWidth + 1) {
      for (const el of document.querySelectorAll('.cos *')) {
        const rect = el.getBoundingClientRect();
        if (rect.right > doc.clientWidth + 1 && rect.width > 0) {
          offenders.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`);
        }
        if (offenders.length > 5) {
          break;
        }
      }
    }
    return { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth, offenders };
  });
}

async function shot(page, vp, name, step) {
  const file = path.join(OUT, `${name}-${vp.name}.png`);
  await page.waitForTimeout(350);
  await page.screenshot({ path: file, fullPage: false });
  const of = await overflow(page);
  step.shots.push({
    file: path.relative(repoRoot, file),
    overflowX: of.scrollWidth - of.clientWidth,
  });
  if (of.scrollWidth > of.clientWidth + 1) {
    step.overflow.push({ name, ...of });
  }
}

async function send(page, text) {
  const box = page.locator('#cos-composer-input');
  await box.fill(text);
  const before = await page.locator('.cos-msg').count();
  await page.getByRole('button', { name: 'Gửi', exact: true }).click();
  await page.waitForFunction(
    (count) => document.querySelectorAll('.cos-msg').length >= count + 2,
    before,
    { timeout: 90000 },
  );
  await page.waitForFunction(() => !document.querySelector('.cos-typing'), null, {
    timeout: 90000,
  });
}

async function openArtifactFromChat(page) {
  const card = page.locator('.cos-msg .cos-doc-anchor').last();
  if ((await page.locator('.cos-panel .cos-board').count()) === 0 && (await card.count()) > 0) {
    await card.click();
  }
  await page.locator('.cos-panel .cos-board').waitFor({ timeout: 30000 });
}

async function runViewport(browser, vp) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.phone ? 2 : 1,
    locale: 'vi-VN',
    hasTouch: vp.phone,
    isMobile: vp.phone,
  });
  const page = await context.newPage();
  current = { page, vp };
  // Vite dev mounts the React Query devtools button (top-right); keep it out of screenshots.
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = '[aria-label="Open React Query Devtools"] { display: none !important; }';
      document.head.appendChild(style);
    });
  });
  const step = { viewport: vp.name, consoleErrors: [], overflow: [], shots: [], steps: [] };
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      step.consoleErrors.push(msg.text().slice(0, 300));
    }
  });
  page.on('pageerror', (error) =>
    step.consoleErrors.push(`pageerror: ${error.message.slice(0, 300)}`),
  );
  const mark = (label) => {
    step.steps.push(label);
    console.log(`[${vp.name}] ${label}`);
  };

  // 1. login
  await page.goto(`${BASE}/login`);
  await page.locator('#email').fill(EMAIL);
  await page.locator('#password').fill(PASSWORD);
  await page.getByTestId('login-button').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30000 });
  mark('login');

  // 2. chat: new thread, ask for the year plan
  await page.goto(`${BASE}/chat`);
  await page.locator('#cos-composer-input').waitFor();
  await shot(page, vp, '01-chat-start', step);
  await send(page, `Lập giúp tôi kế hoạch năm ${YEAR} cho 5 mảng.`);
  mark('chat reply');
  await openArtifactFromChat(page);
  await shot(page, vp, '02-chat-plan-draft', step);
  mark('plan generated (canvas)');

  // 3. lock the plan from the canvas when it is still a draft
  const lock = page
    .locator('.cos-panel')
    .getByRole('button', { name: /Chốt bản này|Áp dụng thay đổi/ });
  if (await lock.count()) {
    await lock.first().click();
    await page
      .locator('.cos-panel .cos-badge[data-status="locked"]')
      .first()
      .waitFor({ timeout: 30000 });
  }
  await shot(page, vp, '03-chat-plan-locked', step);
  mark('plan locked');

  // 4. evidence drawer from the canvas
  await page
    .locator('.cos-panel')
    .getByRole('button', { name: /Xem căn cứ/ })
    .first()
    .click();
  await page.locator('.cos-drawer').waitFor();
  await shot(page, vp, '04-evidence-plan', step);
  await page
    .locator('.cos-drawer')
    .getByRole('button', { name: /^Đóng$|Quay lại/ })
    .first()
    .click();
  mark('evidence (plan)');

  // 5. /plan: year plan with lean summary
  await page.goto(`${BASE}/plan`);
  await page.locator('.cos-board').waitFor({ timeout: 30000 });
  await shot(page, vp, '05-plan-year', step);
  mark('plan view');

  // 6. /plan/week: create (if needed), accept one, mark one done
  await page.goto(`${BASE}/plan/week`);
  await page.locator('.cos-view').waitFor();
  const create = page.getByRole('button', { name: 'Gợi ý việc tuần này' });
  if (await create.count()) {
    await create.click();
  }
  await page.locator('.cos-task').first().waitFor({ timeout: 60000 });
  const accept = page.locator('.cos-task').getByRole('button', { name: 'Nhận', exact: true });
  if (await accept.count()) {
    await accept.first().click();
    await page.waitForTimeout(800);
  }
  const done = page.locator('.cos-task').getByRole('button', { name: 'Xong', exact: true });
  if (await done.count()) {
    await done.first().click();
    await page.locator('.cos-task[data-status="done"]').first().waitFor({ timeout: 20000 });
  }
  await shot(page, vp, '06-plan-week', step);
  mark('weekly accept + done');

  // 7. /plan/org: lean org
  await page.goto(`${BASE}/plan/org`);
  await page.locator('.cos-org-kpis').waitFor({ timeout: 30000 });
  await shot(page, vp, '07-plan-org', step);
  mark('lean org');

  // 8. upload a file in chat and see it under Xem căn cứ
  await page.goto(`${BASE}/chat`);
  await page.locator('#cos-composer-input').waitFor();
  await page.getByTestId('cos-file-input').setInputFiles(SAMPLE);
  await page.locator('.cos-file-pill').first().waitFor({ timeout: 30000 });
  await page.waitForFunction(
    () => !document.querySelector('.cos-file-pill[data-status="uploading"]'),
    null,
    { timeout: 30000 },
  );
  await shot(page, vp, '08-chat-file-attached', step);
  await send(page, 'Đây là báo cáo kinh doanh 2026, cập nhật kế hoạch theo số trong tệp.');
  mark('file sent');
  await openArtifactFromChat(page);
  await page
    .locator('.cos-panel')
    .getByRole('button', { name: /Xem căn cứ/ })
    .first()
    .click();
  await page.locator('.cos-drawer .cos-src-card').first().waitFor();
  await page
    .locator('.cos-drawer')
    .getByText('bao-cao-kinh-doanh-2026.xlsx')
    .first()
    .waitFor({ timeout: 20000 });
  await shot(page, vp, '09-evidence-file', step);
  mark('file in Xem căn cứ');

  // 9. Tủ hồ sơ: the revision citing the file
  await page.goto(`${BASE}/plan/library`);
  await page.locator('.cos-lib').waitFor();
  await page.locator('.cos-doc').first().waitFor({ timeout: 20000 });
  await shot(page, vp, '10-library', step);
  const search = page.locator('.cos-search input');
  const filtered = page.waitForResponse(
    (res) => res.url().includes('/docs') && res.url().includes('q=bao'),
    { timeout: 20000 },
  );
  await search.fill('bao cao kinh doanh');
  await filtered;
  await page.locator('.cos-doc').first().waitFor({ timeout: 20000 });
  await shot(page, vp, '11-library-search-file', step);
  await page.locator('.cos-doc .cos-doc-open').first().click();
  await page.locator('.cos-reader .cos-board').waitFor({ timeout: 20000 });
  await shot(page, vp, '12-library-reader', step);
  mark('found in Tủ hồ sơ');

  await context.close();
  return step;
}

async function overflowSweep(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text().slice(0, 300)));
  await page.goto(`${BASE}/login`);
  await page.locator('#email').fill(EMAIL);
  await page.locator('#password').fill(PASSWORD);
  await page.getByTestId('login-button').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  const out = [];
  for (const route of ['/chat', '/plan', '/plan/week', '/plan/org', '/plan/library']) {
    await page.goto(`${BASE}${route}`);
    await page.waitForTimeout(1500);
    const of = await overflow(page);
    out.push({ route, overflowX: of.scrollWidth - of.clientWidth, offenders: of.offenders });
  }
  await context.close();
  return { width, routes: out, consoleErrors: errors };
}

const browser = await chromium.launch({ channel: 'chrome', headless: process.env.HEADED !== '1' });
let failed = false;
try {
  for (const vp of VIEWPORTS) {
    try {
      results.push(await runViewport(browser, vp));
    } catch (error) {
      failed = true;
      await current?.page
        .screenshot({ path: path.join(OUT, `zz-fail-${vp.name}.png`) })
        .catch(() => {});
      console.error(
        `[${vp.name}] FAILED: ${error instanceof Error ? error.message.split('\n')[0] : error}`,
      );
    }
  }
  const sweeps = [];
  for (const width of extraWidths) {
    sweeps.push(await overflowSweep(browser, width));
  }
  const summary = {
    viewports: results.map((r) => ({
      viewport: r.viewport,
      steps: r.steps,
      consoleErrors: r.consoleErrors,
      overflow: r.overflow,
      shots: r.shots.length,
    })),
    sweeps,
  };
  console.log(JSON.stringify(summary, null, 2));
  const bad =
    results.some((r) => r.consoleErrors.length || r.overflow.length) ||
    sweeps.some((s) => s.consoleErrors.length || s.routes.some((r) => r.overflowX > 1));
  if (bad) {
    failed = true;
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);

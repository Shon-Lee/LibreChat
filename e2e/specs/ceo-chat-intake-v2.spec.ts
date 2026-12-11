import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { ceoScreenSpan } from './ceo-layout';

const SIDEBAR = 'Danh sách 11 tài liệu, mở tài liệu nào cũng được';
const ESTIMATE_CHIP = 'Không rõ, ước theo ngành giúp';
const SHOT_DIR = path.join(os.tmpdir(), 'ceo-intake-v2-shots');
fs.mkdirSync(SHOT_DIR, { recursive: true });
const COMPOSER = 'Dán website, gửi file, hoặc kể về công ty anh/chị';
const SIDEBAR_DATE = /^chốt \d{2}\/\d{2}\/\d{4}$/;
const LAPTOPS = [
  { width: 1440, height: 900 },
  { width: 1366, height: 768 },
];

const overflowPx = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const stageText = (page: Page) => page.locator('.ci-artifact-stage .ci-stage-body').innerText();

const sidebarOf = (page: Page) => page.getByLabel(SIDEBAR);
const itemOf = (page: Page, id: string) =>
  sidebarOf(page).locator(`[data-select-artifact="${id}"]`);
const companyNameOf = (page: Page) => sidebarOf(page).locator('.ci-sb-company-name');

/** Collects uncaught errors and console errors so a test can assert there were none. */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console: ${msg.text()}`);
    }
  });
  return errors;
}

const monthOf = (page: Page) => page.getByRole('region', { name: 'Tiền tháng này' });

/** Screen 01 -> studio on "Hôm nay": a sample link or story opens it with no question first. */
async function startFromSample(page: Page, link: string) {
  await page.getByRole('button', { name: link, exact: true }).click();
  await expect(sidebarOf(page)).toBeVisible();
  await expect(monthOf(page)).toBeVisible();
}

/** Answers "Tiền tháng này" with cash and spend and "Chưa biết" for the rest. */
async function finishMonthCash(page: Page) {
  const month = monthOf(page);
  await month.getByLabel(/trong tài khoản và két/).fill('3 tỷ');
  await month.getByRole('button', { name: 'Lưu' }).click();
  await month.getByLabel(/lương, tiền thuê/).fill('1,5 tỷ');
  await month.getByRole('button', { name: 'Lưu' }).click();
  await month.getByRole('button', { name: 'Chưa biết' }).click();
  await month.getByRole('button', { name: 'Chưa biết' }).click();
  await expect(month.getByRole('status')).toContainText('Đủ');
}

/** Studio with 8 answered facts (no estimates), so a document reads "Chưa chốt" after its answer. */
async function startFromEightFields(page: Page, name: string) {
  await page.getByRole('button', { name: /Đã có sẵn sổ sách\? Điền 8 thông tin/ }).click();
  await page.getByRole('tab', { name: 'Điền 8 thông tin cơ bản' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nhập nhanh từ sổ sách có sẵn' });
  await dialog.getByLabel(/^1\./).fill(name);
  const values = ['85', '38', '1,2', '18', '11', '64', '4200'];
  for (const [idx, value] of values.entries()) {
    await dialog.getByLabel(new RegExp(`^${idx + 2}\\.`)).fill(value);
  }
  await dialog.getByRole('button', { name: 'Tạo ngay bộ tài liệu điều hành' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-intake-stage="studio"]')).toBeVisible();
}

const answerWith = (page: Page, label: string | RegExp) =>
  page.locator('.ci-question-box').getByRole('button', { name: label });

/** Answers the open document's one question with its first non-estimate chip. */
async function answerFirstRealChip(page: Page) {
  const chips = page.locator('.ci-question-box .ci-chip-btn:not([data-kind="estimate"])');
  await chips.first().click();
  await expect(page.getByText('Nhận xét từ số của công ty')).toBeVisible();
}

const confirmButton = (page: Page) => page.getByRole('button', { name: 'Chốt bản này' });

test.describe('CEO OS chat-first intake v2', () => {
  test.beforeEach(async ({ page, request }) => {
    await request.post('/api/ceo/__reset', { data: { empty: true } });
    await page.goto('/chat');
    await page.evaluate(() => window.localStorage.clear());
    await page.goto('/chat', { waitUntil: 'networkidle' });
  });

  test('screen 01 start has one composer, no sidebar list and 0px overflow at both laptop sizes', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await expect(
      page.getByRole('heading', { name: 'Bắt đầu kế hoạch năm bằng một cuộc trò chuyện' }),
    ).toBeVisible();
    await expect(page.getByLabel(COMPOSER)).toBeVisible();
    await expect(sidebarOf(page)).toHaveCount(0);

    for (const size of LAPTOPS) {
      await page.setViewportSize(size);
      expect(
        await overflowPx(page),
        `overflow at ${size.width}x${size.height}`,
      ).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
  });

  test('a story reaches the "Tiền tháng này" answer in at most 5 steps, and each answer updates it', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    let steps = 0;

    // Step 1: tell the story and send it
    await page
      .getByLabel(COMPOSER)
      .fill('Xưởng cơ khí ở Bình Dương, 30 người, làm khung thép cho nhà xưởng.');
    await page.getByRole('button', { name: 'Bắt đầu cùng quân sư' }).click();
    steps += 1;

    const month = monthOf(page);
    await expect(month).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 }).first()).toContainText('Hôm nay');
    await expect(month.getByRole('status')).toHaveText('Chưa đủ số để kết luận');
    await expect(month.getByText('Số 1/4')).toBeVisible();
    await expect(month).toContainText(
      'Đây là số đầu tiên để biết tháng này có đủ trả lương không.',
    );

    // Step 2: cash on hand
    await month.getByLabel(/trong tài khoản và két/).fill('500 triệu');
    await month.getByRole('button', { name: 'Lưu' }).click();
    steps += 1;
    await expect(month.getByText('Số 2/4')).toBeVisible();

    // Step 3: monthly spend gives the first answer: short, by how much, what to do first
    await month.getByLabel(/lương, tiền thuê/).fill('800 triệu');
    await month.getByRole('button', { name: 'Lưu' }).click();
    steps += 1;
    await expect(month.getByRole('status')).toHaveText(
      'Thiếu 300 triệu để trả lương và chi cố định tháng này.',
    );
    await expect(month.getByRole('listitem').first()).toHaveText(
      'Trả lương trước, các khoản khác xếp sau.',
    );
    await page.screenshot({ path: `${SHOT_DIR}/01-month-answer-1440.png` });

    // Step 4: what customers owe changes the answer right away: collect first
    await month.getByLabel(/Khách đang nợ/).fill('400 triệu');
    await month.getByRole('button', { name: 'Lưu' }).click();
    steps += 1;
    await expect(month.getByRole('status')).toContainText('nếu thu được 300 triệu từ khách nợ');

    expect(steps).toBeLessThanOrEqual(5);
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test('website -> studio opens on Hôm nay with no question first -> lists 11 documents, any of them opens, old pills are gone', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Screen 01 -> studio: paste a sample website into the composer, nothing to confirm
    await page.getByLabel(COMPOSER).fill('baobiphuan.vn');
    await page.getByRole('button', { name: 'Bắt đầu cùng quân sư' }).click();
    await expect(monthOf(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Đúng', exact: true })).toHaveCount(0);
    await expect(page.getByRole('region', { name: /^App đang hiểu về / })).toContainText(
      'đoán từ website',
    );
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOT_DIR}/02-today-month-1440.png` });

    // The studio opens with the sidebar of 11 documents
    const sidebar = sidebarOf(page);
    await expect(sidebar).toBeVisible();
    await expect(sidebar).toContainText('Góc nhìn điều hành');
    await expect(sidebar).toContainText('Kế hoạch năm (7 bảng)');
    await expect(sidebar.locator('[data-select-artifact]')).toHaveCount(11);
    await expect(sidebar).toContainText('Mở tài liệu nào cũng được, không cần theo thứ tự');
    await expect(sidebar).toContainText('8/8 thông tin gốc đang ước theo ngành');
    await expect(itemOf(page, 'today')).toHaveAttribute('data-selected', 'true');

    // The 8/8 facts are all collected: the "8 thông tin gốc" editor shows the full rail
    await sidebar.getByRole('button', { name: '8 thông tin gốc' }).click();
    await expect(page.getByText('Đã hiểu 8/8')).toBeVisible();
    await expect(page.getByLabel('Tiến độ 8 thông tin đầu vào').getByText('Còn thiếu')).toHaveCount(
      0,
    );
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOT_DIR}/04-rail-8of8-1440.png` });
    await page.getByRole('button', { name: 'Quay lại tài liệu đang xem' }).first().click();
    await expect(page.locator('[data-intake-stage="studio"]')).toBeVisible();

    // Nothing is forced: the open document says it still uses estimates, no "rà soát" gate remains
    const stage = page.locator('.ci-artifact-stage');
    await expect(page.getByRole('heading', { level: 1 }).first()).toContainText('Hôm nay');
    await expect(page.getByRole('note', { name: 'Số đang ước' })).toBeVisible();
    for (const gone of [
      'Đang rà soát',
      'Làm tiếp',
      'Đang chuẩn bị mở',
      'Mở xem ngay với mặc định ngành',
    ]) {
      await expect(page.getByText(gone)).toHaveCount(0);
    }
    await expect(page.getByRole('button', { name: /Xác nhận và lưu vào danh sách/ })).toHaveCount(
      0,
    );
    await page.screenshot({ path: `${SHOT_DIR}/05-today-estimate-1440.png` });
    expect(errors).toEqual([]);
  });

  test('opens any document straight away (Sheet 6) without confirming another one first', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await startFromSample(page, 'baobiphuan.vn');
    const sidebar = sidebarOf(page);
    await expect(sidebar.locator('[data-status="confirmed"]')).toHaveCount(0);

    await itemOf(page, 'sheet-6').click();
    await expect(itemOf(page, 'sheet-6')).toHaveAttribute('data-selected', 'true');
    await expect(page.locator('[data-intake-stage="studio"]')).toHaveAttribute(
      'data-active-artifact',
      'sheet-6',
    );
    await expect(page.getByRole('heading', { level: 1 }).first()).toContainText(/^Bảng 6/);
    await expect(page.getByText('Tài liệu này để làm gì')).toBeVisible();
    await expect(page.locator('.ci-question-box .ci-question-title')).toBeVisible();
    await expect(page.locator('.ci-artifact-stage')).toContainText('tiền mặt');
    await expect(sidebar.locator('[data-status="confirmed"]')).toHaveCount(0);
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOT_DIR}/07-sheet6-direct-1440.png` });
    expect(errors).toEqual([]);
  });

  test('answering the question shows "Nhận xét từ số của công ty", up to 3 choices and "Nên xem tiếp"', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await startFromEightFields(page, 'Học viện Anh ngữ Sao Khuê');
    // Cash and monthly spend come from the 8 numbers, so Hôm nay answers before any question
    const month = monthOf(page);
    await expect(month.getByRole('status')).toContainText('tháng này');
    await expect(page.getByText('Nhận xét từ số của công ty')).toBeVisible();
    await expect(page.locator('.ci-question-box')).toHaveCount(0);

    // Once the month's last two numbers are answered, the document's own question follows
    await month.getByRole('button', { name: 'Chưa biết' }).click();
    await month.getByRole('button', { name: 'Chưa biết' }).click();
    await answerFirstRealChip(page);
    await expect(page.locator('.ci-artifact-stage')).toContainText('Chưa chốt');
    const choices = page.getByRole('group', { name: 'Lựa chọn tiếp theo' }).getByRole('button');
    expect(await choices.count()).toBeGreaterThanOrEqual(1);
    expect(await choices.count()).toBeLessThanOrEqual(3);
    await expect(page.locator('.ci-advice-notes li').first()).toBeVisible();

    const next = page.getByRole('button', { name: /^Nên xem tiếp:/ });
    await expect(next).toBeVisible();
    await expect(page.locator('.ci-next-reason')).not.toBeEmpty();
    const before = await page
      .locator('[data-intake-stage="studio"]')
      .getAttribute('data-active-artifact');
    await next.click();
    await expect(page.locator('[data-intake-stage="studio"]')).not.toHaveAttribute(
      'data-active-artifact',
      before ?? '',
    );
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test('"Chốt bản này" is optional and writes the date in the sidebar; a reload keeps answer and confirmation', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await startFromSample(page, 'baobiphuan.vn');
    const today = itemOf(page, 'today');

    await finishMonthCash(page);
    await answerWith(page, ESTIMATE_CHIP).click();
    await expect(page.getByText('Nhận xét từ số của công ty')).toBeVisible();
    await expect(page.locator('.ci-chot-hint')).toContainText('Không bắt buộc');
    await expect(today).toHaveAttribute('data-status', /^(?!confirmed).*/);
    await expect(page.locator('.ci-artifact-stage')).toContainText('Đang dùng số ước');
    await page.screenshot({ path: `${SHOT_DIR}/05-today-advised-1440.png` });

    await confirmButton(page).click();
    await expect(today).toHaveAttribute('data-status', 'confirmed');
    await expect(today.locator('.ci-sb-ico-done')).toBeVisible();
    await expect(today.locator('.ci-sb-date')).toHaveText(SIDEBAR_DATE);
    await expect(sidebarOf(page)).toContainText('1 đã chốt');
    await expect(page.locator('.ci-artifact-stage')).toContainText(/Đã chốt · \d{2}\/\d{2}\/\d{4}/);
    await expect(confirmButton(page)).toHaveCount(0);
    await expect(page.locator('.ci-chot-note')).toContainText('Đã chốt ngày');
    await page.screenshot({ path: `${SHOT_DIR}/06-today-confirmed-1440.png` });
    const dateText = await today.locator('.ci-sb-date').innerText();
    const answerText = await page.locator('.ci-msg-user').first().innerText();

    await page.reload({ waitUntil: 'networkidle' });
    await expect(sidebarOf(page)).toBeVisible();
    await expect(itemOf(page, 'today')).toHaveAttribute('data-status', 'confirmed');
    await expect(itemOf(page, 'today').locator('.ci-sb-date')).toHaveText(dateText);
    await expect(sidebarOf(page)).toContainText('1 đã chốt');
    await itemOf(page, 'today').click();
    await expect(page.locator('.ci-msg-user').first()).toHaveText(answerText);
    await expect(page.getByText('Nhận xét từ số của công ty')).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/06-today-after-reload-1440.png` });

    await page.setViewportSize({ width: 1366, height: 768 });
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOT_DIR}/06-today-confirmed-1366.png` });
    expect(errors).toEqual([]);
  });

  test('a changed assumption syncs across documents', async ({ page }) => {
    const errors = watchErrors(page);
    await startFromSample(page, 'baobiphuan.vn');
    const todayBefore = await stageText(page);
    await itemOf(page, 'leaks').click();
    await answerWith(page, ESTIMATE_CHIP).click();
    const leaksBefore = await stageText(page);
    await page
      .getByLabel('Nhắn quân sư chỉnh số liệu hoặc hỏi dò mục tiêu')
      .fill('Đổi giả định: khách trả tiền sau 70 ngày');
    await page.locator('.ci-studio-chat').getByRole('button', { name: 'Gửi' }).click();
    await expect(page.locator('.ci-studio-chat')).toContainText('70 ngày');
    expect(await stageText(page)).not.toBe(leaksBefore);

    await itemOf(page, 'today').click();
    await expect.poll(() => stageText(page)).not.toBe(todayBefore);
    expect(errors).toEqual([]);
  });

  test('every document keeps 0px horizontal overflow at 1440x900 and 1366x768', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await startFromSample(page, 'baobiphuan.vn');
    for (const id of ['today', 'growth', 'leaks', 'sheet-1', 'sheet-4', 'sheet-6', 'sheet-7']) {
      await itemOf(page, id).click();
      await expect(itemOf(page, id)).toHaveAttribute('data-selected', 'true');
      for (const size of LAPTOPS) {
        await page.setViewportSize(size);
        expect(await overflowPx(page), `${id} at ${size.width}x${size.height}`).toBeLessThanOrEqual(
          0,
        );
      }
    }
    expect(errors).toEqual([]);
  });

  test('at 1440x900 the start screen and the studio use the whole width, and "Hôm nay" stays on one line beside its date', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator('[data-intake-stage="start"]')).toBeVisible();
    expect(await ceoScreenSpan(page), 'start screen').toBeGreaterThanOrEqual(1400);

    await startFromSample(page, 'baobiphuan.vn');
    expect(await ceoScreenSpan(page), 'studio').toBeGreaterThanOrEqual(1400);
    const host = await page.locator('.cos > .cos-modal-host').evaluate((el) => {
      const box = el.getBoundingClientRect();
      return { display: getComputedStyle(el).display, width: box.width };
    });
    expect(host).toEqual({ display: 'contents', width: 0 });

    const today = itemOf(page, 'today');
    await finishMonthCash(page);
    await answerWith(page, ESTIMATE_CHIP).click();
    await confirmButton(page).click();
    await expect(today.locator('.ci-sb-date')).toHaveText(SIDEBAR_DATE);
    const title = today.locator('.ci-sb-item-title');
    const lineHeight = await title.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
    expect((await title.boundingBox())?.height ?? 0).toBeLessThan(lineHeight * 1.5);
    await page.screenshot({ path: `${SHOT_DIR}/07-full-width-1440.png` });
    expect(errors).toEqual([]);
  });

  test('loading a different company file asks first; "Lấy lại" brings the previous version back', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await startFromSample(page, 'baobiphuan.vn');
    const ownName = (await companyNameOf(page).innerText()).trim();
    await finishMonthCash(page);
    await answerWith(page, ESTIMATE_CHIP).click();
    await confirmButton(page).click();
    await expect(itemOf(page, 'today')).toHaveAttribute('data-status', 'confirmed');

    const openBooks = async () => {
      await sidebarOf(page).getByRole('button', { name: 'Sổ sách' }).click();
      const dialog = page.getByRole('dialog', { name: 'Nhập nhanh từ sổ sách có sẵn' });
      await expect(dialog).toBeVisible();
      return dialog;
    };
    const fillEight = async (dialog: Locator, name: string) => {
      await dialog.getByRole('tab', { name: 'Điền 8 thông tin cơ bản' }).click();
      await dialog.getByLabel(/^1\./).fill(name);
      const values = ['85', '38', '1,2', '18', '11', '64', '4200'];
      for (const [idx, value] of values.entries()) {
        await dialog.getByLabel(new RegExp(`^${idx + 2}\\.`)).fill(value);
      }
      await dialog.getByRole('button', { name: 'Tạo ngay bộ tài liệu điều hành' }).click();
    };

    // 1) The question appears and "Giữ" leaves everything as it was
    const other = 'Cửa hàng Hòa Bình';
    let dialog = await openBooks();
    await fillEight(dialog, other);
    const confirm = dialog.getByRole('alertdialog', { name: `Thay ${ownName} bằng ${other}?` });
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText('1 tài liệu đã chốt');
    await expect(confirm).toContainText(`Lấy lại ${ownName}`);
    await page.screenshot({ path: `${SHOT_DIR}/09-replace-confirm-1440.png` });
    await confirm.getByRole('button', { name: `Giữ ${ownName}` }).click();
    await expect(confirm).toBeHidden();
    await expect(companyNameOf(page)).toHaveText(ownName);

    // 2) Replace, then restore the previous version from the books dialog
    await dialog.getByRole('button', { name: 'Tạo ngay bộ tài liệu điều hành' }).click();
    await dialog.getByRole('button', { name: `Thay bằng ${other}` }).click();
    await expect(dialog).toBeHidden();
    await expect(companyNameOf(page)).toHaveText(other);
    await expect(sidebarOf(page).locator('[data-status="confirmed"]')).toHaveCount(0);

    dialog = await openBooks();
    await expect(dialog).toContainText(`Bản trước của ${ownName} đang được cất`);
    await dialog.getByRole('button', { name: `Lấy lại ${ownName}` }).click();
    await expect(dialog).toBeHidden();
    await expect(companyNameOf(page)).toHaveText(ownName);
    await expect(itemOf(page, 'today')).toHaveAttribute('data-status', 'confirmed');
    await expect(itemOf(page, 'today').locator('.ci-sb-date')).toHaveText(SIDEBAR_DATE);
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test('8-field shortcut from the start screen builds the studio without the Q&A', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await startFromEightFields(page, 'Học viện Anh ngữ Sao Khuê');
    await expect(sidebarOf(page)).toContainText('Học viện Anh ngữ Sao Khuê');
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test('retail story: channel-concentration threshold is wired into sheet 7', async ({ page }) => {
    await startFromSample(page, 'lời kể mẫu');
    await itemOf(page, 'sheet-7').click();
    await answerWith(page, ESTIMATE_CHIP).click();
    const t4 = page.locator('tr[data-threshold-id="t4"]');
    await expect(t4).toContainText('Phụ thuộc kênh bán trực tuyến');
    // Every money figure is still the industry estimate: no verdict yet, and the limit is a suggestion
    await expect(t4).toContainText('Chưa đủ số để kết luận');
    await expect(t4).toContainText('ngưỡng gợi ý theo ngành');
  });

  test('retail CSV with channel column updates concentration without crashing', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await startFromSample(page, 'lời kể mẫu');
    const sidebar = sidebarOf(page);
    await itemOf(page, 'sheet-7').click();
    await answerWith(page, ESTIMATE_CHIP).click();
    await sidebar.getByRole('button', { name: 'Sổ sách' }).click();
    const csv = [
      'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm,Kênh',
      'coat,1000,1000,450,1,Clothing,Cửa hàng',
      'pants,1000,1000,400,1,Clothing,Shopee',
      'dress,1000,1000,150,1,Clothing,Lazada',
    ].join('\n');
    await page.getByLabel('Chọn tệp Excel, CSV, TSV hoặc sổ xuất MISA').setInputFiles({
      name: 'kenh.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf8'),
    });
    await page.getByRole('button', { name: 'Đọc sổ và mở tài liệu' }).click();
    await expect(page.locator('tr[data-threshold-id="t4"]')).toContainText('39,6%');
    expect(errors).toEqual([]);
  });

  const SAMPLES = [
    { link: 'baobiphuan.vn', archetype: 'sản xuất', t4: /Một khách lớn nhất/ },
    {
      link: 'anhngusaomai.edu.vn',
      archetype: 'giáo dục và dịch vụ',
      t4: /Học phí thu trước không vượt/,
    },
    { link: 'lời kể mẫu', archetype: 'bán lẻ', t4: /Phụ thuộc kênh bán trực tuyến/ },
  ];
  for (const sample of SAMPLES) {
    test(`sample link "${sample.link}" builds the ${sample.archetype} model`, async ({ page }) => {
      const errors = watchErrors(page);
      await startFromSample(page, sample.link);
      await itemOf(page, 'sheet-7').click();
      await answerWith(page, ESTIMATE_CHIP).click();
      const t4 = page.locator('tr[data-threshold-id="t4"]');
      await expect(t4).toContainText(sample.t4);
      expect(errors).toEqual([]);
    });
  }

  test('zero-company account opens Start directly, creates CeoCompany on first authenticated Excel/Start submit, syncs CompanyForm fields, and restores confirmation in a fresh browser context', async ({
    page,
    browser,
    request,
  }) => {
    const errors = watchErrors(page);
    const beforeState = await (await request.get('/api/ceo/__state')).json();
    expect(beforeState.companies).toHaveLength(0);

    // Unauthenticated API requests without Bearer token are rejected with 401
    const unauth = await request.get('/api/ceo/companies');
    expect(unauth.status()).toBe(401);

    // Attach a 2-column Excel (.xlsx) workbook on Start while still at 0 companies
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Chỉ tiêu', 'Giá trị'],
      ['Tên doanh nghiệp', 'Xưởng In Minh Phát'],
      ['Doanh thu năm trước (tỷ)', 18],
      ['Nhân sự', 25],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'TongHop');
    const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    await page.getByLabel('Đính kèm tệp Excel, CSV, TSV hoặc sổ MISA').setInputFiles({
      name: 'minh-phat.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: xlsxBuf,
    });
    await expect(page.locator('.ci-attached-pill')).toContainText('minh-phat.xlsx');

    // Attaching alone still has not created a company record
    const preSubmitState = await (await request.get('/api/ceo/__state')).json();
    expect(preSubmitState.companies).toHaveLength(0);

    // Submit Start -> creates CeoCompany on server and opens Studio on Hôm nay
    await page.getByRole('button', { name: 'Bắt đầu cùng quân sư' }).click();
    await expect(sidebarOf(page)).toBeVisible();
    await expect(companyNameOf(page)).toHaveText('Xưởng In Minh Phát');

    // Answer missing cash & monthly spend in Tiền tháng này, and missing industry & location in Understood
    const month = monthOf(page);
    await month.getByLabel(/trong tài khoản và két/).fill('1,4 tỷ');
    await month.getByRole('button', { name: 'Lưu' }).click();
    await month.getByLabel(/lương, tiền thuê/).fill('220 triệu');
    await month.getByRole('button', { name: 'Lưu' }).click();
    await month.getByRole('button', { name: 'Chưa biết' }).click();
    await month.getByRole('button', { name: 'Chưa biết' }).click();

    const understood = page.getByRole('region', { name: /^App đang hiểu về / });
    await understood.getByRole('button', { name: 'Xưởng sản xuất, gia công' }).click();
    await understood.getByRole('button', { name: 'Bình Dương' }).click();

    await answerWith(page, ESTIMATE_CHIP).click();
    await confirmButton(page).click();
    await expect(itemOf(page, 'today')).toHaveAttribute('data-status', 'confirmed');

    // Verify all CompanyForm fields synced onto the persisted CeoCompany on server
    await expect
      .poll(async () => {
        const st = await (await request.get('/api/ceo/__state')).json();
        return st.companies[0];
      })
      .toMatchObject({
        name: 'Xưởng In Minh Phát',
        industry: 'manufacturing',
        customIndustry: 'Xưởng sản xuất, gia công',
        region: 'Bình Dương',
        headcount: 25,
        revenueLastYear: 18_000_000_000,
        cashOnHand: 1_400_000_000,
        monthlyFixedCost: 220_000_000,
      });

    // Open a brand-new browser context (empty localStorage) -> confirmation restores purely from server DB!
    const freshCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const freshPage = await freshCtx.newPage();
    const freshErrors = watchErrors(freshPage);
    await freshPage.goto('/chat', { waitUntil: 'networkidle' });
    await expect(sidebarOf(freshPage)).toBeVisible();
    await expect(companyNameOf(freshPage)).toHaveText('Xưởng In Minh Phát');
    await expect(itemOf(freshPage, 'today')).toHaveAttribute('data-status', 'confirmed');
    await expect(sidebarOf(freshPage)).toContainText('1 đã chốt');
    expect(freshErrors).toEqual([]);
    await freshCtx.close();
    expect(errors).toEqual([]);
  });

  test('Decision 1 + Outbound PII + M1/M2: keeps user own record (Phở Nguyễn Văn Bình, chat turns, 84.000.000.000 đ, Bà Rịa - Vũng Tàu) intact across reload while pseudonymizing outbound AI payloads', async ({
    page,
    request,
  }) => {
    const errors = watchErrors(page);

    await page.getByLabel(COMPOSER).fill('Phở Nguyễn Văn Bình tại Bà Rịa - Vũng Tàu, 18 nhân sự');
    await page.getByRole('button', { name: 'Bắt đầu cùng quân sư' }).click();
    await expect(sidebarOf(page)).toBeVisible();
    await expect(companyNameOf(page)).toHaveText('Phở Nguyễn Văn Bình');

    const ownMessage =
      'Đổi giả định thu tiền 45 ngày, doanh thu 84.000.000.000 đ tại Bà Rịa - Vũng Tàu, gửi Nguyễn Văn An qua an.nguyen@gmail.com, SĐT 0909123456 kèm avatar-ceo.jpg';
    await page.getByLabel('Nhắn quân sư chỉnh số liệu hoặc hỏi dò mục tiêu').fill(ownMessage);
    await page.locator('.ci-studio-chat').getByRole('button', { name: 'Gửi' }).click();
    await expect(page.locator('.ci-studio-chat')).toContainText('45 ngày');

    await expect
      .poll(async () => {
        const s = await (await request.get('/api/ceo/__state')).json();
        return s.outboundAiLog?.length ?? 0;
      })
      .toBeGreaterThan(0);

    // Reload and verify user's own company name, chat history, money and province survive unchanged
    await page.reload({ waitUntil: 'networkidle' });
    await expect(companyNameOf(page)).toHaveText('Phở Nguyễn Văn Bình');
    await expect(page.locator('.ci-studio-chat')).toContainText('Nguyễn Văn An');
    await expect(page.locator('.ci-studio-chat')).toContainText('84.000.000.000 đ');
    await expect(page.locator('.ci-studio-chat')).toContainText('Bà Rịa - Vũng Tàu');

    const serverState = await (await request.get('/api/ceo/__state')).json();
    const outboundDump = JSON.stringify(serverState.outboundAiLog);
    for (const rawPii of ['Nguyễn Văn An', 'an.nguyen@gmail.com', '0909123456', 'avatar-ceo.jpg']) {
      expect(outboundDump).not.toContain(rawPii);
    }
    expect(outboundDump).toContain('[KH_');
    expect(outboundDump).toContain('[SDT_');
    expect(outboundDump).toContain('[EMAIL_');
    expect(outboundDump).toContain('84.000.000.000 đ');
    expect(outboundDump).toContain('Bà Rịa - Vũng Tàu');
    expect(errors).toEqual([]);
  });

  test('isolates the 11/11 sample preview (including Excel upload via sample-preview ingest) so it creates 0 companies, fires 0 /aop saves, and exits cleanly', async ({
    page,
    request,
  }) => {
    const errors = watchErrors(page);
    const saveUrls: string[] = [];
    page.on('request', (req) => {
      if (
        req.method() === 'POST' &&
        !req.url().endsWith('/api/ceo/companies/sample-preview/aop/ingest')
      ) {
        saveUrls.push(req.url());
      }
    });

    await page.getByRole('button', { name: /^Xem mẫu đã hoàn tất/ }).click();
    await expect(page.getByText('Phiên mẫu minh họa')).toBeVisible();
    await expect(
      page.getByText(/Thanh bên trái giữ trọn bộ 11\/11 tài liệu đã chốt/),
    ).toBeVisible();

    // Open Hôm nay inside the sample preview and upload an Excel workbook (m5)
    await itemOf(page, 'today').click();
    await expect(sidebarOf(page)).toContainText('Đang xem bộ mẫu minh họa');
    await sidebarOf(page).getByRole('button', { name: 'Sổ sách' }).click();
    const dialog = page.getByRole('dialog');
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Chỉ tiêu', 'Giá trị'],
      ['Tên doanh nghiệp', 'Bao Bì Phú An'],
      ['Doanh thu năm trước (tỷ)', 195],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'phu-an-preview.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: buf,
    });
    await expect(dialog).toContainText('phu-an-preview.xlsx');
    await dialog.getByRole('button', { name: 'Đọc sổ và mở tài liệu' }).click();
    await expect(dialog).toBeHidden();

    expect(saveUrls).toEqual([]);
    const stateDuringPreview = await (await request.get('/api/ceo/__state')).json();
    expect(stateDuringPreview.companies).toHaveLength(0);
    expect(stateDuringPreview.aopBundles).toHaveLength(0);

    // Exit sample preview -> back on Start with 0 companies
    await sidebarOf(page).getByRole('button', { name: 'Thoát xem mẫu' }).click();
    await expect(page.getByLabel(COMPOSER)).toBeVisible();
    expect(saveUrls).toEqual([]);
    expect(errors).toEqual([]);
  });
});

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const SIDEBAR = 'Danh sách tài liệu đã làm và chưa làm';
const ESTIMATE_CHIP = 'Không rõ, ước theo ngành giúp';
const SHOT_DIR = 'test-results/ceo-intake-v2-shots';

const overflowPx = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const stageText = (page: Page) => page.locator('.ci-artifact-stage .ci-stage-body').innerText();

/** Click the "Không rõ" chip until the 8/8 facts are collected and the studio opens. */
async function answerAllWithEstimate(page: Page) {
  const rail = page.getByLabel('Tiến độ 8 thông tin đầu vào');
  for (let guard = 0; guard < 8; guard++) {
    const inIntake = await page.locator('[data-intake-stage="intake"]').count();
    const chip = page.getByRole('button', { name: ESTIMATE_CHIP });
    if (!inIntake || !(await chip.isVisible().catch(() => false))) {
      break;
    }
    await chip.click();
  }
  return rail;
}

test.describe('CEO OS chat-first intake v2', () => {
  test.beforeEach(async ({ page, request }) => {
    await request.post('/api/ceo/__reset');
    await page.goto('/chat');
    await page.evaluate(() => window.localStorage.clear());
    await page.goto('/chat', { waitUntil: 'networkidle' });
  });

  test('screen 01 start has one composer, no sidebar list and 0px overflow at both laptop sizes', async ({
    page,
  }) => {
    await expect(
      page.getByRole('heading', { name: 'Bắt đầu kế hoạch năm bằng một cuộc trò chuyện' }),
    ).toBeVisible();
    await expect(
      page.getByLabel('Dán website, gửi file, hoặc kể về công ty anh/chị'),
    ).toBeVisible();
    await expect(page.getByLabel(SIDEBAR)).toHaveCount(0);

    for (const size of [
      { width: 1440, height: 900 },
      { width: 1366, height: 768 },
    ]) {
      await page.setViewportSize(size);
      expect(
        await overflowPx(page),
        `overflow at ${size.width}x${size.height}`,
      ).toBeLessThanOrEqual(0);
    }
  });

  test('website -> 8/8 with estimate chips -> "Hôm nay" opens right -> confirm -> sidebar tick with date -> assumption change syncs across documents', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await page.setViewportSize({ width: 1440, height: 900 });

    // Screen 01 -> 02: paste a sample website into the composer
    await page
      .getByLabel('Dán website, gửi file, hoặc kể về công ty anh/chị')
      .fill('baobiphuan.vn');
    await page.getByRole('button', { name: 'Bắt đầu cùng quân sư' }).click();
    await expect(page.getByText(/Đã hiểu \d\/8/).first()).toBeVisible();
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOT_DIR}/02-summary-1440.png` });
    await page.getByRole('button', { name: 'Đúng', exact: true }).click();

    // Screen 03: every remaining question is answered with the estimate chip
    await expect(page.getByRole('button', { name: ESTIMATE_CHIP })).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/03-question-1440.png` });
    await answerAllWithEstimate(page);

    // Screen 05: 8/8 reached and the studio opens with the sidebar list
    const sidebar = page.getByLabel(SIDEBAR);
    await expect(sidebar).toBeVisible();
    await expect(sidebar).toContainText('Góc nhìn điều hành');
    await expect(sidebar).toContainText('Kế hoạch năm (7 bảng)');
    const todayItem = sidebar.locator('[data-select-artifact="today"]');
    await expect(todayItem).toHaveAttribute('data-selected', 'true');

    // The 8/8 facts are all collected: the "8 thông tin gốc" editor shows the full rail
    await sidebar.getByRole('button', { name: '8 thông tin gốc' }).click();
    await expect(page.getByText('Đã hiểu 8/8')).toBeVisible();
    await expect(page.getByLabel('Tiến độ 8 thông tin đầu vào').getByText('Còn thiếu')).toHaveCount(
      0,
    );
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOT_DIR}/04-rail-8of8-1440.png` });
    await page
      .getByRole('button', { name: /Bắt đầu dựng tài liệu|Quay lại tài liệu đang rà/ })
      .first()
      .click();
    await expect(page.locator('[data-intake-stage="studio"]')).toBeVisible();

    // Ask-then-build: answer the "Hôm nay" build question, document opens on the right
    await page.getByRole('button', { name: ESTIMATE_CHIP }).click();
    await expect(page.getByRole('heading', { level: 1 }).first()).toContainText('Hôm nay');
    await expect(page.locator('.ci-artifact-stage')).toContainText('Đang rà soát');
    await expect(sidebar).toContainText('0/');
    await page.screenshot({ path: `${SHOT_DIR}/05-today-reviewing-1440.png` });
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);

    // Confirm: sidebar shows tick plus a dd/mm/yyyy date
    await page
      .getByRole('button', { name: /Xác nhận và lưu vào danh sách/ })
      .first()
      .click();
    await expect(todayItem).toHaveAttribute('data-status', 'confirmed');
    await expect(todayItem.locator('.ci-sb-ico-done')).toBeVisible();
    await expect(todayItem.locator('.ci-sb-date')).toHaveText(/^\d{2}\/\d{2}\/\d{4}$/);
    await expect(sidebar).toContainText('1/');
    await page.screenshot({ path: `${SHOT_DIR}/06-today-confirmed-1440.png` });

    // 1366x768: studio still has no horizontal overflow
    await page.setViewportSize({ width: 1366, height: 768 });
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOT_DIR}/06-today-confirmed-1366.png` });
    await page.setViewportSize({ width: 1440, height: 900 });

    // Cross-document sync: change the collection days from the chat of one document
    const todayBefore = await stageText(page);
    await sidebar.locator('[data-select-artifact="leaks"]').click();
    await page.getByRole('button', { name: ESTIMATE_CHIP }).click();
    const leaksBefore = await stageText(page);
    await page
      .getByLabel('Nhắn quân sư chỉnh số liệu hoặc hỏi dò mục tiêu')
      .fill('Đổi giả định: khách trả tiền sau 70 ngày');
    await page.locator('.ci-studio-chat').getByRole('button', { name: 'Gửi' }).click();
    await expect(page.locator('.ci-studio-chat')).toContainText('70 ngày');
    expect(await stageText(page)).not.toBe(leaksBefore);

    await todayItem.click();
    await expect.poll(() => stageText(page)).not.toBe(todayBefore);
    expect(pageErrors).toEqual([]);
  });

  test('8-field shortcut from the start screen builds the studio without the Q&A', async ({
    page,
  }) => {
    await page.getByRole('button', { name: /Đã có sẵn sổ sách\? Điền 8 thông tin/ }).click();
    await page.getByRole('tab', { name: 'Điền 8 thông tin cơ bản' }).click();
    const dialog = page.getByRole('dialog', { name: 'Nhập nhanh từ sổ sách có sẵn' });
    await dialog.getByLabel(/^1\./).fill('Học viện Anh ngữ Sao Khuê');
    const values = ['85', '38', '1,2', '18', '11', '64', '4200'];
    for (const [idx, value] of values.entries()) {
      await dialog.getByLabel(new RegExp(`^${idx + 2}\\.`)).fill(value);
    }
    await dialog.getByRole('button', { name: 'Tạo ngay bộ tài liệu điều hành' }).click();
    await expect(dialog).toBeHidden();
    const sidebar = page.getByLabel(SIDEBAR);
    await expect(sidebar).toContainText('Học viện Anh ngữ Sao Khuê');
    await expect(page.locator('[data-intake-stage="studio"]')).toBeVisible();
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);
  });

  test('retail story: channel-concentration threshold is wired into sheet 7', async ({ page }) => {
    await page.getByRole('button', { name: 'lời kể mẫu' }).click();
    await page.getByRole('button', { name: 'Đúng', exact: true }).click();
    await answerAllWithEstimate(page);
    const sidebar = page.getByLabel(SIDEBAR);
    await sidebar.locator('[data-select-artifact="sheet-7"]').click();
    await page.getByRole('button', { name: ESTIMATE_CHIP }).click();
    const t4 = page.locator('tr[data-threshold-id="t4"]');
    await expect(t4).toContainText('Phụ thuộc một sàn/kênh ngoài');
    await expect(t4).toContainText('Đạt ngưỡng');
  });

  // Open product bug (white screen): a CSV with a channel column after the retail Q&A throws
  // "Rủi ro cơ hội o1 trỏ tới nút không có: item.o01.demand". Flip to test() once fixed.
  test.fail(
    'retail CSV with channel column updates concentration without crashing',
    async ({ page }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));
      await page.getByRole('button', { name: 'lời kể mẫu' }).click();
      await page.getByRole('button', { name: 'Đúng', exact: true }).click();
      await answerAllWithEstimate(page);
      const sidebar = page.getByLabel(SIDEBAR);
      await sidebar.locator('[data-select-artifact="sheet-7"]').click();
      await page.getByRole('button', { name: ESTIMATE_CHIP }).click();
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
      await expect(page.locator('tr[data-threshold-id="t4"]')).toContainText('39,2%', {
        timeout: 3_000,
      });
      expect(pageErrors).toEqual([]);
    },
  );

  const SAMPLES = [
    { link: 'baobiphuan.vn', archetype: 'sản xuất', t4: /Một khách lớn nhất/ },
    {
      link: 'anhngusaomai.edu.vn',
      archetype: 'giáo dục và dịch vụ',
      t4: /Học phí thu trước không vượt/,
    },
    { link: 'lời kể mẫu', archetype: 'bán lẻ', t4: /Phụ thuộc một sàn\/kênh ngoài/ },
  ];
  for (const sample of SAMPLES) {
    test(`sample link "${sample.link}" builds the ${sample.archetype} model`, async ({ page }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));
      await page.getByRole('button', { name: sample.link, exact: true }).click();
      await page.getByRole('button', { name: 'Đúng', exact: true }).click();
      await answerAllWithEstimate(page);
      const sidebar = page.getByLabel(SIDEBAR);
      await sidebar.locator('[data-select-artifact="sheet-7"]').click();
      await page.getByRole('button', { name: ESTIMATE_CHIP }).click();
      const t4 = page.locator('tr[data-threshold-id="t4"]');
      await expect(t4).toContainText(sample.t4);
      expect(pageErrors).toEqual([]);
    });
  }
});

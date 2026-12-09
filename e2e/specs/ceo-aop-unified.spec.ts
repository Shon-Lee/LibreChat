import * as XLSX from 'xlsx';
import { expect, test } from '@playwright/test';

test.describe('CEO OS Unified Causal Graph & 5-Workspace E2E (P3-P5)', () => {
  test.beforeEach(async ({ page, request }) => {
    await request.post('/api/ceo/__reset');
    await page.goto('/plan/today');
    await page.evaluate(() => window.localStorage.clear());
    await page.goto('/plan/today', { waitUntil: 'networkidle' });
    await expect(page.locator('[data-aop-space="today"]')).toBeVisible();
  });

  test('P3(c): adjusting dso_days on /plan/today updates Sheet 6 identically, and switching scenarios updates all 7 sheets', async ({
    page,
  }) => {
    const runwayNode = page.locator('[data-node-id="cash.minRunwayMonths"]').first();
    const beforeRunway = (await runwayNode.innerText()).trim();
    expect(beforeRunway).toContain('2,2 tháng');

    const dsoSlider = page.locator('[data-slider-id="dso_days"]');
    await expect(dsoSlider).toHaveValue('37');

    await dsoSlider.fill('54');

    await expect(page.getByRole('status', { name: 'Điều gì vừa đổi' })).toBeVisible();
    const afterRunwayToday = (await runwayNode.innerText()).trim();
    expect(afterRunwayToday).not.toBe(beforeRunway);

    await page.getByRole('button', { name: /Xem bảng lãi lỗ và tiền mặt/ }).click();
    await expect(page.locator('[data-node-id="cash.minRunwayMonths"]').first()).toHaveText(
      afterRunwayToday,
    );

    await page.getByRole('link', { name: /Kế hoạch năm/ }).click();
    const sheetButton = page.getByRole('button', { name: /Số liệu chi tiết/ });
    if ((await sheetButton.getAttribute('aria-pressed')) !== 'true') {
      await sheetButton.click();
    }

    const sheetRegion = page.getByRole('region', {
      name: 'Bảng số liệu kế hoạch năm 7 trang liên kết',
    });
    await expect(sheetRegion).toBeVisible();

    const captureSevenSheetSignature = async () => {
      const values: string[] = [];
      const tabPatterns = [/^1\./, /^2\./, /^3\./, /^4\./, /^5\./, /^6\./, /^7\./];
      for (const pat of tabPatterns) {
        await sheetRegion.getByRole('tab', { name: pat }).click();
        const panelText = await sheetRegion.innerText();
        values.push(panelText.replace(/\s+/g, ' ').trim());
      }
      return values;
    };

    await page.getByRole('button', { name: 'Chuẩn', exact: true }).click();
    const baseSheets = await captureSevenSheetSignature();

    await page.getByRole('button', { name: 'Bứt phá', exact: true }).click();
    const stretchSheets = await captureSevenSheetSignature();

    for (let i = 0; i < 7; i++) {
      expect(stretchSheets[i], `Sheet ${i + 1} must react to scenario switch`).not.toBe(
        baseSheets[i],
      );
    }
  });

  test('P4(a-c): Excel (.xlsx) upload updates per-node provenance without contaminating untouched drivers and persists across reload', async ({
    page,
  }) => {
    await page.locator('[data-node-id="pl.revenue"]').first().click();
    const drawer = page.getByRole('dialog', { name: /Chi tiết chỉ tiêu/ });
    await expect(drawer).toContainText('Dữ liệu mẫu khởi tạo');
    await page.getByRole('button', { name: 'Đóng ngăn chi tiết' }).click();

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Mã hàng', 'Tên VTHH', 'Số lượng', 'Đơn giá bán', 'Đơn giá vốn', 'Nhóm VTHH'],
      ['SP01', 'Thùng thủy sản kho lạnh xuất khẩu', 12_000_000, 14_500, 10_200, 'Kho lạnh'],
      ['SP02', 'Hộp dược chuẩn sạch', 6_500_000, 16_000, 11_100, 'Dược'],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'MISA_Export');
    const xlsxBuffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    await page
      .getByRole('button', { name: /Nạp dữ liệu \(5 phút\)/ })
      .first()
      .click();
    await page.getByRole('tab', { name: /Tải file Excel, CSV hoặc sổ MISA/ }).click();

    const fileInput = page.getByLabel('Chọn tệp Excel, CSV, TSV hoặc sổ xuất MISA');
    await fileInput.setInputFiles({
      name: 'misa-export-2027.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: xlsxBuffer,
    });

    await expect(page.getByRole('status')).toContainText('misa-export-2027.xlsx');
    await page.getByRole('button', { name: 'Đọc sổ và mở tài liệu' }).click();
    await expect(page.getByRole('dialog', { name: 'Nhập nhanh từ sổ sách có sẵn' })).toBeHidden();

    await page.locator('[data-node-id="pl.revenue"]').first().click();
    await expect(page.getByRole('dialog', { name: /Chi tiết chỉ tiêu/ })).toContainText(
      'Đã nạp từ dữ liệu doanh nghiệp',
    );
    await page.getByRole('button', { name: 'Đóng ngăn chi tiết' }).click();

    await page
      .getByRole('button', { name: /Số ngày khách trả tiền sau giao hàng/ })
      .first()
      .click();
    await expect(page.getByRole('dialog', { name: /Chi tiết chỉ tiêu/ })).toContainText(
      'Dữ liệu mẫu khởi tạo',
    );
    await page.getByRole('button', { name: 'Đóng ngăn chi tiết' }).click();

    const revenueAfterImport = await page
      .locator('[data-node-id="pl.revenue"]')
      .first()
      .innerText();
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('[data-node-id="pl.revenue"]').first()).toHaveText(
      revenueAfterImport,
    );
  });

  // Open product gap: the studio ingest path tags nodes as "import" but drops the batchId,
  // so the inspector cannot name the uploaded file. Flip to a plain test() once it is fixed.
  test.fail(
    'P4(d): node inspector names the uploaded file after a studio ingest',
    async ({ page }) => {
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([
        ['Mã hàng', 'Tên VTHH', 'Số lượng', 'Đơn giá bán', 'Đơn giá vốn', 'Nhóm VTHH'],
        ['SP01', 'Thùng thủy sản kho lạnh xuất khẩu', 12_000_000, 14_500, 10_200, 'Kho lạnh'],
      ]);
      XLSX.utils.book_append_sheet(wb, ws, 'MISA_Export');
      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
      await page
        .getByRole('button', { name: /Nạp dữ liệu \(5 phút\)/ })
        .first()
        .click();
      await page.getByLabel('Chọn tệp Excel, CSV, TSV hoặc sổ xuất MISA').setInputFiles({
        name: 'misa-export-2027.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer,
      });
      await page.getByRole('button', { name: 'Đọc sổ và mở tài liệu' }).click();
      await page.locator('[data-node-id="pl.revenue"]').first().click();
      await expect(page.getByRole('dialog', { name: /Chi tiết chỉ tiêu/ })).toContainText(
        'Đã nạp từ lô dữ liệu: misa-export-2027.xlsx',
        { timeout: 3_000 },
      );
    },
  );
});

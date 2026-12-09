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
    await expect(page.locator('[data-node-id="cash.minRunwayMonths"]').first()).toHaveText(afterRunwayToday);

    await page.getByRole('link', { name: /Kế hoạch năm/ }).click();
    const sheetButton = page.getByRole('button', { name: /Số liệu chi tiết/ });
    if ((await sheetButton.getAttribute('aria-pressed')) !== 'true') {
      await sheetButton.click();
    }

    const sheetRegion = page.getByRole('region', { name: 'Bảng số liệu kế hoạch năm 7 trang liên kết' });
    await expect(sheetRegion).toBeVisible();

    const captureSevenSheetSignature = async () => {
      const values: string[] = [];
      const tabPatterns = [
        /^1\./,
        /^2\./,
        /^3\./,
        /^4\./,
        /^5\./,
        /^6\./,
        /^7\./,
      ];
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
      expect(stretchSheets[i], `Sheet ${i + 1} must react to scenario switch`).not.toBe(baseSheets[i]);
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

    await page.getByRole('button', { name: /Nạp dữ liệu \(5 phút\)/ }).first().click();
    await page.getByRole('button', { name: /Tải file Excel, CSV hoặc sổ MISA/ }).click();

    const fileInput = page.getByLabel('Chọn tệp Excel, CSV, TSV hoặc xuất MISA');
    await fileInput.setInputFiles({
      name: 'misa-export-2027.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: xlsxBuffer,
    });

    await expect(page.getByRole('dialog', { name: 'Khởi tạo 5 phút và nạp dữ liệu' })).toBeHidden();

    await page.locator('[data-node-id="pl.revenue"]').first().click();
    await expect(page.getByRole('dialog', { name: /Chi tiết chỉ tiêu/ })).toContainText(
      'Đã nạp từ lô dữ liệu: misa-export-2027.xlsx',
    );
    await page.getByRole('button', { name: 'Đóng ngăn chi tiết' }).click();

    await page.getByRole('button', { name: /Số ngày khách trả tiền sau giao hàng/ }).first().click();
    await expect(page.getByRole('dialog', { name: /Chi tiết chỉ tiêu/ })).toContainText(
      'Dữ liệu mẫu khởi tạo',
    );
    await page.getByRole('button', { name: 'Đóng ngăn chi tiết' }).click();

    const revenueAfterImport = await page.locator('[data-node-id="pl.revenue"]').first().innerText();
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('[data-node-id="pl.revenue"]').first()).toHaveText(revenueAfterImport);
  });

  test('P5(c) + Remediation 1 & 2: under-5-minute onboarding, dynamic threshold wording, and retail own-store CSV channel concentration', async ({
    page,
  }) => {
    const t0 = Date.now();
    await page.getByRole('button', { name: /Nạp dữ liệu \(5 phút\)/ }).first().click();
    await page.getByRole('button', { name: /Trung tâm đào tạo và dịch vụ/ }).click();

    await page.getByLabel('1. Tên doanh nghiệp').fill('Học viện Anh ngữ Sao Khuê');
    await page.getByLabel('2. Doanh thu năm trước (tỷ đồng)').fill('85');
    await page.getByLabel('3. Tỷ lệ lãi sau khi trừ giá vốn (%)').fill('38');
    await page.getByLabel('4. Chi phí cố định mỗi tháng (tỷ đồng)').fill('1.2');
    await page.getByLabel('5. Tiền mặt hiện có trong két (tỷ đồng)').fill('18');
    await page.getByLabel(/6\./).fill('11');
    await page.getByLabel('7. Tổng nhân sự hiện tại (người)').fill('64');
    await page.getByLabel(/8\. Sản lượng năm trước/).fill('4200');
    await page.getByRole('button', { name: /Tạo ngay bộ kế hoạch năm/ }).click();

    const anchorCard = page.getByRole('region', { name: 'Điểm tựa quyết định trong 5 phút đầu' });
    await expect(anchorCard).toContainText('Với bộ số hiện tại, tiền mặt đủ chi thấp nhất là');
    await expect(anchorCard).toContainText('Câu hỏi tiếp theo:');
    const elapsedMs = Date.now() - t0;
    expect(elapsedMs).toBeLessThan(5 * 60 * 1000);

    await page.getByRole('link', { name: /Kế hoạch năm/ }).click();
    await page.getByRole('button', { name: /Số liệu chi tiết/ }).click();
    const sheetRegion = page.getByRole('region', { name: 'Bảng số liệu kế hoạch năm 7 trang liên kết' });
    await sheetRegion.getByRole('tab', { name: /^7\./ }).click();

    const t4Row = sheetRegion.locator('tr[data-threshold-id="t4"]');
    await expect(t4Row).toContainText('Học phí thu trước không vượt 75% tiền mặt đang có');
    await t4Row.locator('input[type="number"]').fill('45');
    await expect(t4Row).toContainText('Học phí thu trước không vượt 45% tiền mặt đang có');
    await expect(t4Row).toContainText('55%');

    await page.getByRole('button', { name: /Nạp dữ liệu \(5 phút\)/ }).first().click();
    await page.getByRole('button', { name: /Cửa hàng và bán lẻ/ }).click();
    await page.getByRole('button', { name: /Mở ngay dữ liệu mẫu: Cửa hàng và bán lẻ/ }).click();

    await page.getByRole('button', { name: /Nạp dữ liệu \(5 phút\)/ }).first().click();
    await page.getByRole('button', { name: /Tải file Excel, CSV hoặc sổ MISA/ }).click();
    await page
      .getByLabel('Nội dung bảng CSV hoặc TSV')
      .fill(
        [
          'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm',
          'Coat,12000,15000,650000,390000,Cửa hàng',
          'Pants,9000,11500,520000,310000,Cửa hàng',
        ].join('\n'),
      );
    await page.getByRole('button', { name: /Xác nhận nạp lô dữ liệu/ }).click();

    const retailT4Row = sheetRegion.locator('tr[data-threshold-id="t4"]');
    await expect(retailT4Row).toContainText('Phụ thuộc một sàn/kênh ngoài');
    await expect(retailT4Row).toContainText('0,0%');
    await expect(retailT4Row).toContainText('Đạt ngưỡng');

    await page.getByRole('button', { name: /Nạp dữ liệu \(5 phút\)/ }).first().click();
    await page.getByRole('button', { name: /Tải file Excel, CSV hoặc sổ MISA/ }).click();
    await page
      .getByLabel('Nội dung bảng CSV hoặc TSV')
      .fill('Vendor,Phone,Number,Input,Output\nWidgets,1,2,10000,5000');
    await expect(page.getByRole('alert')).toContainText('thiếu cột tiêu đề bắt buộc');

    await page
      .getByLabel('Nội dung bảng CSV hoặc TSV')
      .fill(
        [
          'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm,Kênh',
          'coat,1000,1000,450,1,Clothing,Cửa hàng',
          'pants,1000,1000,400,1,Clothing,Shopee',
          'dress,1000,1000,150,1,Clothing,Lazada',
        ].join('\n'),
      );
    await page.getByRole('button', { name: /Xác nhận nạp lô dữ liệu/ }).click();
    await expect(retailT4Row).toContainText('39,2%');
    await expect(retailT4Row).toContainText('Đạt ngưỡng');

    await page.getByRole('button', { name: /Nạp dữ liệu \(5 phút\)/ }).first().click();
    await page.getByRole('button', { name: /Tải file Excel, CSV hoặc sổ MISA/ }).click();
    await page
      .getByLabel('Nội dung bảng CSV hoặc TSV')
      .fill(
        [
          'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm,Kênh',
          'coat,1000,1000,450,1,Clothing,Cửa hàng',
          'pants,1000,1000,200,1,Clothing,Shopee',
          'dress,1000,1000,300,1,Clothing,Cửa hàng Shopee',
          'shorts,1000,1000,50,1,Clothing,Lazada',
        ].join('\n'),
      );
    await page.getByRole('button', { name: /Xác nhận nạp lô dữ liệu/ }).click();
    await expect(retailT4Row).toContainText('49,0%');
    await expect(retailT4Row).toContainText('Vi phạm ngưỡng');

    await page.getByRole('button', { name: /Nạp dữ liệu \(5 phút\)/ }).first().click();
    await page.getByRole('button', { name: /Tải file Excel, CSV hoặc sổ MISA/ }).click();
    await page
      .getByLabel('Nội dung bảng CSV hoặc TSV')
      .fill(
        [
          'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm,Kênh',
          'coat,1000,1000,450,1,Clothing,Cửa hàng',
          'pants,1000,1000,200,1,Clothing,Đại lý Hàng Việt',
          'dress,1000,1000,300,1,Clothing,Đại lý Việt',
          'shorts,1000,1000,50,1,Clothing,Lazada',
        ].join('\n'),
      );
    await page.getByRole('button', { name: /Xác nhận nạp lô dữ liệu/ }).click();
    await expect(retailT4Row).toContainText('29,4%');
    await expect(retailT4Row).toContainText('Đạt ngưỡng');
  });
});

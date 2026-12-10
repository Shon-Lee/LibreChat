import * as XLSX from 'xlsx';
import { aop } from 'librechat-data-provider';
import { ingestEightNumbers, parseIntakeWorkbookBuffer } from '../aop/ingest';
import { inspectPublicWebsiteForIntake } from '../onboard';

describe('CEO OS Chat-First Intake v2 API layer (0-value preservation, SSRF & PII website reader, Excel intake)', () => {
  it('preserves 0 headcount, 0 cashOnHand, and 0 workingCapitalBalance in ingestEightNumbers without coercing 0 to 1', () => {
    const base = aop.buildPreset('retail-chain');
    const res = ingestEightNumbers(base, {
      name: 'Tiệm Cà Phê Một Mình',
      archetype: 'trade_retail',
      revenueLastYear: 1_800_000_000,
      grossMarginRatio: 0.45,
      monthlyFixedCost: 25_000_000,
      cashOnHand: 0,
      workingCapitalBalance: 0,
      headcount: 0,
      annualVolume: 36000,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const evaluated = aop.evaluateCompany(res.value.company);
      expect(evaluated.get('staff.headcount')).toBe(0);
      expect(
        res.value.company.assumptions.find((a) => a.id === 'opening_cash')?.value,
      ).toBe(0);
    }
  });

  it('blocks internal SSRF hosts and strips all 4 PII categories when reading public website HTML', async () => {
    const blocked = await inspectPublicWebsiteForIntake('http://localhost:8080/internal');
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.code).toBe('CEO_BLOCKED_URL');
    }

    const demo = await inspectPublicWebsiteForIntake('https://baobiphuan.vn');
    expect(demo.ok).toBe(true);
    if (demo.ok) {
      expect(demo.profile.name).toBe('Bao Bì Phú An');
      expect(demo.facts.revenue.value).toBeNull();
    }

    const fakeFetch = (async () =>
      new Response(
        `<html>
          <head>
            <title>Xưởng Gỗ Minh Long | Nội thất xuất khẩu</title>
            <meta name="description" content="Sản xuất bàn ghế gỗ xuất khẩu tại Bình Dương. Giám đốc: Lê Minh Long, Hotline: 0912 345 678, email long.le@minhlong.vn" />
          </head>
          <body>
            <h1>Xưởng Gỗ Minh Long</h1>
            <img src="https://example.com/ceo-portrait.jpg" />
            <p>Liên hệ anh Lê Minh Long qua SĐT: 0912345678</p>
          </body>
        </html>`,
        {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        },
      )) as unknown as typeof fetch;

    const publicRes = await inspectPublicWebsiteForIntake('https://xuonggominhlong.example.com', fakeFetch);
    expect(publicRes.ok).toBe(true);
    if (publicRes.ok && !publicRes.profile.unreachableUrl) {
      expect(publicRes.profile.name).toBe('Xưởng Gỗ Minh Long');
      expect(publicRes.strippedCategories).toEqual(
        expect.arrayContaining([
          'hình ảnh cá nhân',
          'email cá nhân',
          'số điện thoại',
          'tên cá nhân',
        ]),
      );
      expect(publicRes.profile.industry).not.toContain('0912');
      expect(publicRes.profile.industry).not.toContain('long.le@minhlong.vn');
      expect(publicRes.facts.revenue.value).toBeNull();
    }
  });

  it('parses 2-column 8-fact Excel (.xlsx) workbooks including 0 values via parseIntakeWorkbookBuffer', () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Chỉ tiêu', 'Giá trị'],
      ['Tên doanh nghiệp', 'Cửa hàng An Bình'],
      ['Doanh thu năm trước (tỷ)', 4.2],
      ['Tỷ lệ lãi gộp (%)', 26],
      ['Chi phí cố định tháng (tỷ)', 0.12],
      ['Tiền mặt hiện có', 0],
      ['Tồn kho hiện tại', 0],
      ['Nhân sự', 0],
      ['Sản lượng', 15],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'TongHop');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const parsed = parseIntakeWorkbookBuffer('an-binh.xlsx', buf);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.extractedFacts.name?.value).toBe('Cửa hàng An Bình');
      expect(parsed.extractedFacts.revenue?.value).toBe(4.2);
      expect(parsed.extractedFacts.cash?.value).toBe(0);
      expect(parsed.extractedFacts.wc?.value).toBe(0);
      expect(parsed.extractedFacts.staff?.value).toBe(0);
    }
  });

  it('reads only the address of a "link + story" box and keeps the story as known facts', async () => {
    const seen: string[] = [];
    const fakeFetch = (async (url: string) => {
      seen.push(String(url));
      return new Response(
        '<html><head><title>Gai Thanh | Tiêu sạch</title></head><body><h1>Gai Thanh</h1></body></html>',
        { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } },
      );
    }) as unknown as typeof fetch;

    const res = await inspectPublicWebsiteForIntake(
      'gaithanh.example.com, công ty tôi bán tiêu, 12 người',
      fakeFetch,
    );
    expect(seen).toEqual(['https://gaithanh.example.com/']);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.profile.unreachableUrl).toBe(false);
      expect(res.profile.name).toBe('Gai Thanh');
      expect(res.profile.unitName).toBe('tấn');
      expect(res.facts.staff).toMatchObject({ value: 12, source: 'Từ lời kể' });
      expect(res.facts.revenue.value).toBeNull();
    }
  });

  it('keeps the story as facts when the address itself cannot be read', async () => {
    const brokenFetch = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    const res = await inspectPublicWebsiteForIntake(
      'gaithanh.example.com, công ty tôi bán tiêu, 12 người, doanh thu khoảng 15-25 tỷ',
      brokenFetch,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.profile.unreachableUrl).toBe(true);
      expect(res.profile.sourceInput).toBe('gaithanh.example.com');
      expect(res.facts.staff.value).toBe(12);
      expect(res.facts.revenue.value).toBe(20);
      expect(aop.getMissingFactKeys(res.facts)).not.toContain('staff');
    }
  });
  describe('redirects', () => {
    const html =
      '<html><head><title>TVP Food | Nhân bánh mì</title></head><body><h1>TVP Food</h1></body></html>';
    const page = () =>
      new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    const redirect = (to: string, status = 301) =>
      new Response(null, { status, headers: { location: to } });

    it('asks for redirects by hand (workerd rejects redirect: "error") and follows them', async () => {
      const calls: Array<{ url: string; redirect?: RequestRedirect }> = [];
      const fakeFetch = (async (url: string, init?: RequestInit) => {
        calls.push({ url: String(url), redirect: init?.redirect });
        return calls.length === 1 ? redirect('https://www.tvpfood.example.com/vi') : page();
      }) as unknown as typeof fetch;
      const res = await inspectPublicWebsiteForIntake('tvpfood.example.com', fakeFetch);
      expect(calls.map((c) => c.url)).toEqual([
        'https://tvpfood.example.com/',
        'https://www.tvpfood.example.com/vi',
      ]);
      expect(calls.every((c) => c.redirect === 'manual')).toBe(true);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.profile.unreachableUrl).toBe(false);
        expect(res.profile.name).toBe('TVP Food');
      }
    });

    it('refuses a redirect that lands on an internal address', async () => {
      const seen: string[] = [];
      const fakeFetch = (async (url: string) => {
        seen.push(String(url));
        return redirect('http://localhost:8080/admin');
      }) as unknown as typeof fetch;
      const res = await inspectPublicWebsiteForIntake('tvpfood.example.com', fakeFetch);
      expect(seen).toEqual(['https://tvpfood.example.com/']);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe('CEO_BLOCKED_URL');
      }
    });

    it('stops after three redirects and falls back to the description form', async () => {
      let n = 0;
      const fakeFetch = (async () => redirect(`https://hop${++n}.example.com/`)) as unknown as typeof fetch;
      const res = await inspectPublicWebsiteForIntake('tvpfood.example.com', fakeFetch);
      // Three redirects plus the final hop per address, for the address itself and its www twin.
      expect(n).toBe(8);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.profile.unreachableUrl).toBe(true);
      }
    });
  });
});

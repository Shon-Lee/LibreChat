import * as XLSX from 'xlsx';
import type { Request, Response } from 'express';
import type { CeoAopBundle, CeoMethods } from '@librechat/data-schemas';
import { aop } from 'librechat-data-provider';
import { ingestEightNumbers, parseIntakeWorkbookBuffer } from '../aop/ingest';
import {
  JOB_MASKER_IDLE_TTL_MS,
  attachResearch,
  clearJobMaskersForTest,
  createJob,
  executeJob,
  hasJobMaskerForTest,
  restoreProgress,
  startResearch,
  sweepExpiredJobMaskers,
} from '../research/pipeline';
import { composePageText } from '../ai/website';
import { createMemoryResearchStore } from '../research/store';
import { ceoTestCompany, ceoTestInput } from '../fixtures.helper';
import { createHybridRetriever } from '../knowledge/retriever';
import { createLlmAdvisor } from '../advisor/llm';
import { researchPost } from '../research/http';
import { chatPost, restoreChatEvent } from '../chat/http';
import { createCeoAdvisor } from '../advisor';
import { createCeoHandlers } from '../handlers';
import { inspectPublicWebsiteForIntake } from '../onboard';
import type { CeoAiClient } from '../ai/types';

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
      expect(res.value.company.assumptions.find((a) => a.id === 'opening_cash')?.value).toBe(0);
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
            <title>Gốm sứ Lê Thị Hoa - Trang chủ</title>
            <meta name="description" content="Sản xuất gốm sứ thủ công tại Bình Dương. Giám đốc: Lê Minh Long, Hotline: 0912 345 678, email long.le@minhlong.vn" />
          </head>
          <body>
            <h1>Gốm sứ Lê Thị Hoa</h1>
            <img src="https://example.com/ceo-portrait.jpg" />
            <p>Ảnh hồ sơ ceo-portrait.jpg. Liên hệ anh Lê Minh Long qua SĐT: 0912345678</p>
          </body>
        </html>`,
        {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        },
      )) as unknown as typeof fetch;

    // MJ-1: Offline website rules reader does NOT mask locally and keeps "Gốm sứ Lê Thị Hoa" whole
    const offlineRes = await inspectPublicWebsiteForIntake(
      'https://gomsulethihoa.example.com',
      fakeFetch,
    );
    expect(offlineRes.ok).toBe(true);
    if (offlineRes.ok && !offlineRes.profile.unreachableUrl) {
      expect(offlineRes.profile.name).toBe('Gốm sứ Lê Thị Hoa');
      expect(offlineRes.strippedCategories).toEqual([]);
      expect(offlineRes.facts.revenue.value).toBeNull();
    }

    // MJ-1: Outbound AI website reader masks page text at ai.json, keeps company brand whole, restores issued tokens, and drops unissued tokens
    const seenWebsitePrompts: string[] = [];
    const mockWebsiteAi: CeoAiClient = {
      json: async (opts) => {
        seenWebsitePrompts.push(opts.user);
        const pageText = opts.user.replace(/^PAGE TEXT:\n/, '');
        const quoteLine =
          pageText
            .split('\n')
            .find((l) => l.includes('Gốm sứ Lê Thị Hoa'))
            ?.slice(0, 80) ?? 'Gốm sứ Lê Thị Hoa';
        return {
          model: 'mock-web-ai',
          value: {
            name: 'Gốm sứ Lê Thị Hoa',
            sectorId: null,
            archetype: 'manufacturing_b2b',
            industry: 'sản xuất gốm sứ thủ công',
            products: ['bình gốm thủ công', 'Bộ ấm [KH_99]'],
            channels: 'bán sỉ tại xưởng',
            customers: null,
            location: 'Bình Dương',
            scaleHints: [],
            evidence: [
              { field: 'name', quote: quoteLine },
              { field: 'industry', quote: 'Sản xuất gốm sứ thủ công tại Bình Dương' },
              { field: 'products', quote: 'Gốm sứ Lê Thị Hoa' },
              { field: 'channels', quote: 'Sản xuất gốm sứ thủ công tại Bình Dương' },
              { field: 'location', quote: 'tại Bình Dương' },
            ],
          },
        };
      },
      text: async () => ({ model: 'mock-web-ai', value: '' }),
    };
    const aiRes = await inspectPublicWebsiteForIntake(
      'https://gomsulethihoa.example.com',
      fakeFetch,
      { ai: mockWebsiteAi },
    );
    expect(aiRes.ok).toBe(true);
    expect(seenWebsitePrompts).toHaveLength(1);
    expect(seenWebsitePrompts[0]).toContain('Gốm sứ Lê Thị Hoa');
    expect(seenWebsitePrompts[0]).not.toContain('Lê Minh Long');
    expect(seenWebsitePrompts[0]).not.toContain('0912345678');
    expect(seenWebsitePrompts[0]).not.toContain('long.le@minhlong.vn');
    expect(seenWebsitePrompts[0]).not.toContain('ceo-portrait.jpg');
    if (aiRes.ok) {
      expect(aiRes.profile.name).toBe('Gốm sứ Lê Thị Hoa');
      expect(aiRes.strippedCategories).toEqual(
        expect.arrayContaining([
          'hình ảnh cá nhân',
          'email cá nhân',
          'số điện thoại',
          'tên cá nhân',
        ]),
      );
      // Fail-closed: product containing unissued [KH_99] token was dropped
      expect(aiRes.profile.products).toBe('bình gốm thủ công');
      expect(JSON.stringify(aiRes)).not.toContain('[KH_');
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
      const fakeFetch = (async () =>
        redirect(`https://hop${++n}.example.com/`)) as unknown as typeof fetch;
      const res = await inspectPublicWebsiteForIntake('tvpfood.example.com', fakeFetch);
      // Three redirects plus the final hop per address, for the address itself and its www twin.
      expect(n).toBe(8);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.profile.unreachableUrl).toBe(true);
      }
    });
  });

  describe('handler audit fixes Round 2 (Decision 1 raw own-record storage + An Thái outbound pseudonymization B1/B2/B3 + m5 sample-preview)', () => {
    function makeMockHarness() {
      const company = ceoTestCompany();
      let storedBundle: CeoAopBundle | null = null;
      const seenAdvisePrompts: string[] = [];
      const seenUnderstandPrompts: string[] = [];

      const db: Partial<CeoMethods> = {
        getCeoCompany: async (scope) => (scope.companyId === company.id ? company : null),
        getCeoAopModel: async () => storedBundle,
        saveCeoAopModel: async (_scope, bundle) => {
          storedBundle = {
            company: bundle.company,
            batches: bundle.batches,
            ...(bundle.intakeV2 ? { intakeV2: bundle.intakeV2 } : {}),
            updatedAt: '2026-12-10T00:00:00.000Z',
          };
          return storedBundle;
        },
      };

      const handlers = createCeoHandlers({
        db: db as CeoMethods,
        advisor: createCeoAdvisor({ env: {}, promptPath: 'config/ceo-os/advisor-prompt.md' }),
        uploadDir: 'uploads/test-ceo',
        logger: { error: () => undefined },
        ai: {
          json: async (args) => {
            seenUnderstandPrompts.push(args.user);
            return {
              value: { intent: 'other', updates: [], question: null },
              model: 'test-model',
            };
          },
          text: async (args) => {
            seenAdvisePrompts.push(args.user);
            return {
              value: 'Đã ghi nhận đầu mối [KH_1]: nên giữ tiền đủ chi trên hai tháng.',
              model: 'test-model',
            };
          },
        },
      });

      const call = async (
        op: Parameters<typeof handlers>[0],
        params: Record<string, string>,
        body: unknown,
      ) => {
        let statusCode = 200;
        let jsonBody: unknown = null;
        const req = {
          user: { id: 'u'.repeat(24) },
          params,
          query: {},
          body,
        } as unknown as Request;
        const res = {
          status(code: number) {
            statusCode = code;
            return this;
          },
          json(payload: unknown) {
            jsonBody = payload;
            return this;
          },
        } as unknown as Response;
        await handlers(op)(req, res, () => undefined);
        return { status: statusCode, body: jsonBody };
      };

      return {
        company,
        call,
        getStored: () => storedBundle,
        seenAdvisePrompts,
        seenUnderstandPrompts,
      };
    }

    it('allows authenticated zero-company draft ID and sample-preview ID (m5) on stateless website & intake_xlsx ingest while rejecting unknown company IDs', async () => {
      const { call } = makeMockHarness();
      const draftWeb = await call(
        'aopIngest',
        { companyId: aop.ZERO_COMPANY_DRAFT_ID },
        { kind: 'website', url: 'https://baobiphuan.vn' },
      );
      expect(draftWeb.status).toBe(200);
      expect((draftWeb.body as { ok?: boolean }).ok).toBe(true);

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([
        ['Chỉ tiêu', 'Giá trị'],
        ['Tên doanh nghiệp', 'Cửa hàng Hải Âu'],
        ['Doanh thu năm trước (tỷ)', 6.5],
      ]);
      XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
      const b64 = (XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer).toString(
        'base64',
      );

      const draftXlsx = await call(
        'aopIngest',
        { companyId: aop.ZERO_COMPANY_DRAFT_ID },
        { kind: 'intake_xlsx', sourceName: 'hai-au.xlsx', base64: b64 },
      );
      expect(draftXlsx.status).toBe(200);

      const previewXlsx = await call(
        'aopIngest',
        { companyId: aop.SAMPLE_PREVIEW_COMPANY_ID },
        { kind: 'intake_xlsx', sourceName: 'hai-au.xlsx', base64: b64 },
      );
      expect(previewXlsx.status).toBe(200);
      expect((previewXlsx.body as { ok?: boolean }).ok).toBe(true);

      const previewStatefulXlsx = await call(
        'aopIngest',
        { companyId: aop.SAMPLE_PREVIEW_COMPANY_ID },
        { kind: 'xlsx', sourceName: 'hai-au.xlsx', base64: b64 },
      );
      expect(previewStatefulXlsx.status).toBe(404);

      const unknownNonDraft = await call(
        'aopIngest',
        { companyId: 'b'.repeat(24) },
        { kind: 'website', url: 'https://baobiphuan.vn' },
      );
      expect(unknownNonDraft.status).toBe(404);
    });

    it("saves the owner's plan2 answers through aopSave and reads them back with aopGet", async () => {
      const { company, call } = makeMockHarness();
      const preset = { ...aop.buildPreset('phu-an'), id: company.id };
      const plan2Owner: aop.IntakeV2SessionState['plan2Owner'] = {
        target: 145,
        loan: { balance: 5, yearly: 1 },
        payouts: [{ month: 6, amount: 2 }],
        cardAnswers: { 'card-channel': '10 đồng' },
      };
      const intakeV2 = { ...aop.createInitialIntakeV2State(preset), plan2Owner };

      const saved = await call(
        'aopSave',
        { companyId: company.id },
        { company: preset, batches: [], intakeV2 },
      );
      expect(saved.status).toBe(200);
      const loaded = await call('aopGet', { companyId: company.id }, {});
      expect(loaded.status).toBe(200);
      expect((loaded.body as { intakeV2?: aop.IntakeV2SessionState }).intakeV2?.plan2Owner).toEqual(
        plan2Owner,
      );
    });

    it('Decision 1 + B3 + Path 5: stores user own data raw in aopSave while pseudonymizing outbound aopAdvise and aopUnderstand (including profile, facts & lastQuestion) and restoring tokens on reply', async () => {
      const { company, call, getStored, seenAdvisePrompts, seenUnderstandPrompts } =
        makeMockHarness();
      const preset = {
        ...aop.buildPreset('phu-an'),
        id: company.id,
        name: 'Phở Nguyễn Văn Bình',
      };
      const ownIntake: aop.IntakeV2SessionState = {
        ...aop.createInitialIntakeV2State(preset),
        studioTurns: [
          {
            role: 'user',
            artifactId: 'today',
            text: 'Gửi cho Nguyễn Văn An qua an.nguyen@gmail.com, SĐT 0909123456, hotline: 1900 6750, doanh thu 84.000.000.000 đ tại Bà Rịa - Vũng Tàu',
          },
        ],
      };

      // Decision 1: own DB record keeps names, phones, emails, money and places intact
      const saved = await call(
        'aopSave',
        { companyId: company.id },
        { company: preset, batches: [], intakeV2: ownIntake },
      );
      expect(saved.status).toBe(200);
      const persistedDump = JSON.stringify(getStored());
      expect(persistedDump).toContain('Phở Nguyễn Văn Bình');
      expect(persistedDump).toContain('Nguyễn Văn An');
      expect(persistedDump).toContain('an.nguyen@gmail.com');
      expect(persistedDump).toContain('0909123456');
      expect(persistedDump).toContain('1900 6750');
      expect(persistedDump).toContain('84.000.000.000 đ');
      expect(persistedDump).toContain('Bà Rịa - Vũng Tàu');

      // Path 5: aopAdvise masks outbound prompt and restores [KH_1] in returned answer
      const adviseRes = await call(
        'aopAdvise',
        { companyId: company.id },
        {
          question:
            'Doanh thu 84.000.000.000 đ ở Bà Rịa - Vũng Tàu có nên mở rộng không, liên hệ Trần Thị Bích 0912888999 bich.tran@yahoo.com hinh-anh.png?',
          context: {
            numbers: [{ label: 'Tiền đủ chi thấp nhất', text: '2,2 tháng' }],
            trace: ['Theo ghi chú anh Hùng'],
            sources: ['file-ca-nhan.jpeg'],
          },
        },
      );
      expect(adviseRes.status).toBe(200);
      const advisePromptDump = JSON.stringify(seenAdvisePrompts);
      expect(advisePromptDump).not.toContain('Trần Thị Bích');
      expect(advisePromptDump).not.toContain('0912888999');
      expect(advisePromptDump).not.toContain('bich.tran@yahoo.com');
      expect(advisePromptDump).not.toContain('hinh-anh.png');
      expect(advisePromptDump).not.toContain('anh Hùng');
      expect(advisePromptDump).not.toContain('file-ca-nhan.jpeg');
      expect(advisePromptDump).toContain('84.000.000.000 đ');
      expect(advisePromptDump).toContain('Bà Rịa - Vũng Tàu');
      expect((adviseRes.body as { answer?: string }).answer).toContain('Trần Thị Bích');
      expect((adviseRes.body as { answer?: string }).answer).not.toContain('[KH_1]');

      // B3: aopUnderstand masks text, merged profile, string facts AND lastQuestion.text on the server
      const dirtyFacts = {
        ...ownIntake.facts,
        name: {
          ...ownIntake.facts.name,
          value: 'Cửa hàng chị Mai 0933444555',
          source: 'Anh/chị nhập',
        },
      };
      const understandRes = await call(
        'aopUnderstand',
        { companyId: company.id },
        {
          text: 'ok, gặp Lê Quốc Bảo 0987654321 bao@shop.vn',
          profile: {
            ...ownIntake.profile,
            name: 'Tiệm bánh chị Lan 0912345678',
            customers: 'Khách sỉ của anh Tuấn 0903111222',
          },
          facts: dirtyFacts,
          lastQuestion: {
            text: 'Chị Hương 0977888999 đã chốt hạn thu tiền chưa?',
          },
        },
      );
      expect(understandRes.status).toBe(200);
      const understandPromptDump = JSON.stringify(seenUnderstandPrompts);
      for (const secret of [
        'Lê Quốc Bảo',
        '0987654321',
        'bao@shop.vn',
        'chị Lan',
        '0912345678',
        'anh Tuấn',
        '0903111222',
        'chị Mai',
        '0933444555',
        'Chị Hương',
        '0977888999',
      ]) {
        expect(understandPromptDump).not.toContain(secret);
      }
      expect(understandPromptDump).toContain('[KH_');
      expect(understandPromptDump).toContain('[SDT_');
    });

    it('BL-1 + MN-1 + MN-4 + MN-8 + Path 4: stores raw research request & restored dossier text, preserves Quán Bà Tư for search, prevents cross-masker token swaps in chat, and fails closed on mid-job restart', async () => {
      const searchPrompts: string[] = [];
      const store = createMemoryResearchStore();
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      let failOnceWithEcho = true;
      const deps = {
        store,
        directory: {
          names: ['Trần Văn Sáu'],
          companyNames: ['Quán Bà Tư'],
        },
        client: {
          search: async (callArgs: { input: string }) => {
            searchPrompts.push(callArgs.input);
            if (failOnceWithEcho && callArgs.input.includes('A1')) {
              failOnceWithEcho = false;
              throw new Error('http 400 provider echoed secret prompt anh Hùng 0912345678');
            }
            if (callArgs.input.includes('C1')) {
              const tokMatch = /\[KH_\d+\]/.exec(callArgs.input);
              const echoedTok = tokMatch ? tokMatch[0] : '[KH_1]';
              return {
                text: JSON.stringify({
                  company: {
                    name: 'Quán Bà Tư',
                    industryLabel: 'Quán ăn gia đình',
                    archetype: 'trade_retail',
                  },
                  items: [
                    {
                      elementId: 'C1',
                      status: 'sourced',
                      asOf: '2026-12',
                      summary: `Quán Bà Tư do ${echoedTok} điều hành tại Cần Thơ từ năm 2020.`,
                      sources: [{ url: 'https://quanbatu.example.vn/gioi-thieu', title: `Giới thiệu ${echoedTok}` }],
                    },
                    {
                      elementId: 'C2',
                      status: 'sourced',
                      summary: 'Mục chứa mã lạ [KH_99] không có trong bảng ánh xạ.',
                      sources: [{ url: 'https://quanbatu.example.vn/phap-ly' }],
                    },
                  ],
                }),
                model: 'test-search',
                observedUrls: [
                  'https://quanbatu.example.vn/gioi-thieu',
                  'https://quanbatu.example.vn/phap-ly',
                ],
                usage: { input: 10, output: 10 },
              };
            }
            return {
              text: JSON.stringify({ items: [] }),
              model: 'test-search',
              observedUrls: [],
              usage: { input: 5, output: 5 },
            };
          },
        },
        verifyUrl: async () => ({ ok: true, status: 200 }),
      };
      const req = {
        body: {
          text: 'Quán Bà Tư do anh Hùng điều hành, SĐT 0912345678 ở Bà Rịa Vũng Tàu, doanh thu 84.000.000.000 đ',
          ownerAnswers: [
            { directionKind: 'region', answer: '20% là của chị Lan 0988777666' },
          ],
        },
        on: () => undefined,
      } as unknown as Request;
      const sseChunks: string[] = [];
      const res = {
        writableEnded: false,
        status: () => res,
        setHeader: () => undefined,
        flushHeaders: () => undefined,
        write: (chunk: string) => {
          sseChunks.push(chunk);
          return true;
        },
      } as unknown as Response;

      const outcome = await researchPost(deps as never, req, res, {
        userId: 'u1',
        companyId: 'c1',
      });
      expect(outcome).toBe('ok');
      expect(searchPrompts.length).toBeGreaterThan(0);

      // Outbound prompts mask person names & phones while preserving "Quán Bà Tư", "Bà Rịa Vũng Tàu", and money
      const outboundSearchDump = JSON.stringify(searchPrompts);
      expect(outboundSearchDump).not.toContain('anh Hùng');
      expect(outboundSearchDump).not.toContain('0912345678');
      expect(outboundSearchDump).not.toContain('chị Lan');
      expect(outboundSearchDump).not.toContain('0988777666');
      expect(outboundSearchDump).toContain('Quán Bà Tư');
      expect(outboundSearchDump).toContain('Bà Rịa Vũng Tàu');
      expect(outboundSearchDump).toContain('84.000.000.000 đ');

      // MN-8: Error logs never include error.message text
      const errorLogDump = JSON.stringify(errSpy.mock.calls);
      expect(errorLogDump).not.toContain('provider echoed secret');
      expect(errorLogDump).not.toContain('anh Hùng');
      errSpy.mockRestore();

      // BL-1: Stored job request holds RAW typed text (never tokens) and stored dossier holds restored real text!
      const savedJobs = [...store.jobs.values()];
      expect(savedJobs).toHaveLength(1);
      const savedJob = savedJobs[0]!;
      expect(savedJob.request.text).toBe(
        'Quán Bà Tư do anh Hùng điều hành, SĐT 0912345678 ở Bà Rịa Vũng Tàu, doanh thu 84.000.000.000 đ',
      );
      expect(savedJob.request.ownerAnswers?.[0]?.answer).toBe('20% là của chị Lan 0988777666');
      expect(JSON.stringify(savedJob)).not.toMatch(/\[(?:KH|SDT|EMAIL|CCCD|MSTCN|STK|DIACHI|BSX|VIN)_\d+\]/);
      const c1 = savedJob.dossier?.items.find((i) => i.elementId === 'C1');
      expect(c1?.summary).toContain('Hùng');
      expect(c1?.sources?.[0]?.title).toContain('Hùng');
      // Fail-closed: C2 with unissued [KH_99] fell back to missing without storing [KH_99]
      const c2 = savedJob.dossier?.items.find((i) => i.elementId === 'C2');
      expect(c2?.status).toBe('missing');
      expect(c2?.summary).not.toContain('[KH_99]');

      // Path 4 & MN-4: Free chat reads real-text dossier, masks digest + company short name with its OWN masker,
      // and restores step, computed, citations.title, answer without cross-masker wrong-name swap!
      const chatPrompts: string[] = [];
      const chatChunks: string[] = [];
      const chatReq = {
        body: {
          stream: true,
          jobId: savedJob.id,
          question: 'chị Hoa hỏi giới thiệu lịch sử hình thành và người điều hành Quán Bà Tư ở Cần Thơ?',
        },
      } as unknown as Request;
      const chatRes = {
        writableEnded: false,
        status: () => chatRes,
        setHeader: () => undefined,
        flushHeaders: () => undefined,
        write: (chunk: string) => {
          chatChunks.push(chunk);
          return true;
        },
        end: () => {
          (chatRes as { writableEnded: boolean }).writableEnded = true;
        },
      } as unknown as Response;

      await chatPost(
        {
          research: deps as never,
          directory: {
            names: ['Hùng'],
            companyNames: ['Công ty TNHH Nguyễn Văn Thành', 'Quán Bà Tư'],
          },
          ai: {
            json: async () => ({ model: 'chat-test', value: {} }),
            text: async (opts) => {
              chatPrompts.push(opts.user);
              return {
                model: 'chat-test',
                value:
                  'TRẢ LỜI:\n- Quán Bà Tư hoạt động từ năm 2020 tại Cần Thơ dưới sự điều hành của [KH_2], theo câu hỏi của chị [KH_1] (C1).\nVới Quán Bà Tư, điều này nghĩa là cơ sở đã vận hành từ năm 2020, nên chị [KH_1] có thể đối chiếu mốc 2020.',
              };
            },
          },
        },
        chatReq,
        chatRes,
        { userId: 'u1', companyId: 'c1' },
      );

      expect(chatPrompts.length).toBeGreaterThan(0);
      const chatOutboundDump = JSON.stringify(chatPrompts);
      expect(chatOutboundDump).not.toContain('Hoa');
      expect(chatOutboundDump).not.toContain('Hùng');
      expect(chatOutboundDump).toContain('Quán Bà Tư');
      const chatSseDump = chatChunks.join('');
      expect(chatSseDump).toContain('Hùng');
      expect(chatSseDump).toContain('chị Hoa');
      expect(chatSseDump).not.toContain('[KH_1]');
      expect(chatSseDump).not.toContain('[KH_2]');

      // MN-4 unit check on step, computed, citations.title and error events
      const m4 = aop.createPiiMasker();
      const t4 = m4.mask('Nguyễn Văn An');
      const restoredStep = restoreChatEvent(
        {
          type: 'step',
          label: `Đang tìm ${t4}`,
          query: `công nợ ${t4}`,
          source: { host: 'phuan.vn', title: `Hồ sơ ${t4}` },
        },
        m4,
      );
      expect(restoredStep).toMatchObject({
        type: 'step',
        label: 'Đang tìm Nguyễn Văn An',
        query: 'công nợ Nguyễn Văn An',
        source: { host: 'phuan.vn', title: 'Hồ sơ Nguyễn Văn An' },
      });
      const restoredDone = restoreChatEvent(
        {
          type: 'done',
          answer: `Chào ${t4}`,
          source: 'ai',
          route: 'dossier',
          citations: [{ kind: 'dossier', elementId: 'C1', title: `Nguồn ${t4}` }],
          asks: [{ question: `Hỏi ${t4}?`, unit: 'tỷ' }],
          computed: [{ label: ` Khoản ${t4}`, text: `10 tỷ của ${t4}` }],
          ownerFacts: [`Gặp ${t4}`],
          checks: [],
        },
        m4,
      );
      expect(JSON.stringify(restoredDone)).not.toContain(t4);
      expect(JSON.stringify(restoredDone)).toContain('Nguyễn Văn An');

      // BL-1 fail-closed on mid-job process restart when in-memory masker is gone
      const createdMid = createJob(
        deps as never,
        { userId: 'u1', companyId: 'c1' },
        { text: 'Công ty anh Bình 0909123123' },
      );
      expect(createdMid.ok).toBe(true);
      if (createdMid.ok) {
        createdMid.job.sectionsDone = ['macro'];
        createdMid.job.leaseUntil = 1; // expired lease
        await store.saveJob(createdMid.job);
        clearJobMaskersForTest();
        const midEvents: unknown[] = [];
        await attachResearch(
          deps as never,
          { userId: 'u1', companyId: 'c1' },
          createdMid.job.id,
          (ev) => midEvents.push(ev),
          () => false,
        );
        const afterRestart = await store.getJob({ userId: 'u1', companyId: 'c1' }, createdMid.job.id);
        expect(afterRestart?.status).toBe('error');
        expect(afterRestart?.errorCode).toBe('research_masker_lost');
        expect(
          midEvents.some(
            (e) =>
              (e as { type?: string; code?: string }).type === 'error' &&
              (e as { code?: string }).code === 'research_masker_lost',
          ),
        ).toBe(true);
        expect(JSON.stringify(afterRestart)).not.toMatch(/\[(?:KH|SDT)_/);
      }
      void startResearch;
    });

    it('Round 4 M1, m2, m3 & m4: seeds chat masker with names from stored research request/answers, cleans read-progress URLs, expires idle job maskers after TTL with research_masker_lost, and marks provider cuts without 32k advisor truncation', async () => {
      // M1 end-to-end: research discovers "chị Lan" and "ông Trần Văn Sáu"; dossier stores real bare "Lan" & "Sáu";
      // chat masks bare "Lan" & "Sáu" in outbound prompt via its own seeded masker without cross-masker token sharing.
      const store = createMemoryResearchStore();
      const researchEvents: unknown[] = [];
      await startResearch(
        {
          store,
          client: {
            search: async (callArgs: { input: string }) => {
              expect(callArgs.input).not.toContain('chị Lan');
              expect(callArgs.input).not.toContain('Trần Văn Sáu');
              if (callArgs.input.includes('C1')) {
                return {
                  text: JSON.stringify({
                    company: {
                      name: 'Bao Bì Phú An',
                      industryLabel: 'Sản xuất bao bì',
                      archetype: 'manufacturing_b2b',
                    },
                    items: [
                      {
                        elementId: 'C1',
                        status: 'sourced',
                        asOf: '2026-12',
                        summary:
                          'Bao Bì Phú An hoạt động từ năm 2018; Lan phụ trách bán hàng và Sáu ký hợp đồng.',
                        sources: [{ url: 'https://phuan.example.vn/gioi-thieu', title: 'Giới thiệu Phú An' }],
                      },
                    ],
                  }),
                  model: 'test-search',
                  observedUrls: ['https://phuan.example.vn/gioi-thieu'],
                  usage: { input: 10, output: 10 },
                };
              }
              return {
                text: JSON.stringify({ items: [] }),
                model: 'test-search',
                observedUrls: [],
                usage: { input: 5, output: 5 },
              };
            },
          },
          verifyUrl: async () => ({ ok: true, status: 200 }),
        } as never,
        { userId: 'u-r4', companyId: 'c-r4' },
        {
          url: 'https://phuan.example.vn',
          text: 'Công ty Bao Bì Phú An, cố vấn chị Lan 0912345678',
          ownerAnswers: [{ directionKind: 'direct', answer: 'Ông Trần Văn Sáu duyệt hợp đồng' }],
        },
        (e) => researchEvents.push(e),
      );

      const jobs = await store.listCompanyJobs?.({ userId: 'u-r4', companyId: 'c-r4' });
      expect(jobs).toHaveLength(1);
      const doneJob = jobs![0]!;
      expect(doneJob.status).toBe('done');
      expect(
        doneJob.dossier?.items.find((i) => i.elementId === 'C1')?.summary,
      ).toContain('Lan phụ trách bán hàng và Sáu ký hợp đồng');

      const chatOutboundPrompts: string[] = [];
      const chatSse: string[] = [];
      const chatRes = {
        writableEnded: false,
        status: () => chatRes,
        setHeader: () => undefined,
        flushHeaders: () => undefined,
        write: (chunk: string) => {
          chatSse.push(chunk);
          return true;
        },
        end: () => {
          (chatRes as { writableEnded: boolean }).writableEnded = true;
        },
      } as unknown as Response;

      await chatPost(
        {
          research: { store } as never,
          directory: { companyNames: ['Bao Bì Phú An'] },
          ai: {
            json: async () => ({ model: 'chat-r4', value: {} }),
            text: async (opts) => {
              chatOutboundPrompts.push(opts.user);
              return {
                model: 'chat-r4',
                value:
                  'TRẢ LỜI:\n- Tại Bao Bì Phú An (từ năm 2018), [KH_1] phụ trách bán hàng và [KH_2] ký hợp đồng (C1).\nVới Bao Bì Phú An, điều này nghĩa là đầu mối từ năm 2018 đã rõ, nên anh/chị có thể làm việc trực tiếp.',
              };
            },
          },
        },
        {
          body: {
            stream: true,
            jobId: doneJob.id,
            question: 'Ai phụ trách bán hàng và ký hợp đồng tại Bao Bì Phú An năm 2018?',
          },
        } as unknown as Request,
        chatRes,
        { userId: 'u-r4', companyId: 'c-r4' },
      );

      expect(chatOutboundPrompts.length).toBeGreaterThan(0);
      const chatPromptDump = chatOutboundPrompts.join('\n');
      expect(chatPromptDump).not.toContain('Lan phụ trách');
      expect(chatPromptDump).not.toContain('Sáu ký');
      expect(chatPromptDump).toContain('Bao Bì Phú An');
      const sseJoined = chatSse.join('');
      expect(sseJoined).not.toMatch(/\[KH_\d+\]/);

      // m2: restoreProgress cleans { kind: 'read', url } and drops unmapped or percent-encoded tokens
      const pm = aop.createPiiMasker();
      const khTok = pm.mask('Nguyễn Văn An');
      expect(
        restoreProgress({ kind: 'read', url: `https://example.vn/profile/${khTok}` }, pm),
      ).toEqual({
        kind: 'read',
        url: 'https://example.vn/profile/Nguyễn Văn An',
      });
      expect(
        restoreProgress({ kind: 'read', url: 'https://example.vn/profile/[KH_99]' }, pm),
      ).toBeNull();
      expect(
        restoreProgress({ kind: 'read', url: 'https://example.vn/profile/%5BKH_99%5D' }, pm),
      ).toBeNull();

      // m3: Idle job masker expires after JOB_MASKER_IDLE_TTL_MS without progress and fails closed with research_masker_lost
      let fakeNow = 1_000_000;
      const ttlStore = createMemoryResearchStore(() => fakeNow);
      const ttlCreated = createJob(
        { store: ttlStore } as never,
        { userId: 'u-ttl', companyId: 'c-ttl' },
        { url: 'https://ttl.example.vn', text: 'Công ty của anh Tuấn 0912345678' },
      );
      expect(ttlCreated.ok).toBe(true);
      if (ttlCreated.ok) {
        const ttlEvents: unknown[] = [];
        await executeJob(
          {
            store: ttlStore,
            clock: () => fakeNow,
            maskerIdleTtlMs: JOB_MASKER_IDLE_TTL_MS,
            client: {
              search: async () => {
                // Simulate 31 minutes without progress before search returns
                fakeNow += JOB_MASKER_IDLE_TTL_MS + 60_000;
                sweepExpiredJobMaskers(fakeNow);
                expect(hasJobMaskerForTest(ttlCreated.job.id, fakeNow)).toBe(false);
                return {
                  text: JSON.stringify({ items: [] }),
                  model: 'ttl-test',
                  observedUrls: [],
                  usage: { input: 1, output: 1 },
                };
              },
            },
          } as never,
          ttlCreated.job,
          (e) => ttlEvents.push(e),
        );
        const expiredSaved = await ttlStore.getJob(
          { userId: 'u-ttl', companyId: 'c-ttl' },
          ttlCreated.job.id,
        );
        expect(expiredSaved?.status).toBe('error');
        expect(expiredSaved?.errorCode).toBe('research_masker_lost');
        expect(
          ttlEvents.some(
            (e) =>
              (e as { type?: string; code?: string }).type === 'error' &&
              (e as { code?: string }).code === 'research_masker_lost',
          ),
        ).toBe(true);
        expect(hasJobMaskerForTest(ttlCreated.job.id, fakeNow)).toBe(false);
      }

      // m4: composePageText adds visible truncation marker when cutting for provider, and advisor does not cap > 32k context
      const hugePages = [
        { url: 'https://a.vn', head: 'Tiêu đề', body: 'Nội dung trang chủ '.repeat(800) },
      ];
      const composed = composePageText(hugePages);
      expect(composed.length).toBeLessThanOrEqual(12_000);
      expect(composed).toContain(aop.PROVIDER_TRUNCATION_MARKER);
    });

    it('B2: createLlmAdvisor and createHybridRetriever pseudonymize outbound LLM & WeKnora payloads and restore tokens on the returned turn', async () => {
      const weknoraQueries: string[] = [];
      const retriever = createHybridRetriever({
        weknora: {
          search: async (q: string) => {
            weknoraQueries.push(q);
            return [];
          },
        } as never,
      });
      await retriever.retrieve('Hỏi công nợ của anh Tuấn 0912345678 tại Bà Rịa - Vũng Tàu');
      expect(weknoraQueries).toHaveLength(1);
      expect(weknoraQueries[0]).not.toContain('anh Tuấn');
      expect(weknoraQueries[0]).not.toContain('0912345678');
      expect(weknoraQueries[0]).toContain('[KH_1]');
      expect(weknoraQueries[0]).toContain('[SDT_1]');
      expect(weknoraQueries[0]).toContain('Bà Rịa - Vũng Tàu');

      const llmBodies: string[] = [];
      const advisor = createLlmAdvisor({
        baseUrl: 'https://llm.example.test/v1/',
        apiKey: 'test-key',
        model: 'test-model',
        systemPrompt: 'Luật quân sư',
        knowledge: async () => 'Tài liệu nội bộ: liên hệ cô Hương 0977666555',
        fetch: (async (_url: string | URL | Request, init?: RequestInit) => {
          const rawBody = String(init?.body ?? '');
          llmBodies.push(rawBody);
          return new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      text: 'Đầu mối [KH_1] nên thu hồi công nợ 84.000.000.000 đ trong 30 ngày.',
                      action: 'none',
                      quickReplies: ['Nhắc [KH_1] kiểm đối soát'],
                    }),
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }) as typeof fetch,
      });

      const baseInput = ceoTestInput(
        'Kiểm công nợ cho Nguyễn Văn Bình 0909888777 binh@pho.vn, Sáu ký tại Việt Nam, doanh thu 84.000.000.000 đ tại Bà Rịa - Vũng Tàu',
      );
      const turn = await advisor.reply({
        ...baseInput,
        directory: {
          names: ['Trần Văn Sáu', 'Nguyễn Văn Nam'],
          companyNames: [baseInput.company.name],
        },
        history: [
          {
            id: 'm1',
            role: 'owner',
            text: 'Kế toán chị Lan 0912345678 gửi bảng kê',
            fileIds: [],
            createdAt: '2026-12-10T00:00:00.000Z',
          },
        ],
        files: [
          {
            id: 'f1',
            companyId: baseInput.company.id,
            name: 'CCCD_Nguyen_Van_An.pdf',
            kind: 'pdf',
            mime: 'application/pdf',
            size: 1024,
            readStatus: 'read',
            summary: 'Khách hàng Lê Minh Hoàng nợ 500 triệu, SĐT 0988111222',
            numbers: [],
            uploadedAt: '2026-12-10T00:00:00.000Z',
          },
          {
            id: 'f2',
            companyId: baseInput.company.id,
            name: 'hop-dong-nguyen-van-an.pdf',
            kind: 'pdf',
            mime: 'application/pdf',
            size: 2048,
            readStatus: 'read',
            summary: 'Hợp đồng đại lý năm nay',
            numbers: [],
            uploadedAt: '2026-12-10T00:00:00.000Z',
          },
          {
            id: 'f3',
            companyId: baseInput.company.id,
            name: 'sao ke 0071000123456.pdf',
            kind: 'pdf',
            mime: 'application/pdf',
            size: 4096,
            readStatus: 'read',
            summary: 'Sao kê ngân hàng quý 4',
            numbers: [],
            uploadedAt: '2026-12-10T00:00:00.000Z',
          },
        ],
      });

      expect(llmBodies).toHaveLength(1);
      const outboundLlm = llmBodies[0];
      for (const secret of [
        'Nguyễn Văn Bình',
        '0909888777',
        'binh@pho.vn',
        'chị Lan',
        '0912345678',
        'Lê Minh Hoàng',
        '0988111222',
        'cô Hương',
        '0977666555',
        'CCCD_Nguyen_Van_An',
        'hop-dong-nguyen-van-an',
        '0071000123456',
      ]) {
        expect(outboundLlm).not.toContain(secret);
      }
      expect(outboundLlm).not.toContain('Sáu ký');
      expect(outboundLlm).toContain('Việt Nam');
      expect(outboundLlm).toContain('Tệp 1 (.pdf)');
      expect(outboundLlm).toContain('Tệp 2 (.pdf)');
      expect(outboundLlm).toContain('Tệp 3 (.pdf)');
      expect(outboundLlm).toContain('84.000.000.000 đ');
      expect(outboundLlm).toContain('Bà Rịa - Vũng Tàu');
      expect(turn.text).not.toContain('[KH_1]');
      expect(turn.quickReplies?.[0]).not.toContain('[KH_1]');
    });

    it('Round 6 mn-C: starts AOP bundle and research job directory reads together, logs counts-only warnings, and fails closed with ceo_seed_unavailable instead of sending with a smaller directory', async () => {
      const hostCompany = ceoTestCompany();
      const threadRecord = {
        id: '507f1f77bcf86cd799439088',
        companyId: hostCompany.id,
        title: 'Luồng hỏi đáp',
        messages: [],
        createdAt: '2026-12-10T00:00:00.000Z',
        updatedAt: '2026-12-10T00:00:00.000Z',
      };

      const runFailClosedScenario = async (failWhich: 'aop' | 'researchJobs') => {
        let startOrder: string[] = [];
        let releaseBarrier: () => void = () => undefined;
        let barrier = Promise.resolve();
        const resetBarrier = () => {
          startOrder = [];
          barrier = new Promise<void>((resolve) => {
            releaseBarrier = resolve;
          });
        };

        const warnLogs: Array<{ msg: string; meta?: Record<string, unknown> }> = [];
        let advisorCalled = 0;
        let aiCalled = 0;
        let researchClientCalled = 0;

        const dbMock: Partial<CeoMethods> = {
          getCeoCompany: async () => hostCompany,
          getCeoThread: async () => threadRecord,
          getCeoFiles: async () => [],
          getCeoPlanState: async () => ({ plan: null, pendingPlan: null }),
          getCeoAopModel: async () => {
            startOrder.push('aop');
            if (startOrder.length >= 2) {
              releaseBarrier();
            } else {
              await barrier;
            }
            if (failWhich === 'aop') {
              throw new Error('DB secret failure for Nguyễn Văn Mật 0909123456');
            }
            return null;
          },
        };

        const handlers = createCeoHandlers({
          db: dbMock as CeoMethods,
          advisor: {
            mode: 'ai',
            reply: async () => {
              advisorCalled += 1;
              return { text: 'Không được chạy tới đây', action: 'none' };
            },
          },
          uploadDir: 'uploads/test-ceo',
          logger: {
            error: (msg, meta) => warnLogs.push({ msg, meta }),
            warn: (msg, meta) => warnLogs.push({ msg, meta }),
          },
          ai: {
            json: async () => {
              aiCalled += 1;
              return { value: {}, model: 'test-model' };
            },
            text: async () => {
              aiCalled += 1;
              return { value: '', model: 'test-model' };
            },
          },
          research: {
            client: {
              search: async () => {
                researchClientCalled += 1;
                return {
                  text: '',
                  observedUrls: [],
                  model: 'test-search',
                  usage: { input: 0, output: 0 },
                };
              },
            },
            store: {
              ...createMemoryResearchStore(),
              listCompanyJobs: async () => {
                startOrder.push('researchJobs');
                if (startOrder.length >= 2) {
                  releaseBarrier();
                } else {
                  await barrier;
                }
                if (failWhich === 'researchJobs') {
                  throw new Error('Research store failure for Trần Thị Kín 0988777666');
                }
                return [];
              },
            },
          },
        });

        const callOp = async (
          op: 'message' | 'messageStream' | 'aopUnderstand' | 'aopAdvise' | 'aopResearch',
          body: Record<string, unknown>,
        ) => {
          resetBarrier();
          let statusCode = 200;
          let jsonBody: unknown = null;
          const req = {
            user: { id: 'u-mnc' },
            params: { companyId: hostCompany.id, threadId: threadRecord.id },
            body,
            on: () => undefined,
          };
          const res = {
            headersSent: false,
            writableEnded: false,
            status(code: number) {
              statusCode = code;
              return this;
            },
            setHeader() {
              return this;
            },
            flushHeaders() {
              this.headersSent = true;
            },
            json(payload: unknown) {
              jsonBody = payload;
              this.headersSent = true;
              return this;
            },
            write() {
              return true;
            },
            end() {
              this.writableEnded = true;
            },
          };
          await handlers(op)(req as never, res as never, (() => undefined) as never);
          return { statusCode, jsonBody };
        };

        const msgRes = await callOp('message', { text: 'Bảo kiểm tra tồn kho' });
        expect(startOrder).toEqual(['aop', 'researchJobs']);
        expect(msgRes.statusCode).toBe(503);
        expect(msgRes.jsonBody).toEqual({
          code: 'ceo_seed_unavailable',
          message: expect.stringContaining('chưa sẵn sàng để hỏi dịch vụ AI an toàn'),
        });

        const streamRes = await callOp('messageStream', { text: 'Bảo kiểm tra tồn kho' });
        expect(startOrder).toEqual(['aop', 'researchJobs']);
        expect(streamRes.statusCode).toBe(503);
        expect(streamRes.jsonBody).toEqual({
          code: 'ceo_seed_unavailable',
          message: expect.stringContaining('chưa sẵn sàng để hỏi dịch vụ AI an toàn'),
        });

        const baseIntake = aop.createInitialIntakeV2State(aop.buildPreset('phu-an'));
        const understandRes = await callOp('aopUnderstand', {
          text: 'Doanh thu 50 tỷ',
          profile: baseIntake.profile,
          facts: baseIntake.facts,
        });
        expect(startOrder).toEqual(['aop', 'researchJobs']);
        expect(understandRes.statusCode).toBe(503);
        expect((understandRes.jsonBody as { code?: string })?.code).toBe('ceo_seed_unavailable');

        const adviseRes = await callOp('aopAdvise', {
          question: 'Runway bao nhiêu?',
          context: {
            numbers: [{ label: 'Tiền đủ chi thấp nhất', text: '2,2 tháng' }],
            trace: [],
            sources: [],
          },
        });
        expect(startOrder).toEqual(['aop', 'researchJobs']);
        expect(adviseRes.statusCode).toBe(503);
        expect((adviseRes.jsonBody as { code?: string })?.code).toBe('ceo_seed_unavailable');

        const researchRes = await callOp('aopResearch', { url: 'https://baobiphuan.vn' });
        expect(startOrder).toEqual(['aop', 'researchJobs']);
        expect(researchRes.statusCode).toBe(503);
        expect((researchRes.jsonBody as { code?: string })?.code).toBe('ceo_seed_unavailable');

        expect(advisorCalled).toBe(0);
        expect(aiCalled).toBe(0);
        expect(researchClientCalled).toBe(0);
        expect(warnLogs.length).toBeGreaterThanOrEqual(5);
        const serializedLogs = JSON.stringify(warnLogs);
        expect(serializedLogs).not.toContain('Nguyễn Văn Mật');
        expect(serializedLogs).not.toContain('0909123456');
        expect(serializedLogs).not.toContain('Trần Thị Kín');
        expect(serializedLogs).not.toContain('0988777666');
        expect(warnLogs[0].meta).toEqual({
          code: 'ceo_seed_unavailable',
          aopReadFailed: failWhich === 'aop' ? 1 : 0,
          researchJobsReadFailed: failWhich === 'researchJobs' ? 1 : 0,
        });
      };

      await runFailClosedScenario('aop');
      await runFailClosedScenario('researchJobs');
    });

    it('Round 7 M-4 & M-5: reuses preloaded research jobs in chatPost (single listCompanyJobs read, fail-closed when standalone) and seeds aopIngest kind:website with research names', async () => {
      const hostCompany = ceoTestCompany();
      const memStore = createMemoryResearchStore();
      const createdR7 = createJob(
        { store: memStore } as never,
        { userId: 'u-r7', companyId: hostCompany.id },
        {
          url: 'https://baobiphuan.vn',
          text: 'Cố vấn Lê Quốc Dũng phụ trách dự án',
          ownerAnswers: [{ directionKind: 'export', answer: 'Gặp chị Thảo kho 2' }],
        },
      );
      expect(createdR7.ok).toBe(true);
      if (createdR7.ok) {
        await memStore.saveJob(createdR7.job);
      }

      let listCompanyJobsCount = 0;
      const seenAiUsers: string[] = [];
      const originalFetch = global.fetch;
      global.fetch = (async () =>
        new Response(
          '<html><head><title>Bao Bì Phú An</title></head><body><p>Dũng điều phối xuất khẩu sang Việt Nam, Thảo nhận đơn thùng carton.</p></body></html>',
          { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
        )) as unknown as typeof fetch;

      try {
        const handlers = createCeoHandlers({
          db: {
            getCeoCompany: async () => hostCompany,
            getCeoAopModel: async () => null,
          } as unknown as CeoMethods,
          advisor: createCeoAdvisor({ env: {}, promptPath: 'config/ceo-os/advisor-prompt.md' }),
          uploadDir: 'uploads/test-ceo',
          logger: { error: () => undefined, warn: () => undefined },
          ai: {
            json: async (opts) => {
              seenAiUsers.push(opts.user);
              return {
                value: {
                  industry: 'Sản xuất bao bì carton',
                  sectorId: 'packaging',
                  archetype: 'manufacturing_b2b',
                  products: ['Thùng carton'],
                  channels: 'Bán trực tiếp B2B',
                  customers: 'Xưởng thực phẩm',
                  location: 'TP.HCM',
                  evidence: [{ field: 'products', quote: 'thùng carton' }],
                },
                model: 'test-web-model',
              };
            },
            text: async (opts) => {
              seenAiUsers.push(opts.user);
              return { value: 'Trả lời thử nghiệm', model: 'test-chat-model' };
            },
          },
          research: {
            store: {
              ...memStore,
              listCompanyJobs: async (sc) => {
                listCompanyJobsCount += 1;
                return (await memStore.listCompanyJobs?.(sc)) ?? [];
              },
            },
          },
        });

        // M-5: aopIngest kind:'website' on a real company uses loadBundleAndSeededDirectory (masks research-seeded Dũng & Thảo, keeps Việt Nam)
        let webStatus = 200;
        let webJson: unknown = null;
        const webRes = {
          headersSent: false,
          status(c: number) {
            webStatus = c;
            return webRes;
          },
          json(p: unknown) {
            webJson = p;
            webRes.headersSent = true;
            return webRes;
          },
        };
        await handlers('aopIngest')(
          {
            user: { id: 'u-r7' },
            params: { companyId: hostCompany.id },
            body: { kind: 'website', url: 'https://xuongthungphuan.example.com' },
          } as never,
          webRes as never,
          (() => undefined) as never,
        );
        expect(webStatus).toBe(200);
        expect((webJson as { ok?: boolean })?.ok).toBe(true);
        expect(listCompanyJobsCount).toBe(1);
        expect(seenAiUsers.length).toBeGreaterThanOrEqual(1);
        expect(seenAiUsers[0]).not.toContain('Dũng điều phối');
        expect(seenAiUsers[0]).not.toContain('Thảo nhận đơn');
        expect(seenAiUsers[0]).toContain('Việt Nam');

        // M-4: aopAdvise chat request reads listCompanyJobs ONLY ONCE (reusing storedJobs in chatPost)
        listCompanyJobsCount = 0;
        const sseChunks: string[] = [];
        const chatResMock = {
          headersSent: false,
          writableEnded: false,
          status() {
            return chatResMock;
          },
          setHeader() {
            return chatResMock;
          },
          flushHeaders() {
            chatResMock.headersSent = true;
          },
          write(chunk: string) {
            sseChunks.push(chunk);
            return true;
          },
          end() {
            chatResMock.writableEnded = true;
          },
          json() {
            chatResMock.headersSent = true;
            return chatResMock;
          },
        };
        await handlers('aopAdvise')(
          {
            user: { id: 'u-r7' },
            params: { companyId: hostCompany.id },
            body: {
              stream: true,
              question: 'Tình hình tiền mặt tháng này thế nào?',
            },
            on: () => undefined,
          } as never,
          chatResMock as never,
          (() => undefined) as never,
        );
        expect(listCompanyJobsCount).toBe(1);

        // Standalone chatPost without preloadedJobs fails closed (rejects) if listCompanyJobs fails
        await expect(
          chatPost(
            {
              research: {
                store: {
                  ...memStore,
                  listCompanyJobs: async () => {
                    throw new Error('store down');
                  },
                },
              } as never,
            },
            {
              body: {
                stream: true,
                question: 'Hỏi thử',
              },
            } as never,
            {} as never,
            { userId: 'u-r7', companyId: hostCompany.id },
          ),
        ).rejects.toThrow('store down');
      } finally {
        global.fetch = originalFetch;
      }
    });
  });
});

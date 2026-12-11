import * as XLSX from 'xlsx';
import type { Request, Response } from 'express';
import type { CeoAopBundle, CeoMethods } from '@librechat/data-schemas';
import { aop } from 'librechat-data-provider';
import { ingestEightNumbers, parseIntakeWorkbookBuffer } from '../aop/ingest';
import { createMemoryResearchStore } from '../research/store';
import { ceoTestCompany, ceoTestInput } from '../fixtures.helper';
import { createHybridRetriever } from '../knowledge/retriever';
import { createLlmAdvisor } from '../advisor/llm';
import { researchPost } from '../research/http';
import { createCeoAdvisor } from '../advisor';
import { createCeoHandlers } from '../handlers';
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

    const publicRes = await inspectPublicWebsiteForIntake(
      'https://xuonggominhlong.example.com',
      fakeFetch,
    );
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

    it('B1: researchPost pseudonymizes raw text and ownerAnswers[].answer before creating job or calling client.search', async () => {
      const searchPrompts: string[] = [];
      const store = createMemoryResearchStore();
      const deps = {
        store,
        client: {
          search: async (callArgs: { input: string }) => {
            searchPrompts.push(callArgs.input);
            return {
              text: JSON.stringify({ items: [] }),
              model: 'test-search',
              observed: new Set<string>(),
            };
          },
        },
        readSeed: async () => null,
        verifyUrl: async () => ({ ok: true, status: 200 }),
        readPage: async () => null,
      };
      const req = {
        body: {
          text: 'Xưởng cơ khí của Nguyễn Văn Hùng 0909111222 ở Bà Rịa - Vũng Tàu, doanh thu 84.000.000.000 đ',
          ownerAnswers: [
            { directionKind: 'region', answer: '20% là của anh Tuấn 0912345678 và tuan@cokhi.vn' },
          ],
        },
        on: () => undefined,
      } as unknown as Request;
      const res = {
        writableEnded: false,
        status: () => res,
        setHeader: () => undefined,
        flushHeaders: () => undefined,
        write: () => true,
      } as unknown as Response;

      const outcome = await researchPost(deps as never, req, res, {
        userId: 'u1',
        companyId: 'c1',
      });
      expect(outcome).toBe('ok');
      expect(searchPrompts.length).toBeGreaterThan(0);
      const outboundSearchDump = JSON.stringify(searchPrompts);
      expect(outboundSearchDump).not.toContain('Nguyễn Văn Hùng');
      expect(outboundSearchDump).not.toContain('0909111222');
      expect(outboundSearchDump).not.toContain('anh Tuấn');
      expect(outboundSearchDump).not.toContain('0912345678');
      expect(outboundSearchDump).not.toContain('tuan@cokhi.vn');
      expect(outboundSearchDump).toContain('Bà Rịa - Vũng Tàu');
      expect(outboundSearchDump).toContain('84.000.000.000 đ');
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
        'Kiểm công nợ cho Nguyễn Văn Bình 0909888777 binh@pho.vn, doanh thu 84.000.000.000 đ tại Bà Rịa - Vũng Tàu',
      );
      const turn = await advisor.reply({
        ...baseInput,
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
            name: 'cong-no-anh-hung.xlsx',
            kind: 'sheet',
            mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            size: 1024,
            readStatus: 'read',
            summary: 'Khách hàng Lê Minh Hoàng nợ 500 triệu, SĐT 0988111222',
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
      ]) {
        expect(outboundLlm).not.toContain(secret);
      }
      expect(outboundLlm).toContain('84.000.000.000 đ');
      expect(outboundLlm).toContain('Bà Rịa - Vũng Tàu');
      expect(turn.text).not.toContain('[KH_1]');
      expect(turn.quickReplies?.[0]).not.toContain('[KH_1]');
    });
  });
});

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { computePlanMetrics, resolveCeoCompanyFinancials } from 'librechat-data-provider';
import type { CeoMessage } from 'librechat-data-provider';
import {
  computeRcf,
  computeRunway,
  computeAckerman,
  computeWeitzman,
  formatMathToon,
  computeRuleOfFive,
  computeWhaleCurve,
  detectHardCounters,
  computeForecastSpc,
  computeValuationRoic,
} from '../math';
import { CEO_ESTIMATE_REPLY, createDemoAdvisor } from '../advisor/demo';
import { ceoTestCompany, ceoTestInput } from '../fixtures.helper';
import { createCeoMcpServer, getCeoMcpManifest } from './index';
import { buildWeeklyDraft } from '../advisor/templates';
import { createLlmAdvisor } from '../advisor/llm';
import { formatMoney } from '../advisor/numbers';
import { assignPlanIds } from '../content';

describe('CEO-Kit v12 deterministic math, Hard Gates, /grill-me 4-branch flow & MCP server', () => {
  it('computes all 8 ceo-math engines deterministically and formats compact TOON', () => {
    const rw = computeRunway({ cash: 200, burn: 900, inflow: 300, arOverdue: 500, wip: 3 });
    expect(rw.metrics.effectiveRunwayDays).toBe(10);
    expect(rw.metrics.alertLevel).toBe('RED_EMERGENCY');
    expect(rw.constitutionalViolations.length).toBeGreaterThanOrEqual(2);
    expect(formatMathToon('runway', rw as unknown as Record<string, unknown>)).toContain(
      '#TOAN_DONG_TIEN:',
    );

    const whale = computeWhaleCurve();
    expect(whale.curve[0].tier).toBe('WHALE_FEEDER');
    expect(whale.curve[whale.curve.length - 1].tier).toBe('PROFIT_KILLER_WHALE');
    expect(whale.summary.profitErodedByKillerWhales).toBeGreaterThan(0);

    const ack = computeAckerman({
      mode: 'sell',
      target: 800_000_000,
      floor: 770_000_000,
      arOverdue: 620_000_000,
    });
    expect(ack.prerequisiteGate.locked).toBe(true);
    expect(ack.steps).toHaveLength(4);
    expect(ack.steps[3].amount).toBeGreaterThanOrEqual(770_000_000);
    expect(ack.steps[3].amount).toBeLessThan(800_000_000);

    const wzTruth = computeWeitzman({ baseline: 1400, pledged: 1800, actual: 1800, bonusBase: 30 });
    const wzSandbag = computeWeitzman({
      baseline: 1400,
      pledged: 1500,
      actual: 1800,
      bonusBase: 30,
    });
    expect(wzTruth.result.totalBonus).toBeGreaterThan(wzSandbag.result.totalBonus);
    expect(
      Math.round((wzTruth.result.immediatePayout70Pct + wzTruth.result.postTetEscrow30Pct) * 100) /
        100,
    ).toBe(wzTruth.result.totalBonus);

    const rcf = computeRcf({
      baseCost: 12000,
      baseMonths: 6,
      category: 'factory_construction',
      liquidCash: 2000,
    });
    expect(rcf.forecast.p80RequiredCapital).toBe(19440);
    expect(rcf.forecast.capitalShortfallAtP80).toBeGreaterThan(0);

    const rof = computeRuleOfFive({ samples: [52, 58, 61, 49, 64] });
    expect(rof.confidenceIntervalPct).toBe(93.75);
    expect(rof.sampleMedian).toBe(58);

    const roic = computeValuationRoic({ revenue: 68000, netPpe: 14500 });
    expect(roic.driverTree.roicPct).toBeGreaterThan(12);
    expect(roic.workingCapitalUnlock.cashUnlocked).toBeGreaterThan(1000);

    const spc = computeForecastSpc();
    expect(spc.spc.isTrueSignal).toBe(true);
    expect(spc.salesActivityReverse.requiredWeeklyVisits).toBeGreaterThan(0);
  });

  it('detects SME Anti-Rationalization Hard Counters automatically', () => {
    const counters = detectHardCounters(
      'Khách quen lâu năm khỏi cần cọc, cho nợ thêm lô mới lấy tiếng luôn em',
    );
    expect(counters.map((c) => c.id)).toEqual(
      expect.arrayContaining(['PATCH_P12_NO_DEPOSIT', 'PATCH_P10_CUSTOM_TRAP']),
    );
  });

  it('walks the 4-branch /grill-me Decision Tree 1-by-1 and locks the Decision Summary on turn 5', async () => {
    const advisor = createDemoAdvisor();
    const company = ceoTestCompany();
    const history: CeoMessage[] = [];

    const sendTurn = async (text: string, skillMode?: 'grill-me') => {
      const turn = await advisor.reply({
        ...ceoTestInput(text),
        company,
        history: [...history],
        ...(skillMode ? { skillMode } : {}),
      });
      history.push(
        {
          id: `u-${history.length}`,
          role: 'owner',
          text,
          fileIds: [],
          createdAt: '2026-12-04T00:00:00.000Z',
        },
        {
          id: `a-${history.length}`,
          role: 'advisor',
          text: turn.text,
          fileIds: [],
          quickReplies: turn.quickReplies,
          insight: turn.insight,
          createdAt: '2026-12-04T00:00:01.000Z',
        },
      );
      return turn;
    };

    const b1 = await sendTurn('Anh định vay 4 tỷ mua thêm dây chuyền in mới', 'grill-me');
    expect(b1.action).toBe('none');
    expect(b1.insight?.grill?.branch).toBe(1);
    expect(b1.text).toContain('Câu hỏi 1/4');

    const b2 = await sendTurn('Chịu lỗ tối đa 600 triệu là dừng');
    expect(b2.insight?.grill?.branch).toBe(2);
    expect(b2.text).toContain('Câu hỏi 2/4');

    const b3 = await sendTurn('Máy chạy thật dưới 60% thời gian');
    expect(b3.insight?.grill?.branch).toBe(3);
    expect(b3.text).toContain('Câu hỏi 3/4');

    const b4 = await sendTurn('Đã có người phụ trách rõ ràng, cam kết kết quả tuần');
    expect(b4.insight?.grill?.branch).toBe(4);
    expect(b4.text).toContain('Câu hỏi 4/4');

    const b5 = await sendTurn('Nhận thử 5 đơn, thu đặt cọc 50% (chi dưới 50 triệu)');
    expect(b5.insight?.grill?.branch).toBe(5);
    expect(b5.insight?.grill?.ifThenRules).toHaveLength(3);
    // P1-2: Days metric always contains a numeric day count, never text-only "Thu đủ bù chi"
    expect(b5.insight?.metrics?.[0]?.value).toMatch(/\d+\s*ngày/);
    expect(b5.insight?.metrics?.[0]?.value).not.toContain('Thu đủ bù chi');
    // P1-3: Single source of truth for money — echoes the owner's 50 triệu limit everywhere
    expect(b5.insight?.grill?.ifThenRules?.[0]).toContain('50 triệu');
    expect(b5.insight?.grill?.applyPrompt).toContain('50 triệu');
    expect(b5.insight?.grill?.applyPrompt).toContain('Kế hoạch năm');

    // Step 6: Applying the locked Decision into the Annual Plan & down into Weekly Tasks!
    const appliedTurn = await sendTurn(b5.insight!.grill!.applyPrompt!);
    expect(appliedTurn.action).toBe('plan');
    expect(appliedTurn.plan).toBeDefined();
    expect(appliedTurn.plan!.notDo[0]).toContain('thử 2 tuần');
    const opsTargets = appliedTurn.plan!.functions.find((f) => f.key === 'ops')?.targets ?? [];
    expect(opsTargets[0]?.budget).toBe(50_000_000);
    const weekly = buildWeeklyDraft(assignPlanIds(appliedTurn.plan!));
    expect(weekly.items.some((i) => i.title.includes('Thử nghiệm 2 tuần'))).toBe(true);

    // P1-4: Free-text operational + cash question gets a tailored diagnosis, and unknown text gets honest fallback
    const freeDiag = await advisor.reply({
      company,
      plan: null,
      pendingPlan: null,
      files: [],
      history: [],
      text: 'giao trễ đơn, tiền mặt còn ít. Nên làm gì trước?',
      now: new Date('2026-12-04T00:00:00.000Z'),
    });
    expect(freeDiag.insight?.skill).toBe('diagnose');
    expect(freeDiag.text).toContain('giao trễ');
    expect(freeDiag.text).not.toContain('in lại');

    const unknownTurn = await advisor.reply({
      company,
      plan: null,
      pendingPlan: null,
      files: [],
      history: [],
      text: 'Hôm nay trời mưa có nên đi đánh cầu lông không?',
      now: new Date('2026-12-04T00:00:00.000Z'),
    });
    expect(unknownTurn.text).toContain('Em chưa hiểu rõ câu này');
    expect(unknownTurn.text).not.toContain('in lại');

    // Second off-topic question in a row varies wording instead of repeating verbatim
    const unknownTurn2 = await advisor.reply({
      company,
      plan: null,
      pendingPlan: null,
      files: [],
      history: [
        { id: 'u1', role: 'owner', text: 'Hôm nay trời mưa?', fileIds: [], createdAt: '' },
        { id: 'a1', role: 'advisor', text: unknownTurn.text, fileIds: [], createdAt: '' },
      ],
      text: 'Đội bóng nào vô địch tối qua?',
      now: new Date('2026-12-04T00:00:00.000Z'),
    });
    expect(unknownTurn2.text).not.toBe(unknownTurn.text);

    // Honesty rule: a company with ONLY a name (0 revenue, 0 cash, 0 fixed cost) never gets unlabeled invented figures
    const nameOnlyCompany = ceoTestCompany('manufacturing', {
      name: 'Xưởng mộc Minh Anh',
      headcount: 0,
      revenueLastYear: 0,
      cashOnHand: 0,
      monthlyFixedCost: 0,
      roles: [],
    });
    const nameOnlyDiag = await advisor.reply({
      company: nameOnlyCompany,
      plan: null,
      pendingPlan: null,
      files: [],
      history: [],
      text: 'giao trễ đơn, tiền mặt còn ít. Nên làm gì trước?',
      now: new Date('2026-12-05T00:00:00.000Z'),
    });
    expect(nameOnlyDiag.insight?.skill).toBe('diagnose');
    expect(nameOnlyDiag.insight?.gateAlert?.title).toContain('Chưa có số liệu công ty');
    expect(nameOnlyDiag.insight?.metrics?.[0]?.value).toBe('Chưa nhập số');
    expect(nameOnlyDiag.insight?.metrics?.[1]?.value).toBe('Chưa nhập tiền mặt');
    expect(nameOnlyDiag.text).not.toContain('456 triệu');
    expect(nameOnlyDiag.text).not.toContain('54 ngày');
    expect(nameOnlyDiag.text).not.toContain('23,2%');
    expect(nameOnlyDiag.text).not.toContain('kìm');
    expect(nameOnlyDiag.insight?.badge).not.toContain('Soi từ 3 mặt');

    // N1 + N2 + N4: Cross-screen consistency for name-only, revenue-only, and full input
    const scenarios = [
      {
        label: 'name-only',
        co: nameOnlyCompany,
        expectedFixed: '520 triệu (tạm ước)',
      },
      {
        label: 'revenue-only',
        co: ceoTestCompany('manufacturing', {
          name: 'Cơ khí Minh Long',
          headcount: 0,
          revenueLastYear: 5_000_000_000,
          cashOnHand: 0,
          monthlyFixedCost: 0,
          roles: [],
        }),
        expectedFixed: '325 triệu (tạm ước)',
      },
      {
        label: 'full-input',
        co: company,
        expectedFixed: '620 triệu',
      },
    ];

    for (const sc of scenarios) {
      // 1) Result card (grill-me)
      const g1 = await advisor.reply({
        company: sc.co,
        plan: null,
        pendingPlan: null,
        files: [],
        history: [],
        text: 'Anh định mua thêm máy khoảng 3 tỷ',
        skillMode: 'grill-me',
        now: new Date('2026-12-05T00:00:00.000Z'),
      });
      const grillFixedTile = g1.insight?.metrics?.[1]?.value;
      expect(grillFixedTile).toBe(sc.expectedFixed);

      // 2) Chat card (triage-cash)
      const cashTurn = await advisor.reply({
        company: sc.co,
        plan: null,
        pendingPlan: null,
        files: [],
        history: [],
        text: 'Giữ tiền mặt trong 3 ngày tới',
        now: new Date('2026-12-05T00:00:00.000Z'),
      });
      expect(cashTurn.insight?.metrics?.[1]?.value).toBe(sc.expectedFixed);

      // 3) Annual plan page (totalMonthlySpendVnd >= monthlyFixedCostVnd & identical fixed-cost figure)
      let planTurn = await advisor.reply({
        company: sc.co,
        plan: null,
        pendingPlan: null,
        files: [],
        history: [],
        text: 'Lập kế hoạch năm 2027',
        now: new Date('2026-12-05T00:00:00.000Z'),
      });
      if (planTurn.action === 'none') {
        planTurn = await advisor.reply({
          company: sc.co,
          plan: null,
          pendingPlan: null,
          files: [],
          history: [
            { id: 'p1', role: 'owner', text: 'Lập kế hoạch năm 2027', fileIds: [], createdAt: '' },
            {
              id: 'p2',
              role: 'advisor',
              text: planTurn.text,
              fileIds: [],
              quickReplies: planTurn.quickReplies,
              createdAt: '',
            },
          ],
          text: CEO_ESTIMATE_REPLY,
          now: new Date('2026-12-05T00:00:00.000Z'),
        });
      }
      expect(planTurn.plan).toBeDefined();
      const pMetrics = computePlanMetrics(assignPlanIds(planTurn.plan!), sc.co);
      const pResolved = resolveCeoCompanyFinancials(sc.co, pMetrics.totalBudget);
      expect(pResolved.totalMonthlySpendVnd).toBeGreaterThanOrEqual(pResolved.monthlyFixedCostVnd);
      const planFixedLabel = `${formatMoney(pResolved.monthlyFixedCostVnd)}${pResolved.fixedCostEstimated ? ' (tạm ước)' : ''}`;
      expect(planFixedLabel).toBe(sc.expectedFixed);
    }

    // N4 specific checks on revenue-only (5 tỷ): derived figures labelled + no garbled cash sentence + no raw 9-digit VND
    const revOnlyCo = scenarios[1].co;
    const revOnlyDiag = await advisor.reply({
      company: revOnlyCo,
      plan: null,
      pendingPlan: null,
      files: [],
      history: [],
      text: 'giao trễ đơn, tiền mặt còn ít. Nên làm gì trước?',
      now: new Date('2026-12-05T00:00:00.000Z'),
    });
    expect(revOnlyDiag.text).toContain('(tạm ước)');
    expect(revOnlyDiag.insight?.lenses?.[0]?.verdict).toContain(
      'Chưa nhập tiền mặt nên chưa tính được đủ chi mấy tháng.',
    );
    expect(revOnlyDiag.insight?.lenses?.[0]?.verdict).not.toContain(
      'đủ chi chưa nhập tiền mặt hiện có',
    );
    expect(revOnlyDiag.insight?.lenses?.[1]?.verdict).toContain(
      'Lãi trên vốn thường gặp trong ngành khoảng 23,2%/năm (tạm ước theo ngành)',
    );

    const revOnlyDebt = await advisor.reply({
      company: revOnlyCo,
      plan: null,
      pendingPlan: null,
      files: [],
      history: [],
      text: 'Khách nợ quá hạn chưa trả, viết tin nhắn Zalo nhắc nợ',
      now: new Date('2026-12-05T00:00:00.000Z'),
    });
    expect(revOnlyDebt.text).toContain('tạm ước');
    expect(revOnlyDebt.insight?.headline).toContain('(tạm ước)');
    expect(revOnlyDebt.insight?.headline).not.toMatch(/\d{3}\.\d{3}\.\d{3}/);
    expect(revOnlyDebt.insight?.gateAlert?.title).toContain('Con số ví dụ tạm ước');
    // F3: Negotiate card drops repeated "(ví dụ tạm ước)" under its banner
    for (const m of revOnlyDebt.insight?.metrics ?? []) {
      expect(m.value).not.toContain('(ví dụ tạm ước)');
    }
    for (const s of revOnlyDebt.insight?.steps ?? []) {
      expect(s.value).not.toContain('(ví dụ tạm ước)');
    }
    expect(revOnlyDebt.insight?.copyScript?.body).not.toContain('(ví dụ tạm ước)');

    // F1 + F2 + F3 + F4: Single headcount (20), honest name-only plan notes, Grill Q1 industry label, and zero "))" across all outputs
    let nameOnlyPlanTurn = await advisor.reply({
      company: nameOnlyCompany,
      plan: null,
      pendingPlan: null,
      files: [],
      history: [],
      text: 'Lập kế hoạch năm 2027',
      now: new Date('2026-12-05T00:00:00.000Z'),
    });
    nameOnlyPlanTurn = await advisor.reply({
      company: nameOnlyCompany,
      plan: null,
      pendingPlan: null,
      files: [],
      history: [
        { id: 'np1', role: 'owner', text: 'Lập kế hoạch năm 2027', fileIds: [], createdAt: '' },
        {
          id: 'np2',
          role: 'advisor',
          text: nameOnlyPlanTurn.text,
          fileIds: [],
          quickReplies: nameOnlyPlanTurn.quickReplies,
          createdAt: '',
        },
      ],
      text: CEO_ESTIMATE_REPLY,
      now: new Date('2026-12-05T00:00:00.000Z'),
    });
    const nmPlan = nameOnlyPlanTurn.plan!;
    const nmMetrics = computePlanMetrics(assignPlanIds(nmPlan), nameOnlyCompany);
    expect(nmMetrics.headcount).toBe(20);
    expect(nmPlan.headline).toContain('giữ 20 người (tạm ước)');
    const peopleTarget = nmPlan.functions
      .find((f) => f.key === 'people')
      ?.targets.find((t) => t.title === 'Giữ chân người giỏi');
    expect(peopleTarget?.source).toBe('estimate');
    expect(peopleTarget?.sourceNote).toBe('Lấy từ số nhân sự tạm ước 20 người.');
    for (const fn of nmPlan.functions) {
      for (const tg of fn.targets) {
        expect(tg.sourceNote ?? '').not.toContain('anh/chị đã nhập');
        expect(tg.sourceNote ?? '').not.toContain('))');
      }
    }
    expect(nmPlan.bottleneck ?? '').not.toContain('))');

    // F4: Grill Q1 labels the 4-6 month / overrun industry figure even when capital is stated
    const grillStatedCap = await advisor.reply({
      company: nameOnlyCompany,
      plan: null,
      pendingPlan: null,
      files: [],
      history: [],
      text: 'Tôi đang tính vay thêm 3 tỷ để mua máy mới, mở rộng xưởng',
      skillMode: 'grill-me',
      now: new Date('2026-12-05T00:00:00.000Z'),
    });
    expect(grillStatedCap.text).toContain('chậm 4–6 tháng và phát sinh thêm khoảng');
    expect(grillStatedCap.text).toContain('(tạm ước theo ngành)');

    // F3: Sweep every skill & mode across all 3 company profiles and assert ZERO strings contain "))"
    const prompts: {
      text: string;
      mode?:
        | 'grill-me'
        | 'diagnose'
        | 'triage-cash'
        | 'whale-curve'
        | 'capex-gate'
        | 'negotiate'
        | 'org-bonus';
    }[] = [
      { text: 'giao trễ đơn, tiền mặt còn ít. Nên làm gì trước?', mode: 'diagnose' },
      { text: 'Giữ tiền mặt trong 3 ngày tới', mode: 'triage-cash' },
      { text: 'Đơn hàng nào làm cực mà lỗ?', mode: 'whale-curve' },
      { text: 'Định mua thêm máy mới', mode: 'capex-gate' },
      { text: 'Tháng này tôi nên đòi nợ khách nào trước?', mode: 'negotiate' },
      { text: 'Chia thưởng giữ người sau Tết', mode: 'org-bonus' },
      { text: 'Tôi đang tính vay thêm 3 tỷ mua máy mới', mode: 'grill-me' },
      { text: 'Nhân sự có ai quá tải không?' },
    ];
    for (const sc of scenarios) {
      for (const pr of prompts) {
        const turn = await advisor.reply({
          company: sc.co,
          plan: null,
          pendingPlan: null,
          files: [],
          history: [],
          text: pr.text,
          ...(pr.mode ? { skillMode: pr.mode } : {}),
          now: new Date('2026-12-05T00:00:00.000Z'),
        });
        const dump = JSON.stringify({
          text: turn.text,
          quickReplies: turn.quickReplies,
          insight: turn.insight,
        });
        expect(dump).not.toContain('))');
      }
    }
  });

  it('injects only the single lazy playbook + ceo-math TOON into LLM advisor and blocks premature plan generation during Grill-me', async () => {
    const calls: Record<string, unknown>[] = [];
    const advisor = createLlmAdvisor({
      baseUrl: 'https://llm.example.test/v1',
      apiKey: 'k',
      model: 'm',
      systemPrompt: 'Luật quân sư',
      fetch: (async (_url: unknown, init?: RequestInit) => {
        calls.push(JSON.parse(String(init?.body)));
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    text: 'Nhánh 1/4: Két tiền chịu được mức lỗ tối đa bao nhiêu nếu trễ 6 tháng?',
                    action: 'none',
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as typeof fetch,
    });

    const turn = await advisor.reply({
      ...ceoTestInput('Xưởng chật rồi anh muốn vay 5 tỷ xây xưởng mới'),
      skillMode: 'grill-me',
    });

    expect(turn.action).toBe('none');
    expect(turn.insight?.grill?.branch).toBe(1);
    expect(turn.quickReplies?.length).toBe(3);

    const sentMessages = calls[0].messages as { role: string; content: string }[];
    const lazySystemMsg = sentMessages.find((m) =>
      m.content.includes('KỸ NĂNG TƯ VẤN & SỐ TOÁN TẤT ĐỊNH'),
    );
    expect(lazySystemMsg?.content).toContain('CHẾ ĐỘ PHẢN BIỆN THẲNG');
    expect(lazySystemMsg?.content).toContain('#TOAN_CAPEX_P80:');
    expect(lazySystemMsg?.content).toContain('PHẢN ĐÒN NGỤY BIỆN');
  });

  it('serves all 4 deferred MCP tools and 10 lazy resources over @modelcontextprotocol/sdk InMemoryTransport', async () => {
    const manifest = getCeoMcpManifest();
    expect(manifest.tokenSavingsPct).toBeUndefined();
    expect(manifest.tools).toHaveLength(4);
    expect(manifest.ironLaws).toHaveLength(4);

    const server = createCeoMcpServer();
    const client = new Client({ name: 'ceo-mcp-test-client', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(
      expect.arrayContaining([
        'ceo_skill_router',
        'ceo_math_engine',
        'ceo_grill_step',
        'ceo_company_toon',
      ]),
    );

    const { resources } = await client.listResources();
    expect(resources.length).toBeGreaterThanOrEqual(10);

    const grillResource = await client.readResource({ uri: 'ceo://skills/grill-me' });
    const firstContent = grillResource.contents[0];
    expect(firstContent && 'text' in firstContent ? firstContent.text : '').toContain(
      'CHẾ ĐỘ PHẢN BIỆN THẲNG',
    );

    const mathCall = await client.callTool({
      name: 'ceo_math_engine',
      arguments: {
        engine: 'ackerman',
        params: { mode: 'sell', target: 800_000_000, floor: 770_000_000, arOverdue: 500_000_000 },
      },
    });
    const mathText = (mathCall.content as { type: string; text: string }[])[0].text;
    expect(mathText).toContain('#TOAN_DAM_PHAN:cheDo=sell|khoaNoCu=1');

    const routerCall = await client.callTool({
      name: 'ceo_skill_router',
      arguments: { query: 'Khách quen khỏi cần cọc, cho nợ thêm lô nữa' },
    });
    const routerText = (routerCall.content as { type: string; text: string }[])[0].text;
    expect(routerText).toContain('#ROUTE:skill=negotiate');
    expect(routerText).toContain('PATCH_P12_NO_DEPOSIT');

    await client.close();
    await server.close();
  });

  it('binds ceo_company_toon strictly to server defaultUserId and rejects model-supplied userId', async () => {
    const ownerA = 'a'.repeat(24);
    const victimB = 'b'.repeat(24);
    const companyId = 'c'.repeat(24);
    const getCeoCompany = jest.fn().mockResolvedValue(null);
    const fakeDb = { getCeoCompany } as unknown as Parameters<typeof createCeoMcpServer>[0]['db'];

    // 1. Schema does not expose userId and ignores any attacker-supplied userId in arguments
    const boundServer = createCeoMcpServer({ db: fakeDb, defaultUserId: ownerA });
    const boundClient = new Client({ name: 'ceo-mcp-sec-client', version: '1.0.0' });
    const [ct1, st1] = InMemoryTransport.createLinkedPair();
    await Promise.all([boundServer.connect(st1), boundClient.connect(ct1)]);

    const { tools } = await boundClient.listTools();
    const toonTool = tools.find((t) => t.name === 'ceo_company_toon');
    expect(toonTool?.inputSchema?.properties).not.toHaveProperty('userId');

    await boundClient.callTool({
      name: 'ceo_company_toon',
      arguments: { companyId, userId: victimB } as Record<string, unknown>,
    });
    expect(getCeoCompany).toHaveBeenCalledTimes(1);
    expect(getCeoCompany).toHaveBeenCalledWith({ userId: ownerA, companyId });

    await boundClient.close();
    await boundServer.close();

    // 2. Without server-bound defaultUserId, passing userId in args fails closed
    getCeoCompany.mockClear();
    const unboundServer = createCeoMcpServer({ db: fakeDb });
    const unboundClient = new Client({ name: 'ceo-mcp-sec-unbound', version: '1.0.0' });
    const [ct2, st2] = InMemoryTransport.createLinkedPair();
    await Promise.all([unboundServer.connect(st2), unboundClient.connect(ct2)]);

    const res = await unboundClient.callTool({
      name: 'ceo_company_toon',
      arguments: { companyId, userId: victimB } as Record<string, unknown>,
    });
    expect(res.isError).toBe(true);
    expect((res.content as { type: string; text: string }[])[0].text).toBe(
      '#ERROR:DB_OR_USER_UNAVAILABLE',
    );
    expect(getCeoCompany).not.toHaveBeenCalled();

    await unboundClient.close();
    await unboundServer.close();
  });
});

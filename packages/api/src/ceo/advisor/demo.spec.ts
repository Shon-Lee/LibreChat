import {
  CEO_INDUSTRIES,
  CEO_LIMITS,
  ceoPlanDraftSchema,
  ceoWeeklyDraftSchema,
  computePlanMetrics,
  ceoCurrentMilestone,
} from 'librechat-data-provider';
import type { CeoFile, CeoMessage } from 'librechat-data-provider';
import { CEO_TEST_NOW, ceoTestInput, ceoTestCompany, ceoTestPlanDoc } from '../fixtures.helper';
import { parseVnNumber, parseStatedValue, parseCompanyNumbers, formatMoney } from './numbers';
import { buildPlanDraft, buildWeeklyDraft, ceoDefaultRoles } from './templates';
import { createDemoAdvisor, CEO_ESTIMATE_REPLY } from './demo';
import { assignPlanIds } from '../content';

const advisor = createDemoAdvisor();

describe('Vietnamese number parsing', () => {
  it('reads decimal commas and thousand separators', () => {
    expect(parseVnNumber('18,2')).toBe(18.2);
    expect(parseVnNumber('1.200')).toBe(1200);
    expect(parseVnNumber('600.000.000')).toBe(600000000);
    expect(parseVnNumber('3.5')).toBe(3.5);
  });

  it('reads company numbers stated in one sentence', () => {
    expect(
      parseCompanyNumbers(
        'Năm nay doanh thu 18,2 tỷ, có 46 người, tiền mặt 3,1 tỷ, chi phí cố định 620 triệu/tháng',
      ),
    ).toEqual({
      revenueLastYear: 18.2e9,
      headcount: 46,
      cashOnHand: 3.1e9,
      monthlyFixedCost: 620e6,
    });
    expect(parseCompanyNumbers('chi phí cố định 7,2 tỷ/năm')).toEqual({ monthlyFixedCost: 600e6 });
    expect(parseCompanyNumbers('Xin chào')).toEqual({});
  });

  it('takes the stated target and ignores plan years', () => {
    expect(parseStatedValue('Tăng doanh thu năm 2027 lên 25 tỷ')).toEqual({
      value: 25e9,
      unit: 'vnd',
    });
    expect(parseStatedValue('giảm hàng hỏng xuống 2%')).toEqual({ value: 2, unit: '%' });
    expect(parseStatedValue('Lập kế hoạch năm 2027')).toBeUndefined();
    expect(formatMoney(18.2e9)).toBe('18,2 tỷ');
    expect(formatMoney(620e6)).toBe('620 triệu');
  });
});

describe('plan templates', () => {
  it.each(CEO_INDUSTRIES)('builds a valid plan with a bottleneck for %s', (industry) => {
    const company = ceoTestCompany(industry);
    const draft = buildPlanDraft(company, {
      year: 2027,
      revenueBase: company.revenueLastYear,
      revenueSource: 'owner',
    });
    expect(ceoPlanDraftSchema.safeParse(draft).success).toBe(true);
    expect(draft.bottleneck).toMatch(/\d/);
    expect(draft.bottleneck!.length).toBeLessThanOrEqual(300);
    expect(draft.functions.map((fn) => fn.key).sort()).toEqual(
      ['finance', 'marketing', 'ops', 'people', 'sales'].sort(),
    );
    const roleKeys = new Set(draft.roles.map((role) => role.key));
    for (const fn of draft.functions) {
      for (const target of fn.targets) {
        expect(roleKeys.has(target.ownerRole)).toBe(true);
      }
    }
    expect(draft.roles.reduce((sum, role) => sum + role.headcount, 0)).toBe(46);
  });

  it('gives the seeded company a lean picture worth acting on', () => {
    const company = ceoTestCompany('manufacturing', {
      roles: ceoDefaultRoles('manufacturing', 46),
    });
    const content = assignPlanIds(
      buildPlanDraft(company, { year: 2027, revenueBase: 18.2e9, revenueSource: 'owner' }),
    );
    const metrics = computePlanMetrics(content, company);
    const ratios = metrics.roles.map((role) => role.loadRatio ?? 0);

    expect(metrics.roles.some((role) => role.status === 'over')).toBe(true);
    expect(ratios.some((ratio) => ratio > 1)).toBe(true);
    expect(ratios.some((ratio) => ratio >= 0.8 && ratio <= 1)).toBe(true);
    expect(
      metrics.suggestions.some((item) => item.kind === 'merge' && item.origin === 'computed'),
    ).toBe(true);
    expect(metrics.overlaps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          function: 'ops',
          title: 'Gọi khách chốt giờ giao',
          roleKeys: expect.arrayContaining(['kinh_doanh', 'lai_xe']),
          wastedHoursPerWeek: expect.any(Number),
        }),
      ]),
    );
    expect(metrics.overlapHoursPerWeek).toBeGreaterThan(0);
    expect(metrics.runwayMonths).toBeGreaterThan(0);
  });

  it('builds weekly tasks tied to the plan targets, each with a concrete deliverable', () => {
    const plan = ceoTestPlanDoc(ceoTestCompany(), 'locked', 2026);
    const weekly = buildWeeklyDraft(plan.content);
    expect(ceoWeeklyDraftSchema.safeParse(weekly).success).toBe(true);
    expect(weekly.items.length).toBeLessThanOrEqual(CEO_LIMITS.weeklyItems);
    const targetIds = new Set(plan.content.functions.flatMap((fn) => fn.targets.map((t) => t.id)));
    for (const item of weekly.items) {
      expect(targetIds.has(item.targetId ?? '')).toBe(true);
      expect(item.expectedResult).not.toMatch(/Bám mốc/);
    }
    for (const key of ['sales', 'marketing', 'ops', 'finance', 'people']) {
      const count = weekly.items.filter((item) => item.function === key).length;
      expect(count).toBeGreaterThan(0);
      expect(count).toBeLessThanOrEqual(CEO_LIMITS.weeklyItemsPerFunction);
    }
    const titleOf = (id?: string) =>
      plan.content.functions.flatMap((fn) => fn.targets).find((t) => t.id === id)?.title ?? '';
    const finance = weekly.items.filter((item) => item.function === 'finance');
    for (const item of finance) {
      const target = titleOf(item.targetId);
      if (/Thu tiền/.test(target)) {
        expect(item.title).toMatch(/nợ quá hạn/);
      } else if (/lãi gộp/.test(target)) {
        expect(item.title).toMatch(/giá vốn/);
      } else if (/dự phòng/.test(target)) {
        expect(item.title).toMatch(/quỹ dự phòng/);
      }
    }
  });

  it('picks the milestone of the month the owner is living in', () => {
    const plan = ceoTestPlanDoc(ceoTestCompany(), 'locked', 2026);
    const target = plan.content.functions[0].targets[0];
    expect(ceoCurrentMilestone(target, 2026, CEO_TEST_NOW)?.month).toBeGreaterThanOrEqual(11);
    expect(ceoCurrentMilestone(target, 2099, CEO_TEST_NOW)?.month).toBe(1);
  });
});

describe('demo advisor intents', () => {
  it('drafts the annual plan from the company revenue', async () => {
    const turn = await advisor.reply(ceoTestInput('Lập kế hoạch năm 2027'));
    expect(turn.action).toBe('plan');
    expect(turn.plan?.year).toBe(2027);
    expect(ceoPlanDraftSchema.safeParse(turn.plan).success).toBe(true);
    expect(turn.text.split('\n')[0]).toMatch(/^Kế hoạch năm 2027: doanh thu 20,9 tỷ/);
  });

  it('asks one revenue question when nothing is known, then estimates on request', async () => {
    const company = ceoTestCompany('services', { revenueLastYear: 0 });
    const ask = await advisor.reply(ceoTestInput('Lập kế hoạch năm tới', { company }));
    expect(ask.action).toBe('none');
    expect(ask.quickReplies).toContain(CEO_ESTIMATE_REPLY);

    const history: CeoMessage[] = [
      { id: 'a', role: 'owner', text: 'Lập kế hoạch năm tới', fileIds: [], createdAt: '' },
      {
        id: 'b',
        role: 'advisor',
        text: ask.text,
        fileIds: [],
        quickReplies: ask.quickReplies,
        createdAt: '',
      },
    ];
    const answered = await advisor.reply(ceoTestInput('Khoảng 10 tỷ', { company, history }));
    expect(answered).toMatchObject({ action: 'plan', companyPatch: { revenueLastYear: 10e9 } });
    const estimated = await advisor.reply(ceoTestInput(CEO_ESTIMATE_REPLY, { company, history }));
    expect(estimated.action).toBe('plan');
    expect(estimated.plan?.assumptions[0].source).toBe('estimate');
  });

  it('prefers revenue read from an attached file', async () => {
    const file: CeoFile = {
      id: 'f'.repeat(24),
      companyId: 'c'.repeat(24),
      name: 'bao-cao.xlsx',
      mime: 'application/vnd.ms-excel',
      size: 100,
      kind: 'sheet',
      readStatus: 'read',
      summary: '1 bảng, 3 dòng',
      numbers: [{ label: 'Doanh thu 2026', value: 24, unit: 'tỷ', where: 'Bảng "KQ", dòng 2' }],
      uploadedAt: '',
    };
    const turn = await advisor.reply(ceoTestInput('Lập kế hoạch năm 2027', { files: [file] }));
    expect(turn.text).toContain('Em đã đọc bao-cao.xlsx');
    expect(turn.plan?.functions[0].targets[0]).toMatchObject({ from: 24, source: 'file' });
  });

  it('lets the file move cash, runway and the bottleneck, and notes what changed', async () => {
    const company = ceoTestCompany();
    const base = ceoTestPlanDoc(company, 'locked');
    const file: CeoFile = {
      id: 'e'.repeat(24),
      companyId: 'c'.repeat(24),
      name: 'bao-cao-kinh-doanh-2026.xlsx',
      mime: 'application/vnd.ms-excel',
      size: 100,
      kind: 'sheet',
      readStatus: 'read',
      summary: '1 bảng',
      numbers: [
        { label: 'Doanh thu 2026 (triệu đồng)', value: 18500, unit: 'triệu', where: 'B2' },
        { label: 'Chi phí cố định mỗi tháng', value: 420, unit: 'triệu', where: 'B3' },
        { label: 'Lợi nhuận gộp', value: 4070, unit: 'triệu', where: 'B4' },
        { label: 'Tiền mặt cuối kỳ', value: 2300, unit: 'triệu', where: 'B5' },
        { label: 'Tỷ lệ đơn giao trễ (%)', value: 7.5, unit: '%', where: 'B9' },
      ],
      uploadedAt: '',
    };
    const turn = await advisor.reply(
      ceoTestInput('Lập lại kế hoạch năm 2027 theo file này', {
        company,
        plan: base,
        files: [file],
      }),
    );
    expect(turn.action).toBe('plan');
    expect(turn.companyPatch).toMatchObject({ cashOnHand: 2.3e9, monthlyFixedCost: 420e6 });
    expect(turn.plan?.bottleneck).toContain('7,5%');
    const onTime = turn.plan?.functions
      .flatMap((fn) => fn.targets)
      .find((target) => /đúng hẹn/i.test(target.title));
    expect(onTime).toMatchObject({ from: 92.5, source: 'file' });
    expect(turn.text).toContain('tiền mặt 2,3 tỷ');
    expect(turn.changeNote).toMatch(/^Đổi /);
    expect(turn.changeNote).not.toBe('Lập lại kế hoạch');
  });

  it('never reads a revised target as last year revenue', async () => {
    const plan = ceoTestPlanDoc(ceoTestCompany(), 'draft');
    const turn = await advisor.reply(ceoTestInput('Tăng doanh thu lên 23 tỷ', { plan }));
    expect(turn.action).toBe('revise_plan');
    expect(turn.companyPatch?.revenueLastYear).toBeUndefined();
  });

  it('revises the plan target when the owner states a new number', async () => {
    const plan = ceoTestPlanDoc(ceoTestCompany(), 'draft');
    const turn = await advisor.reply(ceoTestInput('Tăng doanh thu lên 25 tỷ', { plan }));
    expect(turn.action).toBe('revise_plan');
    expect(turn.changeNote).toMatch(/→ 25 tỷ$/);
    const sales = turn.plan?.functions.find((fn) => fn.key === 'sales');
    expect(sales?.targets[0]).toMatchObject({ to: 25, source: 'owner' });
    expect(sales?.targets[0].milestones.slice(-1)[0]?.value).toBe(25);

    const unclear = await advisor.reply(ceoTestInput('Sửa kế hoạch giúp em', { plan }));
    expect(unclear.action).toBe('none');
  });

  it('needs a locked plan before weekly tasks', async () => {
    const draft = ceoTestPlanDoc(ceoTestCompany(), 'draft');
    expect(await advisor.reply(ceoTestInput('Việc tuần này', { plan: draft }))).toMatchObject({
      action: 'none',
    });
    const locked = ceoTestPlanDoc(ceoTestCompany(), 'locked');
    const turn = await advisor.reply(ceoTestInput('Việc tuần này là gì?', { plan: locked }));
    expect(turn.action).toBe('weekly');
    expect(ceoWeeklyDraftSchema.safeParse(turn.weekly).success).toBe(true);
  });

  it('answers lean questions with the overloaded role and no hiring', async () => {
    const turn = await advisor.reply(ceoTestInput('Bộ máy có thừa người không?'));
    expect(turn.action).toBe('lean');
    expect(turn.text).toMatch(/^Chưa cần tuyển thêm: Kế toán/);
    expect(turn.text).toContain('4 việc đang có 2 vai cùng làm, phí 30 giờ/tuần');
    expect(turn.text).toContain('nặng nhất “Theo dõi công nợ khách hàng”');
  });

  it('records stated numbers and gives a number-first insight on a general message', async () => {
    const turn = await advisor.reply(ceoTestInput('Công ty em có 50 người, tiền mặt 1 tỷ'));
    expect(turn).toMatchObject({
      action: 'none',
      companyPatch: { headcount: 50, cashOnHand: 1e9 },
    });
    expect(turn.text).toContain('Em đã ghi nhận: tiền mặt 1 tỷ, 50 người.');
    expect(turn.text).toContain('dưới mức an toàn 3 tháng');
    expect(turn.quickReplies?.[0]).toBe('Lập kế hoạch năm 2027');
  });

  it('routes free-text late-orders + cash questions to a tailored answer even when a plan is locked', async () => {
    const plan = ceoTestPlanDoc(ceoTestCompany(), 'locked');
    const turn = await advisor.reply(
      ceoTestInput('giao trễ đơn, tiền mặt còn ít. Nên làm gì trước?', { plan }),
    );
    expect(turn.action).toBe('none');
    expect(turn.text).toMatch(/giao trễ|trễ đơn/i);
    expect(turn.text).not.toContain('muốn đổi mục tiêu');
    expect(turn.text).not.toMatch(/\bin lại\b/i);
  });
});

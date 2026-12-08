import { foldVietnamese } from 'librechat-data-provider';
import type { CeoCompany, CeoMessage } from 'librechat-data-provider';
import { CEO_TEST_NOW, ceoTestCompany, ceoTestInput, ceoTestPlanDoc } from '../fixtures.helper';
import { buildPlanDraft, ceoDefaultRoles } from '../advisor/templates';
import { createDemoAdvisor } from '../advisor/demo';
import { assignPlanIds } from '../content';
import { computeRcf } from '../math';
import { routeConsultingSkill } from '../skills';

const advisor = createDemoAdvisor();

function vicCompany(overrides: Partial<CeoCompany> = {}): CeoCompany {
  return ceoTestCompany('services', {
    name: 'Công ty TNHH Vận tải Container Quốc tế VIC',
    region: 'Hải Phòng',
    headcount: 32,
    revenueLastYear: 46e9,
    cashOnHand: 3.2e9,
    monthlyFixedCost: 680e6,
    customIndustry: 'Vận tải/kho vận/Logistics',
    description:
      '14 đầu kéo, forwarder trả chậm 60-75 ngày, xe về rỗng 40%, đối thủ Vận tải Hải Cường & Donasco',
    roles: ceoDefaultRoles('services', 32, 'logistics'),
    ...overrides,
  });
}

const VIC_PLAN = () =>
  assignPlanIds(
    buildPlanDraft(vicCompany(), {
      year: 2027,
      revenueBase: 46e9,
      revenueSource: 'owner',
      extraText: 'Vận tải container Hải Phòng',
    }),
  );

function turnHistory(text: string, turn: Awaited<ReturnType<typeof advisor.reply>>): CeoMessage[] {
  return [
    { id: 'u1', role: 'owner', text, fileIds: [], createdAt: CEO_TEST_NOW.toISOString() },
    {
      id: 'a1',
      role: 'advisor',
      text: turn.text,
      fileIds: [],
      quickReplies: turn.quickReplies,
      insight: turn.insight,
      createdAt: CEO_TEST_NOW.toISOString(),
    },
  ];
}

describe('CEO OS v2.0 remediation: logistics domain (VIC)', () => {
  it('builds a plan with no education vocabulary and all 5 SBSC layers', () => {
    const plan = VIC_PLAN();
    const blob = foldVietnamese(JSON.stringify(plan));
    for (const word of ['hoc vien', 'giang vien', 'khoa hoc', 'lop hoc']) {
      expect(blob.split(word).length - 1).toBe(0);
    }
    const layers = new Set(
      plan.functions.flatMap((fn) => fn.targets.map((t) => t.sbscLayer).filter(Boolean)),
    );
    expect(layers.size).toBe(5);
    expect(plan.roles.reduce((sum, role) => sum + role.headcount, 0)).toBe(32);
  });

  it('names the owner competitors in the market block', () => {
    const blob = JSON.stringify(VIC_PLAN().strategyBlocks?.market);
    expect(blob).toContain('Hải Cường');
    expect(blob).toContain('Donasco');
  });

  it('does not mutate gross margin when the owner narrates a debt', async () => {
    const plan = ceoTestPlanDoc(vicCompany(), 'draft');
    const before = JSON.stringify(plan.content.functions);
    const text =
      'Forwarder đang nợ 640 triệu quá hạn, em giảm 8% giá cho họ được không? Soạn Zalo nhắc nợ';
    const turn = await advisor.reply(ceoTestInput(text, { company: vicCompany(), plan }));
    expect(turn.action).toBe('none');
    expect(turn.plan).toBeUndefined();
    expect(JSON.stringify(plan.content.functions)).toBe(before);
    expect(turn.text + JSON.stringify(turn.insight)).toContain('640 triệu');
    expect(turn.text).not.toContain('mua nguyên liệu');
  });

  it('routes a competitor price cut to market-scan with numbers', async () => {
    const plan = ceoTestPlanDoc(vicCompany(), 'draft');
    const turn = await advisor.reply(
      ceoTestInput(
        'Đối thủ Vận tải Hải Cường vừa giảm giá 8% cho khách của mình, phản ứng thế nào?',
        {
          company: vicCompany(),
          plan,
        },
      ),
    );
    expect(turn.insight?.skill).toBe('market-scan');
    expect(turn.text).toMatch(/Hải Cường/);
    expect(turn.text).toMatch(/biên lãi gộp/i);
  });

  it('revising revenue to 60 tỷ syncs sourceNote and market SOM', async () => {
    const plan = ceoTestPlanDoc(vicCompany(), 'draft');
    const turn = await advisor.reply(
      ceoTestInput('Tăng doanh thu lên 60 tỷ', { company: vicCompany(), plan }),
    );
    expect(turn.action).toBe('revise_plan');
    const sales = turn.plan?.functions.find((fn) => fn.key === 'sales')?.targets[0];
    expect(sales?.to).toBe(60);
    expect(sales?.sourceNote).toMatch(/\+30%/);
    expect(sales?.sourceNote).toMatch(/46 tỷ/);
    const som = turn.plan?.strategyBlocks?.market?.tiers?.find((row) => row.key === 'som');
    expect(som?.valueVnd).toBe(60_000_000_000);
  });
});

describe('CEO OS v2.0 remediation: grill topic switch & CAPEX', () => {
  it('resets to branch 1 on a new investment question and uses the 1,35x vehicle class', async () => {
    const company = vicCompany();
    const first = await advisor.reply(
      ceoTestInput('Hỏi kỹ giúp: có nên chi 500 triệu mở thêm kho bãi không?', {
        company,
        skillMode: 'grill-me',
      }),
    );
    const history = turnHistory('kho', first);
    const turn = await advisor.reply(
      ceoTestInput('Em định chi 1,8 tỷ mua thêm 3 đầu kéo cũ, có nên không?', {
        company,
        history,
      }),
    );
    expect(turn.insight?.grill?.branch).toBe(1);
    expect(turn.insight?.metrics?.some((m) => m.value.includes('2,43 tỷ'))).toBe(true);
    expect(
      computeRcf({ baseCost: 1800, category: 'vehicle_fleet' }).forecast.p80RequiredCapital,
    ).toBe(2430);
  });

  it('exits the grill for an urgent debt request in auto mode', async () => {
    const company = vicCompany();
    const first = await advisor.reply(
      ceoTestInput('Hỏi kỹ giúp: có nên chi 1,8 tỷ mua thêm 3 đầu kéo cũ không?', {
        company,
        skillMode: 'grill-me',
      }),
    );
    const turn = await advisor.reply(
      ceoTestInput('Khách nợ 640 triệu quá hạn, soạn Zalo nhắc nợ giúp em', {
        company,
        history: turnHistory('x', first),
      }),
    );
    expect(turn.insight?.kind).not.toBe('grill');
  });

  it('shows the topic in the verdict and applies it to the plan title', async () => {
    const company = vicCompany();
    const topic = 'Em định chi 1,8 tỷ mua thêm 3 đầu kéo cũ, có nên không?';
    let history: CeoMessage[] = [];
    let last = await advisor.reply(ceoTestInput(topic, { company, skillMode: 'grill-me' }));
    history = turnHistory(topic, last);
    for (const answer of [
      'Chịu lỗ tối đa 300 triệu',
      'Xử lý 40% chiều xe về rỗng trước khi mua xe',
      'Đã có người phụ trách rõ ràng, cam kết kết quả tuần',
      'Thuê xe ngoài chạy ghép chuyến cao điểm',
    ]) {
      last = await advisor.reply(ceoTestInput(answer, { company, history }));
      history = [...history, ...turnHistory(answer, last)];
    }
    expect(last.insight?.badge).toBe('Đề xuất sau 4 câu hỏi');
    const applyPrompt = last.insight?.grill?.applyPrompt ?? '';
    expect(applyPrompt).toContain('1,8 tỷ');
    const applied = await advisor.reply(
      ceoTestInput(applyPrompt, { company, plan: ceoTestPlanDoc(company, 'draft'), history }),
    );
    const titles = applied.plan?.functions.flatMap((fn) => fn.targets.map((t) => t.title)) ?? [];
    expect(titles.some((t) => /Thử nghiệm 2 tuần trước khi chi 1,8 tỷ/.test(t))).toBe(true);
  });
});

describe('router keywords for free-text owner phrasing', () => {
  it.each([
    ['Em định mua thêm 4 đầu kéo, tổng khoảng 3,6 tỷ, anh thấy có nên không?'],
    ['Thị trường vận tải container Hải Phòng đang thế nào?'],
    ['Soạn giúp em tin nhắn Zalo nhắc forwarder trả nợ.'],
    ['Tóm tắt quyết định quan trọng nhất tuần này.'],
  ])('routes "%s" to a consulting skill', (text) => {
    expect(routeConsultingSkill({ text }).matchedSkill).not.toBeNull();
  });
});

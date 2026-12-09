import * as XLSX from 'xlsx';
import { z } from 'zod';
import { aop, foldVietnamese } from 'librechat-data-provider';
import type { CeoCompany } from 'librechat-data-provider';
import { assertSafeZipSize } from '../../files/documents/zipSafety';
import { domainToArchetype, resolveDomainProfile } from '../advisor/domain';

export interface AopDataBatch {
  id: string;
  sourceName: string;
  importedAt: string;
  rowCount: number;
  kind: 'eight_numbers' | 'tabular';
}

export interface EightNumbersInput {
  name: string;
  archetype: aop.ArchetypeId;
  revenueLastYear: number;
  grossMarginRatio: number;
  monthlyFixedCost: number;
  cashOnHand: number;
  workingCapitalBalance: number;
  headcount: number;
  annualVolume: number;
}

const eightNumbersInputSchema: z.ZodType<EightNumbersInput, z.ZodTypeDef, unknown> = z.object({
  name: z.string().trim().min(1).max(160),
  archetype: aop.Archetype,
  revenueLastYear: z.number().positive().max(1e16),
  grossMarginRatio: z.number().min(0.02).max(0.95),
  monthlyFixedCost: z.number().min(0).max(1e15),
  cashOnHand: z.number().min(0).max(1e16),
  workingCapitalBalance: z.number().min(0).max(1e16).default(0),
  headcount: z.number().int().min(0).max(100000),
  annualVolume: z.number().int().min(1).max(1e12).default(10000),
});

function buildAgencyStarter(name: string): aop.CompanyT {
  const adapter = aop.getAdapter('project_agency');
  return aop.Company.parse({
    id: 'agency-starter',
    name,
    archetype: 'project_agency',
    asOf: '2026-12-09',
    isDemo: true,
    fiscalYear: 2027,
    items: [
      {
        id: 'P01',
        name: 'Gói triển khai hệ thống chuẩn',
        group: 'Hợp đồng triển khai',
        unitLabel: adapter.vocabulary.outputUnit,
        isNew: false,
        base: { volume: 18, listPrice: 1500000000, discountRate: 0.04, channelFeeRate: 0, netPrice: 1440000000, unitCost: 920000000 },
        plan: { volume: 22, listPrice: 1550000000, discountRate: 0.0387, channelFeeRate: 0, netPrice: 1490000000, unitCost: 940000000 },
        seasonShare: [0.22, 0.25, 0.26, 0.27],
      },
      {
        id: 'P02',
        name: 'Hợp đồng bảo trì và vận hành năm',
        group: 'Dịch vụ định kỳ',
        unitLabel: adapter.vocabulary.outputUnit,
        isNew: false,
        base: { volume: 14, listPrice: 600000000, discountRate: 0.03, channelFeeRate: 0, netPrice: 582000000, unitCost: 340000000 },
        plan: { volume: 18, listPrice: 620000000, discountRate: 0.0323, channelFeeRate: 0, netPrice: 600000000, unitCost: 345000000 },
        seasonShare: [0.25, 0.25, 0.25, 0.25],
      },
      {
        id: 'P03',
        name: 'Gói tư vấn dữ liệu chuyên sâu',
        group: 'Dịch vụ mới',
        unitLabel: adapter.vocabulary.outputUnit,
        isNew: true,
        base: { volume: 0, listPrice: 900000000, discountRate: 0, channelFeeRate: 0, netPrice: 900000000, unitCost: 510000000 },
        plan: { volume: 8, listPrice: 900000000, discountRate: 0, channelFeeRate: 0, netPrice: 900000000, unitCost: 510000000 },
        seasonShare: [0.15, 0.25, 0.3, 0.3],
      },
    ],
    market: {
      icp: [{ id: 'icp1', name: 'Doanh nghiệp cỡ vừa cần chuẩn hóa vận hành', size: 320, fit: 0.78 }],
      antiPersona: [{ id: 'ap1', name: 'Dự án nhỏ yêu cầu sửa không giới hạn', reason: 'Trượt phạm vi vượt biên lợi nhuận' }],
      offer: [{ id: 'of1', name: 'Triển khai trọn gói kèm bảo trì', itemIds: ['P01', 'P02'] }],
      funnel: [
        { stage: 'Hồ sơ đề xuất', count: 64, conv: 0.5 },
        { stage: 'Thuyết trình giải pháp', count: 32, conv: 0.65 },
        { stage: 'Ký hợp đồng', count: 21, conv: 0.8 },
      ],
      retention: { periodMonths: 12, rate: 0.78 },
    },
    capacity: {
      resourceName: adapter.capacityTemplate.resourceName,
      unitLabel: adapter.capacityTemplate.unitLabel,
      ceilingPerPeriod: 3600,
      usagePerUnit: { P01: 820, P02: 320, P03: 540 },
      expandOptions: [{ id: 'team2', name: 'Tuyển thêm tổ chuyên gia triển khai', addCeiling: 640, capex: 600000000, leadMonths: 2 }],
    },
    assumptions: [
      { id: 'price_delta', label: 'Chênh đơn giá hợp đồng', unit: 'ratio', value: 0, min: -0.2, max: 0.3, source: 'preset' },
      { id: 'existing_growth_delta', label: 'Tăng trưởng hợp đồng hiện hữu', unit: 'ratio', value: 0, min: -0.3, max: 0.5, source: 'preset' },
      { id: 'ms.scopeChange', label: 'Phụ lục mở rộng phạm vi', unit: 'dong', value: 1800000000, min: -5000000000, max: 10000000000, source: 'preset' },
      { id: 'ms.milestoneShift', label: 'Dịch chuyển mốc nghiệm thu', unit: 'dong', value: -600000000, min: -5000000000, max: 5000000000, source: 'preset' },
      { id: 'ms.billableExtra', label: 'Giờ tính phí tăng thêm', unit: 'dong', value: 900000000, min: -2000000000, max: 6000000000, source: 'preset' },
      { id: 'dso_days', label: 'Số ngày chờ nghiệm thu thanh toán', unit: 'ngày', value: 45, min: 10, max: 120, source: 'preset' },
      { id: 'dso_days_current', label: 'Số ngày chờ thanh toán hiện tại', unit: 'ngày', value: 58, min: 10, max: 120, source: 'preset' },
      { id: 'project.scopeCreepPct', label: 'Tỷ lệ trượt phạm vi chưa thu phí', unit: 'ratio', value: 0.075, min: 0, max: 0.4, source: 'preset' },
      { id: 'top_client_revenue', label: 'Doanh thu khách lớn nhất', unit: 'dong', value: 9500000000, min: 0, max: 90000000000, source: 'preset' },
      { id: 'tax_rate', label: 'Thuế thu nhập', unit: 'ratio', value: 0.2, min: 0, max: 0.4, source: 'preset' },
      { id: 'interest_rate', label: 'Lãi vay', unit: 'ratio', value: 0.08, min: 0, max: 0.3, source: 'preset' },
      { id: 'debt_balance', label: 'Dư nợ vay', unit: 'dong', value: 3000000000, min: 0, max: 50000000000, source: 'preset' },
      { id: 'depreciation_annual', label: 'Khấu hao năm', unit: 'dong', value: 450000000, min: 0, max: 10000000000, source: 'preset' },
      { id: 'opening_cash', label: 'Tiền mặt đầu năm', unit: 'dong', value: 12500000000, min: 0, max: 100000000000, source: 'preset' },
      { id: 'expand.team2', label: 'Tháng mở thêm tổ triển khai', unit: 'tháng', value: 0, min: 0, max: 12, source: 'preset' },
    ],
    derived: [
      { id: 'conc.topClient', label: 'Một khách trên doanh thu', unit: 'ratio', op: 'ratio', args: ['top_client_revenue', 'pl.revenue'] },
    ],
    scenarios: [
      { id: 'conservative', label: 'Thận trọng', overrides: { existing_growth_delta: -0.08, 'project.scopeCreepPct': 0.11 } },
      { id: 'base', label: 'Chuẩn', overrides: {} },
      { id: 'stretch', label: 'Bứt phá', overrides: { existing_growth_delta: 0.12, 'ms.scopeChange': 3200000000 } },
    ],
    riskOpps: [
      { id: 'r1', kind: 'risk', title: 'Khách dời ký nghiệm thu sang quý sau', probability: 0.35, effect: { nodeId: 'dso_days', delta: 14, mode: 'add' }, on: false, owner: 'Điều phối' },
      { id: 'o1', kind: 'opportunity', title: 'Chốt thêm phụ lục mở rộng giai đoạn 2', probability: 0.4, effect: { nodeId: 'ms.scopeChange', delta: 1500000000, mode: 'add' }, on: false, owner: 'Bán hàng' },
    ],
    thresholds: adapter.defaultThresholds,
    sixP: [
      { id: 'p1', p: 'process', lesson: 'Sửa yêu cầu miệng làm đội dự án mất 12% giờ', action: 'Khóa biên bản phạm vi trước mỗi mốc nghiệm thu', nodeId: 'project.scopeCreepPct' },
    ],
    calendar: [
      { id: 'c1', dept: 'Bán hàng', label: 'Đấu thầu gói chuyển đổi đầu năm', startMonth: 1, endMonth: 4, owner: 'Giám đốc kinh doanh', nodeIds: ['existing_growth_delta'] },
      { id: 'c2', dept: 'Thực hiện dự án', label: 'Nghiệm thu cuốn chiếu theo tháng', startMonth: 1, endMonth: 12, owner: 'Giám đốc dự án', nodeIds: ['dso_days'] },
    ],
    budget: [
      { id: 'b1', label: 'Đấu thầu và hội thảo khách hàng', dept: 'Bán hàng', isCapex: false, amount: 1800000000, startMonth: 1, endMonth: 12 },
      { id: 'b2', label: 'Văn phòng và công cụ quản lý dự án', dept: 'Điều phối', isCapex: false, amount: 2400000000, startMonth: 1, endMonth: 12 },
    ],
    staff: [
      { id: 's1', name: 'Thực hiện dự án', costBucket: 'in_unit_cost', headcountBase: 24, headcountPlan: 26, hireMonth: 3, monthlyCostPerHead: 28000000 },
      { id: 's2', name: 'Bán hàng và Điều phối', costBucket: 'opex', headcountBase: 8, headcountPlan: 9, hireMonth: 4, monthlyCostPerHead: 24000000 },
    ],
    actuals: [],
    memory: { overrides: [], decisions: [], notes: [], tasks: [] },
  });
}

function buildSaasStarter(name: string): aop.CompanyT {
  const adapter = aop.getAdapter('saas');
  return aop.Company.parse({
    id: 'saas-starter',
    name,
    archetype: 'saas',
    asOf: '2026-12-09',
    isDemo: true,
    fiscalYear: 2027,
    items: [
      {
        id: 'S01',
        name: 'Gói Chuyên nghiệp trả theo tháng',
        group: 'Thuê bao vừa và nhỏ',
        unitLabel: adapter.vocabulary.outputUnit,
        isNew: false,
        base: { volume: 620, listPrice: 36000000, discountRate: 0.05, channelFeeRate: 0, netPrice: 34200000, unitCost: 6800000 },
        plan: { volume: 780, listPrice: 38000000, discountRate: 0.05, channelFeeRate: 0, netPrice: 36100000, unitCost: 6900000 },
        seasonShare: [0.23, 0.24, 0.26, 0.27],
      },
      {
        id: 'S02',
        name: 'Gói Doanh nghiệp trả trước cả năm',
        group: 'Thuê bao doanh nghiệp',
        unitLabel: adapter.vocabulary.outputUnit,
        isNew: false,
        base: { volume: 110, listPrice: 144000000, discountRate: 0.08, channelFeeRate: 0, netPrice: 132480000, unitCost: 24000000 },
        plan: { volume: 148, listPrice: 150000000, discountRate: 0.08, channelFeeRate: 0, netPrice: 138000000, unitCost: 24500000 },
        seasonShare: [0.22, 0.25, 0.25, 0.28],
        billing: { mode: 'upfront', serviceMonths: 12 },
        costFollowsRevenue: true,
      },
      {
        id: 'S03',
        name: 'Gói Trợ lý tự động tích hợp thêm',
        group: 'Tiện ích mở rộng mới',
        unitLabel: adapter.vocabulary.outputUnit,
        isNew: true,
        base: { volume: 0, listPrice: 48000000, discountRate: 0, channelFeeRate: 0, netPrice: 48000000, unitCost: 14000000 },
        plan: { volume: 120, listPrice: 48000000, discountRate: 0, channelFeeRate: 0, netPrice: 48000000, unitCost: 14000000 },
        seasonShare: [0.15, 0.25, 0.3, 0.3],
      },
    ],
    market: {
      icp: [{ id: 'icp1', name: 'Công ty 30 đến 300 nhân sự cần quản trị tập trung', size: 2400, fit: 0.81 }],
      antiPersona: [{ id: 'ap1', name: 'Tài khoản cá nhân dùng ngắn hạn 1 tháng', reason: 'Tỷ lệ rời bỏ cao, tốn chi phí hỗ trợ' }],
      offer: [{ id: 'of1', name: 'Gói năm tặng kèm thiết lập dữ liệu ban đầu', itemIds: ['S02', 'S03'] }],
      funnel: [
        { stage: 'Đăng ký dùng thử', count: 1800, conv: 0.28 },
        { stage: 'Kích hoạt dữ liệu thật', count: 504, conv: 0.52 },
        { stage: 'Chuyển sang trả phí', count: 262, conv: 0.85 },
      ],
      retention: { periodMonths: 12, rate: 0.88 },
    },
    capacity: {
      resourceName: adapter.capacityTemplate.resourceName,
      unitLabel: adapter.capacityTemplate.unitLabel,
      ceilingPerPeriod: 520,
      usagePerUnit: { S01: 2, S02: 8, S03: 6 },
      expandOptions: [{ id: 'cluster2', name: 'Nâng cụm máy chủ suy luận', addCeiling: 180, capex: 900000000, leadMonths: 1 }],
    },
    assumptions: [
      { id: 'price_delta', label: 'Chênh giá gói thuê bao', unit: 'ratio', value: 0, min: -0.2, max: 0.3, source: 'preset' },
      { id: 'existing_growth_delta', label: 'Tăng trưởng thuê bao hiện hữu', unit: 'ratio', value: 0, min: -0.3, max: 0.5, source: 'preset' },
      { id: 'retention.monthlyChurn', label: 'Tỷ lệ rời bỏ hằng tháng', unit: 'ratio', value: 0.022, min: 0, max: 0.15, source: 'preset' },
      { id: 'unit.cacPaybackMonths', label: 'Số tháng hoàn vốn chi phí mua khách', unit: 'tháng', value: 11, min: 1, max: 36, source: 'preset' },
      { id: 'unit.nrr', label: 'Tỷ lệ giữ doanh thu ròng sau mở rộng', unit: 'ratio', value: 1.06, min: 0.5, max: 1.6, source: 'preset' },
      { id: 'tax_rate', label: 'Thuế thu nhập', unit: 'ratio', value: 0.2, min: 0, max: 0.4, source: 'preset' },
      { id: 'interest_rate', label: 'Lãi vay', unit: 'ratio', value: 0.08, min: 0, max: 0.3, source: 'preset' },
      { id: 'debt_balance', label: 'Dư nợ vay', unit: 'dong', value: 0, min: 0, max: 50000000000, source: 'preset' },
      { id: 'depreciation_annual', label: 'Khấu hao hạ tầng', unit: 'dong', value: 600000000, min: 0, max: 10000000000, source: 'preset' },
      { id: 'opening_cash', label: 'Tiền mặt đầu năm', unit: 'dong', value: 24000000000, min: 0, max: 200000000000, source: 'preset' },
      { id: 'expand.cluster2', label: 'Tháng nâng cụm máy chủ', unit: 'tháng', value: 0, min: 0, max: 12, source: 'preset' },
    ],
    derived: [],
    scenarios: [
      { id: 'conservative', label: 'Thận trọng', overrides: { existing_growth_delta: -0.08, 'retention.monthlyChurn': 0.032 } },
      { id: 'base', label: 'Chuẩn', overrides: {} },
      { id: 'stretch', label: 'Bứt phá', overrides: { existing_growth_delta: 0.14, 'unit.nrr': 1.12 } },
    ],
    riskOpps: [
      { id: 'r1', kind: 'risk', title: 'Rời bỏ hằng tháng tăng thêm 1 điểm phần trăm', probability: 0.3, effect: { nodeId: 'retention.monthlyChurn', delta: 0.01, mode: 'add' }, on: false, owner: 'Thành công khách hàng' },
      { id: 'o1', kind: 'opportunity', title: 'Bán kèm gói tự động hóa tăng 25% nhu cầu S03', probability: 0.4, effect: { nodeId: 'item.s03.demand', delta: 0.25, mode: 'mul' }, on: false, owner: 'Bán hàng' },
    ],
    thresholds: adapter.defaultThresholds,
    sixP: [
      { id: 'p1', p: 'product', lesson: 'Khách kích hoạt dữ liệu thật trong 48 giờ giữ chân cao gấp đôi', action: 'Tự động hóa bước nạp bảng tính ban đầu', nodeId: 'retention.monthlyChurn' },
    ],
    calendar: [
      { id: 'c1', dept: 'Sản phẩm', label: 'Phát hành gói trợ lý tự động', startMonth: 2, endMonth: 4, owner: 'Giám đốc sản phẩm', nodeIds: ['unit.nrr'] },
      { id: 'c2', dept: 'Thành công khách hàng', label: 'Chiến dịch chuyển gói tháng lên gói năm', startMonth: 5, endMonth: 10, owner: 'Trưởng CSKH', nodeIds: ['retention.monthlyChurn'] },
    ],
    budget: [
      { id: 'b1', label: 'Quảng cáo tìm khách doanh nghiệp', dept: 'Bán hàng', isCapex: false, amount: 4800000000, startMonth: 1, endMonth: 12 },
      { id: 'b2', label: 'Bảo mật, bản quyền và vận hành chung', dept: 'Kỹ thuật', isCapex: false, amount: 3200000000, startMonth: 1, endMonth: 12 },
    ],
    staff: [
      { id: 's1', name: 'Kỹ thuật và Sản phẩm', costBucket: 'opex', headcountBase: 16, headcountPlan: 18, hireMonth: 3, monthlyCostPerHead: 38000000 },
      { id: 's2', name: 'Bán hàng và Thành công khách hàng', costBucket: 'opex', headcountBase: 12, headcountPlan: 14, hireMonth: 4, monthlyCostPerHead: 25000000 },
    ],
    actuals: [],
    memory: { overrides: [], decisions: [], notes: [], tasks: [] },
  });
}

export function buildStarterCompany(archetype: aop.ArchetypeId, customName?: string): aop.CompanyT {
  let base: aop.CompanyT;
  if (archetype === 'manufacturing_b2b') {
    base = aop.buildPreset('phu-an');
  } else if (archetype === 'service_education') {
    base = aop.buildPreset('english-center');
  } else if (archetype === 'trade_retail') {
    base = aop.buildPreset('retail-chain');
  } else if (archetype === 'project_agency') {
    base = buildAgencyStarter(customName ?? 'Công ty Tư vấn & Triển khai');
  } else {
    base = buildSaasStarter(customName ?? 'Nền tảng Phần mềm B2B');
  }
  return customName ? { ...base, name: customName } : base;
}

export function inferCompanyArchetype(host: Pick<CeoCompany, 'name' | 'industry' | 'description' | 'customIndustry'>): aop.ArchetypeId {
  const folded = foldVietnamese(`${host.name} ${host.customIndustry ?? ''} ${host.description ?? ''}`);
  if (/\b(saas|thue bao|subscription|mrr|nen tang phan mem)\b/.test(folded)) {
    return 'saas';
  }
  const domain = resolveDomainProfile(host);
  return domainToArchetype(domain.key);
}

export function hydrateAopFromHostCompany(host: CeoCompany): aop.CompanyT {
  const archetype = inferCompanyArchetype(host);
  const starter = buildStarterCompany(archetype, host.name);
  if (host.revenueLastYear <= 0 || foldVietnamese(starter.name) === foldVietnamese(host.name)) {
    return { ...starter, id: host.id, name: host.name };
  }
  return applyEightNumbersToCompany(
    { ...starter, id: host.id },
    {
      name: host.name,
      archetype,
      revenueLastYear: host.revenueLastYear,
      grossMarginRatio: 0.24,
      monthlyFixedCost:
        host.monthlyFixedCost > 0
          ? host.monthlyFixedCost
          : Math.round((host.revenueLastYear * 0.12) / 12),
      cashOnHand:
        host.cashOnHand > 0 ? host.cashOnHand : Math.round(host.revenueLastYear * 0.15),
      workingCapitalBalance: Math.round(host.revenueLastYear * 0.1),
      headcount: host.headcount > 0 ? host.headcount : 30,
      annualVolume: 10000,
    },
  );
}

export function applyEightNumbersToCompany(
  template: aop.CompanyT,
  input: EightNumbersInput,
  batchId?: string,
): aop.CompanyT {
  const starter = buildStarterCompany(input.archetype, input.name);
  const baseRevCurrent = starter.items.reduce((s, it) => s + it.base.volume * it.base.netPrice, 0);
  const scale = baseRevCurrent > 0 ? input.revenueLastYear / baseRevCurrent : 1;
  const gm = Math.min(0.85, Math.max(0.05, input.grossMarginRatio));

  const items = starter.items.map((it) => {
    const bVol = Math.max(1, Math.round(it.base.volume * scale));
    const pVol = it.plan.volume === 0 ? 0 : Math.max(1, Math.round(it.plan.volume * scale));
    const bCost = Math.max(1, Math.round(it.base.netPrice * (1 - gm)));
    const pCost = Math.max(1, Math.round(it.plan.netPrice * (1 - gm)));
    return {
      ...it,
      source: 'import' as const,
      ...(batchId ? { batchId } : {}),
      base: { ...it.base, volume: it.base.volume === 0 ? 0 : bVol, unitCost: bCost },
      plan: { ...it.plan, volume: pVol, unitCost: pCost },
      ...(it.volumeDriver
        ? { volumeDriver: { ...it.volumeDriver, perUnit: it.volumeDriver.perUnit * scale } }
        : {}),
    };
  });

  const targetAnnualOpex = Math.max(1, Math.round(input.monthlyFixedCost * 12));
  const curBudgetOpex = starter.budget.filter((b) => !b.isCapex).reduce((s, b) => s + b.amount, 0);
  const opexScale = curBudgetOpex > 0 ? (targetAnnualOpex * aop.OPEX_BUDGET_SHARE) / curBudgetOpex : 1;
  const budget = starter.budget.map((b) =>
    b.isCapex
      ? { ...b, amount: Math.round(b.amount * scale) }
      : { ...b, amount: Math.max(1, Math.round(b.amount * opexScale)) },
  );

  let staff: aop.CompanyT['staff'];
  if (input.headcount <= 0) {
    staff = starter.staff.map((d) => ({
      ...d,
      headcountBase: 0,
      headcountPlan: 0,
    }));
  } else {
    const curHeads = starter.staff.reduce((s, d) => s + d.headcountPlan, 0);
    let remaining = Math.round(input.headcount);
    staff = starter.staff.map((d, idx) => {
      const isLast = idx === starter.staff.length - 1;
      const share = isLast
        ? Math.max(0, remaining)
        : Math.min(
            remaining,
            Math.max(0, Math.round((d.headcountPlan / Math.max(1, curHeads)) * input.headcount)),
          );
      remaining -= share;
      return {
        ...d,
        headcountBase: share,
        headcountPlan: share,
      };
    });
  }

  const assumptions = starter.assumptions.map((a) => {
    if (a.id === 'opening_cash') {
      const val = Math.max(0, Math.round(input.cashOnHand));
      return {
        ...a,
        value: val,
        max: Math.max(a.max, val * 4),
        source: 'import' as const,
        ...(batchId ? { batchId } : {}),
      };
    }
    if (a.id === 'top_client_revenue') {
      const val = Math.round(input.revenueLastYear * 0.18);
      return {
        ...a,
        value: val,
        max: Math.max(a.max, val * 5),
        source: 'import' as const,
        ...(batchId ? { batchId } : {}),
      };
    }
    return a;
  });

  return aop.Company.parse({
    ...starter,
    id: template.id,
    name: input.name.trim(),
    archetype: input.archetype,
    isDemo: false,
    items,
    capacity: {
      ...starter.capacity,
      ceilingPerPeriod: Math.max(10, Math.round(starter.capacity.ceilingPerPeriod * scale)),
    },
    budget,
    staff,
    assumptions,
  });
}

export interface FirstFiveMinuteInsight {
  runwayMonths: number;
  runwayFormatted: string;
  headline: string;
  topRiskTitle: string;
  nextQuestion: string;
}

export function buildFirstInsight(company: aop.CompanyT, evaluated: aop.CompanyResult): FirstFiveMinuteInsight {
  const runway = evaluated.get('cash.minRunwayMonths');
  const runwayFormatted = aop.fmtMonths(runway, 1);
  const risks = aop.riskImpacts(company).filter((r) => r.kind === 'risk').sort((a, b) => a.netImpact - b.netImpact);
  const worst = risks[0];
  const topRiskTitle = worst ? worst.title : 'Biến động dòng tiền mùa thấp điểm';
  const breached = company.thresholds.find((t) => evaluated.get(`thr.${t.id}.ok`) !== 1);
  const headline = `Với số anh/chị nhập, tiền mặt đủ chi thấp nhất là ${runwayFormatted}, rủi ro lớn nhất cần canh là "${topRiskTitle}".`;
  const nextQuestion = breached
    ? `Cần điều chỉnh đòn bẩy nào trước để đưa ngưỡng "${breached.label}" về vùng an toàn?`
    : `Nếu "${topRiskTitle}" xảy ra trong quý tới, anh/chị muốn kích hoạt phương án bảo vệ tiền mặt nào trước?`;
  return {
    runwayMonths: runway,
    runwayFormatted,
    headline,
    topRiskTitle,
    nextQuestion,
  };
}

export function ingestEightNumbers(
  baseCompany: aop.CompanyT,
  rawInput: unknown,
  now: Date = new Date(),
):
  | {
      ok: true;
      value: {
        company: aop.CompanyT;
        batch: AopDataBatch;
        summary: Record<string, number>;
        firstInsight: FirstFiveMinuteInsight;
        explanations: string[];
      };
    }
  | { ok: false; error: { code: 'CEO_INVALID_EIGHT_NUMBERS'; message: string } } {
  const parsed = eightNumbersInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'CEO_INVALID_EIGHT_NUMBERS',
        message: 'Bộ 8 số cốt lõi chưa hợp lệ hoặc có giá trị âm.',
      },
    };
  }
  const batchId = `bat_${now.valueOf().toString(36)}`;
  const company = applyEightNumbersToCompany(baseCompany, parsed.data, batchId);
  const evaluated = aop.evaluateCompany(company);
  const batch: AopDataBatch = {
    id: batchId,
    sourceName: '8 số cốt lõi',
    importedAt: now.toISOString(),
    rowCount: 8,
    kind: 'eight_numbers',
  };
  return {
    ok: true,
    value: {
      company,
      batch,
      summary: aop.summarize(evaluated),
      firstInsight: buildFirstInsight(company, evaluated),
      explanations: aop.explain(evaluated),
    },
  };
}

export type ParsedTabularRow = aop.TabularAopRow;

export function parseDelimitedAopRows(
  rawText: string,
): { ok: true; rows: ParsedTabularRow[] } | { ok: false; error: string } {
  const res = aop.parseDelimitedAopText(rawText);
  return res.ok ? { ok: true, rows: res.rows } : res;
}

function commitTabularRows(
  baseCompany: aop.CompanyT,
  sourceName: string,
  rows: aop.TabularAopRow[],
  now: Date,
): {
  company: aop.CompanyT;
  batch: AopDataBatch;
  summary: Record<string, number>;
  headlineDelta: aop.NodeDelta[];
} {
  const batchId = `bat_${now.valueOf().toString(36)}`;
  const nextCompany = aop.Company.parse(
    aop.applyTabularItemsToCompany(baseCompany, rows, batchId),
  );
  const before = aop.evaluateCompany(baseCompany);
  const after = aop.evaluateCompany(nextCompany);
  const diff = aop.diffResults(before, after);
  const batch: AopDataBatch = {
    id: batchId,
    sourceName: sourceName.trim() || 'Tệp bảng tính',
    importedAt: now.toISOString(),
    rowCount: rows.length,
    kind: 'tabular',
  };
  return {
    company: nextCompany,
    batch,
    summary: aop.summarize(after),
    headlineDelta: diff.headline,
  };
}

export function ingestTabularDelimited(
  baseCompany: aop.CompanyT,
  sourceName: string,
  rawText: string,
  now: Date = new Date(),
):
  | {
      ok: true;
      value: {
        company: aop.CompanyT;
        batch: AopDataBatch;
        summary: Record<string, number>;
        headlineDelta: aop.NodeDelta[];
      };
    }
  | { ok: false; error: { code: 'CEO_INVALID_TABLE'; message: string } } {
  const parsed = aop.parseDelimitedAopText(rawText);
  if (!parsed.ok) {
    return { ok: false, error: { code: 'CEO_INVALID_TABLE', message: parsed.error } };
  }
  return {
    ok: true,
    value: commitTabularRows(baseCompany, sourceName, parsed.rows, now),
  };
}

/** Đọc tệp Excel (.xlsx / .xls) ở cửa vào trò chuyện: hỗ trợ cả bảng danh mục mặt hàng/MISA lẫn bảng 8 thông tin tổng hợp. */
export function parseIntakeWorkbookBuffer(
  sourceName: string,
  buffer: Buffer,
  wcLabel = 'Công nợ khách chưa thu',
  unitName = 'đơn vị',
): aop.ParsedIntakeSpreadsheetResult {
  if (!buffer || buffer.length < 16) {
    return {
      ok: false,
      error: `Tệp "${sourceName}" đang trống hoặc bị hỏng. Anh/chị hãy chọn tệp Excel hợp lệ.`,
    };
  }
  try {
    assertSafeZipSize(buffer);
    const wb = XLSX.read(buffer, { type: 'buffer' });
    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) {
      return {
        ok: false,
        error: `Tệp "${sourceName}" không có trang tính dữ liệu nào.`,
      };
    }
    const ws = wb.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json<Array<string | number>>(ws, {
      header: 1,
      defval: '',
    });
    return aop.parseIntakeSpreadsheetMatrix(sourceName, matrix, wcLabel, unitName);
  } catch {
    return {
      ok: false,
      error: `Không đọc được cấu trúc tệp Excel "${sourceName}". Vui lòng kiểm tra định dạng .xlsx hoặc .xls.`,
    };
  }
}

/** Nạp trực tiếp tệp Excel (.xlsx / .xls) hoặc bảng xuất MISA nhị phân. */
export function ingestWorkbookBuffer(
  baseCompany: aop.CompanyT,
  sourceName: string,
  buffer: Buffer,
  now: Date = new Date(),
):
  | {
      ok: true;
      value: {
        company: aop.CompanyT;
        batch: AopDataBatch;
        summary: Record<string, number>;
        headlineDelta: aop.NodeDelta[];
      };
    }
  | { ok: false; error: { code: 'CEO_INVALID_TABLE'; message: string } } {
  if (!buffer || buffer.length < 16) {
    return {
      ok: false,
      error: { code: 'CEO_INVALID_TABLE', message: 'Tệp Excel trống hoặc bị hỏng.' },
    };
  }
  try {
    assertSafeZipSize(buffer);
    const wb = XLSX.read(buffer, { type: 'buffer' });
    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) {
      return {
        ok: false,
        error: { code: 'CEO_INVALID_TABLE', message: 'Tệp Excel không có trang tính nào.' },
      };
    }
    const ws = wb.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json<Array<string | number>>(ws, {
      header: 1,
      defval: '',
    });
    const parsed = aop.parseTabularAopMatrix(matrix);
    if (!parsed.ok) {
      return { ok: false, error: { code: 'CEO_INVALID_TABLE', message: parsed.error } };
    }
    return {
      ok: true,
      value: commitTabularRows(baseCompany, sourceName, parsed.rows, now),
    };
  } catch {
    return {
      ok: false,
      error: {
        code: 'CEO_INVALID_TABLE',
        message: 'Không đọc được cấu trúc tệp Excel. Vui lòng kiểm tra định dạng .xlsx / .xls.',
      },
    };
  }
}

const aopOverrideActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('set_override'),
    nodeId: aop.NodeId,
    value: z.number().finite(),
    reason: z.string().max(400).optional(),
    by: z.string().max(80).default('CEO'),
  }),
  z.object({
    action: z.literal('clear_override'),
    nodeId: aop.NodeId,
  }),
  z.object({
    action: z.literal('toggle_risk'),
    riskId: z.string().min(1).max(64),
  }),
  z.object({
    action: z.literal('set_threshold'),
    thresholdId: z.string().min(1).max(32),
    limit: z.number().finite(),
  }),
  z.object({
    action: z.literal('sign_aop'),
    scenarioId: z.enum(aop.SCENARIO_IDS).default('base'),
    signedBy: z.string().max(80).default('CEO'),
  }),
]);

export function applyAopAction(
  company: aop.CompanyT,
  rawAction: unknown,
  now: Date = new Date(),
):
  | { ok: true; value: { company: aop.CompanyT; summary: Record<string, number> } }
  | { ok: false; error: { code: 'CEO_INVALID_ACTION' | 'CEO_NOT_EDITABLE'; message: string } } {
  const parsed = aopOverrideActionSchema.safeParse(rawAction);
  if (!parsed.success) {
    return { ok: false, error: { code: 'CEO_INVALID_ACTION', message: 'Thao tác không hợp lệ.' } };
  }
  const act = parsed.data;
  let nextCompany = company;

  if (act.action === 'set_override') {
    if (!aop.isEditableNodeId(company, act.nodeId)) {
      return {
        ok: false,
        error: {
          code: 'CEO_NOT_EDITABLE',
          message: `Không ghi đè trực tiếp trên nút tổng hợp ${act.nodeId}. Hãy dùng Goal Seek hoặc ghi đè nút đầu vào.`,
        },
      };
    }
    const filtered = company.memory.overrides.filter((o) => o.nodeId !== act.nodeId);
    nextCompany = aop.Company.parse({
      ...company,
      memory: {
        ...company.memory,
        overrides: [
          ...filtered,
          {
            nodeId: act.nodeId,
            value: act.value,
            by: act.by,
            at: now.toISOString(),
            ...(act.reason?.trim() ? { reason: act.reason.trim() } : {}),
          },
        ],
      },
    });
  } else if (act.action === 'clear_override') {
    nextCompany = aop.Company.parse({
      ...company,
      memory: {
        ...company.memory,
        overrides: company.memory.overrides.filter((o) => o.nodeId !== act.nodeId),
      },
    });
  } else if (act.action === 'toggle_risk') {
    nextCompany = aop.Company.parse({
      ...company,
      riskOpps: company.riskOpps.map((r) => (r.id === act.riskId ? { ...r, on: !r.on } : r)),
    });
  } else if (act.action === 'set_threshold') {
    nextCompany = aop.Company.parse({
      ...company,
      thresholds: company.thresholds.map((t) =>
        t.id === act.thresholdId ? aop.withThresholdLimit(t, act.limit) : t,
      ),
    });
  } else if (act.action === 'sign_aop') {
    const evalRes = aop.evaluateCompany(company, { scenarioId: act.scenarioId });
    nextCompany = aop.Company.parse({
      ...company,
      signedAopSnapshot: {
        signedAt: now.toISOString(),
        signedBy: act.signedBy,
        scenarioId: act.scenarioId,
        revenue: evalRes.get('pl.revenue'),
        gross: evalRes.get('pl.gross'),
        net: evalRes.get('pl.net'),
        netAnnual: evalRes.get('cash.netAnnual'),
        revenueByQuarter: [
          evalRes.get('pl.revenue.q1'),
          evalRes.get('pl.revenue.q2'),
          evalRes.get('pl.revenue.q3'),
          evalRes.get('pl.revenue.q4'),
        ],
        cashByMonth: aop.MONTHS.map((k) => evalRes.get(aop.monthId('cash.balance', k))),
      },
    });
  }

  const evaluated = aop.evaluateCompany(nextCompany);
  return {
    ok: true,
    value: {
      company: nextCompany,
      summary: aop.summarize(evaluated),
    },
  };
}

import { aop, foldVietnamese } from 'librechat-data-provider';
import type { CeoCompany, CeoCompanyInput, CeoCompanyPatch } from 'librechat-data-provider';
import {
  THRESHOLD_ORIGIN_LABEL,
  THRESHOLD_VERDICT_LABEL,
  guessedMoneyFacts,
  isGuessedFact,
  joinFactNames,
  thresholdOrigin,
  thresholdVerdict,
} from './evidence';

export type ArchetypeId = aop.ArchetypeId;
export type CompanyT = aop.CompanyT;
export type CompanyResult = aop.CompanyResult;
export type ScenarioId = aop.ScenarioId;

export interface DataBatchRecord {
  id: string;
  sourceName: string;
  importedAt: string;
  rowCount: number;
  kind: 'eight_numbers' | 'tabular';
}

export interface EightNumbersInput {
  name: string;
  archetype: ArchetypeId;
  revenueLastYear: number;
  grossMarginRatio: number;
  monthlyFixedCost: number;
  cashOnHand: number;
  workingCapitalBalance: number;
  headcount: number;
  annualVolume: number;
}

export const ARCHETYPE_LABELS: Record<
  ArchetypeId,
  { title: string; subtitle: string; wcLabel: string }
> = {
  manufacturing_b2b: {
    title: 'Xưởng sản xuất, gia công',
    subtitle: 'Nhà máy, xưởng sản xuất theo đơn hàng và giờ máy',
    wcLabel: 'Công nợ khách hàng chưa thu hiện tại (đồng)',
  },
  trade_retail: {
    title: 'Cửa hàng và bán lẻ',
    subtitle: 'Chuỗi cửa hàng, đại lý phân phối và bán trên sàn',
    wcLabel: 'Giá trị hàng tồn kho hiện tại (đồng)',
  },
  service_education: {
    title: 'Trung tâm đào tạo và dịch vụ',
    subtitle: 'Trung tâm học thuật, phòng khám, cơ sở thu phí trước',
    wcLabel: 'Tiền khách đã đóng trước chưa học/dùng hết (đồng)',
  },
  project_agency: {
    title: 'Làm dự án và hợp đồng dịch vụ',
    subtitle: 'Nhận hợp đồng theo từng đợt nghiệm thu và giờ công',
    wcLabel: 'Phần việc đã làm chờ khách nghiệm thu (đồng)',
  },
  saas: {
    title: 'Phần mềm và gói định kỳ',
    subtitle: 'Thu phí thuê bao hằng tháng hoặc hằng năm',
    wcLabel: 'Tiền gói thuê bao khách đóng trước (đồng)',
  },
};

function buildAgencyStarter(name: string): CompanyT {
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
        base: {
          volume: 18,
          listPrice: 1500000000,
          discountRate: 0.04,
          channelFeeRate: 0,
          netPrice: 1440000000,
          unitCost: 920000000,
        },
        plan: {
          volume: 22,
          listPrice: 1550000000,
          discountRate: 0.0387,
          channelFeeRate: 0,
          netPrice: 1490000000,
          unitCost: 940000000,
        },
        seasonShare: [0.22, 0.25, 0.26, 0.27],
      },
      {
        id: 'P02',
        name: 'Hợp đồng bảo trì và vận hành năm',
        group: 'Dịch vụ định kỳ',
        unitLabel: adapter.vocabulary.outputUnit,
        isNew: false,
        base: {
          volume: 14,
          listPrice: 600000000,
          discountRate: 0.03,
          channelFeeRate: 0,
          netPrice: 582000000,
          unitCost: 340000000,
        },
        plan: {
          volume: 18,
          listPrice: 620000000,
          discountRate: 0.0323,
          channelFeeRate: 0,
          netPrice: 600000000,
          unitCost: 345000000,
        },
        seasonShare: [0.25, 0.25, 0.25, 0.25],
      },
      {
        id: 'P03',
        name: 'Gói tư vấn dữ liệu chuyên sâu',
        group: 'Dịch vụ mới',
        unitLabel: adapter.vocabulary.outputUnit,
        isNew: true,
        base: {
          volume: 0,
          listPrice: 900000000,
          discountRate: 0,
          channelFeeRate: 0,
          netPrice: 900000000,
          unitCost: 510000000,
        },
        plan: {
          volume: 8,
          listPrice: 900000000,
          discountRate: 0,
          channelFeeRate: 0,
          netPrice: 900000000,
          unitCost: 510000000,
        },
        seasonShare: [0.15, 0.25, 0.3, 0.3],
      },
    ],
    market: {
      icp: [
        { id: 'icp1', name: 'Doanh nghiệp cỡ vừa cần chuẩn hóa vận hành', size: 320, fit: 0.78 },
      ],
      antiPersona: [
        {
          id: 'ap1',
          name: 'Dự án nhỏ yêu cầu sửa không giới hạn',
          reason: 'Sửa ngoài hợp đồng nhiều nên không còn lãi',
        },
      ],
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
      expandOptions: [
        {
          id: 'team2',
          name: 'Tuyển thêm tổ chuyên gia triển khai',
          addCeiling: 640,
          capex: 600000000,
          leadMonths: 2,
        },
      ],
    },
    assumptions: [
      {
        id: 'price_delta',
        label: 'Chênh đơn giá hợp đồng',
        unit: 'ratio',
        value: 0,
        min: -0.2,
        max: 0.3,
        source: 'preset',
      },
      {
        id: 'existing_growth_delta',
        label: 'Tăng trưởng hợp đồng hiện hữu',
        unit: 'ratio',
        value: 0,
        min: -0.3,
        max: 0.5,
        source: 'preset',
      },
      {
        id: 'ms.scopeChange',
        label: 'Phụ lục mở rộng phạm vi',
        unit: 'dong',
        value: 1800000000,
        min: -5000000000,
        max: 10000000000,
        source: 'preset',
      },
      {
        id: 'ms.milestoneShift',
        label: 'Dịch chuyển mốc nghiệm thu',
        unit: 'dong',
        value: -600000000,
        min: -5000000000,
        max: 5000000000,
        source: 'preset',
      },
      {
        id: 'ms.billableExtra',
        label: 'Giờ tính phí tăng thêm',
        unit: 'dong',
        value: 900000000,
        min: -2000000000,
        max: 6000000000,
        source: 'preset',
      },
      {
        id: 'dso_days',
        label: 'Số ngày chờ nghiệm thu thanh toán',
        unit: 'ngày',
        value: 45,
        min: 10,
        max: 120,
        source: 'preset',
      },
      {
        id: 'dso_days_current',
        label: 'Số ngày chờ thanh toán hiện tại',
        unit: 'ngày',
        value: 58,
        min: 10,
        max: 120,
        source: 'preset',
      },
      {
        id: 'project.scopeCreepPct',
        label: 'Tỷ lệ việc phát sinh ngoài hợp đồng chưa thu phí',
        unit: 'ratio',
        value: 0.075,
        min: 0,
        max: 0.4,
        source: 'preset',
      },
      {
        id: 'top_client_revenue',
        label: 'Doanh thu khách lớn nhất',
        unit: 'dong',
        value: 9500000000,
        min: 0,
        max: 90000000000,
        source: 'preset',
      },
      {
        id: 'tax_rate',
        label: 'Thuế thu nhập',
        unit: 'ratio',
        value: 0.2,
        min: 0,
        max: 0.4,
        source: 'preset',
      },
      {
        id: 'interest_rate',
        label: 'Lãi vay',
        unit: 'ratio',
        value: 0.08,
        min: 0,
        max: 0.3,
        source: 'preset',
      },
      {
        id: 'debt_balance',
        label: 'Dư nợ vay',
        unit: 'dong',
        value: 3000000000,
        min: 0,
        max: 50000000000,
        source: 'preset',
      },
      {
        id: 'depreciation_annual',
        label: 'Khấu hao năm',
        unit: 'dong',
        value: 450000000,
        min: 0,
        max: 10000000000,
        source: 'preset',
      },
      {
        id: 'opening_cash',
        label: 'Tiền mặt đầu năm',
        unit: 'dong',
        value: 12500000000,
        min: 0,
        max: 100000000000,
        source: 'preset',
      },
      {
        id: 'expand.team2',
        label: 'Tháng mở thêm tổ triển khai',
        unit: 'tháng',
        value: 0,
        min: 0,
        max: 12,
        source: 'preset',
      },
    ],
    derived: [
      {
        id: 'conc.topClient',
        label: 'Một khách trên doanh thu',
        unit: 'ratio',
        op: 'ratio',
        args: ['top_client_revenue', 'pl.revenue'],
      },
    ],
    scenarios: [
      {
        id: 'conservative',
        label: 'Thận trọng',
        overrides: { existing_growth_delta: -0.08, 'project.scopeCreepPct': 0.11 },
      },
      { id: 'base', label: 'Chuẩn', overrides: {} },
      {
        id: 'stretch',
        label: 'Bứt phá',
        overrides: { existing_growth_delta: 0.12, 'ms.scopeChange': 3200000000 },
      },
    ],
    riskOpps: [
      {
        id: 'r1',
        kind: 'risk',
        title: 'Khách dời ký nghiệm thu sang quý sau',
        probability: 0.35,
        effect: { nodeId: 'dso_days', delta: 14, mode: 'add' },
        on: false,
        owner: 'Điều phối',
      },
      {
        id: 'o1',
        kind: 'opportunity',
        title: 'Chốt thêm phụ lục mở rộng giai đoạn 2',
        probability: 0.4,
        effect: { nodeId: 'ms.scopeChange', delta: 1500000000, mode: 'add' },
        on: false,
        owner: 'Bán hàng',
      },
    ],
    thresholds: adapter.defaultThresholds,
    sixP: [
      {
        id: 'p1',
        p: 'process',
        lesson: 'Sửa yêu cầu miệng làm đội dự án mất 12% giờ',
        action: 'Khóa biên bản phạm vi trước mỗi mốc nghiệm thu',
        nodeId: 'project.scopeCreepPct',
      },
    ],
    calendar: [
      {
        id: 'c1',
        dept: 'Bán hàng',
        label: 'Đấu thầu gói chuyển đổi đầu năm',
        startMonth: 1,
        endMonth: 4,
        owner: 'Giám đốc kinh doanh',
        nodeIds: ['existing_growth_delta'],
      },
      {
        id: 'c2',
        dept: 'Thực hiện dự án',
        label: 'Nghiệm thu cuốn chiếu theo tháng',
        startMonth: 1,
        endMonth: 12,
        owner: 'Giám đốc dự án',
        nodeIds: ['dso_days'],
      },
    ],
    budget: [
      {
        id: 'b1',
        label: 'Đấu thầu và hội thảo khách hàng',
        dept: 'Bán hàng',
        isCapex: false,
        amount: 1800000000,
        startMonth: 1,
        endMonth: 12,
      },
      {
        id: 'b2',
        label: 'Văn phòng và công cụ quản lý dự án',
        dept: 'Điều phối',
        isCapex: false,
        amount: 2400000000,
        startMonth: 1,
        endMonth: 12,
      },
    ],
    staff: [
      {
        id: 's1',
        name: 'Thực hiện dự án',
        costBucket: 'in_unit_cost',
        headcountBase: 24,
        headcountPlan: 26,
        hireMonth: 3,
        monthlyCostPerHead: 28000000,
      },
      {
        id: 's2',
        name: 'Bán hàng và Điều phối',
        costBucket: 'opex',
        headcountBase: 8,
        headcountPlan: 9,
        hireMonth: 4,
        monthlyCostPerHead: 24000000,
      },
    ],
    actuals: [],
    memory: { overrides: [], decisions: [], notes: [], tasks: [] },
  });
}

function buildSaasStarter(name: string): CompanyT {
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
        base: {
          volume: 620,
          listPrice: 36000000,
          discountRate: 0.05,
          channelFeeRate: 0,
          netPrice: 34200000,
          unitCost: 6800000,
        },
        plan: {
          volume: 780,
          listPrice: 38000000,
          discountRate: 0.05,
          channelFeeRate: 0,
          netPrice: 36100000,
          unitCost: 6900000,
        },
        seasonShare: [0.23, 0.24, 0.26, 0.27],
      },
      {
        id: 'S02',
        name: 'Gói Doanh nghiệp trả trước cả năm',
        group: 'Thuê bao doanh nghiệp',
        unitLabel: adapter.vocabulary.outputUnit,
        isNew: false,
        base: {
          volume: 110,
          listPrice: 144000000,
          discountRate: 0.08,
          channelFeeRate: 0,
          netPrice: 132480000,
          unitCost: 24000000,
        },
        plan: {
          volume: 148,
          listPrice: 150000000,
          discountRate: 0.08,
          channelFeeRate: 0,
          netPrice: 138000000,
          unitCost: 24500000,
        },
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
        base: {
          volume: 0,
          listPrice: 48000000,
          discountRate: 0,
          channelFeeRate: 0,
          netPrice: 48000000,
          unitCost: 14000000,
        },
        plan: {
          volume: 120,
          listPrice: 48000000,
          discountRate: 0,
          channelFeeRate: 0,
          netPrice: 48000000,
          unitCost: 14000000,
        },
        seasonShare: [0.15, 0.25, 0.3, 0.3],
      },
    ],
    market: {
      icp: [
        {
          id: 'icp1',
          name: 'Công ty 30 đến 300 nhân sự cần quản trị tập trung',
          size: 2400,
          fit: 0.81,
        },
      ],
      antiPersona: [
        {
          id: 'ap1',
          name: 'Tài khoản cá nhân dùng ngắn hạn 1 tháng',
          reason: 'Tỷ lệ rời bỏ cao, tốn chi phí hỗ trợ',
        },
      ],
      offer: [
        { id: 'of1', name: 'Gói năm tặng kèm thiết lập dữ liệu ban đầu', itemIds: ['S02', 'S03'] },
      ],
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
      expandOptions: [
        {
          id: 'cluster2',
          name: 'Mở thêm máy chủ chạy phần mềm',
          addCeiling: 180,
          capex: 900000000,
          leadMonths: 1,
        },
      ],
    },
    assumptions: [
      {
        id: 'price_delta',
        label: 'Chênh giá gói thuê bao',
        unit: 'ratio',
        value: 0,
        min: -0.2,
        max: 0.3,
        source: 'preset',
      },
      {
        id: 'existing_growth_delta',
        label: 'Tăng trưởng thuê bao hiện hữu',
        unit: 'ratio',
        value: 0,
        min: -0.3,
        max: 0.5,
        source: 'preset',
      },
      {
        id: 'retention.monthlyChurn',
        label: 'Tỷ lệ rời bỏ hằng tháng',
        unit: 'ratio',
        value: 0.022,
        min: 0,
        max: 0.15,
        source: 'preset',
      },
      {
        id: 'unit.cacPaybackMonths',
        label: 'Số tháng thu hồi chi phí tìm khách mới',
        unit: 'tháng',
        value: 11,
        min: 1,
        max: 36,
        source: 'preset',
      },
      {
        id: 'unit.nrr',
        label: 'Tỷ lệ giữ doanh thu ròng sau mở rộng',
        unit: 'ratio',
        value: 1.06,
        min: 0.5,
        max: 1.6,
        source: 'preset',
      },
      {
        id: 'tax_rate',
        label: 'Thuế thu nhập',
        unit: 'ratio',
        value: 0.2,
        min: 0,
        max: 0.4,
        source: 'preset',
      },
      {
        id: 'interest_rate',
        label: 'Lãi vay',
        unit: 'ratio',
        value: 0.08,
        min: 0,
        max: 0.3,
        source: 'preset',
      },
      {
        id: 'debt_balance',
        label: 'Dư nợ vay',
        unit: 'dong',
        value: 0,
        min: 0,
        max: 50000000000,
        source: 'preset',
      },
      {
        id: 'depreciation_annual',
        label: 'Khấu hao hạ tầng',
        unit: 'dong',
        value: 600000000,
        min: 0,
        max: 10000000000,
        source: 'preset',
      },
      {
        id: 'opening_cash',
        label: 'Tiền mặt đầu năm',
        unit: 'dong',
        value: 24000000000,
        min: 0,
        max: 200000000000,
        source: 'preset',
      },
      {
        id: 'expand.cluster2',
        label: 'Tháng nâng cụm máy chủ',
        unit: 'tháng',
        value: 0,
        min: 0,
        max: 12,
        source: 'preset',
      },
    ],
    derived: [],
    scenarios: [
      {
        id: 'conservative',
        label: 'Thận trọng',
        overrides: { existing_growth_delta: -0.08, 'retention.monthlyChurn': 0.032 },
      },
      { id: 'base', label: 'Chuẩn', overrides: {} },
      {
        id: 'stretch',
        label: 'Bứt phá',
        overrides: { existing_growth_delta: 0.14, 'unit.nrr': 1.12 },
      },
    ],
    riskOpps: [
      {
        id: 'r1',
        kind: 'risk',
        title: 'Rời bỏ hằng tháng tăng thêm 1 điểm phần trăm',
        probability: 0.3,
        effect: { nodeId: 'retention.monthlyChurn', delta: 0.01, mode: 'add' },
        on: false,
        owner: 'Thành công khách hàng',
      },
      {
        id: 'o1',
        kind: 'opportunity',
        title: 'Bán kèm gói tự động hóa tăng 25% nhu cầu S03',
        probability: 0.4,
        effect: { nodeId: 'item.s03.demand', delta: 0.25, mode: 'mul' },
        on: false,
        owner: 'Bán hàng',
      },
    ],
    thresholds: adapter.defaultThresholds,
    sixP: [
      {
        id: 'p1',
        p: 'product',
        lesson: 'Khách kích hoạt dữ liệu thật trong 48 giờ giữ chân cao gấp đôi',
        action: 'Tự động hóa bước nạp bảng tính ban đầu',
        nodeId: 'retention.monthlyChurn',
      },
    ],
    calendar: [
      {
        id: 'c1',
        dept: 'Sản phẩm',
        label: 'Phát hành gói trợ lý tự động',
        startMonth: 2,
        endMonth: 4,
        owner: 'Giám đốc sản phẩm',
        nodeIds: ['unit.nrr'],
      },
      {
        id: 'c2',
        dept: 'Thành công khách hàng',
        label: 'Chiến dịch chuyển gói tháng lên gói năm',
        startMonth: 5,
        endMonth: 10,
        owner: 'Trưởng CSKH',
        nodeIds: ['retention.monthlyChurn'],
      },
    ],
    budget: [
      {
        id: 'b1',
        label: 'Quảng cáo tìm khách doanh nghiệp',
        dept: 'Bán hàng',
        isCapex: false,
        amount: 4800000000,
        startMonth: 1,
        endMonth: 12,
      },
      {
        id: 'b2',
        label: 'Bảo mật, bản quyền và vận hành chung',
        dept: 'Kỹ thuật',
        isCapex: false,
        amount: 3200000000,
        startMonth: 1,
        endMonth: 12,
      },
    ],
    staff: [
      {
        id: 's1',
        name: 'Kỹ thuật và Sản phẩm',
        costBucket: 'opex',
        headcountBase: 16,
        headcountPlan: 18,
        hireMonth: 3,
        monthlyCostPerHead: 38000000,
      },
      {
        id: 's2',
        name: 'Bán hàng và Thành công khách hàng',
        costBucket: 'opex',
        headcountBase: 12,
        headcountPlan: 14,
        hireMonth: 4,
        monthlyCostPerHead: 25000000,
      },
    ],
    actuals: [],
    memory: { overrides: [], decisions: [], notes: [], tasks: [] },
  });
}

function buildSampleForArchetype(archetype: ArchetypeId, customName?: string): CompanyT {
  if (archetype === 'manufacturing_b2b') {
    return aop.buildPreset('phu-an');
  }
  if (archetype === 'service_education') {
    return aop.buildPreset('english-center');
  }
  if (archetype === 'trade_retail') {
    return aop.buildPreset('retail-chain');
  }
  if (archetype === 'project_agency') {
    return buildAgencyStarter(customName ?? 'Công ty tư vấn và triển khai');
  }
  return buildSaasStarter(customName ?? 'Công ty phần mềm quản lý');
}

const sampleKey = (name: string): string => name.trim().toLocaleLowerCase('vi');

/** Tên của ba bản mẫu và ba web mẫu: chỉ những tên này mới được mở bằng dữ liệu bản mẫu. */
const SAMPLE_NAMES: ReadonlySet<string> = new Set(
  [
    ...aop.PRESET_IDS.map((id) => aop.buildPreset(id).name),
    ...Object.values(aop.DEMO_WEBSITE_PROFILES).map((demo) => demo.profile.name),
  ].map(sampleKey),
);

export const isSampleName = (name?: string): boolean =>
  !name?.trim() || SAMPLE_NAMES.has(sampleKey(name));

/**
 * Chưa có tên hoặc tên là của bản mẫu thì mở bản mẫu; công ty thật dựng từ khung chung theo nhóm
 * ngành, không mang người, nơi chốn, mặt hàng mới hay khoản vay của bản mẫu.
 */
export function buildStarterForArchetype(
  archetype: ArchetypeId,
  customName?: string,
  sector?: string,
): CompanyT {
  if (!isSampleName(customName)) {
    return aop.genericStarter(archetype, { name: customName, sector });
  }
  const base = buildSampleForArchetype(archetype, customName);
  return customName ? { ...base, name: customName } : base;
}

export function mapHostIndustryToArchetype(industry: CeoCompany['industry']): ArchetypeId {
  if (industry === 'manufacturing') {
    return 'manufacturing_b2b';
  }
  if (industry === 'retail_fnb') {
    return 'trade_retail';
  }
  return 'service_education';
}

const DEFAULT_INTAKE_CHANNEL_TEXTS = new Set([
  'bán trực tiếp tại điểm bán của anh/chị',
  'tuyển sinh và phục vụ trực tiếp tại cơ sở',
  'bán trực tiếp theo đơn hàng cho khách',
  'theo dữ liệu bán hàng trong tệp',
  'bán trực tiếp cho khách hàng',
]);

const DEFAULT_INTAKE_CUSTOMER_TEXTS = new Set([
  'khách mua lẻ trực tiếp tại khu vực',
  'học viên và khách hàng cá nhân tại địa phương',
  'khách hàng đặt đơn thường xuyên',
  'theo sổ theo dõi của doanh nghiệp',
  'khách hàng mục tiêu của công ty',
]);

export function mapArchetypeToHostIndustry(
  archetype: ArchetypeId,
  industryLabel?: string,
): { industry: CeoCompany['industry']; customIndustry?: string } {
  const cleanLabel = !aop.isMissingIntakeIndustry(industryLabel)
    ? (industryLabel ?? '').trim().slice(0, 120)
    : '';
  const folded = foldVietnamese(cleanLabel);
  let industry: CeoCompany['industry'];
  if (archetype === 'manufacturing_b2b') {
    industry = /\b(ban buon|phan phoi|ban le|cua hang|nha hang|quan|ca phe)\b/.test(folded)
      ? 'retail_fnb'
      : /\b(van tai|logistics|kho van|phong kham|y te|xay dung|thi cong|giao duc|dao tao|dich vu|tu van)\b/.test(
            folded,
          )
        ? 'services'
        : 'manufacturing';
  } else if (archetype === 'trade_retail') {
    industry = 'retail_fnb';
  } else {
    industry = 'services';
  }
  return {
    industry,
    ...(cleanLabel ? { customIndustry: cleanLabel } : {}),
  };
}

function buildDescriptionFromIntakeProfile(profile: aop.IntakeCompanyProfile): string {
  const descParts: string[] = [];
  if (!aop.isMissingIntakeProducts(profile.products)) {
    const cleanProd = profile.products.trim();
    if (cleanProd) {
      descParts.push(`Sản phẩm: ${cleanProd}`);
    }
  }
  const cleanCustomers = (profile.customers ?? '').trim();
  if (cleanCustomers && !DEFAULT_INTAKE_CUSTOMER_TEXTS.has(cleanCustomers.toLowerCase())) {
    descParts.push(`Khách hàng: ${cleanCustomers}`);
  }
  const cleanChannels = (profile.channels ?? '').trim();
  if (cleanChannels && !DEFAULT_INTAKE_CHANNEL_TEXTS.has(cleanChannels.toLowerCase())) {
    descParts.push(`Kênh bán: ${cleanChannels}`);
  }
  return descParts.join('. ').slice(0, 2000);
}

/**
 * Dựng đủ các trường hồ sơ CeoCompany (tên, ngành, ngành chi tiết, địa bàn, nhân sự, doanh thu,
 * tiền mặt, chi cố định, mô tả sản phẩm và khách hàng) từ phiên cửa vào trò chuyện khi tạo mới.
 * Giữ nguyên nội dung chủ doanh nghiệp nhập vào hồ sơ riêng của mình.
 */
export function buildCeoCompanyInputFromIntake(
  profile: aop.IntakeCompanyProfile,
  facts: Record<aop.FactKey, aop.FactEntry>,
  monthCash?: Partial<Record<aop.MonthCashKey, number | null>>,
): CeoCompanyInput {
  const rawName =
    typeof facts.name.value === 'string' && facts.name.value.trim()
      ? facts.name.value
      : profile.name;
  const cleanName = rawName.trim().slice(0, 160) || aop.DEFAULT_COMPANY_NAME;
  const { industry, customIndustry } = mapArchetypeToHostIndustry(
    profile.archetype,
    profile.industry,
  );
  const region = !aop.isMissingIntakeLocation(profile.location)
    ? profile.location.trim().slice(0, 160)
    : '';
  const headcount =
    !isGuessedFact(facts.staff) && typeof facts.staff.value === 'number'
      ? Math.max(0, Math.round(facts.staff.value))
      : 0;
  const revenueLastYear =
    !isGuessedFact(facts.revenue) && typeof facts.revenue.value === 'number'
      ? Math.max(0, Math.round(facts.revenue.value * 1e9))
      : 0;
  const cashOnHand =
    typeof monthCash?.cash === 'number'
      ? Math.max(0, Math.round(monthCash.cash))
      : !isGuessedFact(facts.cash) && typeof facts.cash.value === 'number'
        ? Math.max(0, Math.round(facts.cash.value * 1e9))
        : 0;
  const monthlyFixedCost =
    typeof monthCash?.spend === 'number'
      ? Math.max(0, Math.round(monthCash.spend))
      : !isGuessedFact(facts.fixedCost) && typeof facts.fixedCost.value === 'number'
        ? Math.max(0, Math.round(facts.fixedCost.value * 1e9))
        : 0;
  const description = buildDescriptionFromIntakeProfile(profile);

  return {
    name: cleanName,
    industry,
    ...(customIndustry ? { customIndustry } : {}),
    region,
    headcount,
    revenueLastYear,
    cashOnHand,
    monthlyFixedCost,
    description,
  };
}

/**
 * Chỉ gửi lên máy chủ những trường phiên cửa vào thực sự biết rõ (không thiếu, không ước đoán),
 * không bao giờ ghi đè số dương bằng 0 hay chuỗi đã có bằng chuỗi rỗng trên CeoCompany hiện tại.
 */
export function buildKnownCeoCompanyPatchFromIntake(
  profile: aop.IntakeCompanyProfile,
  facts: Record<aop.FactKey, aop.FactEntry>,
  monthCash: Partial<Record<aop.MonthCashKey, number | null>> | undefined,
  currentHost: CeoCompany,
  ownerProfileFields?: readonly aop.OwnerProfileField[],
): CeoCompanyPatch {
  const patch: CeoCompanyPatch = {};
  const ownerSet = new Set(ownerProfileFields ?? []);

  const factNameKnown =
    !isGuessedFact(facts.name) &&
    typeof facts.name.value === 'string' &&
    facts.name.value.trim().length > 0 &&
    facts.name.source.trim().length > 0;
  const profileNameKnown =
    ownerSet.has('name') &&
    profile.name.trim().length > 0 &&
    profile.name.trim() !== aop.DEFAULT_COMPANY_NAME;
  if (factNameKnown || profileNameKnown) {
    const candidateName = (factNameKnown ? (facts.name.value as string) : profile.name)
      .trim()
      .slice(0, 160);
    if (
      candidateName &&
      candidateName !== aop.DEFAULT_COMPANY_NAME &&
      candidateName !== currentHost.name
    ) {
      patch.name = candidateName;
    }
  }

  if (!aop.isMissingIntakeIndustry(profile.industry)) {
    const mapped = mapArchetypeToHostIndustry(profile.archetype, profile.industry);
    const shouldSyncIndustry =
      ownerSet.has('industry') || !(currentHost.customIndustry ?? '').trim();
    if (shouldSyncIndustry) {
      if (mapped.industry !== currentHost.industry) {
        patch.industry = mapped.industry;
      }
      if (mapped.customIndustry && mapped.customIndustry !== (currentHost.customIndustry ?? '')) {
        patch.customIndustry = mapped.customIndustry;
      }
    }
  }

  if (!aop.isMissingIntakeLocation(profile.location)) {
    const region = profile.location.trim().slice(0, 160);
    if (
      region &&
      (ownerSet.has('location') || !currentHost.region.trim()) &&
      region !== currentHost.region
    ) {
      patch.region = region;
    }
  }

  if (!isGuessedFact(facts.staff) && typeof facts.staff.value === 'number') {
    const headcount = Math.max(0, Math.round(facts.staff.value));
    if ((headcount > 0 || currentHost.headcount === 0) && headcount !== currentHost.headcount) {
      patch.headcount = headcount;
    }
  }

  if (!isGuessedFact(facts.revenue) && typeof facts.revenue.value === 'number') {
    const revenueLastYear = Math.max(0, Math.round(facts.revenue.value * 1e9));
    if (
      (revenueLastYear > 0 || currentHost.revenueLastYear === 0) &&
      revenueLastYear !== currentHost.revenueLastYear
    ) {
      patch.revenueLastYear = revenueLastYear;
    }
  }

  const knownCash =
    typeof monthCash?.cash === 'number'
      ? Math.max(0, Math.round(monthCash.cash))
      : !isGuessedFact(facts.cash) && typeof facts.cash.value === 'number'
        ? Math.max(0, Math.round(facts.cash.value * 1e9))
        : null;
  if (knownCash !== null) {
    if ((knownCash > 0 || currentHost.cashOnHand === 0) && knownCash !== currentHost.cashOnHand) {
      patch.cashOnHand = knownCash;
    }
  }

  const knownFixedCost =
    typeof monthCash?.spend === 'number'
      ? Math.max(0, Math.round(monthCash.spend))
      : !isGuessedFact(facts.fixedCost) && typeof facts.fixedCost.value === 'number'
        ? Math.max(0, Math.round(facts.fixedCost.value * 1e9))
        : null;
  if (knownFixedCost !== null) {
    if (
      (knownFixedCost > 0 || currentHost.monthlyFixedCost === 0) &&
      knownFixedCost !== currentHost.monthlyFixedCost
    ) {
      patch.monthlyFixedCost = knownFixedCost;
    }
  }

  const description = buildDescriptionFromIntakeProfile(profile);
  const ownerTouchedDesc =
    ownerSet.has('products') || ownerSet.has('customers') || ownerSet.has('channels');
  if (
    description &&
    (ownerTouchedDesc || !currentHost.description.trim()) &&
    description !== currentHost.description
  ) {
    patch.description = description;
  }

  return patch;
}

const DEMO_HOST_NAME = aop.buildPreset('phu-an').name.toLocaleLowerCase('vi');

/** CeoCompany carries no demo flag, so the seeded sample is known by its preset name in any letter case. */
export function isDemoHost(host: Pick<CeoCompany, 'name'>): boolean {
  return host.name.trim().toLocaleLowerCase('vi') === DEMO_HOST_NAME;
}

const SERVICE_ARCHETYPES: readonly ArchetypeId[] = ['service_education', 'project_agency', 'saas'];

/** Nhóm ngành của hồ sơ công ty: đọc ngành tự ghi, mô tả rồi tên, trong phạm vi loại ngành đã chọn. */
export function hostSector(host: CeoCompany): { archetype: ArchetypeId; sector?: aop.SectorId } {
  const archetype = mapHostIndustryToArchetype(host.industry);
  const allowed = host.industry === 'services' ? SERVICE_ARCHETYPES : [archetype];
  for (const text of [host.customIndustry, host.description, host.name]) {
    const found = text ? aop.detectSector(text) : null;
    if (found && allowed.includes(found.archetype)) {
      return { archetype: found.archetype, sector: found.id };
    }
  }
  return { archetype };
}

/** A real company opens on its own profile figures and its sector's words; only the sample keeps the preset. */
export function hydrateFromHostCompany(host: CeoCompany): CompanyT {
  if (isDemoHost(host)) {
    const sample = buildSampleForArchetype(mapHostIndustryToArchetype(host.industry), host.name);
    return { ...sample, id: host.id, name: host.name };
  }
  const { archetype, sector } = hostSector(host);
  const starter = {
    ...aop.genericStarter(archetype, {
      name: host.name,
      sector,
      revenueTy: host.revenueLastYear > 0 ? host.revenueLastYear / 1e9 : null,
      headcount: host.headcount > 0 ? host.headcount : null,
    }),
    id: host.id,
  };
  if (host.revenueLastYear <= 0) {
    return starter;
  }
  const profile = aop.getSector(starter.sector, archetype);
  const company = applyEightNumbers(starter, {
    name: host.name,
    archetype,
    revenueLastYear: host.revenueLastYear,
    grossMarginRatio: profile.grossMargin / 100,
    monthlyFixedCost:
      host.monthlyFixedCost > 0
        ? host.monthlyFixedCost
        : Math.round((host.revenueLastYear * 0.12) / 12),
    cashOnHand: host.cashOnHand > 0 ? host.cashOnHand : Math.round(host.revenueLastYear * 0.15),
    workingCapitalBalance: Math.round(host.revenueLastYear * 0.1),
    headcount:
      host.headcount > 0 ? host.headcount : starter.staff.reduce((s, d) => s + d.headcountBase, 0),
    annualVolume: 10000,
  });
  if (host.cashOnHand > 0) {
    return company;
  }
  // Hồ sơ chưa ghi tiền mặt: số đang dùng là số ước, nhãn phải nói rõ.
  return {
    ...company,
    assumptions: company.assumptions.map((a) =>
      a.id === 'opening_cash' ? { ...a, label: aop.withEstimateTag(a.label) } : a,
    ),
  };
}

/** Biến 8 con số cốt lõi của doanh nghiệp mới thành trọn bộ mô hình 7 Sheet hợp lệ trong dưới 5ms. */
export function applyEightNumbers(
  template: CompanyT,
  input: EightNumbersInput,
  batchId?: string,
  preserveExisting = false,
): CompanyT {
  const starter = isSampleName(input.name)
    ? buildStarterForArchetype(input.archetype, input.name)
    : aop.genericStarter(input.archetype, {
        name: input.name,
        sector: template.archetype === input.archetype ? template.sector : undefined,
        revenueTy: input.revenueLastYear / 1e9,
        grossMarginPct: input.grossMarginRatio * 100,
        headcount: input.headcount > 0 ? input.headcount : null,
      });
  const baseRevCurrent = starter.items.reduce((s, it) => s + it.base.volume * it.base.netPrice, 0);
  const scale =
    baseRevCurrent > 0 && input.revenueLastYear > 0 ? input.revenueLastYear / baseRevCurrent : 1;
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
  const opexScale =
    curBudgetOpex > 0 ? (targetAnnualOpex * aop.OPEX_BUDGET_SHARE) / curBudgetOpex : 1;
  const budget = starter.budget.map((b) =>
    b.isCapex
      ? { ...b, amount: Math.round(b.amount * scale) }
      : { ...b, amount: Math.max(1, Math.round(b.amount * opexScale)) },
  );

  let staff: CompanyT['staff'];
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
        label: aop.withoutEstimateTag(a.label),
        value: val,
        max: Math.max(a.max, val * 4 + 1e9),
        source: 'import' as const,
        ...(batchId ? { batchId } : {}),
      };
    }
    if (a.id === 'top_client_revenue') {
      const val = Math.round(input.revenueLastYear * 0.18);
      return {
        ...a,
        value: val,
        max: Math.max(a.max, val * 5 + 1e9),
        source: 'import' as const,
        ...(batchId ? { batchId } : {}),
      };
    }
    if (preserveExisting && template.archetype === input.archetype) {
      const prevA = template.assumptions.find((pa) => pa.id === a.id);
      if (prevA) {
        return { ...a, value: Math.min(a.max, Math.max(a.min, prevA.value)) };
      }
    }
    return a;
  });

  const keepMeta = preserveExisting && template.archetype === input.archetype;

  return aop.Company.parse({
    ...starter,
    id: template.id,
    name: input.name.trim() || starter.name,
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
    ...(keepMeta
      ? {
          memory: template.memory,
          thresholds: template.thresholds,
          riskOpps: template.riskOpps,
          calendar: template.calendar,
          signedAopSnapshot: template.signedAopSnapshot,
        }
      : {}),
  });
}

export type TabularRowInput = aop.TabularAopRow;

export function parseDelimitedItems(
  raw: string,
): { ok: true; rows: TabularRowInput[] } | { ok: false; error: string } {
  const res = aop.parseDelimitedAopText(raw);
  return res.ok ? { ok: true, rows: res.rows } : res;
}

export function applyTabularRows(
  company: CompanyT,
  rows: TabularRowInput[],
  batchId?: string,
): CompanyT {
  return aop.Company.parse(aop.applyTabularItemsToCompany(company, rows, batchId));
}

const SIX_P_LABELS: Record<string, string> = {
  product: 'Sản phẩm',
  price: 'Giá bán',
  place: 'Kênh phân phối',
  promotion: 'Tiếp thị',
  people: 'Con người',
  process: 'Quy trình',
};

/** Where the 6P words read wrong for a trade (a school has no distribution channel), say it its way. */
const SIX_P_BY_ARCHETYPE: Partial<Record<CompanyT['archetype'], Record<string, string>>> = {
  service_education: {
    product: 'Khóa học và dịch vụ',
    price: 'Học phí',
    place: 'Cơ sở và hình thức học',
  },
  project_agency: { product: 'Dịch vụ', price: 'Giá dịch vụ', place: 'Nơi và cách phục vụ' },
  saas: { product: 'Gói dịch vụ', price: 'Giá gói', place: 'Kênh bán và cách khách dùng' },
};

export const sixPLabel = (key: string, archetype: CompanyT['archetype']): string =>
  SIX_P_BY_ARCHETYPE[archetype]?.[key] ?? SIX_P_LABELS[key] ?? key;

/** "5 ngưỡng an toàn" with the company's real count, or a phrase without a number when it has none. */
export const thresholdWords = (company: Pick<CompanyT, 'thresholds'>): string =>
  company.thresholds.length > 0
    ? `${company.thresholds.length} ngưỡng an toàn`
    : 'các ngưỡng an toàn';

export interface CapexRow {
  id: string;
  label: string;
  dept: string;
  /** Tháng chi trong năm kế hoạch; null khi chưa lên lịch nên chưa tính vào tổng. */
  month: number | null;
  /** Tháng hiển thị khi khoản chi trải nhiều tháng, ví dụ "T3-T5". */
  span: string | null;
  planned: number;
  counted: number;
  /** Ô chọn tháng trong đồ thị, để bấm xem nguồn gốc. */
  monthNode: string | null;
  expansion: boolean;
}

const inYear = (m: number): boolean => m >= 1 && m <= 12;

/**
 * Các dòng tạo nên capex.total, tính đúng như đồ thị: khoản mua sắm có ô chọn tháng chỉ được tính
 * khi tháng đó nằm trong năm, khoản trải kỳ chia theo tháng, và mỗi phương án mở thêm công suất
 * được tính đúng tháng giải ngân. Tổng cột counted luôn bằng capex.total.
 */
export function capexRows(company: CompanyT, result: CompanyResult): CapexRow[] {
  const rows: CapexRow[] = [];
  for (const line of company.budget) {
    if (!line.isCapex) {
      continue;
    }
    if (line.monthNode && result.has(line.monthNode)) {
      const m = Math.round(result.get(line.monthNode));
      const scheduled = inYear(m);
      rows.push({
        id: line.id,
        label: line.label,
        dept: line.dept,
        month: scheduled ? m : null,
        span: null,
        planned: line.amount,
        counted: scheduled ? line.amount : 0,
        monthNode: line.monthNode,
        expansion: false,
      });
      continue;
    }
    const counted = aop.MONTHS.reduce(
      (s, k) => s + aop.splitSpan(line.amount, line.startMonth, line.endMonth, k),
      0,
    );
    const single = line.startMonth === line.endMonth;
    rows.push({
      id: line.id,
      label: line.label,
      dept: line.dept,
      month: counted > 0 && single ? line.startMonth : null,
      span: counted > 0 && !single ? `T${line.startMonth}-T${line.endMonth}` : null,
      planned: line.amount,
      counted,
      monthNode: null,
      expansion: false,
    });
  }
  for (const opt of company.capacity.expandOptions) {
    const nodeId = aop.expandId(opt.id);
    const m = result.has(nodeId) ? Math.round(result.get(nodeId)) : 0;
    const scheduled = inYear(m);
    rows.push({
      id: nodeId,
      label: `Mở thêm công suất: ${opt.name}`,
      dept: 'Theo bảng 3',
      month: scheduled ? m : null,
      span: null,
      planned: opt.capex,
      counted: scheduled ? opt.capex : 0,
      monthNode: result.has(nodeId) ? nodeId : null,
      expansion: true,
    });
  }
  return rows;
}

/** Plain labels for every cash stream, so the monthly rows on screen and in the export add up to the net line. */
export const CASH_ROW_LABELS: Record<string, string> = {
  'operating.recurring': 'Tiền từ vận hành',
  'operating.oneOff': 'Thu nhập khác một lần',
  'workingCapital.recurring': 'Vốn lưu động theo tăng trưởng',
  'workingCapital.oneOff': 'Vốn lưu động một lần do đổi hạn thu tiền, hạn trả và mức hàng dự trữ',
  'deferredRevenueIn.recurring': 'Tiền khách đóng trước chưa ghi nhận',
  'financing.recurring': 'Trả lãi vay',
  'tax.recurring': 'Nộp thuế thu nhập doanh nghiệp',
  'capex.oneOff': 'Chi mua sắm tài sản lớn (một lần)',
};

/** What the threshold sheet reads from the studio: which figures are estimates, whose limits these are. */
export type ThresholdIntake = Pick<aop.IntakeV2SessionState, 'facts' | 'ownerThresholdIds'>;

/** Xuất bảng tính từ dữ liệu có kiểu của đồ thị cho đúng bảng đang xem (1 đến 7), tuyệt đối không đọc innerText của DOM. */
export function buildSheetDelimited(
  sheetIndex: number,
  company: CompanyT,
  result: CompanyResult,
  sep: '\t' | ',',
  intake: ThresholdIntake = aop.createInitialIntakeV2State(company),
): string {
  const safeCell = (v: string | number): string => {
    if (typeof v === 'number') {
      return String(v);
    }
    const raw = String(v);
    // Neutralize CSV/Excel formula injection while preserving plain signed numbers like "-1200".
    if (/^[=+\-@\t\r]/.test(raw) && !/^[+-]?\d+(?:[.,]\d+)?$/.test(raw.trim())) {
      return `'${raw}`;
    }
    return raw;
  };
  const quote = (v: string | number) => `"${safeCell(v).replace(/"/g, '""')}"`;
  const row = (cells: Array<string | number>) => cells.map(quote).join(sep);
  const pctNum = (ratio: number) => Math.round(ratio * 1000) / 10;
  const humanUnit = (u: string) =>
    u === 'dong' || u === 'đồng'
      ? 'đồng'
      : u === 'months' || u === 'month' || u === 'tháng'
        ? 'tháng'
        : u === 'ratio' || u === '%'
          ? '%'
          : u === 'count' || u === 'unit'
            ? 'số lượng'
            : u;
  const exportMetricVal = (val: number, u: string) =>
    u === 'ratio' || u === '%'
      ? pctNum(val)
      : u === 'months' || u === 'month' || u === 'tháng'
        ? Math.round(val * 10) / 10
        : val;

  const adapter = aop.adapterFor(company);
  const lines: string[] = [];

  if (sheetIndex === 1) {
    lines.push(
      row([
        'Mã',
        'Nhóm',
        'Mặt hàng hoặc gói',
        `Năm trước (${adapter.vocabulary.outputUnit})`,
        'Nhu cầu dự kiến',
        'Thực bán',
        'Vượt công suất',
        'Giá thực thu (đồng)',
        `${aop.capFirst(adapter.vocabulary.costOfSales)} / đơn vị (đồng)`,
        'Lãi gộp / đơn vị (đồng)',
        'Doanh thu ghi nhận (đồng)',
      ]),
    );
    for (const it of company.items) {
      const k = aop.itemKey(it.id);
      lines.push(
        row([
          it.id,
          it.group,
          it.name,
          it.base.volume,
          result.get(`item.${k}.demand`),
          result.get(`item.${k}.volume`),
          result.get(`item.${k}.blocked`),
          result.get(`item.${k}.price`),
          result.get(`item.${k}.unitCost`),
          result.get(`item.${k}.unitMargin`),
          result.get(`item.${k}.revenue`),
        ]),
      );
    }
    lines.push(
      row([
        'Tổng cộng',
        '',
        'Toàn danh mục (khớp bảng lãi lỗ)',
        '',
        '',
        '',
        result.get('capacity.blockedUnits'),
        '',
        '',
        result.get('pl.gross'),
        result.get('pl.revenue'),
      ]),
    );
  } else if (sheetIndex === 2) {
    const comps = aop.BRIDGE_COMPONENTS[adapter.bridgeKind];
    const base = result.get('bridge.base');
    lines.push(
      row([
        'Khoản làm doanh thu thay đổi',
        'Giá trị đóng góp (đồng)',
        'Tỷ trọng trên doanh thu gốc (%)',
        'Ý nghĩa điều hành',
      ]),
    );
    lines.push(row(['Doanh thu năm gốc', base, 100, 'Mốc xuất phát thực thu của kỳ trước']));
    for (const comp of comps) {
      const nodeId = `bridge.${comp}`;
      if (!result.has(nodeId)) {
        continue;
      }
      const val = result.get(nodeId);
      const share = base > 0 ? pctNum(val / base) : 0;
      const meaning =
        val > 0
          ? 'Đóng góp kéo doanh thu đi lên'
          : val < 0
            ? 'Làm giảm doanh thu, cần xem lại giả định'
            : 'Không phát sinh chênh lệch ở kịch bản hiện tại';
      lines.push(
        row([aop.bridgeLabel(comp, company.archetype, company.sector), val, share, meaning]),
      );
    }
    const total = result.get('bridge.total');
    lines.push(
      row([
        'Tổng chênh lệch tăng trưởng',
        total,
        base > 0 ? pctNum(total / base) : 0,
        'Cộng gộp các khoản tăng giảm ở trên',
      ]),
    );
    const rev = result.get('pl.revenue');
    lines.push(
      row([
        'Doanh thu dự kiến cả năm',
        rev,
        base > 0 ? pctNum(rev / base) : 100,
        'Một con số doanh thu thống nhất trên toàn bộ các bảng',
      ]),
    );
  } else if (sheetIndex === 3) {
    const conservative = aop.evaluateCompany(company, { scenarioId: 'conservative' });
    const baseRes = aop.evaluateCompany(company, { scenarioId: 'base' });
    const stretch = aop.evaluateCompany(company, { scenarioId: 'stretch' });
    const compareRows: Array<{ label: string; id: string }> = [
      { label: 'Doanh thu năm', id: 'pl.revenue' },
      { label: 'Lãi ròng sau thuế', id: 'pl.net' },
      { label: 'Dòng tiền ròng năm', id: 'cash.netAnnual' },
      { label: 'Tiền đủ chi thấp nhất', id: 'cash.minRunwayMonths' },
      { label: aop.peakCapacityLabel(company.capacity.resourceName), id: 'capacity.peakUtil' },
      { label: 'Số tháng vượt công suất', id: 'capacity.breachMonths' },
      {
        label: `Sản lượng vượt công suất (${adapter.vocabulary.outputUnit})`,
        id: 'capacity.blockedUnits',
      },
      { label: 'Vốn cần để mở thêm công suất', id: 'capacity.capexNeeded' },
      { label: 'Số ngưỡng vi phạm', id: 'thr.violations' },
    ];
    lines.push(row(['Chỉ tiêu so sánh', 'Thận trọng', 'Chuẩn', 'Bứt phá', 'Đơn vị']));
    for (const r of compareRows) {
      const u = result.specs[r.id]?.unit ?? '';
      lines.push(
        row([
          r.label,
          exportMetricVal(conservative.get(r.id), u),
          exportMetricVal(baseRes.get(r.id), u),
          exportMetricVal(stretch.get(r.id), u),
          humanUnit(u),
        ]),
      );
    }
    lines.push(row(['', '', '', '', '']));
    lines.push(
      row([
        `Năng lực ${company.capacity.resourceName} (${company.capacity.unitLabel})`,
        ...aop.MONTHS.map((m) => `T${m}`),
      ]),
    );
    lines.push(
      row([
        'Nhu cầu cần đáp ứng',
        ...aop.MONTHS.map((m) => result.get(aop.monthId('capacity.used', m))),
      ]),
    );
    lines.push(
      row([
        'Mức đáp ứng tối đa',
        ...aop.MONTHS.map((m) => result.get(aop.monthId('capacity.ceiling', m))),
      ]),
    );
    lines.push(
      row([
        'Phần vượt quá công suất',
        ...aop.MONTHS.map((m) => result.get(aop.monthId('capacity.over', m))),
      ]),
    );
  } else if (sheetIndex === 4) {
    lines.push(
      row([
        'Mảng việc',
        'Kinh nghiệm thực tế từ năm trước',
        'Việc cụ thể sẽ làm năm nay',
        'Chỉ tiêu gắn kèm',
      ]),
    );
    for (const item of company.sixP) {
      const linkedLabel =
        item.nodeId && result.has(item.nodeId)
          ? `${result.specs[item.nodeId]?.label ?? 'Chỉ tiêu'}: ${aop.fmtByUnit(result.get(item.nodeId), result.specs[item.nodeId]?.unit ?? '')}`
          : 'Toàn danh mục';
      lines.push(
        row([sixPLabel(item.p, company.archetype), item.lesson, item.action, linkedLabel]),
      );
    }
    lines.push(row(['', '', '', '']));
    lines.push(row(['Bộ phận', 'Người phụ trách', 'Công việc phối hợp', 'Từ tháng', 'Đến tháng']));
    for (const act of company.calendar) {
      lines.push(
        row([act.dept, act.owner, act.label, `Tháng ${act.startMonth}`, `Tháng ${act.endMonth}`]),
      );
    }
  } else if (sheetIndex === 5) {
    const plRevenue = result.get('pl.revenue');
    lines.push(
      row([
        'Nhóm khoản chi',
        'Khoản mục',
        'Bộ phận',
        'Kỳ hoặc tháng chi',
        'Số tiền (đồng)',
        'Tỷ trọng doanh thu (%)',
      ]),
    );
    for (const line of company.budget.filter((b) => !b.isCapex)) {
      lines.push(
        row([
          'Chi vận hành hằng năm',
          line.label,
          line.dept,
          `T${line.startMonth}-T${line.endMonth}`,
          line.amount,
          plRevenue > 0 ? pctNum(line.amount / plRevenue) : 0,
        ]),
      );
    }
    lines.push(
      row([
        'Tổng chi hoạt động thường xuyên',
        'Không gồm mua sắm tài sản lớn',
        '',
        'Cả năm',
        result.get('budget.opex'),
        plRevenue > 0 ? pctNum(result.get('budget.opex') / plRevenue) : 0,
      ]),
    );
    for (const cap of capexRows(company, result)) {
      const when = cap.month != null ? `T${cap.month}` : (cap.span ?? 'Chưa lên lịch');
      const amount = cap.counted > 0 ? cap.counted : `Chưa chi (dự kiến ${cap.planned})`;
      lines.push(row(['Mua sắm tài sản lớn (một lần)', cap.label, cap.dept, when, amount, '']));
    }
    lines.push(
      row([
        'Tổng vốn mua sắm tài sản cả năm',
        'Gồm mở thêm công suất',
        '',
        'Cả năm',
        result.get('capex.total'),
        '',
      ]),
    );
    lines.push(row(['', '', '', '', '', '']));
    lines.push(
      row([
        'Bộ phận',
        'Tính vào khoản nào',
        'Nhân sự đầu năm (người)',
        'Dự kiến cuối năm (người)',
        'Tháng tuyển',
        'Chi phí / người / tháng (đồng)',
      ]),
    );
    for (const dept of company.staff) {
      lines.push(
        row([
          dept.name,
          dept.costBucket === 'opex'
            ? 'Quỹ lương vận hành hằng năm'
            : 'Đã tính trong giá vốn sản phẩm',
          dept.headcountBase,
          dept.headcountPlan,
          `Tháng ${dept.hireMonth}`,
          dept.monthlyCostPerHead,
        ]),
      );
    }
    lines.push(
      row([
        'Tổng nhân sự và quỹ lương vận hành năm',
        '',
        '',
        result.get('staff.headcount'),
        '',
        result.get('staff.payroll'),
      ]),
    );
  } else if (sheetIndex === 6) {
    const signed = company.signedAopSnapshot;
    const actualMonths = new Set(company.actuals.map((a) => a.month));
    const plHeader = [
      'Chỉ tiêu lãi lỗ và tiền mặt',
      `Cả năm ${company.fiscalYear} (đồng)`,
      'Quý 1 (đồng)',
      'Quý 2 (đồng)',
      'Quý 3 (đồng)',
      'Quý 4 (đồng)',
      ...(signed ? ['Chênh so với bản đầu năm (đồng)'] : []),
    ];
    lines.push(row(plHeader));
    const hasOtherIncome = [0, 1, 2, 3, 4].some(
      (q) => result.get(q === 0 ? 'pl.otherIncome' : aop.quarterId('pl.otherIncome', q)) !== 0,
    );
    const plRows: Array<[string, string]> = [
      ['pl.revenue', 'Doanh thu ghi nhận'],
      ['pl.cogs', aop.capFirst(adapter.vocabulary.costOfSales)],
      ['pl.gross', 'Lãi gộp'],
      ['pl.opex', 'Chi phí vận hành (gồm lương)'],
      ['pl.depreciation', 'Khấu hao tài sản'],
      ...(hasOtherIncome ? [['pl.otherIncome', 'Thu nhập khác'] as [string, string]] : []),
      ['pl.ebit', 'Lợi nhuận hoạt động'],
      ['pl.interest', 'Chi phí lãi vay'],
      ['pl.tax', 'Thuế thu nhập doanh nghiệp'],
      ['pl.net', 'Lãi ròng sau thuế'],
      ['cash.netAnnual', 'Dòng tiền ròng cả năm'],
    ];
    for (const [id, label] of plRows) {
      const signedRef =
        signed && id === 'pl.revenue'
          ? signed.revenue
          : signed && id === 'pl.gross'
            ? signed.gross
            : signed && id === 'pl.net'
              ? signed.net
              : signed && id === 'cash.netAnnual'
                ? signed.netAnnual
                : null;
      const cells: Array<string | number> = [
        label,
        result.get(id),
        result.get(`${id}.q1`),
        result.get(`${id}.q2`),
        result.get(`${id}.q3`),
        result.get(`${id}.q4`),
      ];
      if (signed) {
        cells.push(signedRef != null ? result.get(id) - signedRef : '-');
      }
      lines.push(row(cells));
    }
    lines.push(row(signed ? ['', '', '', '', '', '', ''] : ['', '', '', '', '', '']));
    lines.push(
      row([
        `Dòng tiền 12 tháng (số liệu đến ${aop.fmtDateVN(company.asOf)})`,
        ...aop.MONTHS.map((m) => `T${m} (${actualMonths.has(m) ? 'Đã chốt' : 'Dự báo'})`),
      ]),
    );
    const cashRows: Array<[string, string]> = aop.CASH_STREAMS.filter((stream) =>
      aop.MONTHS.some((m) => result.get(aop.monthId(`cash.${stream.key}`, m)) !== 0),
    ).map((stream) => [`cash.${stream.key}`, CASH_ROW_LABELS[stream.key] ?? stream.label]);
    cashRows.push(
      ['cash.net', 'Dòng tiền ròng trong tháng'],
      ['cash.balance', 'Số dư tiền cuối tháng'],
    );
    for (const [prefix, label] of cashRows) {
      lines.push(row([label, ...aop.MONTHS.map((m) => result.get(aop.monthId(prefix, m)))]));
    }
  } else {
    const impacts = aop.riskImpacts(company);
    lines.push(
      row([
        'Loại',
        'Tình huống rủi ro hoặc cơ hội',
        'Trạng thái thử',
        'Người phụ trách',
        'Khả năng xảy ra (%)',
        'Ảnh hưởng lãi ròng (đồng)',
        'Ảnh hưởng dòng tiền (đồng)',
        'Đổi số tháng đủ chi (tháng)',
        'Mức ảnh hưởng bình quân (đồng)',
      ]),
    );
    for (const item of company.riskOpps) {
      const imp = impacts.find((i) => i.id === item.id);
      lines.push(
        row([
          item.kind === 'opportunity' ? 'Cơ hội' : 'Rủi ro',
          item.title,
          item.on ? 'Đang bật' : 'Đang tắt',
          item.owner ?? adapter.departments[0],
          pctNum(item.probability),
          imp?.netImpact ?? 0,
          imp?.cashImpact ?? 0,
          Math.round((imp?.runwayImpact ?? 0) * 10) / 10,
          imp?.expectedNet ?? 0,
        ]),
      );
    }
    lines.push(row(['', '', '', '', '', '', '', '', '']));
    lines.push(
      row([
        `${company.thresholds.length} ngưỡng an toàn của doanh nghiệp`,
        'Điều kiện',
        'Mốc giới hạn',
        'Giá trị hiện tại',
        'Đơn vị',
        'Trạng thái',
        'Mốc do ai đặt',
      ]),
    );
    for (const thr of company.thresholds) {
      const isPct = thr.unit === '%' || thr.unit === 'ratio';
      const curVal = result.get(`thr.${thr.id}.value`);
      const ok = result.get(`thr.${thr.id}.ok`) === 1;
      lines.push(
        row([
          thr.label,
          thr.op,
          isPct ? pctNum(thr.limit) : thr.limit,
          isPct ? pctNum(curVal) : exportMetricVal(curVal, thr.unit),
          isPct ? '%' : humanUnit(thr.unit),
          THRESHOLD_VERDICT_LABEL[thresholdVerdict(ok, intake.facts)],
          THRESHOLD_ORIGIN_LABEL[thresholdOrigin(intake, thr.id)],
        ]),
      );
    }
    const guessed = guessedMoneyFacts(intake.facts);
    if (guessed.length > 0) {
      lines.push(row([`Chưa đủ số để kết luận: đang ước ${joinFactNames(guessed)}`]));
    }
  }
  return '\uFEFF' + lines.join('\n');
}

export function buildTasksMarkdown(company: CompanyT): string {
  const header = `# Phiếu giao việc - ${company.name} (${aop.fmtDateVN(company.asOf)})\n`;
  if (company.memory.tasks.length === 0) {
    return `${header}\n- Chưa có đầu việc nào được giao.\n`;
  }
  const items = company.memory.tasks.map((t, idx) => {
    const validDue = aop.parseValidDateVN(t.due);
    const dueLabel = validDue ? `hạn ${validDue}` : 'Chưa có hạn hợp lệ';
    const statusLabel =
      t.status === 'done' ? 'Hoàn tất' : t.status === 'accepted' ? 'Đã nhận' : 'Mới giao';
    return `${idx + 1}. [${statusLabel}] **${t.assignee}** (${dueLabel}): ${t.title}`;
  });
  return `${header}\n${items.join('\n')}\n`;
}

import { z } from 'zod';
import {
  Caps,
  Fact,
  Bench,
  FinYear,
  Posture,
  ScaleInfo,
  PublishedPlan,
  EngineQuestion,
} from './ext';
import { Prov, Range } from './prov';

/** Tiền: đồng nguyên (VND). Hiển thị đổi sang tỷ ở tầng định dạng. */
export const Dong = z.number().int();
/** Tỷ lệ 0 đến 1. */
export const Ratio = z.number().min(0).max(1);
/** Tỷ lệ có thể âm (tăng trưởng, biên, chênh giá). */
export const SignedRate = z.number().min(-1).max(10);
/** Mã nút trong đồ thị, ví dụ `cash.minRunwayMonths`, `item.m01.volume`. */
export const NodeId = z.string().regex(/^[a-z][A-Za-z0-9_.]*$/);

export const ARCHETYPES = [
  'manufacturing_b2b',
  'trade_retail',
  'service_education',
  'project_agency',
  'saas',
] as const;
export const Archetype = z.enum(ARCHETYPES);
export type ArchetypeId = z.infer<typeof Archetype>;

export const CASH_KINDS = ['one_off', 'recurring'] as const;
export const CASH_CATEGORIES = [
  'operating',
  'working_capital',
  'capex',
  'financing',
  'tax',
  'deferred_revenue_in',
] as const;

/** Mọi dòng tiền đều có `kind`: một lần hay hằng năm (I1). */
export const CashEvent = z.object({
  id: z.string(),
  month: z.number().int().min(1).max(12),
  amount: Dong,
  kind: z.enum(CASH_KINDS),
  category: z.enum(CASH_CATEGORIES),
  label: z.string(),
  sourceNode: NodeId,
});
export type CashEventT = z.infer<typeof CashEvent>;

const priceCloseEnough = (s: {
  listPrice: number;
  discountRate: number;
  channelFeeRate: number;
  netPrice: number;
}) => {
  const expected = s.listPrice * (1 - s.discountRate) * (1 - s.channelFeeRate);
  return Math.abs(s.netPrice - expected) <= Math.max(1, 0.015 * s.listPrice);
};

/** Ảnh chụp một dòng hàng ở một kỳ: giá thực thu về két là số duy nhất đi vào đồ thị. */
export const ItemSnapshot = z
  .object({
    volume: z.number().int().min(0),
    listPrice: Dong.min(0),
    discountRate: Ratio,
    channelFeeRate: Ratio,
    netPrice: Dong.min(0),
    unitCost: Dong.min(0),
  })
  .refine(priceCloseEnough, { message: 'netPrice lệch listPrice, chiết khấu và phí kênh' });

const SeasonShare = z
  .array(Ratio)
  .refine((a) => a.length === 4 || a.length === 12, { message: 'seasonShare 4 quý hoặc 12 tháng' })
  .refine((a) => Math.abs(a.reduce((x, y) => x + y, 0) - 1) < 1e-6, {
    message: 'seasonShare phải khép kín tổng bằng 1',
  });

export const ItemBilling = z.object({
  mode: z.enum(['on_delivery', 'upfront']),
  /** Số tháng phục vụ: doanh thu ghi nhận đều qua các tháng này khi thu tiền trước. */
  serviceMonths: z.number().int().min(1).max(24),
});

/** Đơn vị bán ra. Tên và công thức do ngành quyết định (I2). */
export const SellableItem = z.object({
  id: z.string(),
  name: z.string(),
  group: z.string(),
  channel: z.string().optional(),
  unitLabel: z.string(),
  isNew: z.boolean(),
  base: ItemSnapshot,
  plan: ItemSnapshot,
  seasonShare: SeasonShare,
  serviceCostPerUnit: Dong.default(0),
  /** Sản lượng = perUnit nhân tích các giả định (ví dụ số khách nhân sản lượng mỗi khách). */
  volumeDriver: z.object({ factors: z.array(NodeId).min(1), perUnit: z.number() }).optional(),
  billing: ItemBilling.default({ mode: 'on_delivery', serviceMonths: 1 }),
  /** Giá vốn ghi nhận theo doanh thu (học phí thu trước) thay vì theo ngày bán. */
  costFollowsRevenue: z.boolean().default(false),
  /** Chịu tỷ lệ hoàn đơn của giả định `ops.returnRate`. */
  returnable: z.boolean().default(false),
  /** Nguồn gốc dòng hàng để truy vết provenance tới từng nút. */
  source: z.enum(['import', 'ceo', 'preset']).optional(),
  batchId: z.string().optional(),
});
export type SellableItemT = z.infer<typeof SellableItem>;

/** Thị trường và tăng trưởng (I3). */
export const MarketModel = z.object({
  icp: z.array(z.object({ id: z.string(), name: z.string(), size: z.number(), fit: Ratio })),
  antiPersona: z.array(z.object({ id: z.string(), name: z.string(), reason: z.string() })),
  offer: z.array(z.object({ id: z.string(), name: z.string(), itemIds: z.array(z.string()) })),
  funnel: z.array(z.object({ stage: z.string(), count: z.number(), conv: Ratio })),
  retention: z.object({ periodMonths: z.number().int(), rate: Ratio }),
});

export const ExpandOption = z.object({
  id: z.string(),
  name: z.string(),
  addCeiling: z.number(),
  capex: Dong,
  leadMonths: z.number().int().min(0).max(12),
});

/** Ràng buộc năng lực: tên và đơn vị do ngành định. */
export const CapacityModel = z.object({
  resourceName: z.string(),
  unitLabel: z.string(),
  ceilingPerPeriod: z.number(),
  usagePerUnit: z.record(z.string(), z.number()),
  expandOptions: z.array(ExpandOption),
});
export type CapacityModelT = z.infer<typeof CapacityModel>;

export const ASSUMPTION_SOURCES = ['import', 'ceo', 'preset', 'derived'] as const;
export type ProvenanceSource = (typeof ASSUMPTION_SOURCES)[number];
/** Giả định có tên, đơn vị, biên (F13). */
export const Assumption = z
  .object({
    id: NodeId,
    label: z.string(),
    unit: z.string(),
    value: z.number(),
    min: z.number(),
    max: z.number(),
    source: z.enum(ASSUMPTION_SOURCES),
    batchId: z.string().optional(),
    note: z.string().optional(),
    /** Nguồn gốc của số: có nguồn, suy ra, anh/chị nói. Không ghi thì suy từ `source`. */
    prov: Prov.optional(),
    /** Khoảng của số. `value` là điểm giữa; kịch bản thận trọng và bứt phá dùng hai đầu. */
    range: Range.optional(),
    /** Đầu nào của khoảng là xấu hơn cho kế hoạch. Mặc định đầu thấp (doanh thu, biên). Chi phí, lãi suất, nợ: đầu cao. */
    worse: z.enum(['low', 'high']).optional(),
    /** Dòng tác động của hồ sơ (finance.interest, cost.input, revenue.price...). Giả định nào có dòng này thì dựng được điểm xem lại. */
    affects: z.string().optional(),
  })
  .refine((a) => a.min <= a.max && a.value >= a.min && a.value <= a.max, {
    message: 'giá trị giả định nằm ngoài [min, max]',
  });
export type AssumptionT = z.infer<typeof Assumption>;

export const SCENARIO_IDS = ['conservative', 'base', 'stretch', 'custom'] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];
/** Kịch bản chỉ ghi đè giả định thật. Không có hệ số nhân doanh thu. */
export const Scenario = z.object({
  id: z.enum(SCENARIO_IDS),
  label: z.string(),
  overrides: z.record(NodeId, z.number()),
});

export const RiskOpp = z.object({
  id: z.string(),
  kind: z.enum(['risk', 'opportunity']),
  title: z.string(),
  owner: z.string().optional(),
  pairId: z.string().optional(),
  probability: Ratio,
  /** `add`: cộng delta vào nút. `mul`: nhân nút với (1 + delta). */
  effect: z.object({ nodeId: NodeId, delta: z.number(), mode: z.enum(['add', 'mul']) }),
  on: z.boolean(),
});
export type RiskOppT = z.infer<typeof RiskOpp>;

export const Threshold = z.object({
  id: z.string(),
  label: z.string(),
  nodeId: NodeId,
  op: z.enum(['>=', '<=']),
  limit: z.number(),
  unit: z.string(),
  reason: z.string().optional(),
  prov: Prov.optional(),
  /** Mức do bộ máy gợi ý từ báo cáo và mốc ngành, chưa phải anh/chị chốt. */
  suggested: z.boolean().optional(),
  /** Chưa đo được (ví dụ chưa biết khách lớn nhất của tập đoàn): không tính đạt, không tính vi phạm. */
  unmeasured: z.boolean().optional(),
});
export type ThresholdT = z.infer<typeof Threshold>;

export const SixPLearning = z.object({
  id: z.string(),
  p: z.enum(['product', 'price', 'place', 'promotion', 'people', 'process']),
  lesson: z.string(),
  action: z.string(),
  nodeId: NodeId.optional(),
});

export const CalendarActivity = z.object({
  id: z.string(),
  dept: z.string(),
  label: z.string(),
  startMonth: z.number().int().min(1).max(12),
  endMonth: z.number().int().min(1).max(12),
  owner: z.string(),
  nodeIds: z.array(NodeId),
});

/** CAPEX tách khỏi OPEX bằng cờ `isCapex`, không bao giờ cộng lẫn (F10). */
export const BudgetLine = z.object({
  id: z.string(),
  activityId: z.string().optional(),
  label: z.string(),
  dept: z.string(),
  isCapex: z.boolean(),
  amount: Dong.min(0),
  startMonth: z.number().int().min(1).max(12),
  endMonth: z.number().int().min(1).max(12),
  /** Nếu có, giả định này quyết định tháng chi (dùng cho CAPEX có thể dời). */
  monthNode: NodeId.optional(),
});
export type BudgetLineT = z.infer<typeof BudgetLine>;

export const StaffDept = z.object({
  id: z.string(),
  name: z.string(),
  /** `in_unit_cost`: lương đã nằm trong giá vốn mỗi đơn vị, chỉ để theo dõi người. */
  costBucket: z.enum(['opex', 'in_unit_cost']),
  headcountBase: z.number().int().min(0),
  headcountPlan: z.number().int().min(0),
  hireMonth: z.number().int().min(1).max(12),
  monthlyCostPerHead: Dong.min(0),
});
export type StaffDeptT = z.infer<typeof StaffDept>;

export const ActualMonthSnapshot = z.object({
  month: z.number().int().min(1).max(12),
  revenue: Dong,
  cogs: Dong,
  opex: Dong,
  cashEnd: Dong,
  batchId: z.string().optional(),
});

export const DERIVED_OPS = ['ratio', 'sum', 'sub', 'mul', 'min', 'max', 'affine'] as const;
/** Nút công thức khai báo bằng dữ liệu, để ngưỡng đọc được chỉ tiêu của ngành. */
export const DerivedNode = z.object({
  id: NodeId,
  label: z.string(),
  unit: z.string(),
  op: z.enum(DERIVED_OPS),
  args: z.array(NodeId).min(1),
  scale: z.number().optional(),
  offset: z.number().optional(),
});
export type DerivedNodeT = z.infer<typeof DerivedNode>;

export const CeoOverride = z.object({
  nodeId: NodeId,
  value: z.number(),
  by: z.string(),
  at: z.string().datetime(),
  reason: z.string().optional(),
});

export const CeoTask = z.object({
  id: z.string(),
  title: z.string(),
  assignee: z.string(),
  due: z.string(),
  fromNode: NodeId.optional(),
  status: z.enum(['open', 'accepted', 'done']),
});

export const CeoMemory = z.object({
  overrides: z.array(CeoOverride),
  decisions: z.array(
    z.object({
      id: z.string(),
      at: z.string().datetime(),
      text: z.string(),
      snapshotHash: z.string(),
    }),
  ),
  notes: z.array(z.object({ id: z.string(), nodeId: NodeId.optional(), text: z.string() })),
  tasks: z.array(CeoTask),
});
export type CeoMemoryT = z.infer<typeof CeoMemory>;

/** Hợp đồng bộ chuyển đổi ngành: chỉ dữ liệu, không hàm. */
export const ArchetypeAdapter = z.object({
  archetype: Archetype,
  vocabulary: z.object({
    outputUnit: z.string(),
    customer: z.string(),
    order: z.string(),
    capacityName: z.string(),
    costOfSales: z.string(),
  }),
  bridgeKind: z.enum(['pvm', 'mrr', 'milestone']),
  capacityTemplate: CapacityModel.omit({ expandOptions: true }),
  cogsLines: z.array(z.object({ id: z.string(), label: z.string(), driver: z.string() })),
  workingCapitalTrap: z.enum([
    'receivable',
    'inventory',
    'deferred_revenue_in',
    'wip',
    'prepaid_subscription',
  ]),
  growthVariables: z.array(NodeId),
  defaultThresholds: z.array(Threshold).length(5),
  departments: z.array(z.string()).length(5),
  activityCatalog: z.array(z.object({ id: z.string(), label: z.string(), capex: z.boolean() })),
});
export type ArchetypeAdapterT = z.infer<typeof ArchetypeAdapter>;

/** Ảnh chụp AOP đã ký (Sổ 6A khóa gốc), để đối chiếu với Sổ 6B dự báo cuốn chiếu. */
export const SignedAopSnapshot = z.object({
  signedAt: z.string().datetime(),
  signedBy: z.string(),
  scenarioId: z.enum(SCENARIO_IDS),
  revenue: Dong,
  gross: Dong,
  net: Dong,
  netAnnual: Dong,
  revenueByQuarter: z.array(Dong).length(4),
  cashByMonth: z.array(Dong).length(12),
});
export type SignedAopSnapshotT = z.infer<typeof SignedAopSnapshot>;

export const Company = z.object({
  id: z.string(),
  name: z.string(),
  archetype: Archetype,
  /** Nhóm ngành của công ty thật (`SectorId`), để lời giải thích và nhãn nói đúng ngành. Bản mẫu không có. */
  sector: z.string().optional(),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isDemo: z.boolean(),
  fiscalYear: z.number().int(),
  items: z.array(SellableItem).min(1),
  market: MarketModel,
  capacity: CapacityModel,
  assumptions: z.array(Assumption),
  derived: z.array(DerivedNode).default([]),
  scenarios: z.array(Scenario),
  riskOpps: z.array(RiskOpp),
  thresholds: z.array(Threshold).length(5),
  sixP: z.array(SixPLearning).default([]),
  calendar: z.array(CalendarActivity).default([]),
  budget: z.array(BudgetLine).default([]),
  staff: z.array(StaffDept).default([]),
  actuals: z.array(ActualMonthSnapshot).default([]),
  signedAopSnapshot: SignedAopSnapshot.optional(),
  /** Earlier signed baselines, newest first, so "sign again" never loses the previous one. */
  signedAopHistory: z.array(SignedAopSnapshot).max(10).default([]),
  memory: CeoMemory,
  /** Các số gốc có nguồn và khoảng (doanh thu, số người, tiền mặt, nợ). */
  facts: z.array(Fact).optional(),
  /** Báo cáo tài chính nhiều năm (C6), mới nhất cuối. */
  history: z.array(FinYear).optional(),
  /** Mốc so sánh ngành (B19). */
  benchmarks: z.array(Bench).optional(),
  /** Khẩu vị rủi ro (D). */
  posture: Posture.optional(),
  /** Ràng buộc cứng (E). */
  caps: Caps.optional(),
  scale: ScaleInfo.optional(),
  /** Kế hoạch công ty đã công bố (C12). */
  published: PublishedPlan.optional(),
  /** Câu hỏi còn mở cho anh/chị. */
  questions: z.array(EngineQuestion).optional(),
});
export type CompanyT = z.infer<typeof Company>;
export type CompanyInput = z.input<typeof Company>;

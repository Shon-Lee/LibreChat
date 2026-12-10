import { capFirst } from './format';
import { MONTHS, monthCum, splitMonth } from './core';
import { getAdapter } from './adapters';
import { getSector } from './sector';
import { Company } from './schema';
import { assume, snap, EMPTY_MEMORY } from './preset/kit';
import { classifyScale, estimateStaff, isLargeKind, staffFloorOf } from './scale';
import { DEFAULT_BASIS, inferredProv, missingProv, ownerProv } from './prov';
import type { ProvT } from './prov';
import type { ScaleHints } from './scale';
import type { FactT, EngineQuestionT } from './ext';
import type { ArchetypeId, CompanyInput, CompanyT } from './schema';
import type { SectorProfile } from './sector';

/** Hậu tố gắn vào tên giả định khi con số là mức ước theo ngành chứ không phải số anh/chị đưa. */
export const ESTIMATE_TAG = ' (ước theo ngành)';

export const withEstimateTag = (label: string): string =>
  label.endsWith(ESTIMATE_TAG) ? label : `${label}${ESTIMATE_TAG}`;

export const withoutEstimateTag = (label: string): string =>
  label.endsWith(ESTIMATE_TAG) ? label.slice(0, -ESTIMATE_TAG.length) : label;

export interface GenericStarterInput {
  id?: string;
  name?: string;
  /** Mã nhóm ngành (`SectorId`); lệch loại hình thì dùng nhóm trung tính. */
  sector?: string;
  /** Doanh thu năm gốc, tỷ đồng. */
  revenueTy?: number | null;
  /** Biên lãi gộp, phần trăm. */
  grossMarginPct?: number | null;
  /** Tăng trưởng anh/chị nói trong lời kể. Không có thì lấy mức ước theo ngành và ghi rõ là ước. */
  growth?: number | null;
  headcount?: number | null;
  /** Gợi ý quy mô từ website hoặc hồ sơ nghiên cứu: niêm yết, tập đoàn, số nhà máy, chi nhánh, số người tối thiểu. */
  scale?: ScaleHints;
  /** Nguồn của doanh thu và số người đã đưa vào. Không ghi thì là anh/chị nói. */
  revenueProv?: ProvT;
  headcountProv?: ProvT;
}

const DEFAULT_REVENUE_TY = 20;
const LINE_SPLIT = [0.65, 0.35] as const;
/** Ít nhất mỗi tháng một đơn vị: công ty nhỏ nhận hợp đồng nhỏ hơn thay vì doanh thu dồn cục vào vài tháng. */
const MIN_LINE_VOLUME = 12;
const SEASON = [0.23, 0.24, 0.25, 0.28];
/** Lúc cao điểm dùng 85% năng lực: đủ chỗ cho mức tăng trưởng ước mà chưa vượt trần. */
const PEAK_LOAD = 0.85;
/** Lãi trước lãi vay và thuế ước cho khung chung; chi phí hoạt động là phần còn lại của lãi gộp. */
const OPERATING_MARGIN = 0.08;
const TOP_CLIENT_SHARE = 0.157;
const MILLION = 1_000_000;
/** Vay và tài sản lớn không tự đặt số: để 0 cho tới khi anh/chị nhập. */
export const NOT_COUNTED = 'Chưa tính vay và tài sản lớn, anh/chị có thì nhập';

interface ArchetypeDefaults {
  revenuePerHeadTy: number;
  /** Lương tháng mỗi người: trực tiếp, bán hàng, quản lý. */
  pay: readonly [number, number, number];
  /** Lương bộ phận trực tiếp đã nằm trong giá vốn. */
  directInUnitCost: boolean;
  /** Tiền mặt đầu năm so với doanh thu năm gốc, đủ để ngưỡng tiền mặt không vỡ ngay từ đầu. */
  cashShare: number;
}

const DEFAULTS: Record<ArchetypeId, ArchetypeDefaults> = {
  manufacturing_b2b: { revenuePerHeadTy: 0.9, pay: [9, 12, 12], directInUnitCost: true, cashShare: 0.2 },
  trade_retail: { revenuePerHeadTy: 1.8, pay: [9, 10, 12], directInUnitCost: false, cashShare: 0.2 },
  service_education: { revenuePerHeadTy: 0.7, pay: [12, 9, 11], directInUnitCost: true, cashShare: 0.25 },
  project_agency: { revenuePerHeadTy: 1, pay: [15, 14, 12], directInUnitCost: true, cashShare: 0.3 },
  saas: { revenuePerHeadTy: 1.2, pay: [30, 20, 15], directInUnitCost: false, cashShare: 0.55 },
};

const CHANNEL_FEE: Partial<Record<SectorProfile['id'], number>> = { retail: 0.1, restaurant: 0.2 };
const SECOND_LINE_UPFRONT: Partial<Record<SectorProfile['id'], number>> = {
  clinic: 6,
  spa: 6,
  service: 6,
  saas: 12,
};

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const round2 = (v: number): number => Math.round(v * 100) / 100;
const round4 = (v: number): number => Math.round(v * 10000) / 10000;

type Items = CompanyInput['items'];

function buildItems(sector: SectorProfile, revenue: number, gm: number): Items {
  return sector.lines.map((line, i) => {
    const lineRevenue = revenue * LINE_SPLIT[i];
    const volume = Math.max(MIN_LINE_VOLUME, Math.round(lineRevenue / sector.unitPrice));
    const net = lineRevenue / volume;
    const fee = i === 1 ? (CHANNEL_FEE[sector.id] ?? 0) : 0;
    const discount = 0.02;
    const list = Math.max(1, Math.round(net / ((1 - discount) * (1 - fee))));
    const shot = snap(volume, list, discount, fee, net * (1 - gm));
    const upfrontMonths =
      sector.id === 'education' ? (i === 0 ? 6 : undefined) : i === 1 ? SECOND_LINE_UPFRONT[sector.id] : undefined;
    return {
      id: `L0${i + 1}`,
      name: line.name,
      group: line.group,
      unitLabel: sector.itemUnit,
      isNew: false,
      base: shot,
      plan: shot,
      seasonShare: SEASON,
      returnable: sector.id === 'retail' && i === 1,
      ...(upfrontMonths
        ? { billing: { mode: 'upfront' as const, serviceMonths: upfrontMonths }, costFollowsRevenue: true }
        : {}),
    };
  });
}

function buildStaff(archetype: ArchetypeId, sector: SectorProfile, headcount: number): CompanyT['staff'] {
  const d = DEFAULTS[archetype];
  const direct = Math.max(0, Math.round(headcount * 0.5));
  const sales = Math.max(0, Math.round(headcount * 0.25));
  const heads = [direct, sales, Math.max(0, headcount - direct - sales)];
  return sector.staff.map((name, i) => ({
    id: `s${i + 1}`,
    name,
    costBucket: i === 0 && d.directInUnitCost ? ('in_unit_cost' as const) : ('opex' as const),
    headcountBase: heads[i],
    headcountPlan: heads[i],
    hireMonth: 1,
    monthlyCostPerHead: d.pay[i] * MILLION,
  }));
}

interface ThresholdText {
  label: string;
  reason: string;
}

function thresholds(archetype: ArchetypeId, s: SectorProfile): CompanyInput['thresholds'] {
  const adapter = getAdapter(archetype);
  if (archetype === 'saas') {
    return adapter.defaultThresholds;
  }
  const netCash = adapter.defaultThresholds[4];
  const t = (id: string, text: ThresholdText, nodeId: string, op: '>=' | '<=', limit: number, unit: string) => ({
    id,
    nodeId,
    op,
    limit,
    unit,
    ...text,
  });
  const topClient = (limit: number): CompanyInput['thresholds'][number] =>
    t(
      't4',
      {
        label: `Một ${s.customer} lớn nhất / tổng doanh thu`,
        reason: `Không để một ${s.customer} chiếm quá ${Math.round(limit * 100)}% doanh thu, tránh bị ép giá hoặc mất mối đột ngột`,
      },
      'conc.topClient',
      '<=',
      limit,
      '%',
    );
  if (archetype === 'manufacturing_b2b') {
    return [
      t('t1', { label: 'Tiền mặt đủ chi', reason: `Giữ tối thiểu 2 tháng chi phí vận hành và tiền mua ${s.input} để không phải dừng sản xuất` }, 'cash.minRunwayMonths', '>=', 2, 'tháng'),
      t('t2', { label: `Nợ ${s.customer} quá hạn / tổng phải thu`, reason: `Nợ quá hạn vượt 8% báo hiệu ${s.customer} đang chiếm dụng vốn lưu động` }, 'ar.overdueShare', '<=', 0.08, '%'),
      t('t3', { label: s.kpi?.t3 ?? 'Thời gian dừng máy để chuyển đơn', reason: 'Thời gian dừng vượt 12% làm hụt công suất thực chạy và giảm lãi trên mỗi đơn hàng' }, 'ops.changeoverShare', '<=', 0.12, '%'),
      topClient(0.25),
      netCash,
    ];
  }
  if (archetype === 'trade_retail') {
    const byChannel = Boolean(s.kpi?.t4);
    return [
      t('t1', { label: 'Tiền mặt đủ chi', reason: `Đệm tiền mặt tối thiểu 2 tháng đủ trả chi phí cố định và tiền nhập ${s.input}` }, 'cash.minRunwayMonths', '>=', 2, 'tháng'),
      t('t2', { label: `Tỷ lệ ${s.stock} hư hao hoặc khó bán`, reason: `Vượt 8% thì tiền mặt bị khóa trong ${s.stock} và phải bỏ đi hoặc bán lỗ` }, 'wc.deadStockRate', '<=', 0.08, '%'),
      t('t3', { label: s.kpi?.t3 ?? 'Hàng bị trả lại', reason: 'Vượt 6% thì mất phí giao hàng hai chiều và hư hỏng hàng' }, 'ops.returnRate', '<=', 0.06, '%'),
      byChannel
        ? t('t4', { label: s.kpi?.t4 ?? '', reason: 'Một kênh bán ngoài không vượt 40% doanh thu để phí và chính sách của kênh không quyết định phần lãi' }, 'conc.topChannel', '<=', 0.4, '%')
        : topClient(0.3),
      netCash,
    ];
  }
  if (archetype === 'service_education') {
    return [
      t('t1', { label: 'Tiền mặt đủ chi', reason: `Giữ tối thiểu 3 tháng lương và tiền thuê mặt bằng để qua mùa vắng ${s.customer}` }, 'cash.minRunwayMonths', '>=', 3, 'tháng'),
      t('t2', { label: s.kpi?.t2 ?? 'Lấp đầy giờ phục vụ', reason: 'Dưới 70% thì doanh thu không đủ bù lương và tiền thuê cố định' }, 'capacity.fillRate', '>=', 0.7, '%'),
      t('t3', { label: s.kpi?.t3 ?? 'Khách quay lại', reason: 'Trên 60% giữ chi phí tìm khách mới trong ngưỡng có lãi' }, 'retention.renewRate', '>=', 0.6, '%'),
      t('t4', { label: `${s.kpi?.t4 ?? 'Tiền khách trả trước'} không vượt 75% tiền mặt đang có`, reason: 'Tiền mặt luôn phủ đủ phần dịch vụ khách đã trả trước, kèm tối thiểu 25% đệm vốn tự có' }, 'wc.deferredShareOfCash', '<=', 0.75, '%'),
      netCash,
    ];
  }
  return [
    t('t1', { label: 'Tiền mặt đủ chi', reason: `Đệm tối thiểu 3 tháng lương khi ${s.customer} chậm thanh toán` }, 'cash.minRunwayMonths', '>=', 3, 'tháng'),
    t('t2', { label: s.kpi?.t2 ?? 'Tỷ lệ giờ tính phí được', reason: 'Dưới 70% thì quỹ lương cố định ăn hết phần lãi hợp đồng' }, 'capacity.util', '>=', 0.7, '%'),
    t('t3', { label: s.kpi?.t3 ?? 'Việc phát sinh không tính thêm phí', reason: 'Vượt 10% thì vỡ tiến độ và lỗ trên hợp đồng' }, 'project.scopeCreepPct', '<=', 0.1, '%'),
    topClient(0.3),
    netCash,
  ];
}

function archetypeAssumptions(archetype: ArchetypeId, s: SectorProfile, revenue: number): CompanyInput['assumptions'] {
  const est = 'Ước theo ngành';
  const kpi = (id: string, label: string, unit: string, value: number, min: number, max: number) =>
    assume(id, label, unit, value, min, max, est);
  const inputCost = (share: number) => [
    assume('input_cost_delta', `Giá ${s.input} tăng`, 'ratio', 0, -0.3, 0.5),
    kpi('input_cost_share', `Tỷ trọng ${s.input} trên giá vốn`, 'ratio', share, 0, 1),
    kpi('input_cost_passthrough', `Phần giá ${s.input} tăng đẩy sang ${s.priceWord}`, 'ratio', 0.5, 0, 1),
  ];
  if (archetype === 'manufacturing_b2b') {
    return [
      ...inputCost(0.6),
      kpi('dso_days', `Số ngày ${s.customer} trả tiền sau giao hàng`, 'ngày', 30, 0, 120),
      kpi('dso_days_current', `Số ngày ${s.customer} trả tiền hiện tại`, 'ngày', 30, 0, 120),
      kpi('dio_days', `Số ngày dự trữ ${s.stock} trong kho`, 'ngày', 20, 0, 120),
      kpi('dio_days_current', `Số ngày dự trữ ${s.stock} hiện tại`, 'ngày', 20, 0, 120),
      kpi('dpo_days', 'Số ngày trả tiền nhà cung cấp', 'ngày', 30, 0, 90),
      kpi('ops.changeoverShare', s.kpi?.t3 ?? 'Thời gian dừng máy để chuyển đơn', 'ratio', 0.08, 0, 0.5),
    ];
  }
  if (archetype === 'trade_retail') {
    const dso = s.id === 'distribution' ? 30 : s.id === 'agri_trade' ? 15 : 5;
    const dio = s.id === 'restaurant' ? 5 : s.id === 'agri_trade' ? 45 : 30;
    return [
      ...inputCost(s.id === 'restaurant' ? 0.8 : 0.9),
      kpi('dso_days', `Số ngày ${s.customer} trả tiền`, 'ngày', dso, 0, 90),
      kpi('dio_days', `Số ngày ${s.stock} nằm trong kho`, 'ngày', dio, 0, 180),
      kpi('dio_days_current', `Số ngày ${s.stock} nằm trong kho hiện tại`, 'ngày', dio, 0, 180),
      kpi('dpo_days', 'Số ngày trả tiền nhà cung cấp', 'ngày', 20, 0, 90),
      kpi('wc.deadStockRate', `Tỷ lệ ${s.stock} hư hao hoặc khó bán`, 'ratio', 0.04, 0, 0.5),
      kpi('wc.deadStockRateCurrent', `Tỷ lệ ${s.stock} hư hao hoặc khó bán hiện tại`, 'ratio', 0.04, 0, 0.5),
      kpi('ops.returnRate', s.kpi?.t3 ?? 'Hàng bị trả lại', 'ratio', 0.02, 0, 0.3),
    ];
  }
  if (archetype === 'service_education') {
    return [
      kpi('capacity.fillRate', s.kpi?.t2 ?? 'Lấp đầy giờ phục vụ', 'ratio', 0.75, 0, 1),
      kpi('retention.renewRate', s.kpi?.t3 ?? 'Khách quay lại', 'ratio', 0.62, 0, 1),
    ];
  }
  if (archetype === 'project_agency') {
    const span = Math.max(1e9, Math.round(revenue * 0.5));
    return [
      kpi('dso_days', `Số ngày ${s.customer} thanh toán`, 'ngày', 45, 0, 180),
      kpi('dso_days_current', `Số ngày ${s.customer} thanh toán hiện tại`, 'ngày', 45, 0, 180),
      kpi('project.scopeCreepPct', s.kpi?.t3 ?? 'Việc phát sinh không tính thêm phí', 'ratio', 0.06, 0, 0.4),
      assume('ms.scopeChange', 'Giá trị phụ lục mở rộng hợp đồng', 'dong', 0, -span, span),
      assume('ms.milestoneShift', 'Doanh thu dời mốc nghiệm thu', 'dong', 0, -span, span),
      assume('ms.billableExtra', 'Doanh thu làm thêm ngoài kế hoạch', 'dong', 0, -span, span),
    ];
  }
  return [
    kpi('retention.monthlyChurn', 'Tỷ lệ khách rời bỏ hằng tháng', 'ratio', 0.02, 0, 0.15),
    kpi('unit.cacPaybackMonths', 'Số tháng thu hồi chi phí tìm khách', 'tháng', 12, 1, 36),
    kpi('unit.nrr', 'Tỷ lệ giữ doanh thu ròng sau mở rộng', 'ratio', 1.02, 0.5, 1.6),
  ];
}

type RiskInput = CompanyInput['riskOpps'][number];

function risks(archetype: ArchetypeId, s: SectorProfile): RiskInput[] {
  const r = (
    id: string,
    kind: 'risk' | 'opportunity',
    title: string,
    owner: string,
    probability: number,
    nodeId: string,
    delta: number,
  ): RiskInput => ({ id, kind, title, owner, probability, effect: { nodeId, delta, mode: 'add' }, on: false });
  const { roles } = s;
  const more = r('o2', 'opportunity', `Bán thêm 5% cho ${s.customer} hiện có`, roles.sales, 0.35, 'existing_growth_delta', 0.05);
  if (archetype === 'manufacturing_b2b') {
    return [
      r('r1', 'risk', `Giá ${s.input} tăng 8%`, roles.buy, 0.3, 'input_cost_delta', 0.08),
      r('r2', 'risk', `${capFirst(s.customer)} lớn nhất chậm trả thêm 15 ngày`, roles.finance, 0.3, 'dso_days', 15),
      r('r3', 'risk', `Đơn của ${s.customer} hiện có giảm 10%`, roles.sales, 0.25, 'existing_growth_delta', -0.1),
      r('o1', 'opportunity', `Thương lượng giảm giá ${s.input} 3%`, roles.buy, 0.3, 'input_cost_delta', -0.03),
      more,
    ];
  }
  if (archetype === 'trade_retail') {
    return [
      r('r1', 'risk', `Giá ${s.input} tăng 6%`, roles.buy, 0.3, 'input_cost_delta', 0.06),
      r('r2', 'risk', `Tỷ lệ ${s.stock} hư hao hoặc khó bán tăng 3 điểm phần trăm`, roles.ops, 0.3, 'wc.deadStockRate', 0.03),
      r('r3', 'risk', `Sức mua của ${s.customer} giảm 8%`, roles.sales, 0.25, 'existing_growth_delta', -0.08),
      r('o1', 'opportunity', `Thương lượng giảm giá ${s.input} 3%`, roles.buy, 0.3, 'input_cost_delta', -0.03),
      more,
    ];
  }
  if (archetype === 'service_education') {
    return [
      r('r1', 'risk', `${s.kpi?.t2 ?? 'Lấp đầy giờ phục vụ'} giảm 8 điểm phần trăm`, roles.ops, 0.3, 'capacity.fillRate', -0.08),
      r('r2', 'risk', `${s.kpi?.t3 ?? 'Khách quay lại'} giảm 8 điểm phần trăm`, roles.sales, 0.3, 'retention.renewRate', -0.08),
      r('r3', 'risk', `Số ${s.customer} mới giảm 8%`, roles.sales, 0.25, 'existing_growth_delta', -0.08),
      r('o1', 'opportunity', `${s.kpi?.t3 ?? 'Khách quay lại'} tăng 5 điểm phần trăm`, roles.sales, 0.3, 'retention.renewRate', 0.05),
      more,
    ];
  }
  if (archetype === 'project_agency') {
    return [
      r('r1', 'risk', `${capFirst(s.customer)} chậm thanh toán thêm 15 ngày`, roles.finance, 0.35, 'dso_days', 15),
      r('r2', 'risk', `${s.kpi?.t3 ?? 'Việc phát sinh không tính thêm phí'} tăng 4 điểm phần trăm`, roles.ops, 0.3, 'project.scopeCreepPct', 0.04),
      r('r3', 'risk', `Số ${s.itemUnit} giảm 10%`, roles.sales, 0.25, 'existing_growth_delta', -0.1),
      r('o1', 'opportunity', `${capFirst(s.customer)} trả sớm hơn 10 ngày`, roles.finance, 0.25, 'dso_days', -10),
      more,
    ];
  }
  return [
    r('r1', 'risk', 'Tỷ lệ khách rời bỏ hằng tháng tăng 1 điểm phần trăm', roles.sales, 0.3, 'retention.monthlyChurn', 0.01),
    r('r2', 'risk', 'Thời gian thu hồi chi phí tìm khách dài thêm 3 tháng', roles.sales, 0.3, 'unit.cacPaybackMonths', 3),
    r('r3', 'risk', `Số ${s.itemUnit} mới giảm 10%`, roles.sales, 0.25, 'existing_growth_delta', -0.1),
    r('o1', 'opportunity', 'Khách hiện có mua thêm, doanh thu giữ lại tăng 5 điểm phần trăm', roles.sales, 0.3, 'unit.nrr', 0.05),
    more,
  ];
}

function derived(archetype: ArchetypeId, s: SectorProfile): CompanyInput['derived'] {
  if (archetype === 'saas') {
    return [];
  }
  const out: NonNullable<CompanyInput['derived']> = [
    { id: 'conc.topClient', label: `Một ${s.customer} lớn nhất / tổng doanh thu`, unit: 'ratio', op: 'ratio', args: ['top_client_revenue', 'pl.revenue'] },
  ];
  if (archetype === 'manufacturing_b2b') {
    out.push({ id: 'ar.overdueShare', label: `Nợ ${s.customer} quá hạn / tổng phải thu`, unit: 'ratio', op: 'affine', args: ['dso_days'], scale: 0.0048, offset: -0.102 });
  }
  if (archetype === 'trade_retail' && s.kpi?.t4) {
    out.push(
      { id: 'channel.store.revenue', label: s.lines[0].group, unit: 'dong', op: 'sum', args: ['item.l01.revenue'] },
      { id: 'channel.topExternal.revenue', label: s.lines[1].group, unit: 'dong', op: 'sum', args: ['item.l02.revenue'] },
      { id: 'conc.topChannel', label: s.kpi.t4, unit: 'ratio', op: 'ratio', args: ['channel.topExternal.revenue', 'pl.revenue'] },
    );
  }
  return out;
}

interface StartFactsInput {
  revenueTy: number;
  revenueTold: boolean;
  revenueProv?: ProvT;
  headcount: number;
  staffTold: boolean;
  staffProv: ProvT;
  archetype: ArchetypeId;
}

/** Hai số gốc của khung: doanh thu và số người, mỗi số ghi rõ ai đưa hay bộ máy ước theo cơ sở nào. */
function startFacts(i: StartFactsInput): FactT[] {
  const revenueProv =
    i.revenueTold || i.revenueProv
      ? (i.revenueProv ?? ownerProv())
      : inferredProv(`${DEFAULT_BASIS}, chưa có doanh thu thật để thay`);
  return [
    { key: 'revenue', label: 'Doanh thu năm gốc', unit: 'dong', value: Math.round(i.revenueTy * 1e9), prov: revenueProv },
    {
      key: 'staff',
      label: 'Số nhân sự',
      unit: 'count',
      value: i.headcount > 0 ? i.headcount : null,
      prov: i.headcount > 0 ? i.staffProv : i.staffTold ? ownerProv() : i.staffProv,
    },
  ];
}

/** Số chưa có thì hỏi anh/chị, không điền thay. */
function startQuestions(revenueTold: boolean, hasStaff: boolean): EngineQuestionT[] {
  const out: EngineQuestionT[] = [];
  if (!revenueTold) {
    out.push({
      id: 'q-revenue',
      elementId: 'C1',
      question: 'Doanh thu năm vừa rồi khoảng bao nhiêu? Anh/chị có thể nói một khoảng, ví dụ 8 đến 12 tỷ.',
      why: 'Doanh thu đang chạy theo số làm việc của ngành, chưa phải số của công ty.',
      acceptsRange: true,
    });
  }
  if (!hasStaff) {
    out.push({
      id: 'q-staff',
      elementId: 'C3',
      question: 'Công ty hiện có khoảng bao nhiêu người?',
      why: 'Chưa có số người nên chưa tính quỹ lương và chưa chia việc cho từng bộ phận. Em chưa đoán số người thay anh/chị.',
      acceptsRange: true,
    });
  }
  return out;
}

/**
 * Khung công ty thật theo ngành: hai dòng hàng hiện có, không mảng mới, không mặt hàng mới,
 * không khoản đầu tư lớn. Lời theo nhóm ngành, người phụ trách ghi bằng chức danh, và mọi con số
 * không đến từ anh/chị đều mang nhãn ước theo ngành.
 */
export function genericStarter(archetype: ArchetypeId, input: GenericStarterInput = {}): CompanyT {
  const s = getSector(input.sector, archetype);
  const d = DEFAULTS[archetype];
  const hints = input.scale ?? {};
  const kind = classifyScale(hints);
  const revenueTold = Boolean(input.revenueTy && input.revenueTy > 0);
  // Chưa có doanh thu: số làm việc theo ngành, nâng lên theo số người, nhà máy, chi nhánh đã nêu để không thấp hơn quy mô thật.
  const revenueTy = revenueTold
    ? (input.revenueTy as number)
    : Math.max(DEFAULT_REVENUE_TY, staffFloorOf(hints) * d.revenuePerHeadTy);
  const revenue = Math.round(revenueTy * 1e9);
  const gm = clamp((input.grossMarginPct ?? s.grossMargin) / 100, 0.01, 0.88);
  const told = typeof input.growth === 'number' && Number.isFinite(input.growth);
  const growth = clamp(told ? (input.growth as number) : s.growth, -0.3, 0.5);
  const staffTold = Boolean(input.headcount && input.headcount > 0);
  const staffEstimate = staffTold ? null : estimateStaff(revenueTy, d.revenuePerHeadTy, hints, revenueTold);
  const headcount = staffTold ? Math.round(input.headcount as number) : (staffEstimate?.value ?? 0);
  const staffProv: ProvT = staffTold
    ? (input.headcountProv ?? ownerProv())
    : (staffEstimate as NonNullable<typeof staffEstimate>).prov;

  const items = buildItems(s, revenue, gm);
  // Đơn vị nhỏ hơn giá ước của ngành (hợp đồng nhỏ) dùng ít năng lực hơn theo cùng tỷ lệ.
  const usagePerUnit: Record<string, number> = {};
  for (const it of items) {
    usagePerUnit[it.id] = round4(s.capacity.usage * Math.min(1, it.base.netPrice / s.unitPrice));
  }
  // Trần theo đúng tháng bận nhất máy tính sẽ chia ra, kể cả khi cả năm chỉ có vài hợp đồng.
  const cum = monthCum(SEASON);
  const lift = 1 + Math.max(0, growth);
  const monthUse = (k: number): number =>
    items.reduce((sum, it) => sum + splitMonth(Math.round(it.plan.volume * lift), cum, k) * usagePerUnit[it.id], 0);
  const peakMonthUse = Math.max(...MONTHS.map(monthUse));
  const ceiling = Math.max(10, Math.round(peakMonthUse / PEAK_LOAD));

  const gross = revenue * gm;
  const staff = buildStaff(archetype, s, headcount);
  const staffOpex = staff
    .filter((dept) => dept.costBucket === 'opex')
    .reduce((sum, dept) => sum + dept.headcountBase * dept.monthlyCostPerHead * 12, 0);
  const opexBudget = Math.max(
    3,
    Math.round(Math.max(gross * 0.1, gross - staffOpex - revenue * OPERATING_MARGIN)),
  );
  const budgetShares = [0.45, 0.35, 0.2];
  const budgetLabels = [s.budget[0], s.budget[1], 'Phần mềm, văn phòng phẩm và chi phí chung'];
  const budgetDepts = [s.staff[2], s.staff[1], s.staff[2]];
  const budget = budgetShares.map((share, i) => ({
    id: `b${i + 1}`,
    label: budgetLabels[i],
    dept: budgetDepts[i],
    isCapex: false,
    amount: Math.max(1, Math.round(opexBudget * share)),
    startMonth: 1,
    endMonth: 12,
  }));

  const growthLabel = `Tăng trưởng số ${s.itemUnit} so với năm gốc`;
  const big = (v: number, k = 4) => Math.max(1e9, Math.round(v * k));
  const openingCash = Math.round(revenue * d.cashShare);
  const large = isLargeKind(kind);
  // Khách lớn nhất của công ty niêm yết hoặc tập đoàn chưa biết thì để 0 và không đo, không bịa 15,7%.
  const topClient = large ? 0 : Math.round(revenue * TOP_CLIENT_SHARE);
  const est = 'Ước theo ngành';
  const assumptions: CompanyInput['assumptions'] = [
    assume('price_delta', `Chênh ${s.priceWord} so với năm gốc`, 'ratio', 0, -0.2, 0.3),
    {
      ...assume('existing_growth_delta', told ? growthLabel : withEstimateTag(growthLabel), 'ratio', round2(growth), -0.3, 0.5),
      ...(told ? {} : { note: est }),
    },
    ...archetypeAssumptions(archetype, s, revenue),
    assume('tax_rate', 'Thuế thu nhập doanh nghiệp', 'ratio', 0.2, 0, 0.4),
    assume('interest_rate', 'Lãi suất vay', 'ratio', 0.09, 0, 0.3, est),
    { ...assume('debt_balance', 'Dư nợ vay', 'dong', 0, 0, big(revenue, 2), NOT_COUNTED), prov: missingProv(NOT_COUNTED) },
    {
      ...assume('depreciation_annual', 'Khấu hao tài sản hiện có', 'dong', 0, 0, big(revenue, 0.5), NOT_COUNTED),
      prov: missingProv(NOT_COUNTED),
    },
    assume('capex_life_years', 'Số năm khấu hao đầu tư mới', 'năm', 7, 1, 30),
    assume('opening_cash', withEstimateTag('Tiền mặt đầu năm'), 'dong', openingCash, 0, big(openingCash)),
    assume('other_income', 'Thu nhập khác', 'dong', 0, 0, big(revenue, 0.2)),
    assume('opex_adjustment', 'Điều chỉnh chi phí vận hành', 'dong', 0, -big(revenue, 0.2), big(revenue, 0.2)),
    assume('payroll_delta', 'Chênh quỹ lương', 'ratio', 0, -0.2, 0.3),
    large
      ? {
          ...assume('top_client_revenue', `Doanh thu ${s.customer} lớn nhất`, 'dong', 0, 0, big(revenue, 1)),
          prov: missingProv(`chưa biết ${s.customer} lớn nhất, cần số công bố hoặc anh/chị cho`),
        }
      : assume('top_client_revenue', withEstimateTag(`Doanh thu ${s.customer} lớn nhất`), 'dong', topClient, 0, big(topClient, 5)),
    assume('expand.more', `Tháng ${s.expand.toLowerCase()} (0 là chưa làm)`, 'tháng', 0, 0, 12),
  ];

  const icpSize = Math.max(10, Math.round(items.reduce((sum, it) => sum + it.base.volume, 0) / 6));
  const draft: CompanyInput = {
    id: input.id ?? `company-${archetype}`,
    name: input.name?.trim() || capFirst(s.industry),
    archetype,
    sector: s.id,
    asOf: '2026-11-30',
    isDemo: false,
    fiscalYear: 2027,
    items,
    market: {
      icp: [{ id: 'icp1', name: s.customers, size: icpSize, fit: 0.7 }],
      antiPersona: [{ id: 'ap1', name: `${capFirst(s.customer)} trả chậm và ép giá`, reason: 'Giữ vốn lưu động lâu và làm mỏng biên lãi' }],
      offer: [{ id: 'of1', name: s.lines[0].name, itemIds: ['L01'] }],
      funnel: [
        { stage: 'Biết đến', count: Math.round(icpSize * 5), conv: 0.4 },
        { stage: 'Hỏi giá', count: Math.round(icpSize * 2), conv: 0.5 },
        { stage: 'Mua', count: icpSize, conv: 0.6 },
      ],
      retention: { periodMonths: 12, rate: 0.6 },
    },
    capacity: {
      resourceName: s.capacity.resourceName,
      unitLabel: s.capacity.unitLabel,
      ceilingPerPeriod: ceiling,
      usagePerUnit,
      expandOptions: [
        { id: 'more', name: s.expand, addCeiling: Math.max(1, Math.round(ceiling * 0.2)), capex: Math.round(revenue * 0.03), leadMonths: 2 },
      ],
    },
    assumptions,
    derived: derived(archetype, s),
    scenarios: [
      { id: 'conservative', label: 'Thận trọng', overrides: { existing_growth_delta: round2(clamp(growth - 0.05, -0.3, 0.5)), price_delta: -0.02 } },
      { id: 'base', label: 'Chuẩn', overrides: {} },
      { id: 'stretch', label: 'Bứt phá', overrides: { existing_growth_delta: round2(clamp(growth + 0.05, -0.3, 0.5)) } },
    ],
    riskOpps: risks(archetype, s),
    thresholds: thresholds(archetype, s).map((t) =>
      large && t.nodeId === 'conc.topClient'
        ? { ...t, unmeasured: true, reason: `${t.reason}. Chưa biết ${s.customer} lớn nhất nên chưa đo` }
        : t,
    ),
    sixP: [],
    calendar: [
      { id: 'c1', dept: s.staff[1], label: `Rà soát ${s.priceWord} theo chi phí mỗi quý`, startMonth: 1, endMonth: 12, owner: s.roles.sales, nodeIds: ['price_delta'] },
      { id: 'c2', dept: s.staff[2], label: 'Đối chiếu công nợ và tiền mặt hằng tháng', startMonth: 1, endMonth: 12, owner: s.roles.finance, nodeIds: ['opening_cash'] },
      { id: 'c3', dept: s.staff[0], label: `Lên kế hoạch ${s.capacity.resourceName} cho quý cao điểm`, startMonth: 8, endMonth: 9, owner: s.roles.ops, nodeIds: ['existing_growth_delta'] },
    ],
    budget,
    staff,
    actuals: [],
    memory: EMPTY_MEMORY(),
    scale: {
      kind,
      ...(hints.staffFloor ? { staffFloor: Math.round(hints.staffFloor) } : {}),
      ...(hints.factories ? { factories: Math.round(hints.factories) } : {}),
      ...(hints.branches ? { branches: Math.round(hints.branches) } : {}),
    },
    facts: startFacts({ revenueTy, revenueTold, revenueProv: input.revenueProv, headcount, staffTold, staffProv, archetype }),
    questions: startQuestions(revenueTold, headcount > 0),
  };
  return Company.parse(draft);
}

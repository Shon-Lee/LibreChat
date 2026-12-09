import { fmtByUnit, fmtMoney, fmtMonths, fmtPct } from './format';
import { ArchetypeAdapter } from './schema';
import { getSector } from './sector';
import type { ArchetypeAdapterT, ArchetypeId, CompanyT, ThresholdT } from './schema';

const t = (
  id: string,
  label: string,
  nodeId: string,
  op: '>=' | '<=',
  limit: number,
  unit: string,
  reason: string,
) => ({ id, label, nodeId, op, limit, unit, reason });

const netCash = t(
  't5',
  'Dòng tiền cả năm không âm',
  'cash.netAnnual',
  '>=',
  0,
  'đồng',
  'Tổng dòng tiền ròng cả năm phải từ 0 đồng trở lên để không ăn lẹm vốn gốc',
);

const RAW: Record<ArchetypeId, ArchetypeAdapterT> = {
  manufacturing_b2b: {
    archetype: 'manufacturing_b2b',
    vocabulary: {
      outputUnit: 'thùng',
      customer: 'khách',
      order: 'đơn hàng',
      capacityName: 'giờ máy',
      costOfSales: 'giá vốn xưởng',
    },
    bridgeKind: 'pvm',
    capacityTemplate: {
      resourceName: 'giờ máy',
      unitLabel: 'giờ',
      ceilingPerPeriod: 1000,
      usagePerUnit: {},
    },
    cogsLines: [
      { id: 'paper', label: 'Giấy cuộn', driver: 'tấn giấy' },
      { id: 'ink', label: 'Mực và keo phủ', driver: 'thùng' },
      { id: 'labor', label: 'Lương xưởng', driver: 'giờ máy' },
    ],
    workingCapitalTrap: 'receivable',
    growthVariables: ['cold_customers', 'existing_growth_delta', 'price_delta'],
    defaultThresholds: [
      t('t1', 'Tiền mặt đủ chi', 'cash.minRunwayMonths', '>=', 2, 'tháng', 'Giữ tối thiểu 2 tháng chi phí vận hành và nguyên liệu để không đứt lịch chạy xưởng'),
      t('t2', 'Nợ khách quá hạn / tổng phải thu', 'ar.overdueShare', '<=', 0.08, '%', 'Nợ quá hạn vượt 8% báo hiệu đại lý hoặc khách sỉ đang chiếm dụng vốn lưu động'),
      t('t3', 'Tỷ lệ giờ đổi khuôn', 'ops.changeoverShare', '<=', 0.12, '%', 'Dừng máy đổi khuôn vượt 12% làm hụt công suất thực chạy và làm giảm lãi trên mỗi đơn hàng'),
      t('t4', 'Một khách lớn nhất / tổng doanh thu', 'conc.topClient', '<=', 0.25, '%', 'Không để một khách hàng chiếm quá 25% doanh thu tránh rủi ro ép giá hoặc mất đơn đột ngột'),
      netCash,
    ],
    departments: ['Kinh doanh', 'Kỹ thuật mẫu', 'Sản xuất', 'Mua hàng và kho', 'Tài chính'],
    activityCatalog: [
      { id: 'sample_48h', label: 'Mẫu thử 48 giờ', capex: false },
      { id: 'trade_show', label: 'Hội chợ ngành', capex: false },
      { id: 'coating_cluster', label: 'Cụm phủ chống ẩm', capex: true },
    ],
  },
  trade_retail: {
    archetype: 'trade_retail',
    vocabulary: {
      outputUnit: 'đơn',
      customer: 'người mua',
      order: 'giỏ hàng',
      capacityName: 'sức chứa kho',
      costOfSales: 'giá vốn hàng bán',
    },
    bridgeKind: 'pvm',
    capacityTemplate: {
      resourceName: 'sức chứa kho',
      unitLabel: 'đơn',
      ceilingPerPeriod: 100000,
      usagePerUnit: {},
    },
    cogsLines: [
      { id: 'goods', label: 'Giá vốn hàng', driver: 'đơn' },
      { id: 'channel', label: 'Phí sàn và kênh', driver: 'đơn' },
      { id: 'ship', label: 'Vận chuyển', driver: 'đơn' },
    ],
    workingCapitalTrap: 'inventory',
    growthVariables: ['stores.count', 'channel.online.orders', 'ops.returnRate'],
    defaultThresholds: [
      t('t1', 'Tiền mặt đủ chi', 'cash.minRunwayMonths', '>=', 2, 'tháng', 'Đệm tiền mặt tối thiểu 2 tháng đủ trả tiền thuê mặt bằng và lô hàng gối đầu'),
      t('t2', 'Tồn kho chết', 'wc.deadStockRate', '<=', 0.08, '%', 'Hàng chậm luân chuyển quá 8% khóa chặt tiền mặt và buộc phải xả lỗ cuối mùa'),
      t('t3', 'Hoàn đơn', 'ops.returnRate', '<=', 0.06, '%', 'Hoàn đơn vượt 6% làm mất hai chiều phí vận chuyển và hư hỏng bao bì hàng hóa'),
      t('t4', 'Phụ thuộc một sàn/kênh ngoài', 'conc.topChannel', '<=', 0.4, '%', 'Một sàn hoặc kênh phân phối ngoài không vượt 40% doanh thu (cửa hàng và web tự vận hành không tính vào kênh ngoài)'),
      netCash,
    ],
    departments: ['Mua hàng', 'Kho', 'Vận hành cửa hàng', 'Marketing', 'Tài chính'],
    activityCatalog: [
      { id: 'sale_season', label: 'Đợt khuyến mãi mùa', capex: false },
      { id: 'new_store', label: 'Mở cửa hàng mới', capex: true },
    ],
  },
  service_education: {
    archetype: 'service_education',
    vocabulary: {
      outputUnit: 'học viên',
      customer: 'phụ huynh',
      order: 'ghi danh',
      capacityName: 'ghế lớp',
      costOfSales: 'chi phí giảng dạy',
    },
    bridgeKind: 'pvm',
    capacityTemplate: {
      resourceName: 'ghế lớp',
      unitLabel: 'ghế',
      ceilingPerPeriod: 480,
      usagePerUnit: {},
    },
    cogsLines: [
      { id: 'teacher', label: 'Lương giảng viên', driver: 'giờ dạy' },
      { id: 'rent', label: 'Thuê cơ sở', driver: 'tháng' },
    ],
    workingCapitalTrap: 'deferred_revenue_in',
    growthVariables: ['classes.new', 'capacity.fillRate', 'retention.renewRate'],
    defaultThresholds: [
      t('t1', 'Tiền mặt đủ chi', 'cash.minRunwayMonths', '>=', 3, 'tháng', 'Giữ tối thiểu 3 tháng lương giảng viên và tiền thuê cơ sở qua mùa thấp điểm tuyển sinh'),
      t('t2', 'Lấp đầy lớp', 'capacity.fillRate', '>=', 0.7, '%', 'Lớp dưới 70% sĩ số không đủ bù định phí giảng viên và phòng học'),
      t('t3', 'Học tiếp', 'retention.renewRate', '>=', 0.6, '%', 'Tỷ lệ tái ghi danh trên 60% giữ chi phí tuyển sinh trong ngưỡng có lãi'),
      t('t4', 'Học phí thu trước không vượt 75% tiền mặt đang có', 'wc.deferredShareOfCash', '<=', 0.75, '%', 'Đảm bảo tiền mặt trong két luôn phủ 100% nghĩa vụ dạy cho học phí đã thu trước kèm tối thiểu 25% đệm vốn tự có'),
      netCash,
    ],
    departments: ['Tuyển sinh', 'Học thuật', 'Vận hành cơ sở', 'Marketing', 'Tài chính'],
    activityCatalog: [
      { id: 'open_class', label: 'Mở lớp mới', capex: false },
      { id: 'new_branch', label: 'Cơ sở mới', capex: true },
    ],
  },
  project_agency: {
    archetype: 'project_agency',
    vocabulary: {
      outputUnit: 'dự án',
      customer: 'khách hàng',
      order: 'hợp đồng',
      capacityName: 'giờ tính phí',
      costOfSales: 'chi phí thực hiện',
    },
    bridgeKind: 'milestone',
    capacityTemplate: {
      resourceName: 'giờ tính phí',
      unitLabel: 'giờ',
      ceilingPerPeriod: 3200,
      usagePerUnit: {},
    },
    cogsLines: [
      { id: 'staff', label: 'Nhân sự dự án', driver: 'giờ' },
      { id: 'sub', label: 'Thầu phụ', driver: 'hợp đồng' },
    ],
    workingCapitalTrap: 'wip',
    growthVariables: ['funnel.winRate', 'project.avgValue', 'project.scopeCreepPct'],
    defaultThresholds: [
      t('t1', 'Tiền mặt đủ chi', 'cash.minRunwayMonths', '>=', 3, 'tháng', 'Đệm tối thiểu 3 tháng quỹ lương chuyên gia khi khách dời ký biên bản nghiệm thu'),
      t('t2', 'Tỷ lệ giờ tính phí được', 'capacity.util', '>=', 0.7, '%', 'Hiệu suất giờ tính phí dưới 70% khiến quỹ lương cố định ăn hết phần lãi hợp đồng'),
      t('t3', 'Việc phát sinh không tính thêm phí', 'project.scopeCreepPct', '<=', 0.1, '%', 'Phần việc phát sinh không thu thêm phí vượt 10% làm vỡ tiến độ và gây lỗ trên dự án'),
      t('t4', 'Một khách lớn nhất / tổng doanh thu', 'conc.topClient', '<=', 0.3, '%', 'Một chủ đầu tư chiếm quá 30% doanh thu gây nguy cơ hụt tải lớn khi kết thúc dự án'),
      netCash,
    ],
    departments: ['Bán hàng', 'Thực hiện dự án', 'Thiết kế', 'Điều phối', 'Tài chính'],
    activityCatalog: [{ id: 'pitch', label: 'Đấu thầu và đề xuất', capex: false }],
  },
  saas: {
    archetype: 'saas',
    vocabulary: {
      outputUnit: 'thuê bao',
      customer: 'khách',
      order: 'đăng ký',
      capacityName: 'hạ tầng',
      costOfSales: 'chi phí vận hành dịch vụ',
    },
    bridgeKind: 'mrr',
    capacityTemplate: {
      resourceName: 'hạ tầng',
      unitLabel: 'đơn vị tải',
      ceilingPerPeriod: 100000,
      usagePerUnit: {},
    },
    cogsLines: [
      { id: 'infra', label: 'Hạ tầng', driver: 'đơn vị tải' },
      { id: 'ai', label: 'Chi phí AI', driver: 'lượt gọi' },
      { id: 'support', label: 'Hỗ trợ khách', driver: 'ca' },
    ],
    workingCapitalTrap: 'prepaid_subscription',
    growthVariables: ['funnel.trialToPaid', 'retention.monthlyChurn', 'expansion.upsellRate'],
    defaultThresholds: [
      t('t1', 'Tiền mặt đủ chi', 'cash.minRunwayMonths', '>=', 6, 'tháng', 'Đệm tối thiểu 6 tháng chi phí kỹ thuật và tăng trưởng trước chu kỳ thu hồi vốn mua khách'),
      t('t2', 'Rời bỏ hằng tháng', 'retention.monthlyChurn', '<=', 0.03, '%', 'Rời bỏ vượt 3% mỗi tháng làm mất trên 30% tập khách hàng sau một năm'),
      t('t3', 'Hoàn vốn chi phí mua khách', 'unit.cacPaybackMonths', '<=', 14, 'tháng', 'Thời gian thu hồi chi phí mua khách vượt 14 tháng làm cạn tiền mặt khi mở rộng'),
      t('t4', 'Doanh thu giữ lại sau mở rộng', 'unit.nrr', '>=', 1.0, 'x', 'Tỷ lệ giữ doanh thu ròng từ 1,0x trở lên giúp tập khách cũ tự nuôi tăng trưởng'),
      netCash,
    ],
    departments: ['Sản phẩm', 'Kỹ thuật', 'Bán hàng', 'Thành công khách hàng', 'Tài chính'],
    activityCatalog: [{ id: 'paid_ads', label: 'Quảng cáo trả tiền', capex: false }],
  },
};

/** 5 bộ chuyển đổi ngành, kiểm bằng Zod ngay khi nạp mô-đun. */
export const ADAPTERS: Record<ArchetypeId, ArchetypeAdapterT> = {
  manufacturing_b2b: ArchetypeAdapter.parse(RAW.manufacturing_b2b),
  trade_retail: ArchetypeAdapter.parse(RAW.trade_retail),
  service_education: ArchetypeAdapter.parse(RAW.service_education),
  project_agency: ArchetypeAdapter.parse(RAW.project_agency),
  saas: ArchetypeAdapter.parse(RAW.saas),
};

export function getAdapter(archetype: ArchetypeId): ArchetypeAdapterT {
  return ADAPTERS[archetype];
}

/**
 * Lời gọi tên của chính công ty: công ty thật có nhóm ngành thì nói đơn vị, năng lực và giá vốn
 * của ngành đó; bản mẫu giữ lời của loại hình.
 */
export function companyVocabulary(
  company: Pick<CompanyT, 'archetype' | 'sector' | 'items' | 'capacity'>,
): ArchetypeAdapterT['vocabulary'] {
  const base = ADAPTERS[company.archetype].vocabulary;
  if (!company.sector) {
    return base;
  }
  const sector = getSector(company.sector, company.archetype);
  return {
    ...base,
    outputUnit: company.items[0]?.unitLabel ?? sector.itemUnit,
    customer: sector.customer,
    capacityName: company.capacity.resourceName,
    costOfSales: sector.costOfSales,
  };
}

/** Bộ lời của loại hình, với từ vựng đã thay theo nhóm ngành của chính công ty. */
export function adapterFor(
  company: Pick<CompanyT, 'archetype' | 'sector' | 'items' | 'capacity'>,
): ArchetypeAdapterT {
  const base = ADAPTERS[company.archetype];
  return company.sector ? { ...base, vocabulary: companyVocabulary(company) } : base;
}

const cleanPct = (ratio: number): string => {
  const tenths = Math.round(ratio * 1000);
  return fmtPct(ratio, tenths % 10 === 0 ? 0 : 1);
};

/**
 * Cập nhật hạn mức ngưỡng của doanh nghiệp và tự động đồng bộ nhãn + lý do giải thích
 * để không bao giờ còn con số mặc định cũ mâu thuẫn với hạn mức mới của CEO.
 */
export function withThresholdLimit(thr: ThresholdT, nextLimit: number): ThresholdT {
  if (!Number.isFinite(nextLimit)) {
    return thr;
  }
  if (thr.nodeId === 'wc.deferredShareOfCash') {
    const capPct = cleanPct(nextLimit);
    const bufferRatio = Math.max(0, 1 - nextLimit);
    const bufferPct = cleanPct(bufferRatio);
    const cut = thr.label.indexOf(' không vượt');
    const prefix = cut > 0 ? thr.label.slice(0, cut) : 'Học phí thu trước';
    const tuition = prefix.startsWith('Học phí');
    let reason = `Giới hạn ${prefix.toLowerCase()} tối đa ở mức ${capPct} tiền mặt hiện có của doanh nghiệp`;
    if (bufferRatio > 0) {
      reason = tuition
        ? `Đảm bảo tiền mặt trong két luôn phủ 100% nghĩa vụ dạy cho học phí đã thu trước kèm tối thiểu ${bufferPct} đệm vốn tự có`
        : `Tiền mặt luôn phủ đủ phần dịch vụ khách đã trả trước, kèm tối thiểu ${bufferPct} đệm vốn tự có`;
    } else if (tuition) {
      reason = `Giới hạn nghĩa vụ học phí thu trước tối đa ở mức ${capPct} tiền mặt hiện có của doanh nghiệp`;
    }
    return {
      ...thr,
      limit: nextLimit,
      label: `${prefix} không vượt ${capPct} tiền mặt đang có`,
      reason,
    };
  }
  if (thr.nodeId === 'cash.netAnnual') {
    if (nextLimit === 0) {
      return {
        ...thr,
        limit: 0,
        label: 'Dòng tiền cả năm không âm',
        reason: 'Tổng dòng tiền ròng cả năm phải từ 0 đồng trở lên để không ăn lẹm vốn gốc',
      };
    }
    const formatted = fmtMoney(nextLimit);
    return {
      ...thr,
      limit: nextLimit,
      label: `Dòng tiền ròng cả năm (${thr.op} ${formatted})`,
      reason: `Tổng dòng tiền ròng cả năm cần thỏa mức ${thr.op} ${formatted} theo mục tiêu an toàn của doanh nghiệp`,
    };
  }
  const formattedLimit =
    thr.unit === '%' || thr.unit === 'ratio'
      ? cleanPct(nextLimit)
      : thr.unit === 'tháng' || thr.unit === 'month' || thr.unit === 'months'
        ? fmtMonths(nextLimit, Number.isInteger(nextLimit) ? 0 : 1)
        : fmtByUnit(nextLimit, thr.unit);

  const unitPattern =
    thr.unit === '%' || thr.unit === 'ratio'
      ? /\d+(?:[.,]\d+)?\s*%/g
      : thr.unit === 'tháng' || thr.unit === 'month' || thr.unit === 'months'
        ? /\d+(?:[.,]\d+)?\s*tháng/gi
        : thr.unit === 'ngày' || thr.unit === 'day'
          ? /\d+(?:[.,]\d+)?\s*ngày/gi
          : thr.unit === 'x'
            ? /\d+(?:[.,]\d+)?\s*x\b/gi
            : null;

  let nextLabel = thr.label;
  if (unitPattern) {
    const labelMatches = thr.label.match(unitPattern);
    if (labelMatches && labelMatches.length === 1) {
      nextLabel = thr.label.replace(unitPattern, formattedLimit);
    }
  }

  let nextReason = `Ngưỡng điều hành của doanh nghiệp đặt tại ${thr.op} ${formattedLimit} cho chỉ tiêu ${nextLabel.toLowerCase()}`;
  if (unitPattern && thr.reason) {
    const reasonMatches = thr.reason.match(unitPattern);
    if (reasonMatches && reasonMatches.length === 1) {
      nextReason = thr.reason.replace(unitPattern, formattedLimit);
    }
  }

  return {
    ...thr,
    limit: nextLimit,
    label: nextLabel,
    reason: nextReason,
  };
}

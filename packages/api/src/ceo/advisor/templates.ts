import {
  CEO_LIMITS,
  CEO_FUNCTIONS,
  foldVietnamese,
  inferSbscLayer,
  inferMetricArchetype,
  normalizeTargetMoneyVnd,
  CEO_DEFAULT_ESTIMATED_HEADCOUNT,
} from 'librechat-data-provider';
import type {
  CeoRole,
  CeoCompany,
  CeoIndustry,
  CeoRoutine,
  CeoLeanIdea,
  CeoMilestone,
  CeoPlanDraft,
  CeoSourceKind,
  CeoPlanContent,
  CeoWeeklyDraft,
  CeoFunctionKey,
  CeoSbscLayerKey,
  CeoStrategyBlocks,
  CeoMetricArchetype,
} from 'librechat-data-provider';
import { formatMoney, formatNumber, formatValue } from './numbers';
import { buildStrategyBlocks } from './blocks';
import { resolveDomainProfile, getDomainProfile, extractOwnerContext } from './domain';
import { DOMAIN_TEMPLATES } from './domainTemplates';
import { buildOperationalModel, earlyWarningFor } from './model';
import type { CeoDomainKey, DomainProfile } from './domain';
import type {
  IndustryTemplate,
  PlanFileFacts,
  RoleTemplate,
  RoutineTemplate,
  Slot,
  TargetDraft,
  TemplateContext,
} from './templateTypes';

export type {
  IndustryTemplate,
  PlanFileFacts,
  RoleTemplate,
  RoutineTemplate,
  Slot,
  TargetDraft,
  TemplateContext,
} from './templateTypes';

const round = (value: number, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;
const roundMoney = (value: number, step = 1e6) => Math.round(value / step) * step;

/** Quarter-end milestones moving linearly from `from` (or 0) to `to`. */
function quarterly(from: number | null, to: number, unit: string, digits = 1): CeoMilestone[] {
  const start = from ?? 0;
  return [3, 6, 9, 12].map((month, index) => {
    const value = round(start + ((to - start) * (index + 1)) / 4, digits);
    return {
      month,
      value,
      text: `${month === 12 ? 'Cuối năm' : `Hết tháng ${month}`}: ${formatValue(value, unit)}`,
    };
  });
}

function revenueMilestones(totalTy: number, season: number[]): CeoMilestone[] {
  let sum = 0;
  return season.map((share, index) => {
    sum += share;
    const value = round((totalTy * sum) / 100);
    const month = index + 1;
    return {
      month,
      value,
      text: `${month === 12 ? 'Cả năm' : 'Cộng dồn'} ${formatNumber(value)} tỷ`,
    };
  });
}

function target(
  draft: Omit<TargetDraft, 'milestones' | 'source'> & {
    source?: CeoSourceKind;
    milestones?: CeoMilestone[];
    digits?: number;
  },
): TargetDraft {
  const { digits, ...rest } = draft;
  return {
    ...rest,
    source: draft.source ?? 'estimate',
    milestones: draft.milestones ?? quarterly(draft.from, draft.to, draft.unit, digits),
  };
}

/** On-time delivery: from the file's late-order share when there is one, else the industry guess. */
function onTime(facts: PlanFileFacts | undefined, ownerRole: string): TargetDraft {
  const from = facts?.lateRate != null ? round(100 - facts.lateRate) : 88;
  return target({
    title: 'Giao hàng đúng hẹn',
    metric: 'Tỷ lệ đơn giao đúng hẹn',
    unit: '%',
    from,
    to: Math.max(96, Math.min(99, Math.ceil(from + 2))),
    ownerRole,
    budget: 60e6,
    ...(facts?.lateRate != null
      ? {
          source: 'file' as const,
          sourceNote: `Từ ${facts.fileName}: ${formatNumber(facts.lateRate)}% đơn giao trễ`,
        }
      : {}),
  });
}

const manufacturing: IndustryTemplate = {
  label: 'sản xuất',
  bottleneck: (rev0, facts) => {
    const late = facts?.lateRate ?? 15;
    const lost = formatMoney(roundMoney(rev0 * 0.04 * (late / 15), 1e8));
    if (facts?.lateRate != null) {
      return `Khoảng ${formatNumber(late)}% đơn giao trễ (theo ${facts.fileName}), mất ~${lost}/năm đơn lặp lại; bước gọi khách chốt giờ giao đang làm trùng giữa kinh doanh và lái xe.`;
    }
    return `Khoảng ${formatNumber(late)}% đơn giao trễ, dễ mất ~${lost}/năm đơn lặp lại (tạm ước theo ngành); bước gọi khách chốt giờ giao thường bị làm trùng giữa kinh doanh và lái xe.`;
  },
  growth: 1.15,
  grossMargin: { from: 22, to: 25 },
  season: [7, 6, 8, 8, 8, 8, 8, 8, 9, 9, 10, 11],
  roles: [
    { key: 'giam_doc', name: 'Giám đốc', headcount: 1, monthlyCost: 40e6, match: /giam doc|chu/ },
    {
      key: 'kinh_doanh',
      name: 'Nhân viên kinh doanh',
      headcount: 3,
      monthlyCost: 14e6,
      match: /kinh doanh|ban hang|sale/,
    },
    { key: 'ke_toan', name: 'Kế toán', headcount: 1, monthlyCost: 13e6, match: /ke toan/ },
    { key: 'thu_kho', name: 'Thủ kho', headcount: 1, monthlyCost: 9.5e6, match: /kho/ },
    {
      key: 'mua_hang',
      name: 'Nhân viên mua hàng',
      headcount: 1,
      monthlyCost: 11e6,
      match: /mua hang|thu mua/,
    },
    {
      key: 'quan_doc',
      name: 'Quản đốc xưởng',
      headcount: 1,
      monthlyCost: 22e6,
      match: /quan doc|truong xuong|to truong/,
    },
    {
      key: 'kiem_hang',
      name: 'Nhân viên kiểm hàng',
      headcount: 2,
      monthlyCost: 9e6,
      match: /kiem hang|chat luong/,
    },
    {
      key: 'hanh_chinh',
      name: 'Hành chính nhân sự',
      headcount: 1,
      monthlyCost: 11e6,
      match: /hanh chinh|nhan su/,
    },
    {
      key: 'lai_xe',
      name: 'Lái xe giao hàng',
      headcount: 2,
      monthlyCost: 10e6,
      match: /lai xe|giao hang/,
    },
    {
      key: 'cong_nhan',
      name: 'Công nhân sản xuất',
      headcount: 33,
      monthlyCost: 8.5e6,
      bulk: true,
      match: /cong nhan|tho/,
    },
  ],
  slots: {
    lead: 'giam_doc',
    sales: 'kinh_doanh',
    marketing: 'kinh_doanh',
    ops: 'quan_doc',
    finance: 'ke_toan',
    people: 'hanh_chinh',
  },
  routines: [
    { role: 'giam_doc', fn: 'sales', title: 'Gặp khách lớn, thương lượng giá', hours: 12 },
    { role: 'giam_doc', fn: 'finance', title: 'Duyệt chi và dòng tiền', hours: 8 },
    { role: 'giam_doc', fn: 'ops', title: 'Họp giao ban xưởng', hours: 6 },
    { role: 'giam_doc', fn: 'people', title: 'Phỏng vấn, xử lý việc người', hours: 4 },
    { role: 'giam_doc', fn: 'sales', title: 'Duyệt báo giá', hours: 6 },
    { role: 'kinh_doanh', fn: 'marketing', title: 'Tìm và chăm khách mới', hours: 40 },
    { role: 'kinh_doanh', fn: 'sales', title: 'Gọi khách cũ, nhận đơn', hours: 45 },
    { role: 'kinh_doanh', fn: 'sales', title: 'Lập báo giá', hours: 20, automatable: true },
    { role: 'kinh_doanh', fn: 'finance', title: 'Theo dõi công nợ khách hàng', hours: 12 },
    { role: 'kinh_doanh', fn: 'ops', title: 'Gọi khách chốt giờ giao', hours: 6 },
    {
      role: 'ke_toan',
      fn: 'finance',
      title: 'Theo dõi công nợ khách hàng',
      hours: 12,
      automatable: true,
    },
    {
      role: 'ke_toan',
      fn: 'finance',
      title: 'Lập hóa đơn, chứng từ',
      hours: 10,
      automatable: true,
    },
    { role: 'ke_toan', fn: 'people', title: 'Tính lương, bảo hiểm', hours: 8, automatable: true },
    { role: 'ke_toan', fn: 'finance', title: 'Báo cáo thuế', hours: 8 },
    {
      role: 'ke_toan',
      fn: 'finance',
      title: 'Nhập chi phí, đối chiếu ngân hàng',
      hours: 12,
      automatable: true,
    },
    { role: 'thu_kho', fn: 'ops', title: 'Nhập xuất kho', hours: 12 },
    { role: 'thu_kho', fn: 'ops', title: 'Kiểm kê tồn kho', hours: 6, automatable: true },
    { role: 'mua_hang', fn: 'ops', title: 'Đặt giấy, mực, keo', hours: 10 },
    { role: 'mua_hang', fn: 'ops', title: 'So giá nhà cung cấp', hours: 5 },
    { role: 'quan_doc', fn: 'ops', title: 'Lên lịch sản xuất', hours: 10 },
    { role: 'quan_doc', fn: 'ops', title: 'Họp giao ban xưởng', hours: 6 },
    { role: 'quan_doc', fn: 'ops', title: 'Kiểm tra chuyền, xử lý sự cố', hours: 16 },
    { role: 'quan_doc', fn: 'people', title: 'Kèm thợ mới', hours: 4 },
    { role: 'kiem_hang', fn: 'ops', title: 'Kiểm hàng đầu ra', hours: 40 },
    { role: 'kiem_hang', fn: 'ops', title: 'Kiểm giấy, mực đầu vào', hours: 14 },
    {
      role: 'kiem_hang',
      fn: 'ops',
      title: 'Ghi lỗi và báo hàng hỏng',
      hours: 8,
      automatable: true,
    },
    { role: 'hanh_chinh', fn: 'people', title: 'Chấm công', hours: 8, automatable: true },
    { role: 'hanh_chinh', fn: 'people', title: 'Tuyển thợ', hours: 8 },
    { role: 'hanh_chinh', fn: 'people', title: 'Hồ sơ bảo hiểm, hợp đồng', hours: 6 },
    { role: 'hanh_chinh', fn: 'people', title: 'Tính lương, bảo hiểm', hours: 6 },
    { role: 'lai_xe', fn: 'ops', title: 'Giao hàng cho khách', hours: 60 },
    { role: 'lai_xe', fn: 'ops', title: 'Bảo dưỡng xe', hours: 6 },
    { role: 'lai_xe', fn: 'ops', title: 'Gọi khách chốt giờ giao', hours: 6 },
  ],
  bulkTitles: [
    { fn: 'ops', title: 'Đứng máy sản xuất' },
    { fn: 'ops', title: 'Gia công, cắt gọt' },
    { fn: 'ops', title: 'Lắp ráp, hoàn thiện' },
    { fn: 'ops', title: 'Đóng gói, dán nhãn' },
    { fn: 'ops', title: 'Bốc xếp, cấp nguyên liệu' },
    { fn: 'ops', title: 'Vệ sinh máy cuối ca' },
    { fn: 'ops', title: 'Làm lại hàng lỗi' },
  ],
  notDo: [
    'Không mua máy mới khi xưởng chưa chạy quá 85% công suất',
    'Không tuyển thêm người văn phòng',
    'Không nhận đơn giá dưới giá vốn cộng 10%',
  ],
  focus: {
    sales: 'Giữ khách cũ, ký hợp đồng cả năm với khách lớn',
    marketing: 'Thêm khách mới qua giới thiệu và hồ sơ năng lực',
    ops: 'Giao đúng hẹn, bớt hàng hỏng',
    finance: 'Thu tiền nhanh hơn, giữ lãi gộp',
    people: 'Không tăng người, mỗi người làm ra nhiều hơn',
  },
  extraTargets: ({ owner, facts, rev0 }) => ({
    sales: [
      target({
        title: 'Khách lớn ký hợp đồng cả năm',
        metric: 'Khách có hợp đồng năm',
        unit: 'khách',
        from: null,
        to: 5,
        ownerRole: owner('lead'),
        budget: 30e6,
        digits: 0,
        sourceNote: 'Em ước theo mức thường gặp của xưởng sản xuất vừa và nhỏ.',
      }),
    ],
    ops: [
      onTime(facts, owner('ops')),
      target({
        title: 'Giảm tỷ lệ giấy phế phẩm & làm lại',
        metric: 'Tỷ lệ phế phẩm và làm lại',
        unit: '%',
        from: 6.8,
        to: 3.2,
        ownerRole: owner('ops'),
        budget: 40e6,
        sbscLayer: 'sustainability',
        swotRef: 'W2',
        apqcProcess: 'Kiểm soát hao hụt nguyên liệu & Tuân thủ an toàn',
        metricArchetype: 'quality_sustainability',
        sourceNote: `Em ước giảm 3,6 điểm phế phẩm tiết kiệm khoảng ${formatMoney(roundMoney(rev0 * 0.01))}/năm giấy và công làm lại.`,
      }),
    ],
    finance: [
      target({
        title: 'Thu tiền khách nhanh hơn',
        metric: 'Số ngày thu tiền',
        unit: 'ngày',
        from: 60,
        to: 45,
        ownerRole: owner('finance'),
        budget: 0,
        digits: 0,
      }),
    ],
  }),
  leanIdeas: (owner, cost) => [
    {
      kind: 'no_hire',
      title: 'Không tuyển thêm kế toán',
      detail:
        'Đưa hóa đơn, đối chiếu ngân hàng và công nợ lên phần mềm kế toán (khoảng 10 triệu/năm); kế toán bớt chừng 20 giờ/tuần.',
      roleKeys: [owner('finance')],
      hoursSavedPerWeek: 20,
      moneySavedPerMonth: cost(owner('finance')),
    },
    {
      kind: 'automate',
      title: 'Báo giá theo mẫu sẵn',
      detail:
        'Bảng giá theo quy cách và số lượng đặt; nhân viên kinh doanh gửi trong 10 phút thay vì nửa ngày.',
      roleKeys: [owner('sales')],
      hoursSavedPerWeek: 10,
      moneySavedPerMonth: 0,
    },
  ],
};

const retailFnb: IndustryTemplate = {
  label: 'bán lẻ, quán ăn uống',
  bottleneck: (rev0) =>
    `Hụt khoảng 6% nguyên liệu, tương đương ~${formatMoney(roundMoney(rev0 * 0.06, 1e8))}/năm (tạm ước theo ngành) nếu chưa kiểm kho hằng tuần, và giờ cao điểm dễ thiếu người đứng quầy.`,
  growth: 1.18,
  grossMargin: { from: 55, to: 60 },
  season: [9, 7, 8, 8, 8, 8, 8, 8, 8, 8, 9, 11],
  roles: [
    {
      key: 'quan_ly',
      name: 'Quản lý chuỗi',
      headcount: 1,
      monthlyCost: 25e6,
      match: /quan ly chuoi|giam doc|chu/,
    },
    {
      key: 'cua_hang_truong',
      name: 'Cửa hàng trưởng',
      headcount: 3,
      monthlyCost: 12e6,
      match: /cua hang truong|quan ly quan/,
    },
    {
      key: 'marketing',
      name: 'Nhân viên quảng cáo, tìm khách',
      headcount: 1,
      monthlyCost: 12e6,
      match: /marketing|quang cao/,
    },
    {
      key: 'thu_mua',
      name: 'Nhân viên thu mua',
      headcount: 1,
      monthlyCost: 10e6,
      match: /thu mua|mua hang/,
    },
    { key: 'kho', name: 'Thủ kho bếp trung tâm', headcount: 1, monthlyCost: 8.5e6, match: /kho/ },
    { key: 'ke_toan', name: 'Kế toán', headcount: 1, monthlyCost: 12e6, match: /ke toan/ },
    {
      key: 'phuc_vu',
      name: 'Pha chế, phục vụ',
      headcount: 18,
      monthlyCost: 7e6,
      bulk: true,
      match: /phuc vu|pha che|bep/,
    },
  ],
  slots: {
    lead: 'quan_ly',
    sales: 'cua_hang_truong',
    marketing: 'marketing',
    ops: 'cua_hang_truong',
    finance: 'ke_toan',
    people: 'quan_ly',
  },
  routines: [
    { role: 'quan_ly', fn: 'finance', title: 'Duyệt chi và dòng tiền', hours: 8 },
    { role: 'quan_ly', fn: 'ops', title: 'Họp cửa hàng trưởng', hours: 4 },
    { role: 'quan_ly', fn: 'sales', title: 'Tìm mặt bằng, đối tác', hours: 10 },
    { role: 'quan_ly', fn: 'people', title: 'Phỏng vấn quản lý', hours: 4 },
    {
      role: 'cua_hang_truong',
      fn: 'finance',
      title: 'Mở ca, đóng ca, kiểm tiền cuối ca',
      hours: 30,
    },
    {
      role: 'cua_hang_truong',
      fn: 'people',
      title: 'Xếp ca nhân viên',
      hours: 24,
      automatable: true,
    },
    { role: 'cua_hang_truong', fn: 'ops', title: 'Kiểm hàng nhập quán', hours: 18 },
    { role: 'cua_hang_truong', fn: 'sales', title: 'Xử lý khách phản ánh', hours: 12 },
    { role: 'cua_hang_truong', fn: 'ops', title: 'Đặt hàng nguyên liệu', hours: 21 },
    { role: 'marketing', fn: 'marketing', title: 'Đăng bài, chạy quảng cáo', hours: 18 },
    { role: 'marketing', fn: 'marketing', title: 'Chương trình thành viên', hours: 8 },
    { role: 'marketing', fn: 'marketing', title: 'Chụp ảnh món', hours: 6 },
    { role: 'thu_mua', fn: 'ops', title: 'Đặt hàng nguyên liệu', hours: 10 },
    { role: 'thu_mua', fn: 'ops', title: 'So giá nhà cung cấp', hours: 4 },
    { role: 'kho', fn: 'ops', title: 'Nhập xuất kho bếp', hours: 10 },
    { role: 'kho', fn: 'ops', title: 'Kiểm kê tồn kho', hours: 4, automatable: true },
    {
      role: 'ke_toan',
      fn: 'finance',
      title: 'Đối chiếu doanh thu từng quán',
      hours: 14,
      automatable: true,
    },
    {
      role: 'ke_toan',
      fn: 'finance',
      title: 'Nhập chi phí, đối chiếu ngân hàng',
      hours: 12,
      automatable: true,
    },
    { role: 'ke_toan', fn: 'people', title: 'Tính lương, bảo hiểm', hours: 10, automatable: true },
    { role: 'ke_toan', fn: 'finance', title: 'Báo cáo thuế', hours: 8 },
    { role: 'ke_toan', fn: 'finance', title: 'Theo dõi công nợ nhà cung cấp', hours: 6 },
  ],
  bulkTitles: [
    { fn: 'ops', title: 'Pha chế, ra món' },
    { fn: 'sales', title: 'Phục vụ bàn, thu ngân' },
    { fn: 'ops', title: 'Chuẩn bị nguyên liệu đầu ca' },
    { fn: 'ops', title: 'Dọn dẹp, vệ sinh quán' },
  ],
  notDo: [
    'Không mở quán mới khi quán đang có chưa có lãi 6 tháng liền',
    'Không giảm giá đại trà quá 2 lần một năm',
    'Không tuyển thêm người văn phòng',
  ],
  focus: {
    sales: 'Tăng khách quay lại, giữ giá bán',
    marketing: 'Thêm thành viên mới qua chương trình tích điểm',
    ops: 'Bớt hao hụt nguyên liệu, ra món nhanh',
    finance: 'Giữ lãi gộp và tiền dự phòng',
    people: 'Không tăng người, xếp ca gọn hơn',
  },
  extraTargets: ({ owner }) => ({
    sales: [
      target({
        title: 'Khách quay lại trong 30 ngày',
        metric: 'Tỷ lệ khách quay lại',
        unit: '%',
        from: 25,
        to: 35,
        ownerRole: owner('sales'),
        budget: 24e6,
      }),
    ],
    ops: [
      target({
        title: 'Giảm hao hụt nguyên liệu hủy cuối ngày',
        metric: 'Tỷ lệ hao hụt',
        unit: '%',
        from: 6,
        to: 4,
        ownerRole: owner('ops'),
        budget: 30e6,
        sbscLayer: 'sustainability',
        swotRef: 'W2',
        apqcProcess: 'Kiểm soát hao hụt nguyên liệu & Tuân thủ an toàn',
        metricArchetype: 'quality_sustainability',
      }),
      target({
        title: 'Ra món nhanh hơn',
        metric: 'Thời gian ra món',
        unit: 'phút',
        from: 12,
        to: 8,
        ownerRole: owner('ops'),
        budget: 20e6,
        digits: 0,
      }),
    ],
  }),
  leanIdeas: (owner, cost) => [
    {
      kind: 'no_hire',
      title: 'Không tuyển thêm kế toán khi mở quán',
      detail:
        'Máy bán hàng tự gửi doanh thu từng quán về một bảng; kế toán bớt chừng 18 giờ/tuần đối chiếu tay.',
      roleKeys: [owner('finance')],
      hoursSavedPerWeek: 18,
      moneySavedPerMonth: cost(owner('finance')),
    },
    {
      kind: 'automate',
      title: 'Xếp ca bằng lịch mẫu',
      detail: 'Lịch ca mẫu theo ngày đông, ngày vắng; cửa hàng trưởng chỉ sửa chỗ đổi ca.',
      roleKeys: [owner('sales')],
      hoursSavedPerWeek: 12,
      moneySavedPerMonth: 0,
    },
  ],
};

const services: IndustryTemplate = {
  label: 'dịch vụ, đào tạo',
  bottleneck: (rev0) =>
    `Khoảng 12% học viên bỏ giữa khóa, hụt ~${formatMoney(roundMoney(rev0 * 0.12, 1e8))}/năm học phí (tạm ước theo ngành) và chưa có người phụ trách gọi lại học viên vắng.`,
  growth: 1.25,
  grossMargin: { from: 45, to: 50 },
  season: [6, 7, 9, 9, 8, 10, 10, 8, 9, 8, 8, 8],
  roles: [
    { key: 'giam_doc', name: 'Giám đốc', headcount: 1, monthlyCost: 35e6, match: /giam doc|chu/ },
    {
      key: 'tu_van',
      name: 'Nhân viên tư vấn',
      headcount: 3,
      monthlyCost: 12e6,
      match: /tu van|kinh doanh|sale/,
    },
    {
      key: 'marketing',
      name: 'Nhân viên quảng cáo, tìm khách',
      headcount: 1,
      monthlyCost: 13e6,
      match: /marketing|quang cao/,
    },
    {
      key: 'cham_soc',
      name: 'Chăm sóc học viên',
      headcount: 2,
      monthlyCost: 9e6,
      match: /cham soc/,
    },
    { key: 'ke_toan', name: 'Kế toán', headcount: 1, monthlyCost: 12e6, match: /ke toan/ },
    {
      key: 'giao_vu',
      name: 'Hành chính, giáo vụ',
      headcount: 1,
      monthlyCost: 9e6,
      match: /giao vu|hanh chinh/,
    },
    {
      key: 'giang_vien',
      name: 'Giảng viên',
      headcount: 8,
      monthlyCost: 18e6,
      bulk: true,
      match: /giang vien|giao vien/,
    },
  ],
  slots: {
    lead: 'giam_doc',
    sales: 'tu_van',
    marketing: 'marketing',
    ops: 'giam_doc',
    finance: 'ke_toan',
    people: 'giam_doc',
  },
  routines: [
    { role: 'giam_doc', fn: 'sales', title: 'Gặp đối tác doanh nghiệp', hours: 12 },
    { role: 'giam_doc', fn: 'finance', title: 'Duyệt chi và dòng tiền', hours: 6 },
    { role: 'giam_doc', fn: 'ops', title: 'Dự giờ, góp ý giảng viên', hours: 8 },
    { role: 'giam_doc', fn: 'people', title: 'Phỏng vấn giảng viên', hours: 4 },
    { role: 'tu_van', fn: 'sales', title: 'Gọi tư vấn học viên tiềm năng', hours: 60 },
    { role: 'tu_van', fn: 'sales', title: 'Gửi báo giá khóa học', hours: 20, automatable: true },
    { role: 'tu_van', fn: 'finance', title: 'Nhắc học phí còn thiếu', hours: 16 },
    { role: 'tu_van', fn: 'marketing', title: 'Trả lời tin nhắn trang', hours: 20 },
    { role: 'marketing', fn: 'marketing', title: 'Đăng bài, chạy quảng cáo', hours: 20 },
    { role: 'marketing', fn: 'marketing', title: 'Trả lời tin nhắn trang', hours: 10 },
    { role: 'marketing', fn: 'marketing', title: 'Làm buổi học thử', hours: 6 },
    { role: 'cham_soc', fn: 'ops', title: 'Gọi hỏi thăm học viên', hours: 18 },
    { role: 'cham_soc', fn: 'ops', title: 'Xếp lịch học bù', hours: 10, automatable: true },
    { role: 'giao_vu', fn: 'ops', title: 'Xếp lớp, phòng học', hours: 10, automatable: true },
    { role: 'giao_vu', fn: 'people', title: 'Chấm công giảng viên', hours: 6, automatable: true },
    {
      role: 'ke_toan',
      fn: 'finance',
      title: 'Thu học phí, xuất hóa đơn',
      hours: 16,
      automatable: true,
    },
    { role: 'ke_toan', fn: 'finance', title: 'Nhắc học phí còn thiếu', hours: 8 },
    {
      role: 'ke_toan',
      fn: 'people',
      title: 'Tính lương, thù lao giảng viên',
      hours: 12,
      automatable: true,
    },
    { role: 'ke_toan', fn: 'finance', title: 'Báo cáo thuế', hours: 8 },
    { role: 'ke_toan', fn: 'finance', title: 'Nhập chi phí', hours: 6 },
  ],
  bulkTitles: [
    { fn: 'ops', title: 'Đứng lớp' },
    { fn: 'ops', title: 'Soạn bài, chấm bài' },
    { fn: 'people', title: 'Họp chuyên môn' },
  ],
  notDo: [
    'Không mở cơ sở mới khi lớp đang có chưa kín 80% chỗ',
    'Không giảm học phí để kéo học viên',
    'Không tuyển thêm người văn phòng',
  ],
  focus: {
    sales: 'Tăng số người đăng ký sau buổi tư vấn',
    marketing: 'Thêm học viên mới qua giới thiệu và buổi học thử',
    ops: 'Học viên hài lòng, lớp mở đúng lịch',
    finance: 'Thu học phí trước khai giảng, giữ lãi gộp',
    people: 'Giữ giảng viên giỏi, không tăng người văn phòng',
  },
  extraTargets: ({ owner }) => ({
    sales: [
      target({
        title: 'Đăng ký sau buổi tư vấn',
        metric: 'Tỷ lệ đăng ký sau tư vấn',
        unit: '%',
        from: 20,
        to: 28,
        ownerRole: owner('sales'),
        budget: 20e6,
      }),
    ],
    ops: [
      target({
        title: 'Học viên hài lòng',
        metric: 'Tỷ lệ học viên hài lòng',
        unit: '%',
        from: 80,
        to: 90,
        ownerRole: owner('ops'),
        budget: 30e6,
      }),
      target({
        title: 'Lớp mở đúng lịch',
        metric: 'Tỷ lệ lớp mở đúng lịch',
        unit: '%',
        from: 85,
        to: 95,
        ownerRole: owner('ops'),
        budget: 10e6,
      }),
      target({
        title: 'Giảm tỷ lệ làm lại & trễ cam kết hợp đồng',
        metric: 'Tỷ lệ làm lại và trễ cam kết',
        unit: '%',
        from: 8,
        to: 3,
        ownerRole: owner('ops'),
        budget: 15e6,
        sbscLayer: 'sustainability',
        swotRef: 'W2',
        apqcProcess: 'Kiểm soát hao hụt nguyên liệu & Tuân thủ an toàn',
        metricArchetype: 'quality_sustainability',
      }),
    ],
    finance: [
      target({
        title: 'Thu học phí trước khai giảng',
        metric: 'Học phí thu trước khai giảng',
        unit: '%',
        from: 70,
        to: 90,
        ownerRole: owner('finance'),
        budget: 0,
      }),
    ],
  }),
  leanIdeas: (owner, cost) => [
    {
      kind: 'no_hire',
      title: 'Không tuyển thêm kế toán',
      detail:
        'Thu học phí qua mã chuyển khoản riêng từng học viên; phần mềm tự khớp, kế toán bớt chừng 14 giờ/tuần.',
      roleKeys: [owner('finance')],
      hoursSavedPerWeek: 14,
      moneySavedPerMonth: cost(owner('finance')),
    },
    {
      kind: 'automate',
      title: 'Báo giá khóa học theo mẫu',
      detail: 'Một trang giá và lịch khai giảng gửi sẵn; tư vấn viên dành giờ cho cuộc gọi.',
      roleKeys: [owner('sales')],
      hoursSavedPerWeek: 12,
      moneySavedPerMonth: 0,
    },
  ],
};

export const CEO_TEMPLATES: Record<CeoIndustry, IndustryTemplate> = {
  retail_fnb: retailFnb,
  manufacturing,
  services,
};

/** Growth the demo applies to last year's revenue for each industry. */
export const ceoIndustryGrowth = (industry: CeoIndustry): number => CEO_TEMPLATES[industry].growth;

/** Template for a domain: its own when it has one, else the stored industry bucket's. */
export function templateForDomain(domain: CeoDomainKey, industry?: CeoIndustry): IndustryTemplate {
  return DOMAIN_TEMPLATES[domain] ?? CEO_TEMPLATES[industry ?? getDomainProfile(domain).industry];
}

/** Default roles for an industry (or finer domain) sized to the headcount; frontline role absorbs the rest. */
export function ceoDefaultRoles(
  industry: CeoIndustry,
  headcount: number,
  domain?: CeoDomainKey,
): CeoRole[] {
  const template = domain ? templateForDomain(domain, industry) : CEO_TEMPLATES[industry];
  const office = template.roles.filter((role) => !role.bulk);
  const officeCount = office.reduce((sum, role) => sum + role.headcount, 0);
  return template.roles.map(({ key, name, headcount: defaultCount, monthlyCost, bulk }) => ({
    key,
    name,
    headcount: bulk && headcount > 0 ? Math.max(1, headcount - officeCount) : defaultCount,
    monthlyCost,
  }));
}

function bulkRoutines(template: IndustryTemplate, role: CeoRole): CeoRoutine[] {
  const total = Math.round(role.headcount * 40);
  const count = Math.min(12, Math.max(template.bulkTitles.length, Math.ceil(total / 200)));
  const each = round(Math.min(200, total / count));
  return Array.from({ length: count }, (_, index) => {
    const base = template.bulkTitles[index % template.bulkTitles.length];
    const shift = Math.floor(index / template.bulkTitles.length);
    return {
      roleKey: role.key,
      function: base.fn,
      title: shift ? `${base.title} (ca ${shift + 1})` : base.title,
      hoursPerWeek: each,
    };
  });
}

export interface PlanBuildOptions {
  year: number;
  /** Last year's revenue in VND used as the baseline. */
  revenueBase: number;
  revenueSource: CeoSourceKind;
  revenueNote?: string;
  facts?: PlanFileFacts;
  /** Owner wording (e.g. the onboarding message) that helps pick the domain and name competitors. */
  extraText?: string;
}

/** Domain of a company from its name, description, custom industry and any extra owner text. */
export function companyDomain(
  company: CeoCompany,
  extraTexts: Array<string | undefined> = [],
): DomainProfile {
  return resolveDomainProfile(company, extraTexts);
}

const LAYER_APQC: Record<CeoSbscLayerKey, string> = {
  financial: 'Quản trị dòng tiền & Công nợ',
  customer: 'Tiếp thị & Giữ chân khách đặt đều',
  process: 'Điều phối sản xuất & Giao đúng hẹn',
  sustainability: 'Kiểm soát phế phẩm, hao hụt & An toàn',
  people: 'Đào tạo tay nghề & Chuẩn hóa ca kíp',
};
const LAYER_SWOT: Record<CeoSbscLayerKey, string> = {
  financial: 'O1',
  customer: 'S1',
  process: 'W1',
  sustainability: 'W2',
  people: 'S2',
};
const LAYER_ARCHETYPE: Record<CeoSbscLayerKey, CeoMetricArchetype> = {
  financial: 'efficiency',
  customer: 'efficiency',
  process: 'cycle_time',
  sustainability: 'quality_sustainability',
  people: 'productivity',
};

/** Adds the SBSC layer, SWOT link, plain-Vietnamese process and metric archetype unless already set. */
function decorateTarget(fnKey: CeoFunctionKey, draft: TargetDraft): TargetDraft {
  const layer: CeoSbscLayerKey =
    draft.sbscLayer ?? (fnKey === 'people' ? 'people' : inferSbscLayer(fnKey, draft));
  const inferred = inferMetricArchetype(draft);
  let defaultArchetype: CeoMetricArchetype = LAYER_ARCHETYPE[layer];
  if (
    layer !== 'people' &&
    layer !== 'process' &&
    layer !== 'sustainability' &&
    (inferred === 'cost' || inferred === 'cycle_time')
  ) {
    defaultArchetype = inferred;
  }
  const archetype: CeoMetricArchetype = draft.metricArchetype ?? defaultArchetype;
  return {
    ...draft,
    sbscLayer: layer,
    swotRef:
      draft.swotRef ?? (layer === 'financial' && fnKey === 'finance' ? 'T1' : LAYER_SWOT[layer]),
    apqcProcess: draft.apqcProcess ?? LAYER_APQC[layer],
    metricArchetype: archetype,
  };
}

/**
 * Strategy blocks for a plan that predates them: revenue baseline and target are read from the
 * lead sales target, falling back to the company profile; owners come from each function's lead target.
 */
export function buildStrategyBlocksForPlan(
  company: CeoCompany,
  plan: CeoPlanContent,
): CeoStrategyBlocks {
  const salesTarget = plan.functions.find((fn) => fn.key === 'sales')?.targets[0];
  const toVnd = (value: number | null | undefined) =>
    value != null && salesTarget ? normalizeTargetMoneyVnd(value, salesTarget.unit) : null;
  const rev0 = toVnd(salesTarget?.from) ?? Math.max(0, company.revenueLastYear);
  const domain = companyDomain(company);
  const growth = templateForDomain(domain.key, company.industry).growth;
  const revT = toVnd(salesTarget?.to) ?? rev0 * growth;
  const fallbackOwner = plan.roles[0]?.key ?? 'owner';
  const owner = (slot: Slot) => {
    const fnKey: CeoFunctionKey = slot === 'lead' ? 'finance' : slot;
    const fn = plan.functions.find((item) => item.key === fnKey);
    return slot === 'lead' ? fallbackOwner : (fn?.targets[0]?.ownerRole ?? fallbackOwner);
  };
  return buildStrategyBlocks(company, rev0 || revT / growth, revT, undefined, owner, {
    domain,
    ownerContext: extractOwnerContext(company),
  });
}

const SBSC_LAYERS: CeoSbscLayerKey[] = [
  'financial',
  'customer',
  'process',
  'sustainability',
  'people',
];

/**
 * After the per-function slice, makes sure all five balanced-scorecard layers still have a target:
 * a missing layer takes a dropped target of that layer in place of a duplicate-layer target.
 */
function ensureAllSbscLayers(
  functions: { key: CeoFunctionKey; targets: TargetDraft[] }[],
  leftovers: Partial<Record<CeoFunctionKey, TargetDraft[]>>,
): void {
  const layerCounts = () => {
    const counts = new Map<CeoSbscLayerKey, number>();
    for (const fn of functions) {
      for (const entry of fn.targets) {
        const layer = entry.sbscLayer as CeoSbscLayerKey;
        counts.set(layer, (counts.get(layer) ?? 0) + 1);
      }
    }
    return counts;
  };
  for (const missing of SBSC_LAYERS) {
    if (layerCounts().has(missing)) {
      continue;
    }
    for (const fn of functions) {
      const pool = leftovers[fn.key] ?? [];
      const index = pool.findIndex((entry) => entry.sbscLayer === missing);
      if (index < 0) {
        continue;
      }
      const counts = layerCounts();
      // Replace the last target of this function whose layer appears more than once (never the first target).
      let slot = -1;
      for (let i = fn.targets.length - 1; i >= 1; i--) {
        if ((counts.get(fn.targets[i].sbscLayer as CeoSbscLayerKey) ?? 0) > 1) {
          slot = i;
          break;
        }
      }
      if (slot < 0 && fn.targets.length < CEO_LIMITS.targetsPerFunction) {
        fn.targets.push(pool[index]);
        break;
      }
      if (slot >= 0) {
        fn.targets[slot] = pool[index];
        break;
      }
    }
  }
}

/** A complete 5-function annual plan for the company from its industry template. */
export function buildPlanDraft(company: CeoCompany, options: PlanBuildOptions): CeoPlanDraft {
  const domain: DomainProfile = companyDomain(company, [options.extraText]);
  const ownerContext = extractOwnerContext(company, [options.extraText]);
  const template = templateForDomain(domain.key, company.industry);
  const hasOwnerHeadcount = company.headcount > 0 || company.roles.length > 0;
  const targetHeadcount =
    company.headcount > 0 ? company.headcount : CEO_DEFAULT_ESTIMATED_HEADCOUNT;
  // Roles stocked from another industry's template (e.g. teachers in a trucking firm) are replaced.
  const stockKeys = new Set(CEO_TEMPLATES[company.industry].roles.map((role) => role.key));
  const templateKeys = new Set(template.roles.map((role) => role.key));
  const staleStock =
    template !== CEO_TEMPLATES[company.industry] &&
    company.roles.length > 0 &&
    company.roles.every((role) => stockKeys.has(role.key) && !templateKeys.has(role.key));
  const roles: CeoRole[] = (
    company.roles.length && !staleStock
      ? company.roles
      : ceoDefaultRoles(company.industry, targetHeadcount, domain.key)
  ).slice(0, CEO_LIMITS.roles);
  const keys = new Set(roles.map((role) => role.key));
  const owner = (slot: Slot): string => {
    const key = template.slots[slot];
    if (keys.has(key)) {
      return key;
    }
    const pattern = template.roles.find((role) => role.key === key)?.match;
    const found = pattern && roles.find((role) => pattern.test(foldVietnamese(role.name)));
    return found ? found.key : roles[0].key;
  };
  const cost = (key: string) => roles.find((role) => role.key === key)?.monthlyCost ?? 0;
  const headcount = roles.reduce((sum, role) => sum + role.headcount, 0) || company.headcount;

  const routines: CeoRoutine[] = [];
  for (const routine of template.routines) {
    if (keys.has(routine.role)) {
      routines.push({
        roleKey: routine.role,
        function: routine.fn,
        title: routine.title,
        hoursPerWeek: routine.hours,
        ...(routine.automatable ? { automatable: true } : {}),
      });
    }
  }
  const bulk = template.roles.find((role) => role.bulk);
  const bulkRole = bulk && roles.find((role) => role.key === bulk.key);
  if (bulkRole && bulkRole.headcount > 0) {
    routines.push(...bulkRoutines(template, bulkRole));
  }

  const rev0 = options.revenueBase;
  const revT = rev0 * template.growth;
  const rev0Ty = round(rev0 / 1e9);
  const revTTy = round(revT / 1e9);
  const facts = options.facts;
  const ctx: TemplateContext = { year: options.year, rev0, revT, headcount, company, owner, facts };
  const extra = template.extraTargets(ctx);
  const newCustomers = Math.max(5, Math.round(((revT - rev0) * 0.5) / domain.customerValue));
  const unit = domain.customerNoun;
  const unitCap = `${unit[0].toUpperCase()}${unit.slice(1)}`;
  const marketingShare = domain.marketingShare;
  const rolesPayroll = roles.reduce((sum, role) => sum + role.headcount * role.monthlyCost, 0);
  const effectiveFixed = Math.max(company.monthlyFixedCost, rolesPayroll);
  const runway =
    company.monthlyFixedCost > 0 && effectiveFixed > 0
      ? round(company.cashOnHand / effectiveFixed)
      : null;
  const growthPct = Math.round((template.growth - 1) * 100);
  const revenueSourceNote =
    options.revenueNote ??
    (options.revenueSource === 'estimate'
      ? `Em ước theo mức thường gặp của cơ sở ${template.label} khoảng ${headcount} người.`
      : `Em tính từ doanh thu năm ngoái (${formatMoney(rev0)}) cộng mức tăng ${growthPct}%/năm.`);

  const base: Record<CeoFunctionKey, TargetDraft[]> = {
    sales: [
      target({
        title: `Doanh thu năm ${options.year}`,
        metric: 'Doanh thu',
        unit: 'tỷ đồng',
        from: rev0Ty,
        to: revTTy,
        ownerRole: owner('sales'),
        budget: roundMoney(revT * 0.004),
        source: options.revenueSource,
        ...(revenueSourceNote ? { sourceNote: revenueSourceNote } : {}),
        milestones: revenueMilestones(revTTy, template.season),
      }),
    ],
    marketing: [
      target({
        title: `${unitCap} mới có đơn đầu tiên`,
        metric: `${unitCap} mới`,
        unit,
        from: null,
        to: newCustomers,
        ownerRole: owner('marketing'),
        budget: roundMoney(revT * marketingShare),
        digits: 0,
        sourceNote: `Em tính giả định một nửa phần doanh thu tăng thêm (${formatMoney(revT - rev0)}) đến từ khách mới.`,
      }),
    ],
    ops: [],
    finance: [
      target({
        title: 'Giữ lãi gộp',
        metric: 'Biên lãi gộp',
        unit: '%',
        from: facts?.grossMargin ?? template.grossMargin.from,
        to: Math.max(template.grossMargin.to, round((facts?.grossMargin ?? 0) + 1)),
        ownerRole: owner('finance'),
        budget: 12e6,
        ...(facts?.grossMargin != null
          ? {
              source: 'file' as const,
              sourceNote: `Tính từ tệp ${facts.fileName} bằng lợi nhuận gộp chia cho doanh thu.`,
            }
          : { sourceNote: `Em ước theo mức lãi gộp thường gặp của ngành ${template.label}.` }),
      }),
    ],
    people: [
      target({
        title: 'Giữ chân người giỏi',
        metric: 'Người giỏi nghỉ việc',
        unit: 'người',
        from: null,
        to: Math.max(1, Math.round(headcount * 0.08)),
        ownerRole: owner('people'),
        budget: roundMoney(headcount * 1.5e6),
        source: hasOwnerHeadcount ? 'owner' : 'estimate',
        digits: 0,
        sourceNote: hasOwnerHeadcount
          ? `Lấy từ tổng số ${headcount} nhân sự anh/chị đã nhập.`
          : `Lấy từ số nhân sự tạm ước ${headcount} người.`,
      }),
      target({
        title: 'Doanh thu mỗi người',
        metric: 'Doanh thu mỗi người',
        unit: 'triệu đồng/người',
        from: headcount ? Math.round(rev0 / headcount / 1e6) : null,
        to: headcount ? Math.round(revT / headcount / 1e6) : 0,
        ownerRole: owner('lead'),
        budget: 0,
        digits: 0,
        sourceNote: 'Em tính bằng doanh thu cả năm chia cho tổng số người.',
      }),
    ],
  };
  if (runway != null) {
    base.finance.push(
      target({
        title: 'Tiền dự phòng',
        metric: 'Số tháng chi phí cố định có sẵn tiền',
        unit: 'tháng',
        from: runway,
        to: Math.max(3, Math.ceil(runway) + 1),
        ownerRole: owner('lead'),
        budget: 0,
        source: 'owner',
        sourceNote: `Em tính từ tiền mặt ${formatMoney(company.cashOnHand)} chia chi phí cố định ${formatMoney(effectiveFixed)}/tháng.`,
      }),
    );
  }
  const leftovers: Partial<Record<CeoFunctionKey, TargetDraft[]>> = {};
  const functions = CEO_FUNCTIONS.map((key) => {
    const merged = [...base[key], ...(extra[key] ?? [])];
    leftovers[key] = merged
      .slice(CEO_LIMITS.targetsPerFunction)
      .map((entry) => decorateTarget(key, entry));
    return {
      key,
      focus: template.focus[key],
      targets: merged
        .slice(0, CEO_LIMITS.targetsPerFunction)
        .map((entry) => decorateTarget(key, entry)),
    };
  });
  ensureAllSbscLayers(functions, leftovers);
  for (const fn of functions) {
    const lead = fn.targets[0];
    if (lead && !lead.earlyWarning) {
      Object.assign(lead, earlyWarningFor(domain.key, fn.key));
    }
  }
  const targetIds: Partial<Record<CeoFunctionKey, string[]>> = {};
  for (const fn of functions) {
    targetIds[fn.key] = fn.targets.map((_, index) => `${fn.key}-${index + 1}`);
  }
  const operational = buildOperationalModel({
    domain: domain.key,
    company,
    rev0,
    revT,
    owner,
    targetIds,
  });

  const assumptions: CeoPlanDraft['assumptions'] = [
    {
      text:
        options.revenueSource === 'estimate'
          ? `Doanh thu năm ${options.year - 1}: tạm ước ${formatMoney(rev0)} theo cỡ ngành.`
          : `Doanh thu năm ${options.year - 1}: ${formatMoney(rev0)}.`,
      source: options.revenueSource,
    },
    {
      text: `Ngành ${template.label} giữ tốt khách cũ thường tăng khoảng ${growthPct}%/năm nên em tạm lấy mức này.`,
      source: 'estimate',
    },
    facts?.grossMargin != null
      ? {
          text: `Biên lãi gộp ${formatNumber(facts.grossMargin)}% lấy từ tệp ${facts.fileName}.`,
          source: 'file',
        }
      : {
          text: `Biên lãi gộp ${template.grossMargin.from}% tạm lấy theo mức thường gặp của ngành ${template.label}.`,
          source: 'estimate',
        },
  ];
  if (company.monthlyFixedCost > 0) {
    assumptions.push({
      text: `Chi phí cố định ${formatMoney(company.monthlyFixedCost)}/tháng, tiền mặt hiện có ${formatMoney(company.cashOnHand)}.`,
      source: 'owner',
    });
  }

  const headcountGoal = hasOwnerHeadcount
    ? `giữ ${headcount} người`
    : `giữ ${headcount} người (tạm ước)`;

  return {
    year: options.year,
    headline: `Năm ${options.year}: doanh thu ${formatNumber(revTTy)} tỷ (+${growthPct}%), ${headcountGoal}, không tuyển thêm văn phòng`,
    bottleneck:
      domainBottleneck(domain, ownerContext, rev0).slice(0, 300) ||
      template.bottleneck(rev0, facts).slice(0, 300),
    notDo: template.notDo.slice(0, CEO_LIMITS.notDo),
    functions,
    roles,
    routines: routines.slice(0, CEO_LIMITS.routines),
    leanIdeas: template
      .leanIdeas(owner, cost)
      .map((idea) => ({ ...idea, roleKeys: idea.roleKeys.filter((key) => keys.has(key)) }))
      .slice(0, CEO_LIMITS.leanIdeas),
    assumptions,
    strategyBlocks: buildStrategyBlocks(company, rev0, revT, facts, owner, {
      domain,
      ownerContext,
    }),
    ...operational,
  };
}

/** One-sentence bottleneck in the owner's own numbers when they stated some (logistics, receivable-heavy domains). */
function domainBottleneck(
  domain: DomainProfile,
  ctx: ReturnType<typeof extractOwnerContext>,
  rev0: number,
): string {
  if (!domain.arHeavy || (!ctx.arDelayText && ctx.emptyReturnOrWastePct == null)) {
    return '';
  }
  const parts: string[] = [];
  if (domain.key === 'logistics' && ctx.emptyReturnOrWastePct != null) {
    parts.push(`xe chạy rỗng chiều về ${ctx.emptyReturnOrWastePct}%`);
  }
  if (ctx.arDelayText) {
    parts.push(`khách trả chậm ${ctx.arDelayText} ngày`);
  }
  const lost = formatMoney(roundMoney(rev0 * 0.06, 1e8));
  return `${parts[0][0].toUpperCase()}${parts.join(' và ').slice(1)} đang giam tiền và làm hụt cỡ ${lost}/năm lãi gộp (tạm ước).`;
}

interface WeeklyTaskTemplate {
  title: string;
  hours: number;
  /** Which target (folded title) this task moves; tasks are matched by meaning, never by position. */
  match: RegExp;
  /** The concrete thing handed in on Friday. */
  result: string;
}

const WEEKLY_TASKS: Record<CeoFunctionKey, WeeklyTaskTemplate[]> = {
  sales: [
    {
      title: 'Gọi lại 10 khách cũ lâu chưa đặt, chào đơn tháng này',
      hours: 6,
      match: /doanh thu nam|doanh so/,
      result: 'Danh sách 10 khách đã gọi, khách nào đặt đơn, giá trị đơn',
    },
    {
      title: 'Hẹn gặp 2 khách lớn nhất, bàn hợp đồng cả năm',
      hours: 4,
      match: /hop dong|khach lon|doi tac/,
      result: 'Ghi chú 2 buổi gặp: khách nào hẹn ký, còn vướng điều gì',
    },
    {
      title: 'Gửi báo giá mới cho 5 khách đang hỏi',
      hours: 3,
      match: /bao gia|dang ky|quay lai|tu van/,
      result: '5 báo giá đã gửi, ngày khách hẹn trả lời',
    },
  ],
  marketing: [
    {
      title: 'Gửi mẫu và hồ sơ năng lực cho 5 khách tiềm năng',
      hours: 4,
      match: /moi|tiem nang/,
      result: 'Tên 5 khách đã nhận mẫu, người liên hệ, ngày gọi lại',
    },
    {
      title: 'Nhờ 3 khách quen giới thiệu thêm khách mới',
      hours: 3,
      match: /gioi thieu/,
      result: 'Tên 3 khách được giới thiệu và đã gọi chưa',
    },
    {
      title: 'Đăng 3 bài có ảnh sản phẩm thật lên trang công ty',
      hours: 3,
      match: /trang|bai|thuong hieu/,
      result: '3 bài đã đăng, số người nhắn hỏi',
    },
  ],
  ops: [
    {
      title: 'Họp 15 phút đầu tuần: soát việc trễ hẹn tuần trước',
      hours: 2,
      match: /dung hen|dung lich|nhanh hon/,
      result: 'Danh sách việc trễ tuần trước, lý do, ai sửa',
    },
    {
      title: 'Ghi 3 lỗi lặp lại nhiều nhất và cách chặn',
      hours: 4,
      match: /hong|loi|hao hut|phe pham|lam lai|tre cam ket/,
      result: '3 lỗi nhiều nhất, cách chặn, người giữ từng lỗi',
    },
    {
      title: 'Soát lịch tuần tới với từng tổ',
      hours: 3,
      match: /lich|hai long|cong suat/,
      result: 'Lịch tuần tới của từng tổ đã chốt',
    },
  ],
  finance: [
    {
      title: 'Gọi nhắc 3 khách nợ quá hạn lớn nhất',
      hours: 2,
      match: /thu tien|cong no|ngay thu|hoc phi/,
      result: 'Số tiền 3 khách hứa trả và ngày trả',
    },
    {
      title: 'Xem lại giá vốn 5 mặt hàng bán chạy',
      hours: 3,
      match: /lai gop|gia von/,
      result: 'Bảng giá vốn 5 mặt hàng bán chạy, mặt hàng cần chỉnh giá',
    },
    {
      title: 'Chuyển phần tiền dư vào quỹ dự phòng',
      hours: 1,
      match: /du phong|tien mat/,
      result: 'Số dư quỹ dự phòng sau khi chuyển',
    },
  ],
  people: [
    {
      title: 'Nói chuyện riêng với 2 người giỏi nhất về việc giữ người',
      hours: 2,
      match: /so nguoi|giu nguoi|nghi viec/,
      result: 'Ghi chú 2 buổi nói chuyện: điều họ cần để ở lại',
    },
    {
      title: 'Giao 1 việc lặp lại cho phần mềm hoặc mẫu sẵn',
      hours: 3,
      match: /moi nguoi|nang suat/,
      result: 'Việc đã chuyển sang phần mềm hoặc mẫu, số giờ đỡ mỗi tuần',
    },
    {
      title: 'Người nghỉ thì chia lại việc trong tổ, chưa tuyển thay',
      hours: 2,
      match: /chia viec|tuyen/,
      result: 'Bảng chia việc mới trong tổ',
    },
  ],
};

/** Pairs each target with the task that moves it; a target nothing matches takes the next free task. */
export function matchWeeklyTasks<T extends { title: string }>(
  fn: CeoFunctionKey,
  targets: T[],
): { target: T; task: WeeklyTaskTemplate }[] {
  const pool = WEEKLY_TASKS[fn];
  const used = new Set<number>();
  const picks = targets.map((target) => {
    const folded = foldVietnamese(target.title);
    const index = pool.findIndex((task, i) => !used.has(i) && task.match.test(folded));
    if (index >= 0) {
      used.add(index);
    }
    return { target, index };
  });
  return picks.map(({ target, index }) => {
    let chosen = index;
    if (chosen < 0) {
      chosen = pool.findIndex((_, i) => !used.has(i));
      if (chosen >= 0) {
        used.add(chosen);
      }
    }
    return { target, task: pool[chosen >= 0 ? chosen : 0] };
  });
}

/** This week's tasks from a plan: per function 1-3 tasks tied to the month's milestone. */
export function buildWeeklyDraft(plan: Pick<CeoPlanContent, 'functions'>): CeoWeeklyDraft {
  const items: CeoWeeklyDraft['items'] = [];
  for (const fn of plan.functions) {
    const targets = fn.targets.slice(0, CEO_LIMITS.weeklyItemsPerFunction);
    for (const { target: planTarget, task } of matchWeeklyTasks(fn.key, targets)) {
      const firstMilestone = planTarget.milestones[0]?.text ?? '';
      const isCustomVerdictTarget =
        planTarget.source === 'owner' && firstMilestone.startsWith('Tuần này:');
      items.push({
        function: fn.key,
        title: isCustomVerdictTarget ? planTarget.title : task.title,
        ownerRole: planTarget.ownerRole,
        expectedResult: isCustomVerdictTarget
          ? firstMilestone.replace(/^Tuần này:\s*/, '')
          : task.result,
        hoursLimit: isCustomVerdictTarget ? 4 : task.hours,
        // Only marketing spends a weekly share of its yearly budget; every other task is capped small.
        moneyLimit:
          fn.key === 'marketing'
            ? roundMoney(planTarget.budget / 52, 1e5)
            : Math.min(5e6, roundMoney(planTarget.budget / 52, 1e5)),
        targetId: planTarget.id,
      });
    }
  }
  return { items: items.slice(0, CEO_LIMITS.weeklyItems) };
}

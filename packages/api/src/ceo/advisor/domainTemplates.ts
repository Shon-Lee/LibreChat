import type {
  CeoLeanIdea,
  CeoMilestone,
  CeoFunctionKey,
  CeoSbscLayerKey,
} from 'librechat-data-provider';
import type { CeoDomainKey } from './domain';
import type {
  IndustryTemplate,
  RoleTemplate,
  RoutineTemplate,
  Slot,
  TargetDraft,
} from './templateTypes';
import { formatMoney, formatValue } from './numbers';

type RoleRow = [
  key: string,
  name: string,
  headcount: number,
  costM: number,
  match: RegExp,
  bulk?: true,
];
type RoutineRow = [role: string, fn: CeoFunctionKey, title: string, hours: number, auto?: true];

interface ExtraRow {
  fn: CeoFunctionKey;
  title: string;
  metric: string;
  unit: string;
  from: number;
  to: number;
  slot: Slot;
  budgetM: number;
  layer?: CeoSbscLayerKey;
  swot?: string;
  apqc?: string;
  archetype?: TargetDraft['metricArchetype'];
}

interface LeanRow {
  kind: CeoLeanIdea['kind'];
  title: string;
  detail: string;
  slot: Slot;
  hours: number;
  saveRole?: Slot;
}

interface DomainDef {
  label: string;
  growth: number;
  grossMargin: { from: number; to: number };
  season: number[];
  bottleneck: (rev0: number) => string;
  roles: RoleRow[];
  slots: Record<Slot, string>;
  routines: RoutineRow[];
  bulkTitles: IndustryTemplate['bulkTitles'];
  notDo: string[];
  focus: Record<CeoFunctionKey, string>;
  extras: ExtraRow[];
  lean: LeanRow[];
}

const round = (value: number, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;
const roundMoney = (value: number, step = 1e6) => Math.round(value / step) * step;

function quarterly(from: number, to: number, unit: string): CeoMilestone[] {
  return [3, 6, 9, 12].map((month, index) => {
    const value = round(from + ((to - from) * (index + 1)) / 4);
    return {
      month,
      value,
      text: `${month === 12 ? 'Cuối năm' : `Hết tháng ${month}`}: ${formatValue(value, unit)}`,
    };
  });
}

function build(def: DomainDef): IndustryTemplate {
  const roles: RoleTemplate[] = def.roles.map(([key, name, headcount, costM, match, bulk]) => ({
    key,
    name,
    headcount,
    monthlyCost: costM * 1e6,
    match,
    ...(bulk ? { bulk } : {}),
  }));
  const routines: RoutineTemplate[] = def.routines.map(([role, fn, title, hours, automatable]) => ({
    role,
    fn,
    title,
    hours,
    ...(automatable ? { automatable } : {}),
  }));
  return {
    label: def.label,
    growth: def.growth,
    grossMargin: def.grossMargin,
    season: def.season,
    roles,
    slots: def.slots,
    routines,
    bulkTitles: def.bulkTitles,
    notDo: def.notDo,
    focus: def.focus,
    bottleneck: (rev0) => def.bottleneck(rev0),
    extraTargets: ({ owner }) => {
      const out: Partial<Record<CeoFunctionKey, TargetDraft[]>> = {};
      for (const row of def.extras) {
        const entry: TargetDraft = {
          title: row.title,
          metric: row.metric,
          unit: row.unit,
          from: row.from,
          to: row.to,
          ownerRole: owner(row.slot),
          budget: row.budgetM * 1e6,
          source: 'estimate',
          milestones: quarterly(row.from, row.to, row.unit),
          ...(row.layer ? { sbscLayer: row.layer } : {}),
          ...(row.swot ? { swotRef: row.swot } : {}),
          ...(row.apqc ? { apqcProcess: row.apqc } : {}),
          ...(row.archetype ? { metricArchetype: row.archetype } : {}),
        };
        (out[row.fn] ??= []).push(entry);
      }
      return out;
    },
    leanIdeas: (owner, cost) =>
      def.lean.map((row) => ({
        kind: row.kind,
        title: row.title,
        detail: row.detail,
        roleKeys: [owner(row.slot)],
        hoursSavedPerWeek: row.hours,
        moneySavedPerMonth: row.saveRole ? cost(owner(row.saveRole)) : 0,
      })),
  };
}

const LOGISTICS: DomainDef = {
  label: 'vận tải, logistics',
  growth: 1.2,
  grossMargin: { from: 18, to: 21 },
  season: [6, 6, 8, 8, 8, 8, 8, 8, 9, 10, 11, 10],
  bottleneck: (rev0) =>
    `Xe chạy rỗng chiều về và khách forwarder trả chậm 60 đến 75 ngày làm hụt cỡ ${formatMoney(roundMoney(rev0 * 0.06, 1e8))}/năm lãi gộp và giam tiền mặt.`,
  roles: [
    ['giam_doc', 'Giám đốc', 1, 45, /giam doc|chu/],
    ['dieu_van', 'Điều vận & Khai thác đội xe', 3, 16, /dieu van|khai thac/],
    ['kinh_doanh', 'Kinh doanh & Chăm khách XNK', 3, 15, /kinh doanh|cham khach|xnk/],
    ['chung_tu', 'Chứng từ & Hải quan', 3, 12, /chung tu|hai quan/],
    ['ke_toan', 'Kế toán & Thu hồi công nợ', 2, 14, /ke toan|cong no/],
    ['ky_thuat', 'Kỹ thuật, Vật tư & Nhiên liệu', 3, 14, /ky thuat|vat tu|nhien lieu/],
    ['lai_xe', 'Đội lái xe & Phụ xe', 17, 13, /lai xe|phu xe|tai xe/, true],
  ],
  slots: {
    lead: 'giam_doc',
    sales: 'kinh_doanh',
    marketing: 'kinh_doanh',
    ops: 'dieu_van',
    finance: 'ke_toan',
    people: 'giam_doc',
  },
  routines: [
    ['giam_doc', 'sales', 'Gặp forwarder và chủ hàng lớn', 12],
    ['giam_doc', 'finance', 'Duyệt công nợ và dòng tiền', 6],
    ['dieu_van', 'ops', 'Xếp xe, ghép chuyến chiều về', 40],
    ['dieu_van', 'ops', 'Theo dõi lịch tàu, bãi và giờ cắt máng', 20],
    ['kinh_doanh', 'sales', 'Chào giá chuyến và hợp đồng chạy đều', 30],
    ['kinh_doanh', 'marketing', 'Tìm chủ hàng mới cho chiều về', 16],
    ['chung_tu', 'ops', 'Làm chứng từ, hải quan, phiếu cân', 40, true],
    ['ke_toan', 'finance', 'Đối chiếu và nhắc công nợ forwarder', 20],
    ['ke_toan', 'finance', 'Xuất hóa đơn, bảng kê chuyến', 16, true],
    ['ky_thuat', 'ops', 'Bảo dưỡng đầu kéo, theo dõi nhiên liệu', 30],
    ['ky_thuat', 'people', 'Kiểm tra định mức nhiên liệu từng xe', 8, true],
  ],
  bulkTitles: [
    { fn: 'ops', title: 'Chạy chuyến theo lệnh điều vận' },
    { fn: 'ops', title: 'Giao nhận, bốc xếp, kiểm container' },
    { fn: 'people', title: 'Họp an toàn và giao ca' },
  ],
  notDo: [
    'Không mua thêm đầu kéo khi chiều về còn chạy rỗng trên 30%',
    'Không nhận chuyến mới của khách nợ quá 60 ngày',
    'Không hạ giá cước dưới giá vốn để giữ khách',
  ],
  focus: {
    sales: 'Giữ khách chạy đều theo hợp đồng, bớt phụ thuộc vài forwarder lớn',
    marketing: 'Tìm chủ hàng mới lấp chiều về, tăng khách xuất nhập khẩu ký hợp đồng',
    ops: 'Giảm xe chạy rỗng, giao đúng hẹn, siết hao hụt nhiên liệu',
    finance: 'Thu tiền forwarder nhanh hơn, giữ lãi gộp, có tiền dự phòng',
    people: 'Giữ tài xế giỏi, không tăng người văn phòng',
  },
  extras: [
    {
      fn: 'sales',
      title: 'Hợp đồng chạy đều theo tháng',
      metric: 'Tỷ lệ doanh thu từ hợp đồng chạy đều',
      unit: '%',
      from: 45,
      to: 60,
      slot: 'sales',
      budgetM: 10,
    },
    {
      fn: 'sales',
      title: 'Giữ khách forwarder lớn',
      metric: 'Số khách lớn giữ được',
      unit: 'khách',
      from: 5,
      to: 7,
      slot: 'sales',
      budgetM: 0,
    },
    {
      fn: 'marketing',
      title: 'Chủ hàng mới lấp chiều về',
      metric: 'Số chủ hàng mới ký hợp đồng chạy đều',
      unit: 'khách',
      from: 0,
      to: 6,
      slot: 'marketing',
      budgetM: 20,
    },
    {
      fn: 'ops',
      title: 'Giảm tỷ lệ xe chạy rỗng chiều về',
      metric: 'Tỷ lệ chạy rỗng',
      unit: '%',
      from: 40,
      to: 28,
      slot: 'ops',
      budgetM: 40,
      layer: 'process',
      swot: 'W1',
      apqc: 'Điều phối đội xe & Ghép chuyến chiều về',
      archetype: 'cycle_time',
    },
    {
      fn: 'ops',
      title: 'Giao đúng hẹn tại cảng và kho',
      metric: 'Tỷ lệ chuyến giao đúng hẹn',
      unit: '%',
      from: 88,
      to: 95,
      slot: 'ops',
      budgetM: 20,
      layer: 'process',
    },
    {
      fn: 'ops',
      title: 'Giảm hao hụt nhiên liệu và sự cố xe',
      metric: 'Tỷ lệ hao hụt nhiên liệu vượt định mức',
      unit: '%',
      from: 7,
      to: 4,
      slot: 'ops',
      budgetM: 15,
      layer: 'sustainability',
      swot: 'W2',
      apqc: 'Kiểm soát nhiên liệu, bảo dưỡng & An toàn lái xe',
      archetype: 'quality_sustainability',
    },
    {
      fn: 'finance',
      title: 'Rút ngắn ngày thu tiền forwarder',
      metric: 'Số ngày thu tiền bình quân',
      unit: 'ngày',
      from: 65,
      to: 45,
      slot: 'finance',
      budgetM: 0,
      layer: 'financial',
      swot: 'T1',
    },
  ],
  lean: [
    {
      kind: 'automate',
      title: 'Bảng kê chuyến và hóa đơn tự động',
      detail: 'Xuất bảng kê từ lệnh điều xe, kế toán bớt chừng 10 giờ/tuần nhập tay.',
      slot: 'finance',
      hours: 10,
    },
    {
      kind: 'no_hire',
      title: 'Không tuyển thêm điều vận',
      detail: 'Ghép chuyến chiều về bằng bảng tính chung, điều vận bớt 8 giờ gọi điện mỗi tuần.',
      slot: 'ops',
      hours: 8,
    },
  ],
};

const B2B: DomainDef = {
  label: 'dịch vụ doanh nghiệp',
  growth: 1.25,
  grossMargin: { from: 40, to: 45 },
  season: [6, 7, 8, 8, 8, 9, 9, 8, 9, 10, 9, 9],
  bottleneck: (rev0) =>
    `Báo giá chậm và nghiệm thu kéo dài làm chậm thu tiền, hụt cỡ ${formatMoney(roundMoney(rev0 * 0.05, 1e8))}/năm dòng tiền.`,
  roles: [
    ['giam_doc', 'Giám đốc', 1, 45, /giam doc|chu/],
    ['kinh_doanh', 'Kinh doanh, tư vấn giải pháp', 3, 18, /kinh doanh|tu van|sale/],
    ['marketing', 'Marketing', 1, 15, /marketing/],
    ['quan_ly_du_an', 'Quản lý dự án', 3, 20, /du an|quan ly/],
    ['ke_toan', 'Kế toán', 1, 14, /ke toan/],
    ['chuyen_gia', 'Chuyên gia thực hiện', 8, 22, /chuyen gia|ky su|thuc hien/, true],
  ],
  slots: {
    lead: 'giam_doc',
    sales: 'kinh_doanh',
    marketing: 'marketing',
    ops: 'quan_ly_du_an',
    finance: 'ke_toan',
    people: 'giam_doc',
  },
  routines: [
    ['giam_doc', 'sales', 'Gặp khách doanh nghiệp lớn', 12],
    ['giam_doc', 'finance', 'Duyệt chi và dòng tiền', 6],
    ['kinh_doanh', 'sales', 'Họp tìm hiểu nhu cầu, gửi báo giá', 40],
    ['marketing', 'marketing', 'Viết bài chuyên môn, chạy quảng cáo', 25],
    ['quan_ly_du_an', 'ops', 'Theo dõi tiến độ và nghiệm thu', 36],
    ['ke_toan', 'finance', 'Xuất hóa đơn, nhắc thanh toán đợt', 20, true],
  ],
  bulkTitles: [
    { fn: 'ops', title: 'Thực hiện hạng mục cho khách' },
    { fn: 'ops', title: 'Họp tiến độ với khách' },
    { fn: 'people', title: 'Họp chuyên môn nội bộ' },
  ],
  notDo: [
    'Không nhận dự án không có người phụ trách rõ',
    'Không làm thêm việc ngoài hợp đồng mà không tính tiền',
    'Không tuyển thêm người văn phòng',
  ],
  focus: {
    sales: 'Rút ngắn thời gian từ gặp khách đến báo giá',
    marketing: 'Thêm khách doanh nghiệp qua giới thiệu và bài chuyên môn',
    ops: 'Giao đúng tiến độ, nghiệm thu nhanh',
    finance: 'Thu tiền đúng đợt, giữ lãi gộp',
    people: 'Giữ chuyên gia giỏi',
  },
  extras: [
    {
      fn: 'sales',
      title: 'Báo giá trong 1 ngày',
      metric: 'Tỷ lệ báo giá gửi trong 1 ngày',
      unit: '%',
      from: 40,
      to: 80,
      slot: 'sales',
      budgetM: 5,
    },
    {
      fn: 'ops',
      title: 'Giao đúng tiến độ dự án',
      metric: 'Tỷ lệ dự án đúng tiến độ',
      unit: '%',
      from: 75,
      to: 90,
      slot: 'ops',
      budgetM: 15,
    },
    {
      fn: 'ops',
      title: 'Giảm làm lại và sửa ngoài hợp đồng',
      metric: 'Tỷ lệ giờ làm lại',
      unit: '%',
      from: 12,
      to: 6,
      slot: 'ops',
      budgetM: 10,
      layer: 'sustainability',
      swot: 'W2',
      archetype: 'quality_sustainability',
    },
    {
      fn: 'finance',
      title: 'Thu tiền đúng đợt nghiệm thu',
      metric: 'Số ngày thu tiền bình quân',
      unit: 'ngày',
      from: 50,
      to: 35,
      slot: 'finance',
      budgetM: 0,
      layer: 'financial',
    },
  ],
  lean: [
    {
      kind: 'automate',
      title: 'Báo giá theo gói có sẵn',
      detail: 'Bảng giá gói dịch vụ gửi sẵn, kinh doanh dành giờ cho cuộc gặp.',
      slot: 'sales',
      hours: 8,
    },
  ],
};

const HEALTH: DomainDef = {
  label: 'y tế, chăm sóc sức khỏe',
  growth: 1.2,
  grossMargin: { from: 50, to: 55 },
  season: [8, 7, 8, 8, 8, 8, 8, 8, 9, 9, 9, 10],
  bottleneck: (rev0) =>
    `Ca bỏ hẹn và liệu trình bỏ dở làm hụt cỡ ${formatMoney(roundMoney(rev0 * 0.08, 1e8))}/năm.`,
  roles: [
    ['giam_doc', 'Giám đốc, bác sĩ chủ', 1, 50, /giam doc|chu/],
    ['le_tan', 'Lễ tân, chăm sóc khách', 2, 10, /le tan|cham soc/],
    ['marketing', 'Marketing', 1, 14, /marketing/],
    ['ke_toan', 'Kế toán', 1, 13, /ke toan/],
    ['bac_si', 'Bác sĩ, kỹ thuật viên', 6, 28, /bac si|ky thuat vien|dieu duong/, true],
  ],
  slots: {
    lead: 'giam_doc',
    sales: 'le_tan',
    marketing: 'marketing',
    ops: 'bac_si',
    finance: 'ke_toan',
    people: 'giam_doc',
  },
  routines: [
    ['giam_doc', 'finance', 'Duyệt chi và dòng tiền', 6],
    ['le_tan', 'sales', 'Đặt lịch và nhắc hẹn', 40, true],
    ['marketing', 'marketing', 'Chạy quảng cáo, trả lời tin nhắn', 25],
    ['ke_toan', 'finance', 'Thu tiền liệu trình, xuất hóa đơn', 18, true],
  ],
  bulkTitles: [
    { fn: 'ops', title: 'Khám và điều trị theo lịch hẹn' },
    { fn: 'ops', title: 'Hồ sơ bệnh án' },
    { fn: 'people', title: 'Họp chuyên môn' },
  ],
  notDo: [
    'Không mở thêm cơ sở khi lịch khám chưa kín 80%',
    'Không giảm giá liệu trình để kéo khách',
  ],
  focus: {
    sales: 'Tăng tỷ lệ khách đặt hẹn sau tư vấn',
    marketing: 'Thêm bệnh nhân mới qua giới thiệu',
    ops: 'Giảm bỏ hẹn, hoàn thành liệu trình',
    finance: 'Thu tiền liệu trình, giữ lãi gộp',
    people: 'Giữ bác sĩ và kỹ thuật viên giỏi',
  },
  extras: [
    {
      fn: 'sales',
      title: 'Đặt hẹn sau tư vấn',
      metric: 'Tỷ lệ đặt hẹn sau tư vấn',
      unit: '%',
      from: 45,
      to: 60,
      slot: 'sales',
      budgetM: 5,
    },
    {
      fn: 'ops',
      title: 'Giảm ca bỏ hẹn',
      metric: 'Tỷ lệ ca bỏ hẹn',
      unit: '%',
      from: 15,
      to: 8,
      slot: 'ops',
      budgetM: 10,
    },
    {
      fn: 'ops',
      title: 'Giảm liệu trình bỏ dở và sự cố',
      metric: 'Tỷ lệ liệu trình bỏ dở',
      unit: '%',
      from: 18,
      to: 10,
      slot: 'ops',
      budgetM: 10,
      layer: 'sustainability',
      swot: 'W2',
      archetype: 'quality_sustainability',
    },
    {
      fn: 'finance',
      title: 'Thu tiền liệu trình trước',
      metric: 'Tỷ lệ thu trước liệu trình',
      unit: '%',
      from: 40,
      to: 60,
      slot: 'finance',
      budgetM: 0,
      layer: 'financial',
    },
  ],
  lean: [
    {
      kind: 'automate',
      title: 'Nhắn nhắc hẹn tự động',
      detail: 'Tin nhắn nhắc lịch trước 1 ngày, lễ tân bớt 8 giờ gọi điện mỗi tuần.',
      slot: 'sales',
      hours: 8,
    },
  ],
};

const CONSTRUCTION: DomainDef = {
  label: 'xây dựng, thi công',
  growth: 1.15,
  grossMargin: { from: 15, to: 18 },
  season: [5, 6, 8, 9, 9, 9, 9, 9, 9, 10, 9, 8],
  bottleneck: (rev0) =>
    `Nghiệm thu chậm và vật tư hao hụt làm kẹt cỡ ${formatMoney(roundMoney(rev0 * 0.08, 1e8))} tiền ở công trình.`,
  roles: [
    ['giam_doc', 'Giám đốc', 1, 50, /giam doc|chu/],
    ['dau_thau', 'Kinh doanh, đấu thầu', 2, 20, /dau thau|kinh doanh/],
    ['du_toan', 'Dự toán, kế hoạch', 2, 18, /du toan|ke hoach/],
    ['chi_huy', 'Chỉ huy công trường', 3, 22, /chi huy|giam sat/],
    ['ke_toan', 'Kế toán', 2, 14, /ke toan/],
    ['vat_tu', 'Vật tư, kho', 2, 12, /vat tu|kho/],
    ['tho', 'Đội thợ thi công', 20, 12, /tho|thi cong/, true],
  ],
  slots: {
    lead: 'giam_doc',
    sales: 'dau_thau',
    marketing: 'dau_thau',
    ops: 'chi_huy',
    finance: 'ke_toan',
    people: 'giam_doc',
  },
  routines: [
    ['giam_doc', 'finance', 'Duyệt chi và dòng tiền', 6],
    ['dau_thau', 'sales', 'Làm hồ sơ thầu, báo giá', 40],
    ['du_toan', 'ops', 'Bóc khối lượng, lập dự toán', 36],
    ['chi_huy', 'ops', 'Giám sát tiến độ công trường', 40],
    ['ke_toan', 'finance', 'Hồ sơ thanh toán, nghiệm thu', 24],
    ['vat_tu', 'ops', 'Nhập xuất vật tư', 30],
  ],
  bulkTitles: [
    { fn: 'ops', title: 'Thi công theo bản vẽ' },
    { fn: 'ops', title: 'An toàn công trường' },
    { fn: 'people', title: 'Họp giao ca' },
  ],
  notDo: [
    'Không nhận công trình khi chủ đầu tư cũ còn nợ quá 60 ngày',
    'Không mua thêm máy khi chưa có hợp đồng',
  ],
  focus: {
    sales: 'Thắng thầu công trình đúng sức, giá có lãi',
    marketing: 'Thêm chủ đầu tư giới thiệu',
    ops: 'Đúng tiến độ, giảm hao hụt vật tư',
    finance: 'Thu tiền theo mốc nghiệm thu',
    people: 'Giữ thợ giỏi, đội ổn định',
  },
  extras: [
    {
      fn: 'sales',
      title: 'Tỷ lệ thắng thầu',
      metric: 'Tỷ lệ thắng thầu',
      unit: '%',
      from: 20,
      to: 30,
      slot: 'sales',
      budgetM: 20,
    },
    {
      fn: 'ops',
      title: 'Công trình đúng tiến độ',
      metric: 'Tỷ lệ hạng mục đúng tiến độ',
      unit: '%',
      from: 70,
      to: 88,
      slot: 'ops',
      budgetM: 30,
    },
    {
      fn: 'ops',
      title: 'Giảm hao hụt vật tư và tai nạn',
      metric: 'Tỷ lệ hao hụt vật tư',
      unit: '%',
      from: 6,
      to: 3,
      slot: 'ops',
      budgetM: 15,
      layer: 'sustainability',
      swot: 'W2',
      archetype: 'quality_sustainability',
    },
    {
      fn: 'finance',
      title: 'Thu tiền theo mốc nghiệm thu',
      metric: 'Số ngày thu tiền sau nghiệm thu',
      unit: 'ngày',
      from: 60,
      to: 40,
      slot: 'finance',
      budgetM: 0,
      layer: 'financial',
    },
  ],
  lean: [
    {
      kind: 'automate',
      title: 'Nhật ký công trường bằng mẫu sẵn',
      detail: 'Chỉ huy ghi nhật ký bằng mẫu, kế toán bớt đối chiếu thủ công.',
      slot: 'ops',
      hours: 6,
    },
  ],
};

const WHOLESALE: DomainDef = {
  label: 'bán sỉ, phân phối',
  growth: 1.15,
  grossMargin: { from: 14, to: 16 },
  season: [7, 6, 8, 8, 8, 8, 8, 8, 9, 10, 10, 10],
  bottleneck: (rev0) =>
    `Hàng tồn lâu và đại lý nợ quá hạn làm kẹt cỡ ${formatMoney(roundMoney(rev0 * 0.07, 1e8))} vốn.`,
  roles: [
    ['giam_doc', 'Giám đốc', 1, 45, /giam doc|chu/],
    ['kinh_doanh', 'Kinh doanh, chăm đại lý', 4, 15, /kinh doanh|dai ly/],
    ['marketing', 'Marketing', 1, 13, /marketing/],
    ['kho', 'Thủ kho, soạn hàng', 4, 11, /kho|soan hang/],
    ['ke_toan', 'Kế toán, công nợ', 2, 14, /ke toan|cong no/],
    ['giao_hang', 'Tài xế, giao hàng', 8, 12, /tai xe|giao hang/, true],
  ],
  slots: {
    lead: 'giam_doc',
    sales: 'kinh_doanh',
    marketing: 'marketing',
    ops: 'kho',
    finance: 'ke_toan',
    people: 'giam_doc',
  },
  routines: [
    ['giam_doc', 'finance', 'Duyệt hạn mức nợ đại lý', 6],
    ['kinh_doanh', 'sales', 'Đi tuyến chăm đại lý, lấy đơn', 40],
    ['marketing', 'marketing', 'Quảng bá sản phẩm mới tới đại lý', 20],
    ['kho', 'ops', 'Kiểm kho, soạn hàng', 40],
    ['ke_toan', 'finance', 'Đối chiếu và nhắc công nợ đại lý', 24],
  ],
  bulkTitles: [
    { fn: 'ops', title: 'Giao hàng theo tuyến' },
    { fn: 'ops', title: 'Bốc xếp' },
    { fn: 'people', title: 'Họp giao ca' },
  ],
  notDo: [
    'Không xuất hàng chịu cho đại lý nợ vượt hạn mức',
    'Không nhập thêm mã hàng khi tồn lâu chưa xả',
  ],
  focus: {
    sales: 'Tăng sản lượng đại lý đặt đều',
    marketing: 'Thêm đại lý mới',
    ops: 'Giảm hàng tồn lâu, giao đúng hẹn',
    finance: 'Thu nợ đại lý đúng hạn',
    people: 'Giữ nhân viên tuyến giỏi',
  },
  extras: [
    {
      fn: 'sales',
      title: 'Đại lý đặt đều hằng tháng',
      metric: 'Số đại lý đặt đều',
      unit: 'đại lý',
      from: 30,
      to: 40,
      slot: 'sales',
      budgetM: 10,
    },
    {
      fn: 'ops',
      title: 'Giảm hàng tồn lâu',
      metric: 'Tỷ lệ hàng tồn trên 90 ngày',
      unit: '%',
      from: 15,
      to: 8,
      slot: 'ops',
      budgetM: 20,
    },
    {
      fn: 'ops',
      title: 'Giảm hao hụt kho',
      metric: 'Tỷ lệ hao hụt kho',
      unit: '%',
      from: 2,
      to: 1,
      slot: 'ops',
      budgetM: 10,
      layer: 'sustainability',
      swot: 'W2',
      archetype: 'quality_sustainability',
    },
    {
      fn: 'finance',
      title: 'Thu nợ đại lý đúng hạn',
      metric: 'Số ngày thu tiền bình quân',
      unit: 'ngày',
      from: 45,
      to: 30,
      slot: 'finance',
      budgetM: 0,
      layer: 'financial',
    },
  ],
  lean: [
    {
      kind: 'automate',
      title: 'Hạn mức nợ từng đại lý',
      detail: 'Bảng hạn mức và cảnh báo vượt nợ, kế toán bớt 6 giờ đối chiếu mỗi tuần.',
      slot: 'finance',
      hours: 6,
    },
  ],
};

export const DOMAIN_TEMPLATES: Partial<Record<CeoDomainKey, IndustryTemplate>> = {
  logistics: build(LOGISTICS),
  b2b_services: build(B2B),
  healthcare: build(HEALTH),
  construction: build(CONSTRUCTION),
  wholesale: build(WHOLESALE),
};

import { assume, finish, EMPTY_MEMORY } from './kit';
import type { CompanyInput, CompanyT } from '../schema';

type ItemRow = {
  id: string;
  name: string;
  group: string;
  baseVolume: number;
  planVolume: number;
  baseList: number;
  baseDisc: number;
  baseNet: number;
  baseCost: number;
  planList: number;
  planDisc: number;
  planNet: number;
  planCost: number;
  hoursPerThousand: number;
  isNew?: boolean;
  driver?: { factor: string; perUnit: number };
};

const SEASON = [0.07, 0.06, 0.075, 0.08, 0.085, 0.085, 0.085, 0.09, 0.09, 0.095, 0.1, 0.085];

/**
 * 10 dòng bao bì chuẩn của Bao bì Phú An:
 * Năm gốc 2026: 20,00 triệu đơn vị -> 186,40 tỷ doanh thu thực thu.
 * Kế hoạch Chuẩn 2027: 23,28 triệu đơn vị -> 242,00 tỷ doanh thu thực thu (Lãi gộp 54,19 tỷ ~ 22,4%, Lãi ròng ~16,6 tỷ).
 */
const ROWS: ItemRow[] = [
  {
    id: 'M01',
    name: 'Thùng hàng tiêu dùng 3 lớp giao hằng tuần',
    group: 'Khách sỉ tiêu dùng',
    baseVolume: 6400000,
    planVolume: 6600000,
    baseList: 8400,
    baseDisc: 0.0238,
    baseNet: 8200,
    baseCost: 6680,
    planList: 8650,
    planDisc: 0.0231,
    planNet: 8450,
    planCost: 6670,
    hoursPerThousand: 0.55,
  },
  {
    id: 'M02',
    name: 'Thùng hàng tiêu dùng 5 lớp chịu lực in 3 màu',
    group: 'Khách sỉ tiêu dùng',
    baseVolume: 3600000,
    planVolume: 4300000,
    baseList: 11800,
    baseDisc: 0.0254,
    baseNet: 11500,
    baseCost: 9240,
    planList: 12200,
    planDisc: 0.0246,
    planNet: 11900,
    planCost: 9080,
    hoursPerThousand: 0.78,
  },
  {
    id: 'M03',
    name: 'Bộ thùng kèm vách ngăn carton bế sẵn',
    group: 'Khách sỉ tiêu dùng',
    baseVolume: 240000,
    planVolume: 500000,
    baseList: 12460,
    baseDisc: 0.0233,
    baseNet: 12170,
    baseCost: 9450,
    planList: 13000,
    planDisc: 0.0231,
    planNet: 12700,
    planCost: 9520,
    hoursPerThousand: 0.85,
  },
  {
    id: 'M04',
    name: 'Thùng công nghiệp 5 lớp khách xưởng',
    group: 'Khách xưởng và đại lý',
    baseVolume: 3500000,
    planVolume: 3800000,
    baseList: 11500,
    baseDisc: 0.0261,
    baseNet: 11200,
    baseCost: 9120,
    planList: 11800,
    planDisc: 0.0254,
    planNet: 11500,
    planCost: 8950,
    hoursPerThousand: 0.76,
  },
  {
    id: 'M05',
    name: 'Thùng carton 2 lớp sóng qua 25 đại lý trả nhanh',
    group: 'Khách xưởng và đại lý',
    baseVolume: 4200000,
    planVolume: 3680000,
    baseList: 8650,
    baseDisc: 0.0751,
    baseNet: 8000,
    baseCost: 6740,
    planList: 8550,
    planDisc: 0.0749,
    planNet: 7910,
    planCost: 6460,
    hoursPerThousand: 0.52,
  },
  {
    id: 'M06',
    name: 'Đơn vừa 8 đến 15 triệu chạy gom chiều thứ Năm',
    group: 'Đơn nhỏ gom ca',
    baseVolume: 1200000,
    planVolume: 880000,
    baseList: 8800,
    baseDisc: 0.025,
    baseNet: 8580,
    baseCost: 7520,
    planList: 9200,
    planDisc: 0.0239,
    planNet: 8980,
    planCost: 7450,
    hoursPerThousand: 0.6,
  },
  {
    id: 'M07',
    name: 'Đơn lẻ vãng lai dưới 8 triệu nhường đại lý cấp 2',
    group: 'Đơn nhỏ gom ca',
    baseVolume: 860000,
    planVolume: 0,
    baseList: 7560,
    baseDisc: 0,
    baseNet: 7560,
    baseCost: 8800,
    planList: 7560,
    planDisc: 0,
    planNet: 7560,
    planCost: 8800,
    hoursPerThousand: 1.15,
  },
  {
    id: 'M08',
    name: 'Thùng thủy sản kho lạnh phủ chống ẩm',
    group: 'Mảng mới 2027',
    baseVolume: 0,
    planVolume: 1600000,
    baseList: 14100,
    baseDisc: 0.0248,
    baseNet: 13750,
    baseCost: 9830,
    planList: 14100,
    planDisc: 0.0248,
    planNet: 13750,
    planCost: 9830,
    hoursPerThousand: 0.92,
    isNew: true,
    driver: { factor: 'cold_customers', perUnit: 1600000 / 6 },
  },
  {
    id: 'M09',
    name: 'Hộp dược phẩm và sữa bảo quản lạnh',
    group: 'Mảng mới 2027',
    baseVolume: 0,
    planVolume: 1120000,
    baseList: 12800,
    baseDisc: 0.0234,
    baseNet: 12500,
    baseCost: 9380,
    planList: 12800,
    planDisc: 0.0234,
    planNet: 12500,
    planCost: 9380,
    hoursPerThousand: 0.88,
    isNew: true,
    driver: { factor: 'pharma_customers', perUnit: 280000 },
  },
  {
    id: 'M10',
    name: 'Thùng gỗ và gia dụng 5 lớp khổ lớn xuất khẩu',
    group: 'Mảng mới 2027',
    baseVolume: 0,
    planVolume: 800000,
    baseList: 15400,
    baseDisc: 0.026,
    baseNet: 15000,
    baseCost: 11780,
    planList: 15400,
    planDisc: 0.026,
    planNet: 15000,
    planCost: 11780,
    hoursPerThousand: 0.95,
    isNew: true,
    driver: { factor: 'wood_customers', perUnit: 160000 },
  },
];

const items = (): CompanyInput['items'] =>
  ROWS.map((r) => ({
    id: r.id,
    name: r.name,
    group: r.group,
    unitLabel: 'thùng',
    isNew: r.isNew ?? false,
    base: {
      volume: r.baseVolume,
      listPrice: r.baseList,
      discountRate: r.baseDisc,
      channelFeeRate: 0,
      netPrice: r.baseNet,
      unitCost: r.baseCost,
    },
    plan: {
      volume: r.planVolume,
      listPrice: r.planList,
      discountRate: r.planDisc,
      channelFeeRate: 0,
      netPrice: r.planNet,
      unitCost: r.planCost,
    },
    seasonShare: SEASON,
    ...(r.driver ? { volumeDriver: { factors: [r.driver.factor], perUnit: r.driver.perUnit } } : {}),
  }));

/** Trần giờ máy mỗi tháng của 2 nhà máy Bình Dương và Tân Uyên (đạt ~96% ở tháng đỉnh T11 kịch bản Chuẩn, vượt trần ở kịch bản Kéo giãn). */
export const PHUAN_CEILING = 1690;

export function buildPhuAn(): CompanyT {
  const usagePerUnit: Record<string, number> = {};
  for (const r of ROWS) {
    usagePerUnit[r.id] = r.hoursPerThousand / 1000;
  }
  return finish('manufacturing_b2b', {
    id: 'phu-an',
    name: 'Bao bì Phú An',
    asOf: '2026-11-30',
    isDemo: true,
    fiscalYear: 2027,
    items: items(),
    market: {
      icp: [
        { id: 'icp1', name: 'Nhà máy thủy sản và rau quả đông lạnh xuất khẩu', size: 160, fit: 0.84 },
        { id: 'icp2', name: 'Nhà máy dược phẩm và sữa bảo quản lạnh', size: 90, fit: 0.76 },
        { id: 'icp3', name: 'Xưởng gỗ nội thất và gia dụng xuất khẩu bán kính 25 km', size: 220, fit: 0.72 },
      ],
      antiPersona: [
        { id: 'ap1', name: 'Cửa hàng nhỏ đặt dưới 10 triệu đòi in nhiều màu', reason: 'Thay khuôn mất 47 phút như đơn lớn, gây lỗ ròng' },
        { id: 'ap2', name: 'Thương lái đòi nợ trên 60 ngày không bảo lãnh', reason: 'Biên mỏng dưới 9% nhưng giam vốn gấp đôi khách xưởng' },
      ],
      offer: [
        { id: 'of1', name: 'Gói kho lạnh chống ẩm giao bù trong 24 giờ', itemIds: ['M08', 'M09'] },
        { id: 'of2', name: 'Gói giao đúng giờ cho khách hàng tiêu dùng kèm vách ngăn', itemIds: ['M01', 'M02', 'M03'] },
        { id: 'of3', name: 'Gói chạy gom chiều thứ Năm', itemIds: ['M06'] },
      ],
      funnel: [
        { stage: 'Danh sách nhà máy mục tiêu', count: 48, conv: 0.58 },
        { stage: 'Giao lô mẫu thử 48 giờ', count: 19, conv: 0.63 },
        { stage: 'Ký hợp đồng khung cả năm', count: 6, conv: 0.67 },
      ],
      retention: { periodMonths: 12, rate: 0.88 },
    },
    capacity: {
      resourceName: 'giờ máy',
      unitLabel: 'giờ',
      ceilingPerPeriod: PHUAN_CEILING,
      usagePerUnit,
      expandOptions: [{ id: 'line2', name: 'Mở ca tối thứ Bảy xưởng Tân Uyên', addCeiling: 240, capex: 3000000000, leadMonths: 2 }],
    },
    assumptions: [
      assume('price_delta', 'Chênh giá bán so với kế hoạch', 'ratio', 0, -0.2, 0.3),
      assume('input_cost_delta', 'Giá giấy cuộn tăng', 'ratio', 0, -0.3, 0.5, 'Giá giấy tăng vượt 4% được điều chỉnh theo hợp đồng khung'),
      assume('input_cost_share', 'Tỷ trọng giấy cuộn trên giá vốn', 'ratio', 0.83, 0, 1),
      assume('input_cost_passthrough', 'Phần giá giấy tăng chuyển sang giá bán', 'ratio', 0.72, 0, 1),
      assume('existing_growth_delta', 'Tăng trưởng sản lượng khách hiện hữu', 'ratio', 0, -0.3, 0.5),
      assume('cold_customers', 'Số khách thủy sản kho lạnh chốt mới', 'khách', 6, 0, 20),
      assume('pharma_customers', 'Số khách dược và sữa chốt mới', 'khách', 4, 0, 20),
      assume('wood_customers', 'Số khách gỗ xuất khẩu chốt mới', 'khách', 5, 0, 20),
      assume('dso_days', 'Số ngày khách trả tiền sau giao hàng', 'ngày', 37, 15, 120),
      assume('dso_days_current', 'Số ngày khách trả tiền hiện tại', 'ngày', 54, 15, 120),
      assume('dio_days', 'Số ngày dự trữ giấy cuộn trong kho', 'ngày', 22, 0, 120),
      assume('dio_days_current', 'Số ngày dự trữ giấy cuộn hiện tại', 'ngày', 26, 0, 120),
      assume('dpo_days', 'Số ngày trả tiền nhà máy giấy', 'ngày', 30, 0, 90),
      assume('tax_rate', 'Thuế thu nhập doanh nghiệp', 'ratio', 0.2, 0, 0.4),
      assume('interest_rate', 'Lãi suất vay vốn lưu động', 'ratio', 0.075, 0, 0.3),
      assume('debt_balance', 'Dư nợ vay ngắn hạn ngân hàng', 'dong', 24000000000, 0, 200000000000),
      assume('depreciation_annual', 'Khấu hao máy hiện hữu', 'dong', 3600000000, 0, 50000000000),
      assume('capex_life_years', 'Số năm khấu hao thiết bị mới', 'năm', 8, 1, 30),
      assume('opening_cash', 'Tiền mặt đầu năm', 'dong', 29000000000, 0, 500000000000),
      assume('other_income', 'Thu nhập khác', 'dong', 0, 0, 20000000000),
      assume('opex_adjustment', 'Điều chỉnh chi phí vận hành', 'dong', 0, -20000000000, 20000000000),
      assume('payroll_delta', 'Chênh quỹ lương', 'ratio', 0, -0.2, 0.3),
      assume('ops.changeoverShare', 'Tỷ lệ giờ dừng máy đổi khuôn', 'ratio', 0.112, 0, 0.5),
      assume('top_client_revenue', 'Doanh thu khách hàng lớn nhất', 'dong', 38000000000, 0, 200000000000),
      assume('capex.coating_cluster.month', 'Tháng mua cụm phủ chống ẩm 2,4 tỷ', 'tháng', 4, 1, 12),
      assume('expand.line2', 'Tháng mở thêm ca máy tối (0 là chưa mở)', 'tháng', 0, 0, 12),
    ],
    derived: [
      { id: 'ar.overdueShare', label: 'Nợ khách quá hạn / tổng phải thu', unit: 'ratio', op: 'affine', args: ['dso_days'], scale: 0.0048, offset: -0.102 },
      { id: 'conc.topClient', label: 'Một khách lớn nhất / tổng doanh thu', unit: 'ratio', op: 'ratio', args: ['top_client_revenue', 'pl.revenue'] },
    ],
    scenarios: [
      {
        id: 'conservative',
        label: 'Thận trọng',
        overrides: { existing_growth_delta: -0.05576, cold_customers: 4, pharma_customers: 2, wood_customers: 3, dso_days: 41 },
      },
      { id: 'base', label: 'Chuẩn', overrides: {} },
      {
        id: 'stretch',
        label: 'Bứt phá',
        overrides: { existing_growth_delta: 0.0552, cold_customers: 8, pharma_customers: 6, wood_customers: 6, dio_days: 26 },
      },
    ],
    riskOpps: [
      { id: 'r1', kind: 'risk', title: 'Giấy cuộn nguyên liệu tăng giá vượt 12%', probability: 0.4, effect: { nodeId: 'input_cost_delta', delta: 0.12, mode: 'add' }, on: false, owner: 'Anh Minh', pairId: 'o2' },
      { id: 'r2', kind: 'risk', title: 'Khách kiểm định mẫu chậm làm hụt 2 khách kho lạnh', probability: 0.3, effect: { nodeId: 'cold_customers', delta: -2, mode: 'add' }, on: false, owner: 'Anh Hùng' },
      { id: 'r3', kind: 'risk', title: 'Bao bì Tân Phú hạ giá 4% giữ khách kho lạnh', probability: 0.3, effect: { nodeId: 'item.m08.price', delta: -0.04, mode: 'mul' }, on: false, owner: 'Anh Tuấn', pairId: 'o3' },
      { id: 'r4', kind: 'risk', title: 'Đại lý tỉnh trả chậm kéo thời hạn thu nợ thêm 5 ngày', probability: 0.35, effect: { nodeId: 'dso_days', delta: 5, mode: 'add' }, on: false, owner: 'Chị Hà' },
      { id: 'r5', kind: 'risk', title: 'Kẹt cảng Cát Lái làm giảm 15% đơn gỗ xuất khẩu', probability: 0.25, effect: { nodeId: 'item.m10.demand', delta: -0.15, mode: 'mul' }, on: false, owner: 'Anh Minh' },
      { id: 'r6', kind: 'risk', title: 'Sự cố lô sóng làm giảm 3% trần giờ máy', probability: 0.2, effect: { nodeId: 'capacity.ceiling', delta: -0.03, mode: 'mul' }, on: false, owner: 'Anh Hùng' },
      { id: 'o1', kind: 'opportunity', title: 'Bán kèm bộ vách ngăn carton tăng 50% sản lượng M03', probability: 0.45, effect: { nodeId: 'item.m03.demand', delta: 0.5, mode: 'mul' }, on: false, owner: 'Anh Tuấn' },
      { id: 'o2', kind: 'opportunity', title: 'Gom 7 khổ cuộn chuẩn sớm giúp giá vốn giấy giảm 3%', probability: 0.4, effect: { nodeId: 'input_cost_delta', delta: -0.03, mode: 'add' }, on: false, owner: 'Anh Minh', pairId: 'r1' },
      { id: 'o3', kind: 'opportunity', title: 'Đơn giao gấp 24 giờ mùa tôm cộng phụ phí 6%', probability: 0.3, effect: { nodeId: 'item.m08.price', delta: 0.06, mode: 'mul' }, on: false, owner: 'Anh Tuấn', pairId: 'r3' },
      { id: 'o4', kind: 'opportunity', title: 'Lùi tuyển gián tiếp đợt 2 tiết kiệm 1,4 tỷ chi vận hành', probability: 0.5, effect: { nodeId: 'opex_adjustment', delta: -1400000000, mode: 'add' }, on: false, owner: 'Chị Lan' },
      { id: 'o5', kind: 'opportunity', title: 'Ép kiện lề giấy bán thẳng nhà máy giấy thu 1,0 tỷ', probability: 0.5, effect: { nodeId: 'other_income', delta: 1000000000, mode: 'add' }, on: false, owner: 'Anh Hùng' },
      { id: 'o6', kind: 'opportunity', title: 'Nhận gia công sóng 5 lớp ca đêm thu thêm 0,9 tỷ', probability: 0.3, effect: { nodeId: 'other_income', delta: 900000000, mode: 'add' }, on: false, owner: 'Anh Hùng' },
    ],
    sixP: [
      { id: 'p1', p: 'product', lesson: '82% sản lượng 2026 là thùng thường lãi mỏng, thiếu lớp phủ ẩm', action: 'Lắp cụm phủ chống ẩm tháng 4 và bán kèm bộ vách ngăn', nodeId: 'item.m08.demand' },
      { id: 'p2', p: 'price', lesson: '7 bảng báo giá rời cập nhật giá giấy trễ 2 tuần', action: 'Gộp về 1 bảng giá giấy hằng tuần kèm điều khoản trượt giá 4%', nodeId: 'input_cost_passthrough' },
      { id: 'p3', p: 'place', lesson: 'Bỏ trống cụm kho lạnh Long Hậu, Sóng Thần trong bán kính 70 km', action: 'Lập tổ 3 nhân viên kinh doanh kỹ thuật bám sát khu công nghiệp', nodeId: 'cold_customers' },
      { id: 'p4', p: 'promotion', lesson: 'Thưởng đại lý theo doanh số ký gây kẹt 9,6 tỷ nợ quá hạn', action: 'Đổi sang chiết khấu trả sớm 1,5% và gói mẫu thử 48 giờ', nodeId: 'dso_days' },
      { id: 'p5', p: 'people', lesson: 'Thưởng kinh doanh theo doanh số làm nhận bừa đơn lẻ lỗ vốn', action: 'Tuyển 1 kỹ sư thiết kế mẫu và tính thưởng theo lãi gộp thực thu', nodeId: 'staff.headcount' },
      { id: 'p6', p: 'process', lesson: 'Tồn 19 khổ giấy lẻ làm mất 22,4% giờ máy dừng đổi khuôn', action: 'Gom về 7 khổ cuộn chuẩn và chạy đơn vừa vào chiều thứ Năm', nodeId: 'ops.changeoverShare' },
    ],
    calendar: [
      { id: 'c1', dept: 'Kinh doanh', label: 'Áp mức đơn tối thiểu 15 triệu và giao 19 lô mẫu 48 giờ', startMonth: 1, endMonth: 3, owner: 'Anh Tuấn', nodeIds: ['cold_customers'] },
      { id: 'c2', dept: 'Kỹ thuật mẫu', label: 'Gian hàng hội chợ bao bì và hồ sơ chứng nhận giấy sạch', startMonth: 3, endMonth: 5, owner: 'Tổ mở khách mới', nodeIds: ['pharma_customers'] },
      { id: 'c3', dept: 'Sản xuất', label: 'Lắp cụm phủ chống ẩm 2,4 tỷ và ca gom thứ Năm', startMonth: 4, endMonth: 6, owner: 'Anh Hùng', nodeIds: ['capex.coating_cluster.month'] },
      { id: 'c4', dept: 'Mua hàng và kho', label: 'Gom 19 khổ cuộn về 7 khổ chuẩn và giữ kho đệm 7 ngày', startMonth: 2, endMonth: 12, owner: 'Anh Minh', nodeIds: ['dio_days'] },
      { id: 'c5', dept: 'Tài chính', label: 'Thu hồi nợ quá hạn và rà dự báo vào ngày 05 hằng tháng', startMonth: 1, endMonth: 12, owner: 'Chị Lan và Chị Hà', nodeIds: ['dso_days'] },
    ],
    budget: [
      { id: 'b1', label: 'Chạy mẫu thử 48 giờ và kiểm định độ chịu nén thùng', dept: 'Kỹ thuật mẫu', isCapex: false, amount: 1180000000, startMonth: 1, endMonth: 12 },
      { id: 'b2', label: 'Hội chợ ngành bao bì và công tác phí gặp khách xưởng', dept: 'Kinh doanh', isCapex: false, amount: 1400000000, startMonth: 1, endMonth: 12 },
      { id: 'b3', label: 'Hoa hồng 6,5% lãi gộp và thưởng mở hợp đồng khung', dept: 'Kinh doanh', isCapex: false, amount: 5760000000, startMonth: 1, endMonth: 12 },
      { id: 'b4', label: 'Chiết khấu trả sớm 1,5% và vận hành kho đệm', dept: 'Mua hàng và kho', isCapex: false, amount: 5950000000, startMonth: 1, endMonth: 12 },
      { id: 'b5', label: 'Phần mềm báo giá giấy tuần, kiểm toán và quản lý chung', dept: 'Tài chính', isCapex: false, amount: 5540000000, startMonth: 1, endMonth: 12 },
      { id: 'b6', label: 'Mua cụm phủ chống ẩm trích từ tiền thu nợ', activityId: 'coating_cluster', dept: 'Sản xuất', isCapex: true, amount: 2400000000, startMonth: 4, endMonth: 4, monthNode: 'capex.coating_cluster.month' },
    ],
    staff: [
      { id: 's1', name: 'Kinh doanh', costBucket: 'opex', headcountBase: 9, headcountPlan: 9, hireMonth: 1, monthlyCostPerHead: 18500000 },
      { id: 's2', name: 'Kỹ thuật mẫu', costBucket: 'opex', headcountBase: 1, headcountPlan: 2, hireMonth: 2, monthlyCostPerHead: 19000000 },
      { id: 's3', name: 'Sản xuất 2 xưởng', costBucket: 'in_unit_cost', headcountBase: 168, headcountPlan: 171, hireMonth: 4, monthlyCostPerHead: 10100000 },
      { id: 's4', name: 'Mua hàng và kho', costBucket: 'opex', headcountBase: 22, headcountPlan: 23, hireMonth: 5, monthlyCostPerHead: 10500000 },
      { id: 's5', name: 'Tài chính và hành chính', costBucket: 'opex', headcountBase: 14, headcountPlan: 14, hireMonth: 1, monthlyCostPerHead: 16100000 },
    ],
    actuals: [],
    memory: EMPTY_MEMORY(),
  });
}

import { assume, finish, snap, EMPTY_MEMORY } from './kit';
import type { CompanyInput, CompanyT } from '../schema';

const SEASON = [0.1, 0.07, 0.07, 0.06, 0.06, 0.07, 0.07, 0.07, 0.08, 0.09, 0.11, 0.15];

type Row = {
  id: string;
  name: string;
  channel: 'store' | 'platform_a' | 'platform_b';
  list: number;
  discount: number;
  fee: number;
  margin: number;
  baseVolume: number;
  planVolume: number;
  perStore?: number;
};

/** Hiệu chỉnh biên lợi nhuận để lãi ròng cơ sở dương và dòng tiền đủ chi. */
export const RETAIL_MARGIN_FIX = 1.05;
export const RETAIL_CEILING = 52500;

const ROWS: Row[] = [
  { id: 'S01', name: 'Thời trang tại cửa hàng', channel: 'store', list: 560000, discount: 0.07, fee: 0, margin: 0.31, baseVolume: 93600, planVolume: 100800, perStore: 3600 },
  { id: 'S02', name: 'Mỹ phẩm tại cửa hàng', channel: 'store', list: 410000, discount: 0.07, fee: 0, margin: 0.33, baseVolume: 52000, planVolume: 56000, perStore: 2000 },
  { id: 'S03', name: 'Gia dụng tại cửa hàng', channel: 'store', list: 690000, discount: 0.07, fee: 0, margin: 0.28, baseVolume: 44200, planVolume: 47600, perStore: 1700 },
  { id: 'O01', name: 'Thời trang trên sàn A', channel: 'platform_a', list: 600000, discount: 0.1, fee: 0.11, margin: 0.3, baseVolume: 52000, planVolume: 60000 },
  { id: 'O02', name: 'Mỹ phẩm trên sàn A', channel: 'platform_a', list: 430000, discount: 0.1, fee: 0.11, margin: 0.32, baseVolume: 42000, planVolume: 48000 },
  { id: 'O03', name: 'Gia dụng trên sàn B', channel: 'platform_b', list: 740000, discount: 0.1, fee: 0.11, margin: 0.27, baseVolume: 26000, planVolume: 30000 },
];

const items = (): CompanyInput['items'] =>
  ROWS.map((r) => {
    const net = Math.round(r.list * (1 - r.discount) * (1 - r.fee));
    const cost = net * (1 - r.margin * RETAIL_MARGIN_FIX);
    return {
      id: r.id,
      name: r.name,
      group: r.channel === 'store' ? 'Cửa hàng tự vận hành' : r.channel === 'platform_a' ? 'Sàn ngoài A' : 'Sàn ngoài B',
      unitLabel: 'đơn',
      isNew: false,
      base: snap(r.baseVolume, r.list * 0.985, r.discount + 0.0149, r.fee, cost * 0.99),
      plan: snap(r.planVolume, r.list, r.discount, r.fee, cost),
      seasonShare: SEASON,
      returnable: r.channel !== 'store',
      ...(r.perStore ? { volumeDriver: { factors: ['stores.count'], perUnit: r.perStore } } : {}),
    };
  });

export function buildRetailChain(): CompanyT {
  const usagePerUnit: Record<string, number> = {};
  for (const r of ROWS) {
    usagePerUnit[r.id] = 1;
  }
  const storeIds = ROWS.filter((r) => r.channel === 'store').map((r) => `item.${r.id.toLowerCase()}.revenue`);
  const platAIds = ROWS.filter((r) => r.channel === 'platform_a').map((r) => `item.${r.id.toLowerCase()}.revenue`);
  const platBIds = ROWS.filter((r) => r.channel === 'platform_b').map((r) => `item.${r.id.toLowerCase()}.revenue`);
  return finish('trade_retail', {
    id: 'retail-chain',
    name: 'Chuỗi bán lẻ Hoa Mai',
    asOf: '2026-12-09',
    isDemo: true,
    fiscalYear: 2027,
    items: items(),
    market: {
      icp: [
        { id: 'icp1', name: 'Gia đình trẻ ở đô thị', size: 9000, fit: 0.78 },
        { id: 'icp2', name: 'Nhân viên văn phòng mua trực tuyến', size: 6200, fit: 0.7 },
      ],
      antiPersona: [{ id: 'ap1', name: 'Người chỉ săn mã giảm giá sâu', reason: 'Nhiều đơn bị trả lại nên bán không có lãi' }],
      offer: [
        { id: 'of1', name: 'Combo gia đình', itemIds: ['S01', 'S03'] },
        { id: 'of2', name: 'Làm đẹp trực tuyến', itemIds: ['O02'] },
      ],
      funnel: [
        { stage: 'Ghé cửa hàng hoặc xem sàn', count: 90000, conv: 0.4 },
        { stage: 'Chốt đơn', count: 36000, conv: 0.55 },
        { stage: 'Mua lại', count: 19800, conv: 0.5 },
      ],
      retention: { periodMonths: 12, rate: 0.48 },
    },
    capacity: {
      resourceName: 'sức chứa kho',
      unitLabel: 'đơn',
      ceilingPerPeriod: RETAIL_CEILING,
      usagePerUnit,
      expandOptions: [{ id: 'satellite', name: 'Kho vệ tinh', addCeiling: 6000, capex: 1800000000, leadMonths: 2 }],
    },
    assumptions: [
      assume('price_delta', 'Chênh giá bán so với kế hoạch', 'ratio', 0, -0.2, 0.3),
      assume('input_cost_delta', 'Giá nhập hàng tăng', 'ratio', 0, -0.3, 0.5),
      assume('input_cost_share', 'Hàng nhập trên giá vốn', 'ratio', 0.8, 0, 1),
      assume('input_cost_passthrough', 'Phần giá nhập tăng đẩy sang khách', 'ratio', 0.5, 0, 1),
      assume('existing_growth_delta', 'Tăng trưởng đơn trực tuyến', 'ratio', 0, -0.3, 0.5),
      assume('stores.count', 'Số cửa hàng', 'cửa hàng', 28, 10, 80),
      assume('ops.returnRate', 'Tỷ lệ hoàn đơn trực tuyến', 'ratio', 0.045, 0, 0.3),
      assume('dso_days', 'Số ngày sàn thanh toán', 'ngày', 9, 0, 60),
      assume('dio_days', 'Số ngày tồn kho kế hoạch', 'ngày', 78, 0, 180),
      assume('dio_days_current', 'Số ngày tồn kho hiện tại', 'ngày', 90, 0, 180),
      assume('dpo_days', 'Số ngày trả nhà cung cấp', 'ngày', 35, 0, 90),
      assume('wc.deadStockRate', 'Tồn kho chết kế hoạch', 'ratio', 0.12, 0, 0.5),
      assume('wc.deadStockRateCurrent', 'Tồn kho chết hiện tại', 'ratio', 0.15, 0, 0.5),
      assume('tax_rate', 'Thuế thu nhập', 'ratio', 0.2, 0, 0.4),
      assume('interest_rate', 'Lãi vay', 'ratio', 0.09, 0, 0.3),
      assume('debt_balance', 'Dư nợ vay', 'dong', 18000000000, 0, 200000000000),
      assume('depreciation_annual', 'Khấu hao hiện hữu', 'dong', 3000000000, 0, 50000000000),
      assume('capex_life_years', 'Số năm khấu hao đầu tư mới', 'năm', 6, 1, 30),
      assume('opening_cash', 'Tiền đầu năm', 'dong', 28000000000, 0, 300000000000),
      assume('other_income', 'Thu nhập khác', 'dong', 0, 0, 20000000000),
      assume('opex_adjustment', 'Điều chỉnh chi phí vận hành', 'dong', 0, -20000000000, 20000000000),
      assume('payroll_delta', 'Chênh quỹ lương', 'ratio', 0, -0.2, 0.3),
      assume('capex.new_store.month', 'Tháng chi cửa hàng mới', 'tháng', 5, 1, 12),
      assume('expand.satellite', 'Tháng chi kho vệ tinh (0 là không làm)', 'tháng', 0, 0, 12),
    ],
    derived: [
      { id: 'channel.store.revenue', label: 'Doanh thu cửa hàng tự vận hành', unit: 'dong', op: 'sum', args: storeIds },
      { id: 'channel.platformA.revenue', label: 'Doanh thu sàn ngoài A', unit: 'dong', op: 'sum', args: platAIds },
      { id: 'channel.platformB.revenue', label: 'Doanh thu sàn ngoài B', unit: 'dong', op: 'sum', args: platBIds },
      { id: 'channel.topExternal.revenue', label: 'Doanh thu sàn ngoài lớn nhất', unit: 'dong', op: 'max', args: ['channel.platformA.revenue', 'channel.platformB.revenue'] },
      { id: 'conc.topChannel', label: 'Phụ thuộc một sàn/kênh ngoài', unit: 'ratio', op: 'ratio', args: ['channel.topExternal.revenue', 'pl.revenue'] },
    ],
    scenarios: [
      { id: 'conservative', label: 'Thận trọng', overrides: { 'stores.count': 27, existing_growth_delta: -0.06, 'ops.returnRate': 0.055 } },
      { id: 'base', label: 'Chuẩn', overrides: {} },
      { id: 'stretch', label: 'Bứt phá', overrides: { 'stores.count': 30, existing_growth_delta: 0.07, 'wc.deadStockRate': 0.1 } },
    ],
    riskOpps: [
      { id: 'r1', kind: 'risk', title: 'Tỷ lệ đơn trực tuyến bị trả lại tăng 2 điểm phần trăm', probability: 0.35, effect: { nodeId: 'ops.returnRate', delta: 0.02, mode: 'add' }, on: false, owner: 'Vận hành cửa hàng' },
      { id: 'r2', kind: 'risk', title: 'Giá nhập hàng tăng 6%', probability: 0.3, effect: { nodeId: 'input_cost_delta', delta: 0.06, mode: 'add' }, on: false, owner: 'Mua hàng' },
      { id: 'r3', kind: 'risk', title: 'Tỷ lệ hàng khó bán tăng 3 điểm phần trăm', probability: 0.3, effect: { nodeId: 'wc.deadStockRate', delta: 0.03, mode: 'add' }, on: false, owner: 'Kho' },
      { id: 'o1', kind: 'opportunity', title: 'Mùa cuối năm bán mạnh thêm 8%', probability: 0.3, effect: { nodeId: 'item.o01.demand', delta: 0.08, mode: 'mul' }, on: false, owner: 'Marketing' },
      { id: 'o2', kind: 'opportunity', title: 'Thương lượng giảm giá nhập 3%', probability: 0.25, effect: { nodeId: 'input_cost_delta', delta: -0.03, mode: 'add' }, on: false, owner: 'Mua hàng' },
    ],
    sixP: [
      { id: 'p1', p: 'product', lesson: 'Mỹ phẩm có biên cao nhất', action: 'Mở rộng mặt hàng làm đẹp', nodeId: 'item.s02.unitMargin' },
      { id: 'p2', p: 'price', lesson: 'Phí sàn nuốt gần nửa biên đơn trực tuyến', action: 'Đẩy khách trực tuyến sang ứng dụng riêng', nodeId: 'item.o01.price' },
      { id: 'p3', p: 'place', lesson: 'Cửa hàng mới mất 4 tháng mới hòa vốn tải', action: 'Mở cửa hàng mới trước mùa cuối năm', nodeId: 'stores.count' },
      { id: 'p4', p: 'promotion', lesson: 'Khuyến mãi mùa kéo tồn kho chết', action: 'Gom hàng chậm bán vào đợt giảm giá', nodeId: 'wc.deadStockRate' },
      { id: 'p5', p: 'people', lesson: 'Nhân viên cửa hàng nghỉ nhiều sau Tết', action: 'Thưởng giữ chân sau Tết', nodeId: 'payroll_delta' },
      { id: 'p6', p: 'process', lesson: 'Tồn kho 90 ngày là quá dài', action: 'Giảm xuống 78 ngày bằng đặt hàng theo tuần', nodeId: 'dio_days' },
    ],
    calendar: [
      { id: 'c1', dept: 'Marketing', label: 'Đợt khuyến mãi mùa cuối năm', startMonth: 10, endMonth: 12, owner: 'Trưởng marketing', nodeIds: ['wc.deadStockRate'] },
      { id: 'c2', dept: 'Vận hành cửa hàng', label: 'Mở hai cửa hàng mới', startMonth: 4, endMonth: 6, owner: 'Giám đốc vận hành', nodeIds: ['capex.new_store.month'] },
      { id: 'c3', dept: 'Kho', label: 'Dọn tồn kho chậm bán', startMonth: 1, endMonth: 3, owner: 'Trưởng kho', nodeIds: ['wc.deadStockRate'] },
    ],
    budget: [
      { id: 'b1', label: 'Thuê mặt bằng cửa hàng', dept: 'Vận hành cửa hàng', isCapex: false, amount: 9200000000, startMonth: 1, endMonth: 12 },
      { id: 'b2', label: 'Quảng cáo và khuyến mãi', dept: 'Marketing', isCapex: false, amount: 3800000000, startMonth: 1, endMonth: 12 },
      { id: 'b3', label: 'Điện nước và vật tư cửa hàng', dept: 'Vận hành cửa hàng', isCapex: false, amount: 2100000000, startMonth: 1, endMonth: 12 },
      { id: 'b4', label: 'Thuê kho và vận chuyển nội bộ', dept: 'Kho', isCapex: false, amount: 2600000000, startMonth: 1, endMonth: 12 },
      { id: 'b5', label: 'Cửa hàng mới', activityId: 'new_store', dept: 'Vận hành cửa hàng', isCapex: true, amount: 3200000000, startMonth: 5, endMonth: 5, monthNode: 'capex.new_store.month' },
    ],
    staff: [
      { id: 's1', name: 'Mua hàng', costBucket: 'opex', headcountBase: 12, headcountPlan: 12, hireMonth: 1, monthlyCostPerHead: 16000000 },
      { id: 's2', name: 'Kho', costBucket: 'opex', headcountBase: 24, headcountPlan: 26, hireMonth: 5, monthlyCostPerHead: 9000000 },
      { id: 's3', name: 'Vận hành cửa hàng', costBucket: 'opex', headcountBase: 140, headcountPlan: 150, hireMonth: 5, monthlyCostPerHead: 9000000 },
      { id: 's4', name: 'Marketing', costBucket: 'opex', headcountBase: 10, headcountPlan: 10, hireMonth: 1, monthlyCostPerHead: 15000000 },
      { id: 's5', name: 'Tài chính', costBucket: 'opex', headcountBase: 8, headcountPlan: 8, hireMonth: 1, monthlyCostPerHead: 15000000 },
    ],
    actuals: [],
    memory: EMPTY_MEMORY(),
  });
}

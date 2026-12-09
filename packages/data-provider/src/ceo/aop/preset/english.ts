import { assume, finish, snap, EMPTY_MEMORY } from './kit';
import type { CompanyInput, CompanyT } from '../schema';

const SEASON = [0.05, 0.04, 0.06, 0.06, 0.09, 0.1, 0.09, 0.17, 0.14, 0.07, 0.07, 0.06];
const NEW_BRANCH_SEASON = [0, 0, 0, 0, 0, 0, 0.22, 0.3, 0.2, 0.12, 0.08, 0.08];

type Row = {
  id: string;
  name: string;
  months: number;
  list: number;
  discount: number;
  costRate: number;
  baseVolume: number;
  planVolume: number;
  driver: { factors: string[]; perUnit: number };
  isNew?: boolean;
};

/** Hiệu chỉnh tỷ lệ giá vốn để lãi ròng cơ sở nằm trong khoảng 10 đến 11% doanh thu. */
export const ENGLISH_COST_FIX = 1;
export const ENGLISH_CEILING = 690;

const ROWS: Row[] = [
  { id: 'E01', name: 'Khóa giao tiếp 6 tháng', months: 6, list: 19200000, discount: 0.06, costRate: 0.6, baseVolume: 1300, planVolume: 1404, driver: { factors: ['classes.e01', 'capacity.fillRate'], perUnit: 20 } },
  { id: 'E02', name: 'Khóa học thuật 9 tháng', months: 9, list: 27800000, discount: 0.065, costRate: 0.61, baseVolume: 800, planVolume: 874, driver: { factors: ['classes.e02', 'capacity.fillRate'], perUnit: 20 } },
  { id: 'E03', name: 'Khóa luyện thi 12 tháng', months: 12, list: 45000000, discount: 0.067, costRate: 0.63, baseVolume: 600, planVolume: 655, driver: { factors: ['classes.e03', 'capacity.fillRate'], perUnit: 20 } },
  { id: 'E04', name: 'Gia hạn khóa kế tiếp', months: 6, list: 15000000, discount: 0.07, costRate: 0.56, baseVolume: 560, planVolume: 620, driver: { factors: ['students.completing', 'retention.renewRate'], perUnit: 1 } },
  { id: 'E05', name: 'Khóa 9 tháng cơ sở mới', months: 9, list: 26000000, discount: 0.07, costRate: 0.66, baseVolume: 0, planVolume: 180, driver: { factors: ['classes.newbranch', 'capacity.fillRate'], perUnit: 20 }, isNew: true },
];

const items = (): CompanyInput['items'] =>
  ROWS.map((r) => {
    const net = Math.round(r.list * (1 - r.discount));
    const cost = net * r.costRate * ENGLISH_COST_FIX;
    return {
      id: r.id,
      name: r.name,
      group: r.isNew ? 'Cơ sở mới' : 'Khóa hiện hữu',
      unitLabel: 'học viên',
      isNew: r.isNew ?? false,
      base: snap(r.baseVolume, r.list * 0.97, r.discount + 0.0185, 0, cost * 0.98),
      plan: snap(r.planVolume, r.list, r.discount, 0, cost),
      seasonShare: r.isNew ? NEW_BRANCH_SEASON : SEASON,
      volumeDriver: r.driver,
      billing: { mode: 'upfront' as const, serviceMonths: r.months },
      costFollowsRevenue: true,
    };
  });

export function buildEnglishCenter(): CompanyT {
  const usagePerUnit: Record<string, number> = {};
  for (const r of ROWS) {
    usagePerUnit[r.id] = 1;
  }
  return finish('service_education', {
    id: 'english-center',
    name: 'Trung tâm Anh ngữ Sao Việt',
    asOf: '2026-12-09',
    isDemo: true,
    fiscalYear: 2027,
    items: items(),
    market: {
      icp: [
        { id: 'icp1', name: 'Phụ huynh có con 10 đến 15 tuổi', size: 5200, fit: 0.8 },
        { id: 'icp2', name: 'Sinh viên cần chứng chỉ ra trường', size: 2100, fit: 0.7 },
      ],
      antiPersona: [{ id: 'ap1', name: 'Học viên chỉ tìm khóa giá rẻ nhất', reason: 'Bỏ lớp sớm, kéo tụt tỷ lệ lấp đầy' }],
      offer: [
        { id: 'of1', name: 'Gói giao tiếp rồi gia hạn', itemIds: ['E01', 'E04'] },
        { id: 'of2', name: 'Gói luyện thi dài hạn', itemIds: ['E02', 'E03'] },
      ],
      funnel: [
        { stage: 'Học thử', count: 4200, conv: 0.5 },
        { stage: 'Ghi danh', count: 2100, conv: 0.62 },
        { stage: 'Gia hạn', count: 1300, conv: 0.62 },
      ],
      retention: { periodMonths: 6, rate: 0.62 },
    },
    capacity: {
      resourceName: 'ghế lớp',
      unitLabel: 'ghế',
      ceilingPerPeriod: ENGLISH_CEILING,
      usagePerUnit,
      expandOptions: [{ id: 'room', name: 'Thêm phòng học', addCeiling: 80, capex: 1200000000, leadMonths: 2 }],
    },
    assumptions: [
      assume('price_delta', 'Chênh học phí so với kế hoạch', 'ratio', 0, -0.2, 0.3),
      assume('existing_growth_delta', 'Tăng trưởng học viên hiện hữu', 'ratio', 0, -0.3, 0.5),
      assume('classes.e01', 'Số lớp giao tiếp trong năm', 'lớp', 90, 0, 400),
      assume('classes.e02', 'Số lớp học thuật trong năm', 'lớp', 56, 0, 400),
      assume('classes.e03', 'Số lớp luyện thi trong năm', 'lớp', 42, 0, 400),
      assume('classes.newbranch', 'Số lớp cơ sở mới trong năm', 'lớp', 12, 0, 200),
      assume('capacity.fillRate', 'Tỷ lệ lấp đầy lớp', 'ratio', 0.78, 0, 1),
      assume('students.completing', 'Học viên hoàn thành khóa trong năm', 'học viên', 1000, 0, 10000),
      assume('retention.renewRate', 'Tỷ lệ học viên gia hạn', 'ratio', 0.62, 0, 1),
      assume('tax_rate', 'Thuế thu nhập', 'ratio', 0.2, 0, 0.4),
      assume('interest_rate', 'Lãi vay', 'ratio', 0.09, 0, 0.3),
      assume('debt_balance', 'Dư nợ vay', 'dong', 8000000000, 0, 100000000000),
      assume('depreciation_annual', 'Khấu hao hiện hữu', 'dong', 1200000000, 0, 20000000000),
      assume('capex_life_years', 'Số năm khấu hao đầu tư mới', 'năm', 6, 1, 30),
      assume('opening_cash', 'Tiền đầu năm', 'dong', 50000000000, 0, 200000000000),
      assume('other_income', 'Thu nhập khác', 'dong', 0, 0, 10000000000),
      assume('opex_adjustment', 'Điều chỉnh chi phí vận hành', 'dong', 0, -10000000000, 10000000000),
      assume('payroll_delta', 'Chênh quỹ lương', 'ratio', 0, -0.2, 0.3),
      assume('capex.new_branch.month', 'Tháng chi cơ sở mới', 'tháng', 6, 1, 12),
      assume('expand.room', 'Tháng chi thêm phòng học (0 là không làm)', 'tháng', 0, 0, 12),
    ],
    scenarios: [
      { id: 'conservative', label: 'Thận trọng', overrides: { 'capacity.fillRate': 0.72, 'retention.renewRate': 0.56, 'classes.newbranch': 8 } },
      { id: 'base', label: 'Chuẩn', overrides: {} },
      { id: 'stretch', label: 'Bứt phá', overrides: { 'capacity.fillRate': 0.86, 'retention.renewRate': 0.68, 'classes.e01': 98, 'classes.newbranch': 14 } },
    ],
    riskOpps: [
      { id: 'r1', kind: 'risk', title: 'Tỷ lệ học viên đăng ký tiếp giảm 6 điểm phần trăm', probability: 0.3, effect: { nodeId: 'retention.renewRate', delta: -0.06, mode: 'add' }, on: false, owner: 'Học thuật' },
      { id: 'r2', kind: 'risk', title: 'Giá thuê cơ sở tăng, chi phí vận hành thêm 0,8 tỷ', probability: 0.35, effect: { nodeId: 'opex_adjustment', delta: 800000000, mode: 'add' }, on: false, owner: 'Vận hành cơ sở' },
      { id: 'r3', kind: 'risk', title: 'Lớp luyện thi mở chậm, nhu cầu giảm 12%', probability: 0.25, effect: { nodeId: 'item.e03.demand', delta: -0.12, mode: 'mul' }, on: false, owner: 'Tuyển sinh' },
      { id: 'o1', kind: 'opportunity', title: 'Học phí giao tiếp tăng 5%', probability: 0.3, effect: { nodeId: 'item.e01.price', delta: 0.05, mode: 'mul' }, on: false, owner: 'Tuyển sinh' },
      { id: 'o2', kind: 'opportunity', title: 'Đối tác trường học thêm lớp ngoài giờ', probability: 0.3, effect: { nodeId: 'item.e02.demand', delta: 0.1, mode: 'mul' }, on: false, owner: 'Tuyển sinh' },
    ],
    sixP: [
      { id: 'p1', p: 'product', lesson: 'Khóa luyện thi giữ chân tốt nhất', action: 'Mở thêm lớp luyện thi cuối tuần', nodeId: 'classes.e03' },
      { id: 'p2', p: 'price', lesson: 'Chiết khấu ghi danh sớm kéo dòng tiền về trước', action: 'Giữ chiết khấu 6 đến 7%', nodeId: 'price_delta' },
      { id: 'p3', p: 'place', lesson: 'Cơ sở mới cần đủ học viên mới bù chi phí', action: 'Mở cơ sở thứ ba ở quý 3', nodeId: 'classes.newbranch' },
      { id: 'p4', p: 'promotion', lesson: 'Học thử chuyển ghi danh tốt qua giới thiệu', action: 'Thưởng giới thiệu học viên cũ', nodeId: 'capacity.fillRate' },
      { id: 'p5', p: 'people', lesson: 'Giáo viên bản ngữ quyết định gia hạn', action: 'Giữ chính sách lương cạnh tranh', nodeId: 'retention.renewRate' },
      { id: 'p6', p: 'process', lesson: 'Tiền thu trước dễ bị tiêu như lãi', action: 'Tách quỹ tiền thu trước khỏi tiền hoạt động', nodeId: 'wc.deferredShareOfCash' },
    ],
    calendar: [
      { id: 'c1', dept: 'Tuyển sinh', label: 'Chiến dịch hè', startMonth: 5, endMonth: 7, owner: 'Trưởng tuyển sinh', nodeIds: ['capacity.fillRate'] },
      { id: 'c2', dept: 'Vận hành cơ sở', label: 'Khai trương cơ sở mới', startMonth: 5, endMonth: 7, owner: 'Giám đốc vận hành', nodeIds: ['capex.new_branch.month'] },
      { id: 'c3', dept: 'Học thuật', label: 'Chuẩn hóa đánh giá đầu ra', startMonth: 1, endMonth: 4, owner: 'Trưởng học thuật', nodeIds: ['retention.renewRate'] },
    ],
    budget: [
      { id: 'b1', label: 'Quảng cáo và tuyển sinh', dept: 'Marketing', isCapex: false, amount: 4500000000, startMonth: 1, endMonth: 12 },
      { id: 'b2', label: 'Thuê trụ sở và điện nước', dept: 'Vận hành cơ sở', isCapex: false, amount: 2400000000, startMonth: 1, endMonth: 12 },
      { id: 'b3', label: 'Phần mềm quản lý lớp', dept: 'Vận hành cơ sở', isCapex: false, amount: 900000000, startMonth: 1, endMonth: 12 },
      { id: 'b4', label: 'Chi phí chung khác', dept: 'Tài chính', isCapex: false, amount: 1200000000, startMonth: 1, endMonth: 12 },
      { id: 'b5', label: 'Cơ sở mới', activityId: 'new_branch', dept: 'Vận hành cơ sở', isCapex: true, amount: 3000000000, startMonth: 6, endMonth: 6, monthNode: 'capex.new_branch.month' },
    ],
    staff: [
      { id: 's1', name: 'Tuyển sinh', costBucket: 'opex', headcountBase: 18, headcountPlan: 20, hireMonth: 4, monthlyCostPerHead: 14000000 },
      { id: 's2', name: 'Học thuật', costBucket: 'in_unit_cost', headcountBase: 64, headcountPlan: 68, hireMonth: 6, monthlyCostPerHead: 18000000 },
      { id: 's3', name: 'Vận hành cơ sở', costBucket: 'opex', headcountBase: 26, headcountPlan: 28, hireMonth: 6, monthlyCostPerHead: 9000000 },
      { id: 's4', name: 'Marketing', costBucket: 'opex', headcountBase: 8, headcountPlan: 9, hireMonth: 3, monthlyCostPerHead: 15000000 },
      { id: 's5', name: 'Tài chính', costBucket: 'opex', headcountBase: 6, headcountPlan: 6, hireMonth: 1, monthlyCostPerHead: 15000000 },
    ],
    actuals: [],
    memory: EMPTY_MEMORY(),
  });
}

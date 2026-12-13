import type { ArchetypeId } from './schema';

/**
 * Nhóm ngành hay gặp ở doanh nghiệp nhỏ Việt Nam. Mỗi nhóm thuộc một trong 5 loại hình mô hình
 * và mang lời riêng của ngành, để công ty thật không nhận chữ của bản mẫu.
 */
export const SECTOR_IDS = [
  'manufacturing',
  'garment',
  'mechanical',
  'food_processing',
  'agri_trade',
  'trade',
  'distribution',
  'retail',
  'restaurant',
  'education',
  'clinic',
  'spa',
  'service',
  'construction',
  'transport',
  'agency',
  'saas',
] as const;
export type SectorId = (typeof SECTOR_IDS)[number];

export interface SectorLine {
  name: string;
  group: string;
}

export interface SectorRoles {
  /** Người lo đầu vào: mua hàng, thu mua, bếp trưởng. */
  buy: string;
  sales: string;
  ops: string;
  finance: string;
}

export interface SectorProfile {
  id: SectorId;
  archetype: ArchetypeId;
  /** Tên ngành ngắn cho ô "Ngành nghề". Chứa từ khóa của chính nhóm để đọc lại ra đúng nhóm. */
  industry: string;
  /** Đơn vị sản lượng hỏi ở bước nhập liệu. */
  unitName: string;
  /** Đơn vị trên từng dòng hàng. */
  itemUnit: string;
  /** Giá thực thu ước cho một đơn vị dòng hàng (đồng). */
  unitPrice: number;
  wcLabel: string;
  lines: readonly [SectorLine, SectorLine];
  /** Đầu vào chính: "nguyên liệu chính", "hàng thu mua". */
  input: string;
  /** Thứ nằm trong kho khi tính số ngày dự trữ. */
  stock: string;
  customer: string;
  priceWord: string;
  channels: string;
  customers: string;
  /** Năng lực giới hạn; `usage` là số đơn vị năng lực một đơn vị dòng hàng dùng. */
  capacity: { resourceName: string; unitLabel: string; usage: number };
  /** Câu lúc cao điểm, `{pct}` là mức dùng. */
  peak: string;
  expand: string;
  costOfSales: string;
  /** Biên lãi gộp ước theo ngành (%). */
  grossMargin: number;
  /** Tăng trưởng sản lượng khách hiện có ước theo ngành. */
  growth: number;
  /** Bộ phận trực tiếp, bán hàng, quản lý. */
  staff: readonly [string, string, string];
  roles: SectorRoles;
  /** Chi phí mặt bằng và chi phí tìm khách. */
  budget: readonly [string, string];
  /** Tên chỉ tiêu ngưỡng riêng của ngành, ghi đè tên chung của loại hình. */
  kpi?: { t2?: string; t3?: string; t4?: string };
}

const MANUFACTURING_PEAK = 'Lúc bận nhất, xưởng dùng {pct} số giờ máy có thể chạy.';
const STOCK_PEAK = 'Lúc cao điểm nhất, kho dùng {pct} sức chứa tối đa.';
const WAREHOUSE = { resourceName: 'sức chứa kho', unitLabel: 'đơn hàng', usage: 1 };
const MAKER_ROLES: SectorRoles = {
  buy: 'Trưởng mua hàng',
  sales: 'Trưởng kinh doanh',
  ops: 'Quản đốc',
  finance: 'Kế toán trưởng',
};
const ADMIN = 'Kế toán và hành chính';
const MAKER_BUDGET = ['Thuê nhà xưởng và điện nước', 'Bán hàng và tiếp khách'] as const;
const SHOP_BUDGET = ['Thuê mặt bằng, kho và điện nước', 'Bán hàng và khuyến mãi'] as const;

export const SECTORS: Record<SectorId, SectorProfile> = {
  manufacturing: {
    id: 'manufacturing',
    archetype: 'manufacturing_b2b',
    industry: 'Sản xuất',
    unitName: 'đơn vị',
    itemUnit: 'sản phẩm',
    unitPrice: 250000,
    wcLabel: 'Công nợ khách chưa thu',
    lines: [
      { name: 'Sản phẩm chính theo đơn khách quen', group: 'Khách quen' },
      { name: 'Đơn lẻ và đơn nhỏ', group: 'Khách lẻ' },
    ],
    input: 'nguyên liệu chính',
    stock: 'nguyên liệu chính',
    customer: 'khách hàng',
    priceWord: 'giá bán',
    channels: 'Bán trực tiếp theo đơn hàng cho khách',
    customers: 'Khách hàng đặt đơn thường xuyên',
    capacity: { resourceName: 'giờ máy', unitLabel: 'giờ', usage: 0.05 },
    peak: MANUFACTURING_PEAK,
    expand: 'Thêm một ca làm việc',
    costOfSales: 'giá vốn sản xuất',
    grossMargin: 22.4,
    growth: 0.05,
    staff: ['Sản xuất', 'Kinh doanh', ADMIN],
    roles: MAKER_ROLES,
    budget: MAKER_BUDGET,
    kpi: { t3: 'Thời gian dừng máy để chuyển đơn' },
  },
  garment: {
    id: 'garment',
    archetype: 'manufacturing_b2b',
    industry: 'May mặc',
    unitName: 'sản phẩm',
    itemUnit: 'sản phẩm',
    unitPrice: 120000,
    wcLabel: 'Công nợ khách chưa thu',
    lines: [
      { name: 'Hàng may theo đơn khách quen', group: 'Khách quen' },
      { name: 'Đơn may nhỏ và may mẫu', group: 'Khách lẻ' },
    ],
    input: 'vải và phụ liệu',
    stock: 'vải và phụ liệu',
    customer: 'khách đặt may',
    priceWord: 'giá may',
    channels: 'Nhận đơn may trực tiếp từ khách',
    customers: 'Khách đặt may theo đơn',
    capacity: { resourceName: 'giờ chuyền may', unitLabel: 'giờ', usage: 0.02 },
    peak: 'Lúc bận nhất, xưởng may dùng {pct} số giờ chuyền may có thể chạy.',
    expand: 'Thêm một chuyền may',
    costOfSales: 'giá vốn may',
    grossMargin: 18,
    growth: 0.04,
    staff: ['Chuyền may', 'Kinh doanh', ADMIN],
    roles: { ...MAKER_ROLES, ops: 'Tổ trưởng chuyền may' },
    budget: MAKER_BUDGET,
    kpi: { t3: 'Thời gian dừng chuyền để chuyển mã hàng' },
  },
  mechanical: {
    id: 'mechanical',
    archetype: 'manufacturing_b2b',
    industry: 'Cơ khí',
    unitName: 'tấn',
    itemUnit: 'tấn',
    unitPrice: 40000000,
    wcLabel: 'Công nợ khách chưa thu',
    lines: [
      { name: 'Gia công theo đơn khách quen', group: 'Khách quen' },
      { name: 'Đơn lẻ và sửa chữa', group: 'Khách lẻ' },
    ],
    input: 'thép và vật tư',
    stock: 'thép và vật tư',
    customer: 'khách hàng',
    priceWord: 'giá gia công',
    channels: 'Nhận đơn gia công trực tiếp từ khách',
    customers: 'Khách đặt gia công theo đơn',
    capacity: { resourceName: 'giờ máy gia công', unitLabel: 'giờ', usage: 40 },
    peak: MANUFACTURING_PEAK,
    expand: 'Thêm một ca gia công',
    costOfSales: 'giá vốn gia công',
    grossMargin: 20,
    growth: 0.05,
    staff: ['Gia công và lắp ráp', 'Kinh doanh', ADMIN],
    roles: MAKER_ROLES,
    budget: MAKER_BUDGET,
    kpi: { t3: 'Thời gian dừng máy để chuyển đơn' },
  },
  food_processing: {
    id: 'food_processing',
    archetype: 'manufacturing_b2b',
    industry: 'Chế biến nông sản',
    unitName: 'tấn',
    itemUnit: 'tấn',
    unitPrice: 80000000,
    wcLabel: 'Công nợ khách chưa thu',
    lines: [
      { name: 'Hàng chế biến bán sỉ', group: 'Khách mua sỉ' },
      { name: 'Hàng chế biến bán lẻ', group: 'Khách lẻ' },
    ],
    input: 'nông sản nguyên liệu',
    stock: 'nông sản nguyên liệu',
    customer: 'khách mua',
    priceWord: 'giá bán',
    channels: 'Bán sỉ cho đại lý và khách mua thường xuyên',
    customers: 'Đại lý và khách mua sỉ',
    capacity: { resourceName: 'giờ dây chuyền', unitLabel: 'giờ', usage: 2 },
    peak: 'Lúc bận nhất, xưởng chế biến dùng {pct} số giờ dây chuyền có thể chạy.',
    expand: 'Thêm một ca chế biến',
    costOfSales: 'giá vốn chế biến',
    grossMargin: 16,
    growth: 0.05,
    staff: ['Chế biến', 'Kinh doanh', ADMIN],
    roles: { ...MAKER_ROLES, buy: 'Trưởng thu mua' },
    budget: MAKER_BUDGET,
    kpi: { t3: 'Thời gian dừng dây chuyền để vệ sinh và chuyển mẻ' },
  },
  agri_trade: {
    id: 'agri_trade',
    archetype: 'trade_retail',
    industry: 'Thương mại nông sản',
    unitName: 'tấn',
    itemUnit: 'tấn',
    unitPrice: 80000000,
    wcLabel: 'Giá trị hàng tồn kho hiện tại',
    lines: [
      { name: 'Hàng bán sỉ cho khách quen', group: 'Bán sỉ' },
      { name: 'Hàng bán lẻ và đơn nhỏ', group: 'Bán lẻ' },
    ],
    input: 'hàng thu mua',
    stock: 'hàng',
    customer: 'khách mua',
    priceWord: 'giá bán',
    channels: 'Bán sỉ cho thương lái, đại lý và khách mua quen',
    customers: 'Thương lái, đại lý và khách mua sỉ',
    capacity: { resourceName: 'sức chứa kho', unitLabel: 'tấn', usage: 1 },
    peak: STOCK_PEAK,
    expand: 'Thuê thêm kho',
    costOfSales: 'giá vốn hàng bán',
    grossMargin: 12,
    growth: 0.05,
    staff: ['Thu mua và kho', 'Bán hàng', ADMIN],
    roles: {
      buy: 'Trưởng thu mua',
      sales: 'Trưởng bán hàng',
      ops: 'Thủ kho',
      finance: 'Kế toán trưởng',
    },
    budget: ['Thuê kho bãi và điện nước', 'Bán hàng và vận chuyển'],
  },
  trade: {
    id: 'trade',
    archetype: 'trade_retail',
    industry: 'Thương mại hàng hóa',
    unitName: 'đơn hàng',
    itemUnit: 'đơn hàng',
    unitPrice: 300000,
    wcLabel: 'Giá trị hàng tồn kho hiện tại',
    lines: [
      { name: 'Hàng bán cho khách quen', group: 'Khách quen' },
      { name: 'Đơn lẻ', group: 'Khách lẻ' },
    ],
    input: 'hàng nhập',
    stock: 'hàng',
    customer: 'khách mua',
    priceWord: 'giá bán',
    channels: 'Bán trực tiếp tại điểm bán của anh/chị',
    customers: 'Khách mua quen và khách lẻ trong khu vực',
    capacity: WAREHOUSE,
    peak: STOCK_PEAK,
    expand: 'Thuê thêm kho',
    costOfSales: 'giá vốn hàng bán',
    grossMargin: 15,
    growth: 0.05,
    staff: ['Mua hàng và kho', 'Bán hàng', ADMIN],
    roles: {
      buy: 'Trưởng mua hàng',
      sales: 'Trưởng bán hàng',
      ops: 'Thủ kho',
      finance: 'Kế toán trưởng',
    },
    budget: SHOP_BUDGET,
  },
  distribution: {
    id: 'distribution',
    archetype: 'trade_retail',
    industry: 'Phân phối hàng hóa',
    unitName: 'đơn hàng',
    itemUnit: 'đơn hàng',
    unitPrice: 300000,
    wcLabel: 'Công nợ khách chưa thu',
    lines: [
      { name: 'Hàng giao đại lý và cửa hàng', group: 'Đại lý' },
      { name: 'Hàng giao khách lẻ', group: 'Khách lẻ' },
    ],
    input: 'hàng nhập',
    stock: 'hàng',
    customer: 'đại lý',
    priceWord: 'giá bán sỉ',
    channels: 'Giao hàng cho đại lý và cửa hàng trong khu vực',
    customers: 'Đại lý, cửa hàng và khách mua sỉ',
    capacity: WAREHOUSE,
    peak: STOCK_PEAK,
    expand: 'Thuê thêm kho',
    costOfSales: 'giá vốn hàng bán',
    grossMargin: 12,
    growth: 0.05,
    staff: ['Kho và giao hàng', 'Bán hàng', ADMIN],
    roles: {
      buy: 'Trưởng mua hàng',
      sales: 'Trưởng bán hàng',
      ops: 'Trưởng kho',
      finance: 'Kế toán trưởng',
    },
    budget: ['Thuê kho, xe giao hàng và điện nước', 'Bán hàng và chiết khấu đại lý'],
  },
  retail: {
    id: 'retail',
    archetype: 'trade_retail',
    industry: 'Bán lẻ',
    unitName: 'đơn hàng',
    itemUnit: 'đơn hàng',
    unitPrice: 300000,
    wcLabel: 'Giá trị hàng tồn kho hiện tại',
    lines: [
      { name: 'Hàng bán tại cửa hàng', group: 'Tại cửa hàng' },
      { name: 'Hàng bán trực tuyến', group: 'Trực tuyến' },
    ],
    input: 'hàng nhập',
    stock: 'hàng',
    customer: 'khách mua',
    priceWord: 'giá bán',
    channels: 'Bán trực tiếp tại cửa hàng và bán trực tuyến',
    customers: 'Khách mua lẻ trực tiếp tại khu vực',
    capacity: WAREHOUSE,
    peak: STOCK_PEAK,
    expand: 'Thuê thêm kho',
    costOfSales: 'giá vốn hàng bán',
    grossMargin: 30,
    growth: 0.05,
    staff: ['Bán hàng tại cửa hàng', 'Mua hàng và kho', ADMIN],
    roles: {
      buy: 'Trưởng mua hàng',
      sales: 'Quản lý cửa hàng',
      ops: 'Thủ kho',
      finance: 'Kế toán trưởng',
    },
    budget: SHOP_BUDGET,
    kpi: { t4: 'Phụ thuộc kênh bán trực tuyến' },
  },
  restaurant: {
    id: 'restaurant',
    archetype: 'trade_retail',
    industry: 'Nhà hàng và quán ăn uống',
    unitName: 'đơn hàng',
    itemUnit: 'đơn hàng',
    unitPrice: 150000,
    wcLabel: 'Giá trị hàng tồn kho hiện tại',
    lines: [
      { name: 'Khách ăn uống tại chỗ', group: 'Tại quán' },
      { name: 'Đơn giao qua ứng dụng', group: 'Giao hàng' },
    ],
    input: 'nguyên liệu bếp',
    stock: 'nguyên liệu bếp',
    customer: 'thực khách',
    priceWord: 'giá món',
    channels: 'Bán tại quán và giao qua ứng dụng',
    customers: 'Thực khách quanh khu vực quán',
    capacity: { resourceName: 'sức phục vụ của bếp', unitLabel: 'đơn hàng', usage: 1 },
    peak: 'Lúc đông khách nhất, quán dùng {pct} sức phục vụ của bếp và chỗ ngồi.',
    expand: 'Mở rộng bếp và chỗ ngồi',
    costOfSales: 'giá vốn món',
    grossMargin: 60,
    growth: 0.06,
    staff: ['Bếp', 'Phục vụ', 'Quản lý và kế toán'],
    roles: { buy: 'Bếp trưởng', sales: 'Quản lý quán', ops: 'Bếp trưởng', finance: 'Kế toán' },
    budget: ['Thuê mặt bằng và điện nước', 'Quảng cáo và khuyến mãi'],
    kpi: { t3: 'Đơn bị hủy hoặc trả lại', t4: 'Phụ thuộc ứng dụng giao hàng' },
  },
  education: {
    id: 'education',
    archetype: 'service_education',
    industry: 'Giáo dục và đào tạo',
    unitName: 'học viên',
    itemUnit: 'học viên',
    unitPrice: 12000000,
    wcLabel: 'Tiền khách đóng trước chưa dùng hết',
    lines: [
      { name: 'Khóa học chính', group: 'Khóa dài' },
      { name: 'Khóa ngắn và học kèm', group: 'Khóa ngắn' },
    ],
    input: 'giáo trình',
    stock: 'giáo trình',
    customer: 'học viên',
    priceWord: 'học phí',
    channels: 'Tuyển sinh và giảng dạy trực tiếp tại cơ sở',
    customers: 'Học viên và phụ huynh tại địa phương',
    capacity: { resourceName: 'chỗ học', unitLabel: 'chỗ', usage: 1 },
    peak: 'Lúc đông học viên nhất, trung tâm dùng {pct} tổng số chỗ học.',
    expand: 'Mở thêm lớp buổi tối',
    costOfSales: 'chi phí giảng dạy',
    grossMargin: 40,
    growth: 0.06,
    staff: ['Giảng dạy', 'Tư vấn ghi danh', 'Vận hành và kế toán'],
    roles: {
      buy: 'Quản lý cơ sở',
      sales: 'Trưởng tư vấn ghi danh',
      ops: 'Trưởng chuyên môn',
      finance: 'Kế toán',
    },
    budget: ['Thuê mặt bằng và điện nước', 'Quảng cáo tuyển sinh'],
    kpi: { t2: 'Lấp đầy chỗ học', t3: 'Học viên học tiếp', t4: 'Học phí thu trước' },
  },
  clinic: {
    id: 'clinic',
    archetype: 'service_education',
    industry: 'Nha khoa và phòng khám',
    unitName: 'lượt khách',
    itemUnit: 'lượt khách',
    unitPrice: 800000,
    wcLabel: 'Tiền khách đóng trước chưa dùng hết',
    lines: [
      { name: 'Khám và điều trị lẻ', group: 'Khách lẻ' },
      { name: 'Gói điều trị trả trước', group: 'Gói trả trước' },
    ],
    input: 'vật tư y tế',
    stock: 'vật tư y tế',
    customer: 'bệnh nhân',
    priceWord: 'giá dịch vụ',
    channels: 'Khám và điều trị trực tiếp tại phòng khám',
    customers: 'Bệnh nhân quanh khu vực phòng khám',
    capacity: { resourceName: 'giờ ghế khám', unitLabel: 'giờ', usage: 1 },
    peak: 'Lúc đông khách nhất, phòng khám dùng {pct} số giờ ghế khám có thể nhận khách.',
    expand: 'Thêm một ghế khám',
    costOfSales: 'chi phí điều trị',
    grossMargin: 45,
    growth: 0.06,
    staff: ['Bác sĩ và điều dưỡng', 'Lễ tân và chăm sóc khách', 'Quản lý và kế toán'],
    roles: {
      buy: 'Quản lý phòng khám',
      sales: 'Trưởng lễ tân',
      ops: 'Bác sĩ phụ trách chuyên môn',
      finance: 'Kế toán',
    },
    budget: ['Thuê mặt bằng và điện nước', 'Quảng cáo và chăm sóc khách'],
    kpi: { t2: 'Lấp đầy lịch khám', t3: 'Bệnh nhân quay lại' },
  },
  spa: {
    id: 'spa',
    archetype: 'service_education',
    industry: 'Spa và chăm sóc sắc đẹp',
    unitName: 'lượt khách',
    itemUnit: 'lượt khách',
    unitPrice: 500000,
    wcLabel: 'Tiền khách đóng trước chưa dùng hết',
    lines: [
      { name: 'Dịch vụ lẻ', group: 'Khách lẻ' },
      { name: 'Gói liệu trình trả trước', group: 'Gói trả trước' },
    ],
    input: 'sản phẩm dùng cho dịch vụ',
    stock: 'sản phẩm dùng cho dịch vụ',
    customer: 'khách',
    priceWord: 'giá dịch vụ',
    channels: 'Phục vụ trực tiếp tại cơ sở',
    customers: 'Khách quanh khu vực cơ sở',
    capacity: { resourceName: 'giờ giường dịch vụ', unitLabel: 'giờ', usage: 1.5 },
    peak: 'Lúc đông khách nhất, cơ sở dùng {pct} số giờ giường dịch vụ có thể nhận khách.',
    expand: 'Thêm giường dịch vụ',
    costOfSales: 'chi phí dịch vụ',
    grossMargin: 50,
    growth: 0.06,
    staff: ['Kỹ thuật viên', 'Lễ tân và tư vấn', 'Quản lý và kế toán'],
    roles: {
      buy: 'Quản lý cơ sở',
      sales: 'Trưởng lễ tân',
      ops: 'Trưởng kỹ thuật viên',
      finance: 'Kế toán',
    },
    budget: ['Thuê mặt bằng và điện nước', 'Quảng cáo và chăm sóc khách'],
    kpi: { t2: 'Lấp đầy lịch hẹn', t3: 'Khách quay lại' },
  },
  service: {
    id: 'service',
    archetype: 'service_education',
    industry: 'Dịch vụ',
    unitName: 'lượt khách',
    itemUnit: 'lượt khách',
    unitPrice: 600000,
    wcLabel: 'Tiền khách đóng trước chưa dùng hết',
    lines: [
      { name: 'Dịch vụ lẻ', group: 'Khách lẻ' },
      { name: 'Gói dịch vụ trả trước', group: 'Gói trả trước' },
    ],
    input: 'vật tư dịch vụ',
    stock: 'vật tư dịch vụ',
    customer: 'khách',
    priceWord: 'giá dịch vụ',
    channels: 'Phục vụ trực tiếp tại cơ sở',
    customers: 'Khách hàng cá nhân tại địa phương',
    capacity: { resourceName: 'giờ phục vụ', unitLabel: 'giờ', usage: 1 },
    peak: 'Lúc đông khách nhất, cơ sở dùng {pct} số giờ phục vụ có thể nhận khách.',
    expand: 'Thêm một ca phục vụ',
    costOfSales: 'chi phí phục vụ',
    grossMargin: 40,
    growth: 0.05,
    staff: ['Nhân viên phục vụ', 'Chăm sóc khách hàng', 'Quản lý và kế toán'],
    roles: {
      buy: 'Quản lý cơ sở',
      sales: 'Trưởng chăm sóc khách',
      ops: 'Trưởng ca',
      finance: 'Kế toán',
    },
    budget: ['Thuê mặt bằng và điện nước', 'Quảng cáo và chăm sóc khách'],
    kpi: { t2: 'Lấp đầy giờ phục vụ', t3: 'Khách quay lại' },
  },
  construction: {
    id: 'construction',
    archetype: 'project_agency',
    industry: 'Xây dựng và thi công',
    unitName: 'hợp đồng',
    itemUnit: 'hợp đồng',
    unitPrice: 500000000,
    wcLabel: 'Phần việc chờ khách nghiệm thu',
    lines: [
      { name: 'Hợp đồng thi công', group: 'Công trình' },
      { name: 'Sửa chữa và hạng mục nhỏ', group: 'Việc nhỏ' },
    ],
    input: 'vật liệu',
    stock: 'vật liệu',
    customer: 'chủ đầu tư',
    priceWord: 'đơn giá hợp đồng',
    channels: 'Nhận thầu trực tiếp từ chủ đầu tư',
    customers: 'Chủ đầu tư và chủ nhà trong khu vực',
    capacity: { resourceName: 'ngày công', unitLabel: 'ngày công', usage: 400 },
    peak: 'Lúc bận nhất, đội thi công dùng {pct} tổng số ngày công có thể nhận công trình.',
    expand: 'Thuê thêm một đội thi công',
    costOfSales: 'chi phí thi công',
    grossMargin: 15,
    growth: 0.05,
    staff: ['Đội thi công', 'Kinh doanh và dự toán', ADMIN],
    roles: {
      buy: 'Chỉ huy trưởng công trình',
      sales: 'Trưởng kinh doanh',
      ops: 'Chỉ huy trưởng công trình',
      finance: 'Kế toán trưởng',
    },
    budget: ['Văn phòng, kho vật tư và điện nước', 'Tìm công trình và dự thầu'],
    kpi: { t2: 'Tỷ lệ ngày công có việc', t3: 'Phát sinh ngoài hợp đồng chưa tính tiền' },
  },
  transport: {
    id: 'transport',
    archetype: 'project_agency',
    industry: 'Vận tải hàng hóa',
    unitName: 'chuyến',
    itemUnit: 'chuyến',
    unitPrice: 6000000,
    wcLabel: 'Công nợ chủ hàng chưa thu',
    lines: [
      { name: 'Chuyến hàng theo hợp đồng', group: 'Chủ hàng quen' },
      { name: 'Chuyến lẻ', group: 'Khách lẻ' },
    ],
    input: 'nhiên liệu',
    stock: 'nhiên liệu',
    customer: 'chủ hàng',
    priceWord: 'giá cước',
    channels: 'Nhận chở hàng trực tiếp từ chủ hàng',
    customers: 'Chủ hàng thường xuyên và khách thuê chuyến',
    capacity: { resourceName: 'giờ xe chạy', unitLabel: 'giờ', usage: 10 },
    peak: 'Lúc bận nhất, đội xe dùng {pct} tổng số giờ xe có thể chạy.',
    expand: 'Thuê thêm xe',
    costOfSales: 'chi phí chạy xe',
    grossMargin: 18,
    growth: 0.05,
    staff: ['Tài xế và phụ xe', 'Điều phối và kinh doanh', ADMIN],
    roles: {
      buy: 'Trưởng điều phối',
      sales: 'Trưởng kinh doanh',
      ops: 'Trưởng đội xe',
      finance: 'Kế toán trưởng',
    },
    budget: ['Bãi xe, bảo dưỡng và văn phòng', 'Tìm chủ hàng'],
    kpi: { t2: 'Tỷ lệ giờ xe có hàng', t3: 'Chi phí phát sinh chưa thu của chủ hàng' },
  },
  agency: {
    id: 'agency',
    archetype: 'project_agency',
    industry: 'Tư vấn và dịch vụ dự án',
    unitName: 'hợp đồng',
    itemUnit: 'hợp đồng',
    unitPrice: 500000000,
    wcLabel: 'Phần việc chờ khách nghiệm thu',
    lines: [
      { name: 'Hợp đồng dự án', group: 'Dự án' },
      { name: 'Dịch vụ định kỳ theo tháng', group: 'Định kỳ' },
    ],
    input: 'thầu phụ',
    stock: 'vật tư',
    customer: 'khách hàng',
    priceWord: 'đơn giá hợp đồng',
    channels: 'Ký hợp đồng trực tiếp với khách',
    customers: 'Doanh nghiệp thuê làm dự án',
    capacity: { resourceName: 'giờ tính phí', unitLabel: 'giờ', usage: 600 },
    peak: 'Lúc bận nhất, đội ngũ dùng {pct} tổng số giờ làm việc có thể nhận dự án.',
    expand: 'Tuyển thêm một nhóm thực hiện',
    costOfSales: 'chi phí thực hiện',
    grossMargin: 35,
    growth: 0.05,
    staff: ['Thực hiện dự án', 'Kinh doanh', ADMIN],
    roles: {
      buy: 'Trưởng dự án',
      sales: 'Trưởng kinh doanh',
      ops: 'Trưởng dự án',
      finance: 'Kế toán trưởng',
    },
    budget: ['Văn phòng và điện nước', 'Tìm khách và làm đề xuất'],
    kpi: { t2: 'Tỷ lệ giờ tính phí được', t3: 'Việc phát sinh không tính thêm phí' },
  },
  saas: {
    id: 'saas',
    archetype: 'saas',
    industry: 'Phần mềm và dịch vụ số',
    unitName: 'gói thuê bao',
    itemUnit: 'gói thuê bao',
    unitPrice: 12000000,
    wcLabel: 'Tiền gói thuê bao khách đóng trước',
    lines: [
      { name: 'Gói thuê bao theo tháng', group: 'Trả theo tháng' },
      { name: 'Gói thuê bao trả trước cả năm', group: 'Trả theo năm' },
    ],
    input: 'hạ tầng máy chủ',
    stock: 'hạ tầng',
    customer: 'khách thuê bao',
    priceWord: 'giá gói thuê bao',
    channels: 'Bán gói thuê bao trực tuyến và qua đội bán hàng',
    customers: 'Doanh nghiệp dùng phần mềm',
    capacity: { resourceName: 'hạ tầng', unitLabel: 'đơn vị tải', usage: 1 },
    peak: 'Lúc tải cao nhất, hệ thống dùng {pct} năng lực phục vụ hiện có.',
    expand: 'Nâng cấp máy chủ',
    costOfSales: 'chi phí vận hành dịch vụ',
    grossMargin: 70,
    growth: 0.1,
    staff: ['Kỹ thuật và sản phẩm', 'Bán hàng và chăm sóc khách', ADMIN],
    roles: {
      buy: 'Trưởng kỹ thuật',
      sales: 'Trưởng bán hàng',
      ops: 'Trưởng kỹ thuật',
      finance: 'Kế toán trưởng',
    },
    budget: ['Máy chủ và bản quyền phần mềm', 'Quảng cáo tìm khách'],
  },
};

/** Nhóm ngành trung tính của mỗi loại hình, dùng khi lời kể không nói rõ ngành. */
export const DEFAULT_SECTOR: Record<ArchetypeId, SectorId> = {
  manufacturing_b2b: 'manufacturing',
  trade_retail: 'trade',
  service_education: 'service',
  project_agency: 'agency',
  saas: 'saas',
};

const words = (list: readonly string[]): RegExp =>
  new RegExp(`(?<![\\p{L}\\d])(?:${list.join('|')})(?![\\p{L}])`, 'iu');

const PEPPER_VERBS = '(?:bán|buôn|mua|thu mua|xuất khẩu|kinh doanh|vựa|đại lý)';
const NOT_PEPPER = '(?!\\s*(?:dùng|thụ|chuẩn|chí|biểu|đề|hao|cực|điểm|xài))';

const AGRI = words([
  'nông sản',
  'thu mua',
  'sơ chế',
  'hồ tiêu',
  'hạt tiêu',
  'tiêu đen',
  'tiêu sọ',
  `${PEPPER_VERBS}\\s+(?:hạt\\s+)?tiêu${NOT_PEPPER}`,
  'hạt điều',
  'macca',
  'mắc ca',
  'mắc-ca',
  'óc chó',
  'hạnh nhân',
  'hạt dinh dưỡng',
  'điều thô',
  'điều nhân',
  'gạo',
  'lúa',
  'cà phê',
  'ca cao',
  'chanh dây',
  'thanh long',
  'sầu riêng',
  'cao su',
  'nhân xanh',
  'thủy sản',
  'hải sản',
  'tôm',
  'cá tra',
  'trồng trọt',
  'chăn nuôi',
  'rau củ',
  'trái cây',
  'hoa quả',
]);
const PROCESSING = words([
  'chế biến',
  'nhà máy',
  'xưởng',
  'sản xuất',
  'rang xay',
  'rang',
  'sấy',
  'xay xát',
]);

/**
 * Nhóm hẹp được so theo chỗ xuất hiện: từ khóa đứng trước là việc chính ("phân phối ..., có đội xe"
 * là phân phối, không phải vận tải); trùng chỗ thì lấy nhóm đứng trước trong danh sách. Nhóm rộng chỉ
 * dùng khi không có nhóm hẹp nào, và xét theo thứ tự danh sách.
 */
const PATTERNS: ReadonlyArray<[SectorId, RegExp]> = [
  [
    'clinic',
    words([
      'nha khoa',
      'phòng khám',
      'răng hàm mặt',
      'bệnh viện',
      'đa khoa',
      'y khoa',
      'y tế',
      'tiêm chủng',
      'xét nghiệm',
      'vật lý trị liệu',
      'thú y',
      'phòng mạch',
    ]),
  ],
  [
    'spa',
    words([
      'spa',
      'thẩm mỹ viện',
      'chăm sóc da',
      'chăm sóc sắc đẹp',
      'massage',
      'nail',
      'làm móng',
      'salon',
      'cắt tóc',
      'làm tóc',
      'gội đầu',
    ]),
  ],
  [
    'education',
    words([
      'trung tâm (?:đào tạo|anh ngữ|ngoại ngữ|tiếng|dạy|giáo dục|luyện|gia sư|kỹ năng|tin học|học|bồi dưỡng)',
      'bồi dưỡng',
      'học phí',
      'lớp học',
      'khóa học',
      'ôn thi',
      'dạy kèm',
      'dạy thêm',
      'đào tạo',
      'giáo dục',
      'anh ngữ',
      'ngoại ngữ',
      'tiếng anh',
      'dạy',
      'học viên',
      'luyện thi',
      'gia sư',
      'mầm non',
      'trường học',
    ]),
  ],
  ['saas', words(['phần mềm', 'thuê bao', 'nền tảng số', 'saas', 'ứng dụng di động'])],
  [
    'construction',
    words([
      '(?<!vật liệu\\s)xây dựng',
      'thi công',
      'xây lắp',
      'nhà thầu',
      'công trình',
      'cơ điện',
      'sửa nhà',
      'xây nhà',
    ]),
  ],
  [
    'transport',
    words([
      'vận tải',
      'xe tải',
      'logistics',
      'giao nhận',
      'chành xe',
      'container',
      'chở hàng',
      'nhà xe',
      'xe khách',
      'đội xe',
      'xe đầu kéo',
    ]),
  ],
  [
    'restaurant',
    words([
      'nhà hàng',
      'quán ăn',
      'quán nhậu',
      'quán',
      'cafe',
      'café',
      'coffee',
      '(?:quán|tiệm|chuỗi|ly|cửa hàng) cà phê',
      'trà sữa',
      'ăn uống',
      'bếp ăn',
      'phở',
      'lẩu',
      'tiệm bánh',
      'đồ uống',
    ]),
  ],
  ['agri_trade', AGRI],
  [
    'garment',
    words([
      'may mặc',
      'xưởng may',
      'may gia công',
      'gia công may',
      'dệt may',
      'may đồng phục',
      'may xuất khẩu',
      'công ty may',
      'nhà máy may',
      'cơ sở may',
      'may áo',
      'may quần áo',
      'dệt',
      'hàng may',
    ]),
  ],
  [
    'mechanical',
    words([
      'cơ khí',
      'gia công kim loại',
      'kết cấu thép',
      'khung thép',
      'tiện phay',
      'gia công cnc',
      'cnc',
      'đúc',
      'dập kim loại',
      'gia công inox',
    ]),
  ],
  [
    'distribution',
    words([
      'phân phối',
      'nhà phân phối',
      'bán sỉ',
      'bán buôn',
      'đại lý cấp',
      'tổng đại lý',
      'tổng kho',
      'nhập khẩu',
      'vật liệu xây dựng',
    ]),
  ],
  [
    'retail',
    words([
      'cửa hàng',
      'bán lẻ',
      'shop',
      'siêu thị',
      'tạp hóa',
      'thời trang',
      'mỹ phẩm',
      'bán online',
      'bán hàng online',
      'bán hàng trực tuyến',
      'minimart',
      'tiệm',
    ]),
  ],
  [
    'agency',
    words([
      'dự án',
      'tư vấn',
      'thiết kế',
      'hợp đồng dịch vụ',
      'quảng cáo',
      'truyền thông',
      'tổ chức sự kiện',
      'kiến trúc',
      'agency',
    ]),
  ],
  [
    'manufacturing',
    words(['sản xuất', 'xưởng', 'nhà máy', 'gia công', 'chế tạo', 'in ấn', 'bao bì']),
  ],
  ['trade', words(['thương mại', 'buôn bán', 'mua bán', 'kinh doanh hàng'])],
  ['service', words(['dịch vụ'])],
];
const BROAD: ReadonlySet<SectorId> = new Set(['agency', 'manufacturing', 'trade', 'service']);

/** Dò nhóm ngành từ lời kể hoặc mô tả. `null` khi không thấy từ khóa nào. */
export function detectSector(text: string): SectorProfile | null {
  const lower = text.normalize('NFC').toLowerCase();
  let best: { id: SectorId; at: number } | null = null;
  for (const [id, re] of PATTERNS) {
    if (BROAD.has(id)) {
      continue;
    }
    const at = lower.search(re);
    if (at >= 0 && (best === null || at < best.at)) {
      best = { id, at };
    }
  }
  const id = best?.id ?? PATTERNS.find(([pid, re]) => BROAD.has(pid) && re.test(lower))?.[0];
  if (!id) {
    return null;
  }
  return id === 'agri_trade' && PROCESSING.test(lower) ? SECTORS.food_processing : SECTORS[id];
}

/** Nhóm ngành theo mã đã lưu; nếu không có hoặc lệch loại hình thì lấy nhóm trung tính của loại hình. */
export function getSector(id: string | undefined, archetype: ArchetypeId): SectorProfile {
  const known = id ? SECTORS[id as SectorId] : undefined;
  return known && known.archetype === archetype ? known : SECTORS[DEFAULT_SECTOR[archetype]];
}

/** Nhóm ngành của hồ sơ: đọc tên ngành, rồi lời kể, rồi sản phẩm; luôn khớp loại hình đang chọn. */
export function sectorForProfile(profile: {
  archetype: ArchetypeId;
  industry?: string;
  story?: string;
  products?: string;
}): SectorProfile {
  for (const text of [profile.industry, profile.story, profile.products]) {
    const found = text ? detectSector(text) : null;
    if (found && found.archetype === profile.archetype) {
      return found;
    }
  }
  return SECTORS[DEFAULT_SECTOR[profile.archetype]];
}

const GROWTH_PATTERN =
  /(?:tăng trưởng|doanh thu(?:\s+năm\s+(?:nay|tới|sau))?(?:\s+dự kiến)?\s+(tăng|giảm)|sản lượng(?:\s+dự kiến)?\s+(tăng|giảm)|năm\s+(?:nay|tới|sau)(?:\s+dự kiến)?\s+(tăng|giảm))\s*(?:khoảng|chừng|tầm|thêm|được)?\s*(-?\d+(?:[.,]\d+)?)\s*%/iu;

/** Mức tăng trưởng anh/chị nói trong lời kể ("doanh thu tăng 10%"), dạng tỷ lệ; null nếu không nói. */
export function parseStoryGrowth(text: string | undefined): number | null {
  if (!text) {
    return null;
  }
  const m = GROWTH_PATTERN.exec(text.normalize('NFC'));
  if (!m) {
    return null;
  }
  const pct = Number(m[4].replace(',', '.'));
  if (!Number.isFinite(pct) || Math.abs(pct) > 100) {
    return null;
  }
  const down = [m[1], m[2], m[3]].some((w) => w?.toLowerCase() === 'giảm');
  return (down ? -Math.abs(pct) : pct) / 100;
}

/**
 * Lời của từng phần cầu doanh thu theo nhóm ngành ("Do số lượt khách", "Do giá cước thực thu").
 * `undefined` khi công ty không mang nhóm ngành, để giữ lời của loại hình (bản mẫu).
 */
export function sectorBridgeLabel(
  component: string,
  sectorId: string | undefined,
  archetype: ArchetypeId,
): string | undefined {
  if (!sectorId) {
    return undefined;
  }
  const s = getSector(sectorId, archetype);
  const servicePlace = archetype === 'service_education' && s.id !== 'education';
  switch (component) {
    case 'volume':
      if (archetype === 'manufacturing_b2b') {
        return 'Do sản lượng';
      }
      return s.itemUnit === 'tấn' ? 'Do sản lượng bán ra' : `Do số ${s.itemUnit}`;
    case 'price':
      return `Do ${s.priceWord} thực thu`;
    case 'mix':
      if (s.id === 'restaurant') {
        return 'Do cơ cấu món';
      }
      return servicePlace ? 'Do cơ cấu dịch vụ' : undefined;
    case 'newItem':
      return servicePlace ? 'Do dịch vụ mới' : undefined;
    case 'deferral':
      return servicePlace
        ? 'Do tiền khách trả trước chỉ ghi nhận dần theo tháng phục vụ'
        : undefined;
    case 'billable':
      if (s.id === 'construction') {
        return 'Khối lượng phát sinh được tính tiền';
      }
      return s.id === 'transport' ? 'Chuyến phát sinh được tính tiền' : undefined;
    case 'shift':
      return s.id === 'transport' ? 'Dời lịch chạy theo hợp đồng' : undefined;
    default:
      return undefined;
  }
}

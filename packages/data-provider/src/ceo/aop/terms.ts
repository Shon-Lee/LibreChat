import type { FactKey } from './intake';
import { fmtMoney, fmtMonths, fmtNumber, fmtPct } from './format';
import { monthId } from './core';

/**
 * Từ điển chữ tài chính cho chủ doanh nghiệp không học kế toán (`MONEY_TERMS`). Mỗi chữ có tên trong sổ sách,
 * tên thường, một câu nghĩa và một câu cách tính bằng lời. Tài liệu, chat và động cơ dùng chung bộ này, để
 * cùng một chữ không mang hai cách giải thích.
 */
export interface MoneyTerm {
  id: MoneyTermId;
  /** Chữ trong sổ sách hay báo cáo tài chính; vẫn hiện cạnh tên thường để không mất chi tiết. */
  term: string;
  /** Tên thường thay cho chữ sổ sách; bằng `term` khi chữ đó đã đủ dễ hiểu. */
  plain: string;
  /** Một câu: con số này là gì trong việc hằng ngày. */
  meaning: string;
  /** Cách tính bằng lời, không có số. */
  formula: string;
  /** Các cách viết khác của cùng chữ trong tài liệu, hồ sơ và bảng. */
  aliases?: readonly string[];
  /** Các số đầu vào mà phép tính với số của công ty dựa trên; số nào còn là ước thì không ghép số vào. */
  facts?: readonly FactKey[];
}

export const MONEY_TERM_IDS = [
  'revenue',
  'cogs',
  'gross',
  'grossMargin',
  'opex',
  'fixedCost',
  'depreciation',
  'otherIncome',
  'ebit',
  'ebitda',
  'interest',
  'interestRate',
  'tax',
  'net',
  'netCash',
  'operatingCash',
  'balance',
  'runway',
  'monthlyBurn',
  'workingCapital',
  'workingCapitalGrowth',
  'receivables',
  'payables',
  'inventory',
  'dso',
  'dio',
  'dpo',
  'turnover',
  'deferred',
  'upfrontShare',
  'debt',
  'leverage',
  'liquidity',
  'breakeven',
  'capex',
  'disbursement',
  'contribution',
  'share',
  'unitPrice',
  'overCapacity',
  'threshold',
  'deadStock',
  'returns',
  'concentration',
  'expectedImpact',
  'scenario',
  'gdp',
  'cpi',
  'credit',
  'fx',
] as const;
export type MoneyTermId = (typeof MONEY_TERM_IDS)[number];

const PL: readonly FactKey[] = ['revenue', 'grossMargin'];
const OPS: readonly FactKey[] = ['revenue', 'grossMargin', 'fixedCost'];
const CASH: readonly FactKey[] = ['revenue', 'grossMargin', 'fixedCost', 'cash', 'wc'];
const WC: readonly FactKey[] = ['revenue', 'grossMargin', 'wc'];

export const MONEY_TERMS: Readonly<Record<MoneyTermId, MoneyTerm>> = {
  revenue: {
    id: 'revenue',
    term: 'Doanh thu ghi nhận',
    plain: 'Doanh thu tính vào năm',
    meaning:
      'Tiền bán hàng tính cho năm này, kể cả phần khách chưa trả, trước khi trừ bất kỳ khoản chi nào.',
    formula: 'Số hàng hoặc dịch vụ đã bán × giá thật sự thu về',
    aliases: ['Doanh thu thuần', 'Tổng doanh thu'],
    facts: ['revenue'],
  },
  cogs: {
    id: 'cogs',
    term: 'Giá vốn hàng bán',
    plain: 'Tiền hàng đã bán',
    meaning:
      'Tiền nhập hàng hoặc nguyên liệu và công làm ra đúng số hàng đã bán trong năm; hàng còn nằm trong kho chưa tính vào đây.',
    formula: 'Doanh thu − lãi sau khi trừ tiền hàng',
    aliases: ['Tổng giá vốn hàng bán', 'Giá vốn', 'Giá vốn hàng hóa', 'Giá vốn dịch vụ'],
    facts: PL,
  },
  gross: {
    id: 'gross',
    term: 'Lãi gộp',
    plain: 'Lãi sau khi trừ tiền hàng',
    meaning:
      'Tiền còn lại sau khi trừ tiền hàng của số đã bán; chưa trừ lương, mặt bằng, lãi vay và thuế.',
    formula: 'Doanh thu − tiền hàng của số đã bán (giá vốn)',
    aliases: ['Tổng lãi gộp', 'Lợi nhuận gộp'],
    facts: PL,
  },
  grossMargin: {
    id: 'grossMargin',
    term: 'Biên lãi gộp',
    plain: 'Còn lại trên mỗi 100 đồng bán ra',
    meaning:
      'Cứ bán được 100 đồng, trả xong tiền hàng thì còn bao nhiêu đồng để trả lương, mặt bằng và để lãi.',
    formula: 'Lãi sau khi trừ tiền hàng ÷ doanh thu × 100',
    aliases: [
      'Tỷ lệ lãi gộp',
      'Biên lãi gộp thực thu',
      'Biên lợi nhuận gộp',
      'Tỷ lệ lãi sau trừ giá vốn',
      'Tỷ lệ lãi sau giá vốn',
    ],
    facts: PL,
  },
  opex: {
    id: 'opex',
    term: 'Chi phí vận hành',
    plain: 'Chi để công ty chạy, gồm lương',
    meaning:
      'Lương, mặt bằng, điện nước, quảng cáo, văn phòng: mọi khoản chi trong năm ngoài tiền hàng, lãi vay và thuế.',
    formula: 'Cộng các khoản chi cố định và chi theo doanh thu trong năm',
    aliases: ['Chi phí vận hành (gồm lương)', 'Chi phí bán hàng và quản lý', 'Chi phí hoạt động'],
    facts: OPS,
  },
  fixedCost: {
    id: 'fixedCost',
    term: 'Chi phí cố định',
    plain: 'Chi tháng nào cũng phải trả',
    meaning: 'Thuê mặt bằng, lương văn phòng, điện nước, phần mềm: bán nhiều hay ít vẫn phải trả.',
    formula: 'Cộng các khoản chi không đổi theo doanh thu',
    aliases: ['Chi cố định', 'Chi cố định mỗi tháng', 'Chi phí cố định mỗi tháng'],
    facts: ['fixedCost'],
  },
  depreciation: {
    id: 'depreciation',
    term: 'Khấu hao tài sản',
    plain: 'Hao mòn máy móc, cửa hàng',
    meaning:
      'Tiền mua máy móc hay sửa cửa hàng được chia đều cho các năm dùng; mỗi năm tính một phần vào chi phí dù năm đó không chi tiền.',
    formula: 'Giá mua tài sản ÷ số năm dùng được',
    aliases: ['Khấu hao', 'Chi phí khấu hao'],
  },
  otherIncome: {
    id: 'otherIncome',
    term: 'Thu nhập khác',
    plain: 'Tiền thu ngoài việc bán hàng',
    meaning:
      'Tiền lãi gửi ngân hàng, bán thanh lý tài sản, tiền phạt hợp đồng: thu được nhưng không đến từ bán hàng.',
    formula: 'Cộng các khoản thu không đến từ bán hàng',
    aliases: ['Thu nhập khác một lần', 'Thu nhập tài chính'],
  },
  ebit: {
    id: 'ebit',
    term: 'Lợi nhuận hoạt động',
    plain: 'Lãi từ kinh doanh, trước lãi vay và thuế',
    meaning: 'Lãi do việc buôn bán làm ra, trước khi trả tiền lãi ngân hàng và nộp thuế.',
    formula: 'Lãi sau khi trừ tiền hàng − chi vận hành − hao mòn tài sản + thu nhập khác',
    aliases: ['Lợi nhuận trước lãi và thuế', 'EBIT', 'Lợi nhuận thuần từ hoạt động kinh doanh'],
    facts: OPS,
  },
  ebitda: {
    id: 'ebitda',
    term: 'EBITDA',
    plain: 'Lãi kinh doanh chưa trừ hao mòn, lãi vay và thuế',
    meaning:
      'Việc buôn bán tự làm ra bao nhiêu tiền trước khi tính máy móc hao mòn, tiền lãi vay và thuế; hay dùng để so các công ty với nhau.',
    formula: 'Lãi từ kinh doanh trước lãi vay và thuế + hao mòn tài sản',
    facts: OPS,
  },
  interest: {
    id: 'interest',
    term: 'Chi phí lãi vay',
    plain: 'Tiền lãi trả ngân hàng',
    meaning: 'Tiền lãi phải trả trong năm cho các khoản đang vay; không gồm tiền gốc trả nợ.',
    formula: 'Tiền còn đang vay × lãi suất một năm',
    aliases: ['Lãi vay', 'Chi phí tài chính'],
  },
  interestRate: {
    id: 'interestRate',
    term: 'Lãi suất',
    plain: 'Tiền lãi trên mỗi 100 đồng vay trong một năm',
    meaning: 'Vay 100 đồng trong một năm thì phải trả thêm bao nhiêu đồng tiền lãi.',
    formula: 'Tiền lãi một năm ÷ tiền vay × 100',
    aliases: ['Lãi suất vay', 'Lãi suất cho vay'],
  },
  tax: {
    id: 'tax',
    term: 'Thuế thu nhập doanh nghiệp',
    plain: 'Thuế trên phần lãi của công ty',
    meaning: 'Thuế nộp nhà nước tính trên phần lãi; năm lỗ thì không phải nộp.',
    formula: 'Thuế suất × (lãi từ kinh doanh − tiền lãi vay)',
    aliases: ['Thuế thu nhập', 'Thuế TNDN', 'Thuế'],
    facts: OPS,
  },
  net: {
    id: 'net',
    term: 'Lãi ròng sau thuế',
    plain: 'Lãi còn lại sau mọi chi phí và thuế',
    meaning:
      'Tiền lãi cuối cùng thuộc về chủ, sau khi trừ tiền hàng, chi vận hành, lãi vay và thuế. Có lãi chưa chắc đã có tiền trong két.',
    formula: 'Lãi từ kinh doanh − tiền lãi vay − thuế',
    aliases: ['Lãi ròng', 'Lợi nhuận sau thuế', 'Lợi nhuận ròng'],
    facts: OPS,
  },
  netCash: {
    id: 'netCash',
    term: 'Dòng tiền ròng',
    plain: 'Tiền vào trừ tiền ra',
    meaning:
      'Tiền thật sự vào két trừ tiền thật sự ra trong kỳ. Khác với lãi vì khách nợ, hàng tồn và tiền đầu tư làm tiền về chậm hoặc đi sớm.',
    formula: 'Tiền cuối kỳ − tiền đầu kỳ',
    aliases: ['Lưu chuyển tiền thuần'],
    facts: CASH,
  },
  operatingCash: {
    id: 'operatingCash',
    term: 'Dòng tiền hoạt động',
    plain: 'Tiền vào từ việc bán hàng',
    meaning:
      'Tiền khách trả trừ tiền trả nhà cung cấp, lương và chi phí hằng ngày; chưa tính vay, trả nợ hay mua sắm máy móc.',
    formula: 'Lãi + hao mòn tài sản ± thay đổi của khách nợ, hàng tồn và tiền nợ nhà cung cấp',
    aliases: [
      'Tiền từ vận hành',
      'Dòng tiền từ hoạt động kinh doanh',
      'Lưu chuyển tiền từ hoạt động kinh doanh',
    ],
    facts: CASH,
  },
  balance: {
    id: 'balance',
    term: 'Số dư tiền cuối tháng',
    plain: 'Tiền còn lại cuối tháng',
    meaning: 'Tiền trong két và tài khoản ngân hàng vào ngày cuối tháng.',
    formula: 'Tiền cuối tháng trước + tiền vào trừ tiền ra trong tháng',
    aliases: ['Số dư tiền'],
    facts: CASH,
  },
  runway: {
    id: 'runway',
    term: 'Tiền mặt đủ chi',
    plain: 'Số tháng tiền đủ chi',
    meaning:
      'Lúc tiền xuống thấp nhất trong năm, nếu không thu thêm đồng nào thì số tiền đó trả được tiền hàng, chi vận hành và lãi vay trong mấy tháng.',
    formula: 'Tiền thấp nhất trong năm ÷ tiền chi mỗi tháng',
    aliases: ['Tiền đủ chi', 'Số tháng tiền đủ chi'],
    facts: CASH,
  },
  monthlyBurn: {
    id: 'monthlyBurn',
    term: 'Chi tiền mỗi tháng',
    plain: 'Tiền chi ra mỗi tháng',
    meaning: 'Trung bình mỗi tháng công ty trả bao nhiêu cho tiền hàng, chi vận hành và lãi vay.',
    formula: '(Tiền hàng + chi vận hành + tiền lãi vay cả năm) ÷ 12',
    facts: OPS,
  },
  workingCapital: {
    id: 'workingCapital',
    term: 'Vốn lưu động',
    plain: 'Tiền kẹt trong hàng tồn và khách nợ',
    meaning:
      'Tiền đã bỏ ra mà chưa quay về: hàng còn nằm kho và tiền khách mua chưa trả, trừ phần mình còn nợ nhà cung cấp.',
    formula: 'Tiền khách còn nợ + hàng trong kho − tiền mình còn nợ nhà cung cấp',
    aliases: ['Nhu cầu vốn lưu động', 'Vốn lưu động ròng'],
    facts: WC,
  },
  workingCapitalGrowth: {
    id: 'workingCapitalGrowth',
    term: 'Vốn lưu động theo tăng trưởng',
    plain: 'Tiền kẹt thêm trong hàng tồn và khách nợ khi bán nhiều hơn',
    meaning:
      'Bán nhiều hơn thì kho cần nhiều hàng hơn và khách nợ nhiều hơn, nên một phần tiền bị giữ lại; bán ít đi hoặc thu tiền nhanh hơn thì tiền đó quay về.',
    formula:
      'Tiền kẹt cuối kỳ − tiền kẹt đầu kỳ (khách nợ + hàng trong kho − tiền nợ nhà cung cấp)',
    aliases: [
      'Tiền nằm trong hàng tồn và công nợ',
      'Giải phóng hoặc kẹt vốn lưu động một lần',
      'Thay đổi vốn lưu động',
    ],
    facts: WC,
  },
  receivables: {
    id: 'receivables',
    term: 'Phải thu khách hàng',
    plain: 'Tiền khách còn nợ',
    meaning: 'Hàng đã giao, đã tính vào doanh thu, nhưng khách chưa trả tiền.',
    formula: 'Doanh thu mỗi ngày × số ngày khách trả sau',
    aliases: [
      'Phải thu',
      'Công nợ',
      'Công nợ khách chưa thu',
      'Công nợ phải thu',
      'Phải thu ngắn hạn của khách hàng',
    ],
    facts: WC,
  },
  payables: {
    id: 'payables',
    term: 'Phải trả người bán',
    plain: 'Tiền mình còn nợ nhà cung cấp',
    meaning:
      'Hàng đã nhận mà mình chưa trả tiền: nhà cung cấp đang cho mình mượn số tiền này, không lấy lãi.',
    formula: 'Tiền hàng mỗi ngày × số ngày mình trả sau',
    aliases: ['Phải trả', 'Phải trả người bán ngắn hạn', 'Công nợ phải trả'],
    facts: WC,
  },
  inventory: {
    id: 'inventory',
    term: 'Hàng tồn kho',
    plain: 'Hàng đang nằm trong kho',
    meaning: 'Hàng đã mua hoặc làm ra nhưng chưa bán; tiền mua nó đang nằm yên trong kho.',
    formula: 'Tiền hàng mỗi ngày × số ngày hàng nằm kho',
    aliases: ['Tồn kho', 'Giá trị hàng tồn kho hiện tại', 'Giá trị hàng tồn kho'],
    facts: WC,
  },
  dso: {
    id: 'dso',
    term: 'Số ngày thu tiền',
    plain: 'Khách trả tiền sau bao nhiêu ngày',
    meaning:
      'Trung bình từ lúc giao hàng đến lúc khách trả đủ tiền là bao nhiêu ngày. Càng ít ngày, tiền về càng nhanh.',
    formula: 'Tiền khách còn nợ ÷ doanh thu năm × 365',
    aliases: ['Ngày thu tiền', 'Số ngày khách mua trả tiền', 'Kỳ thu tiền bình quân', 'DSO'],
    facts: WC,
  },
  dio: {
    id: 'dio',
    term: 'Số ngày tồn kho',
    plain: 'Hàng nằm kho bao nhiêu ngày',
    meaning: 'Trung bình một món hàng nằm trong kho bao nhiêu ngày rồi mới bán được.',
    formula: 'Hàng trong kho ÷ tiền hàng cả năm × 365',
    aliases: ['Số ngày hàng nằm trong kho', 'Ngày tồn kho', 'DIO'],
    facts: WC,
  },
  dpo: {
    id: 'dpo',
    term: 'Số ngày trả tiền nhà cung cấp',
    plain: 'Mình trả nhà cung cấp sau bao nhiêu ngày',
    meaning: 'Trung bình nhận hàng xong bao nhiêu ngày mình mới trả tiền nhà cung cấp.',
    formula: 'Tiền mình còn nợ nhà cung cấp ÷ tiền hàng cả năm × 365',
    aliases: ['Ngày trả tiền nhà cung cấp', 'DPO'],
    facts: WC,
  },
  turnover: {
    id: 'turnover',
    term: 'Vòng quay hàng tồn kho',
    plain: 'Một năm hàng trong kho bán hết mấy lượt',
    meaning:
      'Số lần trong năm cả kho hàng được bán hết rồi nhập lại. Càng nhiều vòng, tiền nằm kho càng ít.',
    formula: 'Tiền hàng cả năm ÷ hàng trong kho',
    aliases: ['Vòng quay', 'Vòng quay tồn kho'],
    facts: WC,
  },
  deferred: {
    id: 'deferred',
    term: 'Doanh thu thu trước chưa ghi nhận',
    plain: 'Tiền khách trả trước cho việc chưa làm',
    meaning:
      'Khách đã trả tiền nhưng hàng hay dịch vụ chưa giao xong; tiền đã vào két nhưng chưa phải doanh thu.',
    formula: 'Tiền khách đã trả trước − phần đã giao hàng hoặc đã dạy, đã phục vụ',
    aliases: [
      'Biến động doanh thu thu trước chưa ghi nhận',
      'Học phí thu trước chưa học hết',
      'Người mua trả tiền trước',
    ],
  },
  upfrontShare: {
    id: 'upfrontShare',
    term: 'Tiền khách đóng trước / tiền mặt',
    plain: 'Tiền khách trả trước chiếm bao nhiêu trong két',
    meaning:
      'Phần tiền trong két thật ra là của khách đã trả trước cho việc chưa làm; nếu khách ngừng đóng hoặc đòi lại, tiền giảm nhanh.',
    formula: 'Tiền khách trả trước chưa giao ÷ tiền mặt × 100',
    aliases: ['Doanh thu hoãn trên tiền mặt'],
    facts: CASH,
  },
  debt: {
    id: 'debt',
    term: 'Dư nợ vay',
    plain: 'Tiền còn đang vay',
    meaning: 'Tổng tiền gốc còn nợ ngân hàng hoặc người cho vay tại một thời điểm.',
    formula: 'Nợ vay đầu kỳ + vay thêm − trả gốc',
    aliases: ['Nợ vay', 'Nợ vay tối đa', 'Vay nợ'],
  },
  leverage: {
    id: 'leverage',
    term: 'Đòn bẩy tài chính',
    plain: 'Dùng tiền vay nhiều hay ít so với tiền của chủ',
    meaning:
      'Vay càng nhiều so với vốn của chủ thì năm tốt lãi càng lớn, nhưng năm xấu lỗ càng nặng và tháng nào cũng phải trả lãi.',
    formula: 'Nợ vay ÷ vốn chủ sở hữu',
    aliases: ['Đòn bẩy', 'Nợ vay / vốn chủ'],
  },
  liquidity: {
    id: 'liquidity',
    term: 'Khả năng thanh toán',
    plain: 'Có đủ tiền trả các khoản sắp đến hạn không',
    meaning:
      'So những gì sắp đổi ra tiền được (tiền, khách nợ, hàng trong kho) với những khoản phải trả trong 12 tháng tới. Dưới 1 là thiếu.',
    formula: '(Tiền + khách còn nợ + hàng trong kho) ÷ các khoản phải trả trong 12 tháng',
    aliases: ['Hệ số thanh toán hiện hành', 'Khả năng thanh toán ngắn hạn'],
  },
  breakeven: {
    id: 'breakeven',
    term: 'Điểm hòa vốn',
    plain: 'Phải bán bao nhiêu mới không lỗ',
    meaning: 'Mức doanh thu mà phần lãi sau tiền hàng vừa đủ trả chi vận hành; bán thấp hơn là lỗ.',
    formula: 'Chi vận hành cả năm ÷ tỷ lệ còn lại trên mỗi đồng bán ra',
    aliases: ['Doanh thu hòa vốn'],
    facts: OPS,
  },
  capex: {
    id: 'capex',
    term: 'Chi đầu tư',
    plain: 'Tiền mua máy móc, mở cửa hàng',
    meaning:
      'Tiền chi cho thứ dùng được nhiều năm; tiền ra một lần nhưng chi phí được chia dần thành hao mòn qua các năm.',
    formula: 'Cộng tiền chi cho các khoản đầu tư trong kỳ',
    aliases: ['Chi đầu tư tài sản', 'Tiền chi đầu tư'],
  },
  disbursement: {
    id: 'disbursement',
    term: 'Giải ngân',
    plain: 'Tiền chi cho khoản đầu tư',
    meaning:
      'Tháng mà tiền thật sự rời tài khoản để trả cho khoản đầu tư như máy móc hay cửa hàng mới.',
    formula: 'Theo lịch trả tiền của khoản đầu tư',
  },
  contribution: {
    id: 'contribution',
    term: 'Giá trị đóng góp',
    plain: 'Làm doanh thu đổi bao nhiêu',
    meaning: 'Hướng đi này làm doanh thu cả năm tăng hoặc giảm bao nhiêu so với không làm gì.',
    formula: 'Doanh thu khi có hướng đi − doanh thu khi giữ như cũ',
  },
  share: {
    id: 'share',
    term: 'Tỷ trọng trên doanh thu gốc',
    plain: 'Bằng bao nhiêu phần doanh thu năm trước',
    meaning: 'Phần doanh thu thêm hay bớt này lớn cỡ nào so với doanh thu năm trước.',
    formula: 'Phần doanh thu đổi ÷ doanh thu năm trước × 100',
    aliases: ['Tỷ trọng'],
  },
  unitPrice: {
    id: 'unitPrice',
    term: 'Giá thực thu',
    plain: 'Giá thật sự thu về một đơn vị',
    meaning: 'Giá bán sau khi trừ giảm giá, chiết khấu và khuyến mãi.',
    formula: 'Doanh thu ÷ số đơn vị bán ra',
    aliases: ['Giá bán bình quân'],
  },
  overCapacity: {
    id: 'overCapacity',
    term: 'Vượt công suất',
    plain: 'Bán quá sức làm ra',
    meaning:
      'Kế hoạch cần nhiều hàng hơn số máy móc, người hoặc cửa hàng hiện có làm được; phải đầu tư thêm hoặc hạ kế hoạch.',
    formula: 'Sản lượng kế hoạch − sản lượng tối đa làm được',
  },
  threshold: {
    id: 'threshold',
    term: 'Ngưỡng an toàn',
    plain: 'Mức không được vượt',
    meaning:
      'Mức anh/chị đặt để biết lúc nào phải dừng lại xem xét, ví dụ tiền không được xuống dưới mấy tháng chi.',
    formula: 'Anh/chị đặt, hoặc app gợi ý theo ngành khi chưa đặt',
    aliases: ['Ngưỡng kiểm soát', 'Mốc giới hạn', 'Ngưỡng'],
  },
  deadStock: {
    id: 'deadStock',
    term: 'Tỷ lệ hàng hư hao hoặc khó bán',
    plain: 'Hàng hỏng hoặc khó bán trong kho',
    meaning: 'Trong 100 đồng hàng trong kho, bao nhiêu đồng là hàng hỏng, lỗi mốt hoặc khó bán.',
    formula: 'Hàng hư hoặc khó bán ÷ tổng hàng trong kho × 100',
  },
  returns: {
    id: 'returns',
    term: 'Hàng bị trả lại',
    plain: 'Hàng khách trả lại',
    meaning: 'Trong 100 đơn bán ra, bao nhiêu đơn bị khách trả lại hoặc đòi hoàn tiền.',
    formula: 'Hàng khách trả lại ÷ hàng đã bán × 100',
    aliases: ['Tỷ lệ hàng bị trả lại', 'Tỷ lệ hoàn đơn'],
  },
  concentration: {
    id: 'concentration',
    term: 'Một khách mua lớn nhất / tổng doanh thu',
    plain: 'Khách lớn nhất chiếm bao nhiêu doanh thu',
    meaning: 'Nếu khách lớn nhất ngừng mua, doanh thu mất đi phần này.',
    formula: 'Doanh thu từ khách lớn nhất ÷ tổng doanh thu × 100',
  },
  expectedImpact: {
    id: 'expectedImpact',
    term: 'Mức ảnh hưởng bình quân',
    plain: 'Ảnh hưởng đã tính cả khả năng xảy ra',
    meaning:
      'Một tình huống làm lãi đổi nhiều nhưng ít khi xảy ra có thể đáng lo ít hơn một tình huống nhỏ mà gần như chắc chắn; số này đặt hai loại lên cùng một thước.',
    formula: 'Ảnh hưởng lên lãi cuối cùng nếu xảy ra × khả năng xảy ra',
  },
  scenario: {
    id: 'scenario',
    term: 'Kịch bản',
    plain: 'Một cách năm nay có thể diễn ra',
    meaning:
      'Thận trọng là khi thị trường xấu hơn dự tính, Chuẩn là khi mọi thứ như dự tính, Bứt phá là khi tốt hơn; mỗi kịch bản cho một bộ số riêng.',
    formula: 'Cùng một kế hoạch, đổi giả định về bán hàng và chi phí',
    aliases: ['Kịch bản Thận trọng', 'Kịch bản Chuẩn', 'Kịch bản Bứt phá'],
  },
  gdp: {
    id: 'gdp',
    term: 'GDP',
    plain: 'Tăng trưởng kinh tế cả nước',
    meaning:
      'Giá trị hàng hóa và dịch vụ cả nước làm ra trong năm; GDP tăng nhanh thường kéo sức mua lên.',
    formula: 'Do Cục Thống kê công bố',
    aliases: ['Tăng trưởng GDP', 'Tổng sản phẩm trong nước'],
  },
  cpi: {
    id: 'cpi',
    term: 'CPI',
    plain: 'Giá cả tăng bao nhiêu (lạm phát)',
    meaning:
      'Giá một giỏ hàng thường ngày tăng bao nhiêu so với năm trước; giá tăng thì chi phí và lương cũng tăng theo.',
    formula: 'Do Cục Thống kê công bố',
    aliases: ['Lạm phát', 'Chỉ số giá tiêu dùng'],
  },
  credit: {
    id: 'credit',
    term: 'Tăng trưởng tín dụng',
    plain: 'Ngân hàng cho vay ra tăng bao nhiêu',
    meaning:
      'Tổng tiền các ngân hàng cho vay tăng bao nhiêu so với năm trước; tăng chậm thì vay khó hơn.',
    formula: 'Do Ngân hàng Nhà nước công bố',
    aliases: ['Tín dụng'],
  },
  fx: {
    id: 'fx',
    term: 'Tỷ giá',
    plain: 'Giá đô la đổi ra đồng',
    meaning: 'Một đô la Mỹ đổi được bao nhiêu đồng; tỷ giá tăng thì hàng nhập về đắt hơn.',
    formula: 'Do Ngân hàng Nhà nước và các ngân hàng niêm yết',
    aliases: ['Tỷ giá USD/VND'],
  },
};

const norm = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** Mỗi cách viết trỏ về một chữ; cách viết dài đứng trước để "Lãi ròng sau thuế" không bị "Lãi ròng" bắt mất. */
const KEYS: ReadonlyArray<readonly [string, MoneyTermId]> = MONEY_TERM_IDS.flatMap((id) =>
  [MONEY_TERMS[id].term, ...(MONEY_TERMS[id].aliases ?? [])].map((k) => [norm(k), id] as const),
).sort((a, b) => b[0].length - a[0].length);

/** Đuôi được phép sau một chữ, giữ nguyên trong nhãn thường: "(ước)", "(2025)", "/ đơn vị", "tháng 3", "cả năm", "thấp nhất". */
const SUFFIX =
  /^(\s*\([^()]*\))?(\s*\/\s*đơn vị)?(\s+(tháng|quý)\s+\d+)?(\s+(năm|cả năm|trong tháng|thấp nhất|tối thiểu))?(\s*\([^()]*\))?$/i;

export interface MoneyTermMatch {
  term: MoneyTerm;
  /** Phần nhãn gốc đứng sau chữ, giữ nguyên để không mất chi tiết: " / đơn vị", " (ước)", " tháng 3". */
  suffix: string;
}

/** Tìm chữ trong từ điển cho một nhãn đang hiện; null khi nhãn không phải chữ tài chính đã biết. */
export function findMoneyTerm(label: string): MoneyTermMatch | null {
  const clean = label.trim().replace(/\s+/g, ' ');
  const lower = clean.toLowerCase();
  for (const [key, id] of KEYS) {
    if (!lower.startsWith(key)) {
      continue;
    }
    const suffix = clean.slice(key.length);
    if (suffix === '' || SUFFIX.test(suffix)) {
      return { term: MONEY_TERMS[id], suffix };
    }
  }
  return null;
}

/** Nhãn thường cho một nhãn sổ sách, giữ phần đuôi; trả lại nhãn cũ khi không có trong từ điển. */
export function plainMoneyLabel(label: string): string {
  const match = findMoneyTerm(label);
  return match ? match.term.plain + match.suffix : label;
}

/** Đọc một số đã tính của kế hoạch; undefined khi kế hoạch không có nút đó. */
export type TermFigureReader = (nodeId: string) => number | undefined;

const M = (dong: number): string => fmtMoney(dong);
const days = (n: number): string => `${fmtNumber(n, 0)} ngày`;

type Working = (read: (...ids: string[]) => number[] | null) => string | null;

const WORKINGS: Partial<Record<MoneyTermId, Working>> = {
  cogs: (read) => {
    const v = read('pl.cogs', 'pl.revenue');
    if (!v || v[1] <= 0) {
      return null;
    }
    const [cogs, rev] = v;
    return `${M(cogs)} = ${M(rev)} doanh thu × ${fmtPct(cogs / rev)} là tiền hàng`;
  },
  gross: (read) => {
    const v = read('pl.gross', 'pl.revenue', 'pl.cogs');
    return v ? `${M(v[0])} = ${M(v[1])} doanh thu − ${M(v[2])} tiền hàng` : null;
  },
  grossMargin: (read) => {
    const v = read('pl.gross', 'pl.revenue');
    if (!v || v[1] <= 0) {
      return null;
    }
    const pct = v[0] / v[1];
    return `${fmtPct(pct)} = ${M(v[0])} lãi sau tiền hàng ÷ ${M(v[1])} doanh thu, tức còn ${fmtNumber(pct * 100, 1)} đồng trên mỗi 100 đồng bán ra`;
  },
  opex: (read) => {
    const v = read('pl.opex');
    return v ? `${M(v[0])} cả năm, trung bình ${M(v[0] / 12)} mỗi tháng` : null;
  },
  ebit: (read) => {
    const v = read('pl.ebit', 'pl.gross', 'pl.opex', 'pl.depreciation');
    if (!v) {
      return null;
    }
    const other = read('pl.otherIncome')?.[0] ?? 0;
    const tail = other !== 0 ? ` ${other > 0 ? '+' : '−'} ${M(Math.abs(other))} thu nhập khác` : '';
    return `${M(v[0])} = ${M(v[1])} lãi sau tiền hàng − ${M(v[2])} chi vận hành − ${M(v[3])} hao mòn${tail}`;
  },
  ebitda: (read) => {
    const v = read('pl.ebit', 'pl.depreciation');
    return v ? `${M(v[0] + v[1])} = ${M(v[0])} lãi từ kinh doanh + ${M(v[1])} hao mòn` : null;
  },
  tax: (read) => {
    const v = read('pl.tax', 'pl.ebit', 'pl.interest');
    if (!v) {
      return null;
    }
    const [tax, ebit, interest] = v;
    const base = ebit - interest;
    if (tax <= 0 || base <= 0) {
      return null;
    }
    return `${M(tax)} = ${fmtPct(tax / base)} × (${M(ebit)} lãi từ kinh doanh − ${M(interest)} tiền lãi vay)`;
  },
  net: (read) => {
    const v = read('pl.net', 'pl.ebit', 'pl.interest', 'pl.tax');
    return v
      ? `${M(v[0])} = ${M(v[1])} lãi từ kinh doanh − ${M(v[2])} tiền lãi vay − ${M(v[3])} thuế`
      : null;
  },
  netCash: (read) => {
    const v = read('cash.netAnnual', 'cash.end', 'cash.opening');
    return v ? `Cả năm: ${M(v[0])} = ${M(v[1])} tiền cuối năm − ${M(v[2])} tiền đầu năm` : null;
  },
  balance: (read) => {
    const v = read('cash.end', 'cash.opening', 'cash.netAnnual');
    return v
      ? `Cuối tháng 12: ${M(v[0])} = ${M(v[1])} tiền đầu năm + ${M(v[2])} tiền vào trừ tiền ra cả năm`
      : null;
  },
  runway: (read) => {
    const v = read('cash.minRunwayMonths', 'cash.minBalance', 'cash.monthlyBurn');
    if (!v || v[2] <= 0 || v[1] < 0) {
      return null;
    }
    return `${fmtMonths(v[0])} = ${M(v[1])} tiền thấp nhất trong năm ÷ ${M(v[2])} tiền chi mỗi tháng`;
  },
  monthlyBurn: (read) => {
    const v = read('cash.monthlyBurn', 'pl.cogs', 'pl.opex', 'pl.interest');
    return v
      ? `${M(v[0])} = (${M(v[1])} tiền hàng + ${M(v[2])} chi vận hành + ${M(v[3])} tiền lãi vay) ÷ 12`
      : null;
  },
  workingCapital: (read) => stuck(read),
  workingCapitalGrowth: (read) => stuck(read),
  receivables: (read) => {
    const v = read(monthId('wc.ar', 12), 'pl.revenue');
    if (!v || v[1] <= 0) {
      return null;
    }
    const perDay = v[1] / 365;
    return `Cuối năm ${M(v[0])} ≈ ${M(perDay)} doanh thu mỗi ngày × ${days(v[0] / perDay)}`;
  },
  dso: (read) => {
    const v = read(monthId('wc.ar', 12), 'pl.revenue');
    if (!v || v[1] <= 0) {
      return null;
    }
    return `${days((v[0] / v[1]) * 365)} = ${M(v[0])} khách còn nợ cuối năm ÷ ${M(v[1])} doanh thu năm × 365`;
  },
  dio: (read) => {
    const v = read(monthId('wc.inv', 12), 'pl.cogs');
    if (!v || v[1] <= 0 || v[0] <= 0) {
      return null;
    }
    return `${days((v[0] / v[1]) * 365)} = ${M(v[0])} hàng trong kho cuối năm ÷ ${M(v[1])} tiền hàng cả năm × 365`;
  },
  dpo: (read) => {
    const v = read(monthId('wc.ap', 12), 'pl.cogs');
    if (!v || v[1] <= 0 || v[0] <= 0) {
      return null;
    }
    return `${days((v[0] / v[1]) * 365)} = ${M(v[0])} còn nợ nhà cung cấp cuối năm ÷ ${M(v[1])} tiền hàng cả năm × 365`;
  },
  turnover: (read) => {
    const v = read('pl.cogs', monthId('wc.inv', 12));
    if (!v || v[1] <= 0) {
      return null;
    }
    return `${fmtNumber(v[0] / v[1], 1)} vòng = ${M(v[0])} tiền hàng cả năm ÷ ${M(v[1])} hàng trong kho cuối năm`;
  },
  breakeven: (read) => {
    const v = read('pl.opex', 'pl.gross', 'pl.revenue');
    if (!v || v[1] <= 0 || v[2] <= 0) {
      return null;
    }
    const margin = v[1] / v[2];
    return `Khoảng ${M(v[0] / margin)} doanh thu một năm = ${M(v[0])} chi vận hành ÷ ${fmtPct(margin)} còn lại trên mỗi đồng bán ra`;
  },
};

function stuck(read: (...ids: string[]) => number[] | null): string | null {
  const v = read(monthId('wc.ar', 12), monthId('wc.inv', 12), monthId('wc.ap', 12));
  if (!v) {
    return null;
  }
  const [ar, inv, ap] = v;
  return `Cuối năm tiền đang kẹt ${M(ar + inv - ap)} = ${M(ar)} khách còn nợ + ${M(inv)} hàng trong kho − ${M(ap)} còn nợ nhà cung cấp`;
}

/**
 * Cách tính với số của công ty: "8.068 tỷ = 37.181 tỷ doanh thu − 29.113 tỷ tiền hàng". Null khi chữ không có
 * phép tính, hoặc kế hoạch thiếu một số cần dùng. Người gọi tự ẩn dòng này khi số đầu vào (`facts`) còn là ước.
 */
export function moneyTermWorking(id: MoneyTermId, figures: TermFigureReader): string | null {
  const working = WORKINGS[id];
  if (!working) {
    return null;
  }
  const read = (...ids: string[]): number[] | null => {
    const out: number[] = [];
    for (const nodeId of ids) {
      const v = figures(nodeId);
      if (v === undefined || !Number.isFinite(v)) {
        return null;
      }
      out.push(v);
    }
    return out;
  };
  return working(read);
}

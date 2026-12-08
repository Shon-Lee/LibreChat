import type { CeoIndustry } from 'librechat-data-provider';
import { formatMoney as vnd, formatNumber as num } from './numbers';

type Tone = 'neutral' | 'good' | 'warn' | 'bad';

/** Every number the dossier chapters quote, computed once so the chapters never disagree. */
export interface DossierModel {
  name: string;
  industry: CeoIndustry;
  sectorLabel: string;
  region: string;
  year: number;
  revenue: number;
  fixedMonthly: number;
  cash: number;
  headcount: number;
  grossMargin: number;
  collectDays: number;
  targetDays: number;
  growth: number;
  leakPct: number;
  upliftPct: number;
  leak: number;
  uplift: number;
  release: number;
  plus1: number;
  plus2: number;
  plus3: number;
  seed: number;
  tranches: [number, number, number];
  ceiling: number;
  reserve: number;
  netIncrement: number;
  endCash: number;
  trough: number;
  troughMonth: number;
  breakevenMonth: number;
  marginBefore: number;
  marginAfter: number;
  targetRevenue: number;
  stressBurn: number;
  workingCapitalHit: number;
  owner: { finance: string; sales: string; ops: string; boss: string };
}

export interface SegmentCopy {
  segment: string;
  share: number;
  net: number;
  payDays: number;
  posture: string;
  tone: Tone;
}

export interface PillarCopy {
  title: string;
  summary: string;
  thesis: string;
  offer: string;
  targets: string;
  before: string;
  after: string;
  gate: string;
  flowHint: RegExp;
  indicator: string;
  trigger: string;
  response: string;
  target12m: string;
  owner: 'finance' | 'sales' | 'ops';
}

export interface OptionCopy {
  title: string;
  margin: string;
  readiness: string;
  verdict: string;
}

export interface TrapCopy {
  why: string;
  flaw: string;
  revisit: string;
}

export interface RiskCopy {
  risk: string;
  probability: 'Cao' | 'Trung bình' | 'Thấp';
  impact: string;
  signal: string;
  script: string;
  owner: 'finance' | 'sales' | 'ops' | 'boss';
}

export interface IncentiveCopy {
  role: 'finance' | 'sales' | 'ops';
  oldFormula: string;
  perverse: string;
  newFormula: string;
  guardrail: string;
}

export interface CompetitorCopy {
  name: string;
  price: string;
  delivery: string;
  credit: string;
  weak: string;
  counter: string;
}

export interface SwotCopy {
  strengths: { title: string; evidence: string }[];
  weaknesses: { title: string; evidence: string }[];
  opportunities: { title: string; evidence: string }[];
  threats: { title: string; evidence: string }[];
  moves: { kind: string; title: string; action: string; impact: string }[];
}

export interface SectorCopy {
  defaultLabel: string;
  situationNoun: string;
  segments: SegmentCopy[];
  competitors: CompetitorCopy[];
  leakRoots: { title: string; share: number; rootCause: string; fix: string }[];
  swot: SwotCopy;
  pillars: PillarCopy[];
  selected: OptionCopy[];
  eliminated: OptionCopy[];
  traps: TrapCopy[];
  risks: RiskCopy[];
  incentives: IncentiveCopy[];
  marketScope: [string, string, string];
  inventoryItem: string;
  capacityItem: string;
}

export interface SectorParams {
  grossMargin: number;
  collectDays: number;
  daysSaved: number;
  growth: number;
  leakPct: number;
  upliftPct: number;
}

export const SECTOR_PARAMS: Record<CeoIndustry, SectorParams> = {
  manufacturing: {
    grossMargin: 0.22,
    collectDays: 48,
    daysSaved: 9,
    growth: 0.08,
    leakPct: 0.034,
    upliftPct: 0.026,
  },
  retail_fnb: {
    grossMargin: 0.3,
    collectDays: 18,
    daysSaved: 7,
    growth: 0.1,
    leakPct: 0.03,
    upliftPct: 0.03,
  },
  services: {
    grossMargin: 0.36,
    collectDays: 52,
    daysSaved: 11,
    growth: 0.09,
    leakPct: 0.026,
    upliftPct: 0.028,
  },
};

const lower = (value: string) => value.charAt(0).toLowerCase() + value.slice(1);
const p1 = num;
const pct = (v: number) => `${p1(v)}%`;

function manufacturing(m: DossierModel): SectorCopy {
  const unit = lower(m.sectorLabel);
  return {
    defaultLabel: 'Xưởng sản xuất',
    situationNoun: `${unit} chạy theo đơn, đổi khuôn liên tục`,
    segments: [
      {
        segment: 'Nhà máy đặt đều theo kế hoạch tháng',
        share: 44,
        net: 9.5,
        payDays: 45,
        posture: 'Giữ chặt: khoá lịch máy và giá theo quý, ưu tiên giao đúng hẹn',
        tone: 'good',
      },
      {
        segment: 'Khách lẻ đặt gấp, đổi khuôn nhiều',
        share: 22,
        net: 1.2,
        payDays: 30,
        posture: 'Chỉ nhận khi có cọc 30% và phụ phí đổi khuôn ghi rõ trên báo giá',
        tone: 'warn',
      },
      {
        segment: 'Đại lý trung gian lấy theo chiết khấu sâu',
        share: 20,
        net: 3.4,
        payDays: 62,
        posture: 'Giữ ở mức hiện tại, không tăng chiết khấu, siết hạn mức công nợ',
        tone: 'warn',
      },
      {
        segment: 'Khách đang nợ quá hạn trên 60 ngày',
        share: 14,
        net: -2.1,
        payDays: 78,
        posture: 'Ngừng giao thêm đến khi nợ cũ về dưới hạn mức; thu nợ trước khi bán tiếp',
        tone: 'bad',
      },
    ],
    competitors: [
      {
        name: 'Xưởng cùng vùng quy mô lớn hơn',
        price: 'Giá thấp hơn 4 đến 6% nhờ mua giấy khối lượng lớn',
        delivery: 'Giao đúng hẹn khoảng 94%, có kho đệm thành phẩm',
        credit: 'Cho nợ 60 đến 75 ngày để giữ nhà máy lớn',
        weak: 'Chậm với đơn lẻ, đổi khuôn thường mất 3 đến 4 ngày',
        counter: 'Chốt đơn nhỏ gấp có cọc và giao trong 48 giờ để lấy phần họ bỏ rơi',
      },
      {
        name: 'Xưởng nhỏ nhận đơn giá rẻ',
        price: 'Chào thấp hơn 8 đến 10%, thường bỏ phần in hoàn thiện',
        delivery: 'Giao trễ nhiều, chất lượng không đều giữa các lô',
        credit: 'Đòi thanh toán nhanh, ít cho nợ',
        weak: 'Hay hết công suất vào mùa cao điểm, tỷ lệ lỗi cao',
        counter: 'Đưa cam kết chất lượng và đổi hàng lỗi để giữ khách đặt đều',
      },
      {
        name: 'Nhà nhập khẩu thùng giấy thành phẩm',
        price: 'Giá cạnh tranh ở đơn lớn, cộng thêm phí vận chuyển',
        delivery: 'Giao 10 đến 15 ngày, không đổi mẫu nhanh được',
        credit: 'Thanh toán trước một phần, ít linh hoạt',
        weak: 'Không kịp với đơn theo mùa và thay đổi thiết kế phút chót',
        counter: 'Nhấn mạnh giao 5 ngày, sửa mẫu trong ngày, không đặt tối thiểu lớn',
      },
    ],
    leakRoots: [
      {
        title: 'Giấy phế phẩm và đổi khuôn ngoài kế hoạch',
        share: 40,
        rootCause:
          'Lịch máy xếp theo đơn đến trước, không gom theo loại giấy và khuôn. Mỗi lần đổi khuôn mất 2 đến 3 giờ dừng máy và 4 đến 7% giấy hỏng ở những mẻ đầu.',
        fix: 'Gom đơn theo khuôn trong tuần, phụ phí đơn lẻ gấp, đo phế phẩm theo ca (Mũi nhọn 01)',
      },
      {
        title: 'Công nợ nhà máy kéo quá hạn mức',
        share: 35,
        rootCause:
          'Không có hạn mức theo từng khách, người giữ quyền giao hàng cũng là người hứa gia hạn nợ. Tiền nằm ở 3 đến 4 khách lớn nhưng không ai bị chặn giao.',
        fix: 'Hạn mức công nợ theo khách, ngừng giao khi quá hạn, thu theo lịch tuần (Mũi nhọn 01 và 03)',
      },
      {
        title: 'Đơn lẻ gấp nhận giá thấp, không phụ phí',
        share: 25,
        rootCause:
          'Đơn gấp chen vào lịch máy làm đổ lịch của khách đặt đều, nhưng báo giá giữ bằng giá đơn thường. Phần chi phí đổi khuôn và tăng ca không ai tính vào đơn.',
        fix: 'Bảng giá hai tầng: đơn thường và đơn gấp có cọc, phụ phí đổi khuôn (Mũi nhọn 02)',
      },
    ],
    swot: {
      strengths: [
        {
          title: 'Có nhóm nhà máy đặt đều',
          evidence: `Nhóm này chiếm khoảng 44% doanh thu, biên lãi ròng 9,5%, trả trong 45 ngày: mang về ${vnd(m.revenue * 0.44 * 0.095)} mỗi năm.`,
        },
        {
          title: 'Giao hàng nhanh với đơn gấp',
          evidence:
            'Quy mô vừa phải nên đổi mẫu trong ngày được, điều mà xưởng lớn và hàng nhập khẩu không làm nổi.',
        },
      ],
      weaknesses: [
        {
          title: 'Vốn lưu động kẹt ở công nợ',
          evidence: `Thu tiền bình quân ${m.collectDays} ngày, tương đương ${vnd((m.revenue / 365) * m.collectDays)} đang nằm ngoài tài khoản.`,
        },
        {
          title: 'Chi phí cố định cao so với biên gộp',
          evidence: `Chi phí cố định ${vnd(m.fixedMonthly)} mỗi tháng, biên gộp ${pct(m.grossMargin * 100)} nên điểm hoà vốn doanh thu là ${vnd(m.fixedMonthly / m.grossMargin)} mỗi tháng.`,
        },
      ],
      opportunities: [
        {
          title: 'Nhà máy thực phẩm cần nhà cung cấp phụ ổn định',
          evidence:
            'Các nhà máy mở rộng thường muốn có hai nguồn bao bì để tránh đứt hàng, xưởng giao đúng hẹn sẽ được chia phần.',
        },
        {
          title: 'Đơn theo mùa cao điểm nhiều tháng liền',
          evidence: 'Có thể khoá giá và lịch máy sớm bằng đặt cọc quý thay vì chạy đua đơn lẻ.',
        },
      ],
      threats: [
        {
          title: 'Giá giấy nguyên liệu tăng',
          evidence:
            'Nhà cung cấp báo tăng giá; nếu không chuyển được vào giá bán thì biên gộp mất 1 đến 2 điểm.',
        },
        {
          title: 'Xưởng lớn hạ giá giành nhà máy quen',
          evidence: 'Chênh giá 4 đến 6% đủ để một nhà máy chuyển một phần đơn sang nơi khác.',
        },
      ],
      moves: [
        {
          kind: 'Dùng mạnh để tấn công',
          title: 'Khoá nhóm đặt đều bằng cọc quý',
          action:
            'Đề nghị 12 nhà máy quen ký lịch quý kèm cọc 20%, đổi lấy giá cố định và ưu tiên máy.',
          impact: `Giữ chắc ${vnd(m.revenue * 0.44)} doanh thu nền`,
        },
        {
          kind: 'Dùng mạnh để chặn đòn',
          title: 'Giao 48 giờ cho đơn nhỏ mà xưởng lớn bỏ',
          action: 'Mở làn đơn nhỏ gấp có cọc và phụ phí, chạy vào giờ máy trống giữa các đơn lớn.',
          impact: `Thêm ${vnd(m.uplift)} lãi gộp mỗi năm khi chạy ổn định`,
        },
        {
          kind: 'Vá chỗ yếu để nắm cơ hội',
          title: 'Hạn mức nợ theo khách trước khi nhận thêm đơn',
          action:
            'Khách nào quá hạn thì dừng giao; người thu nợ báo cáo hàng tuần cho chủ doanh nghiệp.',
          impact: `Thu về ${vnd(m.plus1)} trong 12 tháng`,
        },
        {
          kind: 'Vá chỗ yếu để né rủi ro',
          title: 'Điều khoản trượt giá giấy trong báo giá',
          action: 'Ghi điều khoản điều chỉnh khi giá giấy biến động quá 3% trong báo giá mới.',
          impact: 'Giữ biên gộp không rơi quá 1 điểm',
        },
      ],
    },
    pillars: [
      {
        title: 'Khoá rò rỉ phế phẩm và thu nợ quá hạn',
        summary: `Gom đơn theo khuôn, đo phế phẩm theo ca, đặt hạn mức nợ từng khách. Mục tiêu thu về ${vnd(m.plus1)} trong 12 tháng.`,
        thesis: `Tiền đang rò ở ba chỗ: phế phẩm khi đổi khuôn, nợ quá hạn và đơn gấp giá thấp. Vá trước rồi mới tăng đơn, vì tăng đơn khi còn rò chỉ làm lỗ nhanh hơn.`,
        offer:
          'Không đổi sản phẩm. Đổi điều khoản: khách trả đúng hạn được giữ giá quý, khách quá hạn bị ngừng giao; đơn gấp thêm phụ phí đổi khuôn ghi rõ trên báo giá.',
        targets: 'Toàn bộ khách đang nợ quá 45 ngày và các đơn lẻ gấp trong 8 tuần đầu',
        before:
          'Đơn xếp máy theo thứ tự đến, đổi khuôn tuỳ lúc; nhân viên kinh doanh tự hứa gia hạn nợ, kho vẫn giao.',
        after:
          'Đơn gom theo khuôn mỗi tuần; khách quá hạn bị chặn giao tự động; phế phẩm báo theo ca và có người chịu trách nhiệm.',
        gate: 'Không xuất kho cho khách còn nợ quá hạn mức; người hứa gia hạn không được giữ quyền xuất kho',
        flowHint: /no|thu|cong no|thanh toan|tien/i,
        indicator: 'Tỷ lệ giấy phế phẩm theo ca và số khách quá hạn trên 45 ngày',
        trigger:
          'Phế phẩm vượt 5% hai ca liền, hoặc có khách quá hạn trên 60 ngày mà chưa bị chặn giao',
        response:
          'Dừng nhận đơn mới của khách đó; chủ doanh nghiệp gọi trực tiếp trong 24 giờ; xếp lại lịch máy tuần sau',
        target12m: `Thu về ${vnd(m.plus1)} và đưa phế phẩm về dưới 4% trong 12 tháng`,
        owner: 'finance',
      },
      {
        title: 'Tăng biên với nhóm nhà máy đặt đều',
        summary: `Khoá lịch quý với nhóm khách lõi, chuyển đơn lẻ gấp sang bảng giá phụ phí. Thêm ${vnd(m.plus2)} lãi gộp trong 12 tháng.`,
        thesis:
          'Nhóm đặt đều sinh lời nhiều nhất nhưng đang được đối xử như mọi khách khác. Cho họ lịch máy ưu tiên và giá ổn định, đổi lại cọc quý và cam kết sản lượng.',
        offer:
          'Gói lịch quý: giá cố định cả quý, ưu tiên máy, cọc 20%. Gói đơn gấp: giá thường cộng phụ phí đổi khuôn, giao 48 giờ, cọc 30%.',
        targets: 'Khoảng 12 nhà máy quen và các khách lẻ có đơn lặp lại ít nhất 3 lần',
        before: 'Mọi khách chung một bảng giá, đơn gấp chen ngang lịch của khách đều.',
        after: 'Hai bảng giá, hai làn máy; khách đều có lịch ưu tiên, khách gấp trả phụ phí.',
        gate: 'Báo giá đơn gấp phải có phụ phí và cọc mới được chuyển xuống sản xuất',
        flowHint: /bao gia|don hang|ban hang|chot don/i,
        indicator: 'Biên lãi gộp thực thu theo nhóm khách và tỷ lệ đơn gấp có phụ phí',
        trigger:
          'Biên nhóm khách lõi giảm dưới mức hiện tại 1 điểm, hoặc dưới 80% đơn gấp có phụ phí',
        response: 'Rà lại bảng giá trong tuần; khách nào đòi giảm phải đổi bằng cam kết sản lượng',
        target12m: `Biên gộp thực thu từ ${pct(m.marginBefore)} lên ${pct(m.marginAfter)}`,
        owner: 'sales',
      },
      {
        title: 'Chuẩn hoá luồng giao hàng và quay vòng vốn',
        summary: `Rút ${m.collectDays - m.targetDays} ngày thu tiền và giảm tồn thành phẩm chờ giao. Giải phóng ${vnd(m.plus3)} vốn lưu động.`,
        thesis:
          'Sau khi vá rò rỉ và tăng biên, phần còn lại là tốc độ quay vòng: giao đúng hẹn để khách trả đúng hạn, hoá đơn gửi ngay khi giao.',
        offer:
          'Khách nhận hoá đơn và biên bản giao ngay hôm giao; khách trả trong 30 ngày được giữ giá quý, quá 45 ngày chuyển sang trả trước.',
        targets: 'Nhóm đại lý trung gian và khách đang trả chậm từ 45 đến 60 ngày',
        before: 'Hoá đơn gửi muộn, biên bản giao nằm ở kho, kế toán đòi nợ khi cuối tháng.',
        after:
          'Hoá đơn gửi cùng ngày giao; kế toán đối chiếu hàng tuần và báo khách tới hạn trước 5 ngày.',
        gate: 'Chưa có biên bản giao ký nhận thì chưa tính doanh thu và chưa tính hoa hồng',
        flowHint: /giao|kho|van chuyen|xuat/i,
        indicator: 'Số ngày thu tiền bình quân và tỷ lệ giao đúng hẹn',
        trigger: `Số ngày thu tiền quay lại trên ${m.collectDays} ngày hai tháng liền`,
        response:
          'Ngừng giao thêm cho nhóm chậm nhất; đổi sang trả trước một phần; báo chủ doanh nghiệp ngay',
        target12m: `Thu tiền từ ${m.collectDays} xuống ${m.targetDays} ngày, giải phóng ${vnd(m.plus3)}`,
        owner: 'ops',
      },
    ],
    selected: [
      {
        title: 'Khoá rò rỉ phế phẩm và thu nợ quá hạn',
        margin: `+${p1(m.leakPct * 85)} điểm biên gộp`,
        readiness: 'Dùng đội hiện có: kế toán công nợ và tổ trưởng ca',
        verdict: 'Giữ lại: tiền về nhanh nhất, vốn mồi nhỏ nhất, không cần thuê thêm người.',
      },
      {
        title: 'Tăng biên với nhóm nhà máy đặt đều',
        margin: `+${p1(m.upliftPct * 100)} điểm biên gộp`,
        readiness: 'Cần kinh doanh làm quen bảng giá hai tầng, 2 tuần đào tạo',
        verdict: 'Giữ lại: dựa trên nhóm khách đã có, không cần mở thị trường mới.',
      },
      {
        title: 'Chuẩn hoá luồng giao hàng và quay vòng vốn',
        margin: `+${p1((m.release / m.revenue) * 100)} điểm hiệu quả vốn`,
        readiness: 'Cần kho và kế toán phối hợp; có sẵn quy trình, chỉ siết thêm chốt chặn',
        verdict: 'Giữ lại: giải phóng tiền mặt mà không phải bán thêm một đơn nào.',
      },
    ],
    eliminated: [
      {
        title: 'Thêm dây chuyền hoặc nhà xưởng để chạy đơn lớn',
        margin: 'Biên ròng chỉ 2,1% sau khấu hao',
        readiness: 'Chưa sẵn sàng: thiếu thợ vận hành và chưa có đơn bảo đảm',
        verdict: 'Loại: vốn vượt trần chịu lỗ, khi doanh thu giảm 30% thì thủng đáy tiền mặt.',
      },
      {
        title: 'Hạ giá đại trà để giành đơn nhà máy lớn',
        margin: 'Biên gộp giảm xuống dưới 14%',
        readiness: 'Không thể: bị xưởng lớn chào thấp hơn và cho nợ lâu hơn',
        verdict: 'Loại: bán thêm càng nhiều càng lỗ, lại kéo giá cả nhóm khách đang đều.',
      },
      {
        title: 'Nhận đại trà đơn lẻ gấp không cọc để lấp máy',
        margin: 'Biên 1,2% và công nợ kéo dài',
        readiness: 'Chưa sẵn sàng: lịch máy đã đầy ở cao điểm',
        verdict: 'Loại: lấp được giờ máy nhưng đổ lịch khách đều và tăng nợ khó đòi.',
      },
    ],
    traps: [
      {
        why: 'Có thêm dây chuyền thì nhận được đơn lớn, doanh thu nhìn có vẻ tăng gấp đôi.',
        flaw: `Vốn đầu tư vượt trần chịu lỗ ${vnd(m.ceiling)}. Khi doanh thu giảm 30% và thu nợ chậm 15 ngày, tiền mặt không đủ trả chi phí cố định ${vnd(m.fixedMonthly)} mỗi tháng.`,
        revisit: `Xem lại khi quỹ tiền mặt vượt ${vnd(m.cash + m.netIncrement)} và có hợp đồng sản lượng bảo đảm trên 12 tháng.`,
      },
      {
        why: 'Giá thấp thì nhà máy lớn chuyển đơn sang ngay, nhìn thấy doanh thu lập tức.',
        flaw: `Biên gộp ${pct(m.grossMargin * 100)} chỉ chịu được giảm giá dưới 3%. Giảm 5% là mất hơn 20% lãi gộp, trong khi xưởng lớn còn giảm sâu hơn được.`,
        revisit: 'Xem lại khi giá giấy ổn định và có thoả thuận mua giấy khối lượng lớn.',
      },
      {
        why: 'Máy chạy kín thì khấu hao được chia đều, nghe có vẻ hợp lý.',
        flaw: `Nhóm đơn lẻ gấp chỉ cho biên ròng 1,2% và trả chậm. Mỗi đơn chen ngang làm khách đặt đều trễ hẹn, đe doạ ${vnd(m.revenue * 0.44)} doanh thu nền.`,
        revisit: 'Xem lại khi có làn máy riêng cho đơn gấp và quy định cọc được áp dụng đủ.',
      },
    ],
    risks: [
      {
        risk: 'Khách lớn chuyển đơn khi mình siết công nợ',
        probability: 'Trung bình',
        impact: `Mất đến ${vnd(m.revenue * 0.1)} doanh thu`,
        signal: 'Đơn tuần của khách giảm hơn 20% sau khi áp hạn mức',
        script:
          'Chủ doanh nghiệp gọi trực tiếp, đề nghị lịch thanh toán theo tuần thay vì cắt giao; chỉ dừng khi quá hạn 60 ngày.',
        owner: 'boss',
      },
      {
        risk: 'Giá giấy tăng mà không chuyển được vào giá bán',
        probability: 'Cao',
        impact: `Mất ${vnd(m.revenue * 0.012)} lãi gộp mỗi năm`,
        signal: 'Nhà cung cấp báo tăng giá hoặc biên gộp tháng giảm trên 1 điểm',
        script:
          'Áp điều khoản trượt giá cho báo giá mới; với khách đang có lịch quý, thương lượng phụ thu chia đôi.',
        owner: 'sales',
      },
      {
        risk: 'Máy hỏng đúng cao điểm làm trễ đơn khách đều',
        probability: 'Trung bình',
        impact: `Đền bù và mất khách tương đương ${vnd(m.revenue * 0.02)}`,
        signal: 'Số giờ dừng máy ngoài kế hoạch vượt 6 giờ mỗi tuần',
        script:
          'Đặt lịch bảo trì trước cao điểm; có sẵn xưởng ngoài nhận gia công dự phòng với giá thoả thuận.',
        owner: 'ops',
      },
      {
        risk: 'Đội kinh doanh phản ứng vì hoa hồng đổi cách tính',
        probability: 'Cao',
        impact: 'Giảm đơn mới 1 đến 2 tháng đầu',
        signal: 'Số báo giá gửi đi giảm hơn 25% so với trung bình',
        script:
          'Cam kết mức thưởng sàn 3 tháng đầu; công bố công thức mới kèm ví dụ số cụ thể trong cuộc họp đầu tuần.',
        owner: 'sales',
      },
      {
        risk: 'Tiền thu hồi chậm hơn kế hoạch, vốn mồi chặng 2 bị thiếu',
        probability: 'Thấp',
        impact: `Chậm giải ngân ${vnd(m.tranches[1])} của chặng 2`,
        signal: 'Cuối tháng 2 thu hồi được dưới 60% mục tiêu chặng 1',
        script:
          'Giữ chặng 2 ở mức một nửa; tập trung thu nợ 3 khách lớn nhất; họp lại với chủ doanh nghiệp để quyết dừng hay tiếp.',
        owner: 'finance',
      },
    ],
    incentives: [
      {
        role: 'sales',
        oldFormula: 'Hoa hồng tính trên doanh thu ký hợp đồng',
        perverse: 'Nhận đơn giá thấp và đơn gấp bừa để đủ chỉ tiêu, hứa gia hạn nợ để chốt nhanh',
        newFormula: 'Hoa hồng tính trên lãi gộp thực thu, chỉ trả khi tiền đã về tài khoản',
        guardrail:
          'Đơn dưới biên tối thiểu cần chủ doanh nghiệp duyệt; nợ quá hạn trừ vào hoa hồng kỳ sau',
      },
      {
        role: 'ops',
        oldFormula: 'Thưởng theo sản lượng ra máy',
        perverse: 'Chạy lô nhỏ liên tục để đủ số lượng, bỏ qua đổi khuôn và phế phẩm',
        newFormula:
          'Thưởng theo sản lượng đạt chất lượng và giao đúng hẹn, trừ phần phế phẩm vượt định mức',
        guardrail:
          'Ngưỡng phế phẩm công bố theo ca; vượt hai ca liền thì họp nguyên nhân trong tuần',
      },
      {
        role: 'finance',
        oldFormula: 'Lương cố định, không gắn với dòng tiền',
        perverse: 'Ghi nhận công nợ nhưng không ai đòi, báo cáo cuối tháng mới biết',
        newFormula: 'Thưởng theo mức giảm số ngày thu tiền và nợ quá hạn so với đầu năm',
        guardrail: 'Không được tự gia hạn nợ; mọi gia hạn do chủ doanh nghiệp duyệt bằng văn bản',
      },
    ],
    marketScope: [
      'Nhà máy thực phẩm, đồ gia dụng và thương mại điện tử trong bán kính giao 2 giờ',
      'Khách đặt thùng, túi giấy theo đơn đặt trước với yêu cầu in trung bình',
      'Nhóm khách lõi đã mua ít nhất 3 lần và khách mới cùng cụm nhà máy',
    ],
    inventoryItem: 'Tồn thành phẩm chờ giao (ngày)',
    capacityItem: 'Giờ máy dừng ngoài kế hoạch (giờ/tuần)',
  };
}

function retail(m: DossierModel): SectorCopy {
  const unit = lower(m.sectorLabel);
  return {
    defaultLabel: 'Chuỗi cửa hàng và phân phối',
    situationNoun: `${unit} có nhiều điểm bán, tồn kho và chiết khấu kênh`,
    segments: [
      {
        segment: 'Khách lẻ tại cửa hàng và đặt trực tuyến',
        share: 38,
        net: 7.8,
        payDays: 1,
        posture: 'Giữ và tăng: thu tiền ngay, đây là nguồn tiền mặt đều đặn nhất',
        tone: 'good',
      },
      {
        segment: 'Đại lý và tiệm lấy sỉ định kỳ',
        share: 27,
        net: 5.6,
        payDays: 21,
        posture: 'Giữ chặt: hạn mức theo đại lý, chiết khấu theo sản lượng thật',
        tone: 'good',
      },
      {
        segment: 'Kênh đối tác và sàn chạy khuyến mãi',
        share: 21,
        net: 1.9,
        payDays: 35,
        posture: 'Giảm tỷ trọng: chỉ chạy khi biên sau chiết khấu trên 8%',
        tone: 'warn',
      },
      {
        segment: 'Điểm bán nợ gối đầu và trả chậm',
        share: 14,
        net: -1.8,
        payDays: 65,
        posture: 'Ngừng giao thêm khi nợ cũ chưa về; chuyển sang lấy hàng trả tiền ngay',
        tone: 'bad',
      },
    ],
    competitors: [
      {
        name: 'Chuỗi lớn cùng khu vực',
        price: 'Giá thấp hơn 5 đến 8% nhờ nhập khối lượng lớn và khuyến mãi liên tục',
        delivery: 'Hàng luôn đủ, nhiều điểm bán, thanh toán điện tử đầy đủ',
        credit: 'Không cho nợ ở bán lẻ, đại lý có hạn mức chặt',
        weak: 'Ít linh hoạt với nhu cầu địa phương, đổi mẫu chậm',
        counter: 'Tập trung mặt hàng đặc trưng vùng và dịch vụ nhanh, không đua giá toàn bộ',
      },
      {
        name: 'Cửa hàng nhỏ lẻ trong khu dân cư',
        price: 'Giá cao hơn nhưng tiện, bán lẻ từng món',
        delivery: 'Mở sớm đóng muộn, ít hàng, hay đứt hàng',
        credit: 'Cho khách quen ghi sổ',
        weak: 'Không nhập đủ mặt hàng, không có hệ thống thanh toán hiện đại',
        counter: 'Bán sỉ cho họ với giá và hạn mức rõ ràng, biến đối thủ nhỏ thành đại lý',
      },
      {
        name: 'Sàn thương mại điện tử và ứng dụng giao đồ',
        price: 'Giá khuyến mãi sâu, miễn phí vận chuyển có điều kiện',
        delivery: 'Giao trong ngày ở nội thành, đánh giá công khai',
        credit: 'Giữ tiền đối soát 7 đến 15 ngày',
        weak: 'Phí sàn 12 đến 18% ăn vào biên, khách không gắn bó',
        counter: 'Kéo khách về đặt trực tiếp qua điểm bán với ưu đãi tích điểm nhỏ',
      },
    ],
    leakRoots: [
      {
        title: 'Tồn kho quay chậm và hàng cận hạn',
        share: 40,
        rootCause:
          'Nhập theo cảm tính cuối tuần, không có mức tồn tối thiểu theo từng mặt hàng. Hàng bán chậm nằm kho hơn 45 ngày rồi phải xả giá hoặc huỷ.',
        fix: 'Mức tồn tối thiểu theo mặt hàng, xả hàng chậm trong 2 tuần, nhập theo bán thực (Mũi nhọn 01 và 03)',
      },
      {
        title: 'Hao hụt nguyên liệu và thất thoát tại cửa hàng',
        share: 33,
        rootCause:
          'Kiểm kho theo tháng, không đối chiếu hàng ngày giữa số bán và số xuất. Người nhập hàng cũng là người kiểm hàng nên chênh lệch không ai phát hiện sớm.',
        fix: 'Đếm kho cuối ngày cho mặt hàng nhóm A, tách người nhập và người kiểm (Mũi nhọn 01)',
      },
      {
        title: 'Chiết khấu đại lý và kênh vượt khung',
        share: 27,
        rootCause:
          'Mỗi đại lý xin một mức, nhân viên bán hàng được tự quyết. Không so sánh chiết khấu với sản lượng thật nên khách mua ít vẫn hưởng mức cao.',
        fix: 'Bảng chiết khấu theo sản lượng, vượt khung cần chủ doanh nghiệp duyệt (Mũi nhọn 02)',
      },
    ],
    swot: {
      strengths: [
        {
          title: 'Dòng tiền bán lẻ thu ngay',
          evidence: `Nhóm khách lẻ chiếm 38% doanh thu và thu tiền ngay, đóng góp ${vnd(m.revenue * 0.38 * 0.078)} lãi ròng mỗi năm.`,
        },
        {
          title: 'Mạng điểm bán và đại lý sẵn có',
          evidence: 'Có thể đẩy mặt hàng biên cao qua điểm bán sẵn có mà không tốn thêm mặt bằng.',
        },
      ],
      weaknesses: [
        {
          title: 'Tồn kho nằm lâu',
          evidence: `Vốn lưu động kẹt khoảng ${vnd((m.revenue / 365) * m.collectDays)} giữa hàng tồn và công nợ đại lý.`,
        },
        {
          title: 'Chi phí cố định cao theo mặt bằng và nhân sự',
          evidence: `Chi phí cố định ${vnd(m.fixedMonthly)} mỗi tháng; hoà vốn ở doanh thu ${vnd(m.fixedMonthly / m.grossMargin)} mỗi tháng.`,
        },
      ],
      opportunities: [
        {
          title: 'Bán sỉ cho cửa hàng nhỏ lân cận',
          evidence: 'Biến đối thủ nhỏ thành đại lý, tăng sản lượng mà không mở thêm điểm bán.',
        },
        {
          title: 'Mặt hàng đặc trưng vùng',
          evidence: 'Khách địa phương trả giá tốt cho mặt hàng chuỗi lớn không có.',
        },
      ],
      threats: [
        {
          title: 'Chuỗi lớn khuyến mãi liên tục',
          evidence: 'Mỗi đợt khuyến mãi của chuỗi lớn kéo lượt khách điểm bán mình giảm 8 đến 12%.',
        },
        {
          title: 'Phí sàn tăng',
          evidence: 'Phí sàn tăng 2 điểm làm biên kênh trực tuyến về gần bằng không.',
        },
      ],
      moves: [
        {
          kind: 'Dùng mạnh để tấn công',
          title: 'Bán sỉ cho tiệm nhỏ quanh điểm bán',
          action:
            'Gom 20 tiệm lân cận, giá sỉ theo bậc sản lượng, hạn mức nợ nhỏ và thanh toán theo tuần.',
          impact: `Thêm ${vnd(m.uplift)} lãi gộp khi chạy ổn định`,
        },
        {
          kind: 'Dùng mạnh để chặn đòn',
          title: 'Mặt hàng đặc trưng thay vì đua giá',
          action: 'Tập trung 15 mặt hàng nhóm A có biên trên 35% làm trọng tâm trưng bày.',
          impact: 'Giữ biên gộp trước khuyến mãi của chuỗi lớn',
        },
        {
          kind: 'Vá chỗ yếu để nắm cơ hội',
          title: 'Xả hàng chậm trước khi nhập mới',
          action:
            'Xả hàng tồn trên 45 ngày trong 2 tuần đầu, chỉ nhập lại khi bán hết mức tồn tối thiểu.',
          impact: `Thu về ${vnd(m.plus1)} trong 12 tháng`,
        },
        {
          kind: 'Vá chỗ yếu để né rủi ro',
          title: 'Kiểm kho hàng ngày với mặt hàng nhóm A',
          action:
            'Tách người nhập và người kiểm; đếm cuối ngày, báo chênh lệch trên 1% ngay hôm sau.',
          impact: 'Giảm hao hụt về dưới 1,5% doanh thu',
        },
      ],
    },
    pillars: [
      {
        title: 'Xả hàng chậm và khoá hao hụt',
        summary: `Xả tồn trên 45 ngày, kiểm kho ngày cho nhóm A, tách người nhập và người kiểm. Thu về ${vnd(m.plus1)} trong 12 tháng.`,
        thesis:
          'Tiền đang nằm ở kệ và kho dưới dạng hàng chậm bán, và rò ở hao hụt. Dọn trước, vì nhập thêm hàng khi kho còn đầy chỉ làm kẹt tiền nhiều hơn.',
        offer:
          'Đợt xả có thời hạn 14 ngày cho hàng tồn trên 45 ngày, giảm theo bậc; khách mua combo hàng chậm cộng hàng nhanh để giữ biên tổng.',
        targets: 'Khách lẻ và đại lý quen mua theo đợt; kênh trực tuyến cho hàng cận hạn',
        before: 'Nhập theo cảm tính, kiểm kho cuối tháng, người nhập hàng cũng là người kiểm.',
        after:
          'Nhập theo mức tồn tối thiểu từng mặt hàng; đếm kho nhóm A cuối ngày; người kiểm độc lập với người nhập.',
        gate: 'Không nhập đơn mới của mặt hàng còn tồn trên mức tối thiểu; chênh kiểm kho trên 1% phải giải trình trong 24 giờ',
        flowHint: /kho|nhap|ton|hang/i,
        indicator: 'Số ngày tồn kho bình quân và tỷ lệ hao hụt theo ngày',
        trigger: 'Tồn trên 45 ngày vượt 12% giá trị kho, hoặc hao hụt trên 1,5% doanh thu tuần',
        response:
          'Dừng nhập mặt hàng đó; xả theo bậc trong 7 ngày; chủ doanh nghiệp duyệt mọi lần xả dưới giá vốn',
        target12m: `Thu về ${vnd(m.plus1)} và đưa hao hụt về dưới 1,5% doanh thu`,
        owner: 'ops',
      },
      {
        title: 'Tăng biên ở kênh sỉ và đại lý',
        summary: `Bảng chiết khấu theo sản lượng thật, mở sỉ cho tiệm nhỏ. Thêm ${vnd(m.plus2)} lãi gộp trong 12 tháng.`,
        thesis:
          'Kênh đại lý đang cho chiết khấu theo quan hệ, không theo sản lượng. Gắn chiết khấu vào sản lượng sẽ giữ được khách tốt và lộ ra khách chỉ ăn giá.',
        offer:
          'Chiết khấu bậc thang theo sản lượng quý; tiệm nhỏ lân cận lấy sỉ với hạn mức nhỏ, thanh toán theo tuần.',
        targets: 'Đại lý lấy đều và 20 tiệm nhỏ lân cận điểm bán',
        before: 'Mỗi đại lý một mức chiết khấu do nhân viên bán hàng tự quyết.',
        after: 'Một bảng chiết khấu theo sản lượng; ngoại lệ do chủ doanh nghiệp duyệt.',
        gate: 'Đơn có chiết khấu vượt bảng phải có chữ ký chủ doanh nghiệp mới xuất hàng',
        flowHint: /ban|dai ly|chiet khau|don hang/i,
        indicator: 'Biên gộp thực thu theo kênh và chiết khấu bình quân',
        trigger: 'Chiết khấu bình quân vượt bảng quá 1 điểm hoặc biên kênh đại lý giảm dưới 15%',
        response: 'Đóng băng ngoại lệ, họp rà lại 3 đại lý vượt khung nhiều nhất trong tuần',
        target12m: `Biên gộp thực thu từ ${pct(m.marginBefore)} lên ${pct(m.marginAfter)}`,
        owner: 'sales',
      },
      {
        title: 'Rút ngắn quay vòng hàng và công nợ',
        summary: `Rút ${m.collectDays - m.targetDays} ngày quay vòng, giải phóng ${vnd(m.plus3)} vốn lưu động.`,
        thesis:
          'Sau khi dọn kho và chuẩn hoá chiết khấu, tốc độ quay vòng quyết định tiền mặt: nhập vừa đủ, thu đại lý đúng tuần.',
        offer:
          'Đại lý thanh toán trong 7 ngày được thêm 1 điểm chiết khấu; quá 21 ngày chuyển sang lấy hàng trả tiền ngay.',
        targets: 'Đại lý và điểm bán đang trả chậm trên 21 ngày',
        before: 'Công nợ đại lý chốt cuối tháng, giao tiếp tục dù nợ cũ chưa về.',
        after:
          'Đối chiếu hàng tuần; nợ quá hạn mức thì dừng giao; nhập hàng theo số bán tuần trước.',
        gate: 'Điểm bán nợ quá 21 ngày chuyển sang lấy hàng trả tiền ngay',
        flowHint: /thu|no|thanh toan|cong no/i,
        indicator: 'Số ngày quay vòng hàng và công nợ đại lý quá hạn',
        trigger: `Quay vòng quay lại trên ${m.collectDays} ngày hai tháng liền`,
        response: 'Rà lại mức tồn tối thiểu; dừng giao cho đại lý chậm nhất; báo chủ doanh nghiệp',
        target12m: `Quay vòng từ ${m.collectDays} xuống ${m.targetDays} ngày, giải phóng ${vnd(m.plus3)}`,
        owner: 'finance',
      },
    ],
    selected: [
      {
        title: 'Xả hàng chậm và khoá hao hụt',
        margin: `+${p1(m.leakPct * 85)} điểm biên gộp`,
        readiness: 'Dùng đội hiện có: thủ kho và quản lý cửa hàng',
        verdict: 'Giữ lại: biến hàng nằm kho thành tiền mặt trong vài tuần, vốn mồi nhỏ.',
      },
      {
        title: 'Tăng biên ở kênh sỉ và đại lý',
        margin: `+${p1(m.upliftPct * 100)} điểm biên gộp`,
        readiness: 'Cần nhân viên bán hàng làm quen bảng chiết khấu mới, 2 tuần',
        verdict: 'Giữ lại: dùng mạng đại lý có sẵn, không cần mở thêm điểm.',
      },
      {
        title: 'Rút ngắn quay vòng hàng và công nợ',
        margin: `+${p1((m.release / m.revenue) * 100)} điểm hiệu quả vốn`,
        readiness: 'Cần kế toán và kho phối hợp đối chiếu hàng tuần',
        verdict: 'Giữ lại: giải phóng tiền mặt mà không cần bán thêm.',
      },
    ],
    eliminated: [
      {
        title: 'Mở thêm cửa hàng ở khu vực mới',
        margin: 'Biên ròng 1,8% sau tiền thuê và nhân sự',
        readiness: 'Chưa sẵn sàng: chưa có người quản lý đủ sức tách ra',
        verdict:
          'Loại: vốn mặt bằng vượt trần chịu lỗ, hoà vốn cửa hàng mới kéo dài trên 12 tháng.',
      },
      {
        title: 'Khuyến mãi sâu để kéo lượt khách',
        margin: 'Biên gộp giảm dưới 18% trong đợt chạy',
        readiness: 'Không thể kéo dài: chuỗi lớn khuyến mãi sâu hơn',
        verdict: 'Loại: kéo được khách một đợt nhưng khách không ở lại, biên mất vĩnh viễn.',
      },
      {
        title: 'Nhập số lượng lớn để lấy giá vốn thấp',
        margin: 'Giá vốn giảm 3% nhưng tồn tăng gấp đôi',
        readiness: 'Chưa sẵn sàng: kho đã đầy và hàng chậm chưa xả',
        verdict:
          'Loại: tiền nằm kho nhiều tháng, hàng cận hạn tăng, tiền mặt thủng đáy khi bão kép.',
      },
    ],
    traps: [
      {
        why: 'Cửa hàng mới nghe như doanh thu tăng ngay, lại gần khu dân cư đang lên.',
        flaw: `Vốn mặt bằng, đồ nghề và nhân sự vượt trần chịu lỗ ${vnd(m.ceiling)}. Cửa hàng mới thường lỗ 9 đến 14 tháng, trong khi các điểm cũ còn tồn và hao hụt chưa khoá.`,
        revisit: 'Xem lại khi hao hụt dưới 1,5% và tồn kho quay dưới 30 ngày liền 3 tháng.',
      },
      {
        why: 'Khuyến mãi sâu kéo đông khách ngay trong tuần đầu, báo cáo doanh thu đẹp.',
        flaw: `Biên gộp ${pct(m.grossMargin * 100)} không chịu nổi giảm 10 điểm. Chuỗi lớn khuyến mãi lâu hơn, khách chỉ đến khi có giảm giá và bỏ đi ngay sau đó.`,
        revisit:
          'Xem lại khi có chương trình tích điểm giữ khách và tỷ lệ khách quay lại trên 40%.',
      },
      {
        why: 'Nhập số lượng lớn có giá vốn thấp hơn, tưởng như tăng biên.',
        flaw: `Tiền mặt ${vnd(m.cash)} bị khoá vào kho. Khi doanh thu giảm 30%, hàng bán chậm lại và hàng cận hạn phải xả dưới giá vốn.`,
        revisit:
          'Xem lại khi tồn kho quay dưới 25 ngày và quỹ tiền mặt vượt 4 tháng chi phí cố định.',
      },
    ],
    risks: [
      {
        risk: 'Khuyến mãi của chuỗi lớn kéo lượt khách giảm',
        probability: 'Cao',
        impact: `Mất đến ${vnd(m.revenue * 0.06)} doanh thu mỗi năm`,
        signal: 'Lượt khách tuần giảm hơn 10% trong hai tuần liền',
        script:
          'Tập trung mặt hàng đặc trưng và combo; không phản ứng bằng giảm giá toàn bộ; báo chủ doanh nghiệp trong ngày.',
        owner: 'sales',
      },
      {
        risk: 'Xả hàng chậm làm mất khách quen vì hàng đổi liên tục',
        probability: 'Trung bình',
        impact: 'Giảm lượt khách quay lại 3 đến 5%',
        signal: 'Tỷ lệ khách quay lại giảm dưới mức tháng trước 3 điểm',
        script: 'Chỉ xả hàng cận hạn theo đợt có thông báo; giữ nguyên mặt hàng nhóm A.',
        owner: 'ops',
      },
      {
        risk: 'Hao hụt thật cao hơn ước tính',
        probability: 'Trung bình',
        impact: `Thêm ${vnd(m.revenue * 0.01)} thất thoát mỗi năm`,
        signal: 'Chênh kiểm kho cuối ngày vượt 2% ba ngày liền',
        script:
          'Đổi người kiểm giữa các điểm; camera và đối chiếu số bán trong 72 giờ; báo chủ doanh nghiệp.',
        owner: 'ops',
      },
      {
        risk: 'Đại lý phản ứng khi áp bảng chiết khấu mới',
        probability: 'Cao',
        impact: 'Mất 1 đến 2 đại lý nhỏ',
        signal: 'Đơn đại lý giảm hơn 25% trong tháng đầu áp dụng',
        script:
          'Giải thích bằng ví dụ số; giữ mức cũ 1 quý cho đại lý lớn đổi lấy cam kết sản lượng.',
        owner: 'sales',
      },
      {
        risk: 'Thu hồi tiền chậm làm thiếu vốn mồi chặng 2',
        probability: 'Thấp',
        impact: `Chậm giải ngân ${vnd(m.tranches[1])}`,
        signal: 'Cuối tháng 2 thu hồi dưới 60% mục tiêu chặng 1',
        script:
          'Giữ chặng 2 ở một nửa, tập trung xả hàng và thu nợ đại lý lớn nhất; họp quyết dừng hay tiếp.',
        owner: 'finance',
      },
    ],
    incentives: [
      {
        role: 'sales',
        oldFormula: 'Hoa hồng tính trên doanh thu bán ra',
        perverse: 'Cho chiết khấu sâu để đạt chỉ tiêu, đẩy hàng về đại lý không có khả năng bán',
        newFormula: 'Hoa hồng tính trên lãi gộp thực thu sau chiết khấu, trả khi tiền về',
        guardrail:
          'Chiết khấu vượt bảng cần chủ doanh nghiệp duyệt; đại lý nợ quá hạn không tính hoa hồng',
      },
      {
        role: 'ops',
        oldFormula: 'Thưởng theo doanh số cửa hàng',
        perverse: 'Nhập quá nhiều để không hụt hàng, giấu hao hụt để khỏi bị trừ',
        newFormula: 'Thưởng theo doanh số trừ hao hụt và hàng huỷ vượt định mức',
        guardrail:
          'Người kiểm kho độc lập với người nhập; chênh lệch được báo cáo cho chủ doanh nghiệp',
      },
      {
        role: 'finance',
        oldFormula: 'Lương cố định không gắn dòng tiền',
        perverse: 'Chốt công nợ cuối tháng mới biết, không ai nhắc đại lý',
        newFormula: 'Thưởng theo mức giảm số ngày quay vòng và nợ quá hạn',
        guardrail: 'Mọi gia hạn nợ bằng văn bản có chủ doanh nghiệp duyệt',
      },
    ],
    marketScope: [
      'Khách lẻ và đại lý trong thành phố và các tỉnh liền kề trong bán kính vận chuyển 1 ngày',
      'Khách mua các mặt hàng nhóm A và đại lý lấy sỉ định kỳ trong khu vực phục vụ',
      'Khách lẻ quay lại và đại lý đang mua đều, cộng tiệm nhỏ lân cận điểm bán',
    ],
    inventoryItem: 'Số ngày tồn kho bình quân',
    capacityItem: 'Giá trị hàng cận hạn phải xả (triệu đồng/tháng)',
  };
}

function services(m: DossierModel): SectorCopy {
  const unit = lower(m.sectorLabel);
  return {
    defaultLabel: 'Dịch vụ doanh nghiệp',
    situationNoun: `${unit} sống bằng giờ công, tiến độ và nghiệm thu`,
    segments: [
      {
        segment: 'Khách hợp đồng dịch vụ định kỳ',
        share: 41,
        net: 14.5,
        payDays: 38,
        posture: 'Giữ chặt và mở rộng: hợp đồng khung có doanh thu đều và biên cao nhất',
        tone: 'good',
      },
      {
        segment: 'Dự án lẻ theo yêu cầu',
        share: 27,
        net: 6.8,
        payDays: 52,
        posture: 'Chọn lọc: chỉ nhận khi có tạm ứng và mốc nghiệm thu từng giai đoạn',
        tone: 'warn',
      },
      {
        segment: 'Khách khung giá thấp, hay phát sinh',
        share: 19,
        net: 1.5,
        payDays: 45,
        posture: 'Giảm dần: phát sinh phải có phụ lục ký trước khi làm',
        tone: 'warn',
      },
      {
        segment: 'Khách chờ nghiệm thu, công nợ đọng',
        share: 13,
        net: -1.4,
        payDays: 85,
        posture: 'Dừng giờ công mới cho đến khi nghiệm thu giai đoạn cũ; đòi tiền theo mốc',
        tone: 'bad',
      },
    ],
    competitors: [
      {
        name: 'Công ty dịch vụ lớn có thương hiệu',
        price: 'Giá cao hơn 10 đến 15% nhưng có thương hiệu và hồ sơ năng lực',
        delivery: 'Quy trình chuẩn, nhân sự đông, đúng hẹn ở dự án lớn',
        credit: 'Thu tạm ứng 30 đến 50%, ít chịu nợ',
        weak: 'Chậm và đắt với khách vừa và nhỏ, ít linh hoạt phát sinh',
        counter:
          'Nhấn mạnh phản hồi trong 24 giờ và giá minh bạch theo mốc, không lệ thuộc thương hiệu',
      },
      {
        name: 'Nhóm làm tự do và công ty nhỏ',
        price: 'Chào thấp hơn 15 đến 20%, hay bỏ qua bảo hành',
        delivery: 'Giao trễ, phụ thuộc một vài người chủ chốt',
        credit: 'Nhận làm trước, thu sau, thường không có hợp đồng chặt',
        weak: 'Không bảo đảm liên tục, chất lượng không đều, rủi ro với khách lớn',
        counter:
          'Bán hợp đồng bảo trì và cam kết thời gian xử lý; chuyển khách lớn sang gói dài hạn',
      },
      {
        name: 'Đội nội bộ của khách tự làm',
        price: 'Không tính phí trực tiếp nhưng tốn giờ công nội bộ',
        delivery: 'Ưu tiên thấp so với việc chính của khách',
        credit: 'Không áp dụng',
        weak: 'Thiếu chuyên môn sâu, khó mở rộng khi nhu cầu tăng',
        counter: 'Chào gói bổ trợ cho đội nội bộ, tính theo kết quả thay vì giờ công',
      },
    ],
    leakRoots: [
      {
        title: 'Hiệu suất nhân sự thấp và thời gian chờ việc',
        share: 38,
        rootCause:
          'Phân việc theo thói quen, không đo giờ có thể bán được trên mỗi người. Nhiều giờ chờ khách phản hồi hoặc chờ vật tư mà không ai ghi lại.',
        fix: 'Đo giờ bán được theo người, lịch việc hàng tuần, gom việc chờ (Mũi nhọn 01 và 03)',
      },
      {
        title: 'Trượt tiến độ và chi phí đền bù',
        share: 32,
        rootCause:
          'Hợp đồng ghi mốc nhưng người bán không thông báo người làm, nên mốc trượt mới biết. Phát sinh làm ngoài hợp đồng không được tính phí.',
        fix: 'Phụ lục phát sinh ký trước khi làm, họp mốc hàng tuần (Mũi nhọn 02)',
      },
      {
        title: 'Công nợ đọng ở nghiệm thu',
        share: 30,
        rootCause:
          'Giao xong chưa nghiệm thu thì chưa xuất hoá đơn; không ai theo dõi biên bản. Khách kéo nghiệm thu để kéo thanh toán.',
        fix: 'Mốc nghiệm thu có hạn, xuất hoá đơn theo mốc, theo dõi biên bản hàng tuần (Mũi nhọn 03)',
      },
    ],
    swot: {
      strengths: [
        {
          title: 'Hợp đồng định kỳ biên cao',
          evidence: `Nhóm này chiếm 41% doanh thu, biên ròng 14,5%: mang về ${vnd(m.revenue * 0.41 * 0.145)} mỗi năm.`,
        },
        {
          title: 'Phản hồi nhanh với khách vừa và nhỏ',
          evidence: 'Quy mô gọn nên ra quyết định trong ngày, điều mà công ty lớn khó làm.',
        },
      ],
      weaknesses: [
        {
          title: 'Công nợ đọng ở nghiệm thu',
          evidence: `Thu tiền bình quân ${m.collectDays} ngày, khoảng ${vnd((m.revenue / 365) * m.collectDays)} đang nằm ở chờ nghiệm thu.`,
        },
        {
          title: 'Giờ công bán được còn thấp',
          evidence: `Chi phí cố định ${vnd(m.fixedMonthly)} mỗi tháng, hoà vốn ở doanh thu ${vnd(m.fixedMonthly / m.grossMargin)} mỗi tháng.`,
        },
      ],
      opportunities: [
        {
          title: 'Chuyển dự án lẻ thành hợp đồng bảo trì',
          evidence: 'Mỗi dự án xong có thể bán gói bảo trì định kỳ, doanh thu đều và biên cao.',
        },
        {
          title: 'Khách vừa và nhỏ cần nhà cung cấp tin cậy',
          evidence: 'Công ty lớn đắt, nhóm tự do không bảo đảm: có chỗ trống ở giữa.',
        },
      ],
      threats: [
        {
          title: 'Khách kéo nghiệm thu để giữ tiền',
          evidence: 'Mỗi tháng kéo thêm là vốn lưu động mất thêm khoảng 1/12 doanh thu của dự án.',
        },
        {
          title: 'Mất người chủ chốt',
          evidence: 'Một vài người nắm quan hệ khách; nghỉ việc kéo theo khách.',
        },
      ],
      moves: [
        {
          kind: 'Dùng mạnh để tấn công',
          title: 'Biến dự án xong thành hợp đồng bảo trì',
          action: 'Mỗi dự án bàn giao đều chào gói bảo trì 12 tháng với giá cố định theo tháng.',
          impact: `Thêm ${vnd(m.uplift)} lãi gộp khi ổn định`,
        },
        {
          kind: 'Dùng mạnh để chặn đòn',
          title: 'Cam kết phản hồi 24 giờ',
          action: 'Ghi cam kết thời gian xử lý vào hợp đồng và đo công khai hàng tuần.',
          impact: 'Giữ khách trước công ty lớn và nhóm tự do',
        },
        {
          kind: 'Vá chỗ yếu để nắm cơ hội',
          title: 'Hoá đơn theo mốc thay vì cuối dự án',
          action: 'Chia hợp đồng thành 3 mốc, xuất hoá đơn ngay khi nghiệm thu từng mốc.',
          impact: `Thu về ${vnd(m.plus1)} trong 12 tháng`,
        },
        {
          kind: 'Vá chỗ yếu để né rủi ro',
          title: 'Ghi lại quan hệ khách vào hệ thống chung',
          action: 'Mỗi khách có hai người phụ trách; thông tin hợp đồng lưu tập trung.',
          impact: 'Không phụ thuộc một người',
        },
      ],
    },
    pillars: [
      {
        title: 'Chặn rò giờ công và đòi tiền theo mốc',
        summary: `Đo giờ bán được theo người, hoá đơn theo mốc, phát sinh ký trước khi làm. Thu về ${vnd(m.plus1)} trong 12 tháng.`,
        thesis:
          'Tiền rò ở giờ chờ việc, phát sinh làm không tính phí và nghiệm thu bị kéo. Vá cả ba trước khi nhận thêm dự án.',
        offer:
          'Hợp đồng chia mốc với tạm ứng 30%; phát sinh có phụ lục và đơn giá niêm yết; hoá đơn xuất ngay khi nghiệm thu từng mốc.',
        targets: 'Mọi hợp đồng đang chạy và dự án mới ký trong 8 tuần đầu',
        before: 'Hoá đơn xuất cuối dự án, phát sinh làm theo lời hứa miệng, giờ công không đo.',
        after: 'Hoá đơn theo mốc; phát sinh có phụ lục ký trước; giờ công ghi theo ngày.',
        gate: 'Không bắt đầu giờ công phát sinh khi chưa có phụ lục ký; không mở mốc mới khi mốc cũ chưa nghiệm thu',
        flowHint: /nghiem thu|hoa don|thu|no|thanh toan/i,
        indicator: 'Số mốc đã nghiệm thu chưa xuất hoá đơn và giờ phát sinh chưa có phụ lục',
        trigger:
          'Có mốc nghiệm thu quá 10 ngày chưa xuất hoá đơn, hoặc giờ phát sinh không có phụ lục',
        response:
          'Dừng giờ công mới của hợp đồng đó; trưởng dự án gọi khách trong 24 giờ; báo chủ doanh nghiệp',
        target12m: `Thu về ${vnd(m.plus1)} và không còn giờ phát sinh làm không thu`,
        owner: 'finance',
      },
      {
        title: 'Tăng biên bằng hợp đồng định kỳ',
        summary: `Chào gói bảo trì sau mỗi dự án, bỏ dần khung giá thấp. Thêm ${vnd(m.plus2)} lãi gộp trong 12 tháng.`,
        thesis:
          'Hợp đồng định kỳ có biên cao và doanh thu đều, nhưng đang chỉ chiếm 41%. Mỗi dự án xong là một cơ hội bán gói bảo trì.',
        offer:
          'Gói bảo trì 12 tháng giá cố định theo tháng, cam kết thời gian xử lý; khách khung giá thấp được đề nghị lên gói có phụ phí phát sinh.',
        targets: 'Khách vừa hoàn tất dự án và khách khung giá thấp hay phát sinh',
        before: 'Bàn giao xong là hết quan hệ; khách phát sinh được xử lý theo thiện chí.',
        after: 'Bàn giao kèm đề nghị gói bảo trì; phát sinh tính theo đơn giá niêm yết.',
        gate: 'Dự án chỉ được đóng khi đã chào gói bảo trì và ghi kết quả vào hồ sơ khách',
        flowHint: /ban hang|bao gia|hop dong|chot/i,
        indicator: 'Tỷ lệ khách chuyển sang gói định kỳ và biên theo nhóm khách',
        trigger: 'Dưới 25% dự án xong chuyển sang bảo trì sau 3 tháng',
        response:
          'Rà lại nội dung gói với 5 khách đã từ chối; điều chỉnh giá hoặc phạm vi trong 2 tuần',
        target12m: `Biên gộp thực thu từ ${pct(m.marginBefore)} lên ${pct(m.marginAfter)}`,
        owner: 'sales',
      },
      {
        title: 'Rút nghiệm thu và quay vòng công nợ',
        summary: `Rút ${m.collectDays - m.targetDays} ngày thu tiền, giải phóng ${vnd(m.plus3)} vốn lưu động.`,
        thesis:
          'Sau khi vá giờ công và chốt hoá đơn theo mốc, phần còn lại là tốc độ nghiệm thu và theo dõi biên bản.',
        offer:
          'Mốc nghiệm thu có hạn 7 ngày; quá hạn tính là chấp nhận ngầm theo điều khoản hợp đồng.',
        targets: 'Khách đang chờ nghiệm thu quá 15 ngày',
        before: 'Biên bản nằm ở người làm, kế toán không biết mốc đã xong.',
        after: 'Biên bản gửi đồng thời cho kế toán; kế toán nhắc khách trước hạn 3 ngày.',
        gate: 'Dự án mới của khách còn nợ nghiệm thu quá 15 ngày phải có chữ ký chủ doanh nghiệp',
        flowHint: /nghiem thu|giao|ban giao|thu/i,
        indicator: 'Số ngày từ bàn giao đến nghiệm thu và số ngày thu tiền',
        trigger: `Số ngày thu tiền quay lại trên ${m.collectDays} ngày hai tháng liền`,
        response:
          'Dừng nhận việc mới của khách chậm nhất; leo thang lên chủ doanh nghiệp ký nhắc nợ',
        target12m: `Thu tiền từ ${m.collectDays} xuống ${m.targetDays} ngày, giải phóng ${vnd(m.plus3)}`,
        owner: 'ops',
      },
    ],
    selected: [
      {
        title: 'Chặn rò giờ công và đòi tiền theo mốc',
        margin: `+${p1(m.leakPct * 85)} điểm biên gộp`,
        readiness: 'Dùng đội hiện có: trưởng dự án và kế toán công nợ',
        verdict: 'Giữ lại: tiền về nhanh, không cần thuê thêm người.',
      },
      {
        title: 'Tăng biên bằng hợp đồng định kỳ',
        margin: `+${p1(m.upliftPct * 100)} điểm biên gộp`,
        readiness: 'Cần kinh doanh học cách bán gói bảo trì, 2 tuần',
        verdict: 'Giữ lại: bán thêm cho khách đã có, chi phí bán hàng rất thấp.',
      },
      {
        title: 'Rút nghiệm thu và quay vòng công nợ',
        margin: `+${p1((m.release / m.revenue) * 100)} điểm hiệu quả vốn`,
        readiness: 'Cần người làm và kế toán chia sẻ biên bản, có sẵn công cụ',
        verdict: 'Giữ lại: giải phóng tiền mặt không cần bán thêm.',
      },
    ],
    eliminated: [
      {
        title: 'Thuê thêm đội nhân sự để nhận hợp đồng lớn',
        margin: 'Biên ròng 2,4% trong năm đầu',
        readiness: 'Chưa sẵn sàng: chưa có hợp đồng bảo đảm để nuôi đội mới',
        verdict:
          'Loại: chi phí cố định tăng ngay, doanh thu chưa chắc, thủng đáy khi hợp đồng trượt.',
      },
      {
        title: 'Đấu thầu giá thấp để giữ khách mới',
        margin: 'Biên gộp dưới 20%',
        readiness: 'Không thể: nhóm tự do còn chào thấp hơn',
        verdict:
          'Loại: thắng thầu bằng giá thấp là thắng bằng khoản lỗ, lại kéo giá cả nhóm khách cũ.',
      },
      {
        title: 'Tự xây phần mềm hoặc giải pháp riêng',
        margin: 'Hoà vốn sau 30 tháng',
        readiness: 'Chưa sẵn sàng: thiếu đội kỹ thuật chuyên trách',
        verdict: 'Loại: vốn lớn, thời gian dài, tiền mặt không đủ qua bão kép.',
      },
    ],
    traps: [
      {
        why: 'Hợp đồng lớn trước mắt, nhận được thì doanh thu tăng ngay.',
        flaw: `Thuê thêm đội làm chi phí cố định tăng. Vượt trần chịu lỗ ${vnd(m.ceiling)} nếu hợp đồng chậm 3 tháng, trong khi chi phí cố định hiện đã ${vnd(m.fixedMonthly)} mỗi tháng.`,
        revisit:
          'Xem lại khi hợp đồng bảo đảm sản lượng 12 tháng và quỹ tiền mặt đủ 4 tháng chi phí cố định.',
      },
      {
        why: 'Giá thấp thắng thầu, thêm khách có tên tuổi vào danh sách.',
        flaw: `Biên gộp ${pct(m.grossMargin * 100)} nhưng giảm 8% giá là mất gần 1/4 lãi gộp. Giá thấp còn thu hút khách hay đòi thêm phát sinh.`,
        revisit:
          'Xem lại khi có gói sản phẩm hoá giảm chi phí giao và khách chấp nhận đơn giá niêm yết.',
      },
      {
        why: 'Có sản phẩm riêng thì doanh thu đều và không lệ thuộc giờ công.',
        flaw: 'Vốn phát triển và duy trì đội kỹ thuật vượt xa tiền mặt hiện có; thời gian hoàn vốn trên 30 tháng, trong khi tiêu chí là dưới 12 tháng.',
        revisit:
          'Xem lại khi hợp đồng bảo trì chiếm trên 50% doanh thu và có khách trả tiền trước cho sản phẩm.',
      },
    ],
    risks: [
      {
        risk: 'Khách kéo nghiệm thu dài hơn kế hoạch',
        probability: 'Cao',
        impact: `Chậm thu ${vnd(m.revenue * 0.05)} vốn lưu động`,
        signal: 'Biên bản nghiệm thu quá 15 ngày chưa ký',
        script:
          'Trưởng dự án gọi khách; hợp đồng có điều khoản chấp nhận ngầm sau 7 ngày; chủ doanh nghiệp ký thư nhắc.',
        owner: 'finance',
      },
      {
        risk: 'Mất người chủ chốt kéo theo khách',
        probability: 'Trung bình',
        impact: `Mất đến ${vnd(m.revenue * 0.08)} doanh thu`,
        signal: 'Người chủ chốt giảm tương tác hoặc nhận lời mời bên ngoài',
        script:
          'Mỗi khách lớn có hai người phụ trách; thưởng giữ chân theo mốc 12 tháng; ghi tài liệu bàn giao.',
        owner: 'boss',
      },
      {
        risk: 'Khách không nhận gói bảo trì',
        probability: 'Trung bình',
        impact: `Mất ${vnd(m.uplift * 0.5)} lãi gộp dự kiến`,
        signal: 'Dưới 25% khách đồng ý sau 3 tháng',
        script: 'Hỏi lý do khách từ chối, điều chỉnh phạm vi và giá, thử gói ba tháng.',
        owner: 'sales',
      },
      {
        risk: 'Đội phản ứng vì phải ghi giờ công hàng ngày',
        probability: 'Cao',
        impact: 'Giảm năng suất 1 đến 2 tháng đầu',
        signal: 'Dưới 80% người nộp giờ công đúng hạn',
        script:
          'Giữ công cụ đơn giản, ghi trong 5 phút cuối ngày; giải thích mục đích là bảo vệ người làm không bị ép phát sinh.',
        owner: 'ops',
      },
      {
        risk: 'Thu hồi chậm làm thiếu vốn chặng 2',
        probability: 'Thấp',
        impact: `Chậm giải ngân ${vnd(m.tranches[1])}`,
        signal: 'Cuối tháng 2 thu hồi dưới 60% mục tiêu chặng 1',
        script:
          'Giữ chặng 2 ở một nửa; tập trung đòi 3 khách nợ lớn nhất; họp quyết dừng hay tiếp.',
        owner: 'finance',
      },
    ],
    incentives: [
      {
        role: 'sales',
        oldFormula: 'Hoa hồng tính trên giá trị hợp đồng ký',
        perverse: 'Ký giá thấp và hứa phát sinh miễn phí để chốt nhanh',
        newFormula: 'Hoa hồng tính trên lãi gộp thực thu và trả theo mốc đã nghiệm thu',
        guardrail:
          'Hợp đồng dưới biên tối thiểu cần chủ doanh nghiệp duyệt; phát sinh không phụ lục không tính',
      },
      {
        role: 'ops',
        oldFormula: 'Thưởng theo số dự án hoàn thành',
        perverse: 'Đóng dự án khi chưa nghiệm thu để lấy thưởng',
        newFormula: 'Thưởng theo dự án đã nghiệm thu đúng hạn và giờ công bán được',
        guardrail: 'Dự án chưa có biên bản nghiệm thu không tính vào thưởng',
      },
      {
        role: 'finance',
        oldFormula: 'Lương cố định',
        perverse: 'Biết nợ đọng nhưng không có quyền dừng giờ công',
        newFormula: 'Thưởng theo mức giảm ngày thu tiền và nợ quá hạn',
        guardrail:
          'Được quyền đề nghị dừng giờ công mới của khách quá hạn, chủ doanh nghiệp quyết trong 48 giờ',
      },
    ],
    marketScope: [
      'Doanh nghiệp vừa và nhỏ cần dịch vụ này trong khu vực phục vụ',
      'Khách có hợp đồng bảo trì hoặc nhu cầu lặp lại hàng năm',
      'Khách đã hoàn tất dự án và khách hợp đồng định kỳ đang gia hạn',
    ],
    inventoryItem: 'Số ngày từ bàn giao đến nghiệm thu',
    capacityItem: 'Giờ chờ việc chưa bán được (giờ/tuần)',
  };
}

export function sectorCopy(m: DossierModel): SectorCopy {
  switch (m.industry) {
    case 'retail_fnb':
      return retail(m);
    case 'services':
      return services(m);
    default:
      return manufacturing(m);
  }
}

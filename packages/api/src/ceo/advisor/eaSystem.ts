import { foldVietnamese } from 'librechat-data-provider';
import type {
  CeoCompany,
  CeoEaSystem,
  CeoIndustry,
  CeoPlanContent,
  CeoEaCapability,
  CeoEaPrinciple,
  CeoEaRoadmapMove,
  CeoEaDecisionRecord,
} from 'librechat-data-provider';
import { formatMoney as vnd } from './numbers';

type Domain = CeoEaCapability['domain'];
type Nature = CeoEaCapability['nature'];
type Health = CeoEaCapability['health'];

/** [domain, name, nature, health, current tools, target standard, share of revenue (leak < 0, gain > 0), flow keyword] */
type CapSeed = [Domain, string, Nature, Health, string[], string, number, RegExp];

interface Vocab {
  /** The one shared ledger the sector settles on. */
  ledger: string;
  /** What "a unit of work" is called (đơn hàng, ca bán, hợp đồng). */
  unit: string;
  gate: string;
  priority: CeoEaSystem['optimizationPriority'];
  caps: CapSeed[];
  adrs: AdrSeed[];
}

interface AdrBranch {
  title: string;
  /** Upfront cost as a share of revenue. */
  upfront: number;
  /** Monthly cost as a share of revenue. */
  monthly: number;
  /** Share of the do-nothing loss this option recovers. */
  recovers: number;
  wins: string;
  givesUp: string;
}

interface AdrSeed {
  title: string;
  sentence: string;
  urgency: CeoEaDecisionRecord['urgency'];
  criteria: string[];
  /** Annual loss of doing nothing, as a share of revenue. */
  loss: number;
  nothing: string;
  nothingRisk: string;
  a: AdrBranch;
  b: AdrBranch;
  topRisk: string;
  mitigation: string;
  owner: string;
  revisit: string;
  ceo: string;
  finance: string;
  ops: string;
}

const VOCAB: Record<CeoIndustry, Vocab> = {
  manufacturing: {
    ledger: 'sổ đơn hàng và cọc',
    unit: 'đơn hàng',
    gate: 'duyệt giá và cọc trước khi xuống xưởng',
    priority: 'unit_cost',
    caps: [
      [
        'sales',
        'Chốt giá và thu cọc đơn hàng',
        'commodity',
        'leaking',
        ['Bảng giá Excel rời', 'Chốt miệng qua Zalo'],
        '1 sổ đơn hàng và cọc chuẩn',
        -0.012,
        /don-hang|ban|bao-gia|thu-tien/,
      ],
      [
        'ops',
        'Quy cách và tay nghề sản phẩm riêng',
        'differentiating',
        'healthy',
        ['Mẫu chuẩn trong đầu thợ cả'],
        'Hồ sơ quy cách có ảnh và dung sai cho từng mã',
        0.01,
        /lap-lich|xuong|san-xuat/,
      ],
      [
        'ops',
        'Xếp lịch chạy xưởng cho đơn gấp',
        'differentiating',
        'friction',
        ['Bảng trắng ở xưởng', 'Gọi điện giữa các tổ'],
        '1 lịch xưởng chung, đơn gấp phải qua người duyệt',
        -0.006,
        /lich|xuong/,
      ],
      [
        'supply',
        'Mua vật tư và so giá nhà cung cấp',
        'commodity',
        'leaking',
        ['Báo giá qua Zalo', 'File giá cũ của kế toán'],
        '1 bảng giá vật tư cập nhật hàng tháng',
        -0.01,
        /mua|vat-tu|nhap/,
      ],
      [
        'supply',
        'Kho vật tư và hao hụt',
        'commodity',
        'friction',
        ['Sổ kho giấy', 'Excel kiểm kho cuối tháng'],
        '1 sổ kho nhập xuất theo ngày',
        -0.007,
        /kho/,
      ],
      [
        'finance',
        'Thu công nợ khách',
        'commodity',
        'leaking',
        ['Sổ công nợ Excel của kế toán', 'Nhắc nợ bằng tin nhắn lẻ'],
        '1 bảng công nợ có hạn và người nhắc rõ tên',
        -0.014,
        /cong-no|thu-tien|tien/,
      ],
      [
        'finance',
        'Đối chiếu lương và chi phí xưởng',
        'commodity',
        'friction',
        ['Bảng chấm công giấy', 'Excel lương'],
        '1 bảng công và lương khóa sổ cuối tuần',
        -0.004,
        /luong|chi-phi/,
      ],
      [
        'people',
        'Tổ trưởng kế cận cho thợ cả',
        'differentiating',
        'friction',
        ['Truyền nghề miệng'],
        'Mỗi công đoạn có 2 người làm được',
        -0.005,
        /xuong|lap-lich/,
      ],
    ],
    adrs: [
      {
        title: 'Gộp bảng giá và cọc về 1 sổ đơn hàng',
        sentence:
          'Chọn cách chốt giá và thu cọc để đơn không xuống xưởng khi chưa có cọc và giá đã duyệt.',
        urgency: 'now',
        criteria: ['Giữ được tiền mặt', 'Làm xong trong 30 ngày', 'Người bán không bị chậm đơn'],
        loss: 0.012,
        nothing: 'Giữ bảng giá Excel rời và chốt miệng; đơn nào gấp thì cứ làm trước.',
        nothingRisk: 'Mỗi tháng vẫn có đơn bán dưới giá hoặc làm xong rồi mới đòi cọc.',
        a: {
          title: 'Sổ đơn hàng chung dùng ngay (làn duyệt nhanh 24 giờ)',
          upfront: 0.0015,
          monthly: 0.0004,
          recovers: 0.7,
          wins: 'Chạy trong 2 tuần, ai cũng biết đơn nào đã cọc và đã duyệt giá.',
          givesUp: 'Người bán mất quyền tự giảm giá ngoài biên cho phép.',
        },
        b: {
          title: 'Phần mềm quản lý đơn hàng đầy đủ',
          upfront: 0.009,
          monthly: 0.0012,
          recovers: 0.9,
          wins: 'Nối được kho, lịch xưởng và công nợ trong một chỗ.',
          givesUp: 'Mất 3-4 tháng triển khai và phải nhập lại dữ liệu cũ.',
        },
        topRisk: 'Người bán quay lại chốt miệng khi khách giục.',
        mitigation: 'Đơn không có mã trong sổ thì xưởng không nhận lệnh.',
        owner: 'Chủ doanh nghiệp',
        revisit: 'Xét lại khi số đơn mỗi tháng gấp đôi hoặc sổ chung quá 3 lần/tuần bị sửa muộn.',
        ceo: 'Khoản rò này nằm ngay đầu dòng tiền; sửa trước, mua công cụ sau.',
        finance: 'Chi phí nhỏ, hoàn vốn nhanh; cọc về đúng hạn làm tiền mặt dày thêm ngay.',
        ops: 'Xưởng chỉ chạy đơn có mã và có cọc, bớt cảnh làm gấp rồi sửa lại.',
      },
      {
        title: 'Cách mua vật tư: 1 bảng giá hay đấu giá từng đợt',
        sentence: 'Chọn cách mua vật tư để giá không lệch giữa các lần nhập.',
        urgency: 'next',
        criteria: ['Giá mua thấp hơn', 'Không đứt vật tư', 'Ít việc giấy tờ'],
        loss: 0.01,
        nothing: 'Cứ mua theo báo giá Zalo của ai gọi trước.',
        nothingRisk: 'Cùng một vật tư mua lệch giá giữa các đợt và không ai thấy.',
        a: {
          title: 'Bảng giá vật tư chung, so 3 nhà cung cấp mỗi tháng',
          upfront: 0.0008,
          monthly: 0.0002,
          recovers: 0.6,
          wins: 'Có giá chuẩn để so sánh, làm được ngay bằng sổ hiện có.',
          givesUp: 'Mua gấp ngoài bảng giá phải xin duyệt.',
        },
        b: {
          title: 'Hợp đồng khung 6-12 tháng với 1-2 nhà cung cấp chính',
          upfront: 0.003,
          monthly: 0.0003,
          recovers: 0.85,
          wins: 'Giá ổn định và được ưu tiên giao khi khan hàng.',
          givesUp: 'Bị buộc vào nhà cung cấp, khó đổi khi họ giao chậm.',
        },
        topRisk: 'Nhà cung cấp chính tăng giá hoặc giao chậm.',
        mitigation: 'Giữ ít nhất 1 nhà cung cấp dự phòng cho vật tư chính.',
        owner: 'Trưởng kho hoặc phụ trách mua',
        revisit: 'Xét lại khi giá vật tư chính đổi hơn 8% trong một quý.',
        ceo: 'Vật tư là khoản chi lớn nhất; chuẩn hóa giá trước khi ký dài hạn.',
        finance: 'Hợp đồng khung khóa giá nhưng khóa luôn tiền; chỉ ký khi tiền mặt đủ 3 tháng.',
        ops: 'Bảng giá chung giúp kho biết khi nào mua là hợp lý.',
      },
      {
        title: 'Cách thu công nợ: người nhắc cố định hay khóa giao hàng',
        sentence: 'Chọn cách thu công nợ quá hạn mà không làm mất khách tốt.',
        urgency: 'now',
        criteria: ['Thu về nhanh', 'Giữ khách tốt', 'Không tốn thêm người'],
        loss: 0.014,
        nothing: 'Ai nhớ thì nhắc, khách trả khi nào thì thu khi đó.',
        nothingRisk: 'Nợ quá hạn dồn lại và đúng lúc cần tiền thì không thu kịp.',
        a: {
          title: 'Mỗi khoản nợ có người nhắc và ngày nhắc (làn chuẩn 3 ngày)',
          upfront: 0.0004,
          monthly: 0.0002,
          recovers: 0.65,
          wins: 'Làm được ngay bằng bảng công nợ hiện có, rất ít chi phí.',
          givesUp: 'Kế toán phải nhắc đều đặn mỗi tuần.',
        },
        b: {
          title: 'Khóa giao đơn mới khi khách còn nợ quá hạn',
          upfront: 0.0006,
          monthly: 0.0001,
          recovers: 0.85,
          wins: 'Thu nhanh nhất vì khách phải trả mới nhận hàng.',
          givesUp: 'Có thể mất 1-2 khách lớn thích trả chậm.',
        },
        topRisk: 'Khách lớn giận vì bị nhắc hoặc bị khóa đơn.',
        mitigation: 'Chủ doanh nghiệp gọi trực tiếp khách lớn trước khi áp dụng.',
        owner: 'Kế toán trưởng',
        revisit: 'Xét lại khi nợ quá hạn trên 60 ngày vượt 10% doanh thu quý.',
        ceo: 'Tiền đã bán là tiền của mình; không đòi thì phải đi vay để chạy tiếp.',
        finance: 'Giảm nợ quá hạn là cách rẻ nhất để có thêm tiền mặt.',
        ops: 'Xưởng chỉ cần biết đơn nào đang bị giữ, không phải đi đòi nợ.',
      },
    ],
  },
  retail_fnb: {
    ledger: 'sổ bán hàng và đối soát ca',
    unit: 'ca bán',
    gate: 'đối soát cuối ca trước khi chốt két',
    priority: 'customer_retention',
    caps: [
      [
        'sales',
        'Giá và khuyến mãi thống nhất giữa các cửa hàng',
        'commodity',
        'friction',
        ['Bảng giá Excel rời', 'Báo khuyến mãi qua Zalo nhóm'],
        '1 bảng giá và khuyến mãi chung cho mọi điểm bán',
        -0.008,
        /ban-hang|gia/,
      ],
      [
        'sales',
        'Khách quen và ưu đãi riêng',
        'differentiating',
        'healthy',
        ['Sổ khách quen của cửa hàng trưởng'],
        'Danh sách khách quen có ngày mua gần nhất',
        0.012,
        /ban-hang|khach|dai-ly/,
      ],
      [
        'ops',
        'Chuẩn cửa hàng và cách mở điểm mới',
        'differentiating',
        'friction',
        ['Nhờ người cũ kèm', 'Ghi chú rời'],
        'Bộ chuẩn mở điểm mới 1 trang',
        -0.004,
        /ca-lam|cua-hang|giao-hang/,
      ],
      [
        'supply',
        'Nhập hàng theo tốc độ bán',
        'commodity',
        'leaking',
        ['Đặt hàng qua Zalo', 'Excel tồn cuối ngày'],
        '1 sổ nhập hàng theo mức bán 7 ngày',
        -0.011,
        /nhap-hang|mua/,
      ],
      [
        'supply',
        'Kiểm kho và hao hụt',
        'commodity',
        'leaking',
        ['Sổ kiểm kho giấy', 'Đếm cuối tháng'],
        '1 sổ kiểm kho theo tuần có người ký',
        -0.009,
        /kho|hao-hut/,
      ],
      [
        'finance',
        'Đối soát tiền cuối ca',
        'commodity',
        'friction',
        ['Phiếu thu tay', 'Chụp ảnh két qua Zalo'],
        '1 phiếu đối soát cuối ca có 2 chữ ký',
        -0.006,
        /ca-lam|tien|ban-hang/,
      ],
      [
        'finance',
        'Công nợ đại lý và nhà cung cấp',
        'commodity',
        'leaking',
        ['Sổ công nợ Excel', 'Nhắc nợ miệng'],
        '1 bảng công nợ có hạn thanh toán',
        -0.01,
        /cong-no|dai-ly/,
      ],
      [
        'people',
        'Ca làm và lương theo doanh số',
        'exiting',
        'friction',
        ['Chấm công giấy', 'Bảng ca dán tường'],
        '1 bảng ca và công khóa sổ cuối tuần',
        -0.004,
        /ca-lam|luong/,
      ],
    ],
    adrs: [
      {
        title: 'Đối soát tiền cuối ca: phiếu 2 chữ ký hay camera và máy đếm',
        sentence: 'Chọn cách đối soát tiền cuối ca để két khớp sổ mỗi ngày.',
        urgency: 'now',
        criteria: ['Giảm thất thoát', 'Không làm chậm đóng cửa', 'Rẻ để nhân ra mọi điểm'],
        loss: 0.006,
        nothing: 'Cửa hàng trưởng tự chốt két và gửi ảnh qua Zalo.',
        nothingRisk: 'Chênh lệch nhỏ mỗi ngày cộng lại thành khoản lớn mà không ai phát hiện.',
        a: {
          title: 'Phiếu đối soát cuối ca có 2 chữ ký (làn duyệt nhanh 24 giờ)',
          upfront: 0.0004,
          monthly: 0.0001,
          recovers: 0.7,
          wins: 'Làm được trong tuần này ở mọi điểm, gần như không tốn tiền.',
          givesUp: 'Mỗi ca mất thêm 5-10 phút đóng cửa.',
        },
        b: {
          title: 'Máy đếm tiền và camera tại quầy',
          upfront: 0.004,
          monthly: 0.0005,
          recovers: 0.9,
          wins: 'Có bằng chứng hình ảnh khi cần xử lý chênh lệch.',
          givesUp: 'Vốn đầu tư nhân theo số điểm bán và nhân viên dễ thấy bị theo dõi.',
        },
        topRisk: 'Nhân viên làm cho có, ký mà không đếm thật.',
        mitigation: 'Chủ hoặc quản lý vùng kiểm bất ngờ 2 ca mỗi tháng.',
        owner: 'Quản lý vùng',
        revisit: 'Xét lại khi chênh lệch két vượt 0,3% doanh thu 2 tháng liên tiếp.',
        ceo: 'Chặn rò ở quầy trước khi mở thêm điểm mới.',
        finance: 'Phiếu giấy là cách rẻ nhất để có sổ gốc cho mọi khoản thu.',
        ops: 'Cửa hàng trưởng có một mẫu duy nhất, không phải tự nghĩ cách chốt ca.',
      },
      {
        title: 'Nhập hàng: theo mức bán 7 ngày hay hợp đồng cố định',
        sentence: 'Chọn cách nhập hàng để vừa đủ hàng bán, không tồn và không hết.',
        urgency: 'next',
        criteria: ['Ít hàng tồn', 'Không hết hàng khi khách cần', 'Dễ làm'],
        loss: 0.011,
        nothing: 'Mỗi cửa hàng tự đặt theo cảm giác.',
        nothingRisk: 'Chỗ thì tồn đọng hết hạn, chỗ thì hết hàng đúng giờ cao điểm.',
        a: {
          title: 'Đặt hàng theo mức bán 7 ngày, duyệt mỗi tuần',
          upfront: 0.0008,
          monthly: 0.0003,
          recovers: 0.6,
          wins: 'Dùng số liệu bán sẵn có, làm được trong 3-4 tuần.',
          givesUp: 'Cửa hàng mất quyền tự đặt thêm ngoài mức duyệt.',
        },
        b: {
          title: 'Hợp đồng giao cố định hàng tuần với nhà cung cấp chính',
          upfront: 0.002,
          monthly: 0.0004,
          recovers: 0.8,
          wins: 'Giá ổn định và giao đều.',
          givesUp: 'Khó điều chỉnh khi mùa vụ đổi nhanh.',
        },
        topRisk: 'Dự báo mức bán sai vào mùa lễ hoặc mùa mưa.',
        mitigation: 'Cho phép tăng 20% có duyệt trong 24 giờ vào mùa cao điểm.',
        owner: 'Phụ trách nhập hàng',
        revisit: 'Xét lại khi hàng hết hạn hoặc hết hàng quá 3% số mặt hàng chính.',
        ceo: 'Hàng tồn là tiền nằm im; hàng thiếu là khách bỏ đi.',
        finance: 'Giảm tồn kho 1 tuần tương đương một khoản tiền mặt lớn.',
        ops: 'Cửa hàng chỉ phải xác nhận số đặt, không phải đoán.',
      },
      {
        title: 'Công nợ đại lý: hạn mức theo khách hay giữ như cũ',
        sentence: 'Chọn cách giữ công nợ đại lý để bán được mà không bị kẹt tiền.',
        urgency: 'now',
        criteria: ['Thu tiền đúng hạn', 'Giữ đại lý tốt', 'Ít việc cho kế toán'],
        loss: 0.01,
        nothing: 'Đại lý nào quen thì cho nợ thoải mái.',
        nothingRisk: 'Nợ quá hạn dồn lại và đại lý lớn trả chậm kéo cả dòng tiền.',
        a: {
          title: 'Hạn mức nợ theo từng đại lý (làn chuẩn 3 ngày)',
          upfront: 0.0004,
          monthly: 0.0002,
          recovers: 0.65,
          wins: 'Làm ngay bằng bảng công nợ hiện có.',
          givesUp: 'Phải từ chối đơn mới khi đại lý vượt hạn mức.',
        },
        b: {
          title: 'Đặt cọc hoặc thanh toán trước cho đại lý mới',
          upfront: 0.0005,
          monthly: 0.0001,
          recovers: 0.85,
          wins: 'Không phát sinh nợ xấu mới.',
          givesUp: 'Đại lý mới có thể chọn nhà cung cấp khác.',
        },
        topRisk: 'Đại lý lớn không chấp nhận hạn mức.',
        mitigation: 'Chủ doanh nghiệp thương lượng riêng, ghi rõ ngoại lệ có thời hạn.',
        owner: 'Kế toán trưởng',
        revisit: 'Xét lại khi nợ quá hạn vượt 8% doanh thu quý.',
        ceo: 'Bán mà chưa thu thì chưa phải doanh thu thật.',
        finance: 'Hạn mức là chốt kiểm soát rẻ nhất cho dòng tiền.',
        ops: 'Kho biết đơn nào được giao, đơn nào phải chờ.',
      },
    ],
  },
  services: {
    ledger: 'sổ hợp đồng và mốc thu tiền',
    unit: 'hợp đồng',
    gate: 'duyệt báo giá trước khi gửi khách',
    priority: 'delivery_speed',
    caps: [
      [
        'sales',
        'Báo giá và ký hợp đồng',
        'commodity',
        'leaking',
        ['Báo giá Word rời', 'Chốt miệng qua Zalo'],
        '1 mẫu báo giá và hợp đồng có mốc thu tiền',
        -0.012,
        /hop-dong|bao-gia|thu-tien/,
      ],
      [
        'ops',
        'Bàn giao và chất lượng dự án',
        'differentiating',
        'healthy',
        ['Kinh nghiệm của trưởng nhóm'],
        'Bộ mẫu bàn giao 1 trang cho mỗi loại dự án',
        0.01,
        /nghiem-thu|cong-trinh|ban-giao/,
      ],
      [
        'ops',
        'Nghiệm thu và thu tiền theo mốc',
        'commodity',
        'leaking',
        ['Biên bản giấy', 'Theo dõi bằng Excel'],
        '1 sổ mốc nghiệm thu gắn ngày thu tiền',
        -0.015,
        /nghiem-thu|thu-tien/,
      ],
      [
        'supply',
        'Nhà thầu phụ và vật tư',
        'commodity',
        'friction',
        ['Hợp đồng giấy', 'Báo giá qua Zalo'],
        '1 danh sách nhà thầu có bảng giá và hạn thanh toán',
        -0.007,
        /nha-thau|mua|vat-tu/,
      ],
      [
        'finance',
        'Dòng tiền theo từng dự án',
        'commodity',
        'friction',
        ['Excel thu chi chung', 'Sổ kế toán cuối tháng'],
        '1 bảng tiền theo dự án cập nhật hàng tuần',
        -0.006,
        /tien|cong-no/,
      ],
      [
        'finance',
        'Theo dõi giờ công và chi phí dự án',
        'commodity',
        'friction',
        ['Bảng chấm giờ tự điền'],
        '1 bảng giờ công khóa sổ cuối tuần',
        -0.005,
        /nhan-cong|gio|luong/,
      ],
      [
        'people',
        'Chuyên gia chủ chốt',
        'differentiating',
        'friction',
        ['Kinh nghiệm trong đầu từng người'],
        'Mỗi dịch vụ có 2 người làm được và 1 bộ mẫu',
        -0.005,
        /nhan-cong|nhan-su/,
      ],
      [
        'ops',
        'Báo cáo tay hàng tuần cho khách',
        'exiting',
        'friction',
        ['Báo cáo làm tay mỗi thứ Sáu'],
        '1 mẫu báo cáo tự lấy từ sổ dự án',
        -0.002,
        /nghiem-thu|ban-giao/,
      ],
    ],
    adrs: [
      {
        title: 'Thu tiền theo mốc: đặt cọc lớn hay chia mốc nghiệm thu',
        sentence: 'Chọn cách chia đợt thu tiền để dự án không chạy trước tiền.',
        urgency: 'now',
        criteria: ['Tiền về trước khi chi', 'Khách dễ chấp nhận', 'Làm được ngay'],
        loss: 0.015,
        nothing: 'Làm xong mới thu; mốc thu tiền ghi sơ trong hợp đồng.',
        nothingRisk: 'Dự án kéo dài làm đội chi tiền trước nhiều tháng.',
        a: {
          title: 'Mẫu hợp đồng chia 3 mốc thu có ngày rõ (làn duyệt nhanh 24 giờ)',
          upfront: 0.0005,
          monthly: 0.0001,
          recovers: 0.7,
          wins: 'Dùng ngay mẫu chung, không cần công cụ mới.',
          givesUp: 'Một số khách sẽ đòi điều kiện mềm hơn.',
        },
        b: {
          title: 'Đặt cọc 50% trước khi bắt đầu',
          upfront: 0.0005,
          monthly: 0.0001,
          recovers: 0.9,
          wins: 'Tiền về sớm nhất, dự án không đè lên tiền mặt.',
          givesUp: 'Khó thắng thầu với khách lớn quen trả sau.',
        },
        topRisk: 'Khách lớn từ chối mốc thu và chọn nhà cung cấp khác.',
        mitigation: 'Cho ngoại lệ có thời hạn kèm chốt kiểm soát bù: thư bảo lãnh hoặc cam kết.',
        owner: 'Chủ doanh nghiệp',
        revisit: 'Xét lại khi 2 hợp đồng liên tiếp bị khách đòi bỏ mốc thu.',
        ceo: 'Dự án nào cũng nên có tiền vào trước khi chi ra.',
        finance: 'Chia mốc là cách rẻ nhất để giữ dòng tiền dương theo từng dự án.',
        ops: 'Đội chỉ bắt đầu giai đoạn mới khi mốc trước đã có tiền hoặc biên bản.',
      },
      {
        title: 'Nhà thầu phụ: danh sách duyệt sẵn hay chọn từng dự án',
        sentence: 'Chọn cách làm việc với nhà thầu phụ để chất lượng và giá ổn định.',
        urgency: 'next',
        criteria: ['Giá ổn định', 'Chất lượng đều', 'Không đứt người'],
        loss: 0.007,
        nothing: 'Mỗi trưởng nhóm tự tìm nhà thầu theo quen biết.',
        nothingRisk: 'Giá lệch giữa các dự án và không có ai chịu trách nhiệm khi làm lỗi.',
        a: {
          title: 'Danh sách 3-5 nhà thầu đã duyệt kèm bảng giá',
          upfront: 0.0007,
          monthly: 0.0002,
          recovers: 0.6,
          wins: 'Làm được trong 1 tháng, giá có chuẩn để so.',
          givesUp: 'Trưởng nhóm mất quyền tự chọn người quen.',
        },
        b: {
          title: 'Hợp đồng khung với 1-2 nhà thầu chính',
          upfront: 0.002,
          monthly: 0.0003,
          recovers: 0.85,
          wins: 'Giá tốt và được ưu tiên nhân lực khi cao điểm.',
          givesUp: 'Phụ thuộc vào 1-2 đơn vị và khó đổi khi họ chậm.',
        },
        topRisk: 'Nhà thầu chính bận hoặc đổi giá giữa chừng.',
        mitigation: 'Luôn giữ 1 nhà thầu dự phòng cho từng loại việc.',
        owner: 'Trưởng bộ phận vận hành',
        revisit: 'Xét lại khi chi phí nhà thầu vượt 35% giá trị hợp đồng.',
        ceo: 'Nhà thầu phụ quyết định phần lớn biên lợi nhuận dự án.',
        finance: 'Bảng giá chuẩn giúp báo giá khách chính xác hơn.',
        ops: 'Đội biết gọi ai và giá bao nhiêu, không mất thời gian hỏi lại.',
      },
      {
        title: 'Nghiệm thu: biên bản điện tử hay giữ biên bản giấy',
        sentence: 'Chọn cách nghiệm thu để mốc thu tiền không bị trễ vì giấy tờ.',
        urgency: 'now',
        criteria: ['Nghiệm thu nhanh', 'Có bằng chứng rõ', 'Khách không bị phiền'],
        loss: 0.01,
        nothing: 'Vẫn gửi biên bản giấy qua nhiều người ký.',
        nothingRisk: 'Biên bản trôi vài tuần làm mốc thu tiền trễ theo.',
        a: {
          title: 'Biên bản 1 trang gửi ảnh có ngày giờ (làn chuẩn 3 ngày)',
          upfront: 0.0003,
          monthly: 0.0001,
          recovers: 0.6,
          wins: 'Dùng ngay, khách ký bằng ảnh hoặc tin nhắn xác nhận.',
          givesUp: 'Một số khách lớn vẫn đòi bản giấy.',
        },
        b: {
          title: 'Phần mềm ký điện tử và theo dõi mốc',
          upfront: 0.003,
          monthly: 0.0006,
          recovers: 0.85,
          wins: 'Nhắc tự động và lưu bằng chứng đầy đủ.',
          givesUp: 'Phải đào tạo khách và nhân viên, mất 2-3 tháng.',
        },
        topRisk: 'Khách không trả lời, nghiệm thu nằm im.',
        mitigation: 'Sau 5 ngày không phản hồi, chủ doanh nghiệp gọi trực tiếp.',
        owner: 'Trưởng bộ phận vận hành',
        revisit: 'Xét lại khi hơn 20% mốc thu bị trễ do nghiệm thu.',
        ceo: 'Nghiệm thu là cánh cửa của tiền; mở nhanh hơn thì tiền về nhanh hơn.',
        finance: 'Mỗi tuần trễ nghiệm thu là một tuần tiền nằm ở khách.',
        ops: 'Đội biết khi nào được tính là xong và có giấy tờ nào.',
      },
    ],
  },
};

const clip = (value: string, max: number): string => {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
};

const roundMil = (value: number): number => Math.max(1e6, Math.round(value / 1e6) * 1e6);

const DAY_MS = 86_400_000;

/** Revenue base the generator scales from: last year, else a safe floor from fixed cost. */
function revenueBase(company: CeoCompany): number {
  if (company.revenueLastYear > 0) {
    return company.revenueLastYear;
  }
  return Math.max(company.monthlyFixedCost * 36, 3e9);
}

function pickFlowSlug(content: CeoPlanContent, pattern: RegExp, index: number): string | undefined {
  const flows = content.flows ?? [];
  if (!flows.length) {
    return undefined;
  }
  const hit = flows.find((flow) => pattern.test(foldVietnamese(`${flow.slug} ${flow.title}`)));
  return (hit ?? flows[index % flows.length]).slug;
}

function buildCapabilities(v: Vocab, base: number, content: CeoPlanContent): CeoEaCapability[] {
  return v.caps.map(([domain, name, nature, health, tools, target, share, re], index) => ({
    id: `cap${index + 1}`,
    domain,
    name: clip(name, 160),
    nature,
    health,
    currentTools: tools.map((tool) => clip(tool, 120)),
    targetStandard: clip(target, 200),
    annualLeakOrGainVnd: roundMil(Math.abs(base * share)) * Math.sign(share),
    ...(pickFlowSlug(content, re, index)
      ? { linkedFlowSlug: pickFlowSlug(content, re, index) }
      : {}),
  }));
}

function buildPrinciples(v: Vocab, base: number, company: CeoCompany): CeoEaPrinciple[] {
  const ledgerLeak = vnd(roundMil(base * 0.012));
  const cash = vnd(roundMil(base * 0.01));
  const small = vnd(roundMil(base * 0.002));
  return [
    {
      id: 'pr1',
      name: 'Một sổ gốc cho mỗi loại việc',
      rule: `Mỗi ${v.unit} chỉ được ghi ở 1 nơi: ${v.ledger}.`,
      rationale: `Ghi rời nhiều nơi làm số liệu lệch và ước tính rò khoảng ${ledgerLeak} mỗi năm.`,
      startDoing: `Gộp các file rời vào ${v.ledger} và đặt 1 người giữ sổ.`,
      stopDoing: `Dừng nhận ${v.unit} qua tin nhắn mà không ghi vào sổ trong ngày.`,
    },
    {
      id: 'pr2',
      name: 'Chưa qua chốt duyệt thì chưa tốn tiền',
      rule: `Không bắt đầu việc tốn tiền nếu chưa qua bước ${v.gate}.`,
      rationale: `Làm trước, đòi tiền sau khiến ${company.name} ứng vốn khoảng ${cash} mỗi năm.`,
      startDoing: `Gắn bước ${v.gate} vào mọi ${v.unit} có giá trị từ ${small} trở lên.`,
      stopDoing: `Dừng làm việc gấp rồi bù giấy tờ sau.`,
    },
    {
      id: 'pr3',
      name: 'Chuẩn hóa việc phổ thông, giữ tay cho việc cốt lõi',
      rule: 'Việc ai cũng làm giống nhau thì dùng 1 mẫu chung; chỉ giữ cách làm riêng ở việc tạo lợi thế.',
      rationale:
        'Mỗi cách làm riêng ở việc phổ thông tốn thời gian đào tạo và dễ sai khi đổi người.',
      startDoing: 'Ghi lại mẫu chuẩn cho 3 việc phổ thông lặp lại nhiều nhất.',
      stopDoing: 'Dừng cho từng tổ tự đặt mẫu riêng cho việc đã có mẫu chung.',
    },
    {
      id: 'pr4',
      name: 'Mỗi công cụ mới phải thay được một công cụ cũ',
      rule: 'Chỉ mua công cụ mới khi tắt được ít nhất 1 file hoặc phần mềm đang dùng.',
      rationale: 'Công cụ chồng chéo làm nhập số hai lần và tăng chi phí duy trì mỗi tháng.',
      startDoing: 'Lập danh sách công cụ đang dùng và đánh dấu cái nào sẽ tắt.',
      stopDoing: 'Dừng mua công cụ vì quảng cáo hoặc vì đối thủ đang dùng.',
    },
    {
      id: 'pr5',
      name: 'Việc đụng tiền lớn phải qua làn sâu',
      rule: 'Thay đổi đụng quá 5% tiền mặt hoặc hợp đồng lớn phải qua làn sâu 7 ngày có chủ doanh nghiệp ký.',
      rationale: `Một quyết định sai ở mức này có thể mất hơn ${cash}, nhiều hơn chi phí chờ vài ngày.`,
      startDoing: 'Phân thay đổi vào làn nhanh 24 giờ, làn chuẩn 3 ngày hoặc làn sâu 7 ngày.',
      stopDoing: 'Dừng quyết định khoản lớn chỉ bằng trao đổi miệng.',
    },
    {
      id: 'pr6',
      name: 'Ngoại lệ phải có hạn và có chốt bù',
      rule: 'Muốn bỏ qua quy tắc phải ghi lý do, mức tiền ảnh hưởng, chốt kiểm soát bù, người chịu trách nhiệm và ngày hết hạn.',
      rationale: 'Ngoại lệ không ghi sẽ trở thành thói quen và làm hỏng chuẩn chung.',
      startDoing: 'Ghi mọi ngoại lệ vào sổ ngoại lệ có thời hạn.',
      stopDoing: 'Dừng cho phép ngoại lệ không có ngày hết hạn.',
    },
  ].map((p) => ({
    ...p,
    name: clip(p.name, 120),
    rule: clip(p.rule, 300),
    rationale: clip(p.rationale, 360),
    startDoing: clip(p.startDoing, 300),
    stopDoing: clip(p.stopDoing, 300),
  }));
}

function buildBranch(
  branch: AdrBranch,
  base: number,
  lossVnd: number,
): CeoEaDecisionRecord['optionA'] {
  const upfront = roundMil(base * branch.upfront);
  const monthly = roundMil(base * branch.monthly);
  const netYear = lossVnd * branch.recovers - monthly * 12;
  const months = netYear > 0 ? Math.min(120, Math.max(1, (upfront / netYear) * 12)) : 120;
  return {
    title: clip(branch.title, 180),
    upfrontVnd: upfront,
    monthlyVnd: monthly,
    paybackMonths: Math.round(months * 10) / 10,
    wins: clip(branch.wins, 360),
    givesUp: clip(branch.givesUp, 360),
  };
}

function buildDecisions(v: Vocab, base: number): CeoEaDecisionRecord[] {
  return v.adrs.map((seed, index) => {
    const loss = roundMil(base * seed.loss);
    return {
      id: `dec${index + 1}`,
      title: clip(seed.title, 200),
      decisionSentence: clip(seed.sentence, 320),
      urgency: seed.urgency,
      criteria: seed.criteria.map((c) => clip(c, 160)),
      doNothing: {
        summary: clip(seed.nothing, 300),
        annualCostVnd: loss,
        riskNote: clip(`${seed.nothingRisk} Ước tính mất ${vnd(loss)} mỗi năm.`, 300),
      },
      optionA: buildBranch(seed.a, base, loss),
      optionB: buildBranch(seed.b, base, loss),
      selectedOption: 'A' as const,
      topRisk: clip(seed.topRisk, 300),
      mitigation: clip(seed.mitigation, 300),
      ownerRole: clip(seed.owner, 80),
      revisitTrigger: clip(seed.revisit, 260),
      viewpoints: {
        ceo: clip(seed.ceo, 320),
        finance: clip(seed.finance, 320),
        ops: clip(seed.ops, 320),
      },
    };
  });
}

function buildMoves(v: Vocab): CeoEaRoadmapMove[] {
  const m = (
    n: number,
    horizon: CeoEaRoadmapMove['horizon'],
    lane: CeoEaRoadmapMove['lane'],
    title: string,
    outcome: string,
    dep?: [NonNullable<CeoEaRoadmapMove['dependencyKind']>, number],
  ): CeoEaRoadmapMove => ({
    id: `mv${n}`,
    horizon,
    lane,
    title: clip(title, 200),
    outcome: clip(outcome, 260),
    ...(dep ? { dependencyKind: dep[0], dependsOnId: `mv${dep[1]}` } : {}),
    status: 'planned',
  });
  return [
    m(
      1,
      'now',
      'business',
      `Áp dụng bước ${v.gate}`,
      `Mọi ${v.unit} mới đều qua 1 chốt duyệt trước khi tốn tiền.`,
    ),
    m(
      2,
      'now',
      'data',
      `Gộp file rời về ${v.ledger}`,
      `Chỉ còn 1 nơi ghi ${v.unit}, mỗi tuần kiểm 1 lần.`,
    ),
    m(
      3,
      'now',
      'people',
      'Dạy người giữ sổ và người duyệt',
      'Hai người làm được bước duyệt khi người chính vắng.',
      ['operational', 1],
    ),
    m(
      4,
      'next',
      'apps',
      'Chọn 1 công cụ thay các file rời',
      `Công cụ mới ghi ${v.ledger} và tắt được ít nhất 2 file cũ.`,
      ['technical', 2],
    ),
    m(
      5,
      'next',
      'business',
      'Chia thay đổi vào 3 làn duyệt',
      'Việc nhỏ đi làn nhanh 24 giờ, việc lớn đi làn sâu 7 ngày.',
      ['operational', 1],
    ),
    m(
      6,
      'next',
      'data',
      'Đối chiếu sổ với tiền thật mỗi tuần',
      'Chênh lệch sổ và tiền được giải thích trong 3 ngày.',
      ['technical', 2],
    ),
    m(
      7,
      'later',
      'people',
      'Nhân bản cách làm cho người mới',
      'Người mới làm đúng chuẩn trong 2 tuần đầu.',
      ['operational', 3],
    ),
    m(
      8,
      'later',
      'apps',
      'Nối công cụ với ngân hàng và kế toán',
      'Số liệu tự đồng bộ, không nhập lại hai lần.',
      ['legal_vendor', 4],
    ),
    m(
      9,
      'later',
      'business',
      'Xét lại nguyên tắc sau 6 tháng',
      'Giữ, sửa hoặc bỏ từng nguyên tắc dựa trên số liệu thật.',
      ['operational', 5],
    ),
  ];
}

function buildSeedException(
  v: Vocab,
  base: number,
  content: CeoPlanContent,
  nowIso: string,
): CeoEaSystem['exceptions'] {
  const flowSlug = content.flows?.[0]?.slug ?? 'luong-chung';
  const expires = new Date(Date.parse(nowIso) + 14 * DAY_MS).toISOString();
  return [
    {
      id: 'exc1',
      flowSlug,
      ruleName: clip(`Nhận ${v.unit} của khách lớn trước khi qua bước ${v.gate}`, 200),
      businessReason:
        'Khách lớn quen đặt gấp, chờ duyệt đủ quy trình có thể mất đơn trong tuần này.',
      exposureVnd: roundMil(base * 0.002),
      compensatingControl:
        'Chủ doanh nghiệp ký tay đơn này, kế toán gọi xác nhận thanh toán trong 48 giờ.',
      ownerRole: 'Chủ doanh nghiệp',
      expiresAt: expires,
      repeatCount: 1,
      status: 'active',
    },
  ];
}

/** Deterministic, sector-aware 7-stage decision system; every number scales from the company's own revenue. */
export function buildCeoEaSystem(
  company: CeoCompany,
  content: CeoPlanContent,
  nowIso: string = new Date().toISOString(),
): CeoEaSystem {
  const sector = VOCAB[company.industry] ?? VOCAB.services;
  const base = revenueBase(company);
  const runway =
    company.monthlyFixedCost > 0 ? company.cashOnHand / company.monthlyFixedCost : Infinity;
  return {
    optimizationPriority: runway < 3 ? 'cash_safety' : sector.priority,
    capabilities: buildCapabilities(sector, base, content),
    principles: buildPrinciples(sector, base, company),
    decisionRecords: buildDecisions(sector, base),
    roadmapMoves: buildMoves(sector),
    exceptions: buildSeedException(sector, base, content, nowIso),
  };
}

/**
 * Carries the owner's choices from an earlier plan: picked options, started moves and the
 * exception ledger survive a regenerated plan.
 */
export function carryEaSystem(next: CeoEaSystem, previous?: CeoEaSystem): CeoEaSystem {
  if (!previous) {
    return next;
  }
  const picked = new Map(previous.decisionRecords.map((d) => [d.id, d.selectedOption]));
  const status = new Map(previous.roadmapMoves.map((mv) => [mv.id, mv.status]));
  return {
    ...next,
    decisionRecords: next.decisionRecords.map((d) => ({
      ...d,
      selectedOption: picked.get(d.id) ?? d.selectedOption,
    })),
    roadmapMoves: next.roadmapMoves.map((mv) => ({
      ...mv,
      status: status.get(mv.id) ?? mv.status,
    })),
    principles: [
      ...next.principles,
      ...previous.principles.filter((p) => p.id.startsWith('from-')),
    ].slice(0, 10),
    exceptions: previous.exceptions,
  };
}

export interface EnsureEaInput {
  company: CeoCompany;
  plan: CeoPlanContent;
  nowIso?: string;
  previous?: CeoEaSystem;
}

/** Adds `eaSystem` to a plan that lacks it; falls back to the original plan on any failure. */
export function ensurePlanEaSystem(input: EnsureEaInput): CeoPlanContent {
  const { plan } = input;
  if (plan.eaSystem) {
    return plan;
  }
  try {
    const built = buildCeoEaSystem(input.company, plan, input.nowIso);
    return { ...plan, eaSystem: carryEaSystem(built, input.previous) };
  } catch {
    return plan;
  }
}

/** One vault document per principle and decision record, plain text for retrieval. */
export function eaSystemDocs(ea: CeoEaSystem): Array<{ id: string; title: string; text: string }> {
  const principles = {
    id: 'ea:principles',
    title: 'Nguyên tắc đường ray của công ty',
    text: ea.principles
      .map(
        (p) =>
          `${p.name}: ${p.rule} Lý do: ${p.rationale} Bắt đầu làm: ${p.startDoing} Dừng ngay: ${p.stopDoing}`,
      )
      .join('\n'),
  };
  const tools = {
    id: 'ea:capabilities',
    title: 'Gọt công cụ trùng và năng lực công ty',
    text: ea.capabilities
      .map(
        (c) =>
          `${c.name} (${c.nature === 'differentiating' ? 'lợi thế cốt lõi tự giữ' : c.nature === 'exiting' ? 'sắp bỏ' : 'việc phổ thông chuẩn hóa'}): đang dùng ${c.currentTools.join(', ')}; chuẩn mới ${c.targetStandard}; ${c.annualLeakOrGainVnd < 0 ? 'rò' : 'được'} ${vnd(Math.abs(c.annualLeakOrGainVnd))} mỗi năm.`,
      )
      .join('\n'),
  };
  const decisions = ea.decisionRecords.map((d) => {
    const pick = d.selectedOption === 'A' ? d.optionA : d.selectedOption === 'B' ? d.optionB : null;
    return {
      id: `ea:decision:${d.id}`,
      title: `Phiếu quyết định: ${d.title}`,
      text: [
        d.decisionSentence,
        `Không làm gì: ${d.doNothing.summary} Mất ${vnd(d.doNothing.annualCostVnd)} mỗi năm. ${d.doNothing.riskNote}`,
        `Phương án A: ${d.optionA.title}. Chi phí đầu tư ban đầu ${vnd(d.optionA.upfrontVnd)}, chi phí duy trì tháng ${vnd(d.optionA.monthlyVnd)}, hoàn vốn sau ${d.optionA.paybackMonths} tháng. Được: ${d.optionA.wins} Đánh đổi: ${d.optionA.givesUp}`,
        `Phương án B: ${d.optionB.title}. Chi phí đầu tư ban đầu ${vnd(d.optionB.upfrontVnd)}, chi phí duy trì tháng ${vnd(d.optionB.monthlyVnd)}, hoàn vốn sau ${d.optionB.paybackMonths} tháng. Được: ${d.optionB.wins} Đánh đổi: ${d.optionB.givesUp}`,
        `Đã chọn: ${pick ? pick.title : 'Không làm gì'}.`,
        `Rủi ro lớn nhất: ${d.topRisk} Cách giảm: ${d.mitigation} Điều kiện xét lại: ${d.revisitTrigger}`,
      ].join('\n'),
    };
  });
  return [principles, tools, ...decisions];
}

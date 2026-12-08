import type { CeoDomainKey } from './domain';

export type FlowGapType =
  | 'mispriced_risk'
  | 'handoff'
  | 'missing_gate'
  | 'sod_conflict'
  | 'manual_excel';

export type Owner = 'lead' | 'sales' | 'ops' | 'finance' | 'people' | 'marketing';

/** [action, actor lane, proof used today] */
export type StepSeed = [string, string, string];

export interface FlowSeed {
  slug: string;
  title: string;
  summary: string;
  health: [label: string, current: string, target: string];
  steps: StepSeed[];
  /** Step (1-based) that leaks, the kind of leak, and its yearly size as a share of revenue. */
  gap: { step: number; type: FlowGapType; title: string; leakPct: number; hours?: number };
  /** 1-based step where a preventive gate sits (or should sit). */
  gate?: { step: number; label: string };
  weekFix: { before: string; after: string; task: string; hours: number; owner: Owner };
  yearFix: { before: string; after: string; owner: Owner };
}

export interface DutySeed {
  flow: number;
  owner: Owner;
  stepA: string;
  stepB: string;
  risk: string;
  rule: string;
}

export interface HazardSeed {
  owner: Owner;
  rule: string;
  hazard: string;
  formula: string;
}

export interface WarnSeed {
  indicator: string;
  yellow: string;
  red: string;
  action: string;
}

export interface BetSeed {
  title: string;
  assumption: string;
  stage1: string;
  capShare: number;
  gate: string;
  scale: string;
  stage2: string;
  kill: string;
}

export interface DomainFlowSeed {
  flows: [FlowSeed, FlowSeed, FlowSeed, FlowSeed];
  duties: DutySeed[];
  hazard: HazardSeed;
  warn: { sales: WarnSeed; ops: WarnSeed; finance: WarnSeed };
  bets: BetSeed[];
  /** Typical largest-customer share of revenue in percent when the owner gave no number. */
  topCustomerPct: number;
  whale: { good: [string, number][]; bad: [string, number][] };
}

const W = (before: string, after: string, task: string, hours: number, owner: Owner) => ({
  before,
  after,
  task,
  hours,
  owner,
});
const Y = (before: string, after: string, owner: Owner) => ({ before, after, owner });

export const DOMAIN_FLOW_SEEDS: Record<CeoDomainKey, DomainFlowSeed> = {
  logistics: {
    topCustomerPct: 38,
    flows: [
      {
        slug: 'nhan-chuyen-toi-thu-tien',
        title: 'Nhận chuyến tới thu tiền',
        summary: 'Từ lúc khách hỏi giá tới lúc tiền cước về tài khoản.',
        health: ['Ngày thu tiền trung bình', '52 ngày', '35 ngày'],
        steps: [
          ['Khách hỏi giá chuyến', 'Khách hàng', 'Tin nhắn Zalo'],
          ['Báo giá cước', 'Kinh doanh', 'Bảng giá trong Excel'],
          ['Nhận lệnh vận chuyển', 'Điều vận', 'Lệnh viết tay'],
          ['Giao chuyến và lấy biên bản', 'Tài xế', 'Biên bản giao nhận'],
          ['Xuất hóa đơn và đối chiếu', 'Kế toán', 'Bảng đối chiếu'],
          ['Thu tiền cước', 'Kế toán', 'Sao kê ngân hàng'],
        ],
        gap: {
          step: 2,
          type: 'mispriced_risk',
          title: 'Giá cước chưa tính xe chạy rỗng chiều về và phí chờ cảng',
          leakPct: 0.03,
        },
        gate: { step: 5, label: 'Chỉ xuất hóa đơn khi biên bản đủ chữ ký' },
        weekFix: W(
          'Báo giá theo giá cũ của khách, không cộng chạy rỗng',
          'Mọi báo giá cộng thêm cột chạy rỗng chiều về và phí chờ cảng',
          'Thêm cột chạy rỗng chiều về vào bảng báo giá',
          2,
          'sales',
        ),
        yearFix: Y(
          'Mỗi tuyến một giá, không ai nhớ vì sao',
          'Bảng giá theo tuyến, cập nhật giá dầu hằng tháng',
          'finance',
        ),
      },
      {
        slug: 'dieu-xe-va-chay-chuyen',
        title: 'Điều xe và chạy chuyến',
        summary: 'Từ lệnh nhận tới trả vỏ container, đo xe có chạy kín tải không.',
        health: ['Tỷ lệ xe chạy rỗng chiều về', '31%', '18%'],
        steps: [
          ['Nhận lệnh từ khách', 'Điều vận', 'Lệnh Zalo'],
          ['Ghép xe và tài xế', 'Điều vận', 'Bảng điều xe'],
          ['Lấy container tại cảng', 'Tài xế', 'Phiếu giao nhận'],
          ['Chạy và giao hàng', 'Tài xế', 'Định vị xe'],
          ['Trả vỏ container', 'Tài xế', 'Phiếu trả vỏ'],
          ['Chốt chuyến', 'Điều vận', 'Bảng chuyến'],
        ],
        gap: {
          step: 2,
          type: 'handoff',
          title: 'Ghép xe chỉ nhìn chiều đi, không ghép hàng chiều về',
          leakPct: 0.04,
          hours: 6,
        },
        weekFix: W(
          'Xe xuất bến khi chưa có hàng chiều về',
          'Mỗi xe có hàng chiều về trước khi xuất bến, không có thì báo chủ',
          'Hỏi 3 khách quen hàng chiều về cho tuần tới',
          3,
          'ops',
        ),
        yearFix: Y(
          'Điều xe bằng trí nhớ của một người',
          'Bảng điều xe chung, thấy ngay xe nào trống chiều nào',
          'ops',
        ),
      },
      {
        slug: 'chi-phi-chuyen-va-nhien-lieu',
        title: 'Chi phí chuyến và nhiên liệu',
        summary: 'Tạm ứng, đổ dầu, phí cầu đường và quyết toán từng chuyến.',
        health: ['Ngày quyết toán chuyến', '9 ngày', '3 ngày'],
        steps: [
          ['Tạm ứng cho tài xế', 'Kế toán', 'Phiếu chi'],
          ['Đổ dầu và trả phí cầu đường', 'Tài xế', 'Hóa đơn lẻ'],
          ['Nộp chứng từ chuyến', 'Tài xế', 'Giấy tờ rời'],
          ['Quyết toán chuyến', 'Kế toán', 'Bảng tính tay'],
        ],
        gap: {
          step: 3,
          type: 'manual_excel',
          title: 'Chứng từ nộp chậm, quyết toán bằng bảng tính tay',
          leakPct: 0.015,
          hours: 5,
        },
        gate: { step: 4, label: 'Quyết toán đối chiếu định mức dầu của tuyến' },
        weekFix: W(
          'Tài xế gom chứng từ cuối tháng mới nộp',
          'Chụp chứng từ gửi nhóm Zalo ngay sau mỗi chuyến',
          'Lập nhóm Zalo nộp chứng từ chuyến và nhắc 3 ngày đầu',
          2,
          'finance',
        ),
        yearFix: Y(
          'Quyết toán bằng bảng tính, không ai soát',
          'Định mức dầu theo tuyến, lệch quá 5% thì báo chủ',
          'finance',
        ),
      },
      {
        slug: 'tien-cong-no-va-luong',
        title: 'Tiền, công nợ và lương tài xế',
        summary: 'Thu trả hằng tuần để tiền về trước khi tiền ra.',
        health: ['Công nợ quá hạn', '27% tổng nợ', '10%'],
        steps: [
          ['Đối chiếu công nợ khách', 'Kế toán', 'Bảng công nợ'],
          ['Nhắc nợ khách quá hạn', 'Kế toán', 'Tin nhắn'],
          ['Thu tiền', 'Kế toán', 'Sao kê ngân hàng'],
          ['Trả nhà cung cấp và bảo dưỡng', 'Kế toán', 'Phiếu chi'],
          ['Trả lương tài xế', 'Chủ doanh nghiệp', 'Bảng lương'],
        ],
        gap: {
          step: 4,
          type: 'sod_conflict',
          title: 'Một người vừa giữ tiền, vừa ghi sổ, vừa trả nhà cung cấp',
          leakPct: 0.01,
        },
        gate: { step: 4, label: 'Chủ duyệt khoản chi trên mức hạn' },
        weekFix: W(
          'Kế toán tự chi và tự ghi sổ',
          'Khoản chi trên 20 triệu cần chủ nhắn duyệt trước khi chuyển',
          'Đặt mức duyệt chi 20 triệu và báo kế toán',
          1,
          'lead',
        ),
        yearFix: Y(
          'Thu trả theo cảm giác',
          'Lịch thu trả cố định mỗi thứ Sáu, thấy trước 4 tuần tiền vào ra',
          'finance',
        ),
      },
    ],
    duties: [
      {
        flow: 4,
        owner: 'finance',
        stepA: 'Giữ tiền và chuyển khoản',
        stepB: 'Ghi sổ công nợ',
        risk: 'Một người vừa giữ tiền vừa ghi sổ nên sai sót hay gian lận không ai thấy.',
        rule: 'Chủ xem sao kê và sổ công nợ đối chiếu mỗi sáng thứ Hai, 15 phút.',
      },
    ],
    hazard: {
      owner: 'sales',
      rule: 'Thưởng theo doanh thu chuyến ký được',
      hazard: 'Nhân viên nhận chuyến giá thấp, khách trả chậm vẫn được thưởng đủ.',
      formula:
        'Thưởng = 2% × (lãi cước đã thu tiền − phí giam vốn); khách nợ quá 45 ngày thì thưởng chuyến đó hoãn.',
    },
    warn: {
      sales: {
        indicator: 'Tỷ lệ xe chạy rỗng chiều về trong tuần',
        yellow: 'Trên 25%',
        red: 'Trên 32%',
        action: 'Dừng nhận chuyến một chiều; mỗi chuyến phải kèm hàng chiều về.',
      },
      ops: {
        indicator: 'Số giờ xe chờ ở cảng mỗi chuyến',
        yellow: 'Trên 4 giờ',
        red: 'Trên 7 giờ',
        action: 'Báo khách tính phí chờ và đổi giờ lấy container.',
      },
      finance: {
        indicator: 'Công nợ quá 45 ngày trên tổng nợ',
        yellow: 'Trên 15%',
        red: 'Trên 25%',
        action: 'Dừng nhận chuyến mới của khách nợ quá hạn tới khi có lịch trả.',
      },
    },
    bets: [
      {
        title: 'Mở thêm tuyến hàng chiều về',
        assumption: 'Có ít nhất 2 khách chịu ký hàng chiều về giá tốt.',
        stage1: 'Chạy thử 1 tuyến trong 8 tuần',
        capShare: 0.02,
        gate: 'Chạy rỗng chiều về trên tuyến đã dưới 20% chưa?',
        scale: 'Dưới 20% hai tháng liền thì mở tuyến thứ hai',
        stage2: 'Mở rộng tuyến chiều về',
        kill: 'Trên 28% sau 8 tuần thì dừng và bỏ tuyến',
      },
    ],
    whale: {
      good: [
        ['Khách container tuyến cảng đều', 420e6],
        ['Khách hàng rời đóng kiện', 260e6],
        ['Khách hợp đồng tháng', 180e6],
      ],
      bad: [
        ['Khách giá thấp trả sau 60 ngày', -150e6],
        ['Chuyến một chiều đi tỉnh xa', -110e6],
        ['Khách hay đổi giờ phát sinh chờ', -70e6],
      ],
    },
  },
  manufacturing: {
    topCustomerPct: 35,
    flows: [
      {
        slug: 'don-hang-toi-thu-tien',
        title: 'Đơn hàng tới thu tiền',
        summary: 'Từ báo giá, cọc, chạy máy tới khi tiền hàng về.',
        health: ['Ngày thu tiền trung bình', '48 ngày', '33 ngày'],
        steps: [
          ['Báo giá theo mẫu khách gửi', 'Kinh doanh', 'Bảng giá Excel'],
          ['Nhận cọc và chốt mẫu', 'Kinh doanh', 'Email chốt mẫu'],
          ['Ra lệnh sản xuất', 'Kế hoạch xưởng', 'Phiếu lệnh'],
          ['Giao hàng', 'Kho', 'Phiếu giao'],
          ['Xuất hóa đơn và thu tiền', 'Kế toán', 'Sao kê'],
        ],
        gap: {
          step: 2,
          type: 'missing_gate',
          title: 'Đơn làm riêng chạy máy khi chưa nhận cọc',
          leakPct: 0.025,
        },
        gate: { step: 2, label: 'Không ra lệnh sản xuất khi chưa cọc 30% với đơn làm riêng' },
        weekFix: W(
          'Chạy máy theo lời hứa của khách',
          'Đơn làm riêng cọc 30% mới ra lệnh sản xuất',
          'Gửi khách quen điều khoản cọc 30% cho đơn làm riêng',
          2,
          'sales',
        ),
        yearFix: Y(
          'Mỗi đơn một điều kiện thanh toán',
          'Ba mức điều kiện thanh toán chuẩn theo loại đơn',
          'finance',
        ),
      },
      {
        slug: 'mua-vat-tu-toi-thanh-toan',
        title: 'Mua vật tư tới thanh toán',
        summary: 'Từ dự báo, đặt hàng, nhập kho tới trả tiền nhà cung cấp.',
        health: ['Vòng quay tồn vật tư', '75 ngày', '50 ngày'],
        steps: [
          ['Dự báo vật tư theo đơn', 'Kế hoạch xưởng', 'Bảng dự báo'],
          ['Đặt hàng nhà cung cấp', 'Mua hàng', 'Đơn mua'],
          ['Nhận và kiểm vật tư', 'Kho', 'Phiếu nhập'],
          ['Đối chiếu đơn, phiếu nhập, hóa đơn', 'Kế toán', 'Hóa đơn'],
          ['Thanh toán', 'Kế toán', 'Phiếu chi'],
        ],
        gap: {
          step: 4,
          type: 'missing_gate',
          title: 'Trả tiền khi chưa đối chiếu đủ ba chứng từ',
          leakPct: 0.012,
        },
        gate: { step: 4, label: 'Chỉ trả khi đơn, phiếu nhập, hóa đơn khớp nhau' },
        weekFix: W(
          'Trả tiền khi có hóa đơn',
          'Chỉ trả khi ba chứng từ khớp, lệch thì giữ lại',
          'Dán bảng ba chứng từ khớp tại bàn kế toán',
          1,
          'finance',
        ),
        yearFix: Y('Mua theo cảm giác tồn kho', 'Mức tồn tối đa cho 20 vật tư chính', 'ops'),
      },
      {
        slug: 'lap-lich-va-chay-xuong',
        title: 'Lập lịch và chạy xưởng',
        summary: 'Xếp lịch máy, đổi khuôn, kiểm chất lượng, nhập kho thành phẩm.',
        health: ['Phế phẩm theo ca', '5,2%', '3,5%'],
        steps: [
          ['Xếp lịch máy', 'Kế hoạch xưởng', 'Bảng lịch'],
          ['Đổi khuôn và chuẩn bị', 'Tổ trưởng', 'Giấy giao ca'],
          ['Chạy ca', 'Công nhân', 'Sổ ca'],
          ['Kiểm đầu ca và cuối ca', 'Kiểm chất lượng', 'Phiếu kiểm'],
          ['Nhập kho thành phẩm', 'Kho', 'Phiếu nhập'],
        ],
        gap: {
          step: 2,
          type: 'handoff',
          title: 'Đơn lẻ làm đổi khuôn nhiều lần trong tuần',
          leakPct: 0.02,
          hours: 6,
        },
        weekFix: W(
          'Chạy đơn theo ngày khách đặt',
          'Gom đơn cùng khuôn vào một ca chạy riêng',
          'Gom đơn cùng khuôn tuần tới vào hai ca',
          3,
          'ops',
        ),
        yearFix: Y('Lịch máy trong đầu quản đốc', 'Lịch máy chung, thấy trước 2 tuần', 'ops'),
      },
      {
        slug: 'tien-kho-va-luong-xuong',
        title: 'Tiền, kho và lương xưởng',
        summary: 'Kiểm kho, giá thành, công nợ và lương sản phẩm.',
        health: ['Chênh lệch kiểm kho', '2,4%', '1%'],
        steps: [
          ['Kiểm kho cuối tuần', 'Kho', 'Sổ kho'],
          ['Tính giá thành đơn', 'Kế toán', 'Bảng tính'],
          ['Nhắc nợ khách', 'Kế toán', 'Tin nhắn'],
          ['Tính lương sản phẩm', 'Kế toán', 'Bảng lương'],
        ],
        gap: {
          step: 1,
          type: 'sod_conflict',
          title: 'Một người vừa giữ kho vừa ghi sổ kho',
          leakPct: 0.01,
        },
        weekFix: W(
          'Thủ kho tự kiểm và tự ghi',
          'Kiểm kho cuối tuần có thêm một người khác ký',
          'Nhờ kế toán đứng kiểm kho chiều thứ Sáu',
          2,
          'finance',
        ),
        yearFix: Y('Giá thành tính một lần mỗi quý', 'Giá thành cập nhật từng đơn', 'finance'),
      },
    ],
    duties: [
      {
        flow: 4,
        owner: 'ops',
        stepA: 'Giữ kho thành phẩm',
        stepB: 'Ghi sổ kho',
        risk: 'Hao hụt không ai thấy vì người giữ hàng cũng là người ghi số.',
        rule: 'Cuối tuần một người khác đếm 10 mặt hàng ngẫu nhiên và ký.',
      },
    ],
    hazard: {
      owner: 'sales',
      rule: 'Thưởng theo doanh số đơn ký',
      hazard: 'Nhân viên nhận đơn làm riêng không cọc vì cứ ký là có thưởng.',
      formula: 'Thưởng = tỷ lệ × lãi gộp đơn đã thu tiền; đơn làm riêng chưa cọc không tính.',
    },
    warn: {
      sales: {
        indicator: 'Tỷ trọng khách lớn nhất trong đơn tháng',
        yellow: 'Trên 30%',
        red: 'Trên 40%',
        action: 'Ngừng nhận thêm đơn của khách này khi chưa có cọc, chào khách mới.',
      },
      ops: {
        indicator: 'Phế phẩm theo ca',
        yellow: 'Trên 4%',
        red: 'Trên 6%',
        action: 'Dừng ca, kiểm máy và khuôn trước khi chạy tiếp.',
      },
      finance: {
        indicator: 'Nợ khách quá 45 ngày',
        yellow: 'Trên 12% doanh thu tháng',
        red: 'Trên 20%',
        action: 'Dừng giao đơn mới cho khách nợ quá hạn.',
      },
    },
    bets: [
      {
        title: 'Mua thêm máy',
        assumption: 'Có khách đặt đều đủ lấp trên 70% công suất máy mới.',
        stage1: 'Thuê gia công ngoài 3 tháng để thử cầu',
        capShare: 0.03,
        gate: 'Khách có đặt đều đủ 70% công suất không?',
        scale: 'Đủ đơn ba tháng liền thì mua máy',
        stage2: 'Mua máy và tuyển thợ',
        kill: 'Dưới 50% công suất sau 3 tháng thì giữ gia công ngoài',
      },
    ],
    whale: {
      good: [
        ['Khách đặt đều theo hợp đồng', 380e6],
        ['Khách mẫu mới lặp lại', 240e6],
        ['Khách xuất khẩu nhỏ', 120e6],
      ],
      bad: [
        ['Đơn lẻ đổi khuôn nhiều', -130e6],
        ['Khách trả sau 60 ngày', -110e6],
        ['Đơn làm riêng không cọc', -80e6],
      ],
    },
  },
  retail_fnb: {
    topCustomerPct: 12,
    flows: [
      {
        slug: 'ban-hang-toi-ket-tien',
        title: 'Bán hàng tới két tiền',
        summary: 'Từ lúc khách gọi món tới khi tiền vào két và được nộp.',
        health: ['Lệch két cuối ca', '0,8% doanh thu ca', '0,2%'],
        steps: [
          ['Khách gọi món', 'Khách hàng', 'Phiếu gọi món'],
          ['Tính tiền và nhận tiền', 'Thu ngân', 'Máy tính tiền'],
          ['Giảm giá hoặc hủy món', 'Thu ngân', 'Ghi tay'],
          ['Chốt ca', 'Quản lý ca', 'Báo cáo ca'],
          ['Nộp két cho chủ', 'Chủ doanh nghiệp', 'Biên bản nộp'],
        ],
        gap: {
          step: 3,
          type: 'missing_gate',
          title: 'Giảm giá và hủy món không cần ai duyệt',
          leakPct: 0.015,
        },
        gate: { step: 3, label: 'Giảm giá và hủy món trên mức hạn cần quản lý bấm duyệt' },
        weekFix: W(
          'Thu ngân tự giảm giá, tự hủy món',
          'Hủy món và giảm giá trên 50 nghìn cần quản lý ký',
          'Đặt mức duyệt hủy món 50 nghìn và dán tại quầy',
          1,
          'ops',
        ),
        yearFix: Y(
          'Báo cáo ca làm tay',
          'Báo cáo ca từ máy tính tiền, đối chiếu tự động',
          'finance',
        ),
      },
      {
        slug: 'nhap-hang-toi-thanh-toan',
        title: 'Nhập hàng tới thanh toán',
        summary: 'Đặt hàng, nhận, kiểm và trả tiền nhà cung cấp.',
        health: ['Chênh lệch nhận hàng', '3% giá trị lô', '1%'],
        steps: [
          ['Đặt hàng', 'Quản lý', 'Tin nhắn Zalo'],
          ['Nhận hàng tại cửa hàng', 'Thủ kho', 'Phiếu giao'],
          ['Cân và kiểm tại chỗ', 'Thủ kho', 'Ghi tay'],
          ['Nhập kho', 'Thủ kho', 'Sổ kho'],
          ['Thanh toán', 'Kế toán', 'Phiếu chi'],
        ],
        gap: {
          step: 3,
          type: 'missing_gate',
          title: 'Nhận hàng không cân kiểm tại chỗ nên thiếu hàng mới phát hiện',
          leakPct: 0.012,
        },
        gate: { step: 3, label: 'Cân kiểm với phiếu giao trước khi ký nhận' },
        weekFix: W(
          'Ký nhận theo phiếu giao',
          'Cân kiểm 5 mặt hàng giá trị cao trước khi ký',
          'Mua cân điện tử và ghi mẫu kiểm tại cửa nhận hàng',
          2,
          'ops',
        ),
        yearFix: Y(
          'Mỗi nhà cung cấp một cách giao',
          'Giá và hạn thanh toán chuẩn với 5 nhà cung cấp chính',
          'finance',
        ),
      },
      {
        slug: 'kho-va-hao-hut',
        title: 'Kho và hao hụt',
        summary: 'Kiểm kho, hạn dùng, hủy hàng và điều chuyển.',
        health: ['Hao hụt trên giá vốn', '4,5%', '2,5%'],
        steps: [
          ['Kiểm kho nhanh', 'Thủ kho', 'Sổ kho'],
          ['Soát hạn dùng', 'Thủ kho', 'Ghi tay'],
          ['Hủy hàng hết hạn', 'Quản lý', 'Biên bản'],
          ['Điều chuyển giữa điểm bán', 'Quản lý', 'Tin nhắn'],
        ],
        gap: {
          step: 2,
          type: 'manual_excel',
          title: 'Soát hạn dùng bằng ghi chép tay nên hàng hết hạn mới biết',
          leakPct: 0.01,
          hours: 4,
        },
        weekFix: W(
          'Soát hạn dùng khi nhớ ra',
          'Soát hạn dùng thứ Hai và thứ Năm, dán nhãn đỏ hàng còn 7 ngày',
          'Dán nhãn hạn dùng và soát hai lần mỗi tuần',
          2,
          'ops',
        ),
        yearFix: Y('Kho ghi tay', 'Kho nhập xuất trên phần mềm đơn giản, cảnh báo hạn dùng', 'ops'),
      },
      {
        slug: 'ca-lam-va-tien-luong',
        title: 'Ca làm và tiền lương',
        summary: 'Xếp ca, chấm công, lương và thưởng.',
        health: ['Giờ làm dư so với giờ khách', '12%', '6%'],
        steps: [
          ['Xếp ca', 'Quản lý', 'Bảng ca'],
          ['Chấm công', 'Quản lý', 'Sổ chấm công'],
          ['Tính lương', 'Kế toán', 'Bảng lương'],
          ['Chia thưởng', 'Chủ doanh nghiệp', 'Quy định miệng'],
        ],
        gap: {
          step: 1,
          type: 'mispriced_risk',
          title: 'Xếp ca đều nhau dù giờ khách đông không đều',
          leakPct: 0.02,
          hours: 8,
        },
        weekFix: W(
          'Mỗi giờ cùng số người',
          'Xếp thêm người giờ cao điểm, bớt người giờ vắng',
          'Ghi giờ đông nhất 7 ngày và sửa bảng ca',
          2,
          'ops',
        ),
        yearFix: Y('Thưởng theo doanh thu thô', 'Thưởng theo lãi thật của điểm bán', 'lead'),
      },
    ],
    duties: [
      {
        flow: 1,
        owner: 'finance',
        stepA: 'Nhận tiền mặt',
        stepB: 'Giảm giá và hủy món',
        risk: 'Người nhận tiền cũng tự hủy món nên khó phát hiện lấy tiền.',
        rule: 'Quản lý xem báo cáo hủy món mỗi cuối ca và ký.',
      },
    ],
    hazard: {
      owner: 'ops',
      rule: 'Thưởng quản lý theo doanh thu thô của điểm bán',
      hazard: 'Quản lý giảm giá mạnh để kéo doanh thu, lãi thật giảm.',
      formula: 'Thưởng = tỷ lệ × lãi gộp điểm bán sau hao hụt; có trần giảm giá.',
    },
    warn: {
      sales: {
        indicator: 'Số khách quay lại trong 30 ngày',
        yellow: 'Dưới 30%',
        red: 'Dưới 20%',
        action: 'Gửi ưu đãi cho khách cũ và gọi hỏi 10 khách lâu chưa quay lại.',
      },
      ops: {
        indicator: 'Hao hụt nguyên liệu trên giá vốn',
        yellow: 'Trên 4%',
        red: 'Trên 6%',
        action: 'Kiểm kho toàn bộ và cân lại định lượng món.',
      },
      finance: {
        indicator: 'Tiền mặt còn lại tính theo ngày chi phí',
        yellow: 'Dưới 30 ngày',
        red: 'Dưới 15 ngày',
        action: 'Dừng nhập hàng ngoài danh mục bán chạy.',
      },
    },
    bets: [
      {
        title: 'Mở thêm điểm bán',
        assumption: 'Điểm mới đạt hòa vốn trong 6 tháng với doanh thu theo điểm hiện tại.',
        stage1: 'Mở quầy mang đi hoặc điểm nhỏ thử 12 tuần',
        capShare: 0.04,
        gate: 'Doanh thu tuần có đạt 70% điểm cũ không?',
        scale: 'Đạt 70% sau 12 tuần thì mở điểm đầy đủ',
        stage2: 'Mở điểm bán đầy đủ',
        kill: 'Dưới 50% sau 12 tuần thì đóng, giữ thiết bị',
      },
    ],
    whale: {
      good: [
        ['Món bán chạy giờ trưa', 150e6],
        ['Khách đặt mang đi quen', 110e6],
        ['Combo văn phòng', 80e6],
      ],
      bad: [
        ['Món hao hụt cao', -60e6],
        ['Giảm giá cuối ca', -45e6],
        ['Món ít người gọi tồn nguyên liệu', -35e6],
      ],
    },
  },
  wholesale: {
    topCustomerPct: 30,
    flows: [
      {
        slug: 'don-dai-ly-toi-thu-tien',
        title: 'Đơn đại lý tới thu tiền',
        summary: 'Từ lúc đại lý đặt hàng tới khi công nợ được thu.',
        health: ['Nợ đại lý quá hạn', '24% tổng nợ', '10%'],
        steps: [
          ['Đại lý đặt hàng', 'Đại lý', 'Tin nhắn Zalo'],
          ['Kiểm hạn mức nợ', 'Kinh doanh', 'Sổ công nợ'],
          ['Xuất kho', 'Thủ kho', 'Phiếu xuất'],
          ['Giao hàng và ký nhận', 'Tài xế giao hàng', 'Phiếu ký nhận'],
          ['Thu công nợ', 'Kế toán', 'Sao kê'],
        ],
        gap: {
          step: 2,
          type: 'missing_gate',
          title: 'Xuất chịu vượt hạn mức nợ mà kho vẫn xuất',
          leakPct: 0.02,
        },
        gate: { step: 2, label: 'Khóa xuất kho khi nợ vượt hạn mức đại lý' },
        weekFix: W(
          'Kho xuất theo đơn đại lý',
          'Đại lý nợ vượt hạn mức thì kho chỉ xuất khi chủ cho phép',
          'Lập danh sách hạn mức nợ 10 đại lý lớn và đưa thủ kho',
          2,
          'finance',
        ),
        yearFix: Y(
          'Hạn mức nợ trong đầu kinh doanh',
          'Hạn mức theo lịch sử trả của từng đại lý',
          'finance',
        ),
      },
      {
        slug: 'nhap-hang-toi-thanh-toan-si',
        title: 'Nhập hàng tới thanh toán',
        summary: 'Dự báo, đặt hàng, nhận hàng và trả nhà cung cấp.',
        health: ['Hàng tồn quá 90 ngày', '18% giá trị tồn', '8%'],
        steps: [
          ['Dự báo nhu cầu', 'Mua hàng', 'Bảng Excel'],
          ['Đặt hàng', 'Mua hàng', 'Đơn mua'],
          ['Nhận và kiểm', 'Thủ kho', 'Phiếu nhập'],
          ['Thanh toán nhà cung cấp', 'Kế toán', 'Phiếu chi'],
        ],
        gap: {
          step: 1,
          type: 'manual_excel',
          title: 'Dự báo bằng Excel rời nên tồn mặt hàng chậm tăng dần',
          leakPct: 0.015,
          hours: 5,
        },
        weekFix: W(
          'Đặt theo cảm giác mặt hàng bán chạy',
          'Đặt trong mức tồn tối đa theo mặt hàng',
          'Đặt mức tồn tối đa cho 20 mặt hàng chính',
          3,
          'ops',
        ),
        yearFix: Y(
          'Tồn không ai theo dõi tuổi',
          'Báo cáo tuổi tồn hằng tuần, giảm giá hàng trên 60 ngày',
          'ops',
        ),
      },
      {
        slug: 'kho-va-giao-hang',
        title: 'Kho và giao hàng',
        summary: 'Soạn hàng, lên xe, giao và nhận hàng trả.',
        health: ['Đơn giao sai hoặc thiếu', '3,5%', '1%'],
        steps: [
          ['Soạn hàng theo đơn', 'Thủ kho', 'Phiếu xuất'],
          ['Đối chiếu trước khi lên xe', 'Thủ kho', 'Ghi tay'],
          ['Giao hàng', 'Tài xế giao hàng', 'Phiếu giao'],
          ['Ký nhận và nhận hàng trả', 'Tài xế giao hàng', 'Chữ ký đại lý'],
        ],
        gap: {
          step: 2,
          type: 'handoff',
          title: 'Không đối chiếu trước khi lên xe nên giao sai, hàng trả về',
          leakPct: 0.01,
          hours: 4,
        },
        weekFix: W(
          'Soạn xong là lên xe',
          'Một người khác đếm lại trước khi lên xe',
          'Phân người đếm lại và ký phiếu xuất',
          2,
          'ops',
        ),
        yearFix: Y('Ký nhận giấy', 'Ký nhận có ảnh gửi nhóm Zalo', 'ops'),
      },
      {
        slug: 'cong-no-dai-ly-va-tien-mat',
        title: 'Công nợ đại lý và tiền mặt',
        summary: 'Đối chiếu, nhắc nợ, chiết khấu và thu tiền.',
        health: ['Ngày thu nợ trung bình', '41 ngày', '30 ngày'],
        steps: [
          ['Đối chiếu công nợ', 'Kế toán', 'Bảng công nợ'],
          ['Nhắc nợ', 'Kế toán', 'Tin nhắn'],
          ['Tính chiết khấu cuối kỳ', 'Kế toán', 'Bảng tính'],
          ['Thu tiền', 'Kế toán', 'Sao kê'],
        ],
        gap: {
          step: 3,
          type: 'mispriced_risk',
          title: 'Chiết khấu cuối kỳ không tính vào giá nên lãi thật thấp hơn tưởng',
          leakPct: 0.018,
        },
        weekFix: W(
          'Chiết khấu tính khi cuối kỳ',
          'Trừ chiết khấu dự kiến vào lãi từng đơn ngay từ đầu',
          'Thêm cột chiết khấu dự kiến vào bảng giá đại lý',
          2,
          'finance',
        ),
        yearFix: Y(
          'Chiết khấu theo thương lượng từng lần',
          'Bảng chiết khấu theo sản lượng và ngày trả',
          'sales',
        ),
      },
    ],
    duties: [
      {
        flow: 1,
        owner: 'sales',
        stepA: 'Nhận đơn đại lý',
        stepB: 'Duyệt hạn mức nợ',
        risk: 'Người ăn thưởng đơn cũng tự duyệt nợ nên dễ nới hạn mức.',
        rule: 'Hạn mức vượt do chủ hoặc kế toán duyệt, nhân viên kinh doanh không tự nới.',
      },
    ],
    hazard: {
      owner: 'sales',
      rule: 'Thưởng kinh doanh theo doanh số xuất kho',
      hazard: 'Đẩy hàng cho đại lý yếu, nợ xấu tăng.',
      formula: 'Thưởng = tỷ lệ × lãi gộp đã thu tiền; đại lý nợ quá hạn thì trừ vào thưởng.',
    },
    warn: {
      sales: {
        indicator: 'Số đại lý đặt lại trong 30 ngày',
        yellow: 'Giảm 10% so với tháng trước',
        red: 'Giảm 20%',
        action: 'Gọi 10 đại lý lớn nhất hỏi lý do và chào mức hỗ trợ.',
      },
      ops: {
        indicator: 'Đơn giao sai hoặc thiếu',
        yellow: 'Trên 2%',
        red: 'Trên 4%',
        action: 'Đếm lại 100% đơn trong một tuần.',
      },
      finance: {
        indicator: 'Nợ đại lý quá hạn trên tổng nợ',
        yellow: 'Trên 15%',
        red: 'Trên 25%',
        action: 'Khóa xuất cho đại lý quá hạn tới khi có lịch trả.',
      },
    },
    bets: [
      {
        title: 'Mở thêm khu vực phân phối',
        assumption: 'Có 5 đại lý chịu nhập đều ở khu vực mới.',
        stage1: 'Giao thử 8 tuần với 5 đại lý, bán trả ngay',
        capShare: 0.02,
        gate: 'Có đại lý nào đặt lại lần hai không?',
        scale: 'Ba trên năm đại lý đặt lại thì mở rộng',
        stage2: 'Mở rộng khu vực với hạn mức nợ',
        kill: 'Dưới hai đại lý đặt lại thì dừng',
      },
    ],
    whale: {
      good: [
        ['Đại lý lớn trả đúng hạn', 300e6],
        ['Đại lý đặt đều hằng tuần', 170e6],
        ['Mặt hàng lãi cao quay nhanh', 120e6],
      ],
      bad: [
        ['Đại lý nợ quá 60 ngày', -140e6],
        ['Mặt hàng tồn trên 90 ngày', -90e6],
        ['Đơn nhỏ giao xa', -50e6],
      ],
    },
  },
  construction: {
    topCustomerPct: 40,
    flows: [
      {
        slug: 'hop-dong-toi-nghiem-thu-thu-tien',
        title: 'Hợp đồng tới nghiệm thu thu tiền',
        summary: 'Từ báo giá, ký hợp đồng, tạm ứng, thi công tới nghiệm thu và thu tiền.',
        health: ['Ngày thu tiền sau nghiệm thu', '55 ngày', '30 ngày'],
        steps: [
          ['Báo giá theo bản vẽ', 'Kinh doanh', 'Bảng dự toán'],
          ['Ký hợp đồng và nhận tạm ứng', 'Chủ doanh nghiệp', 'Hợp đồng'],
          ['Thi công', 'Chỉ huy công trình', 'Nhật ký công trình'],
          ['Phát sinh ngoài hợp đồng', 'Chỉ huy công trình', 'Tin nhắn Zalo'],
          ['Nghiệm thu và quyết toán', 'Kế toán', 'Biên bản nghiệm thu'],
        ],
        gap: {
          step: 4,
          type: 'missing_gate',
          title: 'Làm phát sinh khi chưa có chủ đầu tư ký xác nhận',
          leakPct: 0.04,
        },
        gate: { step: 4, label: 'Phát sinh phải có biên bản ký trước khi làm' },
        weekFix: W(
          'Làm phát sinh theo lời nói của chủ đầu tư',
          'Phát sinh ghi biên bản và chữ ký trước khi làm',
          'In mẫu biên bản phát sinh và đưa mỗi chỉ huy công trình',
          1,
          'ops',
        ),
        yearFix: Y(
          'Dự toán theo kinh nghiệm một người',
          'Dự toán theo định mức và dự phòng 5% mỗi hạng mục',
          'finance',
        ),
      },
      {
        slug: 'mua-vat-tu-toi-cong-trinh',
        title: 'Mua vật tư tới công trình',
        summary: 'Dự toán vật tư, đặt hàng, giao và nhận tại công trình.',
        health: ['Hao hụt vật tư', '7%', '4%'],
        steps: [
          ['Lập dự toán vật tư hạng mục', 'Chỉ huy công trình', 'Bảng dự toán'],
          ['Đặt hàng', 'Mua hàng', 'Đơn mua'],
          ['Giao hàng tới công trình', 'Nhà cung cấp', 'Phiếu giao'],
          ['Nhận và kiểm', 'Thủ kho công trình', 'Ghi tay'],
        ],
        gap: {
          step: 4,
          type: 'missing_gate',
          title: 'Nhận vật tư không đối chiếu định mức nên hao hụt không ai nhận',
          leakPct: 0.025,
        },
        gate: { step: 4, label: 'Nhận vật tư đối chiếu định mức hạng mục' },
        weekFix: W(
          'Nhận theo phiếu giao',
          'Đối chiếu phiếu giao với định mức hạng mục khi nhận',
          'Lập định mức vật tư cho 3 hạng mục đang làm',
          3,
          'ops',
        ),
        yearFix: Y(
          'Mỗi công trình tự mua',
          'Giá khung với nhà cung cấp chính cho mọi công trình',
          'finance',
        ),
      },
      {
        slug: 'nhan-cong-va-nha-thau-phu',
        title: 'Nhân công và nhà thầu phụ',
        summary: 'Giao khoán, chấm công, nghiệm thu khối lượng và trả tiền.',
        health: ['Tiền trả trước khối lượng', '18% giá trị khoán', '5%'],
        steps: [
          ['Giao khoán', 'Chỉ huy công trình', 'Hợp đồng khoán'],
          ['Chấm công và khối lượng', 'Chỉ huy công trình', 'Sổ chấm công'],
          ['Nghiệm thu khối lượng', 'Giám sát', 'Biên bản'],
          ['Thanh toán đợt', 'Kế toán', 'Phiếu chi'],
        ],
        gap: {
          step: 4,
          type: 'sod_conflict',
          title: 'Người giao khoán cũng là người đề nghị trả tiền',
          leakPct: 0.015,
        },
        gate: { step: 3, label: 'Chỉ trả theo khối lượng đã nghiệm thu' },
        weekFix: W(
          'Trả tiền theo đề nghị chỉ huy',
          'Trả theo biên bản nghiệm thu khối lượng, người nghiệm thu khác người giao khoán',
          'Phân một người nghiệm thu độc lập cho mỗi công trình',
          2,
          'lead',
        ),
        yearFix: Y('Giao khoán miệng', 'Hợp đồng khoán chuẩn có mốc nghiệm thu', 'ops'),
      },
      {
        slug: 'dong-tien-cong-trinh',
        title: 'Dòng tiền công trình',
        summary: 'Tạm ứng, thanh toán đợt, giữ lại bảo hành và chi phí chung.',
        health: ['Tiền công trình này bù công trình khác', '22%', '0%'],
        steps: [
          ['Nhận tạm ứng', 'Kế toán', 'Phiếu thu'],
          ['Chi theo công trình', 'Kế toán', 'Sổ chung'],
          ['Đề nghị thanh toán đợt', 'Chỉ huy công trình', 'Hồ sơ đợt'],
          ['Giữ lại bảo hành', 'Kế toán', 'Bảng theo dõi'],
        ],
        gap: {
          step: 2,
          type: 'manual_excel',
          title: 'Tiền các công trình chung một sổ, không biết công trình nào lãi',
          leakPct: 0.02,
          hours: 6,
        },
        weekFix: W(
          'Một sổ tiền chung',
          'Mỗi công trình một tờ ghi thu chi riêng, chủ xem cuối tuần',
          'Mở sổ thu chi riêng cho 3 công trình lớn nhất',
          3,
          'finance',
        ),
        yearFix: Y(
          'Chi phí chung chia theo cảm giác',
          'Chi phí chung chia theo giá trị hợp đồng mỗi công trình',
          'finance',
        ),
      },
    ],
    duties: [
      {
        flow: 3,
        owner: 'ops',
        stepA: 'Giao khoán nhân công',
        stepB: 'Đề nghị trả tiền',
        risk: 'Người giao khoán cũng là người đề nghị trả nên dễ khai khống khối lượng.',
        rule: 'Giám sát khác ký nghiệm thu khối lượng trước mỗi đợt trả.',
      },
    ],
    hazard: {
      owner: 'sales',
      rule: 'Thưởng theo giá trị hợp đồng ký',
      hazard: 'Nhận công trình giá thấp, phát sinh nhiều vẫn được thưởng.',
      formula:
        'Thưởng = tỷ lệ × lãi công trình đã nghiệm thu thu tiền, trừ phát sinh không được xác nhận.',
    },
    warn: {
      sales: {
        indicator: 'Giá trị hợp đồng đang chờ ký',
        yellow: 'Dưới 2 tháng doanh thu',
        red: 'Dưới 1 tháng',
        action: 'Chủ gọi 5 chủ đầu tư cũ hỏi công trình tiếp theo.',
      },
      ops: {
        indicator: 'Hao hụt vật tư so với định mức',
        yellow: 'Trên 5%',
        red: 'Trên 8%',
        action: 'Dừng đặt vật tư cho tới khi đối chiếu xong.',
      },
      finance: {
        indicator: 'Tiền còn lại tính theo công trình đang làm',
        yellow: 'Dưới 30 ngày chi phí',
        red: 'Dưới 15 ngày',
        action: 'Dừng khởi công công trình mới chưa có tạm ứng.',
      },
    },
    bets: [
      {
        title: 'Nhận công trình lớn gấp đôi',
        assumption: 'Đủ tiền ứng vốn 3 tháng và đủ chỉ huy công trình giỏi.',
        stage1: 'Nhận một hạng mục của công trình lớn',
        capShare: 0.03,
        gate: 'Chủ đầu tư có thanh toán đợt đầu đúng hạn không?',
        scale: 'Đợt đầu đúng hạn thì nhận phần còn lại',
        stage2: 'Nhận toàn bộ công trình',
        kill: 'Chậm trả đợt đầu quá 30 ngày thì dừng nhận thêm',
      },
    ],
    whale: {
      good: [
        ['Chủ đầu tư trả đúng đợt', 500e6],
        ['Công trình dân dụng lặp lại', 280e6],
        ['Bảo trì định kỳ', 90e6],
      ],
      bad: [
        ['Công trình phát sinh không được ký', -200e6],
        ['Chủ đầu tư chậm nghiệm thu', -120e6],
        ['Công trình xa nhiều vận chuyển', -70e6],
      ],
    },
  },
  b2b_services: {
    topCustomerPct: 33,
    flows: [
      {
        slug: 'khach-tiem-nang-toi-ky-hop-dong',
        title: 'Khách tiềm năng tới ký hợp đồng',
        summary: 'Từ lần liên hệ đầu tới khi hợp đồng được ký.',
        health: ['Ngày từ liên hệ tới ký', '38 ngày', '25 ngày'],
        steps: [
          ['Khách để lại thông tin', 'Khách hàng', 'Biểu mẫu'],
          ['Tư vấn ban đầu', 'Kinh doanh', 'Ghi chú cuộc gọi'],
          ['Báo giá', 'Kinh doanh', 'Văn bản báo giá'],
          ['Ký hợp đồng', 'Chủ doanh nghiệp', 'Hợp đồng'],
        ],
        gap: {
          step: 2,
          type: 'mispriced_risk',
          title: 'Tư vấn miễn phí kéo dài, phạm vi chưa chốt',
          leakPct: 0.03,
          hours: 8,
        },
        weekFix: W(
          'Tư vấn không giới hạn trước khi báo giá',
          'Tư vấn ban đầu tối đa 2 giờ, sau đó chốt phạm vi viết ra',
          'Viết mẫu phạm vi công việc một trang',
          3,
          'sales',
        ),
        yearFix: Y('Báo giá theo từng khách', 'Ba gói dịch vụ chuẩn có giá rõ', 'sales'),
      },
      {
        slug: 'thuc-hien-du-an',
        title: 'Thực hiện dự án',
        summary: 'Khởi động, giao việc, báo cáo và nghiệm thu.',
        health: ['Dự án làm quá phạm vi', '35%', '15%'],
        steps: [
          ['Họp khởi động', 'Quản lý dự án', 'Biên bản'],
          ['Giao việc cho chuyên viên', 'Quản lý dự án', 'Tin nhắn'],
          ['Làm và báo cáo tiến độ', 'Chuyên viên', 'Báo cáo tuần'],
          ['Khách yêu cầu thêm', 'Khách hàng', 'Email'],
          ['Nghiệm thu', 'Quản lý dự án', 'Biên bản nghiệm thu'],
        ],
        gap: {
          step: 4,
          type: 'missing_gate',
          title: 'Nhận yêu cầu thêm mà không báo giá thêm',
          leakPct: 0.035,
          hours: 10,
        },
        gate: { step: 4, label: 'Yêu cầu ngoài phạm vi phải có báo giá thêm được duyệt' },
        weekFix: W(
          'Làm thêm cho khách vì ngại',
          'Yêu cầu ngoài phạm vi đều gửi báo giá thêm trước khi làm',
          'Gửi mẫu báo giá thêm cho các quản lý dự án',
          1,
          'ops',
        ),
        yearFix: Y('Phạm vi dự án nằm trong đầu', 'Phạm vi viết ra, khách ký ở đầu dự án', 'ops'),
      },
      {
        slug: 'tinh-gio-va-xuat-hoa-don',
        title: 'Tính giờ và xuất hóa đơn',
        summary: 'Ghi giờ làm, tổng hợp và xuất hóa đơn.',
        health: ['Giờ làm không ghi', '14%', '3%'],
        steps: [
          ['Ghi giờ làm', 'Chuyên viên', 'Bảng giờ'],
          ['Tổng hợp giờ cuối tháng', 'Quản lý dự án', 'Bảng tính'],
          ['Xuất hóa đơn', 'Kế toán', 'Hóa đơn'],
          ['Thu tiền', 'Kế toán', 'Sao kê'],
        ],
        gap: {
          step: 1,
          type: 'manual_excel',
          title: 'Ghi giờ cuối tháng nên thiếu giờ và thiếu tiền',
          leakPct: 0.02,
          hours: 6,
        },
        weekFix: W(
          'Ghi giờ vào cuối tháng',
          'Ghi giờ cuối mỗi ngày, quản lý soát mỗi thứ Sáu',
          'Đặt giờ ghi công việc 17 giờ mỗi ngày',
          2,
          'ops',
        ),
        yearFix: Y('Hóa đơn phụ thuộc trí nhớ', 'Hóa đơn tự lập từ bảng giờ', 'finance'),
      },
      {
        slug: 'thu-tien-va-luong',
        title: 'Thu tiền và lương',
        summary: 'Nhắc, thu tiền, lương chuyên viên và thưởng.',
        health: ['Ngày thu tiền trung bình', '47 ngày', '30 ngày'],
        steps: [
          ['Nhắc khách trả', 'Kế toán', 'Tin nhắn'],
          ['Thu tiền', 'Kế toán', 'Sao kê'],
          ['Trả lương', 'Kế toán', 'Bảng lương'],
          ['Chia thưởng', 'Chủ doanh nghiệp', 'Quy định miệng'],
        ],
        gap: {
          step: 4,
          type: 'mispriced_risk',
          title: 'Thưởng theo doanh thu ký, không theo tiền đã thu',
          leakPct: 0.015,
        },
        weekFix: W(
          'Thưởng ngay khi ký hợp đồng',
          'Thưởng chia theo đợt thu tiền thật',
          'Viết lại quy định thưởng theo tiền đã thu',
          2,
          'lead',
        ),
        yearFix: Y(
          'Nhắc nợ khi nhớ ra',
          'Lịch nhắc cố định 3 mốc: 3 ngày trước hạn, đúng hạn, quá 7 ngày',
          'finance',
        ),
      },
    ],
    duties: [
      {
        flow: 4,
        owner: 'finance',
        stepA: 'Xuất hóa đơn',
        stepB: 'Thu tiền và ghi sổ',
        risk: 'Một người xuất hóa đơn và nhận tiền nên sai sót khó thấy.',
        rule: 'Chủ đối chiếu hóa đơn đã xuất với sao kê mỗi cuối tuần.',
      },
    ],
    hazard: {
      owner: 'sales',
      rule: 'Thưởng theo giá trị hợp đồng ký',
      hazard: 'Ký dự án giá thấp, phạm vi rộng vì ký là có thưởng.',
      formula: 'Thưởng chia 50% khi ký và 50% khi thu đủ tiền, trừ giờ làm quá phạm vi.',
    },
    warn: {
      sales: {
        indicator: 'Giá trị báo giá đang chờ khách',
        yellow: 'Dưới 2 tháng doanh thu',
        red: 'Dưới 1 tháng',
        action: 'Gọi lại 10 báo giá đang treo trong tuần.',
      },
      ops: {
        indicator: 'Giờ làm vượt giờ đã báo',
        yellow: 'Trên 15%',
        red: 'Trên 30%',
        action: 'Dừng làm thêm, gửi báo giá thêm cho khách.',
      },
      finance: {
        indicator: 'Tiền chưa thu quá 45 ngày',
        yellow: 'Trên 15%',
        red: 'Trên 25%',
        action: 'Tạm dừng dự án mới của khách nợ quá hạn.',
      },
    },
    bets: [
      {
        title: 'Ra gói dịch vụ chuẩn mới',
        assumption: 'Ít nhất 5 khách cũ sẵn sàng mua gói chuẩn.',
        stage1: 'Bán thử cho 5 khách cũ trong 8 tuần',
        capShare: 0.02,
        gate: 'Có ít nhất 3 khách mua không?',
        scale: 'Ba khách mua thì mở bán rộng',
        stage2: 'Chào gói cho toàn bộ khách',
        kill: 'Dưới 2 khách mua thì dừng',
      },
    ],
    whale: {
      good: [
        ['Khách hợp đồng năm', 400e6],
        ['Khách gói chuẩn', 220e6],
        ['Dự án lặp lại', 150e6],
      ],
      bad: [
        ['Dự án làm quá phạm vi', -160e6],
        ['Khách trả sau 60 ngày', -100e6],
        ['Dự án giá thấp để lấy khách', -70e6],
      ],
    },
  },
  education: {
    topCustomerPct: 8,
    flows: [
      {
        slug: 'tuyen-sinh-toi-nhap-hoc',
        title: 'Tuyển sinh tới nhập học',
        summary: 'Từ khi phụ huynh hỏi tới khi học viên đóng phí nhập học.',
        health: ['Tỷ lệ học thử chuyển nhập học', '35%', '50%'],
        steps: [
          ['Phụ huynh hỏi thông tin', 'Phụ huynh', 'Tin nhắn Zalo'],
          ['Tư vấn', 'Tư vấn tuyển sinh', 'Ghi chú'],
          ['Học thử', 'Giáo viên', 'Phiếu học thử'],
          ['Đăng ký và đóng phí', 'Tư vấn tuyển sinh', 'Phiếu thu'],
        ],
        gap: {
          step: 3,
          type: 'handoff',
          title: 'Học thử xong không ai liên hệ lại trong 72 giờ',
          leakPct: 0.03,
          hours: 5,
        },
        weekFix: W(
          'Học thử xong để phụ huynh tự quyết',
          'Gọi lại phụ huynh trong 72 giờ sau học thử',
          'Lập danh sách học thử và giao một người gọi lại',
          3,
          'sales',
        ),
        yearFix: Y(
          'Tư vấn bằng trí nhớ',
          'Bảng theo dõi từng phụ huynh từ hỏi tới đóng phí',
          'sales',
        ),
      },
      {
        slug: 'thu-hoc-phi',
        title: 'Thu học phí',
        summary: 'Lập danh sách, nhắc, thu và hoàn phí.',
        health: ['Học phí nợ quá 15 ngày', '9% học phí tháng', '3%'],
        steps: [
          ['Lập danh sách phải thu', 'Kế toán', 'Bảng Excel'],
          ['Nhắc phụ huynh', 'Kế toán', 'Tin nhắn'],
          ['Thu và ghi sổ', 'Kế toán', 'Phiếu thu'],
          ['Hoàn phí', 'Chủ doanh nghiệp', 'Thỏa thuận miệng'],
        ],
        gap: {
          step: 4,
          type: 'missing_gate',
          title: 'Hoàn phí theo thỏa thuận miệng, không có quy định',
          leakPct: 0.01,
        },
        gate: { step: 4, label: 'Hoàn phí theo quy định viết sẵn, chủ duyệt' },
        weekFix: W(
          'Hoàn phí tùy từng trường hợp',
          'Quy định hoàn phí một trang gửi phụ huynh khi đăng ký',
          'Viết quy định hoàn phí một trang',
          2,
          'finance',
        ),
        yearFix: Y(
          'Nhắc học phí khi nhớ ra',
          'Lịch nhắc cố định trước hạn 3 ngày, đúng hạn, quá hạn 7 ngày',
          'finance',
        ),
      },
      {
        slug: 'xep-lop-va-giao-vien',
        title: 'Xếp lớp và giáo viên',
        summary: 'Xếp lớp, lịch dạy, dạy thay và điểm danh.',
        health: ['Lớp dưới ngưỡng sĩ số', '28%', '10%'],
        steps: [
          ['Xếp lớp theo trình độ', 'Quản lý đào tạo', 'Bảng xếp lớp'],
          ['Xếp lịch giáo viên', 'Quản lý đào tạo', 'Bảng lịch'],
          ['Dạy thay', 'Giáo viên', 'Tin nhắn'],
          ['Điểm danh', 'Giáo viên', 'Sổ điểm danh'],
        ],
        gap: {
          step: 1,
          type: 'mispriced_risk',
          title: 'Mở lớp ít học viên mà vẫn trả đủ giờ giáo viên',
          leakPct: 0.025,
        },
        weekFix: W(
          'Lớp nào cũng mở',
          'Đặt ngưỡng sĩ số mở lớp, dưới ngưỡng thì ghép lớp',
          'Đặt ngưỡng sĩ số mở lớp và báo trước 1 tuần',
          2,
          'ops',
        ),
        yearFix: Y('Điểm danh giấy', 'Điểm danh điện tử, tự báo lớp vắng', 'ops'),
      },
      {
        slug: 'luong-giao-vien-va-chi-phi-co-so',
        title: 'Lương giáo viên và chi phí cơ sở',
        summary: 'Chấm giờ dạy, lương và thuê mặt bằng.',
        health: ['Chênh giờ trả và giờ dạy', '6%', '1%'],
        steps: [
          ['Chấm giờ dạy', 'Quản lý đào tạo', 'Sổ giờ'],
          ['Tính lương giáo viên', 'Kế toán', 'Bảng lương'],
          ['Chi phí cơ sở', 'Kế toán', 'Hóa đơn'],
        ],
        gap: {
          step: 2,
          type: 'manual_excel',
          title: 'Trả theo giờ cam kết, không đối chiếu giờ dạy thật',
          leakPct: 0.015,
          hours: 4,
        },
        weekFix: W(
          'Trả lương theo giờ cam kết',
          'Đối chiếu giờ dạy thật với sổ điểm danh trước khi trả',
          'Đối chiếu giờ dạy tháng này với sổ điểm danh',
          2,
          'finance',
        ),
        yearFix: Y(
          'Lương giáo viên thỏa thuận riêng',
          'Bảng lương theo giờ dạy thật và sĩ số',
          'finance',
        ),
      },
    ],
    duties: [
      {
        flow: 2,
        owner: 'finance',
        stepA: 'Thu học phí tiền mặt',
        stepB: 'Ghi sổ học phí',
        risk: 'Một người thu tiền mặt và ghi sổ nên khó phát hiện thiếu.',
        rule: 'Mỗi cuối tuần quản lý đối chiếu phiếu thu với sổ và sao kê.',
      },
    ],
    hazard: {
      owner: 'sales',
      rule: 'Thưởng tư vấn theo số học viên đăng ký',
      hazard: 'Tư vấn hứa quá mức để chốt, học viên nghỉ sớm.',
      formula: 'Thưởng chia 50% khi đăng ký và 50% khi học viên học đủ 2 tháng.',
    },
    warn: {
      sales: {
        indicator: 'Số học thử mỗi tuần',
        yellow: 'Dưới 8',
        red: 'Dưới 4',
        action: 'Gọi lại 20 phụ huynh đã hỏi và mở thêm buổi học thử cuối tuần.',
      },
      ops: {
        indicator: 'Lớp dưới ngưỡng sĩ số',
        yellow: 'Trên 20% số lớp',
        red: 'Trên 35%',
        action: 'Ghép lớp trước khi mở khóa mới.',
      },
      finance: {
        indicator: 'Học phí nợ quá 15 ngày',
        yellow: 'Trên 5%',
        red: 'Trên 10%',
        action: 'Gọi phụ huynh trong 48 giờ, tạm dừng học bù cho tới khi có lịch đóng.',
      },
    },
    bets: [
      {
        title: 'Mở thêm khóa hoặc cơ sở',
        assumption: 'Có ít nhất 20 phụ huynh quan tâm khóa mới.',
        stage1: 'Mở lớp thử 8 tuần với sĩ số tối thiểu',
        capShare: 0.03,
        gate: 'Lớp thử có đủ sĩ số tối thiểu không?',
        scale: 'Đủ sĩ số hai khóa liền thì mở rộng',
        stage2: 'Mở khóa hoặc cơ sở mới',
        kill: 'Dưới 60% sĩ số tối thiểu thì ngừng',
      },
    ],
    whale: {
      good: [
        ['Khóa dài hạn học viên cũ', 160e6],
        ['Học viên giới thiệu', 90e6],
        ['Lớp đủ sĩ số', 70e6],
      ],
      bad: [
        ['Lớp ít học viên', -60e6],
        ['Học viên nợ phí', -40e6],
        ['Giờ dạy thay không thu', -25e6],
      ],
    },
  },
  healthcare: {
    topCustomerPct: 10,
    flows: [
      {
        slug: 'dat-lich-toi-thanh-toan',
        title: 'Đặt lịch tới thanh toán',
        summary: 'Từ khi khách đặt lịch tới khi thanh toán xong.',
        health: ['Tỷ lệ khách hẹn bỏ', '15%', '7%'],
        steps: [
          ['Khách đặt lịch', 'Khách hàng', 'Tin nhắn Zalo'],
          ['Đón và đăng ký', 'Lễ tân', 'Sổ đăng ký'],
          ['Khám', 'Bác sĩ', 'Hồ sơ khám'],
          ['Chỉ định dịch vụ', 'Bác sĩ', 'Phiếu chỉ định'],
          ['Thanh toán', 'Thu ngân', 'Phiếu thu'],
        ],
        gap: {
          step: 4,
          type: 'handoff',
          title: 'Chỉ định không được chuyển hết sang thu ngân nên thiếu thu',
          leakPct: 0.02,
        },
        gate: { step: 5, label: 'Thu ngân đối chiếu phiếu chỉ định với phiếu thu' },
        weekFix: W(
          'Chỉ định chuyển bằng miệng',
          'Phiếu chỉ định có số, thu ngân đối chiếu trước khi in phiếu thu',
          'Đánh số phiếu chỉ định và đối chiếu cuối ngày',
          2,
          'finance',
        ),
        yearFix: Y('Nhắc lịch khi nhớ ra', 'Nhắc lịch tự động 24 giờ trước hẹn', 'ops'),
      },
      {
        slug: 'thuoc-va-vat-tu',
        title: 'Thuốc và vật tư',
        summary: 'Nhập, theo dõi hạn dùng, xuất và kiểm kho.',
        health: ['Thuốc hết hạn bỏ đi', '2,5% giá trị tồn', '1%'],
        steps: [
          ['Nhập thuốc và vật tư', 'Dược sĩ', 'Phiếu nhập'],
          ['Theo dõi hạn dùng', 'Dược sĩ', 'Sổ ghi tay'],
          ['Xuất dùng', 'Điều dưỡng', 'Phiếu xuất'],
          ['Kiểm kho', 'Dược sĩ', 'Sổ kho'],
        ],
        gap: {
          step: 2,
          type: 'manual_excel',
          title: 'Theo dõi hạn dùng bằng sổ ghi tay nên hết hạn mới biết',
          leakPct: 0.01,
          hours: 3,
        },
        weekFix: W(
          'Soát hạn dùng khi nhớ ra',
          'Soát hạn dùng thứ Hai hằng tuần, thuốc còn 60 ngày dán nhãn',
          'Dán nhãn hạn dùng và soát mỗi thứ Hai',
          2,
          'ops',
        ),
        yearFix: Y('Sổ kho giấy', 'Kho nhập xuất trên phần mềm, cảnh báo hạn dùng', 'ops'),
      },
      {
        slug: 'ho-so-va-bao-hiem',
        title: 'Hồ sơ và bảo hiểm',
        summary: 'Lập hồ sơ, gửi bảo hiểm, đối chiếu và nhận tiền.',
        health: ['Hồ sơ bị trả lại', '12%', '4%'],
        steps: [
          ['Lập hồ sơ khám', 'Lễ tân', 'Hồ sơ giấy'],
          ['Kiểm hồ sơ trước khi gửi', 'Kế toán', 'Ghi tay'],
          ['Gửi bảo hiểm', 'Kế toán', 'Biểu mẫu'],
          ['Đối chiếu và nhận tiền', 'Kế toán', 'Sao kê'],
        ],
        gap: {
          step: 2,
          type: 'missing_gate',
          title: 'Gửi hồ sơ khi chưa kiểm nên bị trả lại, chậm tiền',
          leakPct: 0.015,
        },
        gate: { step: 2, label: 'Kiểm hồ sơ theo bảng 6 mục trước khi gửi' },
        weekFix: W(
          'Gửi hồ sơ ngay khi lập xong',
          'Kiểm bảng 6 mục trước khi gửi',
          'In bảng kiểm 6 mục và dán tại bàn kế toán',
          1,
          'finance',
        ),
        yearFix: Y(
          'Mỗi nơi bảo hiểm một cách làm',
          'Quy trình chuẩn cho từng nơi bảo hiểm',
          'finance',
        ),
      },
      {
        slug: 'nhan-su-va-ca-truc',
        title: 'Nhân sự và ca trực',
        summary: 'Xếp ca, chấm công, lương và giấy phép.',
        health: ['Giờ tăng ca', '14% giờ làm', '6%'],
        steps: [
          ['Xếp ca trực', 'Điều dưỡng trưởng', 'Bảng ca'],
          ['Chấm công', 'Điều dưỡng trưởng', 'Sổ chấm công'],
          ['Tính lương', 'Kế toán', 'Bảng lương'],
          ['Soát giấy phép hành nghề', 'Chủ doanh nghiệp', 'Ghi nhớ'],
        ],
        gap: {
          step: 1,
          type: 'mispriced_risk',
          title: 'Xếp ca đều nhau dù lượt khám đông không đều',
          leakPct: 0.02,
          hours: 6,
        },
        weekFix: W(
          'Mỗi ca cùng số người',
          'Xếp theo lượt khám của 4 tuần gần nhất',
          'Đếm lượt khám theo giờ 4 tuần và sửa bảng ca',
          2,
          'ops',
        ),
        yearFix: Y(
          'Giấy phép nhớ trong đầu',
          'Bảng hạn giấy phép của từng người, nhắc trước 60 ngày',
          'people',
        ),
      },
    ],
    duties: [
      {
        flow: 1,
        owner: 'finance',
        stepA: 'Thu tiền khám',
        stepB: 'Hủy phiếu thu',
        risk: 'Người thu cũng tự hủy phiếu nên khó phát hiện thất thoát.',
        rule: 'Phiếu hủy có chữ ký của người khác và chủ xem cuối ngày.',
      },
    ],
    hazard: {
      owner: 'ops',
      rule: 'Thưởng bác sĩ theo doanh thu dịch vụ chỉ định',
      hazard: 'Chỉ định nhiều hơn nhu cầu, khách phàn nàn.',
      formula:
        'Thưởng = tỷ lệ × lãi dịch vụ đã thu, trừ điểm khi khách phản ánh hoặc tái khám lỗi.',
    },
    warn: {
      sales: {
        indicator: 'Khách hẹn bỏ trong tuần',
        yellow: 'Trên 12%',
        red: 'Trên 20%',
        action: 'Gọi nhắc 100% lịch hẹn trước 24 giờ.',
      },
      ops: {
        indicator: 'Thuốc còn dưới 60 ngày hạn dùng',
        yellow: 'Trên 3% giá trị tồn',
        red: 'Trên 6%',
        action: 'Giảm giá hoặc trả lại nhà cung cấp lô sắp hết hạn.',
      },
      finance: {
        indicator: 'Hồ sơ bảo hiểm bị trả lại',
        yellow: 'Trên 8%',
        red: 'Trên 15%',
        action: 'Kiểm 100% hồ sơ trước khi gửi trong một tuần.',
      },
    },
    bets: [
      {
        title: 'Thêm dịch vụ mới',
        assumption: 'Có ít nhất 30 khách cũ có nhu cầu dịch vụ mới.',
        stage1: 'Chạy thử 8 tuần với thiết bị thuê',
        capShare: 0.03,
        gate: 'Có đủ khách đặt lịch tối thiểu mỗi tuần không?',
        scale: 'Đủ khách 4 tuần liền thì mua thiết bị',
        stage2: 'Mua thiết bị và mở dịch vụ chính thức',
        kill: 'Dưới 50% khách tối thiểu sau 8 tuần thì dừng',
      },
    ],
    whale: {
      good: [
        ['Gói khám định kỳ', 150e6],
        ['Khách tái khám', 100e6],
        ['Dịch vụ lãi cao', 80e6],
      ],
      bad: [
        ['Khách hẹn bỏ', -50e6],
        ['Thuốc hết hạn', -30e6],
        ['Hồ sơ bị trả lại', -40e6],
      ],
    },
  },
};

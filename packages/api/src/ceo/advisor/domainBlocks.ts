import type {
  CeoCompany,
  CeoSourceKind,
  CeoSwotItem,
  CeoStrategyBlocks,
} from 'librechat-data-provider';
import type { CeoDomainKey, DomainProfile, OwnerContext } from './domain';
import { formatMoney, formatNumber } from './numbers';

type Pair = [text: string, evidence: string];

interface DomainCopy {
  good: [name: string, note: string, payDays: number][];
  bad: [name: string, issue: string, lossPct: number][];
  comps: [name: string, edge: string, weakness: string, pressure: string][];
  loss: [customer: string, reason: string, lossPct: number][];
  takeaway: string;
  strengths: Pair[];
  weaknesses: Pair[];
  opportunities: Pair[];
  threats: Pair[];
  soAction: string;
  w1Hours: string;
  lateTrigger: string;
  lateAction: string;
}

const COPY: Partial<Record<CeoDomainKey, DomainCopy>> = {
  logistics: {
    good: [
      [
        'Chủ hàng ký hợp đồng chạy đều theo tháng',
        'Lịch xe ổn định, ghép được hàng hai chiều, thường trả trong 30 đến 45 ngày.',
        40,
      ],
      [
        'Khách xuất nhập khẩu trả theo chuyến',
        'Thanh toán nhanh sau giao, giá cước cao hơn khách forwarder lớn.',
        15,
      ],
    ],
    bad: [
      [
        'Xe chạy rỗng chiều về',
        'Đầu kéo về không hàng, vẫn tốn nhiên liệu, phí cầu đường và công lái xe.',
        0.06,
      ],
      [
        'Forwarder trả chậm trên 60 ngày',
        'Tiền nằm ở khách, doanh nghiệp phải ứng nhiên liệu và lương lái xe.',
        0.05,
      ],
    ],
    comps: [
      [
        'Đội xe cùng tuyến cảng',
        'Có nhiều đầu kéo nên nhận chuyến gấp được',
        'Chất lượng chứng từ và giờ giấc không đều',
        'Chào cước thấp hơn để giành chuyến của khách lớn.',
      ],
      [
        'Xe lẻ, chủ xe tự chạy',
        'Cước rất thấp, linh hoạt giờ giấc',
        'Không có hóa đơn, khó bảo đảm hàng',
        'Kéo giá cước chuyến lẻ xuống.',
      ],
      [
        'Forwarder tự có đội xe',
        'Giữ hàng của chính họ',
        'Không nhận chuyến của người khác lúc cao điểm',
        'Giảm lượng chuyến thuê ngoài của khách lớn.',
      ],
    ],
    loss: [
      [
        'Chuyến chiều về chạy rỗng',
        'Không ghép được hàng chiều về nên chi phí cả chuyến dồn vào chiều đi.',
        0.05,
      ],
      ['Khách đòi hạ cước', 'Đối thủ chào thấp hơn, mình chưa theo vì lãi gộp mỏng.', 0.02],
      ['Chuyến gấp bỏ lỡ', 'Hết xe trống vào cao điểm nên chuyển khách cho đội xe khác.', 0.015],
    ],
    takeaway:
      'Ưu tiên khách ký hợp đồng chạy đều và ghép hàng chiều về; khách nợ quá 60 ngày thì dừng nhận chuyến mới đến khi thanh toán.',
    strengths: [
      ['Có đội đầu kéo và khách chạy đều', 'Ước 40% doanh thu đến từ khách ký hợp đồng chạy đều.'],
      ['Đội lái xe quen tuyến cảng', 'Tài xế giữ lịch chạy ổn định, ít trễ giờ cắt máng.'],
    ],
    weaknesses: [
      [
        'Xe chạy rỗng chiều về và thu tiền chậm',
        'Xe về rỗng nhiều và forwarder trả chậm làm hụt lãi gộp.',
      ],
      [
        'Hao hụt nhiên liệu và bảo dưỡng chưa có định mức',
        'Chưa đo nhiên liệu từng xe nên khó phát hiện hao hụt.',
      ],
    ],
    opportunities: [
      [
        'Chủ hàng xuất nhập khẩu cần xe ổn định',
        'Mục tiêu tăng thêm doanh thu nếu ghép được hàng chiều về.',
      ],
      ['Chuyến chiều về cho nhà máy gần cảng', 'Hàng nội địa chiều về giúp giảm tỷ lệ chạy rỗng.'],
    ],
    threats: [
      [
        'Giá nhiên liệu và phí cầu đường tăng',
        'Nhiên liệu chiếm phần lớn giá vốn, tăng 5% là mất đáng kể lãi gộp.',
      ],
      ['Đối thủ chào cước thấp để giành khách lớn', 'Mất một khách lớn là mất cả lịch chạy đều.'],
    ],
    soAction:
      'Mời 5 khách chạy đều ký hợp đồng cả năm, đổi lại ưu tiên lịch xe và giá cước ổn định.',
    w1Hours: 'xe chạy rỗng và công nợ quá hạn',
    lateTrigger: 'Tỷ lệ xe chạy rỗng chiều về trên 35% hai tuần liên tiếp',
    lateAction:
      'Điều vận ghép hàng chiều về từ danh sách chủ hàng dự phòng và báo kết quả cuối tuần.',
  },
  b2b_services: {
    good: [
      [
        'Khách doanh nghiệp ký hợp đồng khung',
        'Việc lặp lại, giá cố định, thanh toán theo đợt.',
        30,
      ],
      ['Khách giới thiệu từ khách cũ', 'Ít tốn chi phí chào bán, tỷ lệ chốt cao.', 15],
    ],
    bad: [
      [
        'Dự án làm thêm ngoài hợp đồng',
        'Làm nhiều giờ nhưng không tính tiền, kéo lãi gộp xuống.',
        0.04,
      ],
      ['Khách nghiệm thu chậm', 'Giam tiền đợt cuối nhiều tháng.', 0.04],
    ],
    comps: [
      [
        'Công ty lớn có thương hiệu',
        'Danh tiếng và quy trình sẵn',
        'Giá cao, chậm với khách nhỏ',
        'Hạ giá để giành hợp đồng khung.',
      ],
      [
        'Freelancer giá thấp',
        'Giá mềm, linh hoạt',
        'Khó bảo đảm tiến độ lâu dài',
        'Kéo giá dự án nhỏ xuống.',
      ],
      [
        'Đội nội bộ của khách',
        'Hiểu việc của khách',
        'Thiếu chuyên môn sâu',
        'Giảm số hợp đồng ngoài.',
      ],
    ],
    loss: [
      ['Khách hỏi giá không chốt', 'Báo giá chậm quá 3 ngày nên khách chọn nơi khác.', 0.03],
      ['Dự án trễ tiến độ', 'Thiếu người phụ trách rõ ràng.', 0.02],
      ['Khách không gia hạn', 'Không có buổi soát kết quả định kỳ.', 0.02],
    ],
    takeaway: 'Chuẩn hóa gói dịch vụ, thu tạm ứng 30% khi ký và nghiệm thu từng đợt.',
    strengths: [
      ['Có nhóm khách doanh nghiệp quen', 'Ước 30% doanh thu từ hợp đồng khung.'],
      ['Chuyên gia giỏi chuyên môn', 'Đội chuyên gia giữ chất lượng bàn giao.'],
    ],
    weaknesses: [
      ['Báo giá chậm', 'Báo giá mất vài ngày nên khách chọn nơi khác.'],
      ['Làm thêm ngoài hợp đồng', 'Giờ làm thêm không tính tiền kéo lãi gộp xuống.'],
    ],
    opportunities: [
      ['Khách nhỏ cần dịch vụ trọn gói', 'Gói chuẩn có giá niêm yết giúp chốt nhanh.'],
      ['Khách cũ mở rộng phạm vi', 'Bán thêm dịch vụ cho khách đã tin tưởng.'],
    ],
    threats: [
      ['Đối thủ hạ giá', 'Mất một hợp đồng khung là mất lịch làm nhiều tháng.'],
      ['Chuyên gia giỏi bị mời đi', 'Chuyên gia chủ chốt nghỉ làm gián đoạn dự án.'],
    ],
    soAction: 'Mời khách cũ giới thiệu bạn, tặng đánh giá miễn phí cho khách mới.',
    w1Hours: 'việc làm lại và nghiệm thu chậm',
    lateTrigger: 'Dự án trễ tiến độ quá 2 tuần',
    lateAction: 'Quản lý dự án họp với khách trong 48 giờ để chốt lại phạm vi.',
  },
  healthcare: {
    good: [
      ['Bệnh nhân điều trị theo liệu trình', 'Đặt lịch đều, thanh toán trước một phần.', 0],
      ['Khách giới thiệu từ bệnh nhân cũ', 'Chi phí chào bán thấp, tin tưởng cao.', 0],
    ],
    bad: [
      ['Ca bỏ hẹn giờ chót', 'Ghế và bác sĩ trống giờ khám.', 0.05],
      ['Liệu trình bỏ dở', 'Bệnh nhân không quay lại, mất phần doanh thu còn lại.', 0.06],
    ],
    comps: [
      [
        'Phòng khám lớn có thương hiệu',
        'Thiết bị đầy đủ',
        'Chờ lâu, ít chăm sóc cá nhân',
        'Chạy ưu đãi gói khám.',
      ],
      ['Phòng khám nhỏ cùng khu', 'Giá mềm', 'Thiết bị hạn chế', 'Kéo bệnh nhân gần nhà.'],
      [
        'Gói khám của công ty bảo hiểm',
        'Giá bảo lãnh',
        'Phạm vi hẹp',
        'Giảm khách trả tiền trực tiếp.',
      ],
    ],
    loss: [
      ['Bệnh nhân bỏ hẹn', 'Không nhắc lịch trước 1 ngày.', 0.04],
      ['Khách hỏi giá không đặt', 'Báo giá chậm hoặc không rõ.', 0.02],
      ['Liệu trình dừng giữa chừng', 'Không có người gọi hỏi thăm.', 0.03],
    ],
    takeaway: 'Nhắc lịch trước 1 ngày và thu trước một nửa liệu trình để giảm bỏ hẹn.',
    strengths: [
      ['Bác sĩ và đội ngũ chuyên môn tốt', 'Bệnh nhân cũ quay lại và giới thiệu.'],
      ['Lãi gộp dịch vụ tốt', 'Lãi gộp ở mức cao của ngành y tế.'],
    ],
    weaknesses: [
      ['Ca bỏ hẹn nhiều', 'Giờ khám trống làm hụt doanh thu.'],
      ['Liệu trình bỏ dở', 'Chưa có người theo dõi bệnh nhân giữa liệu trình.'],
    ],
    opportunities: [
      ['Gói khám định kỳ cho công ty', 'Thanh toán đều theo tháng.'],
      ['Tái khám bệnh nhân cũ', 'Gọi lại sau 30 ngày.'],
    ],
    threats: [
      ['Phòng khám lớn chạy ưu đãi', 'Mất 5% bệnh nhân là mất doanh thu đáng kể.'],
      ['Bác sĩ giỏi bị mời đi', 'Mất bác sĩ chủ chốt kéo theo bệnh nhân.'],
    ],
    soAction: 'Mời bệnh nhân cũ giới thiệu người thân, tặng buổi tái khám.',
    w1Hours: 'ca bỏ hẹn',
    lateTrigger: 'Tỷ lệ ca bỏ hẹn trên 12% trong hai tuần',
    lateAction: 'Lễ tân gọi nhắc lịch trước 1 ngày và mời đặt lại.',
  },
  construction: {
    good: [
      ['Chủ đầu tư thanh toán theo mốc', 'Thu tiền đều theo nghiệm thu.', 30],
      ['Nhà thầu chính giao thầu phụ đều', 'Việc ổn định, giá thống nhất.', 45],
    ],
    bad: [
      ['Công trình nghiệm thu chậm', 'Tiền nằm ở công trình nhiều tháng.', 0.06],
      ['Vật tư hao hụt', 'Mất vật tư do bảo quản và đo đạc thiếu chính xác.', 0.03],
    ],
    comps: [
      [
        'Nhà thầu lớn trong vùng',
        'Nhiều máy móc, báo giá thầu thấp',
        'Chậm với công trình nhỏ',
        'Hạ giá thầu để giành chủ đầu tư.',
      ],
      ['Đội thầu nhỏ giá rẻ', 'Giá thấp', 'Chất lượng không đều', 'Kéo giá hạng mục nhỏ xuống.'],
      [
        'Chủ đầu tư tự thi công',
        'Không trả lãi nhà thầu',
        'Thiếu quản lý công trường',
        'Giảm số công trình ngoài.',
      ],
    ],
    loss: [
      ['Thầu thua vì giá', 'Dự toán chưa sát vật tư.', 0.03],
      ['Công trình trễ', 'Thiếu thợ và vật tư đúng lúc.', 0.03],
      ['Chủ đầu tư nợ nghiệm thu', 'Không chia mốc thanh toán nhỏ.', 0.03],
    ],
    takeaway: 'Chia mốc nghiệm thu nhỏ và khóa giá vật tư khi ký hợp đồng.',
    strengths: [
      ['Đội thợ quen tay nghề', 'Công trình giao đúng chất lượng.'],
      ['Có chủ đầu tư quen', 'Công trình lặp lại.'],
    ],
    weaknesses: [
      ['Nghiệm thu và thu tiền chậm', 'Tiền kẹt ở công trình.'],
      ['Vật tư hao hụt', 'Chưa đo hao hụt từng công trình.'],
    ],
    opportunities: [
      ['Công trình sửa chữa cải tạo', 'Quy mô nhỏ, thu tiền nhanh.'],
      ['Thầu phụ cho nhà thầu lớn', 'Việc ổn định.'],
    ],
    threats: [
      ['Giá vật tư biến động', 'Vật tư chiếm phần lớn giá vốn.'],
      ['Đối thủ hạ giá thầu', 'Mất thầu lớn kéo giảm doanh thu.'],
    ],
    soAction:
      'Mời chủ đầu tư quen ký công trình tiếp theo, đổi lại giá cố định và mốc nghiệm thu rõ.',
    w1Hours: 'nghiệm thu chậm và hao hụt vật tư',
    lateTrigger: 'Công trình trễ tiến độ quá 2 tuần',
    lateAction: 'Chỉ huy công trường họp bù tiến độ trong 48 giờ.',
  },
  wholesale: {
    good: [
      ['Đại lý lấy hàng đều hằng tháng', 'Đơn ổn định, hạn mức rõ.', 30],
      ['Đại lý trả tiền mặt', 'Không giam vốn.', 0],
    ],
    bad: [
      ['Đại lý nợ quá hạn', 'Giam vốn và có nguy cơ mất tiền.', 0.05],
      ['Hàng tồn quá 90 ngày', 'Chiếm kho và vốn.', 0.04],
    ],
    comps: [
      ['Nhà phân phối lớn', 'Giá nhập thấp', 'Chậm giao đại lý nhỏ', 'Hạ giá để giành đại lý.'],
      ['Đại lý bán lẻ nhập thẳng hãng', 'Giá gốc', 'Số lượng ít', 'Giảm đơn đại lý nhỏ.'],
      ['Bán hàng trực tuyến', 'Giá thấp', 'Không có dịch vụ giao tận nơi', 'Kéo khách lẻ.'],
    ],
    loss: [
      ['Đại lý chuyển sang nhà phân phối khác', 'Giá thấp hơn.', 0.03],
      ['Hết hàng bán chạy', 'Nhập thiếu mã chủ lực.', 0.02],
      ['Công nợ khó đòi', 'Không có hạn mức rõ.', 0.02],
    ],
    takeaway: 'Đặt hạn mức nợ từng đại lý, vượt hạn mức thì dừng xuất hàng chịu.',
    strengths: [
      ['Mạng lưới đại lý ổn định', 'Doanh thu từ đại lý đặt đều.'],
      ['Giao hàng nhanh', 'Đội giao hàng theo tuyến.'],
    ],
    weaknesses: [
      ['Công nợ đại lý kéo dài', 'Giam vốn lưu động.'],
      ['Hàng tồn lâu', 'Tồn kho chiếm vốn.'],
    ],
    opportunities: [
      ['Đại lý mới ở tỉnh lân cận', 'Mở rộng tuyến.'],
      ['Mã hàng mới biên lãi cao', 'Tăng biên lãi.'],
    ],
    threats: [
      ['Hãng đổi chính sách', 'Ảnh hưởng giá nhập.'],
      ['Đối thủ hạ giá', 'Mất đại lý lớn.'],
    ],
    soAction: 'Mời đại lý đặt đều ký hợp đồng quý, đổi lại chiết khấu theo sản lượng.',
    w1Hours: 'công nợ và hàng tồn',
    lateTrigger: 'Đại lý nợ vượt hạn mức hai tuần liên tiếp',
    lateAction: 'Dừng xuất hàng chịu và mời đại lý thanh toán trong 48 giờ.',
  },
};

const cut = (value: string, max: number) => value.slice(0, max);
const roundMoney = (value: number, step = 1e6) => Math.max(0, Math.round(value / step) * step);

export interface DomainOverlayInput {
  domain: DomainProfile;
  ownerContext: OwnerContext;
  company: CeoCompany;
  rev0: number;
  revT: number;
  gm: number;
  headcount: number;
  owner: (slot: 'finance' | 'ops' | 'sales') => string;
}

const OWNER: CeoSourceKind = 'owner';
const EST: CeoSourceKind = 'estimate';

/** Rewrites the stock blocks into the domain's own words and weaves in what the owner told us. */
export function applyDomainBlocks(
  blocks: CeoStrategyBlocks,
  input: DomainOverlayInput,
): CeoStrategyBlocks {
  const { domain, ownerContext: ctx, rev0, revT, gm } = input;
  const copy = COPY[domain.key];
  const m = (n: number) => roundMoney(n, 1e6);
  const out: CeoStrategyBlocks = { ...blocks };
  const market = blocks.market ? { ...blocks.market } : undefined;
  if (market && copy) {
    market.goodSegments = copy.good.map(([name, note, payDays], i) => ({
      name,
      sharePct: i === 0 ? 40 : 20,
      marginPct: Math.min(95, gm + (i === 0 ? 3 : 1)),
      payDays,
      note,
      source: EST,
    }));
    market.badSegments = copy.bad.map(([name, issue, pct]) => ({
      name,
      issue,
      estLossVnd: m(rev0 * pct),
      source: EST,
    }));
    market.competitors = copy.comps.map(([name, edge, weakness, pressure]) => ({
      name,
      edge,
      weakness,
      pressureNote: pressure,
      source: EST,
    }));
    market.lossLog = copy.loss.map(([customer, reason, pct]) => ({
      customer,
      reason,
      amountVnd: m(rev0 * pct),
      source: EST,
    }));
    market.takeawayRule = copy.takeaway;
  }
  if (market && ctx.namedCompetitors.length) {
    const named = ctx.namedCompetitors.slice(0, 3).map((name, i) => {
      const base = market.competitors[i];
      return {
        name,
        edge: ctx.competitorCutPct
          ? `Đang chào giá thấp hơn khoảng ${ctx.competitorCutPct}% (chủ doanh nghiệp cho biết)`
          : 'Cạnh tranh trực tiếp cùng nhóm khách (chủ doanh nghiệp nêu tên)',
        weakness: base?.weakness ?? 'Chưa rõ điểm yếu; cần thêm thông tin thị trường',
        pressureNote: cut(
          ctx.competitorCutPct
            ? `Hạ giá ${ctx.competitorCutPct}% để giành khách lớn; mình theo giá thì lãi gộp ${formatNumber(gm)}% không đủ bù.`
            : (base?.pressureNote ?? 'Cạnh tranh trực tiếp về giá.'),
          240,
        ),
        source: OWNER,
      };
    });
    market.competitors = [...named, ...market.competitors.slice(named.length)].slice(0, 5);
  }
  if (market && ctx.arDelayText) {
    market.lossLog = [
      {
        customer: 'Khách trả chậm',
        reason: cut(
          `Khách trả chậm khoảng ${ctx.arDelayText} ngày làm giam tiền mặt và tăng áp lực vốn.`,
          240,
        ),
        amountVnd: m(rev0 * 0.05),
        source: OWNER,
      },
      ...market.lossLog,
    ].slice(0, 4);
  }
  if (market) {
    out.market = market;
  }
  const swot = blocks.swot ? { ...blocks.swot } : undefined;
  if (swot && copy) {
    const growth = Math.round((revT / Math.max(1, rev0) - 1) * 100);
    const gap = formatMoney(revT - rev0);
    const item = (
      code: string,
      [text, evidence]: Pair,
      source: CeoSourceKind = EST,
    ): CeoSwotItem => ({
      id: code,
      code,
      text,
      evidenceNote: cut(evidence, 240),
      source,
    });
    const w1: Pair = [
      copy.weaknesses[0][0],
      [
        ctx.emptyReturnOrWastePct != null
          ? `Xe chạy rỗng khoảng ${ctx.emptyReturnOrWastePct}%.`
          : '',
        ctx.arDelayText ? `Khách trả chậm ${ctx.arDelayText} ngày.` : '',
        copy.weaknesses[0][1],
      ]
        .filter(Boolean)
        .join(' '),
    ];
    const hasOwnerW1 = ctx.emptyReturnOrWastePct != null || Boolean(ctx.arDelayText);
    swot.strengths = copy.strengths.map((pair, i) => item(`S${i + 1}`, pair));
    swot.weaknesses = [
      item('W1', w1, hasOwnerW1 ? OWNER : EST),
      item(
        'W2',
        ctx.painSummary
          ? [copy.weaknesses[1][0], `Chủ doanh nghiệp cho biết: ${ctx.painSummary}.`]
          : copy.weaknesses[1],
        ctx.painSummary ? OWNER : EST,
      ),
    ];
    swot.opportunities = copy.opportunities.map((pair, i) =>
      item(
        `O${i + 1}`,
        i === 0 ? [pair[0], `Mục tiêu tăng ${growth}% là thêm ${gap} doanh thu. ${pair[1]}`] : pair,
      ),
    );
    const t2Text = ctx.namedCompetitors.length
      ? `${ctx.namedCompetitors.slice(0, 2).join(' và ')} chào giá thấp để giành khách lớn`
      : copy.threats[1][0];
    swot.threats = [
      item('T1', copy.threats[0]),
      item(
        'T2',
        [
          t2Text,
          ctx.competitorCutPct
            ? `Giảm khoảng ${ctx.competitorCutPct}% giá cước; ${copy.threats[1][1]}`
            : copy.threats[1][1],
        ],
        ctx.namedCompetitors.length ? OWNER : EST,
      ),
    ];
    swot.towsMoves = swot.towsMoves.map((move) => {
      if (move.id === 'M1') {
        return { ...move, action: copy.soAction };
      }
      if (move.id === 'M3') {
        return {
          ...move,
          action: `Lập lịch kiểm ${copy.w1Hours} hằng tuần và giao 1 người chịu trách nhiệm, rồi chào khách mới với cam kết rõ ràng.`,
        };
      }
      return move;
    });
    out.swot = swot;
  } else if (swot && (ctx.namedCompetitors.length || ctx.arDelayText)) {
    if (ctx.namedCompetitors.length) {
      swot.threats = swot.threats.map((t) =>
        t.id === 'T2'
          ? {
              ...t,
              text: `${ctx.namedCompetitors.slice(0, 2).join(' và ')} chào giá thấp để giành khách lớn`,
              source: OWNER,
            }
          : t,
      );
    }
    out.swot = swot;
  }
  const options = blocks.options ? { ...blocks.options } : undefined;
  if (options && copy) {
    options.ifThenRules = options.ifThenRules.map((rule) => {
      if (rule.id === 'r1') {
        return {
          ...rule,
          action: cut(
            `Dừng ${domain.pauseNoun} của khách đang nợ, gọi thu nợ trong 48 giờ và hoãn chi mua sắm.`,
            240,
          ),
        };
      }
      if (rule.id === 'r2') {
        return { ...rule, trigger: cut(copy.lateTrigger, 240), action: cut(copy.lateAction, 240) };
      }
      return rule;
    });
    out.options = options;
  }
  return out;
}

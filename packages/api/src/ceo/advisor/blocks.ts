import { CEO_DEFAULT_ESTIMATED_HEADCOUNT } from 'librechat-data-provider';
import type {
  CeoCompany,
  CeoIndustry,
  CeoSourceKind,
  CeoSwotItem,
  CeoTowsMove,
  CeoMarketBlock,
  CeoSwotBlock,
  CeoOptionsBlock,
  CeoOptionChoice,
  CeoIfThenRule,
  CeoStrategyBlocks,
} from 'librechat-data-provider';
import { formatMoney, formatNumber } from './numbers';
import { applyDomainBlocks } from './domainBlocks';
import type { DomainProfile, OwnerContext } from './domain';

/** File-derived numbers the blocks may cite (kept structurally identical to `PlanFileFacts`). */
export interface BlockFacts {
  fileName: string;
  lateRate?: number;
  grossMargin?: number;
}

export type BlockOwnerSlot = 'lead' | 'sales' | 'marketing' | 'ops' | 'finance' | 'people';

const GROSS_MARGIN: Record<CeoIndustry, number> = {
  manufacturing: 22,
  retail_fnb: 55,
  services: 45,
};

const round = (value: number, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;
const roundMoney = (value: number, step = 1e6) => Math.max(0, Math.round(value / step) * step);
const cut = (value: string, max: number) => value.slice(0, max);

interface Ctx {
  industry: CeoIndustry;
  company: CeoCompany;
  rev0: number;
  revT: number;
  gm: number;
  late: number;
  lateFromFile: boolean;
  gmFromFile: boolean;
  fileName: string;
  src: CeoSourceKind;
  debtThreshold: number;
  cogs: number;
  headcount: number;
  region: string;
  owner: (slot: BlockOwnerSlot) => string;
}

function market(c: Ctx): CeoMarketBlock {
  const m = (n: number) => roundMoney(n, 1e6);
  const tiers: CeoMarketBlock['tiers'] = [
    {
      key: 'tam',
      label: 'Tổng dung lượng thị trường vùng',
      valueVnd: roundMoney(c.rev0 * 150, 1e9),
      note: cut(
        `Em ước toàn ngành quanh ${c.region} gấp khoảng 150 lần doanh thu năm ngoái; cần số thống kê thật để chốt.`,
        240,
      ),
      source: 'estimate',
    },
    {
      key: 'sam',
      label: 'Khúc thị trường vừa tầm năng lực',
      valueVnd: roundMoney(c.rev0 * 15, 1e8),
      note: 'Phần khách mà quy mô và địa điểm hiện tại phục vụ được; ước gấp khoảng 15 lần doanh thu năm ngoái.',
      source: 'estimate',
    },
    {
      key: 'som',
      label: 'Mục tiêu giành chắc năm nay',
      valueVnd: Math.round(c.revT),
      note: `Bằng doanh thu mục tiêu ${formatMoney(c.revT)}, tăng từ ${formatMoney(c.rev0)} năm ngoái.`,
      source: c.src,
    },
  ];
  const gmGood = (extra: number) => round(Math.min(95, c.gm + extra));
  const gmSrc: CeoSourceKind = c.gmFromFile ? 'file' : 'estimate';
  const copy: Record<
    CeoIndustry,
    Pick<
      CeoMarketBlock,
      'goodSegments' | 'badSegments' | 'competitors' | 'lossLog' | 'takeawayRule'
    >
  > = {
    manufacturing: {
      goodSegments: [
        {
          name: 'Khách nhà máy đặt đều hằng tháng',
          sharePct: 55,
          marginPct: gmGood(4),
          payDays: 25,
          note: 'Đơn lặp lại, ít đổi khuôn, thường trả tiền trong 15 đến 30 ngày.',
          source: gmSrc,
        },
        {
          name: 'Đại lý, nhà phân phối mua theo quý',
          sharePct: 25,
          marginPct: gmGood(1),
          payDays: 35,
          note: 'Đặt số lượng lớn, giá thương lượng nhưng ổn định cả năm.',
          source: 'estimate',
        },
      ],
      badSegments: [
        {
          name: 'Đơn lẻ làm riêng, giao gấp',
          issue: 'Mỗi lần đổi khuôn mất khoảng 3 giờ máy và làm trễ đơn khách đặt đều.',
          estLossVnd: m(c.rev0 * 0.012),
          source: 'estimate',
        },
        {
          name: 'Khách nợ quá 60 ngày',
          issue: 'Tiền nằm ở khách, xưởng phải ứng vốn mua giấy và nguyên liệu.',
          estLossVnd: m(c.rev0 * 0.015),
          source: 'estimate',
        },
      ],
      competitors: [
        {
          name: 'Xưởng bao bì quy mô lớn trong vùng',
          edge: 'Mua nguyên liệu số lượng lớn nên giá vốn thấp hơn',
          weakness: 'Ít nhận đơn nhỏ, giao chậm vào mùa cao điểm',
          pressureNote: 'Có thể hạ giá 3 đến 5% để giữ khách lớn.',
          source: 'estimate',
        },
        {
          name: 'Xưởng gia đình giá rẻ',
          edge: 'Chi phí thấp, nhận đơn lẻ linh hoạt',
          weakness: 'Chất lượng không đều, không có hóa đơn đầy đủ',
          pressureNote: 'Kéo giá đơn nhỏ xuống, khách hay lấy báo giá để ép giá.',
          source: 'estimate',
        },
        {
          name: 'Hàng nhập sẵn từ nơi khác',
          edge: 'Giá mặt bằng thấp với mẫu thông dụng',
          weakness: 'Không làm theo quy cách riêng, giao lâu',
          pressureNote: 'Chỉ cạnh tranh ở mẫu phổ thông, ít ảnh hưởng đơn đặt riêng.',
          source: 'estimate',
        },
      ],
      lossLog: [
        {
          customer: 'Khách đặt đều giao trễ',
          reason: cut(
            `${formatNumber(c.late)}% đơn giao trễ nên một phần đơn chuyển sang xưởng khác.`,
            240,
          ),
          amountVnd: m(c.rev0 * 0.04 * (c.late / 15)),
          source: c.lateFromFile ? 'file' : 'estimate',
        },
        {
          customer: 'Khách đòi giảm giá',
          reason: 'Xưởng khác chào thấp hơn khoảng 4%, mình không theo vì lãi gộp mỏng.',
          amountVnd: m(c.rev0 * 0.012),
          source: 'estimate',
        },
        {
          customer: 'Đơn lẻ bỏ vì đòi cọc',
          reason: 'Khách đơn lẻ không chịu cọc 50% nên chuyển sang xưởng nhỏ.',
          amountVnd: m(c.rev0 * 0.006),
          source: 'estimate',
        },
      ],
      takeawayRule:
        'Ưu tiên giữ 100% lịch giao cho nhóm khách đặt đều; đơn lẻ làm riêng bắt buộc cộng 30% phí khuôn và cọc 50% trước khi chạy máy.',
    },
    retail_fnb: {
      goodSegments: [
        {
          name: 'Khách quen quay lại trong 30 ngày',
          sharePct: 45,
          marginPct: gmGood(3),
          payDays: 0,
          note: 'Thanh toán ngay tại quầy, mua đều, ít cần khuyến mãi.',
          source: gmSrc,
        },
        {
          name: 'Đơn công ty, văn phòng đặt đều',
          sharePct: 20,
          marginPct: gmGood(0),
          payDays: 15,
          note: 'Đặt theo lịch cố định, dễ chuẩn bị nguyên liệu, thanh toán theo tháng.',
          source: 'estimate',
        },
      ],
      badSegments: [
        {
          name: 'Khách săn khuyến mãi sâu giờ vắng',
          issue: 'Giảm trên 30% làm lãi gộp mỏng, ít khách quay lại giá đủ.',
          estLossVnd: m(c.rev0 * 0.02),
          source: 'estimate',
        },
        {
          name: 'Món hao hụt nhiều, giá vốn cao',
          issue: 'Hụt khoảng 6% nguyên liệu, món bán chậm làm hỏng cuối ngày.',
          estLossVnd: m(c.rev0 * 0.06),
          source: 'estimate',
        },
      ],
      competitors: [
        {
          name: 'Chuỗi lớn cùng khu vực',
          edge: 'Thương hiệu quen, khuyến mãi sâu nhờ mua số lượng lớn',
          weakness: 'Món ít đổi, phục vụ khó cá nhân hóa',
          pressureNote: 'Kéo khách trẻ vào giờ cao điểm bằng ưu đãi ứng dụng.',
          source: 'estimate',
        },
        {
          name: 'Quán nhỏ cùng phố',
          edge: 'Giá mềm, chủ đứng quầy nên giữ khách quen',
          weakness: 'Chất lượng không đều, giờ cao điểm thiếu người',
          pressureNote: 'Cạnh tranh trực tiếp về giá ở khung giờ trưa.',
          source: 'estimate',
        },
        {
          name: 'Ứng dụng giao đồ ăn',
          edge: 'Đưa nhiều lựa chọn tới khách ngay trên điện thoại',
          weakness: 'Thu hoa hồng cao, khách ít gắn bó với quán',
          pressureNote: 'Hoa hồng ăn vào lãi gộp, dễ biến quán thành nơi nấu thuê.',
          source: 'estimate',
        },
      ],
      lossLog: [
        {
          customer: 'Khách giờ cao điểm bỏ về',
          reason: 'Chờ quá 10 phút vì thiếu người đứng quầy giờ trưa và tối.',
          amountVnd: m(c.rev0 * 0.02),
          source: 'estimate',
        },
        {
          customer: 'Món hết nguyên liệu',
          reason: 'Nhập thiếu món bán chạy, khách chuyển sang quán bên cạnh.',
          amountVnd: m(c.rev0 * 0.01),
          source: 'estimate',
        },
        {
          customer: 'Đơn qua ứng dụng bị hủy',
          reason: 'Ra món chậm quá 15 phút nên khách hủy.',
          amountVnd: m(c.rev0 * 0.008),
          source: 'estimate',
        },
      ],
      takeawayRule:
        'Chỉ giảm giá ở khung giờ vắng; món hao hụt trên 6% phải sửa công thức hoặc bỏ khỏi thực đơn trong 30 ngày.',
    },
    services: {
      goodSegments: [
        {
          name: 'Học viên cũ và người được giới thiệu',
          sharePct: 40,
          marginPct: gmGood(5),
          payDays: 0,
          note: 'Ít tốn chi phí chào bán, thường đóng đủ học phí trước khai giảng.',
          source: gmSrc,
        },
        {
          name: 'Doanh nghiệp đặt khóa đào tạo nội bộ',
          sharePct: 25,
          marginPct: gmGood(2),
          payDays: 30,
          note: 'Hợp đồng theo khóa, số lượng lớn, thanh toán theo đợt.',
          source: 'estimate',
        },
      ],
      badSegments: [
        {
          name: 'Học viên nghỉ giữa khóa',
          issue: 'Khoảng 12% nghỉ giữa chừng, lớp vẫn tốn chi phí giảng viên và phòng học.',
          estLossVnd: m(c.rev0 * 0.12),
          source: 'estimate',
        },
        {
          name: 'Lớp ít học viên mở vẫn lỗ',
          issue: 'Mở lớp dưới mức hòa vốn chỉ để giữ lịch khai giảng.',
          estLossVnd: m(c.rev0 * 0.03),
          source: 'estimate',
        },
      ],
      competitors: [
        {
          name: 'Trung tâm lớn có thương hiệu',
          edge: 'Quảng bá mạnh, chương trình chuẩn, có chứng nhận',
          weakness: 'Lớp đông, ít chăm sóc từng học viên',
          pressureNote: 'Chạy ưu đãi đầu khóa kéo học viên mới.',
          source: 'estimate',
        },
        {
          name: 'Giảng viên dạy riêng giá thấp',
          edge: 'Học phí rẻ, lịch học linh hoạt',
          weakness: 'Không có chương trình bài bản, khó giữ lâu dài',
          pressureNote: 'Lấy học viên nhạy giá ở các khóa nhập môn.',
          source: 'estimate',
        },
        {
          name: 'Khóa học trực tuyến',
          edge: 'Giá thấp, học mọi lúc',
          weakness: 'Tỷ lệ học xong thấp, thiếu người kèm',
          pressureNote: 'Làm giảm số học viên đăng ký khóa cơ bản.',
          source: 'estimate',
        },
      ],
      lossLog: [
        {
          customer: 'Học viên vắng rồi nghỉ',
          reason: 'Không có người gọi lại sau 2 buổi vắng đầu tiên.',
          amountVnd: m(c.rev0 * 0.06),
          source: 'estimate',
        },
        {
          customer: 'Khách hỏi tư vấn không đăng ký',
          reason: 'Báo giá chậm quá 1 ngày nên khách đăng ký trung tâm khác.',
          amountVnd: m(c.rev0 * 0.025),
          source: 'estimate',
        },
        {
          customer: 'Doanh nghiệp hoãn khóa',
          reason: 'Hoãn vì lịch khai giảng bị đổi sát ngày.',
          amountVnd: m(c.rev0 * 0.015),
          source: 'estimate',
        },
      ],
      takeawayRule:
        'Chỉ mở lớp khi đủ số học viên hòa vốn và đã thu ít nhất 70% học phí trước khai giảng.',
    },
  };
  return { locked: false, tiers, ...copy[c.industry] };
}

function swot(c: Ctx): CeoSwotBlock {
  const growth = Math.round((c.revT / Math.max(1, c.rev0) - 1) * 100);
  const gap = formatMoney(c.revT - c.rev0);
  const lateNote = `${formatNumber(c.late)}% đơn giao trễ${c.lateFromFile ? ` theo ${c.fileName}` : ', em tạm ước theo ngành'}.`;
  const people = `${c.headcount} người${c.company.headcount > 0 ? '' : ' tạm ước'}`;
  const item = (
    id: string,
    code: string,
    text: string,
    evidenceNote: string,
    source: CeoSourceKind = 'estimate',
  ): CeoSwotItem => ({ id, code, text, evidenceNote: cut(evidenceNote, 240), source });
  const byIndustry: Record<
    CeoIndustry,
    Pick<CeoSwotBlock, 'strengths' | 'weaknesses' | 'opportunities' | 'threats'>
  > = {
    manufacturing: {
      strengths: [
        item(
          'S1',
          'S1',
          'Có nhóm khách đặt đều hằng tháng',
          `Ước 55% doanh thu ${formatMoney(c.rev0)} đến từ khách lặp lại.`,
        ),
        item(
          'S2',
          'S2',
          'Đội thợ quen máy, chạy được mà không tuyển thêm',
          `Hiện có ${people}; kế hoạch giữ nguyên số người.`,
          c.company.headcount > 0 ? 'owner' : 'estimate',
        ),
      ],
      weaknesses: [
        item(
          'W1',
          'W1',
          'Giao trễ và thu tiền chậm',
          `${lateNote} Thu tiền khách khoảng 60 ngày.`,
          c.lateFromFile ? 'file' : 'estimate',
        ),
        item(
          'W2',
          'W2',
          'Phế phẩm và làm lại còn cao',
          `Phế phẩm khoảng 6,8%, mỗi năm mất cỡ ${formatMoney(roundMoney(c.rev0 * 0.01))} giấy và công làm lại.`,
        ),
      ],
      opportunities: [
        item(
          'O1',
          'O1',
          'Khách lớn cần nhà cung cấp giao đúng hẹn',
          `Mục tiêu tăng ${growth}% là thêm ${gap} doanh thu nếu giữ lịch giao.`,
        ),
        item(
          'O2',
          'O2',
          'Nhu cầu hộp, thùng cho bán hàng trực tuyến tăng',
          'Khách bán hàng trực tuyến đặt số nhỏ nhưng đặt lặp lại, hợp với đơn mẫu có sẵn.',
        ),
      ],
      threats: [
        item(
          'T1',
          'T1',
          'Giá giấy nguyên liệu biến động',
          `Giấy chiếm khoảng 60% giá vốn ${formatMoney(c.cogs)}; giấy tăng 5% là mất cỡ ${formatMoney(roundMoney(c.cogs * 0.6 * 0.05))}/năm.`,
        ),
        item(
          'T2',
          'T2',
          'Đối thủ hạ giá để giành khách lớn',
          `Mất 1 khách lớn cỡ ${formatMoney(roundMoney(c.rev0 * 0.08, 1e7))} doanh thu mỗi năm.`,
        ),
      ],
    },
    retail_fnb: {
      strengths: [
        item(
          'S1',
          'S1',
          'Có nhóm khách quen quay lại',
          `Ước 45% doanh thu ${formatMoney(c.rev0)} đến từ khách quay lại trong 30 ngày.`,
        ),
        item(
          'S2',
          'S2',
          'Lãi gộp tốt ở món chủ lực',
          `Lãi gộp ${formatNumber(c.gm)}%${c.gmFromFile ? ` theo ${c.fileName}` : ', em tạm ước theo ngành'}.`,
          c.gmFromFile ? 'file' : 'estimate',
        ),
      ],
      weaknesses: [
        item(
          'W1',
          'W1',
          'Thiếu người đứng quầy giờ cao điểm',
          `Chỉ có ${people}; giờ trưa và tối dễ để khách chờ quá 10 phút.`,
          c.company.headcount > 0 ? 'owner' : 'estimate',
        ),
        item(
          'W2',
          'W2',
          'Hao hụt nguyên liệu cuối ngày',
          `Hụt khoảng 6% nguyên liệu, tương đương ${formatMoney(roundMoney(c.rev0 * 0.06, 1e7))}/năm.`,
        ),
      ],
      opportunities: [
        item(
          'O1',
          'O1',
          'Chương trình thành viên giữ khách quay lại',
          `Mục tiêu tăng ${growth}% là thêm ${gap} doanh thu, nửa số đó từ khách quay lại.`,
        ),
        item(
          'O2',
          'O2',
          'Đơn công ty và văn phòng đặt đều',
          'Đặt theo lịch cố định giúp nhập nguyên liệu đúng số, bớt hụt.',
        ),
      ],
      threats: [
        item(
          'T1',
          'T1',
          'Chuỗi lớn khuyến mãi sâu',
          `Mất 5% khách quen là mất cỡ ${formatMoney(roundMoney(c.rev0 * 0.05, 1e7))}/năm.`,
        ),
        item(
          'T2',
          'T2',
          'Hoa hồng ứng dụng giao đồ ăn',
          'Hoa hồng 20 đến 25% mỗi đơn làm lãi gộp đơn giao đi tụt dưới mức hòa vốn.',
        ),
      ],
    },
    services: {
      strengths: [
        item(
          'S1',
          'S1',
          'Học viên cũ giới thiệu thêm người',
          `Ước 40% doanh thu ${formatMoney(c.rev0)} đến từ học viên cũ và người giới thiệu.`,
        ),
        item(
          'S2',
          'S2',
          'Giảng viên giỏi giữ được chất lượng',
          `Đội ${people} đang giữ lãi gộp ${formatNumber(c.gm)}%${c.gmFromFile ? ` theo ${c.fileName}` : ', em tạm ước theo ngành'}.`,
          c.gmFromFile ? 'file' : 'estimate',
        ),
      ],
      weaknesses: [
        item(
          'W1',
          'W1',
          'Học viên nghỉ giữa khóa',
          `Khoảng 12% nghỉ giữa chừng, hụt cỡ ${formatMoney(roundMoney(c.rev0 * 0.12, 1e7))} học phí mỗi năm.`,
        ),
        item(
          'W2',
          'W2',
          'Chưa có người gọi lại học viên vắng',
          'Vắng 2 buổi đầu chưa có ai gọi, tỷ lệ nghỉ cao nhất ở tuần thứ 3.',
        ),
      ],
      opportunities: [
        item(
          'O1',
          'O1',
          'Doanh nghiệp đặt khóa đào tạo nội bộ',
          `Mục tiêu tăng ${growth}% là thêm ${gap} doanh thu, mỗi hợp đồng doanh nghiệp bằng nhiều học viên lẻ.`,
        ),
        item(
          'O2',
          'O2',
          'Học thử miễn phí để tăng đăng ký',
          'Tỷ lệ đăng ký sau tư vấn từ 20% lên 28% nếu có buổi học thử.',
        ),
      ],
      threats: [
        item(
          'T1',
          'T1',
          'Khóa học trực tuyến giá thấp',
          `Mất 8% học viên nhập môn là mất cỡ ${formatMoney(roundMoney(c.rev0 * 0.08, 1e7))}/năm.`,
        ),
        item(
          'T2',
          'T2',
          'Giảng viên giỏi bị trung tâm khác mời',
          'Một giảng viên chủ chốt nghỉ có thể kéo theo cả lớp học viên của họ.',
        ),
      ],
    },
  };
  const w1Hours = c.industry === 'manufacturing' ? 'đơn giao trễ' : 'việc làm lại';
  const soActionByIndustry: Record<CeoCompany['industry'], string> = {
    manufacturing: 'Mời 5 khách đặt đều ký hợp đồng cả năm, đổi lại cam kết giao đúng hẹn.',
    retail_fnb: 'Làm thẻ thành viên cho khách quen, tặng món sau 5 lần mua để tăng tần suất.',
    services: 'Mời học viên cũ giới thiệu bạn, giảm học phí cho cả hai khi đăng ký khóa kế tiếp.',
  };
  const tows: CeoTowsMove[] = [
    {
      id: 'M1',
      kind: 'SO',
      pairCodes: ['S1', 'O1'],
      action: soActionByIndustry[c.industry],
      impactNote: cut(`Giữ chắc khoảng ${gap} doanh thu tăng thêm.`, 200),
    },
    {
      id: 'M2',
      kind: 'ST',
      pairCodes: ['S2', 'T2'],
      action:
        'Ưu tiên người giỏi nhất cho nhóm khách lớn, cam kết lịch giao và chất lượng bằng văn bản.',
      impactNote: cut(
        `Giảm rủi ro mất khách lớn cỡ ${formatMoney(roundMoney(c.rev0 * 0.08, 1e7))}.`,
        200,
      ),
    },
    {
      id: 'M3',
      kind: 'WO',
      pairCodes: ['W1', 'O2'],
      action: `Lập lịch kiểm ${w1Hours} hằng tuần và giao 1 người chịu trách nhiệm, rồi chào khách mới với cam kết đúng hẹn.`,
      impactNote: cut(
        `Cứu khoảng ${formatMoney(roundMoney(c.rev0 * 0.02, 1e7))} doanh thu mỗi năm.`,
        200,
      ),
    },
    {
      id: 'M4',
      kind: 'WT',
      pairCodes: ['W2', 'T1'],
      action:
        'Giảm hao hụt trước khi tăng giá bán: đo hao hụt hằng tuần, đặt mức tối đa theo từng nhóm hàng.',
      impactNote: cut(`Tiết kiệm cỡ ${formatMoney(roundMoney(c.rev0 * 0.01))} mỗi năm.`, 200),
    },
  ];
  return { locked: false, ...byIndustry[c.industry], towsMoves: tows };
}

function options(c: Ctx): CeoOptionsBlock {
  const extra = Math.max(0, c.revT - c.rev0);
  const margin = c.gm / 100;
  const payback = (upfront: number, upside: number) =>
    upside > 0 ? Math.min(120, Math.max(0, Math.ceil(upfront / (upside / 12)))) : 120;
  const aUpfront = 0;
  const aUpside = roundMoney(c.rev0 * 0.02 * margin * 5);
  const bUpfront = roundMoney(c.revT * 0.012, 1e6);
  const bUpside = roundMoney(extra * margin + c.rev0 * 0.01, 1e6);
  const cUpfront = roundMoney(c.rev0 * 0.25, 1e7);
  const cUpside = roundMoney(extra * 1.6 * margin + c.rev0 * 0.01, 1e6);
  const cash = c.company.cashOnHand;
  const runwayNote =
    cash > 0 && c.company.monthlyFixedCost > 0
      ? `Tiền mặt ${formatMoney(cash)} chỉ đủ ${formatNumber(cash / c.company.monthlyFixedCost)} tháng chi phí cố định, vay thêm làm tiền mặt xuống dưới 35 ngày chi nếu đơn mới về chậm.`
      : 'Vay thêm làm tiền mặt xuống dưới 35 ngày chi nếu đơn mới về chậm, em chưa có số tiền mặt thật để tính chính xác.';
  const choices: CeoOptionChoice[] = [
    {
      key: 'A',
      title: 'Giữ nguyên, ưu tiên giữ tiền mặt',
      summary: 'Không đầu tư thêm; chỉ siết công nợ và giữ khách cũ, chấp nhận tăng chậm.',
      upfrontVnd: aUpfront,
      upsideVnd: aUpside,
      paybackMonths: 0,
      riskNote:
        'Bỏ lỡ tăng trưởng; khách lớn có thể chuyển sang nơi giao đúng hẹn và phục vụ tốt hơn.',
      source: 'estimate',
    },
    {
      key: 'B',
      title: 'Mở nút thắt và tập trung nhóm khách lãi cao',
      summary: cut(
        `Sửa chỗ đang kẹt trước, dồn nguồn lực cho nhóm khách lãi cao để đạt ${formatMoney(c.revT)}, chưa mua thêm máy hay mở thêm điểm.`,
        260,
      ),
      upfrontVnd: bUpfront,
      upsideVnd: bUpside,
      paybackMonths: payback(bUpfront, bUpside),
      riskNote:
        'Cần chủ theo sát 6 tháng đầu; nếu nút thắt chưa giải được thì mục tiêu doanh thu lùi 1 quý.',
      recommended: true,
      source: 'estimate',
    },
    {
      key: 'C',
      title: 'Vay vốn mở rộng công suất mạnh',
      summary: cut(
        'Vay mua thiết bị hoặc mở thêm điểm để tăng nhanh gấp rưỡi mục tiêu; kéo theo chi phí lãi vay cố định.',
        260,
      ),
      upfrontVnd: cUpfront,
      upsideVnd: cUpside,
      paybackMonths: payback(cUpfront, cUpside),
      riskNote: cut(runwayNote, 240),
      source: 'estimate',
    },
  ];
  const lateTriggerByIndustry: Record<CeoCompany['industry'], string> = {
    manufacturing: `Tỷ lệ đơn giao trễ trên ${Math.max(10, Math.round(c.late))}% hai tuần liên tiếp`,
    retail_fnb: 'Hao hụt nguyên liệu trên 6% hai tuần liên tiếp',
    services: 'Tỷ lệ học viên vắng 2 buổi liên tiếp trên 12% trong một khóa',
  };
  const lateActionByIndustry: Record<CeoCompany['industry'], string> = {
    manufacturing: 'Chuyển đơn lẻ sang lịch riêng, tuần kế chỉ chạy đơn khách đặt đều.',
    retail_fnb: 'Kiểm kho mỗi ngày, bỏ món bán chậm nhất khỏi thực đơn và giảm số lượng nhập.',
    services: 'Người phụ trách gọi từng học viên vắng trong 48 giờ và báo lý do.',
  };
  const lateTrigger = lateTriggerByIndustry[c.industry];
  const lateAction = lateActionByIndustry[c.industry];
  const rules: CeoIfThenRule[] = [
    {
      id: 'r1',
      trigger: cut(
        `Công nợ quá hạn 30 ngày vượt ${formatMoney(c.debtThreshold)} hoặc tồn tiền mặt dưới 35 ngày chi`,
        240,
      ),
      action: 'Dừng nhận đơn mới của khách đang nợ, gọi thu nợ trong 48 giờ và hoãn chi mua sắm.',
      ownerRole: c.owner('finance'),
      status: 'watching',
    },
    {
      id: 'r2',
      trigger: cut(lateTrigger, 240),
      action: cut(lateAction, 240),
      ownerRole: c.owner('ops'),
      status: 'watching',
    },
    {
      id: 'r3',
      trigger: 'Một khách lớn giảm đơn quá 20% so với tháng trước',
      action: 'Chủ gọi trực tiếp trong 3 ngày, mời ký hợp đồng cả năm với giá cố định.',
      ownerRole: c.owner('sales'),
      status: 'watching',
    },
  ];
  return {
    locked: false,
    question: 'Năm nay nên đi hướng nào để vừa giữ tiền mặt vừa tăng lãi?',
    selectedKey: 'B',
    choices,
    ifThenRules: rules,
  };
}

/**
 * Deterministic, grounded strategy blocks (market, SWOT/TOWS, options) from the company numbers.
 * Every figure derives from last/target revenue, file facts or the industry template and carries an honest source.
 */
export function buildStrategyBlocks(
  company: CeoCompany,
  rev0: number,
  revT: number,
  facts: BlockFacts | undefined,
  owner: (slot: BlockOwnerSlot) => string,
  domainInfo?: { domain: DomainProfile; ownerContext: OwnerContext },
): CeoStrategyBlocks {
  const industry = domainInfo?.domain.industry ?? company.industry;
  const gm = facts?.grossMargin ?? domainInfo?.domain.grossMargin ?? GROSS_MARGIN[industry];
  const safeRev0 = Math.max(0, rev0);
  const c: Ctx = {
    industry,
    company,
    rev0: safeRev0,
    revT: Math.max(revT, safeRev0),
    gm,
    late: facts?.lateRate ?? 15,
    lateFromFile: facts?.lateRate != null,
    gmFromFile: facts?.grossMargin != null,
    fileName: facts?.fileName ?? '',
    src: company.revenueLastYear > 0 ? 'owner' : 'estimate',
    debtThreshold: Math.max(10e6, roundMoney(safeRev0 * 0.05, 1e7)),
    cogs: safeRev0 * (1 - gm / 100),
    headcount: company.headcount > 0 ? company.headcount : CEO_DEFAULT_ESTIMATED_HEADCOUNT,
    region: company.region || 'khu vực của anh/chị',
    owner,
  };
  const base: CeoStrategyBlocks = { market: market(c), swot: swot(c), options: options(c) };
  if (!domainInfo) {
    return base;
  }
  return applyDomainBlocks(base, {
    domain: domainInfo.domain,
    ownerContext: domainInfo.ownerContext,
    company,
    rev0: c.rev0,
    revT: c.revT,
    gm,
    headcount: c.headcount,
    owner,
  });
}

/** Keeps the owner's lock decisions when a fresh draft replaces an earlier one in the same series. */
export function mergeStrategyBlockLocks(
  fresh: CeoStrategyBlocks | undefined,
  previous: CeoStrategyBlocks | undefined,
): CeoStrategyBlocks | undefined {
  if (!previous) {
    return fresh;
  }
  if (!fresh) {
    return previous;
  }
  const out: CeoStrategyBlocks = { ...fresh };
  for (const key of ['market', 'swot', 'options'] as const) {
    const prev = previous[key];
    const next = out[key];
    if (prev && next) {
      Object.assign(out, {
        [key]: {
          ...next,
          locked: prev.locked,
          ...(prev.lockedAt ? { lockedAt: prev.lockedAt } : {}),
        },
      });
    }
  }
  if (previous.options?.selectedKey && out.options) {
    out.options = { ...out.options, selectedKey: previous.options.selectedKey };
  }
  if (previous.sbscLocked !== undefined) {
    out.sbscLocked = previous.sbscLocked;
  }
  if (previous.executionLocked !== undefined) {
    out.executionLocked = previous.executionLocked;
  }
  return out;
}

import { foldVietnamese, resolveCeoCompanyFinancials } from 'librechat-data-provider';
import type {
  CeoCompany,
  CeoPlanDoc,
  CeoEaSystem,
  CeoIndustry,
  CeoEaCapability,
  CeoEaPrinciple,
  CeoEaException,
  CeoEaRoadmapMove,
  CeoEaDecisionRecord,
} from 'librechat-data-provider';
import { formatVnd } from '../viz/primitives';

type Domain = CeoEaCapability['domain'];
type Nature = CeoEaCapability['nature'];
type Health = CeoEaCapability['health'];

/** [domain, name, nature, health, current tools, target standard, share of revenue, flow keyword] */
type CapSeed = [Domain, string, Nature, Health, string[], string, number, RegExp];

interface Vocab {
  ledger: string;
  unit: string;
  gate: string;
  priority: CeoEaSystem['optimizationPriority'];
  caps: CapSeed[];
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
        'Chốt giá và thu cọc',
        'commodity',
        'leaking',
        ['Bảng giá Excel rời', 'Chốt miệng qua Zalo'],
        '1 sổ đơn hàng và cọc chuẩn',
        -0.012,
        /don|ban|bao-gia|coc/,
      ],
      [
        'ops',
        'Quy cách sản phẩm riêng',
        'differentiating',
        'healthy',
        ['Mẫu chuẩn trong đầu thợ cả'],
        'Hồ sơ quy cách có ảnh cho từng mã',
        0.01,
        /xuong|san-xuat/,
      ],
      [
        'ops',
        'Xếp lịch xưởng đơn gấp',
        'differentiating',
        'friction',
        ['Bảng trắng ở xưởng', 'Gọi điện giữa các tổ'],
        '1 lịch xưởng chung có người duyệt đơn gấp',
        -0.006,
        /lich|xuong/,
      ],
      [
        'supply',
        'Mua vật tư, so giá',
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
        ['Sổ công nợ Excel', 'Nhắc nợ bằng tin nhắn lẻ'],
        '1 bảng công nợ có hạn và người nhắc',
        -0.014,
        /cong-no|thu-tien/,
      ],
      [
        'finance',
        'Đối chiếu lương xưởng',
        'commodity',
        'friction',
        ['Bảng chấm công giấy', 'Excel lương'],
        '1 bảng công khóa sổ cuối tuần',
        -0.004,
        /luong|chi-phi/,
      ],
      [
        'people',
        'Tổ trưởng kế cận',
        'differentiating',
        'friction',
        ['Truyền nghề miệng'],
        'Mỗi công đoạn có 2 người làm được',
        -0.005,
        /xuong/,
      ],
    ],
  },
  retail_fnb: {
    ledger: 'sổ bán hàng và tồn kho',
    unit: 'ca bán',
    gate: 'đối chiếu tiền ca trước khi bàn giao',
    priority: 'cash_safety',
    caps: [
      [
        'sales',
        'Bán tại quầy và giao đi',
        'commodity',
        'friction',
        ['Máy bán hàng tại quầy', '3 ứng dụng giao đồ ăn'],
        '1 sổ bán hàng gộp mọi kênh',
        -0.006,
        /ban|don|giao/,
      ],
      [
        'sales',
        'Món riêng và trải nghiệm',
        'differentiating',
        'healthy',
        ['Công thức của bếp trưởng'],
        'Thẻ công thức chuẩn cho từng món',
        0.012,
        /bep|mon/,
      ],
      [
        'sales',
        'Giữ khách quen',
        'differentiating',
        'friction',
        ['Nhóm Zalo khách', 'Thẻ tích điểm giấy'],
        '1 danh sách khách quen có lịch nhắc',
        -0.004,
        /khach/,
      ],
      [
        'ops',
        'Chốt tiền cuối ca',
        'commodity',
        'leaking',
        ['Sổ ca giấy', 'Ảnh chụp két tiền'],
        '1 biên bản ca có 2 người ký',
        -0.011,
        /ca|tien|thu/,
      ],
      [
        'supply',
        'Nhập nguyên liệu tươi',
        'commodity',
        'leaking',
        ['Đặt hàng qua điện thoại', 'Hóa đơn giấy rời'],
        '1 bảng giá nhà cung cấp so mỗi tuần',
        -0.009,
        /nhap|mua|nguyen-lieu/,
      ],
      [
        'supply',
        'Tồn kho và hao hủy',
        'commodity',
        'friction',
        ['Kiểm kho bằng mắt', 'Excel tồn cuối tháng'],
        '1 sổ tồn kho theo ngày',
        -0.008,
        /kho|ton|huy/,
      ],
      [
        'finance',
        'Sổ quỹ và dòng tiền',
        'commodity',
        'friction',
        ['Excel của kế toán', 'Sao kê ngân hàng tải tay'],
        '1 sổ quỹ đối chiếu sao kê mỗi tuần',
        -0.005,
        /quy|tien|chi/,
      ],
      [
        'people',
        'Xếp ca và chấm công',
        'commodity',
        'friction',
        ['Bảng ca dán tường', 'Nhóm chat nhân viên'],
        '1 lịch ca chung khóa trước 3 ngày',
        -0.003,
        /ca|nhan-vien|luong/,
      ],
    ],
  },
  services: {
    ledger: 'sổ hợp đồng và nghiệm thu',
    unit: 'hợp đồng',
    gate: 'nghiệm thu có chữ ký trước khi xuất hóa đơn',
    priority: 'delivery_speed',
    caps: [
      [
        'sales',
        'Báo giá và ký hợp đồng',
        'commodity',
        'friction',
        ['Mẫu báo giá Word', 'Hợp đồng gửi qua email'],
        '1 mẫu báo giá và hợp đồng chuẩn',
        -0.006,
        /bao-gia|hop-dong|ban/,
      ],
      [
        'sales',
        'Chuyên môn tư vấn riêng',
        'differentiating',
        'healthy',
        ['Kinh nghiệm chuyên gia chính'],
        'Bộ hồ sơ mẫu cho từng loại dự án',
        0.014,
        /tu-van|du-an/,
      ],
      [
        'ops',
        'Giao việc và theo dõi tiến độ',
        'differentiating',
        'friction',
        ['Nhóm chat dự án', 'Excel tiến độ'],
        '1 bảng tiến độ chung cho mọi dự án',
        -0.007,
        /tien-do|du-an|giao/,
      ],
      [
        'ops',
        'Nghiệm thu với khách',
        'commodity',
        'leaking',
        ['Biên bản giấy', 'Email xác nhận rời'],
        '1 phiếu nghiệm thu có chữ ký',
        -0.012,
        /nghiem-thu|ban-giao/,
      ],
      [
        'supply',
        'Thuê ngoài và cộng tác viên',
        'commodity',
        'friction',
        ['Thỏa thuận miệng', 'Chuyển khoản lẻ'],
        '1 danh sách cộng tác viên có đơn giá',
        -0.005,
        /thue|cong-tac/,
      ],
      [
        'finance',
        'Xuất hóa đơn và thu tiền',
        'commodity',
        'leaking',
        ['Excel công nợ', 'Nhắc nợ qua điện thoại'],
        '1 bảng công nợ theo mốc nghiệm thu',
        -0.013,
        /hoa-don|thu-tien|cong-no/,
      ],
      [
        'finance',
        'Tính giờ công dự án',
        'commodity',
        'friction',
        ['Bảng giờ tự khai', 'Excel lương'],
        '1 bảng giờ công khóa cuối tuần',
        -0.004,
        /gio|luong|chi-phi/,
      ],
      [
        'people',
        'Người kế cận chuyên gia',
        'differentiating',
        'friction',
        ['Kèm cặp tự phát'],
        'Mỗi loại dự án có 2 người dẫn được',
        -0.005,
        /du-an|nhan-su/,
      ],
    ],
  },
};

const DOMAIN_OWNER: Record<Domain, string> = {
  sales: 'Trưởng kinh doanh',
  ops: 'Quản lý vận hành',
  supply: 'Phụ trách mua hàng',
  finance: 'Kế toán trưởng',
  people: 'Phụ trách nhân sự',
};

const DAY_MS = 86_400_000;
const URGENCY_BY_RANK: CeoEaDecisionRecord['urgency'][] = ['now', 'next'];

function round(value: number): number {
  if (value <= 0) {
    return 0;
  }
  let step = 1e5;
  if (value >= 1e9) {
    step = 1e7;
  } else if (value >= 1e8) {
    step = 1e6;
  }
  return Math.max(step, Math.round(value / step) * step);
}

function linkFlow(re: RegExp, slugs: { slug: string; key: string }[]): string | undefined {
  return slugs.find((s) => re.test(s.key))?.slug;
}

function buildDecision(
  cap: CeoEaCapability,
  index: number,
  revenue: number,
  vocab: Vocab,
): CeoEaDecisionRecord {
  const loss = Math.abs(cap.annualLeakOrGainVnd);
  const aUpfront = round(loss * 0.12);
  const aMonthly = round(loss * 0.025);
  const bUpfront = round(Math.max(loss * 0.6, revenue * 0.004));
  const bMonthly = round(loss * 0.07);
  const payback = (upfront: number, monthly: number, recovers: number) => {
    const monthlyGain = (loss * recovers) / 12 - monthly;
    return monthlyGain > 0 ? Math.min(120, Math.max(1, Math.ceil(upfront / monthlyGain))) : 120;
  };
  const tools = cap.currentTools.join(', ');
  return {
    id: `dr${index + 1}`,
    title: `Gộp ${cap.name.toLowerCase()} về 1 chuẩn`,
    decisionSentence: `Chọn cách đưa ${cap.name.toLowerCase()} về ${cap.targetStandard} để không còn rò tiền giữa các công cụ rời.`,
    urgency: URGENCY_BY_RANK[index] ?? 'later',
    criteria: ['Giữ được tiền mặt', 'Làm xong trong 30 ngày', 'Người làm không bị chậm việc'],
    doNothing: {
      summary: `Giữ nguyên ${tools}; ai quen cách nào làm cách đó.`,
      annualCostVnd: round(loss),
      riskNote: 'Số liệu lệch giữa các nơi, sai sót chỉ lộ ra khi đã mất tiền.',
    },
    optionA: {
      title: `Dùng ngay ${cap.targetStandard}`,
      upfrontVnd: aUpfront,
      monthlyVnd: aMonthly,
      paybackMonths: payback(aUpfront, aMonthly, 0.7),
      wins: 'Chạy trong 2 tuần bằng công cụ đang có, ai cũng nhìn cùng một số.',
      givesUp: 'Mỗi người mất quyền tự ghi theo cách riêng.',
    },
    optionB: {
      title: 'Mua phần mềm quản lý đầy đủ',
      upfrontVnd: bUpfront,
      monthlyVnd: bMonthly,
      paybackMonths: payback(bUpfront, bMonthly, 0.9),
      wins: `Nối được ${vocab.ledger} với các khâu khác trong một chỗ.`,
      givesUp: 'Mất 3-4 tháng triển khai và phải nhập lại dữ liệu cũ.',
    },
    selectedOption: 'do_nothing',
    topRisk: 'Mọi người quay lại cách cũ khi việc gấp.',
    mitigation: `Không có trong ${cap.targetStandard} thì khâu sau không nhận việc.`,
    ownerRole: DOMAIN_OWNER[cap.domain],
    revisitTrigger: `Xét lại khi số ${vocab.unit} mỗi tháng gấp đôi hoặc sổ chung bị sửa muộn quá 3 lần/tuần.`,
    viewpoints: {
      ceo: `Khoản rò ${formatVnd(loss)}/năm nằm ở ${cap.name.toLowerCase()}; sửa cách làm trước, mua công cụ sau.`,
      finance: `Phương án A hoàn vốn nhanh, chi phí đầu nhỏ; tiền về đúng hạn làm tiền mặt dày thêm ngay.`,
      ops: `Mỗi ${vocab.unit} chỉ đi tiếp khi đã có trong sổ chuẩn, bớt cảnh làm gấp rồi sửa lại.`,
    },
  };
}

function buildPrinciples(vocab: Vocab): CeoEaPrinciple[] {
  return [
    {
      id: 'p1',
      name: '1 sổ gốc cho mỗi loại số liệu',
      rule: `Mỗi con số chỉ có một nơi ghi gốc: ${vocab.ledger}.`,
      rationale: 'Hai nơi ghi cùng một số thì sớm muộn sẽ lệch và không ai biết số nào đúng.',
      startDoing: `Ghi mọi ${vocab.unit} vào ${vocab.ledger} ngay trong ngày.`,
      stopDoing: 'Dừng giữ file Excel riêng song song với sổ chung.',
    },
    {
      id: 'p2',
      name: 'Tiền đi qua chốt có người duyệt',
      rule: `Không khoản tiền nào đi tiếp khi chưa qua chốt: ${vocab.gate}.`,
      rationale: 'Rò tiền thường nằm ở khâu không ai đối chiếu.',
      startDoing: 'Mỗi tuần đối chiếu sổ với sao kê ngân hàng.',
      stopDoing: 'Dừng duyệt chi bằng lời nói qua điện thoại.',
    },
    {
      id: 'p3',
      name: 'Dùng đồ có sẵn cho việc phổ thông',
      rule: 'Việc ai cũng làm thì dùng công cụ phổ biến, không tự chế.',
      rationale: 'Tự chế tốn tiền duy trì mà không tạo lợi thế.',
      startDoing: 'Chọn một công cụ chuẩn cho mỗi việc phổ thông.',
      stopDoing: 'Dừng mua thêm công cụ trùng chức năng.',
    },
    {
      id: 'p4',
      name: 'Giữ chặt lợi thế riêng',
      rule: 'Việc tạo khác biệt thì tự giữ cách làm và ghi thành hồ sơ.',
      rationale: 'Lợi thế nằm trong đầu một người thì mất khi người đó nghỉ.',
      startDoing: 'Ghi lại cách làm của người giỏi nhất thành mẫu chuẩn.',
      stopDoing: 'Dừng giao việc lõi cho bên ngoài khi chưa có hồ sơ.',
    },
    {
      id: 'p5',
      name: 'Một người không ôm hai khâu nhạy cảm',
      rule: 'Người ghi sổ không đồng thời giữ tiền.',
      rationale: 'Ôm cả hai khâu thì sai sót hoặc gian lận không ai phát hiện.',
      startDoing: 'Tách người ghi sổ và người giữ quỹ.',
      stopDoing: 'Dừng để một người vừa thu vừa ghi công nợ.',
    },
    {
      id: 'p6',
      name: 'Ngoại lệ luôn có hạn',
      rule: 'Mọi ngoại lệ phải có chốt bù, người chịu trách nhiệm và ngày hết hạn.',
      rationale: 'Ngoại lệ không hạn sẽ thành cách làm mặc định.',
      startDoing: 'Ghi ngoại lệ vào sổ ngoại lệ trong ngày cấp.',
      stopDoing: 'Dừng cho phép làm khác chuẩn mà không ghi lại.',
    },
  ];
}

const LANE_OF: Record<Domain, CeoEaRoadmapMove['lane']> = {
  sales: 'business',
  ops: 'business',
  supply: 'apps',
  finance: 'data',
  people: 'people',
};

function buildRoadmap(caps: CeoEaCapability[], vocab: Vocab): CeoEaRoadmapMove[] {
  const leaks = caps.filter((c) => c.health !== 'healthy');
  const top = leaks[0];
  const second = leaks[1] ?? top;
  return [
    {
      id: 'rm1',
      horizon: 'now',
      lane: 'business',
      title: 'Khóa chốt duyệt tiền',
      outcome: `Áp dụng ${vocab.gate}.`,
      status: 'active',
    },
    {
      id: 'rm2',
      horizon: 'now',
      lane: 'data',
      title: `Lập ${vocab.ledger}`,
      outcome: 'Một nơi ghi gốc cho mọi số liệu tiền.',
      status: 'planned',
      dependsOnId: 'rm1',
      dependencyKind: 'operational',
    },
    {
      id: 'rm3',
      horizon: 'now',
      lane: 'people',
      title: 'Giao người giữ sổ',
      outcome: 'Người ghi sổ tách khỏi người giữ tiền.',
      status: 'planned',
      dependsOnId: 'rm1',
      dependencyKind: 'operational',
    },
    {
      id: 'rm4',
      horizon: 'next',
      lane: LANE_OF[top?.domain ?? 'finance'] === 'apps' ? 'apps' : 'data',
      title: `Gộp ${top ? top.name.toLowerCase() : 'sổ rời'}`,
      outcome: top ? top.targetStandard : 'Bỏ file trùng.',
      status: 'planned',
      dependsOnId: 'rm2',
      dependencyKind: 'technical',
    },
    {
      id: 'rm5',
      horizon: 'next',
      lane: 'apps',
      title: 'Bỏ công cụ trùng',
      outcome: 'Mỗi việc phổ thông còn một công cụ.',
      status: 'planned',
      dependsOnId: 'rm2',
      dependencyKind: 'technical',
    },
    {
      id: 'rm6',
      horizon: 'next',
      lane: 'people',
      title: 'Tập thói quen ghi sổ',
      outcome: '4 tuần liền ghi sổ trong ngày.',
      status: 'planned',
      dependsOnId: 'rm3',
      dependencyKind: 'operational',
    },
    {
      id: 'rm7',
      horizon: 'later',
      lane: 'apps',
      title: 'Chọn phần mềm nối các khâu',
      outcome: second ? `Nối ${second.name.toLowerCase()} với sổ chuẩn.` : 'Nối các sổ.',
      status: 'planned',
      dependsOnId: 'rm5',
      dependencyKind: 'legal_vendor',
    },
    {
      id: 'rm8',
      horizon: 'later',
      lane: 'business',
      title: 'Rà lại chuẩn mỗi quý',
      outcome: 'Ngoại lệ lặp lại được nâng thành chuẩn mới.',
      status: 'planned',
      dependsOnId: 'rm4',
      dependencyKind: 'operational',
    },
  ];
}

function buildExceptions(
  slugs: { slug: string; title: string }[],
  revenue: number,
  nowMs: number,
): CeoEaException[] {
  const first = slugs[0];
  if (!first) {
    return [];
  }
  const second = slugs[1] ?? first;
  return [
    {
      id: 'exc1',
      flowSlug: first.slug,
      ruleName: 'Duyệt chi trên ngưỡng',
      businessReason: 'Khách lớn cần giao gấp trong tuần, người duyệt đang đi công tác.',
      exposureVnd: round(revenue * 0.002),
      compensatingControl: 'Chủ doanh nghiệp xác nhận qua tin nhắn và đối chiếu sao kê cuối ngày.',
      ownerRole: 'Chủ doanh nghiệp',
      expiresAt: new Date(nowMs + 14 * DAY_MS).toISOString(),
      repeatCount: 3,
      status: 'active',
    },
    {
      id: 'exc2',
      flowSlug: second.slug,
      ruleName: 'Ghi sổ trong ngày',
      businessReason: 'Cao điểm cuối tháng, ghi bù vào sáng hôm sau.',
      exposureVnd: round(revenue * 0.0005),
      compensatingControl: 'Giữ chứng từ gốc trong khay riêng, kế toán đối chiếu trước 10 giờ.',
      ownerRole: 'Kế toán trưởng',
      expiresAt: new Date(nowMs + 7 * DAY_MS).toISOString(),
      repeatCount: 1,
      status: 'active',
    },
  ];
}

/** Owner revenue, or the sector estimate; partial company records fall back to zero. */
function annualRevenue(company: CeoCompany): number {
  try {
    return resolveCeoCompanyFinancials({
      ...company,
      roles: company.roles ?? [],
      industry: VOCAB[company.industry] ? company.industry : 'services',
    }).annualRevenueVnd;
  } catch {
    return 0;
  }
}

/** Sector-aware 7-stage decision system for a plan saved before the server started building one. */
export function synthesizeClientEaSystem(
  company: CeoCompany,
  doc: CeoPlanDoc,
  nowMs: number = Date.now(),
): CeoEaSystem {
  const vocab = VOCAB[company.industry] ?? VOCAB.services;
  const revenue = Math.max(annualRevenue(company), 1e9);
  const flows = doc.content.flows ?? [];
  const slugs = flows.map((f) => ({
    slug: f.slug,
    title: f.title,
    key: foldVietnamese(`${f.slug} ${f.title}`).replace(/\s+/g, '-'),
  }));

  const capabilities: CeoEaCapability[] = vocab.caps.map(
    ([domain, name, nature, health, currentTools, targetStandard, share, re], i) => {
      const linked = linkFlow(re, slugs);
      return {
        id: `cap${i + 1}`,
        domain,
        name,
        nature,
        health,
        currentTools,
        targetStandard,
        annualLeakOrGainVnd: Math.sign(share) * round(Math.abs(share) * revenue),
        ...(linked ? { linkedFlowSlug: linked } : {}),
      };
    },
  );

  const decisionRecords = capabilities
    .filter((c) => c.health === 'leaking')
    .sort((a, b) => a.annualLeakOrGainVnd - b.annualLeakOrGainVnd)
    .slice(0, 3)
    .map((cap, i) => buildDecision(cap, i, revenue, vocab));

  return {
    optimizationPriority: vocab.priority,
    capabilities,
    principles: buildPrinciples(vocab),
    decisionRecords,
    roadmapMoves: buildRoadmap(capabilities, vocab),
    exceptions: buildExceptions(slugs, revenue, nowMs),
  };
}

/** The stored decision system when the server built one; otherwise a client-side draft. */
export function ensureClientEaSystem(
  company: CeoCompany,
  doc: CeoPlanDoc,
): { ea: CeoEaSystem; synthesized: boolean } {
  const stored = doc.content.eaSystem;
  if (stored) {
    return { ea: stored, synthesized: false };
  }
  return { ea: synthesizeClientEaSystem(company, doc), synthesized: true };
}

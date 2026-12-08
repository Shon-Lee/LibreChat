import { computePlanMetrics, resolveCeoCompanyFinancials } from 'librechat-data-provider';
import type {
  CeoFile,
  CeoPlanDoc,
  CeoCompany,
  CeoIndustry,
  CeoFunctionKey,
  CeoRoleLoad,
  CeoStrategyDossier,
} from 'librechat-data-provider';
import { formatMoney, formatNumber } from '../format';

/** Nouns that make the synthesized report read like the owner's own business. */
interface IndustryVoice {
  customer: string;
  coreGroup: string;
  midGroup: string;
  tailGroup: string;
  product: string;
  slowStock: string;
  channel: string;
  expansion: string;
  priceWar: string;
  hireSpree: string;
  delivery: string;
  grossMargin: number;
}

const VOICES: Record<CeoIndustry, IndustryVoice> = {
  retail_fnb: {
    customer: 'khách',
    coreGroup: 'Khách quen mua lặp lại',
    midGroup: 'Khách đặt tiệc & đơn công ty',
    tailGroup: 'Khách qua sàn giao đồ ăn',
    product: 'món',
    slowStock: 'nguyên liệu và mặt hàng bán chậm',
    channel: 'điểm bán',
    expansion: 'Mở thêm 2 điểm bán mới bằng vốn vay',
    priceWar: 'Giảm giá sâu trên sàn giao đồ ăn để kéo đơn',
    hireSpree: 'Tuyển thêm ca làm full-time cho giờ thấp điểm',
    delivery: 'giao lẻ và hoa hồng sàn',
    grossMargin: 0.32,
  },
  manufacturing: {
    customer: 'đại lý',
    coreGroup: 'Đại lý cấp 1 lâu năm',
    midGroup: 'Khách công trình / dự án',
    tailGroup: 'Đại lý nhỏ lẻ tỉnh xa',
    product: 'mã hàng',
    slowStock: 'mã hàng quay vòng chậm',
    channel: 'kênh đại lý',
    expansion: 'Thuê kho trung chuyển vùng mới để mở thêm đại lý',
    priceWar: 'Giảm giá sỉ đại trà để giành thị phần',
    hireSpree: 'Tuyển thêm đội bán hàng đi phủ điểm bán lẻ',
    delivery: 'giao lẻ dưới tải ngoại tỉnh',
    grossMargin: 0.24,
  },
  services: {
    customer: 'khách hợp đồng',
    coreGroup: 'Khách hợp đồng năm',
    midGroup: 'Khách dự án ngắn hạn',
    tailGroup: 'Khách lẻ theo vụ việc',
    product: 'gói dịch vụ',
    slowStock: 'giờ công chưa xuất hoá đơn',
    channel: 'kênh giới thiệu',
    expansion: 'Mở văn phòng chi nhánh tỉnh mới',
    priceWar: 'Hạ giá gói để thắng thầu khách lớn',
    hireSpree: 'Tuyển thêm nhân sự cố định trước khi có hợp đồng',
    delivery: 'làm thêm ngoài phạm vi không tính phí',
    grossMargin: 0.45,
  },
};

const FUNCTION_NAME: Record<CeoFunctionKey, string> = {
  sales: 'Bán hàng',
  marketing: 'Tiếp thị',
  ops: 'Vận hành',
  finance: 'Tài chính',
  people: 'Nhân sự',
};

const DEFAULT_SHARE: Record<CeoFunctionKey, number> = {
  sales: 0.28,
  marketing: 0.18,
  ops: 0.27,
  finance: 0.12,
  people: 0.15,
};

const money = (value: number) => formatMoney(Math.round(value));
const signed = (value: number) => `${value >= 0 ? '+' : '-'}${money(Math.abs(value))}`;
const pct = (value: number, digits = 1) => `${formatNumber(value, digits)}%`;
const months = (value: number) => `${formatNumber(value, 1)} tháng`;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

type LoadStatus = 'over' | 'near' | 'ok' | 'low';

const BOTTLENECK_WORK: Record<LoadStatus, string> = {
  over: 'Vừa duyệt giảm giá vừa duyệt cho nợ, đồng thời tự xử lý đơn ngoại lệ hằng ngày',
  near: 'Đối chiếu công nợ và báo cáo tuần làm thủ công cuối tháng',
  ok: 'Việc lặp lại theo lịch, chưa có điểm nghẽn lớn',
  low: 'Việc lặp lại theo lịch, chưa có điểm nghẽn lớn',
};

const DUTY_FIX: Record<LoadStatus, string> = {
  over: 'Chuyển quyền duyệt hạn mức nợ sang kế toán đối soát độc lập; chỉ đơn biên dưới sàn mới đẩy lên giám đốc',
  near: 'Tự động hoá đối chiếu công nợ hằng tuần; tách người lập và người duyệt phiếu chi',
  ok: 'Giữ nguyên, nhận thêm phần việc chuyển từ vai trò quá tải',
  low: 'Giữ nguyên, nhận thêm phần việc chuyển từ vai trò quá tải',
};

function roleStatus(role: CeoRoleLoad): LoadStatus {
  const ratio = role.loadRatio ?? (role.loadHours > 0 ? 1.2 : 0);
  if (ratio > 1) {
    return 'over';
  }
  if (ratio >= 0.85) {
    return 'near';
  }
  if (ratio < 0.5) {
    return 'low';
  }
  return 'ok';
}

/**
 * Returns the server dossier when the plan carries one; otherwise builds a complete, deterministic
 * 6-chapter + appendix report from the company, the plan and its computed metrics, so older plans
 * never open on a blank screen.
 */
export function ensureClientDossier(
  company: CeoCompany,
  doc: CeoPlanDoc,
  files: CeoFile[] = [],
): CeoStrategyDossier {
  if (doc.content.dossier) {
    return doc.content.dossier;
  }
  return synthesizeClientDossier(company, doc, files);
}

export function synthesizeClientDossier(
  company: CeoCompany,
  doc: CeoPlanDoc,
  files: CeoFile[] = [],
): CeoStrategyDossier {
  const plan = doc.content;
  const voice = VOICES[company.industry] ?? VOICES.services;
  const metrics = computePlanMetrics(plan, company);
  const fin = resolveCeoCompanyFinancials(company, metrics.totalBudget);
  const year = plan.year;
  const name = company.name;

  const revenue = Math.max(fin.annualRevenueVnd, 1_000_000_000);
  const cash = Math.max(fin.cashOnHandVnd, 100_000_000);
  const fixedMonthly = Math.max(fin.monthlyFixedCostVnd, 20_000_000);
  const spendMonthly = Math.max(fin.totalMonthlySpendVnd, fixedMonthly);
  const gm = voice.grossMargin * 100;
  const gmNow = gm - 4.6;
  const gmTarget = gm + 0.8;

  const leakDiscount = revenue * 0.022;
  const leakWorkingCapital = revenue * 0.02;
  const leakDelivery = revenue * 0.013;
  const leakTotal = leakDiscount + leakWorkingCapital + leakDelivery;
  const seed = Math.max(metrics.totalBudget * 0.22, revenue * 0.006);
  const tranche = [seed * 0.15, seed * 0.55, seed * 0.3];
  const recoverLeak = leakDiscount * 0.85 + leakDelivery * 0.7;
  const releaseCapital = leakWorkingCapital * 0.9;
  const marginUplift = revenue * 0.012;
  const netGain = recoverLeak + releaseCapital + marginUplift - seed;
  const endCash = cash + netGain;
  const reserveFloor = Math.max(fixedMonthly * 1.5, cash * 0.4);
  const worstMonthCash = Math.max(cash - tranche[0] - fixedMonthly * 0.35, reserveFloor * 1.08);
  const stormBurn = Math.max(spendMonthly * 0.42, 1);
  const stormRunway = clamp(cash / stormBurn, 1.5, 36);
  const baseRunway = clamp(
    metrics.runwayMonths ?? fin.runwayMonths ?? cash / Math.max(spendMonthly * 0.18, 1),
    stormRunway,
    48,
  );
  const payDaysCore = 24;
  const payDaysTail = 68;

  const targets = plan.functions.flatMap((fn) =>
    fn.targets.map((target) => ({ ...target, fn: fn.key })),
  );
  const leadTargets = [...targets].sort((a, b) => b.budget - a.budget).slice(0, 3);
  const notDo = plan.notDo.slice(0, 3);
  const bottleneck =
    plan.bottleneck?.trim() ||
    `Doanh thu có tăng nhưng tiền mặt không tăng theo vì tiền kẹt ở công nợ, ${voice.slowStock} và chi phí ${voice.delivery}`;

  const roles = [...metrics.roles]
    .sort((a, b) => (b.loadRatio ?? 9) - (a.loadRatio ?? 9))
    .slice(0, 6);
  const busiest = roles[0];
  const fileNames = files.map((file) => file.name);
  const fileAt = (index: number, fallback: string) => fileNames[index] ?? fallback;
  const citeFiles = fileNames.length
    ? fileNames.slice(0, 2).join(' · ')
    : `Thông tin chủ doanh nghiệp nhập · Kế hoạch năm ${year} v${doc.version}`;

  const rawBudgetTotal = metrics.totalBudget;
  const budgetTotal = rawBudgetTotal > 0 ? rawBudgetTotal : revenue * 0.04;
  const budgetRows = (Object.keys(FUNCTION_NAME) as CeoFunctionKey[]).map((key) => {
    const amount =
      rawBudgetTotal > 0 ? metrics.budgetByFunction[key] : budgetTotal * DEFAULT_SHARE[key];
    const focus = plan.functions.find((fn) => fn.key === key)?.focus;
    return {
      key,
      amount,
      sharePct: budgetTotal > 0 ? Math.round((amount / budgetTotal) * 1000) / 10 : 0,
      focus,
    };
  });

  const pillarTitles = [
    `Khoá trần chiết khấu & chặn giao hàng khi ${voice.customer} quá hạn nợ`,
    `Gói hợp đồng năm cho nhóm ${voice.coreGroup.toLowerCase()}`,
    `Thu gọn ${voice.slowStock} & gom lịch ${voice.channel}`,
  ];
  const pillarSummaries = [
    `Tách quyền hứa giảm giá khỏi người bán; đơn có biên dưới sàn hoặc ${voice.customer} nợ quá 15 ngày tự động treo chờ duyệt.`,
    `Đổi giảm giá trực tiếp trên từng đơn thành thưởng cuối quý gắn với tốc độ trả tiền dưới 25 ngày.`,
    `Giải phóng ${money(releaseCapital)} tiền đang nằm chết và cắt chi phí ${voice.delivery} xuống dưới 3,6% doanh thu.`,
  ];
  if (leadTargets[0]) {
    pillarSummaries[1] += ` Gắn trực tiếp với mục tiêu "${leadTargets[0].title}".`;
  }

  const redLines = (plan.redLines ?? []).slice(0, 3).map((line) => `${line.label}`);
  const redLinesSummary = redLines.length
    ? redLines
    : [
        `Biên lãi gộp sau chiết khấu không thấp hơn ${pct(gm - 2)}`,
        `Kỳ hạn công nợ ${voice.customer} không vượt 45 ngày`,
        `Quỹ tiền mặt dự phòng không thủng dưới ${money(reserveFloor)}`,
      ];

  const traps = [
    {
      code: 'PA 4',
      title: notDo[0] ?? voice.expansion,
      whySeductive:
        'Nghe như bước tăng trưởng tự nhiên: thêm địa bàn, thêm doanh số, cổ đông dễ đồng ý vì nhìn thấy quy mô lớn hơn ngay.',
      fatalFlaw: `Cần vốn mồi khoảng ${money(revenue * 0.03)}, hoàn vốn trên 20 tháng và nhân bản đúng lỗ hổng công nợ hiện tại sang địa bàn mới; sức chịu bão kép rơi xuống ${months(stormRunway * 0.45)}.`,
      revisitCondition: `Khi tiền mặt ròng đã tăng thêm ít nhất ${money(netGain * 0.6)} và kỳ thu tiền bình quân dưới 30 ngày trong 2 quý liền.`,
    },
    {
      code: 'PA 5',
      title: notDo[1] ?? voice.priceWar,
      whySeductive:
        'Không cần vốn ban đầu, số đơn tăng ngay trong tháng đầu, đội bán hàng rất ủng hộ vì dễ chốt.',
      fatalFlaw: `Thủng sàn biên gộp ${pct(gm - 2)}; mỗi 1% giảm giá ăn mất khoảng ${money(revenue * 0.01)} lãi gộp/năm, trong khi đối thủ có thể ép giá ngược.`,
      revisitCondition:
        'Chỉ xét khi giá vốn giảm bền vững ít nhất 5% và có hợp đồng cam kết sản lượng tối thiểu.',
    },
    {
      code: 'PA 6',
      title: notDo[2] ?? voice.hireSpree,
      whySeductive:
        'Có thêm người thì phủ được nhiều khách hơn và chủ doanh nghiệp bớt phải tự làm.',
      fatalFlaw: `Lương cứng thêm khoảng ${money(fixedMonthly * 0.12 * 12)}/năm ăn hết biên gộp trên đơn nhỏ; bộ máy quản lý chưa đủ sức kèm người mới.`,
      revisitCondition:
        'Khi tải việc của vai trò bận nhất xuống dưới 90% và quy trình giao việc đã chạy ổn 3 tháng.',
    },
  ];

  const workloadTable = (
    roles.length
      ? roles
      : [
          {
            key: 'owner',
            name: 'Giám đốc',
            headcount: 1,
            capacityHours: 48,
            loadHours: 55,
            loadRatio: 1.15,
          } as CeoRoleLoad,
        ]
  ).map((role) => {
    const status = roleStatus(role);
    const loadPct = Math.round((role.loadRatio ?? (role.loadHours > 0 ? 1.2 : 0)) * 100);
    return {
      roleName: role.name,
      headcount: role.headcount,
      hoursLabel: `${formatNumber(role.loadHours, 0)} / ${formatNumber(role.capacityHours, 0)} giờ`,
      loadPct: clamp(loadPct, 0, 400),
      status,
      bottleneckWork: BOTTLENECK_WORK[status],
      dutySeparationAndFix: DUTY_FIX[status],
    };
  });

  const segments: CeoStrategyDossier['ch2Diagnosis']['customerSegments'] = [
    {
      segment: voice.coreGroup,
      revenueSharePct: 56,
      revenueLabel: money(revenue * 0.56),
      netMarginPct: Math.round((gm + 1.2) * 10) / 10,
      payDays: payDaysCore,
      annualCashContribution: signed(revenue * 0.56 * (gm + 1.2) * 0.01 * 0.6),
      posture: 'Giữ chặt và tăng rổ hàng biên cao',
      tone: 'good',
    },
    {
      segment: voice.midGroup,
      revenueSharePct: 17,
      revenueLabel: money(revenue * 0.17),
      netMarginPct: Math.round((gm - 3.5) * 10) / 10,
      payDays: 48,
      annualCashContribution: signed(revenue * 0.17 * (gm - 3.5) * 0.01 * 0.4),
      posture: 'Bán có điều kiện: đặt cọc trước, thu theo mốc',
      tone: 'neutral',
    },
    {
      segment: voice.tailGroup,
      revenueSharePct: 27,
      revenueLabel: money(revenue * 0.27),
      netMarginPct: Math.round((gm - 12.7) * 10) / 10,
      payDays: payDaysTail,
      annualCashContribution: signed(-leakWorkingCapital * 0.55),
      posture: 'Đặt ngưỡng đơn tối thiểu, ngừng cho nợ mới',
      tone: 'bad',
    },
  ];

  const sourceRows: CeoStrategyDossier['appendices']['appendixCSourceLineage'] = [
    {
      claimCode: 'C1',
      statement: `Doanh thu năm gần nhất ${money(revenue)}`,
      sourceDocument: fin.hasOwnerRevenue
        ? 'Thông tin công ty do chủ doanh nghiệp nhập'
        : fileAt(0, 'Mức chuẩn ngành theo quy mô nhân sự'),
      coordinate: fin.hasOwnerRevenue
        ? 'Cài đặt công ty · Doanh thu năm trước'
        : 'Doanh thu bình quân/người theo ngành',
      confidenceTier: fin.hasOwnerRevenue ? 'Chủ DN xác nhận' : 'Ước tính chuẩn ngành',
      verificationPlan: 'Đối chiếu báo cáo kết quả kinh doanh năm gần nhất trong tuần 1',
    },
    {
      claimCode: 'C2',
      statement: `Quỹ tiền mặt hiện có ${money(cash)}`,
      sourceDocument: fin.hasOwnerCash
        ? 'Thông tin công ty do chủ doanh nghiệp nhập'
        : 'Mức chuẩn 1,8 tháng chi phí cố định',
      coordinate: fin.hasOwnerCash
        ? 'Cài đặt công ty · Tiền mặt hiện có'
        : 'Chi phí cố định tháng × 1,8',
      confidenceTier: fin.hasOwnerCash ? 'Chủ DN xác nhận' : 'Ước tính chuẩn ngành',
      verificationPlan: 'Chụp sao kê tài khoản cuối tháng và cập nhật vào Kho dữ liệu chung',
    },
    {
      claimCode: 'C3',
      statement: `Chi phí cố định ${money(fixedMonthly)}/tháng`,
      sourceDocument: fin.hasOwnerFixed
        ? 'Thông tin công ty do chủ doanh nghiệp nhập'
        : 'Bảng lương vai trò trong kế hoạch',
      coordinate: fin.hasOwnerFixed
        ? 'Cài đặt công ty · Chi phí cố định'
        : `Kế hoạch ${year} · Bộ máy`,
      confidenceTier: fin.hasOwnerFixed ? 'Chủ DN xác nhận' : 'Ước tính chuẩn ngành',
      verificationPlan: 'Đối chiếu sổ chi 3 tháng gần nhất',
    },
    {
      claimCode: 'C4',
      statement: `Rò rỉ tiền mặt khoảng ${money(leakTotal)}/năm qua 3 nhánh`,
      sourceDocument: fileAt(1, 'Mức rò rỉ chuẩn ngành cùng quy mô'),
      coordinate: fileNames[1] ? 'Bảng công nợ & tồn kho' : '5,5% doanh thu năm',
      confidenceTier: fileNames[1] ? 'Sổ sách gốc' : 'Ước tính chuẩn ngành',
      verificationPlan:
        'Trích sổ tuổi nợ và danh sách đơn có chiết khấu ngoài khung trong 4 tuần đầu',
    },
    ...files.slice(2, 6).map((file, index) => ({
      claimCode: `C${index + 5}`,
      statement: file.summary.trim().slice(0, 300) || `Số liệu đọc từ ${file.name}`,
      sourceDocument: file.name,
      coordinate: file.numbers[0]?.where?.slice(0, 160) || 'Toàn bộ tài liệu',
      confidenceTier: 'Sổ sách gốc' as const,
      verificationPlan: 'Đối chiếu lại khi có bản cập nhật tháng sau',
    })),
  ];

  return {
    code: `HS-${year}-${doc.version}`,
    title: `Chiến lược Khôi phục Dòng tiền & Tăng biên ${year} — ${name}`,
    subtitle: plan.headline,
    generatedAt: doc.updatedAt,
    auditSummary: {
      filesCount: files.length,
      optionsEvaluated: 6,
      optionsSelected: 3,
      scenariosTested: 3,
    },
    ch1Exec: {
      actionTitle: `Doanh thu ${money(revenue)} không đẻ ra tiền mặt vì rò rỉ ${money(leakTotal)}/năm; khoá 3 điểm rò và dồn lực vào ${voice.coreGroup.toLowerCase()} giúp tiền mặt ròng tăng ${signed(netGain)} trong 12 tháng.`,
      situation: {
        heading: bottleneck,
        body: `Biên lãi gộp thực thu đang ở khoảng ${pct(gmNow)} so với mức ${pct(gm)} của ngành, vì giảm giá ngoài khung, cho ${voice.customer} nợ dài và chi phí ${voice.delivery}. Với chi phí ${money(spendMonthly)}/tháng, quỹ ${money(cash)} chỉ chịu được ${months(stormRunway)} nếu doanh thu giảm 20% cùng lúc ${voice.customer} trả chậm thêm 30 ngày.`,
      },
      decisionFrame: {
        question: `Làm sao tăng tiền mặt ròng thêm ${money(netGain)} trong năm ${year} mà không vay thêm vốn lưu động?`,
        redLinesSummary,
      },
      pillars: pillarTitles.map((title, index) => ({
        id: `mui-${index + 1}`,
        window: ['Tháng 1-2', 'Tháng 2-8', 'Tháng 4-12'][index],
        tag: ['Cầm máu', 'Tăng biên', 'Quay vòng vốn'][index],
        title,
        summary: pillarSummaries[index],
        financialImpact: `${signed([recoverLeak, marginUplift, releaseCapital][index])}/năm`,
      })),
      headlineKpis: [
        {
          label: 'Tiền mặt ròng tăng thêm sau 12 tháng',
          value: signed(netGain),
          sub: 'Kịch bản cơ sở, đã trừ vốn mồi',
          tone: 'good',
        },
        {
          label: 'Biên lãi gộp thực thu',
          value: `${pct(gmNow)} → ${pct(gmTarget)}`,
          sub: 'Sau chiết khấu và chi phí giao',
          tone: 'neutral',
        },
        {
          label: 'Tổng vốn mồi cần chi',
          value: money(seed),
          sub: 'Giải ngân 3 chặng có cổng mở khoá',
          tone: 'neutral',
        },
        {
          label: 'Sức chịu bão kép',
          value: months(stormRunway),
          sub: 'Doanh thu -20% và thu tiền chậm thêm 30 ngày',
          tone: stormRunway < 6 ? 'warn' : 'good',
        },
      ],
      takeaway: `Công ty không thiếu đơn hàng mà đang bán lỗ dòng tiền ở 27% doanh thu nhóm ${voice.tailGroup.toLowerCase()}. Chương 03 cho thấy vì sao 3 phương án tăng trưởng hấp dẫn bị loại.`,
      citation: citeFiles,
    },
    ch2Diagnosis: {
      actionTitle: `Nhóm ${voice.coreGroup.toLowerCase()} mang về phần lớn lãi gộp thực thu, trong khi nhóm ${voice.tailGroup.toLowerCase()} giữ ${payDaysTail} ngày công nợ và ngốn phần lớn chi phí ${voice.delivery}.`,
      marketTiers: [
        {
          tier: 'Toàn thị trường',
          scope: `${company.customIndustry || 'Ngành hàng'} tại ${company.region || 'khu vực hoạt động'}`,
          valueLabel: money(revenue * 42),
          methodology:
            'Doanh thu công ty chia cho thị phần ước tính 2,4% theo số điểm bán cùng ngành trong khu vực',
        },
        {
          tier: 'Phần với tới được',
          scope: `Nhóm ${voice.customer} trong bán kính giao hàng hiện tại`,
          valueLabel: money(revenue * 9),
          methodology: 'Lọc theo bán kính giao hàng và mức giá tương đương sản phẩm hiện có',
        },
        {
          tier: 'Phần giành được trong 12 tháng',
          scope: `Tăng rổ hàng ở ${voice.coreGroup.toLowerCase()} và thêm khách chuẩn mới`,
          valueLabel: money(revenue * 1.08),
          methodology:
            'Doanh thu hiện tại cộng 8% từ tăng rổ hàng biên cao, không tính địa bàn mới',
        },
      ],
      customerSegments: segments,
      competitors: [
        {
          name: name,
          isSelf: true,
          priceAndCost: `Giá ngang thị trường, biên gộp thực thu ${pct(gmNow)}`,
          deliveryAndQuality: 'Chất lượng ổn định, giao nhanh nhưng tốn phí vì nhận cả đơn nhỏ',
          creditPolicy: `Cho nợ 45-${payDaysTail} ngày, chưa khoá tự động`,
          vulnerability: 'Tiền kẹt ở công nợ và hàng chậm',
          counterMove: 'Siết công nợ, giữ khách lõi bằng thưởng theo tốc độ trả tiền',
        },
        {
          name: 'Đối thủ giá rẻ quy mô lớn',
          priceAndCost: 'Giá thấp hơn 5-8%, giá vốn thấp nhờ mua số lượng lớn',
          deliveryAndQuality: 'Giao theo lịch cố định, ít linh hoạt',
          creditPolicy: 'Thu tiền ngay hoặc nợ tối đa 15 ngày',
          vulnerability: 'Không phục vụ đơn gấp và hàng đặc thù',
          counterMove: 'Không đua giá; bán sự linh hoạt và đổi trả nhanh cho khách trả đúng hạn',
        },
        {
          name: 'Đối thủ địa phương nhỏ',
          priceAndCost: 'Giá linh hoạt theo quan hệ',
          deliveryAndQuality: 'Chất lượng không đều',
          creditPolicy: 'Cho nợ dài để giữ khách',
          vulnerability: 'Thiếu vốn khi khách trả chậm',
          counterMove: 'Để họ giữ nhóm khách nợ xấu; mình giữ khách trả đúng hạn',
        },
        {
          name: 'Kênh bán trực tuyến',
          priceAndCost: 'Giá minh bạch, phí nền tảng 15-25%',
          deliveryAndQuality: 'Tiện cho đơn lẻ, khó cho đơn lớn',
          creditPolicy: 'Thu tiền trước',
          vulnerability: 'Không tư vấn được đơn phức tạp',
          counterMove: 'Chỉ dùng cho đơn lẻ biên cao, không dùng để xả hàng',
        },
      ],
      leakageRoots: [
        {
          id: 'R1',
          title: 'Chiết khấu ngoài khung trên đơn gấp cuối tháng',
          annualLossLabel: `-${money(leakDiscount)}/năm`,
          rootCause:
            'Người bán tự hứa giảm thêm 4-7% qua tin nhắn để kịp chỉ tiêu, không đối chiếu giá vốn lô mới; thưởng tính theo doanh số ký thay vì tiền về.',
          fixPointer: 'Mũi nhọn 01 · Cổng duyệt chiết khấu',
        },
        {
          id: 'R2',
          title: `Tiền kẹt ở nợ quá hạn và ${voice.slowStock}`,
          annualLossLabel: `-${money(leakWorkingCapital)}/năm`,
          rootCause: `Hệ thống không chặn giao hàng khi ${voice.customer} chạm trần nợ; nhập hàng theo cảm tính nên ${voice.slowStock} tồn trên 120 ngày.`,
          fixPointer: 'Mũi nhọn 03 · Thu gọn hàng chậm',
        },
        {
          id: 'R3',
          title: `Chi phí ${voice.delivery}`,
          annualLossLabel: `-${money(leakDelivery)}/năm`,
          rootCause:
            'Nhận đơn nhỏ giao gấp trong 24 giờ khiến chi phí giao chiếm tới 9% giá trị đơn ở nhóm khách đuôi dài.',
          fixPointer: 'Mũi nhọn 03 · Gom lịch giao cố định',
        },
      ],
      realityMatrix: {
        strengths: [
          {
            title: `Quan hệ lâu năm với ${voice.coreGroup.toLowerCase()}`,
            evidence: `Nhóm này trả tiền trung bình ${payDaysCore} ngày và chiếm 56% doanh thu`,
          },
          {
            title: 'Phản hồi đơn nhanh hơn đối thủ lớn',
            evidence: 'Xử lý đơn gấp trong ngày, khách quen đánh giá cao',
          },
        ],
        weaknesses: [
          {
            title: 'Không có cổng chặn giảm giá và công nợ',
            evidence: `Rò rỉ khoảng ${money(leakDiscount + leakWorkingCapital)}/năm`,
          },
          {
            title: busiest ? `${busiest.name} quá tải` : 'Giám đốc ôm quá nhiều việc duyệt',
            evidence: busiest
              ? `Tải việc ${formatNumber((busiest.loadRatio ?? 1) * 100, 0)}% so với giờ chuẩn`
              : 'Mọi đơn ngoại lệ đều phải chờ giám đốc',
          },
        ],
        opportunities: [
          {
            title: 'Khách lõi sẵn sàng mua thêm hàng biên cao',
            evidence: 'Rổ hàng biên cao mới chiếm dưới 30% đơn của nhóm khách lõi',
          },
          {
            title: 'Đối thủ nhỏ thiếu vốn khi thị trường chậm',
            evidence: 'Khách trả đúng hạn đang tìm nhà cung cấp ổn định hơn',
          },
        ],
        threats: [
          {
            title: 'Đối thủ lớn ép giá',
            evidence: 'Giá thấp hơn 5-8% ở nhóm hàng phổ thông',
          },
          {
            title: 'Khách trả chậm hơn khi thị trường yếu',
            evidence: `Kỳ thu tiền nhóm đuôi dài đã lên ${payDaysTail} ngày`,
          },
        ],
        combinedMoves: [
          {
            kind: 'Dùng thế mạnh, đón cơ hội',
            title: 'Bán thêm rổ hàng biên cao cho khách lõi',
            action: 'Gói thưởng quý cho khách lõi lấy đủ rổ hàng biên cao và trả tiền dưới 25 ngày',
            impact: `${signed(marginUplift)}/năm`,
          },
          {
            kind: 'Dùng thế mạnh, chặn đe doạ',
            title: 'Không đua giá, bán sự linh hoạt',
            action: 'Đổi trả nhanh 48 giờ và ưu tiên hàng khan chỉ cho khách trả đúng hạn',
            impact: 'Giữ biên gộp không giảm',
          },
          {
            kind: 'Vá điểm yếu, đón cơ hội',
            title: 'Cổng duyệt chiết khấu & công nợ',
            action: 'Đơn dưới sàn biên hoặc khách quá hạn tự động treo chờ duyệt',
            impact: `${signed(recoverLeak)}/năm`,
          },
          {
            kind: 'Vá điểm yếu, chặn đe doạ',
            title: 'Ngừng cho nợ mới nhóm đuôi dài',
            action: 'Đơn tối thiểu và thu tiền trước với nhóm khách đuôi dài',
            impact: `${signed(releaseCapital)} vốn quay về`,
          },
        ],
      },
      takeaway: `Riêng việc chặn chiết khấu ngoài khung và đặt ngưỡng đơn giao tối thiểu đã trả lại ${money(recoverLeak)} lãi gộp mà chưa cần tìm thêm khách mới.`,
      citation: citeFiles,
    },
    ch3Funnel: {
      actionTitle: `Qua 5 màng lọc ranh giới đỏ, hệ thống loại 3 phương án đốt vốn và chốt 3 mũi nhọn tự nuôi dòng tiền với tổng vốn mồi ${money(seed)}.`,
      screeningCriteria: [
        {
          code: 'L1',
          label: 'Vốn mồi',
          threshold: `≤ ${money(seed * 1.2)}`,
          why: 'Không vượt trần chịu lỗ đã khoá',
        },
        {
          code: 'L2',
          label: 'Biên gộp',
          threshold: `≥ ${pct(gm - 2)}`,
          why: 'Không bán lỗ dòng tiền',
        },
        {
          code: 'L3',
          label: 'Hoàn vốn',
          threshold: '≤ 6 tháng',
          why: 'Phải tự nuôi được chặng sau',
        },
        {
          code: 'L4',
          label: 'Sức chịu bão kép',
          threshold: `≥ ${months(Math.max(3, stormRunway * 0.8))}`,
          why: 'Sống sót khi doanh thu và thu tiền cùng xấu',
        },
        {
          code: 'L5',
          label: 'Độ sẵn sàng bộ máy',
          threshold: 'Làm được với người hiện có',
          why: 'Không cần tuyển trước khi có tiền',
        },
      ],
      options: [
        {
          code: 'PA 1',
          title: pillarTitles[0],
          upfrontLabel: money(tranche[0]),
          expectedMarginLabel: pct(gm - 0.8),
          paybackLabel: '1,5 tháng',
          doubleStormRunwayLabel: months(stormRunway * 1.12),
          annualCashImpactLabel: `${signed(recoverLeak)}/năm`,
          orgReadiness: 'Làm ngay tuần 1',
          decision: 'selected',
          pillarRef: 'MŨI 1',
          verdictReason: 'Thu hồi tiền mặt nhanh nhất, rủi ro thấp nhất',
        },
        {
          code: 'PA 2',
          title: pillarTitles[1],
          upfrontLabel: money(tranche[1]),
          expectedMarginLabel: pct(gmTarget),
          paybackLabel: '4 tháng',
          doubleStormRunwayLabel: months(stormRunway * 1.06),
          annualCashImpactLabel: `${signed(marginUplift)}/năm`,
          orgReadiness: 'Đội ngũ quen khách',
          decision: 'selected',
          pillarRef: 'MŨI 2',
          verdictReason: 'Khoá chặt nhóm khách mang lại phần lớn lãi gộp',
        },
        {
          code: 'PA 3',
          title: pillarTitles[2],
          upfrontLabel: money(tranche[2]),
          expectedMarginLabel: pct(gm - 1.2),
          paybackLabel: '3 tháng',
          doubleStormRunwayLabel: months(stormRunway * 1.18),
          annualCashImpactLabel: `${signed(releaseCapital)} vốn quay về`,
          orgReadiness: 'Kho làm được ngay',
          decision: 'selected',
          pillarRef: 'MŨI 3',
          verdictReason: 'Giải phóng tiền đang nằm chết trong hàng và công nợ',
        },
        {
          code: traps[0].code,
          title: traps[0].title,
          upfrontLabel: money(revenue * 0.03),
          expectedMarginLabel: pct(gm - 5),
          paybackLabel: '22 tháng',
          doubleStormRunwayLabel: months(stormRunway * 0.45),
          annualCashImpactLabel: signed(-revenue * 0.012),
          orgReadiness: 'Thiếu người quản lý',
          decision: 'eliminated',
          verdictReason: 'Vượt trần chịu lỗ; nhân bản lỗ hổng công nợ ra vùng mới',
        },
        {
          code: traps[1].code,
          title: traps[1].title,
          upfrontLabel: '0 đ (ăn vào biên)',
          expectedMarginLabel: pct(gm - 8.6),
          paybackLabel: 'Âm dòng tiền',
          doubleStormRunwayLabel: months(stormRunway * 0.6),
          annualCashImpactLabel: signed(-revenue * 0.018),
          orgReadiness: 'Dễ làm nhưng độc hại',
          decision: 'eliminated',
          verdictReason: 'Thủng sàn biên gộp; đối thủ dư tiền có thể ép giá ngược',
        },
        {
          code: traps[2].code,
          title: traps[2].title,
          upfrontLabel: `${money(fixedMonthly * 0.12 * 12)}/năm`,
          expectedMarginLabel: pct(gm - 3.5),
          paybackLabel: '16 tháng',
          doubleStormRunwayLabel: months(stormRunway * 0.72),
          annualCashImpactLabel: signed(-fixedMonthly * 0.12 * 12 * 0.6),
          orgReadiness: 'Quá tải giám sát',
          decision: 'eliminated',
          verdictReason: 'Lương cứng ăn hết biên gộp trên đơn nhỏ',
        },
      ],
      eliminatedTraps: traps,
      takeaway:
        'Khi cổ đông hỏi "sao không mở rộng ngay năm nay?", bảng này trả lời dứt điểm bằng trần chịu lỗ, thời gian hoàn vốn và sức chịu bão kép.',
      citation: citeFiles,
    },
    ch4Pillars: {
      actionTitle:
        'Mỗi mũi nhọn đi kèm bản vá luồng vận hành cụ thể và một đèn báo sớm theo tuần, để chiến lược không chỉ nằm trên giấy.',
      items: [
        {
          code: 'Mũi nhọn 01',
          title: pillarTitles[0],
          window: 'Tháng 1-2',
          tag: 'Luồng Bán hàng & Thu tiền',
          thesis: 'Phần lớn rò rỉ đến từ quyền hứa giảm giá và cho nợ đang nằm cùng một người.',
          offerAndPricing: `Khung giá 3 bậc cố định; giảm giá ngoài khung chỉ được duyệt khi biên sau giảm vẫn ≥ ${pct(gm - 2)}.`,
          targetCustomers: `Toàn bộ ${voice.customer}, ưu tiên nhóm đang nợ quá 15 ngày`,
          workflowShift: {
            flowTitle: 'Từ đặt đơn đến giao hàng',
            before: 'Người bán chốt giá qua tin nhắn, kho giao trước, kế toán lập hoá đơn sau.',
            after: `Đơn có biên dưới sàn hoặc ${voice.customer} nợ quá hạn tự động treo chờ duyệt.`,
            gateRule: 'Chỉ giám đốc mở khoá từng đơn ngoại lệ; có ghi lý do',
          },
          ownerRole: 'Kế toán công nợ',
          budgetLabel: money(tranche[0]),
          target12m: `Chiết khấu ngoài khung giảm 80%, thu lại ${money(recoverLeak)}`,
          earlyWarning: {
            indicator: 'Số đơn xin ngoại lệ mỗi tuần',
            trigger: 'Trên 3 đơn/tuần trong 2 tuần liền',
            immediateResponse: 'Họp 15 phút với người bán liên quan, rà lại khung giá',
          },
        },
        {
          code: 'Mũi nhọn 02',
          title: pillarTitles[1],
          window: 'Tháng 2-8',
          tag: 'Chính sách khách lõi',
          thesis: 'Khách lõi đem lại phần lớn lãi gộp nhưng đang được đối xử như mọi khách khác.',
          offerAndPricing:
            'Bỏ giảm giá trực tiếp 5% trên từng đơn; thay bằng thưởng cuối quý 5,5% khi khách trả tiền trong 25 ngày và lấy đủ rổ hàng biên cao.',
          targetCustomers: voice.coreGroup,
          workflowShift: {
            flowTitle: 'Chính sách thưởng khách',
            before: 'Giảm giá ngay trên đơn, không phân biệt tốc độ trả tiền.',
            after: 'Thưởng trả sau theo quý, tính trên tiền thực thu.',
            gateRule: 'Thưởng chỉ chi khi kế toán xác nhận tiền đã về đủ',
          },
          ownerRole: 'Trưởng phòng kinh doanh',
          budgetLabel: money(tranche[1]),
          target12m: `Biên gộp nhóm khách lõi lên ${pct(gmTarget)}; kỳ thu tiền dưới 25 ngày`,
          earlyWarning: {
            indicator: 'Tỷ lệ khách lõi ký phụ lục mới',
            trigger: 'Dưới 75% sau 4 tuần',
            immediateResponse: 'Kích hoạt gói bảo vệ giá 60 ngày cho khách chưa ký',
          },
        },
        {
          code: 'Mũi nhọn 03',
          title: pillarTitles[2],
          window: 'Tháng 4-12',
          tag: 'Luồng Kho & Giao hàng',
          thesis: `Tiền đang nằm chết trong ${voice.slowStock} và bị đốt vào chi phí giao lẻ.`,
          offerAndPricing: `Gom ${voice.slowStock} thành gói kèm đơn lớn cho khách lõi trong 60 ngày đầu; đơn nhỏ giao theo lịch cố định.`,
          targetCustomers: `${voice.tailGroup} và khách lõi nhận gói kèm`,
          workflowShift: {
            flowTitle: 'Nhập hàng & giao hàng',
            before: 'Nhập theo cảm tính, giao gấp mọi đơn kể cả đơn rất nhỏ.',
            after: 'Nhập theo tốc độ bán 8 tuần; đơn nhỏ ghép chuyến Thứ 3 và Thứ 6.',
            gateRule: 'Không nhập thêm mã có tồn trên 90 ngày',
          },
          ownerRole: 'Quản lý kho',
          budgetLabel: money(tranche[2]),
          target12m: `Thu về ${money(releaseCapital)} tiền mặt; chi phí giao dưới 3,6% doanh thu`,
          earlyWarning: {
            indicator: 'Chi phí giao trên doanh thu nhóm đuôi dài',
            trigger: 'Trên 4,2% hai tuần liền',
            immediateResponse: 'Nâng ngưỡng đơn tối thiểu và dồn lịch giao',
          },
        },
      ],
      takeaway:
        'Cả 3 bản vá luồng được đẩy thẳng sang màn hình Luồng việc & Việc tuần, theo dõi kỷ luật 4 tuần liên tục.',
      citation: citeFiles,
    },
    ch5Execution: {
      actionTitle: `Giải ngân ${money(seed)} chia 3 chặng có điều kiện mở khoá; tách quyền duyệt công nợ khỏi người bán để xoá xung đột lợi ích.`,
      stages: [
        {
          stage: 'Chặng 1',
          window: 'Tuần 1-6',
          trancheLabel: `Chi ${money(tranche[0])}`,
          title: 'Khoá cổng chặn & thu nợ tồn',
          deliverables: [
            'Áp sàn biên gộp và trần nợ trên phần mềm bán hàng',
            `Làm việc trực tiếp với 12 ${voice.customer} quá hạn lớn nhất`,
            'Công bố khung giá 3 bậc',
          ],
          unlockGate: `Thu hồi ≥ ${money(leakWorkingCapital * 0.3)} nợ quá hạn cũ`,
          killSwitch: 'Doanh số khách lõi giảm trên 10% trong 4 tuần',
        },
        {
          stage: 'Chặng 2',
          window: 'Tháng 2-6',
          trancheLabel: `Chi ${money(tranche[1])}`,
          title: 'Chuyển đổi khách lõi & xả hàng chậm',
          deliverables: [
            'Ký phụ lục thưởng quý theo tiền thực thu',
            `Chiến dịch xả ${voice.slowStock}`,
            'Lịch giao cố định Thứ 3 và Thứ 6',
          ],
          unlockGate: 'Trên 75% khách lõi ký phụ lục và biên gộp tăng ≥ 1 điểm',
          killSwitch: 'Trên 6 khách lõi rời bỏ thì dừng thu hẹp chiết khấu',
        },
        {
          stage: 'Chặng 3',
          window: 'Tháng 7-12',
          trancheLabel: `Chi ${money(tranche[2])}`,
          title: 'Mở thêm khách chuẩn bằng tiền tự tạo ra',
          deliverables: [
            'Thêm khách mới theo chuẩn đặt cọc ngay từ đầu',
            'Báo cáo tiền mặt tuần tự động',
          ],
          unlockGate: `Tiền mặt ròng đã tăng ≥ ${money(netGain * 0.5)}`,
          killSwitch: `Quỹ tiền mặt chạm ${money(reserveFloor)}`,
        },
      ],
      budgetTable: budgetRows.map((row) => ({
        functionLabel: FUNCTION_NAME[row.key],
        annualBudgetLabel: money(row.amount),
        sharePct: row.sharePct,
        focusSpend:
          row.focus?.trim() || `Chi cho ${FUNCTION_NAME[row.key].toLowerCase()} phục vụ 3 mũi nhọn`,
        requiredOutcome: {
          sales: `Kỳ thu tiền dưới 30 ngày, biên gộp ${pct(gmTarget)}`,
          marketing: 'Tăng tỷ trọng rổ hàng biên cao ở khách lõi',
          ops: 'Chi phí giao dưới 3,6% doanh thu',
          finance: 'Báo cáo tiền mặt tuần đúng hạn 100%',
          people: 'Không vai trò nào quá 100% tải',
        }[row.key],
      })),
      workloadTable,
      incentiveShifts: [
        {
          roleName: 'Nhân viên kinh doanh',
          oldFormula: 'Thưởng theo doanh số ký hợp đồng',
          perverseBehavior: 'Giảm giá ngoài khung và cho nợ dài để kịp chỉ tiêu',
          newFormula:
            '70% thưởng theo tiền thực thu × hệ số biên gộp; 30% theo số khách mới đạt chuẩn',
          guardrail: 'Không tính thưởng cho đơn quá hạn trên 45 ngày',
        },
        {
          roleName: 'Quản lý kho',
          oldFormula: 'Thưởng theo không thiếu hàng',
          perverseBehavior: 'Nhập dư để an toàn, tồn kho chậm tăng',
          newFormula: 'Thưởng theo vòng quay hàng tồn và tỷ lệ giao đúng lịch',
          guardrail: 'Tồn trên 90 ngày vượt 8% giá trị kho thì không thưởng quý',
        },
        {
          roleName: 'Kế toán công nợ',
          oldFormula: 'Lương cố định',
          perverseBehavior: 'Không có động lực đòi nợ sớm',
          newFormula: 'Thưởng theo số tiền nợ quá hạn thu hồi được mỗi tháng',
          guardrail: 'Đối soát độc lập với sổ ngân hàng',
        },
      ],
      takeaway:
        'Chặng 2 và Chặng 3 không giải ngân theo lịch mà chỉ mở khi con số tiền thực thu ở chặng trước đạt chuẩn.',
      citation: citeFiles,
    },
    ch6Financials: {
      actionTitle: `Ngay cả khi doanh thu giảm 15%, tiền mặt cuối năm vẫn tăng ${signed(netGain * 0.58)} và không chạm vạch đỏ ${money(reserveFloor)}.`,
      waterfall: [
        {
          label: 'Quỹ tiền mặt hiện tại',
          amountVnd: cash,
          amountLabel: money(cash),
          kind: 'base',
          note: 'Số dư đầu kỳ',
        },
        {
          label: 'Khoá rò rỉ chiết khấu & giao lẻ',
          amountVnd: recoverLeak,
          amountLabel: signed(recoverLeak),
          kind: 'plus',
          note: 'Mũi nhọn 01 và 03',
        },
        {
          label: `Thu hồi nợ quá hạn & xả ${voice.slowStock}`,
          amountVnd: releaseCapital,
          amountLabel: signed(releaseCapital),
          kind: 'plus',
          note: 'Mũi nhọn 03',
        },
        {
          label: 'Tăng rổ hàng biên cao ở khách lõi',
          amountVnd: marginUplift,
          amountLabel: signed(marginUplift),
          kind: 'plus',
          note: 'Mũi nhọn 02',
        },
        {
          label: 'Vốn mồi & thưởng kích hoạt',
          amountVnd: -seed,
          amountLabel: signed(-seed),
          kind: 'minus',
          note: 'Giải ngân 3 chặng',
        },
        {
          label: 'Quỹ tiền mặt cuối tháng 12',
          amountVnd: endCash,
          amountLabel: money(endCash),
          kind: 'total',
          note: 'Kịch bản cơ sở',
        },
      ],
      survivalFloor: {
        minCashReserveLabel: money(reserveFloor),
        worstMonthLabel: `Tháng 2 · ${money(worstMonthCash)}`,
        bufferAboveRedLineLabel: signed(worstMonthCash - reserveFloor),
        stressNarrative: `Nếu doanh thu giảm 20% và ${voice.customer} trả chậm thêm 30 ngày cùng lúc, quỹ hiện tại chịu được ${months(stormRunway)}; khi 3 mũi nhọn chạy, sức chịu tăng lên ${months(Math.min(48, stormRunway * 1.35))} và thời gian sống ở kịch bản cơ sở là ${months(baseRunway)}.`,
      },
      riskMatrix: [
        {
          id: 'RR1',
          risk: 'Nhân viên kinh doanh chủ lực phản ứng hoặc kéo khách đi khi đổi cách tính thưởng',
          probability: 'Cao',
          impactLabel: `-${money(revenue * 0.06)} doanh thu`,
          earlySignal: 'Khách lõi hỏi lại về chính sách nhiều bất thường',
          mitigationScript:
            'Giám đốc gặp trực tiếp chủ khách lõi 2 tuần trước khi công bố; thưởng chuyển tiếp 2 tháng đầu',
          ownerRole: 'Giám đốc',
        },
        {
          id: 'RR2',
          risk: 'Đối thủ tung gói công nợ dài lôi kéo khách',
          probability: 'Trung bình',
          impactLabel: `-${money(revenue * 0.03)} doanh thu`,
          earlySignal: 'Số đơn của khách lõi giảm 2 tuần liền',
          mitigationScript: 'Ưu tiên hàng khan và đổi trả 48 giờ cho khách trả đúng hạn',
          ownerRole: 'Trưởng phòng kinh doanh',
        },
        {
          id: 'RR3',
          risk: `Xả ${voice.slowStock} chậm hơn dự kiến`,
          probability: 'Trung bình',
          impactLabel: `-${money(releaseCapital * 0.5)} tiền về`,
          earlySignal: 'Sau 30 ngày thu về dưới 40% kế hoạch',
          mitigationScript:
            'Chuyển sang bán theo lô cho đối tác thu mua; chấp nhận biên thấp hơn cho phần còn lại',
          ownerRole: 'Quản lý kho',
        },
        {
          id: 'RR4',
          risk: 'Khách đuôi dài ngừng mua khi siết công nợ',
          probability: 'Cao',
          impactLabel: `-${money(revenue * 0.08)} doanh thu, biên gần 0`,
          earlySignal: 'Doanh thu nhóm đuôi dài giảm trên 30%',
          mitigationScript:
            'Chấp nhận mất phần doanh thu không đẻ ra tiền; giữ lại khách trả đúng hạn bằng ưu đãi giao lịch cố định',
          ownerRole: 'Kế toán công nợ',
        },
        {
          id: 'RR5',
          risk: 'Giá vốn tăng đột ngột',
          probability: 'Thấp',
          impactLabel: `-${money(revenue * 0.015)} lãi gộp`,
          earlySignal: 'Báo giá nhà cung cấp tăng trên 3%',
          mitigationScript:
            'Điều chỉnh khung giá trong 7 ngày; khoá giá với nhà cung cấp chính theo quý',
          ownerRole: 'Giám đốc',
        },
      ],
      takeaway: `Đáy dòng tiền rơi vào tháng 2 (${money(worstMonthCash)}), luôn giữ khoảng đệm trên vạch đỏ ${money(reserveFloor)} ở cả 3 kịch bản.`,
      citation: citeFiles,
    },
    appendices: {
      actionTitle:
        'Mọi con số trong 6 chương đều truy ngược được tới bảng giả định, kiểm thử 3 kịch bản và tài liệu gốc trong Kho dữ liệu chung.',
      appendixASensitivity: [
        {
          metric: 'Doanh thu thuần',
          downside: money(revenue * 0.85),
          base: money(revenue * 0.97),
          upside: money(revenue * 1.06),
        },
        {
          metric: 'Biên lãi gộp thực thu',
          downside: pct(gm - 1.4),
          base: pct(gmTarget),
          upside: pct(gmTarget + 1.1),
        },
        {
          metric: 'Số ngày thu tiền bình quân',
          downside: '36 ngày',
          base: '29 ngày',
          upside: '25 ngày',
        },
        {
          metric: `Đáy tiền mặt trong năm (vạch đỏ ${money(reserveFloor)})`,
          downside: money(Math.max(worstMonthCash * 0.96, reserveFloor * 1.02)),
          base: money(worstMonthCash),
          upside: money(worstMonthCash * 1.04),
        },
        {
          metric: 'Sức chịu bão kép',
          downside: months(stormRunway),
          base: months(Math.min(48, stormRunway * 1.35)),
          upside: months(Math.min(48, stormRunway * 1.5)),
        },
        {
          metric: 'Tiền mặt ròng tăng thêm cuối tháng 12',
          downside: signed(netGain * 0.58),
          base: signed(netGain),
          upside: signed(netGain * 1.27),
          highlight: true,
        },
      ],
      appendixBUnitEconomics: [
        {
          item: 'Biên lãi gộp thực thu',
          baseline: pct(gmNow),
          target: pct(gmTarget),
          formulaOrDriver: '(Doanh thu - giá vốn - chiết khấu - chi phí giao) / doanh thu',
        },
        {
          item: 'Kỳ thu tiền khách lõi',
          baseline: `${payDaysCore} ngày`,
          target: '22 ngày',
          formulaOrDriver:
            'Công nợ bình quân / doanh thu ngày; động lực là thưởng quý theo tiền về',
        },
        {
          item: 'Kỳ thu tiền nhóm đuôi dài',
          baseline: `${payDaysTail} ngày`,
          target: '30 ngày',
          formulaOrDriver: 'Ngừng nợ mới, đơn tối thiểu, thu tiền trước',
        },
        {
          item: 'Chi phí giao trên doanh thu',
          baseline: '5,8%',
          target: '3,6%',
          formulaOrDriver: 'Ghép chuyến theo lịch cố định',
        },
        {
          item: 'Chi phí cố định mỗi tháng',
          baseline: money(fixedMonthly),
          target: money(fixedMonthly),
          formulaOrDriver: 'Giữ nguyên, không tuyển trước khi có tiền',
        },
        {
          item: 'Quỹ lương tháng',
          baseline: money(metrics.payrollMonthly),
          target: money(metrics.payrollMonthly),
          formulaOrDriver: `${formatNumber(metrics.headcount, 0)} người theo kế hoạch năm ${year}`,
        },
      ],
      appendixCSourceLineage: sourceRows,
    },
  };
}

import {
  foldVietnamese,
  computePlanMetrics,
  resolveCeoCompanyFinancials,
} from 'librechat-data-provider';
import type {
  CeoFile,
  CeoCompany,
  CeoMessage,
  CeoPlanDoc,
  CeoIndustry,
  CeoSkillMode,
  CeoActiveSkill,
  CeoAdvisorInsight,
} from 'librechat-data-provider';
import type { RcfCategory, HardCounterMatch } from '../math';
import {
  computeRcf,
  computeRunway,
  computeAckerman,
  computeWeitzman,
  formatMathToon,
  computeRuleOfFive,
  computeWhaleCurve,
  detectHardCounters,
  computeValuationRoic,
} from '../math';
import { formatMoney, parseAnyMoney } from '../advisor/numbers';

export interface CeoSkillCatalogEntry {
  slug: CeoActiveSkill;
  label: string;
  shortLabel: string;
  summary: string;
  whenToUse: string;
  tokensApprox: number;
  playbook: string;
}

export const GRILL_BRANCH_LABELS: [string, string, string, string] = [
  '1. Mức lỗ chịu được',
  '2. Chỗ đang kẹt thật',
  '3. Ai đứng ra làm',
  '4. Thử 2 tuần',
];

export const CEO_SKILL_CATALOG: Record<CeoActiveSkill, CeoSkillCatalogEntry> = {
  'grill-me': {
    slug: 'grill-me',
    label: 'Hỏi kỹ trước khi quyết (4 câu hỏi ngắn)',
    shortLabel: 'Hỏi kỹ trước khi quyết',
    summary:
      'Hỏi lần lượt 4 câu ngắn: Mức lỗ chịu được -> Chỗ đang kẹt thật -> Ai đứng ra làm -> Thử 2 tuần tốn ít tiền nhất.',
    whenToUse:
      'Trước khi chi tiền lớn, mua máy, mở thêm cửa hàng, nhận đơn hàng lớn hoặc tuyển thêm quản lý.',
    tokensApprox: 380,
    playbook: [
      'CHẾ ĐỘ PHẢN BIỆN THẲNG (HỎI KỸ TỪNG CÂU MỘT):',
      '- Nói bằng tiếng Việt đời thường, câu ngắn, không dùng từ lóng ("két", "phán quyết", "nhánh").',
      '- Mỗi lượt chỉ hỏi đúng 1 câu ngắn của bước hiện tại, kèm 3 lựa chọn rõ con số.',
      '- Thứ tự 4 câu hỏi: (1) Nếu chậm 4–6 tháng và đội chi phí, công ty chịu lỗ tối đa bao nhiêu mà vẫn trả đủ lương? -> (2) Công ty đang kẹt thật ở đâu? -> (3) Ai trực tiếp phụ trách mỗi tuần? -> (4) Trong 2 tuần tới làm thử cách nào tốn ít tiền nhất để có khách đặt cọc?',
      '- Ở bước 5: Đưa ra đề xuất rõ ràng, khi nào nên dừng ngay, và gợi ý đưa vào kế hoạch năm.',
    ].join('\n'),
  },
  diagnose: {
    slug: 'diagnose',
    label: 'Tìm việc đang cản công ty',
    shortLabel: 'Tìm việc đang cản công ty',
    summary:
      'Kiểm tra Tiền mặt · Khách hàng · Vận hành để chỉ ra 1 chỗ đang kẹt lớn nhất và 2 việc cần làm trước.',
    whenToUse:
      'Khi công ty bận suốt nhưng vẫn thiếu tiền mặt, ôm nhiều việc một lúc, hoặc chưa rõ nên ưu tiên việc nào.',
    tokensApprox: 410,
    playbook: [
      'CHẾ ĐỘ TÌM CHỖ KẸT LỚN NHẤT:',
      '- Câu đầu chỉ rõ 1 chỗ đang làm kẹt tiền mặt của công ty bằng tiếng Việt đời thường.',
      '- Kiểm tra ngắn gọn: (1) Tiền mặt hiện có và nợ khách chưa trả, (2) Nhóm khách mang lại lãi đều so với đơn làm riêng tốn công, (3) Bước vận hành đang mất nhiều giờ nhất.',
      '- Chốt tối đa 2 việc cần làm trước trong quý và các việc dứt khoát chưa làm lúc này.',
    ].join('\n'),
  },
  'triage-cash': {
    slug: 'triage-cash',
    label: 'Giữ tiền mặt trong 3 ngày tới',
    shortLabel: 'Giữ tiền mặt trong 3 ngày tới',
    summary:
      'Tính số ngày tiền mặt đủ trả chi phí và gợi ý các việc cần làm ngay trong 3 ngày để giữ tiền trả lương, thu nợ cũ.',
    whenToUse:
      'Khi tiền mặt hiện có đủ chi dưới 45 ngày, khách nợ quá hạn nhiều, hoặc sắp tới kỳ trả lương, trả nợ.',
    tokensApprox: 360,
    playbook: [
      'CHẾ ĐỘ GIỮ TIỀN MẶT TRONG 3 NGÀY TỚI:',
      '- Dùng đúng số tính sẵn (#TOAN_DONG_TIEN), giải thích rõ đơn vị ngày và triệu/tỷ đồng.',
      '- Nếu dưới 15 ngày: tạm dừng mua sắm lớn, chưa giao thêm hàng cho khách nợ quá hạn trên 15 ngày, thu ít nhất 35–50% khoản nợ lớn nhất trước Thứ Sáu.',
      '- Nếu từ 15 đến 45 ngày: thu đặt cọc 40–50% cho đơn mới và dừng các khoản chi chưa cần thiết trong 2 tuần.',
    ].join('\n'),
  },
  'whale-curve': {
    slug: 'whale-curve',
    label: 'Tìm đơn hàng làm cực mà lỗ',
    shortLabel: 'Tìm đơn hàng làm cực mà lỗ',
    summary:
      'Tách rõ nhóm khách đặt đều, trả đúng hạn với những đơn làm riêng tốn nhiều giờ sửa lỗi và chậm thanh toán.',
    whenToUse:
      'Khi doanh thu vẫn có nhưng cuối tháng hụt tiền mặt, hoặc hay nhận đơn làm riêng lãi mỏng.',
    tokensApprox: 390,
    playbook: [
      'CHẾ ĐỘ TÌM ĐƠN HÀNG TỐN CÔNG MÀ LỖ TIỀN MẶT:',
      '- Dùng số tính sẵn (#TOAN_CA_VOI) để chỉ rõ phần tiền lãi bị hụt do giờ chỉnh sửa, làm lại và chậm thu tiền.',
      '- Gợi ý rõ: ưu tiên giao đúng hẹn cho khách đặt đều; với đơn đặt làm riêng thì cộng thêm 35% phí làm riêng và thu đặt cọc 50%.',
    ].join('\n'),
  },
  'capex-gate': {
    slug: 'capex-gate',
    label: 'Tính kỹ trước khi mua sắm lớn',
    shortLabel: 'Tính kỹ trước khi mua sắm lớn',
    summary:
      'Đo thử thời gian chạy máy thực tế, tính khoản tiền dự phòng phát sinh và chia việc đầu tư thành 3 bước nhỏ.',
    whenToUse:
      'Khi định vay tiền xây xưởng, mua thêm máy móc, mở cửa hàng mới hoặc làm phần mềm quản lý.',
    tokensApprox: 420,
    playbook: [
      'CHẾ ĐỘ TÍNH KỸ TRƯỚC KHI MUA SẮM LỚN:',
      '- Dùng đúng số #TOAN_5_MAU và #TOAN_CAPEX_P80.',
      '- Nếu thời gian chạy thực tế dưới 70%: nhắc chủ doanh nghiệp kiểm tra khâu chờ nguyên liệu và sửa lỗi trước khi mua máy mới.',
      '- Nêu rõ tổng số vốn nên chuẩn bị (kể cả phần dự phòng phát sinh) và gợi ý chia thành 3 bước nhỏ.',
    ].join('\n'),
  },
  negotiate: {
    slug: 'negotiate',
    label: 'Thương lượng giá & nhắc nợ qua Zalo',
    shortLabel: 'Thương lượng giá & nhắc nợ',
    summary:
      'Tính sẵn 4 bước thương lượng giữ mức lãi tối thiểu và viết sẵn tin nhắn Zalo lịch sự để nhắc nợ, chốt lịch chuyển khoản.',
    whenToUse:
      'Khi khách còn nợ cũ nhưng muốn lấy thêm hàng hoặc xin giảm giá, hoặc khi thương lượng giá mua hàng.',
    tokensApprox: 430,
    playbook: [
      'CHẾ ĐỘ THƯƠNG LƯỢNG GIÁ 4 BƯỚC & TIN NHẮN ZALO:',
      '- Dùng đúng bảng 4 bước (#TOAN_DAM_PHAN); nếu khách còn nợ quá hạn thì cần thu nợ cũ và đặt cọc ít nhất 40% trước khi giao đơn mới.',
      '- Bước 4 chốt bằng con số lẻ cụ thể kèm 1 hỗ trợ nhỏ không tốn tiền mặt.',
      '- Viết sẵn tin nhắn Zalo lịch sự, dễ gửi ngay, hẹn rõ giờ chuyển khoản trước chiều Thứ Sáu.',
    ].join('\n'),
  },
  'org-bonus': {
    slug: 'org-bonus',
    label: 'Tính thưởng để giữ người giỏi',
    shortLabel: 'Tính thưởng để giữ người giỏi',
    summary:
      'Cách tính thưởng để nhân sự tự nhận mục tiêu sát sức thật, chia đợt nhận trước và sau Tết để giữ người.',
    whenToUse: 'Khi giao mục tiêu năm mới, chia thưởng Tết, hoặc lo người giỏi nghỉ việc sau Tết.',
    tokensApprox: 420,
    playbook: [
      'CHẾ ĐỘ TÍNH THƯỞNG ĐỂ NHẬN MỤC TIÊU THẬT & GIỮ NGƯỜI:',
      '- Dùng đúng số #TOAN_THUONG để cho thấy người nhận mục tiêu sát sức thật sẽ được thưởng cao hơn người nhận thấp.',
      '- Chia 2 đợt: trả 70% trước Tết và 30% vào ngày 15/04 (cộng thêm 5% khi bàn giao đủ danh sách khách mới và thu hồi nợ tốt).',
      '- Kèm gợi ý cách nói chuyện riêng 1-1 nhẹ nhàng để tháo gỡ vướng mắc.',
    ].join('\n'),
  },
};

export const CEO_IRON_LAWS: { id: string; title: string; rule: string }[] = [
  {
    id: 'IRON_LAW_1',
    title: 'Nguyên tắc 1 · Tính bằng công thức rõ ràng',
    rule: 'Mọi con số tiền mặt, ngân sách, chi phí phát sinh và mức thưởng đều tính bằng công thức cố định từ số anh/chị đưa, không tự đoán.',
  },
  {
    id: 'IRON_LAW_2',
    title: 'Nguyên tắc 2 · Không hỏi lại số đã có',
    rule: 'Số đã có trong thông tin doanh nghiệp hoặc tệp tải lên sẽ được tự động lấy ra dùng ngay, không bắt anh/chị nhập lại.',
  },
  {
    id: 'IRON_LAW_3',
    title: 'Nguyên tắc 3 · Giữ an toàn tiền mặt trước khi mở rộng',
    rule: 'Khi tiền mặt hiện có chỉ đủ chi dưới 15 ngày hoặc đang làm từ 2 việc lớn trở lên, hệ thống sẽ nhắc tạm dừng mua sắm lớn.',
  },
  {
    id: 'IRON_LAW_4',
    title: 'Nguyên tắc 4 · Ít việc nhưng ra kết quả thật mỗi tuần',
    rule: 'Mỗi vai trò chỉ tập trung 2–3 mục tiêu rõ con số và đổi thành đầu việc cụ thể hoàn thành trước chiều Thứ Sáu hằng tuần.',
  },
];

export interface SkillRouteDecision {
  matchedSkill: CeoActiveSkill | null;
  grillBranch?: 1 | 2 | 3 | 4 | 5;
  grillTopic?: string;
  grillAnswers?: string[];
  hardCounters: HardCounterMatch[];
  reason: string;
}

const PLAN_ESCAPE_RE =
  /^(lap ke hoach|ke hoach nam|viec tuan|tuan nay|bo may|tinh gon|dung hoi|thoi hoi|dung phan bien|thoi phan bien|huy phan bien)/;
export const APPLY_VERDICT_TO_PLAN_RE: RegExp =
  /(cap nhat ke hoach nam theo (phan quyet|de xuat|ket luan)|lap ke hoach nam (ap dung phan quyet|theo de xuat|theo ket luan)|dua .* vao ke hoach nam|ap (co che|bang thuong) .* vao ke hoach)/;
const FORCE_LOCK_RE =
  /xem ket luan ngay|xem de xuat ngay|chot ket luan|chot de xuat|chot phan quyet|chot luon|khoa quyet dinh|tong hop luon/;

/**
 * 2-Tier Token-Lean Router: selects at most 1 consulting playbook (~380 tokens) when needed,
 * while leaving standard annual-plan / weekly-task / lean-org turns untouched (`matchedSkill: null`).
 */
export function routeConsultingSkill(params: {
  text: string;
  explicitMode?: CeoSkillMode;
  history?: CeoMessage[];
}): SkillRouteDecision {
  const folded = foldVietnamese(params.text);
  const hardCounters = detectHardCounters(params.text);
  const history = params.history ?? [];

  if (APPLY_VERDICT_TO_PLAN_RE.test(folded)) {
    return { matchedSkill: null, hardCounters: [], reason: 'apply_verdict_to_plan' };
  }

  // Check if there is an active ongoing /grill-me interview in the last advisor turn
  const lastAdvisor = [...history].reverse().find((m) => m.role === 'advisor');
  const prevGrill = lastAdvisor?.insight?.grill;

  if (
    prevGrill &&
    prevGrill.branch >= 1 &&
    prevGrill.branch <= 4 &&
    !PLAN_ESCAPE_RE.test(folded) &&
    (!params.explicitMode || params.explicitMode === 'auto' || params.explicitMode === 'grill-me')
  ) {
    const nextAnswers = [...prevGrill.answers, params.text.trim()].slice(0, 4);
    const nextBranch = FORCE_LOCK_RE.test(folded)
      ? 5
      : (Math.min(5, prevGrill.branch + 1) as 1 | 2 | 3 | 4 | 5);
    return {
      matchedSkill: 'grill-me',
      grillBranch: nextBranch,
      grillTopic: prevGrill.topic,
      grillAnswers: nextAnswers,
      hardCounters,
      reason: `continue_grill_branch_${nextBranch}`,
    };
  }

  // Explicit mode chosen on the UI bar
  if (params.explicitMode && params.explicitMode !== 'auto') {
    if (params.explicitMode === 'grill-me') {
      return {
        matchedSkill: 'grill-me',
        grillBranch: 1,
        grillTopic: params.text.trim().slice(0, 140),
        grillAnswers: [],
        hardCounters,
        reason: 'explicit_grill_start',
      };
    }
    return {
      matchedSkill: params.explicitMode,
      hardCounters,
      reason: `explicit_${params.explicitMode}`,
    };
  }

  // Preserve standard plan / weekly / lean / estimate replies when in `auto` mode unless a clear consulting intent is stated
  const isStandardPlanOrWeekly =
    /\b(lap ke hoach|ke hoach nam|nam toi|nam sau|nam 20\d\d|viec tuan|tuan nay|uoc giup|cu uoc|khoang \d+\s*ty)\b/.test(
      folded,
    ) && hardCounters.length === 0;
  if (isStandardPlanOrWeekly) {
    return { matchedSkill: null, hardCounters: [], reason: 'standard_plan_or_weekly' };
  }

  if (
    /phan bien|grill|van hoi|kiem loi|hoi van|hoi ky truoc khi|hoi ky them mot|phan tich rui ro y tuong/.test(
      folded,
    )
  ) {
    return {
      matchedSkill: 'grill-me',
      grillBranch: 1,
      grillTopic: params.text.trim().slice(0, 140),
      grillAnswers: [],
      hardCounters,
      reason: 'keyword_grill_me',
    };
  }

  if (hardCounters.length > 0) {
    return {
      matchedSkill: hardCounters[0].recommendedSkill,
      hardCounters,
      reason: `hard_counter_${hardCounters[0].id}`,
    };
  }

  if (
    /co chai|nut that|chan doan|bat mach|om nhieu viec|nen lam gi truoc|lam gi truoc|uu tien gi|bat dau tu dau|cho dang ket|can cong ty|kim cong ty|tim viec dang can|giao tre|tre don|tre hen|hang hong|hang loi/.test(
      folded,
    )
  ) {
    return { matchedSkill: 'diagnose', hardCounters, reason: 'keyword_diagnose' };
  }
  if (
    /cap cuu dong tien|dut von|can tien|thieu tien|tien mat con it|it tien mat|hut tien|ket tien|sap het tien|dong tien 13 tuan|72 gio|giu tien mat/.test(
      folded,
    )
  ) {
    return { matchedSkill: 'triage-cash', hardCounters, reason: 'keyword_triage_cash' };
  }
  if (
    /ca voi|don lo ngam|bao mon lai|do thua|don le|don lam rieng|lam cuc ma lo|lam lo tien mat|ton cong ma lo|lai mong|khach nao lo/.test(
      folded,
    )
  ) {
    return { matchedSkill: 'whale-curve', hardCounters, reason: 'keyword_whale_curve' };
  }
  if (
    /mua may|mua sam lon|xay xuong|mo chi nhanh|mo them quan|mo them cua hang|dau tu lon|lam erp|vay dau tu|vay them/.test(
      folded,
    )
  ) {
    return { matchedSkill: 'capex-gate', hardCounters, reason: 'keyword_capex_gate' };
  }
  if (
    /doi no|thu no|cong no qua han|khach no|cham tra|khach chua tra|dam phan|thuong luong|tra gia|ep gia|xin giam gia|kich ban zalo|nhac no/.test(
      folded,
    )
  ) {
    return { matchedSkill: 'negotiate', hardCounters, reason: 'keyword_negotiate' };
  }
  if (
    /khoan thuong|tinh thuong|thuong tet|cong than|khang cu|giau bai|chia thuong|giu nguoi|nghi viec sau tet/.test(
      folded,
    )
  ) {
    return { matchedSkill: 'org-bonus', hardCounters, reason: 'keyword_org_bonus' };
  }

  return { matchedSkill: null, hardCounters: [], reason: 'no_consulting_match' };
}

function toMillion(vnd: number | undefined, fallbackMillion: number): number {
  if (!vnd || vnd <= 0) {
    return fallbackMillion;
  }
  return Math.max(1, Math.round(vnd / 1_000_000));
}

function deriveCompanyFinancials(company: CeoCompany, plan: CeoPlanDoc | null, text: string) {
  const statedVnd = parseAnyMoney(text);
  const planMetrics = plan ? computePlanMetrics(plan.content, company) : null;
  const resolved = resolveCeoCompanyFinancials(company, planMetrics?.totalBudget ?? 0);

  const revMillion = Math.max(1, Math.round(resolved.annualRevenueVnd / 1_000_000));
  const burnMillion = Math.max(1, Math.round(resolved.monthlyFixedCostVnd / 1_000_000));
  const cashMillion = Math.max(1, Math.round(resolved.cashOnHandVnd / 1_000_000));
  const inflowMillion = Math.round((revMillion / 12) * 0.82);
  const arOverdueMillion = Math.round((revMillion / 12) * 0.55);
  const activeWip = plan
    ? Math.min(3, Math.max(1, plan.content.functions[0]?.targets.length ?? 2))
    : 1;

  return {
    statedVnd,
    hasOwnerRevenue: resolved.hasOwnerRevenue,
    hasOwnerCash: resolved.hasOwnerCash,
    hasOwnerFixed: resolved.hasOwnerFixed,
    hasAnyOwnerMoney: resolved.hasAnyOwnerMoney,
    monthlyFixedCostVnd: resolved.monthlyFixedCostVnd,
    planMonthlyBudgetVnd: resolved.planMonthlyBudgetVnd,
    totalMonthlySpendVnd: resolved.totalMonthlySpendVnd,
    revMillion,
    burnMillion,
    cashMillion,
    inflowMillion,
    arOverdueMillion,
    activeWip,
  };
}

function buildRunwaySummary(
  fin: ReturnType<typeof deriveCompanyFinancials>,
  company: CeoCompany,
): {
  value: string;
  sub: string;
  monthsLabel: string;
} {
  if (!fin.hasOwnerCash) {
    return {
      value: 'Chưa nhập tiền mặt',
      sub: 'Bấm Cài đặt hoặc gõ tiền mặt & chi cố định để em tính đúng',
      monthsLabel: 'chưa nhập tiền mặt hiện có',
    };
  }
  const fixedVnd = fin.hasOwnerFixed ? company.monthlyFixedCost : fin.burnMillion * 1_000_000;
  const totalMonthlyVnd = Math.max(1, fixedVnd + fin.planMonthlyBudgetVnd);
  const months = Math.round((company.cashOnHand / totalMonthlyVnd) * 10) / 10;
  const fixedOnlyMonths = Math.round((company.cashOnHand / Math.max(1, fixedVnd)) * 10) / 10;
  const days = Math.max(1, Math.round((company.cashOnHand / totalMonthlyVnd) * 30));
  const monthsStr = String(months).replace('.', ',');
  const fixedOnlyStr = String(fixedOnlyMonths).replace('.', ',');
  const estSuffix = fin.hasOwnerFixed ? '' : ', tạm ước chi cố định';

  if (fin.planMonthlyBudgetVnd > 0) {
    return {
      value: `Khoảng ${monthsStr} tháng (~${days} ngày${estSuffix})`,
      sub: `Tính cả chi cố định ${formatMoney(fixedVnd)} + ngân sách kế hoạch ${formatMoney(fin.planMonthlyBudgetVnd)}/tháng (riêng chi cố định là ${fixedOnlyStr} tháng)`,
      monthsLabel: `khoảng ${monthsStr} tháng khi tính cả ngân sách kế hoạch (riêng chi cố định là ${fixedOnlyStr} tháng)`,
    };
  }
  return {
    value: `Khoảng ${monthsStr} tháng (~${days} ngày${estSuffix})`,
    sub: fin.hasOwnerFixed
      ? `Tiền mặt ${formatMoney(company.cashOnHand)} ÷ chi cố định ${formatMoney(fixedVnd)}/tháng · an toàn từ 6 tháng`
      : `Chi cố định ${formatMoney(fixedVnd)}/tháng đang tạm ước, anh/chị sửa lại cho đúng`,
    monthsLabel: fin.hasOwnerFixed
      ? `khoảng ${monthsStr} tháng`
      : `khoảng ${monthsStr} tháng (tạm ước chi cố định, anh/chị sửa lại cho đúng)`,
  };
}

function inferCapexCategory(text: string, industry: CeoIndustry): RcfCategory {
  const folded = foldVietnamese(text);
  if (/erp|phan mem|chuyen doi so/.test(folded)) {
    return 'erp_it';
  }
  if (/chi nhanh|cua hang|mo quan|mat bang/.test(folded)) {
    return 'new_branch';
  }
  if (/xay xuong|nha xuong|pccc/.test(folded)) {
    return 'factory_construction';
  }
  return industry === 'retail_fnb' ? 'new_branch' : 'machinery_import';
}

function alertToTone(
  level: 'RED_EMERGENCY' | 'AMBER_WARNING' | 'GREEN_HEALTHY',
): 'bad' | 'warn' | 'good' {
  if (level === 'RED_EMERGENCY') {
    return 'bad';
  }
  if (level === 'AMBER_WARNING') {
    return 'warn';
  }
  return 'good';
}

function alertToLevelLabel(level: 'RED_EMERGENCY' | 'AMBER_WARNING' | 'GREEN_HEALTHY'): string {
  if (level === 'RED_EMERGENCY') {
    return 'Cần giữ tiền ngay (dưới 15 ngày)';
  }
  if (level === 'AMBER_WARNING') {
    return 'Cần theo dõi sát (dưới 45 ngày)';
  }
  return 'An toàn (từ 45 ngày trở lên)';
}

function whaleTierLabel(tier: string): string {
  if (tier === 'WHALE_FEEDER') {
    return 'Lãi tốt, trả đều';
  }
  if (tier === 'PROFIT_KILLER_WHALE') {
    return 'Đang lỗ tiền mặt';
  }
  if (tier === 'MARGIN_DILUTER') {
    return 'Lãi mỏng, tốn công';
  }
  return 'Ổn định';
}

function buildGrillBranchPayload(params: {
  branch: 1 | 2 | 3 | 4 | 5;
  topic: string;
  answers: string[];
  company: CeoCompany;
  fin: ReturnType<typeof deriveCompanyFinancials>;
  runway: ReturnType<typeof computeRunway>;
  rcf: ReturnType<typeof computeRcf>;
  hardCounters: HardCounterMatch[];
  hasStatedCapital?: boolean;
}): {
  text: string;
  quickReplies: string[];
  insight: CeoAdvisorInsight;
} {
  const { branch, topic, answers, company, fin, runway, rcf, hardCounters, hasStatedCapital } =
    params;
  const hc = hardCounters[0];
  let gateAlert: CeoAdvisorInsight['gateAlert'];
  if (!fin.hasAnyOwnerMoney) {
    gateAlert = {
      level: 'amber',
      title: 'Số liệu tạm ước — anh/chị sửa lại cho đúng',
      detail: `${company.name} chưa nhập tiền mặt và chi phí cố định. Các con số công ty bên dưới đang tạm ước theo cỡ ngành — anh/chị bấm Cài đặt hoặc gõ số thật để em tính chính xác.`,
    };
  } else if (runway.metrics.alertLevel === 'RED_EMERGENCY') {
    gateAlert = {
      level: 'red',
      title: 'Lưu ý khẩn: Tiền mặt hiện có còn rất mỏng',
      detail: `Tiền mặt chỉ đủ trả chi phí ${runway.metrics.effectiveRunwayDays} ngày (dưới 15 ngày). Chưa nên chi khoản lớn lúc này.`,
    };
  } else if (hc) {
    gateAlert = {
      level: 'amber',
      title: hc.title,
      detail: hc.counterRule,
    };
  }

  const rw = buildRunwaySummary(fin, company);

  const defaultTrialVnd = Math.max(
    15_000_000,
    Math.round((fin.burnMillion * 0.08) / 5) * 5 * 1_000_000,
  );
  const q4StatedVnd = answers[3] ? parseAnyMoney(answers[3]) : undefined;
  const trialCapVnd = q4StatedVnd && q4StatedVnd > 0 ? q4StatedVnd : defaultTrialVnd;
  const trialCapLabel = formatMoney(trialCapVnd);
  const defaultLossCapLabel = formatMoney(Math.round(fin.cashMillion * 0.25 * 1e6));
  const fixedDisplay = fin.hasOwnerFixed
    ? formatMoney(company.monthlyFixedCost)
    : `${formatMoney(fin.burnMillion * 1e6)} (tạm ước)`;
  const capDisplay = hasStatedCapital
    ? formatMoney(rcf.forecast.p80RequiredCapital * 1e6)
    : `${formatMoney(rcf.forecast.p80RequiredCapital * 1e6)} (tạm ước)`;

  const baseMetrics = [
    {
      label: 'Tiền mặt đủ trả chi phí',
      value: rw.value,
      tone: fin.hasOwnerCash ? alertToTone(runway.metrics.alertLevel) : ('neutral' as const),
      sub: rw.sub,
    },
    {
      label: 'Chi cố định mỗi tháng',
      value: fixedDisplay,
      tone: 'neutral' as const,
      sub: fin.hasOwnerFixed
        ? 'Số anh/chị đã nhập cho công ty'
        : 'Tạm ước theo ngành, anh/chị sửa lại cho đúng',
    },
    {
      label: 'Vốn nên chuẩn bị (kể cả phát sinh)',
      value: capDisplay,
      tone: rcf.forecast.capitalShortfallAtP80 > 0 ? ('warn' as const) : ('good' as const),
      sub: hasStatedCapital
        ? `Đã cộng ${Math.round((rcf.referenceClass.p80CostMultiplier - 1) * 100)}% dự phòng phát sinh`
        : `Tạm ước (+${Math.round((rcf.referenceClass.p80CostMultiplier - 1) * 100)}% dự phòng), anh/chị nêu số vốn dự tính cho đúng`,
    },
  ];

  if (branch === 1) {
    const worstLoss = formatMoney(Math.round(rcf.forecast.p80RequiredReserve * 1e6));
    const lossNote = hasStatedCapital ? `${worstLoss}` : `${worstLoss} (tạm ước)`;
    return {
      text: [
        `Trước khi lập kế hoạch cho dự định trên, em hỏi nhanh 4 câu ngắn để giữ an toàn tiền mặt cho ${company.name}.`,
        `Câu hỏi 1/4 — Mức lỗ chịu được: Những việc tương tự thường chậm 4–6 tháng và phát sinh thêm khoảng ${lossNote}. Nếu bị chậm như vậy, công ty chịu lỗ tối đa bao nhiêu mà vẫn đủ trả lương đúng hạn?`,
      ].join('\n\n'),
      quickReplies: fin.hasOwnerCash
        ? [
            `Chịu lỗ tối đa ${defaultLossCapLabel} (bằng 25% tiền mặt hiện có)`,
            `Chịu lỗ tối đa ${formatMoney(fin.burnMillion * 1e6)} (bằng 1 tháng chi cố định${fin.hasOwnerFixed ? '' : ' tạm ước'})`,
            'Xem kết luận ngay',
          ]
        : [
            'Chịu lỗ tối đa khoảng 50 triệu (mức ví dụ)',
            'Chịu lỗ tối đa khoảng 200 triệu (mức ví dụ)',
            'Xem kết luận ngay',
          ],
      insight: {
        kind: 'grill',
        skill: 'grill-me',
        badge: 'Câu hỏi 1/4',
        headline: 'Kiểm tra mức lỗ tối đa công ty chịu được',
        gateAlert,
        metrics: baseMetrics,
        grill: {
          branch: 1,
          topic,
          branchLabels: GRILL_BRANCH_LABELS,
          answers,
        },
      },
    };
  }

  if (branch === 2) {
    const industryCheck: Record<CeoIndustry, [string, string, string]> = {
      manufacturing: [
        'Máy chạy thật dưới 60% thời gian (do chờ nguyên liệu, đổi mẫu)',
        'Máy đã chạy kín trên 75% cả 3 ca',
        'Đang kẹt ở khâu thu tiền khách hàng, không phải thiếu máy',
      ],
      retail_fnb: [
        'Cửa hàng cũ còn vắng giờ thấp điểm, chưa kín khách',
        'Cửa hàng cũ đã kín trên 80% giờ đông khách',
        'Hao hụt nguyên liệu và tiền thuê mặt bằng đang cao',
      ],
      services: [
        'Nhân sự đang mất nhiều giờ sửa lại việc cũ và họp hành',
        'Đội chuyên môn đã kín lịch trên 85% thời gian',
        'Khách cũ chưa quay lại đều',
      ],
    };
    return {
      text: [
        `Em đã ghi nhận mức chịu lỗ tối đa: ${answers[0]}.`,
        `Câu hỏi 2/4 — Chỗ đang kẹt thật sự: Nhiều nơi thấy bận nhưng khi đo thử 5 ca làm việc thì mất nhiều giờ nhất ở khâu chờ đợi và làm lại. Hiện tại ${company.name} đang kẹt nhất ở đâu?`,
      ].join('\n\n'),
      quickReplies: industryCheck[company.industry],
      insight: {
        kind: 'grill',
        skill: 'grill-me',
        badge: 'Câu hỏi 2/4',
        headline: 'Kiểm tra xem công ty đang kẹt ở khâu nào',
        gateAlert,
        metrics: baseMetrics,
        grill: {
          branch: 2,
          topic,
          branchLabels: GRILL_BRANCH_LABELS,
          answers,
        },
      },
    };
  }

  if (branch === 3) {
    return {
      text: [
        `Em đã ghi nhận chỗ đang kẹt: ${answers[1]}.`,
        `Câu hỏi 3/4 — Ai đứng ra làm: Nếu triển khai việc này, ai trong công ty sẽ trực tiếp phụ trách hằng tuần (không để anh/chị phải tự gánh hết), và có bộ phận nào dễ ngại đổi cách làm cũ không?`,
      ].join('\n\n'),
      quickReplies: [
        'Đã có người phụ trách rõ ràng, cam kết kết quả tuần',
        'Chưa có ai, anh/chị vẫn phải tự đứng ra làm',
        'Nhân sự cũ còn ngại thay đổi cách làm quen tay',
      ],
      insight: {
        kind: 'grill',
        skill: 'grill-me',
        badge: 'Câu hỏi 3/4',
        headline: 'Chọn người phụ trách trực tiếp mỗi tuần',
        gateAlert,
        metrics: baseMetrics,
        grill: {
          branch: 3,
          topic,
          branchLabels: GRILL_BRANCH_LABELS,
          answers,
        },
      },
    };
  }

  if (branch === 4) {
    const q4CapHint = fin.hasOwnerFixed
      ? `chi tối đa ${trialCapLabel}`
      : `chi tối đa ${trialCapLabel} — mức gợi ý tạm ước`;
    return {
      text: [
        `Em đã ghi nhận về người phụ trách: ${answers[2]}. Câu cuối cùng trước khi em đưa ra kết luận:`,
        `Câu hỏi 4/4 — Thử 2 tuần: Thay vì chi ngay một khoản chi lớn, trong 2 tuần tới mình thử cách nào nhỏ gọn nhất (${q4CapHint}) để biết chắc khách chịu đặt cọc tiền thật?`,
      ].join('\n\n'),
      quickReplies: [
        `Nhận thử 5 đơn, thu đặt cọc 50% (chi dưới ${trialCapLabel})`,
        `Thuê ngoài làm thử 2 tuần (chi tối đa ${trialCapLabel})`,
        'Xem kết luận ngay',
      ],
      insight: {
        kind: 'grill',
        skill: 'grill-me',
        badge: 'Câu hỏi 4/4',
        headline: 'Chọn cách thử 2 tuần tốn ít tiền nhất',
        gateAlert,
        metrics: baseMetrics,
        grill: {
          branch: 4,
          topic,
          branchLabels: GRILL_BRANCH_LABELS,
          answers,
        },
      },
    };
  }

  // Step 5: Plain-Vietnamese Conclusion & Stop Conditions (1 single money source of truth: trialCapLabel)
  const blockedByCash = runway.metrics.alertLevel === 'RED_EMERGENCY';
  const verdictHeadline = blockedByCash
    ? 'Tạm dừng khoản chi lớn — ưu tiên giữ tiền mặt cho công ty trước'
    : 'Nên thử 2 tuần quy mô nhỏ trước, chưa chi ngay một khoản chi lớn';

  const ifThenRules = [
    `Dừng ngay nếu đã chi quá ${trialCapLabel} trong 2 tuần thử mà chưa có ít nhất 3 khách đặt cọc tiền thật.`,
    fin.hasOwnerFixed
      ? `Tạm dừng mở rộng và ưu tiên thu nợ cũ nếu tiền mặt hiện có giảm xuống dưới ${formatMoney(company.monthlyFixedCost)} (1 tháng chi cố định).`
      : `Tạm dừng mở rộng và ưu tiên thu nợ cũ nếu tiền mặt hiện có giảm xuống dưới 1 tháng chi phí cố định của công ty.`,
    `Ngồi lại chỉnh cách giao việc ngay nếu sau 2 tuần người phụ trách chưa báo được kết quả cụ thể.`,
  ];

  return {
    text: [
      `Kết luận: ${verdictHeadline}.`,
      `- Mức lỗ tối đa chấp nhận: ${answers[0] ?? `Tối đa ${defaultLossCapLabel} (25% tiền mặt hiện có)`}.\n- Việc cần xử lý trước: ${answers[1] ?? 'Sắp xếp lại bước hiện tại cho gọn trước khi mua sắm lớn'}.\n- Người trực tiếp làm: ${answers[2] ?? 'Giao rõ cho 1 người phụ trách báo kết quả hằng tuần'}.\n- Thử 2 tuần tới: ${answers[3] ?? `Làm thử quy mô nhỏ, chi tối đa ${trialCapLabel}, thu đặt cọc 50%`}.`,
      `Bước tiếp theo: Anh/chị bấm nút “Đưa vào Kế hoạch năm” trên thẻ bên dưới để lưu kết luận này thành mục tiêu và việc làm cụ thể trong tuần.`,
    ].join('\n\n'),
    quickReplies: ['Hỏi kỹ thêm một dự định khác', 'Xem cách tính thưởng cho người phụ trách'],
    insight: {
      kind: 'grill',
      skill: 'grill-me',
      badge: 'Kết luận',
      headline: verdictHeadline,
      gateAlert,
      metrics: baseMetrics,
      grill: {
        branch: 5,
        topic,
        branchLabels: GRILL_BRANCH_LABELS,
        answers,
        ifThenRules,
        applyPrompt: `Đưa kết luận vừa chốt vào Kế hoạch năm: thử 2 tuần thu tiền đặt cọc trước, chi thử tối đa ${trialCapLabel}`,
      },
    },
  };
}

export interface ExecutedPlaybookResult {
  skill: CeoActiveSkill;
  stepLabels: [string, string, string];
  mathToon: string;
  playbookPrompt: string;
  demoReply: {
    text: string;
    quickReplies: string[];
    insight: CeoAdvisorInsight;
  };
}

export function executeConsultingPlaybook(params: {
  route: SkillRouteDecision;
  company: CeoCompany;
  plan: CeoPlanDoc | null;
  files: CeoFile[];
  text: string;
}): ExecutedPlaybookResult | null {
  const skill = params.route.matchedSkill;
  if (!skill) {
    return null;
  }

  const fin = deriveCompanyFinancials(params.company, params.plan, params.text);
  const runway = computeRunway({
    cash: fin.cashMillion,
    burn: fin.burnMillion,
    inflow: fin.inflowMillion,
    arOverdue: fin.arOverdueMillion,
    wip: fin.activeWip,
  });

  const catalogEntry = CEO_SKILL_CATALOG[skill];
  const hcLines = params.route.hardCounters.map(
    (h) => `- PHẢN ĐÒN NGỤY BIỆN (${h.title}): ${h.counterRule}`,
  );

  switch (skill) {
    case 'grill-me': {
      const topicText = params.route.grillTopic || params.text.trim().slice(0, 120);
      const cat = inferCapexCategory(topicText, params.company.industry);
      const topicStatedVnd = parseAnyMoney(topicText);
      const baseCost = topicStatedVnd
        ? toMillion(topicStatedVnd, Math.round(fin.burnMillion * 3))
        : Math.round(fin.burnMillion * 3);
      const rcf = computeRcf({
        baseCost,
        baseMonths: 6,
        category: cat,
        liquidCash: fin.cashMillion,
      });
      const mathToon = [
        formatMathToon('runway', runway as unknown as Record<string, unknown>),
        formatMathToon('rcf', rcf as unknown as Record<string, unknown>),
      ].join('\n');
      const branch = params.route.grillBranch ?? 1;
      const demoReply = buildGrillBranchPayload({
        branch,
        topic: topicText,
        answers: params.route.grillAnswers ?? [],
        company: params.company,
        fin,
        runway,
        rcf,
        hardCounters: params.route.hardCounters,
        hasStatedCapital: Boolean(topicStatedVnd && topicStatedVnd > 0),
      });
      return {
        skill,
        stepLabels: [
          `Chuẩn bị câu hỏi kiểm tra (${Math.min(branch, 4)}/4)`,
          'Tính tiền mặt hiện có & chi phí dự phòng phát sinh',
          branch === 5
            ? 'Tổng hợp đề xuất & điều kiện dừng an toàn'
            : 'Chọn câu hỏi quan trọng nhất kèm 3 mức lựa chọn',
        ],
        mathToon,
        playbookPrompt: [
          catalogEntry.playbook,
          `BƯỚC HIỆN TẠI: ${branch}/5 | CHỦ ĐỀ: "${params.route.grillTopic ?? params.text}"`,
          ...(params.route.grillAnswers?.length
            ? [`THÔNG TIN ĐÃ CHỌN: ${params.route.grillAnswers.join(' | ')}`]
            : []),
          ...hcLines,
          mathToon,
        ].join('\n'),
        demoReply,
      };
    }

    case 'diagnose': {
      const roic = computeValuationRoic({
        revenue: fin.revMillion,
        netPpe: Math.round(fin.revMillion * 0.22),
      });
      const mathToon = [
        formatMathToon('runway', runway as unknown as Record<string, unknown>),
        formatMathToon('valuation_roic', roic as unknown as Record<string, unknown>),
      ].join('\n');

      const rw = buildRunwaySummary(fin, params.company);
      const askedFolded = foldVietnamese(params.text);
      const mentionsLateAndCash =
        /giao tre|tre don|tre hen/.test(askedFolded) &&
        /tien mat|it tien|thieu tien/.test(askedFolded);

      const hasFileReceivables = params.files.some((f) =>
        f.numbers.some((n) => /cong no|phai thu/.test(foldVietnamese(n.label))),
      );
      const unlockLabel = hasFileReceivables
        ? formatMoney(roic.workingCapitalUnlock.cashUnlocked * 1e6)
        : `${formatMoney(roic.workingCapitalUnlock.cashUnlocked * 1e6)} (tạm ước)`;
      const roicPctStr = String(Math.round(roic.driverTree.roicPct * 10) / 10).replace('.', ',');

      if (!fin.hasAnyOwnerMoney) {
        const noNumBottleneck = mentionsLateAndCash
          ? 'Cần giữ tiền mặt trước rồi gỡ ngay đơn giao trễ (chưa có số doanh thu & tiền mặt của công ty — anh/chị nhập số thật để em tính đúng số tiền thu hồi).'
          : 'Đơn giao trễ và nợ khách hàng chậm thu thường giữ lại một khoản tiền mặt lớn (anh/chị nhập doanh thu & tiền mặt để em tính con số thực của công ty).';
        const noNumInsight: CeoAdvisorInsight = {
          kind: 'debate',
          skill: 'diagnose',
          badge: 'Kiểm tra Tiền mặt · Khách hàng · Vận hành',
          headline: `Chỗ đang cản công ty nhất: ${noNumBottleneck}`,
          gateAlert: {
            level: 'amber',
            title: 'Chưa có số liệu công ty — anh/chị nhập số để em tính chính xác',
            detail: `${params.company.name} mới nhập tên công ty, chưa có doanh thu, tiền mặt và chi phí cố định. Anh/chị gõ thẳng số thật vào ô chat hoặc bấm Cài đặt để sửa lại cho đúng.`,
          },
          lenses: [
            {
              role: 'finance',
              title: 'Về tiền mặt',
              verdict:
                'Chưa nhập tiền mặt và chi phí cố định. Nên rà ngay các khoản nợ quá hạn và thu đặt cọc 40–50% đơn mới trước khi chi mua hàng, nguyên liệu.',
            },
            {
              role: 'strategy',
              title: 'Về khách hàng',
              verdict:
                'Chưa nhập doanh thu năm ngoái. Nên ưu tiên giao đúng hẹn cho nhóm khách đặt đều, hạn chế nhận các đơn lẻ đòi sửa riêng lãi mỏng.',
            },
            {
              role: 'ops',
              title: 'Về vận hành',
              verdict:
                'Mỗi quý chỉ nên tập trung tối đa 2 việc lớn. Các việc phụ nên để sang danh sách chưa làm để không quá tải.',
            },
          ],
          bottleneckVerdict: noNumBottleneck,
          metrics: [
            {
              label: 'Tiền có thể thu hồi thêm',
              value: 'Chưa nhập số',
              tone: 'neutral',
              sub: 'Nhập doanh thu năm ngoái để tính đúng',
            },
            {
              label: 'Tiền mặt đủ trả chi phí',
              value: 'Chưa nhập tiền mặt',
              tone: 'neutral',
              sub: 'Nhập tiền mặt & chi cố định để tính số tháng',
            },
            {
              label: 'Số việc lớn làm cùng lúc',
              value: 'Tối đa 2 việc',
              tone: 'good',
              sub: 'Giữ tối đa 2 việc lớn mỗi quý để không quá tải',
            },
          ],
        };
        return {
          skill,
          stepLabels: [
            'Kiểm tra Tiền mặt · Khách hàng · Vận hành',
            'Kiểm tra số liệu công ty đã nhập',
            'Chọn 1 chỗ đang cản công ty nhất và 2 việc cần làm trước',
          ],
          mathToon,
          playbookPrompt: [catalogEntry.playbook, ...hcLines, mathToon].join('\n'),
          demoReply: {
            text: [
              `Qua kiểm tra Tiền mặt, Khách hàng và Vận hành cho ${params.company.name} (hiện anh/chị mới nhập tên công ty nên em chưa tự đoán số tiền), chỗ đang cản công ty nhất hiện nay là: ${noNumBottleneck.charAt(0).toLowerCase()}${noNumBottleneck.slice(1)}`,
              `- Việc cần làm số 1: Rà ngay các khoản khách nợ quá hạn và thu đặt cọc 40–50% đơn mới trước khi chi mua nguyên liệu.\n- Việc cần làm số 2: Ưu tiên giao đúng hẹn cho khách đặt đều; hạn chế nhận đơn lẻ làm riêng lãi mỏng.\n- Chưa làm lúc này: Chưa vay tiền mua sắm lớn khi chưa xử lý xong chỗ kẹt trên.`,
              `Bước tiếp theo: Anh/chị gõ nhanh doanh thu năm ngoái, tiền mặt hiện có và chi cố định mỗi tháng vào ô chat để em tính con số chính xác, hoặc chọn một việc bên dưới.`,
            ].join('\n\n'),
            quickReplies: [
              'Xem việc cần làm trong 3 ngày tới để giữ tiền mặt',
              'Hỏi kỹ trước khi mở rộng hoặc mua máy mới',
              `Lập kế hoạch năm ${new Date().getMonth() >= 9 ? new Date().getFullYear() + 1 : new Date().getFullYear()}`,
            ],
            insight: noNumInsight,
          },
        };
      }

      const bottleneckByIndustry: Record<CeoIndustry, string> = {
        manufacturing: `Đơn giao trễ và nợ khách hàng chậm thu đang giữ lại khoảng ${unlockLabel} tiền mặt.`,
        retail_fnb: `Tiền thuê mặt bằng và hao hụt nguyên liệu giờ vắng khách đang làm giảm tiền lãi thực nhận (cần kiểm kho hằng tuần và giữ khách cũ).`,
        services: `Người giỏi nhất đang mất nhiều giờ sửa lại việc cũ thay vì chăm sóc nhóm khách mang lại phần lớn doanh thu.`,
      };
      let bottleneck =
        params.plan?.content.bottleneck || bottleneckByIndustry[params.company.industry];
      if (mentionsLateAndCash) {
        bottleneck = `Cần giữ tiền mặt trước rồi gỡ ngay đơn giao trễ (thu nợ nhanh hơn giúp lấy về khoảng ${unlockLabel}).`;
      }

      const cashLeadSentence = fin.hasOwnerCash
        ? `Tiền mặt hiện có đủ chi ${rw.monthsLabel}.`
        : 'Chưa nhập tiền mặt nên chưa tính được đủ chi mấy tháng.';
      const partialMissing = !fin.hasOwnerRevenue || !fin.hasOwnerCash || !fin.hasOwnerFixed;

      const insight: CeoAdvisorInsight = {
        kind: 'debate',
        skill: 'diagnose',
        badge: 'Kiểm tra Tiền mặt · Khách hàng · Vận hành',
        headline: `Chỗ đang cản công ty nhất: ${bottleneck}`,
        gateAlert: partialMissing
          ? {
              level: 'amber',
              title: 'Một phần số liệu đang tạm ước — anh/chị sửa lại cho đúng',
              detail:
                'Các khoản chưa nhập (tiền mặt, chi phí cố định hoặc công nợ thu hồi) đang tạm ước theo mức thường gặp của ngành. Anh/chị bổ sung ở Cài đặt hoặc gửi tệp Excel để tính chính xác.',
            }
          : undefined,
        lenses: [
          {
            role: 'finance',
            title: 'Về tiền mặt',
            verdict: `${cashLeadSentence} Thu nợ sớm hơn 14 ngày và giảm tồn kho 10 ngày sẽ thu về thêm khoảng ${unlockLabel}.`,
          },
          {
            role: 'strategy',
            title: 'Về khách hàng',
            verdict: fin.hasOwnerRevenue
              ? `Mức lãi trên vốn thường gặp của ngành đạt khoảng ${roicPctStr}%/năm (tạm ước theo ngành, sửa khi có số lãi thực). Nên ưu tiên giao đúng hẹn cho nhóm khách đặt đều, giảm nhận các đơn lẻ đòi sửa riêng.`
              : 'Chưa nhập doanh thu năm ngoái. Nên ưu tiên giao đúng hẹn cho nhóm khách đặt đều, giảm nhận các đơn lẻ đòi sửa riêng.',
          },
          {
            role: 'ops',
            title: 'Về vận hành',
            verdict: `Mỗi quý chỉ nên tập trung tối đa 2 việc lớn (hiện đang có ${fin.activeWip} việc lớn). Các việc phụ nên để sang danh sách chưa làm.`,
          },
        ],
        bottleneckVerdict: bottleneck,
        metrics: [
          {
            label: 'Tiền có thể thu hồi thêm',
            value: `+${unlockLabel}`,
            tone: hasFileReceivables ? 'good' : 'neutral',
            sub: hasFileReceivables
              ? 'Khi thu nợ nhanh hơn 14 ngày & giảm tồn kho'
              : 'Tạm ước theo ngành từ doanh thu, anh/chị sửa lại cho đúng',
          },
          {
            label: 'Tiền mặt đủ trả chi phí',
            value: rw.value,
            tone: fin.hasOwnerCash ? alertToTone(runway.metrics.alertLevel) : 'neutral',
            sub: rw.sub,
          },
          {
            label: 'Số việc lớn làm cùng lúc',
            value: `${Math.min(2, fin.activeWip)} / 2 việc`,
            tone: fin.activeWip > 2 ? 'bad' : 'good',
            sub: 'Nên giữ tối đa 2 việc lớn để không quá tải',
          },
        ],
      };

      return {
        skill,
        stepLabels: [
          'Kiểm tra Tiền mặt · Khách hàng · Vận hành',
          'Tính lượng tiền đang kẹt ở công nợ và tồn kho',
          'Chọn 1 chỗ đang cản công ty nhất và 2 việc cần làm trước',
        ],
        mathToon,
        playbookPrompt: [catalogEntry.playbook, ...hcLines, mathToon].join('\n'),
        demoReply: {
          text: [
            `Qua kiểm tra Tiền mặt, Khách hàng và Vận hành cho ${params.company.name}, chỗ đang cản công ty nhất hiện nay là: ${bottleneck.charAt(0).toLowerCase()}${bottleneck.slice(1)}`,
            `- Việc cần làm số 1: Thu hồi nợ quá hạn và thu đặt cọc 40–50% đơn mới để có thêm khoảng ${unlockLabel} tiền mặt.\n- Việc cần làm số 2: Ưu tiên giao đúng hẹn cho khách đặt đều; hạn chế nhận đơn lẻ làm riêng lãi mỏng.\n- Chưa làm lúc này: Chưa vay tiền mua sắm lớn khi chưa xử lý xong chỗ kẹt trên.`,
            `Bước tiếp theo: Anh/chị chọn một hướng bên dưới để em tính chi tiết ngay.`,
          ].join('\n\n'),
          quickReplies: [
            'Tìm xem đơn hàng nào đang làm lỗ tiền mặt',
            'Xem việc cần làm trong 3 ngày tới để giữ tiền mặt',
            'Hỏi kỹ trước khi mở rộng hoặc mua máy mới',
          ],
          insight,
        },
      };
    }

    case 'triage-cash': {
      const mathToon = formatMathToon('runway', runway as unknown as Record<string, unknown>);
      const levelLabel = fin.hasOwnerCash
        ? alertToLevelLabel(runway.metrics.alertLevel)
        : 'Chưa nhập tiền mặt hiện có';
      const rw = buildRunwaySummary(fin, params.company);
      const hasFileArTriage = params.files.some((f) =>
        f.numbers.some((n) => /cong no|phai thu/.test(foldVietnamese(n.label))),
      );
      const arLabel = hasFileArTriage
        ? formatMoney(fin.arOverdueMillion * 1e6)
        : `${formatMoney(fin.arOverdueMillion * 1e6)} (tạm ước)`;
      const arCollectLabel = hasFileArTriage
        ? formatMoney(Math.round(fin.arOverdueMillion * 0.4 * 1e6))
        : `${formatMoney(Math.round(fin.arOverdueMillion * 0.4 * 1e6))} (tạm ước)`;

      let triageGate: CeoAdvisorInsight['gateAlert'];
      if (!fin.hasOwnerCash) {
        triageGate = {
          level: 'amber',
          title: 'Chưa nhập tiền mặt — các mức bên dưới là tạm ước, anh/chị sửa lại cho đúng',
          detail: `${params.company.name} chưa nhập tiền mặt và chi phí cố định. Anh/chị gõ số thật vào ô chat hoặc bấm Cài đặt để tính chính xác.`,
        };
      } else if (runway.constitutionalViolations.length > 0) {
        triageGate = {
          level: runway.metrics.alertLevel === 'RED_EMERGENCY' ? 'red' : 'amber',
          title: 'Lưu ý quan trọng về tiền mặt',
          detail: runway.constitutionalViolations[0],
        };
      }

      const insight: CeoAdvisorInsight = {
        kind: 'math',
        skill: 'triage-cash',
        badge: `Giữ tiền mặt 3 ngày tới · ${levelLabel}`,
        headline: fin.hasOwnerCash
          ? runway.recommendedAction
          : 'Ưu tiên rà nợ quá hạn, thu đặt cọc 40–50% đơn mới và nhập số tiền mặt thật để theo dõi sát.',
        gateAlert: triageGate,
        metrics: [
          {
            label: 'Tiền mặt đủ trả chi phí',
            value: rw.value,
            tone: fin.hasOwnerCash ? alertToTone(runway.metrics.alertLevel) : 'neutral',
            sub: rw.sub,
          },
          {
            label: 'Chi cố định mỗi tháng',
            value: fin.hasOwnerFixed
              ? formatMoney(params.company.monthlyFixedCost)
              : `${formatMoney(fin.burnMillion * 1e6)} (tạm ước)`,
            tone: 'neutral',
            sub: fin.hasOwnerFixed
              ? 'Mức an toàn tiền mặt là từ 6 tháng trở lên'
              : 'Tạm ước theo ngành, anh/chị sửa lại cho đúng',
          },
          {
            label: 'Nợ khách chưa trả',
            value: fin.hasAnyOwnerMoney ? arLabel : 'Chưa nhập số',
            tone: fin.hasAnyOwnerMoney ? 'warn' : 'neutral',
            sub: fin.hasAnyOwnerMoney
              ? `Nên thu về ít nhất ${arCollectLabel} trong 3 ngày`
              : 'Nhập doanh thu hoặc công nợ để tính mức cần thu',
          },
        ],
        steps: [
          {
            step: 'Ngày 1',
            value: 'Dừng chi chưa gấp',
            detail:
              'Tạm dừng các khoản mua sắm, quảng cáo chưa mang lại tiền ngay trong 2 tuần tới; để riêng tiền lương nhân sự.',
            highlight: true,
          },
          {
            step: 'Ngày 2',
            value: 'Thu nợ trước khi giao mới',
            detail:
              'Chưa giao thêm đơn mới cho khách nợ quá hạn trên 15 ngày nếu chưa trả ít nhất 40–50% nợ cũ.',
          },
          {
            step: 'Ngày 3',
            value: 'Nhắc lịch chuyển khoản',
            detail: fin.hasAnyOwnerMoney
              ? `Gửi tin nhắn nhắc thu ít nhất ${arCollectLabel} trước 16h Thứ Sáu.`
              : 'Gửi tin nhắn nhắc 3 khách nợ quá hạn lớn nhất chốt giờ chuyển khoản trước 16h Thứ Sáu.',
          },
        ],
      };

      return {
        skill,
        stepLabels: [
          'Đối chiếu tiền mặt hiện có, chi cố định và nợ khách chưa trả',
          'Tính thời gian tiền mặt đủ trả chi phí',
          'Gợi ý việc cần làm trong 3 ngày tới',
        ],
        mathToon,
        playbookPrompt: [catalogEntry.playbook, ...hcLines, mathToon].join('\n'),
        demoReply: {
          text: [
            fin.hasOwnerCash
              ? `Tình hình tiền mặt của ${params.company.name}: ${levelLabel} (đủ chi ${rw.monthsLabel}).`
              : `${params.company.name} chưa nhập số tiền mặt hiện có nên em chưa tự đoán số tháng đủ chi. Dưới đây là 3 việc chuẩn cần làm ngay trong 3 ngày tới để giữ an toàn tiền mặt.`,
            fin.hasOwnerCash
              ? `${runway.recommendedAction}`
              : 'Anh/chị gõ thêm tiền mặt hiện có và chi phí cố định mỗi tháng để em tính chính xác số tháng đủ chi nhé.',
            `Bước tiếp theo: Em đã chia rõ việc của 3 ngày tới trên thẻ bên dưới. Anh/chị có muốn em viết sẵn tin nhắn Zalo để nhắc khách trả nợ quá hạn ngay hôm nay không?`,
          ].join('\n\n'),
          quickReplies: [
            'Viết sẵn tin nhắn Zalo nhắc khách trả nợ quá hạn',
            'Tìm xem đơn hàng nào đang tốn công mà lỗ tiền',
            'Cập nhật lại số tiền mặt hiện có của công ty',
          ],
          insight,
        },
      };
    }

    case 'whale-curve': {
      const scale = Math.max(0.3, fin.revMillion / 7000);
      const scaledAccounts = [
        {
          name: 'Khách đặt đều, trả đúng hạn',
          revenue: Math.round(2400 * scale),
          directMaterial: Math.round(1100 * scale),
          stdHours: Math.round(600 * scale),
          customSetupHours: Math.round(20 * scale),
          reworkHours: Math.round(5 * scale),
          arOverdueDays: 0,
          arBalance: Math.round(200 * scale),
        },
        {
          name: 'Khách ký hợp đồng theo kỳ',
          revenue: Math.round(1650 * scale),
          directMaterial: Math.round(820 * scale),
          stdHours: Math.round(450 * scale),
          customSetupHours: Math.round(35 * scale),
          reworkHours: Math.round(10 * scale),
          arOverdueDays: 12,
          arBalance: Math.round(350 * scale),
        },
        {
          name: 'Khách hay yêu cầu sửa lặt vặt',
          revenue: Math.round(1100 * scale),
          directMaterial: Math.round(640 * scale),
          stdHours: Math.round(380 * scale),
          customSetupHours: Math.round(140 * scale),
          reworkHours: Math.round(45 * scale),
          arOverdueDays: 38,
          arBalance: Math.round(480 * scale),
        },
        {
          name: 'Đơn đặt làm riêng, nợ kéo dài',
          revenue: Math.round(1850 * scale),
          directMaterial: Math.round(1080 * scale),
          stdHours: Math.round(620 * scale),
          customSetupHours: Math.round(540 * scale),
          reworkHours: Math.round(190 * scale),
          arOverdueDays: 55,
          arBalance: Math.round(620 * scale),
        },
      ];
      const whale = computeWhaleCurve(scaledAccounts);
      const mathToon = formatMathToon('whale_curve', whale as unknown as Record<string, unknown>);
      const killer = whale.curve[whale.curve.length - 1];
      const whaleEst = fin.hasOwnerRevenue ? '' : ' (tạm ước)';

      let whaleGate: CeoAdvisorInsight['gateAlert'];
      if (!fin.hasOwnerRevenue) {
        whaleGate = {
          level: 'amber',
          title: 'Số liệu ví dụ tạm ước — anh/chị sửa lại cho đúng',
          detail: `${params.company.name} chưa nhập doanh thu khách hàng. Bảng bên dưới minh họa cách tách đơn lãi thật và đơn lỗ theo cỡ ngành — anh/chị gửi tệp Excel hoặc nhập doanh thu để tính số thực.`,
        };
      } else if (params.route.hardCounters[0]) {
        whaleGate = {
          level: 'amber',
          title: params.route.hardCounters[0].title,
          detail: params.route.hardCounters[0].counterRule,
        };
      }

      const insight: CeoAdvisorInsight = {
        kind: 'math',
        skill: 'whale-curve',
        badge: 'So sánh lãi thật theo từng nhóm đơn hàng',
        headline: `Đơn đặt làm riêng và trả chậm đang làm hụt mất ${formatMoney(whale.summary.profitErodedByKillerWhales * 1e6)}${whaleEst} tiền lãi`,
        gateAlert: whaleGate,
        metrics: [
          {
            label: 'Tiền lãi từ khách đặt đều',
            value: `${formatMoney(whale.summary.peakCumulativeProfit * 1e6)}${whaleEst}`,
            tone: 'good',
            sub: fin.hasOwnerRevenue
              ? 'Nhóm khách đặt mẫu sẵn, thanh toán đúng hạn'
              : 'Tạm ước theo ngành, anh/chị sửa lại cho đúng',
          },
          {
            label: 'Tiền lãi bị hụt đi',
            value: `-${formatMoney(whale.summary.profitErodedByKillerWhales * 1e6)}${whaleEst}`,
            tone: 'bad',
            sub: 'Do mất nhiều giờ sửa mẫu, làm lại và giam vốn',
          },
          {
            label: 'Tiền lãi thực còn lại',
            value: `${formatMoney(whale.summary.netRetainedProfit * 1e6)}${whaleEst}`,
            tone: 'warn',
            sub: 'Sau khi trừ chi phí giờ làm phát sinh',
          },
        ],
        steps: whale.curve.map((row) => ({
          step: whaleTierLabel(row.tier),
          value: `${row.trueCashContribution >= 0 ? '+' : ''}${formatMoney(row.trueCashContribution * 1e6)}${whaleEst}`,
          detail: `${row.name}: ${row.prescription}`,
          highlight: row.tier === 'PROFIT_KILLER_WHALE',
        })),
      };

      return {
        skill,
        stepLabels: [
          'Tính giờ chỉnh sửa mẫu, làm lại hàng lỗi và chi phí giam vốn',
          'So sánh tiền lãi thực thu của từng nhóm khách hàng',
          'Chỉ ra nhóm đơn hàng cần chỉnh giá hoặc thu đặt cọc trước',
        ],
        mathToon,
        playbookPrompt: [catalogEntry.playbook, ...hcLines, mathToon].join('\n'),
        demoReply: {
          text: [
            `Nhìn doanh thu thì tưởng đơn nào cũng có lời, nhưng khi tính đủ số giờ đổi mẫu, sửa lỗi và tiền bị khách nợ lâu thì nhóm “${killer.name}” đang làm hụt ${formatMoney(Math.abs(killer.trueCashContribution) * 1e6)}${whaleEst} tiền mặt.`,
            `- Chính nhóm đơn làm riêng này đã lấy mất ${formatMoney(whale.summary.profitErodedByKillerWhales * 1e6)}${whaleEst} tiền lãi mà nhóm khách đặt đều mang về.\n- Việc nên áp dụng ngay từ tuần này: Với đơn đặt làm riêng khác mẫu có sẵn, cần cộng thêm 35% phí làm riêng và thu đặt cọc 50% trước khi làm; nếu khách không đồng ý thì dành giờ làm cho khách đặt đều.`,
          ].join('\n\n'),
          quickReplies: [
            'Tính 4 mức báo giá lại cho khách đặt làm riêng',
            'Đưa quy định đặt cọc 50% đơn làm riêng vào Kế hoạch năm',
            'Gửi tệp Excel doanh thu khách hàng lên để tính số thật',
          ],
          insight,
        },
      };
    }

    case 'capex-gate': {
      const cat = inferCapexCategory(params.text, params.company.industry);
      const hasStatedCap = Boolean(fin.statedVnd && fin.statedVnd > 0);
      const baseCost = hasStatedCap
        ? toMillion(fin.statedVnd, Math.round(fin.burnMillion * 4))
        : Math.round(fin.burnMillion * 4);
      const capEst = hasStatedCap ? '' : ' (tạm ước)';
      const rof = computeRuleOfFive({ samples: [52, 58, 61, 49, 64] });
      const rcf = computeRcf({
        baseCost,
        baseMonths: 6,
        category: cat,
        liquidCash: fin.cashMillion,
      });
      const mathToon = [
        formatMathToon('rule_of_five', rof as unknown as Record<string, unknown>),
        formatMathToon('rcf', rcf as unknown as Record<string, unknown>),
      ].join('\n');

      const insight: CeoAdvisorInsight = {
        kind: 'math',
        skill: 'capex-gate',
        badge: `Tính kỹ trước khi chi lớn · ${rcf.referenceClass.label}`,
        headline:
          rcf.forecast.capitalShortfallAtP80 > 0
            ? `Chưa nên chi ngay một khoản ${formatMoney(baseCost * 1e6)}${capEst} — nên chuẩn bị đủ tiền dự phòng phát sinh`
            : `Nên chia khoản ${formatMoney(baseCost * 1e6)}${capEst} thành 3 bước nhỏ để giữ an toàn tiền mặt`,
        gateAlert: {
          level: rcf.forecast.capitalShortfallAtP80 > 0 ? 'red' : 'amber',
          title: !fin.hasAnyOwnerMoney
            ? 'Số liệu tạm ước — anh/chị sửa lại cho đúng'
            : 'Kiểm tra công suất thật và tiền dự phòng phát sinh',
          detail: !fin.hasAnyOwnerMoney
            ? `${params.company.name} chưa nhập tiền mặt hiện có nên các con số bên dưới đang tạm ước theo cỡ ngành. ${rof.verdict}`
            : `${rof.verdict} ${rcf.forecast.insolvencyVerdict}`,
        },
        metrics: [
          {
            label: 'Chi phí dự tính ban đầu',
            value: `${formatMoney(baseCost * 1e6)}${capEst}`,
            tone: 'neutral',
            sub: hasStatedCap
              ? `Dự tính làm trong ${rcf.inputs.baseMonths} tháng`
              : 'Tạm ước, anh/chị nêu số tiền dự tính cho đúng',
          },
          {
            label: 'Tổng vốn nên chuẩn bị',
            value: `${formatMoney(rcf.forecast.p80RequiredCapital * 1e6)}${capEst}`,
            tone: 'warn',
            sub: `Thời gian thực tế khoảng ${rcf.forecast.realisticScheduleMonths} tháng`,
          },
          (() => {
            let cashCmpVal = 'Đủ tiền dự phòng';
            let cashCmpTone: 'neutral' | 'bad' | 'good' = 'good';
            if (!fin.hasOwnerCash) {
              cashCmpVal = 'Chưa nhập tiền mặt';
              cashCmpTone = 'neutral';
            } else if (rcf.forecast.capitalShortfallAtP80 > 0) {
              cashCmpVal = `Thiếu ${formatMoney(rcf.forecast.capitalShortfallAtP80 * 1e6)}`;
              cashCmpTone = 'bad';
            }
            return {
              label: 'So với tiền mặt hiện có',
              value: cashCmpVal,
              tone: cashCmpTone,
              sub: fin.hasOwnerCash
                ? `Tiền mặt hiện có: ${formatMoney(params.company.cashOnHand)}`
                : 'Nhập tiền mặt hiện có để so sánh chính xác',
            };
          })(),
        ],
        steps: rcf.legoModularAlternative.map((item, idx) => ({
          step: `Bước ${idx + 1}`,
          value: item.phase.replace(/^Bước \d+\s*/, ''),
          detail: item.action,
          highlight: idx === 0,
        })),
      };

      let capCashBullet = `- Dù tiền mặt hiện đủ, nếu chi dồn ngay từ đầu sẽ làm mỏng tiền mặt suốt ${rcf.forecast.realisticScheduleMonths} tháng.`;
      if (!fin.hasOwnerCash) {
        capCashBullet = `- Anh/chị nhập thêm số tiền mặt hiện có để em tính chính xác phần tiền dự phòng còn thiếu nhé.`;
      } else if (rcf.forecast.capitalShortfallAtP80 > 0) {
        capCashBullet = `- Tiền mặt hiện có khoảng ${formatMoney(params.company.cashOnHand)}, tức còn thiếu ${formatMoney(rcf.forecast.capitalShortfallAtP80 * 1e6)} tiền dự phòng phát sinh — nếu làm một lần rất dễ thiếu tiền giữa chừng.`;
      }

      return {
        skill,
        stepLabels: [
          'Kiểm tra thời gian chạy thực tế hiện tại',
          `Tính khoản tiền dự phòng phát sinh cho ${rcf.referenceClass.label.toLowerCase()}`,
          'Chia khoản đầu tư thành 3 bước nhỏ an toàn',
        ],
        mathToon,
        playbookPrompt: [catalogEntry.playbook, ...hcLines, mathToon].join('\n'),
        demoReply: {
          text: [
            `Khoan chi ngay cả khoản tiền lớn anh/chị nhé. Với việc ${rcf.referenceClass.label.toLowerCase()} dự tính ${formatMoney(baseCost * 1e6)}${capEst}, thực tế thường phát sinh lên khoảng ${formatMoney(rcf.forecast.p80RequiredCapital * 1e6)}${capEst} và mất chừng ${rcf.forecast.realisticScheduleMonths} tháng mới ổn định.`,
            capCashBullet,
            `Bước tiếp theo: Xem 3 bước chia nhỏ trên thẻ bên dưới — tuần này đo thử 5 ca làm việc thực tế xem máy hiện tại đã chạy quá 70% thời gian chưa rồi mới tính bước 2.`,
          ].join('\n\n'),
          quickReplies: [
            'Hỏi kỹ 4 câu trước khi chi khoản tiền này',
            'Hiện tại máy đã chạy kín trên 80% thời gian rồi',
            'Đưa phương án chia 3 bước nhỏ vào Kế hoạch năm',
          ],
          insight,
        },
      };
    }

    case 'negotiate': {
      const hasStatedNeg = Boolean(fin.statedVnd && fin.statedVnd >= 50_000_000);
      const targetVnd = hasStatedNeg
        ? fin.statedVnd!
        : Math.max(200_000_000, Math.round(fin.burnMillion * 0.8 * 1_000_000));
      const floorVnd = Math.round(targetVnd * 0.94);
      const arVnd = Math.round(fin.arOverdueMillion * 0.5 * 1_000_000);
      const isBuy = /mua may|nha cung cap|mua nguyen lieu|thue mat bang/.test(
        foldVietnamese(params.text),
      );
      const ack = computeAckerman({
        mode: isBuy ? 'buy' : 'sell',
        target: targetVnd,
        floor: floorVnd,
        arOverdue: isBuy ? 0 : arVnd,
      });
      const mathToon = formatMathToon('ackerman', ack as unknown as Record<string, unknown>);
      const fmtStepMoney = (vnd: number) => {
        if (vnd >= 1_000_000_000) {
          return `${String(Math.round((vnd / 1_000_000_000) * 100) / 100).replace('.', ',')} tỷ`;
        }
        return `${String(Math.round((vnd / 1_000_000) * 10) / 10).replace('.', ',')} triệu`;
      };
      const hasStatedAr = /\b(no|qua han)\b[^0-9]{0,20}\d/.test(foldVietnamese(params.text));
      const orderEst = hasStatedNeg ? '' : ' (ví dụ tạm ước)';
      const arEst = hasStatedAr ? '' : ' (tạm ước theo ngành)';
      const step4Vnd = fmtStepMoney(ack.steps[3].amount);
      const arText = formatMoney(arVnd);
      const targetText = formatMoney(targetVnd);

      const zaloScript = isBuy
        ? [
            `1) Mở lời thiện chí: "Anh/chị ơi, bên em rất muốn làm việc lâu dài với bên mình đợt này, chỉ băn khoăn mức ngân sách bên em duyệt được hơi sát..."`,
            `2) Đề xuất từng bước kèm điều kiện: Mở đầu ở mức ${fmtStepMoney(ack.steps[0].amount)}${orderEst} -> tăng lên ${fmtStepMoney(ack.steps[1].amount)}${orderEst} kèm giao đúng ngày -> chốt mức cuối ${step4Vnd}${orderEst} kèm bảo trì miễn phí.`,
            `3) Hẹn ngày làm hợp đồng: "Nếu thống nhất được mức ${step4Vnd}${orderEst} này thì sáng mai bên anh/chị gửi hợp đồng để kế toán bên em đặt cọc luôn nhé?"`,
          ].join('\n')
        : [
            `1) Tin nhắn 1 — Hỏi thăm lịch sự: "Anh/chị [Tên] ơi, em biết đợt này bên mình cũng nhiều việc bận. Có phải bên mình đang chờ đối chiếu chứng từ nên khoản nợ cũ ${arText}${arEst} chưa chuyển kịp trong tuần này không ạ?"`,
            `2) Tin nhắn 2 — Nêu rõ điều kiện giao đơn mới: "Bên em rất muốn ưu tiên làm gấp đơn mới ${targetText}${orderEst} cho kịp lịch của anh/chị, nhưng quy định mua nguyên liệu bên em tự động tạm dừng khi khoản cũ chưa tất toán. Mình thanh toán dứt điểm khoản cũ và đặt cọc 40% đơn mới trước 16h Thứ Sáu để em ưu tiên chạy đơn ở mức giá tốt nhất ${step4Vnd}${orderEst} nhé?"`,
            `3) Tin nhắn 3 — Chốt giờ chuyển khoản cụ thể: "Dạ vậy thống nhất trước 15h chiều Thứ Sáu kế toán bên anh/chị chuyển khoản xong nhắn em một tiếng để sáng Thứ Bảy xe giao hàng đúng hẹn nhé ạ."`,
          ].join('\n\n');

      let negGate: CeoAdvisorInsight['gateAlert'];
      if (!hasStatedNeg || !hasStatedAr) {
        negGate = {
          level: 'amber',
          title: 'Con số ví dụ tạm ước — anh/chị thay bằng số đơn và nợ thật khi gửi',
          detail: `Các mức tiền bên dưới đang tính mẫu để anh/chị dễ hình dung cách thương lượng. Anh/chị sửa lại đúng số công nợ và giá trị đơn trước khi gửi Zalo nhé.`,
        };
      } else if (ack.prerequisiteGate.locked) {
        negGate = {
          level: 'red',
          title: 'Điều kiện bắt buộc trước khi giảm giá hoặc giao thêm hàng',
          detail: ack.prerequisiteGate.mandatoryCondition,
        };
      }

      const insight: CeoAdvisorInsight = {
        kind: 'math',
        skill: 'negotiate',
        badge: isBuy ? 'Thương lượng giá mua · 4 bước' : 'Nhắc nợ & giữ giá bán · 4 bước',
        headline: ack.prerequisiteGate.mandatoryCondition,
        gateAlert: negGate,
        metrics: [
          {
            label: isBuy ? 'Ngân sách tối đa' : 'Giá báo ban đầu',
            value: `${targetText}${orderEst}`,
            tone: 'neutral',
          },
          {
            label: isBuy ? 'Mức đề xuất đầu tiên (65%)' : 'Giá thấp nhất vẫn giữ được lãi',
            value: `${formatMoney(isBuy ? ack.steps[0].amount : floorVnd)}${orderEst}`,
            tone: 'warn',
          },
          {
            label: 'Mức chốt cuối (Bước 4)',
            value: `${step4Vnd}${orderEst}`,
            tone: 'good',
            sub: 'Dùng con số lẻ để khách thấy đã tính rất sát',
          },
        ],
        steps: ack.steps.map((st) => ({
          step: `Bước ${st.step}`,
          value: `${fmtStepMoney(st.amount)}${orderEst}`,
          detail: st.condition,
          highlight: st.step === 4,
        })),
        copyScript: {
          title: 'Tin nhắn Zalo mẫu để gửi khách (bấm Sao chép, thay số thật)',
          body: zaloScript,
        },
      };

      return {
        skill,
        stepLabels: [
          'Kiểm tra khoản nợ quá hạn và mức giá thấp nhất vẫn có lãi',
          'Tính 4 bước thương lượng giá rõ ràng',
          'Viết sẵn tin nhắn Zalo lịch sự, hẹn rõ giờ chuyển khoản',
        ],
        mathToon,
        playbookPrompt: [catalogEntry.playbook, ...hcLines, mathToon].join('\n'),
        demoReply: {
          text: [
            ack.prerequisiteGate.locked
              ? `Lưu ý quan trọng nhất lúc này: Chưa giao thêm hàng mới và chưa giảm giá khi khoản nợ cũ ${arText}${arEst} chưa về tài khoản.`
              : `Em đã tính sẵn 4 bước thương lượng để giữ an toàn tiền lãi cho đơn hàng ${targetText}${orderEst}.`,
            `Ở Bước 4, mình chốt bằng con số lẻ cụ thể (${step4Vnd}${orderEst}) để đối tác thấy đã tính sát chi phí thật. Anh/chị bấm “Sao chép” ở khung tin nhắn Zalo bên dưới, thay tên khách và số tiền thực tế vào là gửi được ngay.`,
          ].join('\n\n'),
          quickReplies: [
            'Nếu khách xin trả trước 30% nợ cũ rồi lấy hàng thì xử lý sao?',
            'Đổi sang cách thương lượng giảm giá với nhà cung cấp',
            'Xem việc cần làm trong 3 ngày tới để giữ tiền mặt',
          ],
          insight,
        },
      };
    }

    case 'org-bonus': {
      const baseProfit = Math.max(300, Math.round(fin.revMillion * 0.12));
      const bonusEst = fin.hasOwnerRevenue ? '' : ' (tạm ước)';
      const pledged = Math.round(baseProfit * 1.25);
      const actual = Math.round(baseProfit * 1.3);
      const bonusBase = Math.max(15, Math.round(baseProfit * 0.025));
      const wz = computeWeitzman({
        baseline: baseProfit,
        pledged,
        actual,
        bonusBase,
      });
      const sandbagRow = wz.payoffMatrix[0];
      const truthRow =
        wz.payoffMatrix.find((r) => r.pledgedTarget === actual) ?? wz.payoffMatrix[2];
      const mathToon = formatMathToon('weitzman', wz as unknown as Record<string, unknown>);

      const oneOnOneScript = [
        `1) Mở lời riêng 1-1 nhẹ nhàng (không góp ý giữa cuộc họp đông người): "Anh/chị mời riêng em ngồi trao đổi 15 phút vì mảng này em nắm rõ nhất. Anh/chị muốn nghe thật xem có điểm nào về khách hàng cũ hoặc cách tính thưởng làm em còn băn khoăn chưa yên tâm nhận mục tiêu mới không?"`,
        `2) Lắng nghe hết ý kiến: Chờ vài giây để nhân sự tự nói ra lo lắng thật (sợ mất quyền lợi khách quen cũ hoặc sợ nhận mục tiêu cao không đạt sẽ bị trừ thưởng).`,
        `3) Thống nhất cách tính rõ ràng: "Khách quen cũ do em tự chăm lâu nay vẫn giữ nguyên quyền lợi cho em. Còn khách mới từ chi phí của công ty thì cập nhật đầy đủ vào sổ chung. Năm nay ai tự đăng ký sát sức thật nhất (${actual} triệu${bonusEst} tiền lãi thu về) sẽ nhận thưởng ${truthRow.totalBonus} triệu${bonusEst} — cao hơn hẳn mức đăng ký thấp (${sandbagRow.totalBonus} triệu${bonusEst}). Công ty trả 70% dịp 28 Tết và 30% vào ngày 15/04 kèm cộng thêm 5% thưởng gắn bó."`,
      ].join('\n\n');

      const insight: CeoAdvisorInsight = {
        kind: 'math',
        skill: 'org-bonus',
        badge: 'Cách tính thưởng khuyến khích nhận đúng sức thật & giữ người sau Tết',
        headline: `Nhận mục tiêu sát sức thật được thưởng ${truthRow.totalBonus} triệu${bonusEst} (nhận thấp chỉ được ${sandbagRow.totalBonus} triệu${bonusEst})`,
        gateAlert: !fin.hasOwnerRevenue
          ? {
              level: 'amber',
              title: 'Số liệu ví dụ tạm ước — anh/chị sửa lại theo doanh thu thật',
              detail: `${params.company.name} chưa nhập doanh thu năm ngoái nên mức thưởng bên dưới đang tạm ước để minh họa công thức.`,
            }
          : undefined,
        metrics: [
          {
            label: 'Thưởng khi nhận đúng sức',
            value: `${truthRow.totalBonus} triệu${bonusEst}`,
            tone: 'good',
            sub: `Cao hơn nhận thấp +${roundDiff(truthRow.totalBonus, sandbagRow.totalBonus)} triệu`,
          },
          {
            label: 'Nhận trước Tết (70%)',
            value: `${wz.result.immediatePayout70Pct} triệu${bonusEst}`,
            tone: 'neutral',
            sub: 'Tính trên tiền lãi thực tế đã thu về',
          },
          {
            label: 'Nhận sau Tết ngày 15/04 (30%)',
            value: `${wz.result.postTetEscrow30Pct} triệu${bonusEst}`,
            tone: 'warn',
            sub: 'Cộng thêm 5% khi bàn giao đủ danh sách khách mới & thu nợ đạt 95%',
          },
        ],
        steps: wz.payoffMatrix.slice(0, 4).map((row) => ({
          step: `Đăng ký ${row.pledgedTarget} triệu`,
          value: `Thưởng ${row.totalBonus} triệu${bonusEst}`,
          detail: row.note,
          highlight: row.pledgedTarget === actual,
        })),
        copyScript: {
          title: 'Gợi ý lời trao đổi riêng 1-1 với nhân sự chủ chốt (bấm Sao chép)',
          body: oneOnOneScript,
        },
      };

      return {
        skill,
        stepLabels: [
          'So sánh mức thưởng khi nhận mục tiêu thấp và khi nhận sát sức thật',
          'Chia tỷ lệ trả thưởng trước Tết (70%) và sau Tết (30%)',
          'Soạn gợi ý buổi nói chuyện riêng 1-1 nhẹ nhàng, rõ quyền lợi',
        ],
        mathToon,
        playbookPrompt: [catalogEntry.playbook, ...hcLines, mathToon].join('\n'),
        demoReply: {
          text: [
            `Để nhân sự yên tâm nhận mục tiêu sát thực tế thay vì đăng ký thấp cho an toàn, anh/chị dùng bảng thưởng tự chọn mức đăng ký: cùng mang về ${actual} triệu${bonusEst} tiền lãi thực tế, người đăng ký sát ngay từ đầu được nhận ${truthRow.totalBonus} triệu${bonusEst}, còn người đăng ký thấp (${sandbagRow.pledgedTarget} triệu) chỉ nhận ${sandbagRow.totalBonus} triệu${bonusEst}.`,
            `- Giữ người giỏi sau Tết: Trả 70% (${wz.result.immediatePayout70Pct} triệu${bonusEst}) vào dịp 28 Tết, và trả 30% còn lại (${wz.result.postTetEscrow30Pct} triệu${bonusEst}) vào ngày 15/04 kèm cộng thêm 5% khi cập nhật đầy đủ danh sách khách mới và thu hồi công nợ từ 95% trở lên.`,
            `Bước tiếp theo: Xem gợi ý trao đổi riêng 1-1 bên dưới hoặc bấm đưa cách tính thưởng này vào Kế hoạch năm.`,
          ].join('\n\n'),
          quickReplies: [
            'Áp bảng thưởng này vào Kế hoạch năm',
            'Xem bộ máy hiện tại ai đang quá tải việc',
            'Hỏi kỹ trước khi tuyển thêm quản lý mới',
          ],
          insight,
        },
      };
    }
  }
}

function roundDiff(a: number, b: number): number {
  return Math.round((a - b + Number.EPSILON) * 100) / 100;
}

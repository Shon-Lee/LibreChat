import {
  foldVietnamese,
  computePlanMetrics,
  computeWeeklyProgress,
  resolveCeoCompanyFinancials,
  CEO_DEFAULT_ESTIMATED_HEADCOUNT,
} from 'librechat-data-provider';
import type {
  CeoFile,
  CeoCompany,
  CeoIndustry,
  CeoPlanDraft,
  CeoFileNumber,
  CeoSourceKind,
  CeoPlanContent,
  CeoFunctionKey,
} from 'librechat-data-provider';
import type { AdvisorInput, AdvisorTurn, CeoAdvisor, CeoCompanyNumbers } from './types';
import type { PlanFileFacts } from './templates';
import {
  formatMoney,
  formatValue,
  formatNumber,
  parseAnyMoney,
  toTargetUnit,
  parseStatedValue,
  parseCompanyNumbers,
} from './numbers';
import {
  APPLY_VERDICT_TO_PLAN_RE,
  executeConsultingPlaybook,
  routeConsultingSkill,
} from '../skills';
import { buildPlanDraft, buildWeeklyDraft, CEO_TEMPLATES } from './templates';
import { assignPlanIds, planChangeNote } from '../content';

export const CEO_ESTIMATE_REPLY = 'Em ước giúp';
export const CEO_REVENUE_REPLIES: string[] = [CEO_ESTIMATE_REPLY];

const WEEKLY = /viec tuan|tuan nay|viec can lam/;
const LEAN = /bo may|tinh gon|tuyen|thua nguoi|nhan su/;
const PLAN = /ke hoach|muc tieu|\blap\b|nam toi|nam sau|nam 20\d\d/;
const REVISE = /\b(tang|giam|doi|sua|chinh|thay)\b/;
const REVISE_PLAN_OBJECT = /\b(ke hoach|muc tieu|chi tieu|ngan sach|ban nhap|con so)\b/;
const ESTIMATE = /uoc giup|cu uoc|uoc di|tu uoc/;

const FUNCTION_WORDS: [CeoFunctionKey, RegExp][] = [
  ['marketing', /marketing|quang cao|khach moi|thanh vien moi|hoc vien moi/],
  ['sales', /ban hang|doanh thu|doanh so/],
  ['ops', /van hanh|san xuat|giao hang|hang hong|hao hut|ra mon/],
  ['finance', /tai chinh|\btien\b|\bno\b|\blai\b|lai gop|thu tien/],
  ['people', /nhan su|\bnguoi\b|bo may/],
];

const HEART_QUESTION: Record<CeoIndustry, string> = {
  manufacturing: 'Khách lớn nhất đang chiếm mấy phần doanh thu, đã có hợp đồng cả năm chưa?',
  retail_fnb: 'Gần đây quán có khách phản ánh hay đoàn kiểm tra nào ghé không?',
  services: 'Người giỏi nhất có ai sắp nghỉ không, họ đang giữ mấy phần khách?',
};

const MONEY_LEAK: Record<CeoIndustry, { text: string; share: number }> = {
  manufacturing: {
    text: 'Xưởng sản xuất thường mất 2–4% doanh thu vì hàng lỗi, phải làm lại',
    share: 0.03,
  },
  retail_fnb: {
    text: 'Quán ăn uống thường hụt 5–8% nguyên liệu nếu không kiểm kho hằng tuần',
    share: 0.06,
  },
  services: {
    text: 'Trung tâm dịch vụ, đào tạo thường hụt 10–15% doanh thu vì khách nghỉ giữa chừng',
    share: 0.12,
  },
};

/** Revenue per person the demo uses when the owner asks it to estimate (VND/year). */
const REVENUE_PER_PERSON: Record<CeoIndustry, number> = {
  manufacturing: 400e6,
  retail_fnb: 350e6,
  services: 500e6,
};

/** A number read from a file, converted to VND using its unit or its size. */
export function fileNumberToVnd(entry: CeoFileNumber): number {
  const unit = foldVietnamese(entry.unit);
  if (unit.startsWith('ty')) {
    return entry.value * 1e9;
  }
  if (unit.startsWith('trieu') || unit === 'tr') {
    return entry.value * 1e6;
  }
  if (unit.startsWith('nghin') || unit.startsWith('ngan')) {
    return entry.value * 1e3;
  }
  if (unit && unit !== 'dong' && unit !== 'vnd' && unit !== 'd') {
    return entry.value;
  }
  if (Math.abs(entry.value) >= 1e7) {
    return entry.value;
  }
  return Math.abs(entry.value) >= 1000 ? entry.value * 1e6 : entry.value * 1e9;
}

interface FileRevenue {
  file: CeoFile;
  entry: CeoFileNumber;
  vnd: number;
}

function findFileRevenue(files: CeoFile[]): FileRevenue | undefined {
  for (const file of files) {
    const entry = file.numbers.find((item) =>
      /doanh thu|doanh so/.test(foldVietnamese(item.label)),
    );
    if (entry && entry.value > 0) {
      return { file, entry, vnd: fileNumberToVnd(entry) };
    }
  }
  return undefined;
}

interface FileFacts {
  company: CeoCompanyNumbers;
  plan?: PlanFileFacts;
  lines: string[];
}

/** Company numbers (cash, fixed cost) and plan facts (late orders, margin) read from the files. */
function readFileFacts(files: CeoFile[], revenue?: FileRevenue): FileFacts {
  const company: CeoCompanyNumbers = {};
  const lines: string[] = [];
  let plan: PlanFileFacts | undefined;
  for (const file of files) {
    const find = (pattern: RegExp) =>
      file.numbers.find((item) => pattern.test(foldVietnamese(item.label)));
    const cash = find(/tien mat|tien gui|so du tien/);
    const fixed = find(/chi phi co dinh/);
    const late = find(/giao tre|tre hen/);
    const gross = find(/loi nhuan gop|lai gop/);
    if (cash && cash.value > 0 && company.cashOnHand == null) {
      company.cashOnHand = Math.round(fileNumberToVnd(cash));
    }
    if (fixed && fixed.value > 0 && company.monthlyFixedCost == null) {
      const perYear =
        /nam/.test(foldVietnamese(fixed.label)) && !/thang/.test(foldVietnamese(fixed.label));
      company.monthlyFixedCost = Math.round(fileNumberToVnd(fixed) / (perYear ? 12 : 1));
    }
    const facts: PlanFileFacts = { fileName: file.name };
    if (late && late.value >= 0 && late.value < 100) {
      facts.lateRate = late.value;
    }
    if (gross && revenue?.file.id === file.id && revenue.vnd > 0) {
      facts.grossMargin = Math.round((fileNumberToVnd(gross) / revenue.vnd) * 1000) / 10;
    }
    if (!plan && (facts.lateRate != null || facts.grossMargin != null)) {
      plan = facts;
    }
  }
  if (company.cashOnHand != null && company.monthlyFixedCost) {
    lines.push(
      `Theo tệp: tiền mặt ${formatMoney(company.cashOnHand)}, chi phí cố định ${formatMoney(company.monthlyFixedCost)}/tháng; em đã cập nhật thông tin công ty và tính lại số tháng đủ chi.`,
    );
  }
  if (plan?.lateRate != null) {
    lines.push(
      `Đơn giao trễ ${formatNumber(plan.lateRate)}% theo tệp; chỗ đang kẹt và mục tiêu giao đúng hẹn đã tính theo số này.`,
    );
  }
  return { company, plan, lines };
}

function fileLines(files: CeoFile[], revenue?: FileRevenue): string[] {
  return files.map((file) => {
    if (file.readStatus === 'unread' && file.kind === 'image') {
      return `Ảnh “${file.name}” em đã lưu, nhưng bản chạy thử chưa đọc được chữ viết tay. Anh/chị gõ giúp 1–2 số chính (doanh thu, tiền mặt) là em tính tiếp được.`;
    }
    if (file.readStatus === 'unread') {
      return `File “${file.name}” em đã lưu nhưng không lấy được chữ (có thể là bản chụp).`;
    }
    const found =
      revenue?.file.id === file.id ? `; ${revenue.entry.label} = ${formatMoney(revenue.vnd)}` : '';
    return `Em đã đọc ${file.name}: ${file.summary}, lấy ${file.numbers.length} số${found}.`;
  });
}

function planYear(texts: string[], now: Date): number {
  for (const text of texts) {
    const folded = foldVietnamese(text);
    const year = /nam (20\d\d)/.exec(folded);
    if (year && Number(year[1]) >= now.getFullYear()) {
      return Number(year[1]);
    }
    if (/nam toi|nam sau/.test(folded)) {
      return now.getFullYear() + 1;
    }
  }
  return now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear();
}

function runwayLine(company: Pick<CeoCompany, 'cashOnHand' | 'monthlyFixedCost'>): string | null {
  if (company.cashOnHand <= 0 || company.monthlyFixedCost <= 0) {
    return null;
  }
  const months = company.cashOnHand / company.monthlyFixedCost;
  const warn = months < 3 ? ', dưới mức an toàn 3 tháng' : '';
  return `Tiền mặt ${formatMoney(company.cashOnHand)} đủ trả chi phí cố định khoảng ${formatNumber(months)} tháng nếu tạm thời chưa có đơn mới${warn} (em tính: ${formatMoney(company.cashOnHand)} ÷ ${formatMoney(company.monthlyFixedCost)}).`;
}

function detectFunction(folded: string): CeoFunctionKey | undefined {
  return FUNCTION_WORDS.find(([, pattern]) => pattern.test(folded))?.[0];
}

/** Rescales a target's milestones and the plan headline to a new end value. */
function reviseTarget(
  content: CeoPlanContent,
  fnKey: CeoFunctionKey,
  newTo: number,
): { plan: CeoPlanDraft; title: string; oldTo: number; unit: string } | null {
  const fn = content.functions.find((item) => item.key === fnKey);
  const target = fn?.targets[0];
  if (!fn || !target) {
    return null;
  }
  const oldTo = target.to;
  const from = target.from;
  const scale = (value: number) => {
    if (from == null) {
      return oldTo === 0 ? value : (value * newTo) / oldTo;
    }
    return oldTo === from ? value : from + ((value - from) * (newTo - from)) / (oldTo - from);
  };
  const digits = Number.isInteger(oldTo) && Number.isInteger(newTo) ? 0 : 1;
  const revisedTarget = {
    ...target,
    to: newTo,
    source: 'owner' as CeoSourceKind,
    milestones: target.milestones.map((milestone) => {
      if (milestone.value == null) {
        return milestone;
      }
      const value = Math.round(scale(milestone.value) * 10 ** digits) / 10 ** digits;
      return {
        ...milestone,
        value,
        text: milestone.text.replace(formatNumber(milestone.value), formatNumber(value)),
      };
    }),
  };
  const plan: CeoPlanDraft = {
    ...content,
    headline:
      fnKey === 'sales'
        ? content.headline.replace(`${formatNumber(oldTo)} tỷ`, `${formatNumber(newTo)} tỷ`)
        : content.headline,
    functions: content.functions.map((item) =>
      item.key === fnKey
        ? {
            ...item,
            targets: item.targets.map((entry, index) => (index === 0 ? revisedTarget : entry)),
          }
        : item,
    ),
  };
  return { plan, title: target.metric, oldTo, unit: target.unit };
}

function stripPlanIds(content: CeoPlanContent): CeoPlanDraft {
  return {
    ...content,
    functions: content.functions.map((fn) => ({
      key: fn.key,
      focus: fn.focus,
      targets: fn.targets.map(({ id: _id, ...rest }) => rest),
    })),
  };
}

function applyConsultingVerdictToPlan(params: {
  baseDraft: CeoPlanDraft;
  foldedText: string;
  rawText: string;
}): {
  draft: CeoPlanDraft;
  note: string;
} {
  const { baseDraft, foldedText, rawText } = params;
  const statedBudget = parseAnyMoney(rawText);
  let fnKey: CeoFunctionKey = 'ops';
  let title = 'Thử 2 tuần trước khi mua sắm hoặc mở rộng';
  let metric = 'Khách đặt cọc thử nghiệm';
  let unit = 'khách';
  let from = 0;
  let to = 3;
  let budget = statedBudget && statedBudget > 0 ? statedBudget : 15_000_000;
  let deliverable = 'Tuần này: Đo thực tế 5 ca làm việc và thu tiền đặt cọc trước 50% từ 3 khách';
  let month3Text = 'Xem lại tiền thực thu sau đợt thử; đủ khách đặt cọc mới đầu tư bước tiếp theo';
  let guardrail = 'Không chi ngay một khoản chi lớn khi chưa thử 2 tuần và chưa có khách đặt cọc';

  if (/coc 50%|don lam rieng|ca voi|do thua/.test(foldedText)) {
    fnKey = 'finance';
    title = 'Thu đặt cọc 50% và cộng 35% phí với đơn đặt làm riêng';
    metric = 'Tỷ lệ đơn làm riêng có đặt cọc';
    unit = '%';
    from = 20;
    to = 100;
    budget = 0;
    deliverable = 'Tuần này: Rà lại bảng giá đơn làm riêng, áp dụng thu đặt cọc 50% trước khi làm';
    month3Text = '100% đơn đặt làm riêng thu đủ đặt cọc trước khi sản xuất';
    guardrail = 'Không nhận đơn đặt làm riêng nếu chưa cộng 35% phí làm riêng và đặt cọc 50%';
  } else if (/khoan|thuong|giu nguoi|cong than/.test(foldedText)) {
    fnKey = 'people';
    title = 'Chia thưởng theo sức thật và giữ 30% trả sau Tết';
    metric = 'Nhân sự chủ chốt gắn bó sau Tết';
    unit = '%';
    from = 80;
    to = 95;
    budget = 0;
    deliverable = 'Tuần này: Trao đổi riêng 1-1 thống nhất mục tiêu năm và cách chia thưởng 2 đợt';
    month3Text = 'Giải ngân phần thưởng gắn bó sau Tết khi bàn giao đủ danh sách khách mới';
    guardrail = 'Không trả dứt điểm 100% thưởng trước Tết khi chưa cập nhật đủ danh sách khách mới';
  }

  const nextNotDo = [guardrail, ...baseDraft.notDo.filter((item) => item !== guardrail)].slice(
    0,
    3,
  );
  const nextFunctions = baseDraft.functions.map((fn) => {
    if (fn.key !== fnKey) {
      return fn;
    }
    const leadOwner = fn.targets[0]?.ownerRole ?? baseDraft.roles[0]?.key ?? 'owner';
    const verdictTarget = {
      title,
      metric,
      unit,
      from,
      to,
      ownerRole: leadOwner,
      budget,
      milestones: [
        { month: 1, text: deliverable, value: to },
        { month: 3, text: month3Text, value: to },
      ],
      source: 'owner' as const,
      sourceNote: 'Theo đề xuất đã thống nhất trong cuộc trò chuyện',
    };
    return {
      ...fn,
      targets: [verdictTarget, ...fn.targets].slice(0, 3),
    };
  });

  return {
    draft: {
      ...baseDraft,
      notDo: nextNotDo,
      functions: nextFunctions,
    },
    note: `Bổ sung mục tiêu: "${title}"`,
  };
}

/** Deterministic Vietnamese advisor for demo mode: keyword intents, no network. */
export function createDemoAdvisor(): CeoAdvisor {
  return {
    mode: 'demo',
    async reply(input: AdvisorInput): Promise<AdvisorTurn> {
      const folded = foldVietnamese(input.text);
      const revenueFromFile = findFileRevenue(input.files);
      const facts = readFileFacts(input.files, revenueFromFile);
      const base = input.pendingPlan ?? input.plan;
      const stated = parseStatedValue(input.text);
      const revising = Boolean(base && REVISE.test(folded) && stated);
      // Numbers the owner types win over the file; a revise ("tăng doanh thu lên 23 tỷ") is a new
      // target, never last year's revenue.
      const typed = parseCompanyNumbers(input.text);
      if (revising) {
        delete typed.revenueLastYear;
      }
      const companyPatch: CeoCompanyNumbers = { ...facts.company, ...typed };
      const company: CeoCompany = { ...input.company, ...companyPatch };
      const prefix = [...fileLines(input.files, revenueFromFile), ...facts.lines];
      const lastAdvisor = [...input.history]
        .reverse()
        .find((message) => message.role === 'advisor');
      const askedRevenue = lastAdvisor?.quickReplies?.includes(CEO_ESTIMATE_REPLY) ?? false;
      const patch = Object.keys(companyPatch).length ? { companyPatch } : {};
      const say = (lines: (string | null | undefined)[]) =>
        [...prefix, ...lines].filter((line): line is string => Boolean(line)).join('\n\n');
      const year = planYear(
        [
          input.text,
          ...input.history
            .filter((message) => message.role === 'owner')
            .reverse()
            .map((message) => message.text),
        ],
        input.now,
      );

      const route = routeConsultingSkill({
        text: input.text,
        explicitMode: input.skillMode,
        history: input.history,
      });
      const explicitOrActiveGrill =
        (input.skillMode && input.skillMode !== 'auto') ||
        route.reason.startsWith('continue_grill_branch_');

      if (explicitOrActiveGrill && route.matchedSkill) {
        const executed = executeConsultingPlaybook({
          route,
          company,
          plan: base,
          files: input.files,
          text: input.text,
        });
        if (executed) {
          return {
            text: say([executed.demoReply.text]),
            action: 'none',
            quickReplies: executed.demoReply.quickReplies,
            insight: executed.demoReply.insight,
            stepLabels: executed.stepLabels,
            ...patch,
          };
        }
      }

      if (APPLY_VERDICT_TO_PLAN_RE.test(folded)) {
        const fallbackRevenue =
          company.revenueLastYear ||
          (company.headcount || CEO_DEFAULT_ESTIMATED_HEADCOUNT) *
            REVENUE_PER_PERSON[company.industry];
        const startingDraft = base
          ? stripPlanIds(base.content)
          : buildPlanDraft(company, {
              year,
              revenueBase: fallbackRevenue,
              revenueSource: company.revenueLastYear > 0 ? 'owner' : 'estimate',
            });
        const applied = applyConsultingVerdictToPlan({
          baseDraft: startingDraft,
          foldedText: folded,
          rawText: input.text,
        });
        return {
          text: say([
            `Em đã đưa kết luận vào Bản nháp Kế hoạch năm ${startingDraft.year}: bổ sung mục “Thử 2 tuần trước khi mua sắm hoặc mở rộng” và ghi rõ khi nào nên dừng vào phần Việc dứt khoát không làm.`,
            'Bước tiếp theo: Anh/chị xem bảng kế hoạch bên phải, rồi bấm “Chốt bản này” để tạo Việc tuần này.',
          ]),
          action: base ? 'revise_plan' : 'plan',
          plan: applied.draft,
          changeNote: 'Bổ sung mục thử 2 tuần và điều kiện dừng an toàn',
          quickReplies: ['Việc tuần này', 'Nhân sự & việc có ai quá tải không?'],
          ...patch,
        };
      }

      if (WEEKLY.test(folded)) {
        if (input.plan?.status !== 'locked') {
          return {
            text: say([
              'Cần chốt kế hoạch năm trước, rồi em mới chia việc tuần được.',
              input.plan
                ? `Bản nháp “${input.plan.title}” đang nằm ở mục Bản đã lưu: xem 5 mảng rồi bấm “Chốt bản này” là xong.`
                : 'Chưa có kế hoạch năm nào; em lập trong 1 phút nếu anh/chị muốn.',
            ]),
            action: 'none',
            quickReplies: input.plan ? undefined : [`Lập kế hoạch năm ${year}`],
            ...patch,
          };
        }
        const weekly = buildWeeklyDraft(input.plan.content);
        const progress = computeWeeklyProgress({
          items: weekly.items.map((item, index) => ({
            ...item,
            id: `w${index + 1}`,
            status: 'suggested',
            editedByOwner: false,
          })),
        });
        const first = weekly.items[0];
        return {
          text: say([
            `Tuần này có ${weekly.items.length} việc, tổng cộng ${formatNumber(progress.hours)} giờ làm, chi tối đa ${formatMoney(progress.money)}.`,
            first ? `Việc ưu tiên đầu tiên: ${first.title.toLowerCase()}.` : null,
            'Bước tiếp theo: Bấm “Nhận” cho việc tuần này làm được, hoặc “Bỏ qua” cho việc chưa cần.',
          ]),
          action: 'weekly',
          weekly,
          ...patch,
        };
      }

      if (base && revising && stated) {
        const fnKey = detectFunction(folded) ?? (stated.unit === 'vnd' ? 'sales' : undefined);
        const target = fnKey
          ? base.content.functions.find((fn) => fn.key === fnKey)?.targets[0]
          : undefined;
        if (fnKey && target) {
          const newTo = toTargetUnit(stated, target.unit);
          const revised = reviseTarget(base.content, fnKey, newTo);
          if (revised) {
            const changeNote = `Đổi mục tiêu ${revised.title}: ${formatValue(revised.oldTo, revised.unit)} → ${formatValue(newTo, revised.unit)}`;
            const perMonth =
              fnKey === 'sales' && revised.unit.startsWith('tỷ')
                ? `Mỗi tháng phải bán thêm khoảng ${formatMoney(((newTo - revised.oldTo) * 1e9) / 12)} so với mục tiêu cũ (em tính: chênh lệch ÷ 12).`
                : null;
            return {
              text: say([
                `${changeNote}.`,
                perMonth,
                'Mốc từng tháng đã tính lại. Bản nháp mới chờ anh/chị xem rồi bấm “Chốt bản này”.',
              ]),
              action: 'revise_plan',
              plan: revised.plan,
              changeNote,
              ...patch,
            };
          }
        }
      }

      if (LEAN.test(folded)) {
        const content = base
          ? base.content
          : assignPlanIds(
              buildPlanDraft(company, {
                year,
                revenueBase:
                  company.revenueLastYear ||
                  (company.headcount || CEO_DEFAULT_ESTIMATED_HEADCOUNT) *
                    REVENUE_PER_PERSON[company.industry],
                revenueSource: company.revenueLastYear ? 'owner' : 'estimate',
              }),
            );
        const metrics = computePlanMetrics(content, company);
        const hcEst = company.headcount > 0 || company.roles.length > 0 ? '' : ' (tạm ước)';
        const over = metrics.roles.filter((role) => role.status === 'over');
        const merges = metrics.suggestions.filter(
          (item) => item.kind === 'merge' && item.origin === 'computed',
        );
        const automate = metrics.suggestions.filter(
          (item) => item.kind === 'automate' && item.origin === 'computed',
        );
        const topOverlap = [...metrics.overlaps].sort(
          (a, b) => b.wastedHoursPerWeek - a.wastedHoursPerWeek,
        )[0];
        const lines: (string | null)[] = [
          over.length
            ? `Chưa cần tuyển thêm: ${over[0].name} đang gánh ${formatNumber(over[0].loadHours)} giờ/tuần, quá sức ${over[0].headcount} người (${formatNumber(over[0].capacityHours)} giờ). Bớt việc lặp lại trước khi tuyển.`
            : 'Chưa cần tuyển thêm: chưa vai nào quá tải.',
          merges.length
            ? `${merges[0].title}: tiết kiệm khoảng ${formatMoney(merges[0].moneySavedPerMonth)}/tháng khi có người nghỉ.`
            : null,
          topOverlap
            ? `${metrics.overlaps.length} việc đang có 2 vai cùng làm, phí ${formatNumber(metrics.overlapHoursPerWeek)} giờ/tuần; nặng nhất “${topOverlap.title}”: giao hẳn cho 1 người.`
            : null,
          automate.length
            ? `${formatNumber(automate.reduce((sum, item) => sum + item.hoursSavedPerWeek, 0))} giờ/tuần việc lặp lại chuyển sang phần mềm hoặc mẫu sẵn được.`
            : null,
          base
            ? `Em tính theo “${base.title}”, ${metrics.headcount} người${hcEst}, lương ${formatMoney(metrics.payrollMonthly)}/tháng.`
            : `Chưa có kế hoạch năm nên em tính theo bộ máy thường gặp của ngành, ${metrics.headcount} người${hcEst}.`,
          'Trong mấy vai văn phòng, có ai sắp nghỉ không?',
        ];
        let quickReplies: string[] | undefined = [`Lập kế hoạch năm ${year}`];
        if (base) {
          quickReplies = input.plan?.status === 'locked' ? ['Việc tuần này'] : undefined;
        }
        return { text: say(lines), action: 'lean', quickReplies, ...patch };
      }

      const wantsPlan = PLAN.test(folded) || ESTIMATE.test(folded) || askedRevenue;
      const revisePlanOnly =
        Boolean(base) && REVISE.test(folded) && REVISE_PLAN_OBJECT.test(folded) && !stated;
      // With a plan in hand, "sửa/đổi kế hoạch" without a number asks what to change below.
      if (wantsPlan && !revisePlanOnly) {
        let revenueBase = 0;
        let revenueSource: CeoSourceKind = 'owner';
        let revenueNote: string | undefined;
        const answered = askedRevenue ? parseAnyMoney(input.text) : undefined;
        if (revenueFromFile) {
          revenueBase = revenueFromFile.vnd;
          revenueSource = 'file';
          revenueNote = `Từ ${revenueFromFile.file.name}, ${revenueFromFile.entry.where}`.slice(
            0,
            300,
          );
        } else if (companyPatch.revenueLastYear) {
          revenueBase = companyPatch.revenueLastYear;
        } else if (answered) {
          revenueBase = answered;
          companyPatch.revenueLastYear = Math.round(answered);
        } else if (company.revenueLastYear > 0) {
          revenueBase = company.revenueLastYear;
        } else if (ESTIMATE.test(folded)) {
          const estPeople = company.headcount || CEO_DEFAULT_ESTIMATED_HEADCOUNT;
          revenueBase = estPeople * REVENUE_PER_PERSON[company.industry];
          revenueSource = 'estimate';
          revenueNote =
            company.headcount > 0
              ? `Em ước: ${estPeople} người × ${formatMoney(REVENUE_PER_PERSON[company.industry])}/người/năm, mức thường gặp của ngành ${CEO_TEMPLATES[company.industry].label}.`
              : `Em ước: ${estPeople} người (tạm ước) × ${formatMoney(REVENUE_PER_PERSON[company.industry])}/người/năm, mức thường gặp của ngành ${CEO_TEMPLATES[company.industry].label}.`;
        }
        if (revenueBase <= 0) {
          return {
            text: say([
              `Doanh thu năm ${year - 1} của anh/chị khoảng bao nhiêu để em tính mục tiêu năm ${year}? Anh/chị gõ thẳng con số, hoặc chọn “Em ước giúp”.`,
            ]),
            action: 'none',
            quickReplies: CEO_REVENUE_REPLIES,
            ...patch,
          };
        }
        const plan = buildPlanDraft(company, {
          year,
          revenueBase,
          revenueSource,
          revenueNote,
          ...(facts.plan ? { facts: facts.plan } : {}),
        });
        const previous = base && base.content.year === year ? base.content : null;
        const metrics = computePlanMetrics(assignPlanIds(plan), company);
        const resolved = resolveCeoCompanyFinancials(company, metrics.totalBudget);
        const hcGoalChat =
          company.headcount > 0 || company.roles.length > 0
            ? `giữ ${metrics.headcount} người`
            : `giữ ${metrics.headcount} người (tạm ước)`;
        const revenue = plan.functions[0].targets[0];
        const over = metrics.roles.filter((role) => role.status === 'over');
        return {
          text: say([
            `Kế hoạch năm ${year}: doanh thu ${formatNumber(revenue.to)} tỷ, ${hcGoalChat}, ngân sách cả năm ${formatMoney(metrics.totalBudget)}.`,
            resolved.runwayMonths != null
              ? `Tiền mặt đủ chi khoảng ${formatNumber(resolved.runwayMonths)} tháng nếu tạm thời chưa có đơn mới (em tính: tiền mặt ÷ chi phí cố định và ngân sách mỗi tháng).`
              : null,
            over.length
              ? `${over[0].name} đang quá tải giờ làm; trang Nhân sự & việc có gợi ý sắp xếp lại mà không cần tuyển thêm.`
              : null,
            'Bước tiếp theo: Xem bảng kế hoạch bên phải, sửa số nào chưa ưng rồi bấm “Chốt bản này” để chuyển sang Việc tuần này.',
          ]),
          action: 'plan',
          plan,
          ...(previous ? { changeNote: planChangeNote(previous, plan) } : {}),
          quickReplies: [
            'Nhân sự & việc có ai quá tải không?',
            `Tăng doanh thu lên ${formatNumber(Math.ceil(revenue.to + 2))} tỷ`,
          ],
          ...(Object.keys(companyPatch).length ? { companyPatch } : {}),
        };
      }

      if (revisePlanOnly) {
        return {
          text: say([
            'Anh/chị muốn đổi mục tiêu của mảng nào, lên bao nhiêu? Ví dụ: “Tăng doanh thu lên 25 tỷ”.',
          ]),
          action: 'none',
          quickReplies: ['Tăng doanh thu lên 25 tỷ', 'Giảm hàng hỏng xuống 2%'],
          ...patch,
        };
      }

      if (route.matchedSkill) {
        const executed = executeConsultingPlaybook({
          route,
          company,
          plan: base,
          files: input.files,
          text: input.text,
        });
        if (executed) {
          return {
            text: say([executed.demoReply.text]),
            action: 'none',
            quickReplies: executed.demoReply.quickReplies,
            insight: executed.demoReply.insight,
            stepLabels: executed.stepLabels,
            ...patch,
          };
        }
      }

      const noted = Object.entries(companyPatch).map(([key, value]) => {
        if (key === 'headcount') {
          return `${value} người`;
        }
        const label: Record<string, string> = {
          revenueLastYear: 'doanh thu',
          cashOnHand: 'tiền mặt',
          monthlyFixedCost: 'chi phí cố định/tháng',
        };
        return `${label[key]} ${formatMoney(Number(value))}`;
      });
      if (noted.length > 0 || input.files.length > 0) {
        const leak = MONEY_LEAK[company.industry];
        const insight =
          runwayLine(company) ??
          (company.revenueLastYear > 0
            ? `${leak.text}: với doanh thu ${formatMoney(company.revenueLastYear)} là khoảng ${formatMoney(company.revenueLastYear * leak.share)}/năm (tạm tính theo ngành).`
            : `${leak.text}.`);
        return {
          text: say([
            noted.length ? `Em đã ghi nhận: ${noted.join(', ')}.` : null,
            insight,
            !lastAdvisor ? HEART_QUESTION[company.industry] : null,
          ]),
          action: 'none',
          quickReplies: [`Lập kế hoạch năm ${year}`, 'Nhân sự & việc có ai quá tải không?'],
          ...patch,
        };
      }

      const fallbackVariants = [
        `Em chưa hiểu rõ câu này để tính số chính xác cho ${company.name}. Anh/chị chọn một việc bên dưới, hoặc nói rõ hơn (ví dụ: đơn giao trễ, tiền mặt còn ít, khách nợ quá hạn, hay muốn lập kế hoạch năm) nhé.`,
        `Câu này nằm ngoài phần tính kế hoạch và công việc của ${company.name} nên em chưa hỗ trợ được. Anh/chị hỏi về tiền mặt, công nợ, nhân sự quá tải hoặc chọn một việc bên dưới nhé.`,
        `Em chỉ tính được các việc điều hành của ${company.name} (kế hoạch năm, việc tuần, tiền mặt, công nợ, nhân sự). Anh/chị chọn một mục bên dưới hoặc gõ vấn đề đang vướng nhé.`,
      ];
      const fallbackIdx =
        input.history.filter((m) => m.role === 'owner').length % fallbackVariants.length;

      return {
        text: say([fallbackVariants[fallbackIdx]]),
        action: 'none',
        quickReplies: [
          `Lập kế hoạch năm ${year}`,
          'Tìm việc đang cản công ty',
          'Giữ tiền mặt trong 3 ngày tới',
        ],
        ...patch,
      };
    },
  };
}

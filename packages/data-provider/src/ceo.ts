import { z } from 'zod';

/**
 * CEO OS v1 contract: company profile, annual plan (5 functions), weekly tasks,
 * lean-organisation view, saved results (Tủ hồ sơ) and uploaded sources.
 * Every number the UI shows as a total, runway or workload is computed here, never by the model.
 */

export const CEO_FUNCTIONS = ['sales', 'marketing', 'ops', 'finance', 'people'] as const;
export type CeoFunctionKey = (typeof CEO_FUNCTIONS)[number];

export const CEO_INDUSTRIES = ['retail_fnb', 'manufacturing', 'services'] as const;
export type CeoIndustry = (typeof CEO_INDUSTRIES)[number];

export const CEO_LIMITS = {
  targetsPerFunction: 3,
  milestonesPerTarget: 12,
  roles: 20,
  routines: 60,
  leanIdeas: 8,
  notDo: 3,
  weeklyItems: 15,
  weeklyItemsPerFunction: 3,
  messageChars: 4000,
  fileBytes: 15 * 1024 * 1024,
  imageBytes: 10 * 1024 * 1024,
  filesPerMessage: 3,
  fileNumbers: 40,
} as const;

/** Working hours one full-time person gives per week (VN labour code: 48 max, 44 common in SMEs). */
export const CEO_HOURS_PER_PERSON_WEEK = 44;
/** Load bands for the lean view: above `over` the role is overloaded, below `low` it is a merge candidate. */
export const CEO_LOAD_BANDS = { over: 1.0, low: 0.55 } as const;
/** Above this share of capacity a role is shown as near its ceiling (amber). */
export const CEO_LOAD_NEAR = 0.8;
/** Share of a repetitive routine that software or a template actually removes (the rest is checking). */
export const CEO_AUTOMATION_SHARE = 0.5;

const text = (max = 2000) => z.string().trim().max(max);
const nonempty = (max = 2000) => text(max).min(1);
const money = z.number().finite().min(0).max(1e15);
const count = z.number().int().min(0).max(100000);

export const ceoRoleSchema = z.object({
  key: z
    .string()
    .regex(/^[a-z0-9_-]{1,40}$/)
    .describe('stable short key, e.g. "sale_lead"'),
  name: nonempty(80),
  headcount: count,
  monthlyCost: money.describe('VND per person per month, salary + insurance'),
});
export type CeoRole = z.infer<typeof ceoRoleSchema>;

export const ceoSourceKindSchema = z.enum(['file', 'owner', 'estimate']);
export type CeoSourceKind = z.infer<typeof ceoSourceKindSchema>;

export const ceoMilestoneSchema = z.object({
  month: z.number().int().min(1).max(12),
  text: nonempty(300),
  value: z.number().finite().nullable().optional(),
});
export type CeoMilestone = z.infer<typeof ceoMilestoneSchema>;

export const ceoTargetDraftSchema = z.object({
  title: nonempty(200),
  metric: nonempty(80),
  unit: nonempty(20),
  from: z.number().finite().nullable(),
  to: z.number().finite(),
  ownerRole: nonempty(40),
  budget: money.describe('VND for the whole year'),
  milestones: z.array(ceoMilestoneSchema).min(1).max(CEO_LIMITS.milestonesPerTarget),
  source: ceoSourceKindSchema,
  sourceNote: text(300).optional(),
});
export const ceoTargetSchema = ceoTargetDraftSchema.extend({ id: nonempty(40) });
export type CeoTarget = z.infer<typeof ceoTargetSchema>;

export const ceoRoutineSchema = z.object({
  roleKey: nonempty(40),
  function: z.enum(CEO_FUNCTIONS),
  title: nonempty(200),
  hoursPerWeek: z.number().finite().min(0).max(200),
  automatable: z.boolean().optional(),
});
export type CeoRoutine = z.infer<typeof ceoRoutineSchema>;

export const ceoLeanIdeaSchema = z.object({
  kind: z.enum(['merge', 'automate', 'no_hire']),
  title: nonempty(200),
  detail: text(600),
  roleKeys: z.array(nonempty(40)).max(6),
  hoursSavedPerWeek: z.number().finite().min(0).max(1000),
  moneySavedPerMonth: money,
});
export type CeoLeanIdea = z.infer<typeof ceoLeanIdeaSchema>;

const functionPlan = <T extends z.ZodTypeAny>(target: T) =>
  z.object({
    key: z.enum(CEO_FUNCTIONS),
    focus: nonempty(300),
    targets: z.array(target).min(1).max(CEO_LIMITS.targetsPerFunction),
  });

const planShape = <T extends z.ZodTypeAny>(target: T) =>
  z.object({
    year: z.number().int().min(2020).max(2100),
    headline: nonempty(300),
    /** The single biggest constraint this year ("Nút thắt"), one sentence. */
    bottleneck: text(300).optional(),
    notDo: z.array(nonempty(200)).max(CEO_LIMITS.notDo),
    functions: z
      .array(functionPlan(target))
      .length(CEO_FUNCTIONS.length)
      .refine(
        (items) => CEO_FUNCTIONS.every((key) => items.some((item) => item.key === key)),
        'ALL_FUNCTIONS_REQUIRED',
      ),
    roles: z.array(ceoRoleSchema).min(1).max(CEO_LIMITS.roles),
    routines: z.array(ceoRoutineSchema).max(CEO_LIMITS.routines),
    leanIdeas: z.array(ceoLeanIdeaSchema).max(CEO_LIMITS.leanIdeas),
    assumptions: z.array(z.object({ text: nonempty(300), source: ceoSourceKindSchema })).max(10),
  });

/** What the advisor (model or demo) must return for a plan. Ids are assigned in code. */
export const ceoPlanDraftSchema = planShape(ceoTargetDraftSchema);
export type CeoPlanDraft = z.infer<typeof ceoPlanDraftSchema>;
export const ceoPlanContentSchema = planShape(ceoTargetSchema);
export type CeoPlanContent = z.infer<typeof ceoPlanContentSchema>;
export type CeoFunctionPlan = CeoPlanContent['functions'][number];

export const ceoWeeklyStatusSchema = z.enum(['suggested', 'accepted', 'skipped', 'done']);
export type CeoWeeklyStatus = z.infer<typeof ceoWeeklyStatusSchema>;

export const ceoWeeklyItemDraftSchema = z.object({
  function: z.enum(CEO_FUNCTIONS),
  title: nonempty(200),
  ownerRole: nonempty(40),
  expectedResult: nonempty(300),
  hoursLimit: z.number().finite().min(0).max(200),
  moneyLimit: money,
  targetId: text(40).optional(),
});
export const ceoWeeklyItemSchema = ceoWeeklyItemDraftSchema.extend({
  id: nonempty(40),
  status: ceoWeeklyStatusSchema,
  editedByOwner: z.boolean(),
});
export type CeoWeeklyItem = z.infer<typeof ceoWeeklyItemSchema>;

export const ceoWeeklyDraftSchema = z.object({
  items: z.array(ceoWeeklyItemDraftSchema).min(1).max(CEO_LIMITS.weeklyItems),
});
export type CeoWeeklyDraft = z.infer<typeof ceoWeeklyDraftSchema>;

export const ceoWeeklyContentSchema = z.object({
  weekOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  planId: nonempty(40),
  items: z.array(ceoWeeklyItemSchema).max(CEO_LIMITS.weeklyItems),
});
export type CeoWeeklyContent = z.infer<typeof ceoWeeklyContentSchema>;

/** Owner edit of one weekly item: status or the editable fields. */
export const ceoWeeklyItemPatchSchema = z
  .object({
    status: ceoWeeklyStatusSchema,
    title: nonempty(200),
    ownerRole: nonempty(40),
    expectedResult: nonempty(300),
    hoursLimit: z.number().finite().min(0).max(200),
    moneyLimit: money,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'EMPTY_PATCH');
export type CeoWeeklyItemPatch = z.infer<typeof ceoWeeklyItemPatchSchema>;

/** Owner inline edit of one plan target (drafts only). */
export const ceoTargetPatchSchema = z
  .object({
    title: nonempty(200),
    to: z.number().finite(),
    ownerRole: nonempty(40),
    budget: money,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'EMPTY_PATCH');
export type CeoTargetPatch = z.infer<typeof ceoTargetPatchSchema>;

export const ceoCompanyInputSchema = z.object({
  name: nonempty(160),
  industry: z.enum(CEO_INDUSTRIES),
  region: text(160).default(''),
  headcount: count.default(0),
  revenueLastYear: money.default(0),
  cashOnHand: money.default(0),
  monthlyFixedCost: money.default(0),
  description: text(2000).default(''),
  roles: z.array(ceoRoleSchema).max(CEO_LIMITS.roles).default([]),
});
export type CeoCompanyInput = z.input<typeof ceoCompanyInputSchema>;
export const ceoCompanyPatchSchema = ceoCompanyInputSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'EMPTY_PATCH');
export type CeoCompanyPatch = z.input<typeof ceoCompanyPatchSchema>;

export type CeoCompany = z.output<typeof ceoCompanyInputSchema> & {
  id: string;
  createdAt: string;
  updatedAt: string;
};

export type CeoDocKind = 'annual_plan' | 'weekly_tasks';
export type CeoDocStatus = 'draft' | 'locked' | 'old';
export type CeoMode = 'demo' | 'ai';

interface CeoDocBase {
  id: string;
  companyId: string;
  title: string;
  status: CeoDocStatus;
  version: number;
  seriesId: string;
  sourceFileIds: string[];
  threadId?: string;
  changeNote?: string;
  mode: CeoMode;
  createdAt: string;
  updatedAt: string;
  lockedAt?: string;
}
export interface CeoPlanDoc extends CeoDocBase {
  kind: 'annual_plan';
  content: CeoPlanContent;
}
export interface CeoWeeklyDoc extends CeoDocBase {
  kind: 'weekly_tasks';
  content: CeoWeeklyContent;
}
export type CeoDoc = CeoPlanDoc | CeoWeeklyDoc;

export interface CeoFileNumber {
  label: string;
  value: number;
  unit: string;
  where: string;
}
export type CeoFileKind = 'sheet' | 'pdf' | 'image';
export interface CeoFile {
  id: string;
  companyId: string;
  name: string;
  mime: string;
  size: number;
  kind: CeoFileKind;
  /** read: numbers taken; partial: some parts skipped; unread: stored but not read (e.g. photo in demo mode). */
  readStatus: 'read' | 'partial' | 'unread';
  summary: string;
  numbers: CeoFileNumber[];
  note?: string;
  uploadedAt: string;
}

export interface CeoMessage {
  id: string;
  role: 'owner' | 'advisor';
  text: string;
  fileIds: string[];
  docId?: string;
  docAction?: 'created' | 'revised' | 'weekly';
  quickReplies?: string[];
  createdAt: string;
}
export interface CeoThread {
  id: string;
  companyId: string;
  title: string;
  messages: CeoMessage[];
  createdAt: string;
  updatedAt: string;
}
export type CeoThreadSummary = Omit<CeoThread, 'messages'> & { lastText: string };

export interface CeoStatus {
  mode: CeoMode;
}
export interface CeoOverview {
  company: CeoCompany;
  plan: CeoPlanDoc | null;
  /** The latest draft of the plan series when it differs from `plan` (a pending AI change). */
  pendingPlan: CeoPlanDoc | null;
  weekly: CeoWeeklyDoc | null;
}
export interface CeoSendMessageInput {
  text: string;
  fileIds?: string[];
}
export interface CeoSendMessageResult {
  thread: CeoThread;
  doc?: CeoDoc;
}
export interface CeoDocListParams {
  kind?: CeoDocKind;
  status?: CeoDocStatus;
  q?: string;
}

export interface CeoFileListParams {
  q?: string;
}

/** Folded text a file is searched by: "bao-cao_kinh-doanh.xlsx" matches "bao cao kinh doanh". */
export function ceoFileSearchText(name: string): string {
  return foldVietnamese(name)
    .replace(/[\s._-]+/g, ' ')
    .trim();
}

/* ------------------------------------------------------------------------------------------ */
/* Pure helpers shared by server and client                                                    */
/* ------------------------------------------------------------------------------------------ */

/** Lower-case, strips Vietnamese diacritics (incl. đ) so "ke hoach" matches "Kế hoạch". */
export function foldVietnamese(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Monday (local calendar day) of the week containing `date`, as YYYY-MM-DD. */
export function ceoWeekOf(date: Date): string {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (day.getDay() + 6) % 7;
  day.setDate(day.getDate() - offset);
  const mm = String(day.getMonth() + 1).padStart(2, '0');
  const dd = String(day.getDate()).padStart(2, '0');
  return `${day.getFullYear()}-${mm}-${dd}`;
}

/** Month of the plan year the owner is living in: 1 before the year starts, 12 after it ends. */
export function ceoPlanMonth(planYear: number, now: Date): number {
  if (planYear > now.getFullYear()) {
    return 1;
  }
  return planYear === now.getFullYear() ? now.getMonth() + 1 : 12;
}

/** The milestone this week's work counts toward: the first one due this month or later. */
export function ceoCurrentMilestone(
  target: Pick<CeoTarget, 'milestones'>,
  planYear: number,
  now: Date,
): CeoMilestone | undefined {
  const month = ceoPlanMonth(planYear, now);
  const sorted = [...target.milestones].sort((a, b) => a.month - b.month);
  return sorted.find((entry) => entry.month >= month) ?? sorted[sorted.length - 1];
}

export type CeoLoadStatus = 'over' | 'ok' | 'low';

export interface CeoRoleLoad {
  key: string;
  name: string;
  headcount: number;
  monthlyCost: number;
  capacityHours: number;
  routineHours: number;
  weeklyHours: number;
  loadHours: number;
  /** loadHours / capacityHours; null when the role has no people (vacant). */
  loadRatio: number | null;
  status: CeoLoadStatus;
  functions: CeoFunctionKey[];
  targets: { id: string; title: string; function: CeoFunctionKey }[];
}

export interface CeoOverlap {
  function: CeoFunctionKey;
  title: string;
  roleKeys: string[];
  /** Hours per week spent on the same routine beyond the one role that should own it. */
  wastedHoursPerWeek: number;
}

export interface CeoLeanSuggestion {
  kind: CeoLeanIdea['kind'];
  title: string;
  detail: string;
  roleKeys: string[];
  hoursSavedPerWeek: number;
  moneySavedPerMonth: number;
  /** computed: derived in code from workload; advisor: proposed by the advisor in the plan. */
  origin: 'computed' | 'advisor';
}

export interface CeoPlanMetrics {
  budgetByFunction: Record<CeoFunctionKey, number>;
  targetsByFunction: Record<CeoFunctionKey, number>;
  totalBudget: number;
  headcount: number;
  payrollMonthly: number;
  monthlyBurn: number;
  /** Months the cash on hand lasts at `monthlyBurn` with zero income; null when burn is 0. */
  runwayMonths: number | null;
  roles: CeoRoleLoad[];
  overlaps: CeoOverlap[];
  suggestions: CeoLeanSuggestion[];
  hoursSavedPerWeek: number;
  moneySavedPerMonth: number;
  unknownOwners: string[];
  /** Sum of `wastedHoursPerWeek` over all overlaps. */
  overlapHoursPerWeek: number;
}

const zeroByFunction = (): Record<CeoFunctionKey, number> => ({
  sales: 0,
  marketing: 0,
  ops: 0,
  finance: 0,
  people: 0,
});

const round = (value: number, digits = 1) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/** Sum, workload and lean-org math for a plan (optionally with this week's tasks). */
export function computePlanMetrics(
  plan: Pick<CeoPlanContent, 'functions' | 'roles' | 'routines' | 'leanIdeas'>,
  company: Pick<CeoCompany, 'cashOnHand' | 'monthlyFixedCost'>,
  weekly?: Pick<CeoWeeklyContent, 'items'> | null,
): CeoPlanMetrics {
  const budgetByFunction = zeroByFunction();
  const targetsByFunction = zeroByFunction();
  const roleMap = new Map<string, CeoRoleLoad>();
  for (const role of plan.roles) {
    roleMap.set(role.key, {
      key: role.key,
      name: role.name,
      headcount: role.headcount,
      monthlyCost: role.monthlyCost,
      capacityHours: role.headcount * CEO_HOURS_PER_PERSON_WEEK,
      routineHours: 0,
      weeklyHours: 0,
      loadHours: 0,
      loadRatio: null,
      status: 'ok',
      functions: [],
      targets: [],
    });
  }
  const unknownOwners = new Set<string>();
  const touch = (roleKey: string, fn: CeoFunctionKey) => {
    const role = roleMap.get(roleKey);
    if (!role) {
      unknownOwners.add(roleKey);
      return undefined;
    }
    if (!role.functions.includes(fn)) {
      role.functions.push(fn);
    }
    return role;
  };

  for (const fn of plan.functions) {
    for (const target of fn.targets) {
      budgetByFunction[fn.key] += target.budget;
      targetsByFunction[fn.key] += 1;
      touch(target.ownerRole, fn.key)?.targets.push({
        id: target.id,
        title: target.title,
        function: fn.key,
      });
    }
  }

  const overlapMap = new Map<string, CeoOverlap & { total: number; max: number }>();
  for (const routine of plan.routines) {
    const role = touch(routine.roleKey, routine.function);
    if (role) {
      role.routineHours += routine.hoursPerWeek;
    }
    const key = `${routine.function}|${foldVietnamese(routine.title)}`;
    const entry = overlapMap.get(key) ?? {
      function: routine.function,
      title: routine.title,
      roleKeys: [],
      wastedHoursPerWeek: 0,
      total: 0,
      max: 0,
    };
    if (!entry.roleKeys.includes(routine.roleKey)) {
      entry.roleKeys.push(routine.roleKey);
    }
    entry.total += routine.hoursPerWeek;
    entry.max = Math.max(entry.max, routine.hoursPerWeek);
    overlapMap.set(key, entry);
  }

  for (const item of weekly?.items ?? []) {
    if (item.status === 'skipped') {
      continue;
    }
    const role = touch(item.ownerRole, item.function);
    if (role) {
      role.weeklyHours += item.hoursLimit;
    }
  }

  let headcount = 0;
  let payrollMonthly = 0;
  for (const role of roleMap.values()) {
    headcount += role.headcount;
    payrollMonthly += role.headcount * role.monthlyCost;
    role.loadHours = round(role.routineHours + role.weeklyHours);
    role.loadRatio = role.capacityHours > 0 ? round(role.loadHours / role.capacityHours, 2) : null;
    if (role.loadRatio == null) {
      role.status = role.loadHours > 0 ? 'over' : 'low';
    } else if (role.loadRatio > CEO_LOAD_BANDS.over) {
      role.status = 'over';
    } else if (role.loadRatio < CEO_LOAD_BANDS.low) {
      role.status = 'low';
    } else {
      role.status = 'ok';
    }
  }

  const roles = [...roleMap.values()];
  const overlaps: CeoOverlap[] = [...overlapMap.values()]
    .filter((entry) => entry.roleKeys.length > 1)
    .map(({ total, max, ...entry }) => ({ ...entry, wastedHoursPerWeek: round(total - max) }));
  const suggestions: CeoLeanSuggestion[] = [];

  /** Two under-loaded roles sharing a function: one person can carry both. */
  const low = roles.filter((role) => role.status === 'low' && role.headcount > 0);
  const merged = new Set<string>();
  for (let i = 0; i < low.length; i++) {
    for (let j = i + 1; j < low.length; j++) {
      const a = low[i];
      const b = low[j];
      if (merged.has(a.key) || merged.has(b.key)) {
        continue;
      }
      const shared = a.functions.some((fn) => b.functions.includes(fn));
      const combined = a.loadHours + b.loadHours;
      if (!shared || combined > CEO_HOURS_PER_PERSON_WEEK * Math.min(a.headcount, b.headcount)) {
        continue;
      }
      merged.add(a.key);
      merged.add(b.key);
      const cheaper = a.monthlyCost <= b.monthlyCost ? a : b;
      suggestions.push({
        kind: 'merge',
        title: `Gộp việc ${a.name} và ${b.name}`,
        detail: `Hai vai cộng lại ${round(combined)} giờ/tuần, vừa sức 1 người. Không tuyển thay khi có người nghỉ.`,
        roleKeys: [a.key, b.key],
        hoursSavedPerWeek: 0,
        moneySavedPerMonth: cheaper.monthlyCost,
        origin: 'computed',
      });
    }
  }

  /**
   * Overloaded roles: move repetitive routine hours off them before hiring. Only a share of a
   * repetitive routine goes away, and a role the advisor already has an idea for is not counted twice.
   */
  const advised = new Set(plan.leanIdeas.flatMap((idea) => idea.roleKeys));
  for (const role of roles.filter((item) => item.status === 'over' && !advised.has(item.key))) {
    const repetitive = plan.routines
      .filter((routine) => routine.roleKey === role.key && routine.automatable)
      .reduce((sum, routine) => sum + routine.hoursPerWeek, 0);
    const saved = round(repetitive * CEO_AUTOMATION_SHARE);
    if (saved > 0) {
      suggestions.push({
        kind: 'automate',
        title: `Bớt việc lặp lại cho ${role.name} trước khi tuyển`,
        detail: `${round(repetitive)} giờ/tuần là việc lặp lại; làm bằng phần mềm hoặc mẫu sẵn thì đỡ khoảng ${saved} giờ.`,
        roleKeys: [role.key],
        hoursSavedPerWeek: saved,
        moneySavedPerMonth: 0,
        origin: 'computed',
      });
    }
  }

  for (const idea of plan.leanIdeas) {
    suggestions.push({ ...idea, origin: 'advisor' });
  }

  const totalBudget = Object.values(budgetByFunction).reduce((sum, value) => sum + value, 0);
  const monthlyBurn = company.monthlyFixedCost + totalBudget / 12;
  return {
    budgetByFunction,
    targetsByFunction,
    totalBudget,
    headcount,
    payrollMonthly,
    monthlyBurn: Math.round(monthlyBurn),
    runwayMonths: monthlyBurn > 0 ? round(company.cashOnHand / monthlyBurn) : null,
    roles,
    overlaps,
    suggestions,
    hoursSavedPerWeek: round(suggestions.reduce((sum, item) => sum + item.hoursSavedPerWeek, 0)),
    moneySavedPerMonth: suggestions.reduce((sum, item) => sum + item.moneySavedPerMonth, 0),
    unknownOwners: [...unknownOwners],
    overlapHoursPerWeek: round(overlaps.reduce((sum, item) => sum + item.wastedHoursPerWeek, 0)),
  };
}

/** Weekly progress counts computed in code. */
export function computeWeeklyProgress(weekly: Pick<CeoWeeklyContent, 'items'>) {
  const counts = { suggested: 0, accepted: 0, skipped: 0, done: 0 };
  let hours = 0;
  let money = 0;
  for (const item of weekly.items) {
    counts[item.status] += 1;
    if (item.status !== 'skipped') {
      hours += item.hoursLimit;
      money += item.moneyLimit;
    }
  }
  const active = weekly.items.length - counts.skipped;
  return { ...counts, active, hours: round(hours), money };
}

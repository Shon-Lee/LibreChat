import type {
  CeoRole,
  CeoCompany,
  CeoLeanIdea,
  CeoPlanDraft,
  CeoFunctionKey,
} from 'librechat-data-provider';

export type TargetDraft = CeoPlanDraft['functions'][number]['targets'][number];
export type Slot = 'lead' | 'sales' | 'marketing' | 'ops' | 'finance' | 'people';

export interface RoleTemplate extends CeoRole {
  /** Frontline role whose headcount absorbs the rest of the company and whose hours scale. */
  bulk?: boolean;
  /** Folded keywords that identify this role in an owner-provided role list. */
  match: RegExp;
}

export interface RoutineTemplate {
  role: string;
  fn: CeoFunctionKey;
  title: string;
  hours: number;
  automatable?: boolean;
}

/** Numbers read from the owner's uploaded files that replace the industry guesses. */
export interface PlanFileFacts {
  fileName: string;
  /** Share of late orders, in percent. */
  lateRate?: number;
  /** Gross margin, in percent (gross profit ÷ revenue). */
  grossMargin?: number;
}

export interface TemplateContext {
  year: number;
  facts?: PlanFileFacts;
  rev0: number;
  revT: number;
  headcount: number;
  company: CeoCompany;
  owner: (slot: Slot) => string;
}

export interface IndustryTemplate {
  label: string;
  growth: number;
  grossMargin: { from: number; to: number };
  /** Share of yearly revenue by month (sums to 100). */
  season: number[];
  roles: RoleTemplate[];
  slots: Record<Slot, string>;
  routines: RoutineTemplate[];
  bulkTitles: { fn: CeoFunctionKey; title: string }[];
  notDo: string[];
  /** "Nút thắt lớn nhất": one sentence with a number, from last year's revenue and file facts. */
  bottleneck: (rev0: number, facts?: PlanFileFacts) => string;
  focus: Record<CeoFunctionKey, string>;
  extraTargets: (ctx: TemplateContext) => Partial<Record<CeoFunctionKey, TargetDraft[]>>;
  leanIdeas: (owner: (slot: Slot) => string, cost: (key: string) => number) => CeoLeanIdea[];
}

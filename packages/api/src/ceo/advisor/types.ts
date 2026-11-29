import type {
  CeoMode,
  CeoFile,
  CeoCompany,
  CeoMessage,
  CeoPlanDoc,
  CeoPlanDraft,
  CeoWeeklyDraft,
} from 'librechat-data-provider';

export type CeoAdvisorAction = 'none' | 'plan' | 'weekly' | 'revise_plan' | 'lean';

/** Company numbers the owner stated in the message; applied to the profile by the handler. */
export type CeoCompanyNumbers = Partial<
  Pick<CeoCompany, 'headcount' | 'revenueLastYear' | 'cashOnHand' | 'monthlyFixedCost'>
>;

export interface AdvisorTurn {
  text: string;
  action: CeoAdvisorAction;
  plan?: CeoPlanDraft;
  weekly?: CeoWeeklyDraft;
  changeNote?: string;
  /** At most 3 short answers the owner can tap. */
  quickReplies?: string[];
  companyPatch?: CeoCompanyNumbers;
}

export interface AdvisorInput {
  company: CeoCompany;
  /** The last messages of the thread before this one, oldest first. */
  history: CeoMessage[];
  text: string;
  files: CeoFile[];
  /** Latest locked plan, else the latest draft, else null. */
  plan: CeoPlanDoc | null;
  /** A newer draft of the locked plan waiting for the owner, else null. */
  pendingPlan: CeoPlanDoc | null;
  now: Date;
}

export interface CeoAdvisor {
  mode: CeoMode;
  reply(input: AdvisorInput): Promise<AdvisorTurn>;
}

export type CeoAdvisorErrorCode = 'CEO_ADVISOR_INVALID' | 'CEO_ADVISOR_UNAVAILABLE';

/** Advisor failure the route maps to 502 with the code; the message never reaches the client. */
export class CeoAdvisorError extends Error {
  readonly code: CeoAdvisorErrorCode;
  constructor(code: CeoAdvisorErrorCode, message: string = code) {
    super(message);
    this.name = 'CeoAdvisorError';
    this.code = code;
  }
}

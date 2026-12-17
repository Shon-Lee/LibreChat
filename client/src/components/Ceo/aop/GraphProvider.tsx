import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { aop, request } from 'librechat-data-provider';
import type { CeoCompany, CeoCompanyInput, CeoCompanyPatch } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import type {
  ArchetypeId,
  CompanyResult,
  CompanyT,
  DataBatchRecord,
  EightNumbersInput,
  ScenarioId,
} from './companyBridge';
import type { TranslationKeys } from '~/hooks/useLocalize';
import type { AiMerge, AiState, WebsiteRead } from './ai';
import {
  SEED_UNAVAILABLE_CODE,
  SEED_UNAVAILABLE_INTAKE_KEY,
  UNDERSTAND_TIMEOUT_MS,
  WEBSITE_READ_TIMEOUT_MS,
  aiUrl,
  postAi,
  undoAiMerge,
  canReachServer,
  mergeAiUpdates,
  readWebsiteMeta,
  reconcileRulesTurn,
  fetchWithDeadline,
  aiUnderstoodLine,
  readUnderstanding,
} from './ai';
import {
  CHAT_OFFLINE_TEXT,
  CHAT_TIMEOUT_MS,
  ChatHttpError,
  RATE_LIMITED_CODE,
  chatFailureText,
  chatTarget,
  streamChat,
  notePause,
  noteResume,
  endChatLive,
  chatHistory,
  addChatFacts,
  setChatLive,
  askAnswerText,
  saveChatExtra,
  readChatMemory,
  clearChatMemory,
  markAskAnswered,
} from './chat';
import {
  ARCHETYPE_LABELS,
  applyEightNumbers,
  applyTabularRows,
  buildCeoCompanyInputFromIntake,
  buildKnownCeoCompanyPatchFromIntake,
  buildStarterForArchetype,
  hydrateFromHostCompany,
  isDemoHost,
  parseDelimitedItems,
} from './companyBridge';
import {
  OWNER_SOURCE,
  ESTIMATE_CHIP_TEXT,
  RANGE_SOURCE_PREFIX,
  changedThresholdIds,
  withOwnerThresholds,
  changedOrPickedThresholds,
  planBasis,
  stampTurns,
  ownerFieldsAfterLine,
} from './evidence';
import { hasOwnerFacts, ownerOnlyFacts, researchFacts } from '../research/apply';
import { useLocalize } from '~/hooks';

export type WorkspaceLens = 'decision' | 'sheet';
export type AopSheetIndex = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type UnifiedPlanSpace = 'today' | 'growth' | 'leaks' | 'aop';

export interface AttachedIntakeFilePayload {
  name: string;
  extractedFacts: Partial<Record<aop.FactKey, aop.FactEntry>>;
  tabularRows: aop.TabularAopRow[] | null;
  summaryNote: string;
}

/** An import record that also keeps the sheet's lines, so a reload can rebuild the catalog. */
type StoredBatch = DataBatchRecord & { tabularRows?: aop.TabularAopRow[] };

interface PersistedAopBundle {
  company: CompanyT;
  batches: StoredBatch[];
  intakeV2: aop.IntakeV2SessionState;
  /** Device clock at the last local change; compared with the server's `updatedAt` after a reload. */
  updatedAtMs?: number;
}

/** What the "go back to the previous version" action shows before it is used. */
export interface PreviousVersionInfo {
  companyName: string;
  archivedAt: string;
  confirmedDocs: number;
}

export interface AopGraphContextValue {
  company: CompanyT;
  adapter: aop.ArchetypeAdapterT;
  scenarioId: ScenarioId;
  setScenarioId: (id: ScenarioId) => void;
  lens: WorkspaceLens;
  setLens: (lens: WorkspaceLens) => void;
  activeSheet: AopSheetIndex;
  setActiveSheet: (sheet: AopSheetIndex) => void;
  result: CompanyResult;
  baseResult: CompanyResult;
  scenarioResults: Record<'conservative' | 'base' | 'stretch', CompanyResult>;
  explanations: string[];
  impacts: aop.RiskImpact[];
  lastDelta: aop.GraphDelta | null;
  dismissDelta: () => void;
  batches: StoredBatch[];
  inspectedNodeId: string | null;
  inspectNode: (nodeId: string | null) => void;
  intakeOpen: boolean;
  setIntakeOpen: (open: boolean) => void;
  updateAssumption: (nodeId: string, rawValue: number) => void;
  toggleRiskOpp: (riskId: string) => void;
  setNodeOverride: (nodeId: string, value: number, reason?: string) => void;
  clearNodeOverride: (nodeId: string) => void;
  addTask: (input: { title: string; assignee: string; due: string; fromNode?: string }) => void;
  updateTaskDue: (taskId: string, due: string) => boolean;
  cycleTaskStatus: (taskId: string) => void;
  recordDecision: (text: string) => void;
  signAopBaseline: (signedBy?: string) => void;
  /** Brings back the baseline signed before the current one; false when there is none. */
  undoAopBaseline: () => boolean;
  setExpandMonth: (optionId: string, month: number) => void;
  updateThresholdLimit: (thresholdId: string, nextLimit: number) => void;
  ingestEightNumbers: (
    input: EightNumbersInput,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  ingestTabularText: (
    sourceName: string,
    rawText: string,
  ) => Promise<{ ok: true; rowCount: number } | { ok: false; error: string }>;
  ingestWorkbookBase64: (
    sourceName: string,
    base64: string,
  ) => Promise<{ ok: true; rowCount: number } | { ok: false; error: string }>;
  switchArchetypeStarter: (archetype: ArchetypeId, customName?: string) => void;
  // Chat-First Intake v2 & 11 Standalone Artifacts State Machine
  intakeV2: aop.IntakeV2SessionState;
  startNewIntakeReset: () => void;
  submitFrontDoorInput: (
    rawText: string,
    attachedFile?: AttachedIntakeFilePayload | null,
  ) => Promise<{ ok: true; companyId: string } | { ok: false; error: string }>;
  /** True while viewing the isolated 11/11 sample preview (never saved over the active company). */
  isSamplePreview: boolean;
  exitSamplePreview: () => void;
  confirmIntakeSummary: () => void;
  updateIntakeSummaryProfile: (patch: Partial<aop.IntakeCompanyProfile>) => void;
  applyIntakeSummaryFreeText: (rawText: string) => string;
  /** Free text typed at any later step: applies a correction to the shared profile and returns the one-sentence reply, or '' when it is not a correction. */
  applyIntakeCorrection: (rawText: string) => string;
  answerIntakeQuestion: (
    key: aop.FactKey,
    val: number | string,
    answerLabel: string,
    isEstimate: boolean,
    /** Set when a range chip was picked, so the figure reads "range, đang tính tạm X". */
    rangeLabel?: string,
  ) => void;
  rewindIntakeQuestion: (key: aop.FactKey) => void;
  estimateMissingIntakeFacts: () => void;
  /**
   * A range keeps both ends on the fact and shows as a range; `val` is then its midpoint. `plan2`
   * is saved in the same write, such as the range chip the owner picked for that figure.
   */
  editIntakeFactInline: (
    key: aop.FactKey,
    val: number | string,
    source?: string,
    range?: { low: number; high: number },
    plan2?: aop.plan2.Plan2Saved,
  ) => void;
  /** The server company id the research job and its stored record belong to. */
  hostCompanyId: string;
  /**
   * Builds the plan from the research dossier and the owner's risk limits. What the owner told is kept;
   * sourced dossier figures replace estimates.
   */
  applyResearchDossier: (dossier: aop.Dossier, owner?: aop.OwnerPosture) => void;
  /**
   * Records one "Tiền tháng này" answer in đồng; null is "chưa biết". `plan2` is saved in the same
   * write, such as the range chip the owner picked for that cash. `said` is the chip or text the
   * owner gave, which the chat repeats and a picked range keeps as its label.
   */
  answerMonthCash: (
    key: aop.MonthCashKey,
    dong: number | null,
    plan2?: aop.plan2.Plan2Saved,
    said?: string,
  ) => void;
  /** Merges the owner's plan2 answers into the saved session: card answers by key, the rest replaced. */
  savePlan2Owner: (patch: aop.plan2.Plan2Saved) => void;
  /** The owner corrects what the app understood (trade, name...); the field stops reading as a guess. */
  editIntakeProfile: (field: aop.OwnerProfileField, value: string) => void;
  openIntakeEditorFromStudio: () => void;
  returnToStudioFromIntakeEditor: () => void;
  selectStudioArtifact: (artifactId: aop.ArtifactId) => void;
  answerArtifactBuildChip: (artifactId: aop.ArtifactId, code: string, label: string) => void;
  sendStudioChatMessage: (userText: string) => void;
  confirmActiveStudioArtifact: () => void;
  openReturningHome: (loadSampleIfUnsaved?: boolean) => void;
  toggleGoalSeekCard: () => void;
  ingestParsedSpreadsheetToStudio: (
    fileName: string,
    parsed: Extract<aop.ParsedIntakeSpreadsheetResult, { ok: true }>,
    options?: { replaceCompany?: boolean },
  ) =>
    | { ok: true }
    | { ok: false; error: string }
    | Promise<{ ok: true } | { ok: false; error: string }>;
  /** True when the sheet names another company than the one in progress (ask before replacing). */
  fileWouldReplaceCompany: (
    parsed: Extract<aop.ParsedIntakeSpreadsheetResult, { ok: true }>,
  ) => boolean;
  /** The version set aside by the last replacement or restart on this device, if any. */
  previousVersion: PreviousVersionInfo | null;
  restorePreviousVersion: () => boolean;
  /** What the website reader found for the company now open, with its quotes; null when none. */
  websiteRead: WebsiteRead | null;
  /** Set while the model is writing the answer to a question the rules could not answer. */
  aiThinking: { artifactId: aop.ArtifactId } | null;
  /** Index of the chat turn holding the last "Đã hiểu thêm" line while it can still be undone. */
  aiUndoTurn: number | null;
  undoAiUnderstanding: () => void;
  /** The owner's answer to ask `ask` of the chat answer at turn `idx`; the question goes again. */
  answerChatAsk: (idx: number, ask: number, value: string) => void;
  /** Short plain notice shown when the server returns 503 ceo_seed_unavailable on an intake AI call. */
  aiSeedNotice: TranslationKeys | null;
  /** True when the last background save to `/api/ceo/companies/:id/aop` did not reach the server. */
  syncFailed: boolean;
}

const AopGraphContext = createContext<AopGraphContextValue | null>(null);

const storageKey = (companyId: string): string => `cos-aop-v1:${companyId}`;
const archiveKey = (companyId: string): string => `cos-aop-v1:${companyId}:prev`;
const websiteKey = (companyId: string): string => `cos-aop-v1:${companyId}:web`;
const ZERO_CREATE_IDEM_KEY = 'cos-zero-create-idem';

function readOrCreateZeroCompanyIdempotencyKey(): string {
  try {
    const existing = localStorage.getItem(ZERO_CREATE_IDEM_KEY);
    if (existing && existing.trim().length >= 8) {
      return existing.trim();
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `cos-idem-${crypto.randomUUID()}`
        : `cos-idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(ZERO_CREATE_IDEM_KEY, generated);
    return generated;
  } catch {
    return `cos-idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function loadWebsiteRead(companyId: string): WebsiteRead | null {
  try {
    const raw = localStorage.getItem(websiteKey(companyId));
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<WebsiteRead>;
    const meta = readWebsiteMeta(parsed.meta);
    if (!meta || typeof parsed.url !== 'string' || typeof parsed.host !== 'string') {
      return null;
    }
    return { url: parsed.url, host: parsed.host, meta };
  } catch {
    return null;
  }
}

function saveWebsiteRead(companyId: string, read: WebsiteRead | null): void {
  try {
    if (read) {
      localStorage.setItem(websiteKey(companyId), JSON.stringify(read));
    } else {
      localStorage.removeItem(websiteKey(companyId));
    }
  } catch {
    /* ignore quota errors */
  }
}

/** A sheet longer than this keeps no lines: a cut-short catalog would give wrong totals. */
const TABULAR_ROWS_CAP = 5000;

/** The owner's plan2 answers after one more: card answers and range picks merge by key, the rest replace. */
function mergePlan2Owner(
  prev: aop.plan2.Plan2Saved | undefined,
  patch: aop.plan2.Plan2Saved,
): aop.plan2.Plan2Saved {
  const next: aop.plan2.Plan2Saved = { ...prev, ...patch };
  if (patch.cardAnswers) {
    next.cardAnswers = { ...prev?.cardAnswers, ...patch.cardAnswers };
  }
  if (patch.fromRange) {
    next.fromRange = { ...prev?.fromRange, ...patch.fromRange };
  }
  return next;
}

/** The most recent sheet lines kept in the import records, or null when none were kept. */
function extractTabularRows(batches: StoredBatch[]): aop.TabularAopRow[] | null {
  const holder = batches.find((b) => b.kind === 'tabular' && (b.tabularRows?.length ?? 0) > 0);
  return holder?.tabularRows ?? null;
}

/** Writes the sheet lines onto one tabular record (adding one if needed) and strips them elsewhere. */
function withTabularRows(
  batches: StoredBatch[],
  rows: aop.TabularAopRow[] | null,
  nowMs: number,
): StoredBatch[] {
  const bare = batches.map(({ tabularRows: _drop, ...rest }) => rest as StoredBatch);
  if (!rows || rows.length === 0 || rows.length > TABULAR_ROWS_CAP) {
    return bare;
  }
  const at = bare.findIndex((b) => b.kind === 'tabular');
  if (at >= 0) {
    return bare.map((b, i) => (i === at ? { ...b, tabularRows: rows } : b));
  }
  const carrier: StoredBatch = {
    id: `bat_${nowMs.toString(36)}`,
    sourceName: 'Danh mục hàng từ tệp',
    importedAt: new Date(nowMs).toISOString(),
    rowCount: rows.length,
    kind: 'tabular',
    tabularRows: rows,
  };
  return [carrier, ...bare];
}

const confirmedDocCount = (intake: aop.IntakeV2SessionState): number =>
  aop.countConfirmedArtifacts(intake.artifacts);

/**
 * Fills missing facts with industry estimates, labelled as such. By default does not invent user
 * chat bubbles in `log` (only answers the owner actually chose belong there), and can leave cash
 * empty so Hôm nay and Thông tin gốc agree that cash is still unknown.
 */
export function estimateMissingFacts(
  profile: aop.IntakeCompanyProfile,
  facts: Record<aop.FactKey, aop.FactEntry>,
  log: aop.AnswerLogItem[] = [],
  scale?: aop.IntakeScaleHints,
  options?: { recordLog?: boolean; skipCash?: boolean },
): { facts: Record<aop.FactKey, aop.FactEntry>; log: aop.AnswerLogItem[] } {
  const nextFacts: Record<aop.FactKey, aop.FactEntry> = { ...facts };
  let nextLog = [...log];
  const recordLog = options?.recordLog ?? false;
  const skipCash = options?.skipCash ?? false;
  // A page that shows the company is not small (a listing, a group, a count of stores) is never sized by the industry:
  // staff, revenue and every guess that scales from revenue stay empty to be asked until a real figure exists.
  for (const key of aop.getMissingFactKeys(facts)) {
    if (skipCash && key === 'cash') {
      continue;
    }
    if (aop.leavesForAsk(key, nextFacts, scale)) {
      continue;
    }
    const spec = aop.getIntakeQuestionSpec(key, profile, nextFacts, scale);
    const estimate = spec.chips.find((ch) => ch.isEstimate) ?? spec.chips[0];
    if (!estimate) {
      continue;
    }
    nextFacts[key] = {
      ...nextFacts[key],
      value: estimate.value,
      source: aop.INDUSTRY_ESTIMATE_SOURCE,
    };
    if (recordLog) {
      nextLog = nextLog
        .filter((a) => a.key !== key)
        .concat({ key, questionShort: facts[key].label, answer: estimate.label });
    }
  }
  return { facts: nextFacts, log: nextLog };
}

const todayVN = (): string => {
  const formatted = aop.fmtDateVN(new Date().toISOString());
  return formatted !== 'Chưa có hạn hợp lệ' ? formatted : '09/12/2026';
};

/** Định dạng giá trị của nút qua bộ hàm chuẩn duy nhất của lõi AOP. */
export function formatNodeValue(value: number, unit: string, signed = false): string {
  if (unit === 'dong' || unit === 'đồng') {
    return aop.fmtMoney(value, { signed });
  }
  if (unit === 'months' || unit === 'month' || unit === 'tháng') {
    if (!signed && value < 0) {
      return aop.fmtRunway(value);
    }
    const prefix = signed && value > 0 ? '+' : '';
    return prefix + aop.fmtMonths(value, 1);
  }
  if (unit === 'x') {
    return aop.fmtNumber(value, 2, signed) + 'x';
  }
  return aop.fmtByUnit(value, unit, signed);
}

function deriveFactsFromCompany(
  company: CompanyT,
  existingFacts: Record<aop.FactKey, aop.FactEntry>,
  sourceLabel: string,
): Record<aop.FactKey, aop.FactEntry> {
  const ev = aop.evaluateCompany(company);
  const revTy = Math.round((ev.get('bridge.base') / 1e9) * 100) / 100;
  const plRev = ev.get('pl.revenue');
  const gmPct = plRev > 0 ? Math.round((ev.get('pl.gross') / plRev) * 1000) / 10 : 22;
  const fixedTy = Math.round((ev.get('pl.opex') / 12 / 1e9) * 100) / 100;
  const openingCash = company.assumptions.find((a) => a.id === 'opening_cash')?.value ?? 0;
  const cashTy = Math.round((openingCash / 1e9) * 100) / 100;
  const heads = company.staff.reduce((s, d) => s + d.headcountPlan, 0);
  const baseVol = company.items.reduce((s, it) => s + it.base.volume, 0);
  const volScaled =
    baseVol >= 100_000
      ? Math.round((baseVol / 1e6) * 100) / 100
      : Math.round((baseVol / 1e3) * 100) / 100;

  return {
    ...existingFacts,
    name: { ...existingFacts.name, value: company.name, source: sourceLabel },
    revenue: { ...existingFacts.revenue, value: revTy, source: sourceLabel },
    grossMargin: { ...existingFacts.grossMargin, value: gmPct, source: sourceLabel },
    fixedCost: {
      ...existingFacts.fixedCost,
      value: existingFacts.fixedCost.value ?? fixedTy,
      source: existingFacts.fixedCost.source || sourceLabel,
    },
    cash: {
      ...existingFacts.cash,
      value: existingFacts.cash.value ?? cashTy,
      source: existingFacts.cash.source || sourceLabel,
    },
    wc: {
      ...existingFacts.wc,
      value: existingFacts.wc.value ?? Math.round(revTy * 0.12 * 10) / 10,
      source: existingFacts.wc.source || sourceLabel,
    },
    staff: {
      ...existingFacts.staff,
      value: existingFacts.staff.value ?? heads,
      source: existingFacts.staff.source || sourceLabel,
    },
    volume: { ...existingFacts.volume, value: volScaled, source: sourceLabel },
  };
}

function loadStoredBundle(host: CeoCompany): PersistedAopBundle {
  try {
    const raw = localStorage.getItem(storageKey(host.id));
    if (raw) {
      const parsed = JSON.parse(raw) as {
        company?: unknown;
        batches?: StoredBatch[];
        intakeV2?: unknown;
        updatedAtMs?: unknown;
      };
      const checked = aop.Company.safeParse(parsed.company);
      if (checked.success) {
        const intakeChecked = aop.IntakeV2SessionSchema.safeParse(parsed.intakeV2);
        return {
          company: checked.data,
          batches: Array.isArray(parsed.batches) ? parsed.batches : [],
          intakeV2: intakeChecked.success
            ? intakeChecked.data
            : aop.createInitialIntakeV2State(checked.data),
          ...(typeof parsed.updatedAtMs === 'number' && parsed.updatedAtMs > 0
            ? { updatedAtMs: parsed.updatedAtMs }
            : {}),
        };
      }
    }
  } catch {
    /* ignore storage parse issues */
  }
  const initialCompany = hydrateFromHostCompany(host);
  return {
    company: initialCompany,
    batches: [],
    intakeV2: aop.createInitialIntakeV2State(initialCompany),
  };
}

function saveStoredBundle(hostId: string, bundle: PersistedAopBundle): void {
  try {
    localStorage.setItem(storageKey(hostId), JSON.stringify(bundle));
  } catch {
    /* ignore quota errors */
  }
}

interface ArchivedVersion {
  bundle: PersistedAopBundle;
  archivedAt: string;
}

function readArchive(hostId: string): ArchivedVersion | null {
  try {
    const raw = localStorage.getItem(archiveKey(hostId));
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as {
      bundle?: Partial<PersistedAopBundle>;
      archivedAt?: unknown;
    };
    const company = aop.Company.safeParse(parsed.bundle?.company);
    const intake = aop.IntakeV2SessionSchema.safeParse(parsed.bundle?.intakeV2);
    if (!company.success || !intake.success || typeof parsed.archivedAt !== 'string') {
      return null;
    }
    const batches = Array.isArray(parsed.bundle?.batches) ? parsed.bundle.batches : [];
    return {
      bundle: { company: company.data, batches, intakeV2: intake.data },
      archivedAt: parsed.archivedAt,
    };
  } catch {
    return null;
  }
}

function writeArchive(hostId: string, entry: ArchivedVersion): void {
  try {
    localStorage.setItem(archiveKey(hostId), JSON.stringify(entry));
  } catch {
    /* ignore quota errors: the replacement still goes ahead */
  }
}

const describeArchive = (entry: ArchivedVersion | null): PreviousVersionInfo | null =>
  entry
    ? {
        companyName: entry.bundle.company.name,
        archivedAt: entry.archivedAt,
        confirmedDocs: confirmedDocCount(entry.bundle.intakeV2),
      }
    : null;

/** Nothing worth keeping when the owner has not answered or confirmed anything yet. */
const hasWorkToKeep = (bundle: PersistedAopBundle): boolean =>
  bundle.intakeV2.isUserSaved ||
  bundle.intakeV2.stage === 'studio' ||
  bundle.intakeV2.stage === 'returning' ||
  confirmedDocCount(bundle.intakeV2) > 0 ||
  bundle.intakeV2.answersLog.length > 0;

function formatWorkbookHttpError(
  status: number,
  code: string | undefined,
  message: string | undefined,
  fallback: string,
): string {
  if (status === 429 || code === RATE_LIMITED_CODE || code === 'ANON_RATE_LIMITED') {
    return 'Anh/chị đang tải quá nhiều lượt trong giờ này. Đợi vài phút rồi thử lại, hoặc lưu sang CSV để đọc ngay trên máy.';
  }
  if (
    status === 413 ||
    code === 'CEO_ZIP_TOO_LARGE' ||
    code === 'CEO_ZIP_TOO_MANY_ENTRIES' ||
    code === 'CEO_FILE_TOO_LARGE'
  ) {
    return 'Tệp Excel quá lớn hoặc chứa quá nhiều dữ liệu nén. Anh/chị tách bớt bảng hoặc xuất lại thành CSV rồi tải lên nhé.';
  }
  return message ?? fallback;
}

async function syncServerModel(hostId: string, payload: PersistedAopBundle): Promise<boolean> {
  if (typeof fetch !== 'function') {
    return true;
  }
  try {
    const { updatedAtMs: _local, ...body } = payload;
    const res = await request.authenticatedFetch(
      `/api/ceo/companies/${encodeURIComponent(hostId)}/aop`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      },
    );
    return res.ok;
  } catch {
    /* offline or test mode keeps local state authoritative */
    return false;
  }
}

export function AopGraphProvider({
  hostCompany,
  onEnsureHostCompany,
  onSyncHostCompany,
  children,
}: {
  hostCompany: CeoCompany;
  onEnsureHostCompany?: (input: CeoCompanyInput) => Promise<CeoCompany | null>;
  onSyncHostCompany?: (
    companyId: string,
    patch: CeoCompanyPatch,
  ) => Promise<CeoCompany | null> | void;
  children: ReactNode;
}) {
  const [bundle, setBundle] = useState<PersistedAopBundle>(() => loadStoredBundle(hostCompany));
  const [samplePreview, setSamplePreview] = useState<PersistedAopBundle | null>(null);
  const samplePreviewRef = useRef<PersistedAopBundle | null>(null);
  samplePreviewRef.current = samplePreview;
  const [scenarioId, setScenarioIdState] = useState<ScenarioId>(
    () => bundle.intakeV2.scenarioId ?? 'base',
  );
  const [lens, setLens] = useState<WorkspaceLens>('decision');
  const [activeSheet, setActiveSheet] = useState<AopSheetIndex>(1);
  const [lastDelta, setLastDelta] = useState<aop.GraphDelta | null>(null);
  const [inspectedNodeId, setInspectedNodeId] = useState<string | null>(null);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [forcedIntakeQuestionKey, setForcedIntakeQuestionKey] = useState<aop.FactKey | null>(null);
  const tabularRowsRef = useRef<aop.TabularAopRow[] | null>(extractTabularRows(bundle.batches));
  const hostIdRef = useRef(hostCompany.id);
  const hostRef = useRef(hostCompany);
  const justCreatedHostIdRef = useRef<string | null>(null);
  const creatingHostPromiseRef = useRef<Promise<string | null> | null>(null);
  const lastSyncedCompanyJsonRef = useRef<string>('');
  const inFlightSyncJsonRef = useRef<string>('');
  const onEnsureHostRef = useRef(onEnsureHostCompany);
  onEnsureHostRef.current = onEnsureHostCompany;
  const onSyncHostRef = useRef(onSyncHostCompany);
  onSyncHostRef.current = onSyncHostCompany;
  const bundleRef = useRef(bundle);
  bundleRef.current = bundle;
  /** Counts local changes so a server answer that began before one of them is never applied. */
  const mutationSeqRef = useRef(0);
  const [previousVersion, setPreviousVersion] = useState<PreviousVersionInfo | null>(() =>
    describeArchive(readArchive(hostCompany.id)),
  );
  const [websiteRead, setWebsiteReadState] = useState<WebsiteRead | null>(() =>
    loadWebsiteRead(hostCompany.id),
  );
  const [aiThinking, setAiThinking] = useState<{ id: number; artifactId: aop.ArtifactId } | null>(
    null,
  );
  const localize = useLocalize();
  const [aiUndo, setAiUndo] = useState<{ turnIdx: number; merge: AiMerge } | null>(null);
  const [aiSeedNotice, setAiSeedNotice] = useState<TranslationKeys | null>(null);
  const [syncFailed, setSyncFailed] = useState(false);
  const syncFailedRef = useRef(false);
  const mountedRef = useRef(true);
  /** Bumped whenever the company in progress is replaced, so a late model answer is dropped. */
  const aiEpochRef = useRef(0);
  const aiAskSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const syncAndTrack = useCallback((hostId: string, payload: PersistedAopBundle) => {
    void syncServerModel(hostId, payload).then((ok) => {
      const nextFailed = !ok;
      if (
        mountedRef.current &&
        hostIdRef.current === hostId &&
        syncFailedRef.current !== nextFailed
      ) {
        syncFailedRef.current = nextFailed;
        setSyncFailed(nextFailed);
      }
    });
  }, []);

  useEffect(() => {
    if (!syncFailed || typeof window === 'undefined') {
      return undefined;
    }
    const retry = () => {
      const id = hostIdRef.current;
      if (aop.isZeroCompanyDraftId(id) || samplePreviewRef.current !== null) {
        return;
      }
      syncAndTrack(id, bundleRef.current);
    };
    window.addEventListener('online', retry);
    return () => {
      window.removeEventListener('online', retry);
    };
  }, [syncFailed, syncAndTrack]);

  useEffect(() => {
    if (hostIdRef.current !== hostCompany.id) {
      hostIdRef.current = hostCompany.id;
      hostRef.current = hostCompany;
      lastSyncedCompanyJsonRef.current = '';
      inFlightSyncJsonRef.current = '';
      samplePreviewRef.current = null;
      setSamplePreview(null);
      const nextLoaded = loadStoredBundle(hostCompany);
      bundleRef.current = nextLoaded;
      tabularRowsRef.current = extractTabularRows(nextLoaded.batches);
      setPreviousVersion(describeArchive(readArchive(hostCompany.id)));
      setBundle(nextLoaded);
      setScenarioIdState(nextLoaded.intakeV2.scenarioId ?? 'base');
      setLastDelta(null);
      setInspectedNodeId(null);
      setForcedIntakeQuestionKey(null);
      aiEpochRef.current += 1;
      setWebsiteReadState(loadWebsiteRead(hostCompany.id));
      setAiThinking(null);
      setAiUndo(null);
      setAiSeedNotice(null);
      syncFailedRef.current = false;
      setSyncFailed(false);
      return;
    }
    const prevHost = hostRef.current;
    if (hostCompany !== prevHost) {
      hostRef.current = hostCompany;
      if (aop.isZeroCompanyDraftId(hostCompany.id) || samplePreviewRef.current !== null) {
        return;
      }
      const cur = bundleRef.current;
      let changed = false;
      let nextCo = cur.company;
      let nextProfile = cur.intakeV2.profile;
      let nextFacts = cur.intakeV2.facts;
      const settingsSource = 'Cập nhật từ cài đặt';

      if (hostCompany.name !== prevHost.name && hostCompany.name.trim()) {
        const clean = hostCompany.name.trim();
        nextCo = { ...nextCo, name: clean };
        nextProfile = { ...nextProfile, name: clean };
        nextFacts = {
          ...nextFacts,
          name: { ...nextFacts.name, value: clean, source: settingsSource },
        };
        changed = true;
      }
      if (
        hostCompany.customIndustry !== prevHost.customIndustry &&
        (hostCompany.customIndustry ?? '').trim()
      ) {
        nextProfile = { ...nextProfile, industry: (hostCompany.customIndustry ?? '').trim() };
        changed = true;
      }
      if (hostCompany.website !== prevHost.website) {
        const cleanSite = (hostCompany.website ?? '').trim();
        nextProfile = { ...nextProfile, sourceInput: cleanSite };
        changed = true;
      }
      if (hostCompany.region !== prevHost.region && hostCompany.region.trim()) {
        nextProfile = { ...nextProfile, location: hostCompany.region.trim() };
        changed = true;
      }
      if (hostCompany.headcount !== prevHost.headcount && hostCompany.headcount > 0) {
        nextFacts = {
          ...nextFacts,
          staff: { ...nextFacts.staff, value: hostCompany.headcount, source: settingsSource },
        };
        changed = true;
      }
      if (
        hostCompany.revenueLastYear !== prevHost.revenueLastYear &&
        hostCompany.revenueLastYear > 0
      ) {
        nextFacts = {
          ...nextFacts,
          revenue: {
            ...nextFacts.revenue,
            value: Math.round((hostCompany.revenueLastYear / 1e9) * 100) / 100,
            source: settingsSource,
          },
        };
        changed = true;
      }
      if (hostCompany.cashOnHand !== prevHost.cashOnHand && hostCompany.cashOnHand > 0) {
        nextFacts = {
          ...nextFacts,
          cash: {
            ...nextFacts.cash,
            value: Math.round((hostCompany.cashOnHand / 1e9) * 100) / 100,
            source: settingsSource,
          },
        };
        changed = true;
      }
      if (
        hostCompany.monthlyFixedCost !== prevHost.monthlyFixedCost &&
        hostCompany.monthlyFixedCost > 0
      ) {
        nextFacts = {
          ...nextFacts,
          fixedCost: {
            ...nextFacts.fixedCost,
            value: Math.round((hostCompany.monthlyFixedCost / 1e9) * 100) / 100,
            source: settingsSource,
          },
        };
        changed = true;
      }
      if (changed) {
        const nextBundle: PersistedAopBundle = {
          ...cur,
          company: nextCo,
          intakeV2: {
            ...cur.intakeV2,
            profile: nextProfile,
            facts: nextFacts,
          },
          updatedAtMs: Date.now(),
        };
        mutationSeqRef.current += 1;
        bundleRef.current = nextBundle;
        setBundle(nextBundle);
        saveStoredBundle(hostCompany.id, nextBundle);
        syncAndTrack(hostCompany.id, nextBundle);
      }
    }
  }, [hostCompany, syncAndTrack]);

  useEffect(() => {
    let active = true;
    if (typeof fetch !== 'function' || aop.isZeroCompanyDraftId(hostCompany.id)) {
      return undefined;
    }
    if (justCreatedHostIdRef.current === hostCompany.id) {
      justCreatedHostIdRef.current = null;
      return undefined;
    }
    const seqAtStart = mutationSeqRef.current;
    request
      .authenticatedFetch(`/api/ceo/companies/${encodeURIComponent(hostCompany.id)}/aop`, {
        method: 'GET',
        credentials: 'include',
      })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            company?: unknown;
            batches?: StoredBatch[];
            intakeV2?: unknown;
            updatedAt?: unknown;
          } | null,
        ) => {
          if (!active || !data?.company) {
            return;
          }
          // Something changed here after this request left: that change is newer than the answer.
          if (mutationSeqRef.current !== seqAtStart) {
            return;
          }
          const checked = aop.Company.safeParse(data.company);
          if (!checked.success) {
            return;
          }
          const local = bundleRef.current;
          const localMs = local.updatedAtMs ?? 0;
          const serverMs = typeof data.updatedAt === 'string' ? Date.parse(data.updatedAt) || 0 : 0;
          const serverIntake = aop.IntakeV2SessionSchema.safeParse(data.intakeV2);
          // Local work the server has not seen yet (or has never stored) wins and is sent up.
          if (localMs > 0 && (localMs > serverMs || !serverIntake.success)) {
            syncAndTrack(hostCompany.id, local);
            return;
          }
          const nextIntake = serverIntake.success
            ? serverIntake.data
            : aop.createInitialIntakeV2State(checked.data);
          const nextBatches = Array.isArray(data.batches) ? data.batches : local.batches;
          const nextBundle: PersistedAopBundle = {
            company: checked.data,
            batches: nextBatches,
            intakeV2: nextIntake,
            ...(serverMs > 0 ? { updatedAtMs: serverMs } : {}),
          };
          bundleRef.current = nextBundle;
          tabularRowsRef.current = extractTabularRows(nextBatches);
          saveStoredBundle(hostCompany.id, nextBundle);
          setScenarioIdState(nextIntake.scenarioId);
          setBundle(nextBundle);
        },
      )
      .catch(() => {
        /* local state remains active when API is unreachable */
      });
    return () => {
      active = false;
    };
  }, [hostCompany.id, syncAndTrack]);

  const activeBundle = samplePreview ?? bundle;
  const company = activeBundle.company;
  const batches = activeBundle.batches;
  const intakeV2 = activeBundle.intakeV2;
  const adapter = useMemo(() => aop.adapterFor(company), [company]);

  const result = useMemo(() => aop.evaluateCompany(company, { scenarioId }), [company, scenarioId]);
  const baseResult = useMemo(() => aop.evaluateCompany(company, { scenarioId: 'base' }), [company]);
  const conservativeResult = useMemo(
    () => aop.evaluateCompany(company, { scenarioId: 'conservative' }),
    [company],
  );
  const stretchResult = useMemo(
    () => aop.evaluateCompany(company, { scenarioId: 'stretch' }),
    [company],
  );

  const scenarioResults = useMemo(
    () => ({
      conservative: conservativeResult,
      base: baseResult,
      stretch: stretchResult,
    }),
    [conservativeResult, baseResult, stretchResult],
  );

  const explanations = useMemo(
    () => aop.explain(result, scenarioId !== 'base' ? baseResult : undefined),
    [result, scenarioId, baseResult],
  );

  const impacts = useMemo(() => aop.riskImpacts(company, { scenarioId }), [company, scenarioId]);

  const exitSamplePreview = useCallback(() => {
    samplePreviewRef.current = null;
    setSamplePreview(null);
    setScenarioIdState(bundleRef.current.intakeV2.scenarioId);
    setLastDelta(null);
  }, []);

  const ensurePersistedHostId = useCallback(
    async (seedInput: CeoCompanyInput): Promise<string | null> => {
      if (!aop.isZeroCompanyDraftId(hostIdRef.current)) {
        return hostIdRef.current;
      }
      const createFn = onEnsureHostRef.current;
      if (!createFn) {
        return hostIdRef.current;
      }
      if (creatingHostPromiseRef.current) {
        return creatingHostPromiseRef.current;
      }
      const pending = (async () => {
        try {
          const withIdem: CeoCompanyInput = {
            ...seedInput,
            idempotencyKey: seedInput.idempotencyKey ?? readOrCreateZeroCompanyIdempotencyKey(),
          };
          const created = await createFn(withIdem);
          if (!created || aop.isZeroCompanyDraftId(created.id)) {
            return null;
          }
          try {
            localStorage.removeItem(storageKey(aop.ZERO_COMPANY_DRAFT_ID));
            localStorage.removeItem(ZERO_CREATE_IDEM_KEY);
          } catch {
            /* ignore */
          }
          hostIdRef.current = created.id;
          hostRef.current = created;
          justCreatedHostIdRef.current = created.id;
          lastSyncedCompanyJsonRef.current = '';
          inFlightSyncJsonRef.current = '';
          return created.id;
        } catch {
          return null;
        } finally {
          creatingHostPromiseRef.current = null;
        }
      })();
      creatingHostPromiseRef.current = pending;
      return pending;
    },
    [],
  );

  const syncHostCompanyFields = useCallback(
    (targetHostId: string, nextIntake: aop.IntakeV2SessionState) => {
      if (aop.isStatelessPreviewOrDraftId(targetHostId) || samplePreviewRef.current !== null) {
        return;
      }
      const syncFn = onSyncHostRef.current;
      if (!syncFn) {
        return;
      }
      const currentHost = hostRef.current;
      if (isDemoHost(currentHost) && !aop.isZeroCompanyDraftId(currentHost.id)) {
        return;
      }
      const patch = buildKnownCeoCompanyPatchFromIntake(
        nextIntake.profile,
        nextIntake.facts,
        nextIntake.monthCash,
        currentHost,
        nextIntake.ownerProfileFields,
      );
      if (Object.keys(patch).length === 0) {
        return;
      }
      const patchKey = `${targetHostId}:${JSON.stringify(patch)}`;
      if (
        patchKey === lastSyncedCompanyJsonRef.current ||
        patchKey === inFlightSyncJsonRef.current
      ) {
        return;
      }
      inFlightSyncJsonRef.current = patchKey;
      void Promise.resolve(syncFn(targetHostId, patch))
        .then((updated) => {
          if (inFlightSyncJsonRef.current === patchKey) {
            inFlightSyncJsonRef.current = '';
          }
          if (updated) {
            lastSyncedCompanyJsonRef.current = patchKey;
            hostRef.current = updated;
          }
        })
        .catch(() => {
          if (inFlightSyncJsonRef.current === patchKey) {
            inFlightSyncJsonRef.current = '';
          }
        });
    },
    [],
  );

  const persistAll = useCallback(
    (
      nextCompany: CompanyT,
      nextBatches: DataBatchRecord[],
      nextIntake: aop.IntakeV2SessionState,
      nextScenario: ScenarioId = nextIntake.scenarioId,
      suppressDelta = false,
      overrideHostId?: string,
    ) => {
      if (suppressDelta) {
        setLastDelta(null);
      } else {
        const before = aop.evaluateCompany(company, { scenarioId });
        const after = aop.evaluateCompany(nextCompany, { scenarioId: nextScenario });
        const delta = aop.diffResults(before, after);
        if (delta.changed.length > 0 || delta.flips.length > 0) {
          setLastDelta(delta);
        }
      }
      const preparedIntake: aop.IntakeV2SessionState = {
        ...nextIntake,
        studioTurns: stampTurns(nextIntake.studioTurns, planBasis(nextCompany, nextScenario)),
        scenarioId: nextScenario,
        savedAt: todayVN(),
      };
      const nowMs = Date.now();
      // While previewing the isolated 11/11 sample, keep every interaction strictly in memory.
      if (samplePreviewRef.current !== null) {
        const previewBundle: PersistedAopBundle = {
          company: nextCompany,
          batches: withTabularRows(nextBatches, tabularRowsRef.current, nowMs),
          intakeV2: { ...preparedIntake, isUserSaved: false },
          updatedAtMs: nowMs,
        };
        samplePreviewRef.current = previewBundle;
        setSamplePreview(previewBundle);
        if (nextScenario !== scenarioId) {
          setScenarioIdState(nextScenario);
        }
        return;
      }
      // Earlier signed baselines survive a rebuild of the company from the answers.
      const baseCo = bundleRef.current.company;
      const keepsBaseline =
        nextCompany.signedAopSnapshot?.signedAt === baseCo.signedAopSnapshot?.signedAt;
      const carriedCompany: CompanyT =
        keepsBaseline &&
        (nextCompany.signedAopHistory ?? []).length === 0 &&
        (baseCo.signedAopHistory ?? []).length > 0
          ? { ...nextCompany, signedAopHistory: baseCo.signedAopHistory }
          : nextCompany;
      const targetHostId = overrideHostId ?? hostIdRef.current;
      const finalCompany =
        !aop.isZeroCompanyDraftId(targetHostId) && carriedCompany.id !== targetHostId
          ? { ...carriedCompany, id: targetHostId }
          : carriedCompany;
      const nextBundle: PersistedAopBundle = {
        company: finalCompany,
        batches: withTabularRows(nextBatches, tabularRowsRef.current, nowMs),
        intakeV2: preparedIntake,
        updatedAtMs: nowMs,
      };
      mutationSeqRef.current += 1;
      bundleRef.current = nextBundle;
      setBundle(nextBundle);
      if (nextScenario !== scenarioId) {
        setScenarioIdState(nextScenario);
      }
      if (!aop.isZeroCompanyDraftId(targetHostId)) {
        saveStoredBundle(targetHostId, nextBundle);
        syncAndTrack(targetHostId, nextBundle);
        syncHostCompanyFields(targetHostId, preparedIntake);
      }
    },
    [company, scenarioId, syncAndTrack, syncHostCompanyFields],
  );

  /** The latest persist and scenario, for model answers that land after later renders. */
  const persistRef = useRef(persistAll);
  persistRef.current = persistAll;

  const setWebsiteRead = useCallback((read: WebsiteRead | null, targetId?: string) => {
    setWebsiteReadState(read);
    const id = targetId ?? hostIdRef.current;
    if (!aop.isZeroCompanyDraftId(id)) {
      saveWebsiteRead(id, read);
    }
  }, []);

  /** A new company or a restart: answers still on their way belong to the old one. */
  const forgetPendingAi = useCallback(() => {
    aiEpochRef.current += 1;
    setAiThinking(null);
    setAiUndo(null);
    clearChatMemory(hostCompany.id);
  }, [hostCompany.id]);

  /**
   * The AI service is paused: the rule reading already stands, and the chat says so with the one
   * notice, once until a call goes through again.
   */
  const sayPause = useCallback(
    (artifactId: aop.ArtifactId) => {
      if (!notePause(hostCompany.id)) {
        return;
      }
      const latest = bundleRef.current;
      const intake = latest.intakeV2;
      persistRef.current(
        latest.company,
        latest.batches,
        {
          ...intake,
          studioTurns: [
            ...intake.studioTurns,
            { role: 'advisor', artifactId, text: aop.AI_QUOTA_NOTICE },
          ],
        },
        intake.scenarioId,
        true,
      );
    },
    [hostCompany.id],
  );

  /**
   * Asks the model what a typed line says, after the rules already applied what they read. When
   * the rules answered the line with their own reply (`turn`), that reading is provisional: the
   * model's reading replaces it field by field and the reply becomes one line naming what really
   * changed, with one undo back to before the line. Otherwise only fields the model quotes and
   * reads differently are added, with one "Đã hiểu thêm" line. When the two agree nothing is posted.
   */
  const understandInBackground = useCallback(
    (
      text: string,
      pre: Pick<aop.IntakeV2SessionState, 'profile' | 'facts' | 'ownerProfileFields'>,
      artifactId: aop.ArtifactId,
      lastQuestion?: string,
      turn?: { rules: AiState; replyIdx: number; replyText: string },
      onQuestion?: () => void,
    ) => {
      const cleanText = text.trim();
      const targetHostId = hostIdRef.current;
      if (
        !canReachServer() ||
        !cleanText ||
        aop.isZeroCompanyDraftId(targetHostId) ||
        samplePreviewRef.current !== null
      ) {
        return;
      }
      const epoch = aiEpochRef.current;
      const body: aop.AiUnderstandRequest = {
        text: cleanText.slice(0, 2000),
        profile: pre.profile,
        facts: pre.facts,
        ...(lastQuestion ? { lastQuestion: { text: lastQuestion.trim().slice(0, 400) } } : {}),
      };
      void postAi<unknown>(aiUrl(targetHostId, 'understand'), body, UNDERSTAND_TIMEOUT_MS, {
        onSeedUnavailable: () => {
          if (epoch === aiEpochRef.current) {
            setAiSeedNotice(SEED_UNAVAILABLE_INTAKE_KEY);
          }
        },
      }).then((raw) => {
        if (raw && epoch === aiEpochRef.current) {
          setAiSeedNotice(null);
        }
        const understood = readUnderstanding(raw);
        if (!understood || epoch !== aiEpochRef.current) {
          return;
        }
        if (understood.code === aop.AI_QUOTA_CODE) {
          sayPause(artifactId);
          return;
        }
        if (understood.source !== 'ai') {
          return;
        }
        noteResume(hostCompany.id);
        if (understood.intent === 'question') {
          onQuestion?.();
          return;
        }
        const latest = bundleRef.current;
        const intake = latest.intakeV2;
        let merge: AiMerge;
        let turns: aop.StudioChatTurn[];
        let turnIdx: number;
        if (turn) {
          const reading = reconcileRulesTurn({
            pre,
            rules: turn.rules,
            latest: intake,
            understood,
          });
          if (!reading) {
            return;
          }
          merge = reading.merge;
          const reply = intake.studioTurns[turn.replyIdx];
          if (reply?.role === 'advisor' && reply.text === turn.replyText) {
            turnIdx = turn.replyIdx;
            // The reply is rewritten on the new numbers, so it takes their basis afresh.
            turns = intake.studioTurns.map((t, i) => {
              if (i !== turnIdx) {
                return t;
              }
              const { basis: _basis, ...rest } = t;
              return { ...rest, text: reading.line };
            });
          } else {
            turns = [...intake.studioTurns, { role: 'advisor', artifactId, text: reading.line }];
            turnIdx = turns.length - 1;
          }
        } else {
          merge = mergeAiUpdates(intake, understood);
          if (merge.phrases.length === 0) {
            return;
          }
          turns = [
            ...intake.studioTurns,
            { role: 'advisor', artifactId, text: aiUnderstoodLine(merge.phrases) },
          ];
          turnIdx = turns.length - 1;
        }
        const nextCompany = aop.buildCompanyFromIntakeFacts(
          merge.profile,
          merge.facts,
          tabularRowsRef.current,
          (arch, nm) => ({ ...buildStarterForArchetype(arch, nm), id: latest.company.id }),
          latest.company,
        );
        persistRef.current(
          nextCompany,
          latest.batches,
          {
            ...intake,
            profile: merge.profile,
            facts: merge.facts,
            ownerProfileFields: merge.ownerProfileFields,
            studioTurns: turns,
          },
          intake.scenarioId,
          true,
        );
        if (merge.phrases.length > 0) {
          setAiUndo({ turnIdx, merge });
        }
      });
    },
    [hostCompany.id, sayPause],
  );

  /**
   * Sends a typed question to the free chat (AI-CONTRACT §3b) and follows its steps live. With
   * `replaceIdx` the rule answer already shown at that turn is replaced by the model's answer (any
   * answer with `replaceAlways`, else only one the model wrote); without it a new turn lands. When the
   * server says it could not answer, a new turn says so; when it cannot be reached the rule answer
   * (`fallbackText`) stays or lands instead.
   */
  const chatInBackground = useCallback(
    (input: {
      question: string;
      artifactId: aop.ArtifactId;
      history: aop.AiChatTurn[];
      fallbackText?: string;
      replaceIdx?: number;
      replaceAlways?: boolean;
    }) => {
      const companyId = hostIdRef.current;
      if (aop.isZeroCompanyDraftId(companyId) || samplePreviewRef.current !== null) {
        return;
      }
      const epoch = aiEpochRef.current;
      const askId = (aiAskSeqRef.current += 1);
      const waiting = input.replaceIdx === undefined;
      if (waiting) {
        setAiThinking({ id: askId, artifactId: input.artifactId });
      }
      const facts = readChatMemory(companyId).facts;
      const body: aop.AiChatRequest = {
        question: input.question.slice(0, 1000),
        stream: true,
        ...chatTarget(companyId, bundleRef.current.intakeV2.profile),
        ...(input.history.length > 0 ? { history: input.history } : {}),
        ...(facts.length > 0 ? { facts } : {}),
      };
      const steps: aop.AiChatStep[] = [];
      let done: aop.AiChatDone | null = null;
      let refused = false;
      let refusedCode: string | undefined;
      setChatLive(companyId, { id: askId, artifactId: input.artifactId, steps });
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), CHAT_TIMEOUT_MS);
      const current = () => epoch === aiEpochRef.current;

      const finish = () => {
        clearTimeout(timer);
        endChatLive(companyId, askId);
        if (waiting) {
          setAiThinking((cur) => (cur?.id === askId ? null : cur));
        }
        if (!current()) {
          return;
        }
        if (done) {
          setAiSeedNotice(null);
        }
        // The pause is said in this answer, so a rule reading right after does not say it again; a
        // question asked after the notice is answered with the short line only.
        let firstPause = false;
        if (refusedCode === aop.AI_QUOTA_CODE || done?.code === aop.AI_QUOTA_CODE) {
          firstPause = notePause(companyId);
        } else if (done?.source === 'ai') {
          noteResume(companyId);
        }
        const latest = bundleRef.current;
        const turns = latest.intakeV2.studioTurns;
        const answer = done?.answer ?? '';
        let nextTurns = turns;
        let idx: number | null = null;
        if (!waiting) {
          const at = input.replaceIdx as number;
          const shown = turns[at];
          const replace = done && (done.source === 'ai' || input.replaceAlways === true);
          if (replace && shown && shown.text === input.fallbackText) {
            nextTurns = turns.map((t, i) => (i === at ? { ...t, text: answer } : t));
            idx = at;
          }
        } else {
          let text = input.fallbackText;
          if (done) {
            text = answer;
          } else if (refused) {
            text = chatFailureText(refusedCode, firstPause);
          }
          nextTurns = [
            ...turns,
            { role: 'advisor', artifactId: input.artifactId, text: text ?? chatFailureText() },
          ];
          idx = done ? nextTurns.length - 1 : null;
        }
        if (nextTurns !== turns) {
          persistRef.current(
            latest.company,
            latest.batches,
            { ...latest.intakeV2, studioTurns: nextTurns },
            latest.intakeV2.scenarioId,
            true,
          );
        }
        if (!done) {
          return;
        }
        addChatFacts(companyId, done.ownerFacts);
        if (idx !== null) {
          saveChatExtra(companyId, {
            idx,
            answer,
            question: input.question,
            artifactId: input.artifactId,
            route: done.route,
            steps: [...steps],
            citations: done.citations,
            computed: done.computed,
            asks: done.asks,
            answered: [],
          });
        }
      };

      void streamChat(
        companyId,
        body,
        (event) => {
          if (!current() || done || refused) {
            return;
          }
          if (event.type === 'step') {
            const { type: _type, ...step } = event;
            steps.push(step);
            setChatLive(companyId, { id: askId, artifactId: input.artifactId, steps: [...steps] });
          } else if (event.type === 'done') {
            const { type: _type, ...answer } = event;
            done = answer;
          } else {
            refused = true;
            refusedCode = event.code;
          }
        },
        ctrl.signal,
      )
        .catch((err) => {
          if (
            err instanceof ChatHttpError &&
            err.status === 503 &&
            err.code === SEED_UNAVAILABLE_CODE
          ) {
            refused = true;
            refusedCode = SEED_UNAVAILABLE_CODE;
            if (current()) {
              setAiSeedNotice(SEED_UNAVAILABLE_INTAKE_KEY);
            }
          } else if (err instanceof ChatHttpError && err.status === 429) {
            refused = true;
            refusedCode = err.code ?? RATE_LIMITED_CODE;
          }
        })
        .finally(finish);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- existing deps, kept as they were; see later list
    [hostCompany.id],
  );

  /**
   * The owner gives a number the last answer asked for: it goes in as their turn, and the question
   * that asked for it is sent again with that turn in the history.
   */
  const answerChatAsk = useCallback(
    (idx: number, ask: number, value: string) => {
      const companyId = hostCompany.id;
      const extra = readChatMemory(companyId).turns.find((t) => t.idx === idx);
      const latest = bundleRef.current;
      const turns = latest.intakeV2.studioTurns;
      if (!extra || !value.trim() || turns[idx]?.text !== extra.answer) {
        return;
      }
      markAskAnswered(companyId, idx, ask);
      const nextTurns: aop.StudioChatTurn[] = [
        ...turns,
        { role: 'user', artifactId: extra.artifactId, text: askAnswerText(extra.asks, ask, value) },
      ];
      persistRef.current(
        latest.company,
        latest.batches,
        { ...latest.intakeV2, studioTurns: nextTurns },
        latest.intakeV2.scenarioId,
        true,
      );
      if (!canReachServer()) {
        return;
      }
      chatInBackground({
        question: extra.question,
        artifactId: extra.artifactId,
        history: chatHistory(nextTurns, extra.artifactId),
      });
    },
    [hostCompany.id, chatInBackground],
  );

  const undoAiUnderstanding = useCallback(() => {
    const note = aiUndo;
    if (!note) {
      return;
    }
    setAiUndo(null);
    const latest = bundleRef.current;
    const intake = latest.intakeV2;
    const back = undoAiMerge(intake, note.merge);
    const turns = intake.studioTurns.map((t, i) => {
      if (i !== note.turnIdx) {
        return t;
      }
      const { basis: _basis, ...rest } = t;
      return { ...rest, text: `Đã hoàn tác, giữ như trước: bỏ ${note.merge.phrases.join(', ')}.` };
    });
    const nextCompany = aop.buildCompanyFromIntakeFacts(
      back.profile,
      back.facts,
      tabularRowsRef.current,
      (arch, nm) => ({ ...buildStarterForArchetype(arch, nm), id: latest.company.id }),
      latest.company,
    );
    persistRef.current(
      nextCompany,
      latest.batches,
      {
        ...intake,
        profile: back.profile,
        facts: back.facts,
        ownerProfileFields: back.ownerProfileFields,
        studioTurns: turns,
      },
      intake.scenarioId,
      true,
    );
  }, [aiUndo]);

  const commitNext = useCallback(
    (
      nextCompany: CompanyT,
      nextBatches: DataBatchRecord[],
      nextScenario: ScenarioId = scenarioId,
    ) => {
      persistAll(nextCompany, nextBatches, intakeV2, nextScenario);
    },
    [persistAll, intakeV2, scenarioId],
  );

  const setScenarioId = useCallback(
    (nextId: ScenarioId) => {
      if (nextId === scenarioId) {
        return;
      }
      let nextCompany = company;
      if (nextId === 'custom' && !company.scenarios.some((s) => s.id === 'custom')) {
        nextCompany = {
          ...company,
          scenarios: [...company.scenarios, { id: 'custom', label: 'Của tôi', overrides: {} }],
        };
      }
      persistAll(nextCompany, batches, { ...intakeV2, scenarioId: nextId }, nextId);
    },
    [company, batches, scenarioId, intakeV2, persistAll],
  );

  const updateAssumption = useCallback(
    (nodeId: string, rawValue: number) => {
      const target = company.assumptions.find((a) => a.id === nodeId);
      if (!target || !Number.isFinite(rawValue)) {
        return;
      }
      const clamped = Math.min(target.max, Math.max(target.min, rawValue));
      const nextAssumptions = company.assumptions.map((a) =>
        a.id === nodeId ? { ...a, value: clamped, source: 'ceo' as const } : a,
      );
      const nextScenarios = company.scenarios.map((s) => {
        if (s.id !== scenarioId || s.id === 'base') {
          return s;
        }
        if (Object.prototype.hasOwnProperty.call(s.overrides, nodeId)) {
          return { ...s, overrides: { ...s.overrides, [nodeId]: clamped } };
        }
        return s;
      });
      commitNext({ ...company, assumptions: nextAssumptions, scenarios: nextScenarios }, batches);
    },
    [company, scenarioId, batches, commitNext],
  );

  const setExpandMonth = useCallback(
    (optionId: string, month: number) => {
      const nodeId = aop.expandId(optionId);
      updateAssumption(nodeId, Math.max(0, Math.min(12, Math.round(month))));
    },
    [updateAssumption],
  );

  const updateThresholdLimit = useCallback(
    (thresholdId: string, nextLimit: number) => {
      if (!Number.isFinite(nextLimit)) {
        return;
      }
      const nextThresholds = company.thresholds.map((thr) =>
        thr.id === thresholdId ? aop.withThresholdLimit(thr, nextLimit) : thr,
      );
      // A limit the owner types is theirs from now on, no longer the industry's suggestion.
      persistAll({ ...company, thresholds: nextThresholds }, batches, {
        ...intakeV2,
        ownerThresholdIds: withOwnerThresholds(intakeV2.ownerThresholdIds, [thresholdId]),
      });
    },
    [company, batches, intakeV2, persistAll],
  );

  const toggleRiskOpp = useCallback(
    (riskId: string) => {
      const nextRisks = company.riskOpps.map((r) => (r.id === riskId ? { ...r, on: !r.on } : r));
      commitNext({ ...company, riskOpps: nextRisks }, batches);
    },
    [company, batches, commitNext],
  );

  const setNodeOverride = useCallback(
    (nodeId: string, value: number, reason?: string) => {
      if (
        !Number.isFinite(value) ||
        !result.has(nodeId) ||
        !aop.isEditableNodeId(company, nodeId)
      ) {
        return;
      }
      const filtered = company.memory.overrides.filter((o) => o.nodeId !== nodeId);
      const entry = {
        nodeId,
        value,
        by: 'CEO',
        at: new Date().toISOString(),
        ...(reason?.trim() ? { reason: reason.trim() } : {}),
      };
      commitNext(
        {
          ...company,
          memory: { ...company.memory, overrides: [...filtered, entry] },
        },
        batches,
      );
    },
    [company, result, batches, commitNext],
  );

  const clearNodeOverride = useCallback(
    (nodeId: string) => {
      const nextOverrides = company.memory.overrides.filter((o) => o.nodeId !== nodeId);
      commitNext(
        {
          ...company,
          memory: { ...company.memory, overrides: nextOverrides },
        },
        batches,
      );
    },
    [company, batches, commitNext],
  );

  const addTask = useCallback(
    (input: { title: string; assignee: string; due: string; fromNode?: string }) => {
      const cleanTitle = input.title.trim();
      const validDue = aop.parseValidDateVN(input.due || company.asOf);
      if (!cleanTitle || !validDue) {
        return;
      }
      const nextTask = {
        id: `tsk_${Date.now().toString(36)}`,
        title: cleanTitle,
        assignee: input.assignee.trim() || adapter.departments[0],
        due: validDue,
        ...(input.fromNode ? { fromNode: input.fromNode } : {}),
        status: 'open' as const,
      };
      const nextCompany: CompanyT = {
        ...company,
        memory: { ...company.memory, tasks: [nextTask, ...company.memory.tasks] },
      };
      persistAll(nextCompany, batches, intakeV2);
    },
    [company, adapter.departments, batches, intakeV2, persistAll],
  );

  const updateTaskDue = useCallback(
    (taskId: string, due: string): boolean => {
      const validDue = aop.parseValidDateVN(due);
      if (!validDue) {
        return false;
      }
      const nextTasks = company.memory.tasks.map((t) =>
        t.id === taskId ? { ...t, due: validDue } : t,
      );
      const nextCompany: CompanyT = {
        ...company,
        memory: { ...company.memory, tasks: nextTasks },
      };
      persistAll(nextCompany, batches, intakeV2);
      return true;
    },
    [company, batches, intakeV2, persistAll],
  );

  const cycleTaskStatus = useCallback(
    (taskId: string) => {
      const order: Array<'open' | 'accepted' | 'done'> = ['open', 'accepted', 'done'];
      const nextTasks = company.memory.tasks.map((t) => {
        if (t.id !== taskId) {
          return t;
        }
        const nextStatus = order[(order.indexOf(t.status) + 1) % order.length];
        return { ...t, status: nextStatus };
      });
      const nextCompany: CompanyT = {
        ...company,
        memory: { ...company.memory, tasks: nextTasks },
      };
      persistAll(nextCompany, batches, intakeV2);
    },
    [company, batches, intakeV2, persistAll],
  );

  const recordDecision = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) {
        return;
      }
      const nextDecision = {
        id: `dec_${Date.now().toString(36)}`,
        at: new Date().toISOString(),
        text: clean,
        snapshotHash: `${scenarioId}:${result.get('pl.revenue')}:${result.get('pl.net')}`,
      };
      const nextCompany: CompanyT = {
        ...company,
        memory: {
          ...company.memory,
          decisions: [nextDecision, ...company.memory.decisions],
        },
      };
      persistAll(nextCompany, batches, intakeV2);
    },
    [company, scenarioId, result, batches, intakeV2, persistAll],
  );

  const signAopBaseline = useCallback(
    (signedBy = 'CEO') => {
      const snapshot = {
        signedAt: new Date().toISOString(),
        signedBy,
        scenarioId,
        revenue: result.get('pl.revenue'),
        gross: result.get('pl.gross'),
        net: result.get('pl.net'),
        netAnnual: result.get('cash.netAnnual'),
        revenueByQuarter: [
          result.get('pl.revenue.q1'),
          result.get('pl.revenue.q2'),
          result.get('pl.revenue.q3'),
          result.get('pl.revenue.q4'),
        ],
        cashByMonth: aop.MONTHS.map((k) => result.get(aop.monthId('cash.balance', k))),
      };
      // The baseline being replaced moves to the history (newest first) instead of being lost.
      const earlier = company.signedAopHistory ?? [];
      const signedAopHistory = company.signedAopSnapshot
        ? [company.signedAopSnapshot, ...earlier].slice(0, 10)
        : earlier;
      const nextCompany: CompanyT = { ...company, signedAopSnapshot: snapshot, signedAopHistory };
      persistAll(nextCompany, batches, intakeV2);
    },
    [company, scenarioId, result, batches, intakeV2, persistAll],
  );

  /** Puts the baseline signed just before the current one back in force; false when there is none. */
  const undoAopBaseline = useCallback((): boolean => {
    const [previous, ...rest] = company.signedAopHistory ?? [];
    if (!previous) {
      return false;
    }
    persistAll(
      { ...company, signedAopSnapshot: previous, signedAopHistory: rest },
      batches,
      intakeV2,
    );
    return true;
  }, [company, batches, intakeV2, persistAll]);

  /** Keeps what is on screen so a replacement can be taken back (one level, this device). */
  const archiveCurrent = useCallback(() => {
    const targetId = hostIdRef.current;
    if (aop.isStatelessPreviewOrDraftId(targetId) || samplePreviewRef.current !== null) {
      return;
    }
    const current = bundleRef.current;
    if (!hasWorkToKeep(current)) {
      return;
    }
    const entry: ArchivedVersion = { bundle: current, archivedAt: new Date().toISOString() };
    writeArchive(targetId, entry);
    setPreviousVersion(describeArchive(entry));
  }, []);

  const restorePreviousVersion = useCallback((): boolean => {
    const targetId = hostIdRef.current;
    if (aop.isStatelessPreviewOrDraftId(targetId) || samplePreviewRef.current !== null) {
      return false;
    }
    const entry = readArchive(targetId);
    if (!entry) {
      return false;
    }
    // What is on screen becomes the new "previous", so the swap can itself be undone.
    archiveCurrent();
    tabularRowsRef.current = extractTabularRows(entry.bundle.batches);
    setForcedIntakeQuestionKey(null);
    persistAll(
      entry.bundle.company,
      entry.bundle.batches,
      entry.bundle.intakeV2,
      entry.bundle.intakeV2.scenarioId,
      true,
    );
    return true;
  }, [archiveCurrent, persistAll]);

  const buildStudioEntryIntake = useCallback(
    (
      nextCompany: CompanyT,
      baseIntake: aop.IntakeV2SessionState,
      preserveArtifacts: boolean,
      sourceNote?: string,
    ): aop.IntakeV2SessionState => {
      if (preserveArtifacts) {
        return {
          ...baseIntake,
          stage: baseIntake.stage === 'returning' ? 'returning' : 'studio',
          isUserSaved: true,
          summaryConfirmed: true,
          studioTurns: sourceNote
            ? [
                ...baseIntake.studioTurns,
                {
                  role: 'advisor',
                  artifactId: baseIntake.activeArtifactId,
                  text: sourceNote,
                },
              ]
            : baseIntake.studioTurns,
        };
      }
      const nextArtifacts = aop.makeDefaultArtifactsMap();
      nextArtifacts.today = { status: 'questioning' };
      const firstPrompt = aop.getArtifactBuildPrompt('today', nextCompany);
      return {
        ...baseIntake,
        stage: 'studio',
        isUserSaved: true,
        summaryConfirmed: true,
        artifacts: nextArtifacts,
        activeArtifactId: 'today',
        studioTurns: [
          {
            role: 'advisor',
            artifactId: 'today',
            text: `Đã đủ 8/8 thông tin đầu vào của ${nextCompany.name}. Em sẽ dựng riêng từng tài liệu trong ${aop.TOTAL_ARTIFACTS} tài liệu để anh/chị rà và lưu vào thanh danh sách bên trái. Bắt đầu với tài liệu số 1: "Hôm nay". ${firstPrompt.question}`,
          },
        ],
      };
    },
    [],
  );

  const ingestEightNumbers = useCallback(
    (input: EightNumbersInput): Promise<{ ok: true } | { ok: false; error: string }> => {
      const inPreview = samplePreviewRef.current !== null;
      const sourceBundle = samplePreviewRef.current ?? bundleRef.current;
      const realCo = sourceBundle.company;
      const realIntake = sourceBundle.intakeV2;
      const realBatches = sourceBundle.batches;
      const batchId = `bat_${Date.now().toString(36)}`;
      const isSameActiveWorkspace =
        (realIntake.isUserSaved ||
          realIntake.stage === 'studio' ||
          realIntake.stage === 'returning' ||
          aop.countConfirmedArtifacts(realIntake.artifacts) > 0) &&
        realCo.name.trim().toLowerCase() === input.name.trim().toLowerCase() &&
        realCo.archetype === input.archetype;

      const nextCompany = applyEightNumbers(realCo, input, batchId, isSameActiveWorkspace);
      const batch: DataBatchRecord = {
        id: batchId,
        sourceName: 'Thông tin cơ bản',
        importedAt: new Date().toISOString(),
        rowCount: 8,
        kind: 'eight_numbers',
      };

      const meta = ARCHETYPE_LABELS[input.archetype];
      const vocab = aop.getAdapter(input.archetype).vocabulary;
      const wcLabel = meta.wcLabel.replace(/\s*\(đồng\)\s*/i, '').trim();
      const nextFacts: Record<aop.FactKey, aop.FactEntry> = {
        name: {
          label: 'Tên doanh nghiệp',
          value: nextCompany.name,
          unit: '',
          source: 'Từ biểu mẫu 8 số',
        },
        revenue: {
          label: 'Doanh thu năm trước',
          value: Math.round((input.revenueLastYear / 1e9) * 100) / 100,
          unit: 'tỷ',
          source: 'Từ biểu mẫu 8 số',
        },
        grossMargin: {
          label: 'Tỷ lệ lãi sau trừ giá vốn',
          value: Math.round(input.grossMarginRatio * 1000) / 10,
          unit: '%',
          source: 'Từ biểu mẫu 8 số',
        },
        fixedCost: {
          label: 'Chi phí cố định mỗi tháng',
          value: Math.round((input.monthlyFixedCost / 1e9) * 100) / 100,
          unit: 'tỷ/tháng',
          source: 'Từ biểu mẫu 8 số',
        },
        cash: {
          label: 'Tiền mặt hiện có trong két',
          value: Math.round((input.cashOnHand / 1e9) * 100) / 100,
          unit: 'tỷ',
          source: 'Từ biểu mẫu 8 số',
        },
        wc: {
          label: wcLabel,
          value: Math.round((input.workingCapitalBalance / 1e9) * 100) / 100,
          unit: 'tỷ',
          source: 'Từ biểu mẫu 8 số',
        },
        staff: {
          label: 'Tổng nhân sự hiện tại',
          value: input.headcount,
          unit: 'người',
          source: 'Từ biểu mẫu 8 số',
        },
        volume: {
          label: 'Sản lượng năm trước',
          value: input.annualVolume,
          unit: vocab.outputUnit,
          source: 'Từ biểu mẫu 8 số',
        },
      };

      const baseIntake: aop.IntakeV2SessionState = {
        ...realIntake,
        profile: {
          ...realIntake.profile,
          archetype: input.archetype,
          name: nextCompany.name,
          industry: meta.title,
          products: meta.subtitle,
          wcLabel,
          unitName: vocab.outputUnit,
        },
        facts: nextFacts,
      };
      const nextIntake = buildStudioEntryIntake(
        nextCompany,
        baseIntake,
        isSameActiveWorkspace,
        `Đã cập nhật 8 thông tin cơ bản của ${nextCompany.name} và giữ nguyên toàn bộ tài liệu đã xác nhận ở thanh bên trái.`,
      );
      if (inPreview || !aop.isZeroCompanyDraftId(hostIdRef.current)) {
        const resolvedId = inPreview ? aop.SAMPLE_PREVIEW_COMPANY_ID : hostIdRef.current;
        persistAll(
          { ...nextCompany, id: resolvedId },
          [batch, ...realBatches],
          nextIntake,
          'base',
          false,
          resolvedId,
        );
        return Promise.resolve({ ok: true });
      }
      return (async () => {
        const activeId = await ensurePersistedHostId(
          buildCeoCompanyInputFromIntake(nextIntake.profile, nextFacts),
        );
        if (!activeId || aop.isZeroCompanyDraftId(activeId)) {
          return {
            ok: false,
            error: localize('com_cos_err_create_company'),
          };
        }
        persistAll(
          { ...nextCompany, id: activeId },
          [batch, ...realBatches],
          nextIntake,
          'base',
          false,
          activeId,
        );
        return { ok: true };
      })();
    },
    [buildStudioEntryIntake, ensurePersistedHostId, localize, persistAll],
  );

  const ingestTabularText = useCallback(
    (
      sourceName: string,
      rawText: string,
    ): Promise<{ ok: true; rowCount: number } | { ok: false; error: string }> => {
      const parsed = parseDelimitedItems(rawText);
      if (!parsed.ok) {
        return Promise.resolve(parsed);
      }
      const inPreview = samplePreviewRef.current !== null;
      const sourceBundle = samplePreviewRef.current ?? bundleRef.current;
      const realCo = sourceBundle.company;
      const realIntake = sourceBundle.intakeV2;
      const realBatches = sourceBundle.batches;
      const batchId = `bat_${Date.now().toString(36)}`;
      const nextCompany = applyTabularRows(realCo, parsed.rows, batchId);
      const batch: DataBatchRecord = {
        id: batchId,
        sourceName: sourceName || 'Tệp bảng tính',
        importedAt: new Date().toISOString(),
        rowCount: parsed.rows.length,
        kind: 'tabular',
      };
      const hasProgress =
        realIntake.isUserSaved ||
        realIntake.stage === 'studio' ||
        realIntake.stage === 'returning' ||
        aop.countConfirmedArtifacts(realIntake.artifacts) > 0;
      const nextFacts = deriveFactsFromCompany(
        nextCompany,
        realIntake.facts,
        `Từ tệp ${sourceName || 'bảng tính'}`,
      );
      const nextIntake = buildStudioEntryIntake(
        nextCompany,
        { ...realIntake, facts: nextFacts },
        hasProgress,
        `Đã nạp ${parsed.rows.length} dòng dữ liệu từ "${sourceName || 'Tệp bảng tính'}" và cập nhật đồng bộ toàn bộ tài liệu (giữ nguyên các mục đã xác nhận).`,
      );
      if (inPreview || !aop.isZeroCompanyDraftId(hostIdRef.current)) {
        const resolvedId = inPreview ? aop.SAMPLE_PREVIEW_COMPANY_ID : hostIdRef.current;
        persistAll(
          { ...nextCompany, id: resolvedId },
          [batch, ...realBatches],
          nextIntake,
          nextIntake.scenarioId,
          false,
          resolvedId,
        );
        return Promise.resolve({ ok: true, rowCount: parsed.rows.length });
      }
      return (async () => {
        const activeId = await ensurePersistedHostId(
          buildCeoCompanyInputFromIntake(nextIntake.profile, nextFacts),
        );
        if (!activeId || aop.isZeroCompanyDraftId(activeId)) {
          return {
            ok: false,
            error: localize('com_cos_err_create_company'),
          };
        }
        persistAll(
          { ...nextCompany, id: activeId },
          [batch, ...realBatches],
          nextIntake,
          nextIntake.scenarioId,
          false,
          activeId,
        );
        return { ok: true, rowCount: parsed.rows.length };
      })();
    },
    [buildStudioEntryIntake, ensurePersistedHostId, localize, persistAll],
  );

  const ingestWorkbookBase64 = useCallback(
    async (
      sourceName: string,
      base64: string,
    ): Promise<{ ok: true; rowCount: number } | { ok: false; error: string }> => {
      if (typeof fetch !== 'function') {
        return { ok: false, error: localize('com_cos_err_xlsx_unsupported') };
      }
      try {
        if (samplePreviewRef.current !== null) {
          const previewBundle = samplePreviewRef.current;
          const res = await request.authenticatedFetch(
            `/api/ceo/companies/${encodeURIComponent(aop.SAMPLE_PREVIEW_COMPANY_ID)}/aop/ingest`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({
                kind: 'intake_xlsx',
                sourceName,
                base64,
                wcLabel: previewBundle.intakeV2.profile.wcLabel,
                unitName: previewBundle.intakeV2.profile.unitName,
              }),
            },
          );
          const data = (await res.json().catch(() => ({}))) as aop.ParsedIntakeSpreadsheetResult & {
            code?: string;
            message?: string;
          };
          if (!res.ok || !data.ok || !data.tabularRows) {
            const fallback =
              'error' in data && typeof data.error === 'string'
                ? data.error
                : localize('com_cos_err_xlsx_parse');
            return {
              ok: false,
              error: formatWorkbookHttpError(res.status, data.code, data.message, fallback),
            };
          }
          const batchId = `bat_${Date.now().toString(36)}`;
          const nextCompany = applyTabularRows(previewBundle.company, data.tabularRows, batchId);
          const batch: DataBatchRecord = {
            id: batchId,
            sourceName,
            importedAt: new Date().toISOString(),
            rowCount: data.tabularRows.length,
            kind: 'tabular',
          };
          const nextFacts = deriveFactsFromCompany(
            nextCompany,
            previewBundle.intakeV2.facts,
            `Từ tệp ${sourceName}`,
          );
          const nextIntake = buildStudioEntryIntake(
            nextCompany,
            { ...previewBundle.intakeV2, facts: nextFacts },
            true,
            `Đã nạp tệp Excel "${sourceName}" vào phiên mẫu minh họa (không ghi vào hồ sơ thật).`,
          );
          tabularRowsRef.current = data.tabularRows;
          persistAll(
            { ...nextCompany, id: aop.SAMPLE_PREVIEW_COMPANY_ID },
            [batch, ...previewBundle.batches],
            nextIntake,
            nextIntake.scenarioId,
            false,
            aop.SAMPLE_PREVIEW_COMPANY_ID,
          );
          return { ok: true, rowCount: nextCompany.items.length };
        }
        const realIntake = bundleRef.current.intakeV2;
        const realBatches = bundleRef.current.batches;
        const activeId = await ensurePersistedHostId(
          buildCeoCompanyInputFromIntake(realIntake.profile, realIntake.facts),
        );
        if (!activeId || aop.isZeroCompanyDraftId(activeId)) {
          return {
            ok: false,
            error: localize('com_cos_err_create_company'),
          };
        }
        const res = await request.authenticatedFetch(
          `/api/ceo/companies/${encodeURIComponent(activeId)}/aop/ingest`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ kind: 'xlsx', sourceName, base64 }),
          },
        );
        const data = (await res.json().catch(() => ({}))) as {
          company?: unknown;
          batches?: DataBatchRecord[];
          code?: string;
          message?: string;
        };
        if (!res.ok || !data.company) {
          return {
            ok: false,
            error: formatWorkbookHttpError(
              res.status,
              data.code,
              data.message,
              localize('com_cos_err_xlsx_parse'),
            ),
          };
        }
        const checked = aop.Company.safeParse(data.company);
        if (!checked.success) {
          return {
            ok: false,
            error: localize('com_cos_err_xlsx_parse'),
          };
        }
        const nextBatches = Array.isArray(data.batches) ? data.batches : realBatches;
        const hasProgress =
          realIntake.isUserSaved ||
          realIntake.stage === 'studio' ||
          realIntake.stage === 'returning' ||
          aop.countConfirmedArtifacts(realIntake.artifacts) > 0;
        const nextFacts = deriveFactsFromCompany(
          checked.data,
          realIntake.facts,
          `Từ tệp ${sourceName}`,
        );
        const nextIntake = buildStudioEntryIntake(
          checked.data,
          { ...realIntake, facts: nextFacts },
          hasProgress,
          `Đã nạp tệp Excel "${sourceName}" và cập nhật đồng bộ các tài liệu (giữ nguyên các mục đã xác nhận).`,
        );
        persistAll(
          { ...checked.data, id: activeId },
          nextBatches,
          nextIntake,
          nextIntake.scenarioId,
          false,
          activeId,
        );
        return { ok: true, rowCount: checked.data.items.length };
      } catch {
        return {
          ok: false,
          error: localize('com_cos_err_xlsx_network'),
        };
      }
    },
    [buildStudioEntryIntake, ensurePersistedHostId, localize, persistAll],
  );

  /** True when this sheet names another company than the one in progress, so loading it needs a yes. */
  const fileWouldReplaceCompany = useCallback(
    (parsed: Extract<aop.ParsedIntakeSpreadsheetResult, { ok: true }>): boolean => {
      const incomingName =
        typeof parsed.extractedFacts.name?.value === 'string'
          ? parsed.extractedFacts.name.value.trim()
          : '';
      return (
        hasWorkToKeep(bundleRef.current) &&
        Boolean(incomingName) &&
        incomingName.toLowerCase() !== company.name.trim().toLowerCase()
      );
    },
    [company.name],
  );

  /**
   * Loads a sheet into the studio. By default it updates the current company and keeps every
   * confirmed document. `replaceCompany: true` starts the sheet's company from scratch; the version
   * on screen is archived first and can be brought back with `restorePreviousVersion`.
   */
  const ingestParsedSpreadsheetToStudio = useCallback(
    (
      fileName: string,
      parsed: Extract<aop.ParsedIntakeSpreadsheetResult, { ok: true }>,
      options: { replaceCompany?: boolean } = {},
    ):
      | { ok: true }
      | { ok: false; error: string }
      | Promise<{ ok: true } | { ok: false; error: string }> => {
      const inPreview = samplePreviewRef.current !== null;
      const sourceBundle = samplePreviewRef.current ?? bundleRef.current;
      const realCo = sourceBundle.company;
      const realIntake = sourceBundle.intakeV2;
      const realBatches = sourceBundle.batches;
      const replaceCompany = options.replaceCompany === true;
      const hasProgress =
        realIntake.isUserSaved ||
        realIntake.stage === 'studio' ||
        realIntake.stage === 'returning' ||
        aop.countConfirmedArtifacts(realIntake.artifacts) > 0;
      const preserveExisting = hasProgress && !replaceCompany;
      if (!inPreview && replaceCompany && hasProgress) {
        archiveCurrent();
      }

      const mergedFacts: Record<aop.FactKey, aop.FactEntry> = preserveExisting
        ? { ...realIntake.facts }
        : deriveFactsFromCompany(realCo, realIntake.facts, 'Theo mẫu khởi tạo');

      for (const [k, entry] of Object.entries(parsed.extractedFacts)) {
        const fk = k as aop.FactKey;
        // Updating the current company never renames it; only a replacement takes the sheet's name.
        if (preserveExisting && fk === 'name') {
          continue;
        }
        if (entry && entry.value !== null) {
          mergedFacts[fk] = { ...mergedFacts[fk], ...entry };
        }
      }

      const nextProfile: aop.IntakeCompanyProfile = {
        ...realIntake.profile,
        name:
          typeof mergedFacts.name.value === 'string' && mergedFacts.name.value.trim()
            ? mergedFacts.name.value.trim()
            : realCo.name,
      };
      const batchId = `bat_${Date.now().toString(36)}`;
      const nextCompany = aop.buildCompanyFromIntakeFacts(
        nextProfile,
        mergedFacts,
        parsed.tabularRows,
        (arch, nm) => ({ ...buildStarterForArchetype(arch, nm), id: realCo.id }),
        preserveExisting ? realCo : null,
        batchId,
      );
      const batch: DataBatchRecord = {
        id: batchId,
        sourceName: fileName,
        importedAt: new Date().toISOString(),
        rowCount: parsed.tabularRows
          ? parsed.tabularRows.length
          : Object.keys(parsed.extractedFacts).length,
        kind: 'tabular',
      };
      const nextIntake = buildStudioEntryIntake(
        nextCompany,
        { ...realIntake, profile: nextProfile, facts: mergedFacts },
        preserveExisting,
        `${parsed.summaryNote} Đã cập nhật đồng bộ toàn bộ tài liệu của ${nextCompany.name} và giữ nguyên các mục đã xác nhận.`,
      );
      if (inPreview || !aop.isZeroCompanyDraftId(hostIdRef.current)) {
        tabularRowsRef.current = parsed.tabularRows;
        const resolvedId = inPreview ? aop.SAMPLE_PREVIEW_COMPANY_ID : hostIdRef.current;
        persistAll(
          { ...nextCompany, id: resolvedId },
          replaceCompany ? [batch] : [batch, ...realBatches],
          nextIntake,
          nextIntake.scenarioId,
          false,
          resolvedId,
        );
        return { ok: true };
      }
      return (async () => {
        const activeId = await ensurePersistedHostId(
          buildCeoCompanyInputFromIntake(nextProfile, mergedFacts),
        );
        if (!activeId || aop.isZeroCompanyDraftId(activeId)) {
          return {
            ok: false,
            error: localize('com_cos_err_create_company'),
          };
        }
        tabularRowsRef.current = parsed.tabularRows;
        persistAll(
          { ...nextCompany, id: activeId },
          replaceCompany ? [batch] : [batch, ...realBatches],
          nextIntake,
          nextIntake.scenarioId,
          false,
          activeId,
        );
        return { ok: true };
      })();
    },
    [archiveCurrent, buildStudioEntryIntake, ensurePersistedHostId, localize, persistAll],
  );

  const switchArchetypeStarter = useCallback(
    (archetype: ArchetypeId, customName?: string) => {
      archiveCurrent();
      const nextCompany = {
        ...buildStarterForArchetype(archetype, customName),
        id: company.id,
      };
      const resetIntake = aop.createInitialIntakeV2State(nextCompany);
      const readyFacts = deriveFactsFromCompany(
        nextCompany,
        resetIntake.facts,
        'Dữ liệu mẫu khởi tạo',
      );
      const nextIntake = buildStudioEntryIntake(
        nextCompany,
        { ...resetIntake, facts: readyFacts },
        false,
      );
      persistAll(nextCompany, [], nextIntake, 'base');
    },
    [company.id, archiveCurrent, buildStudioEntryIntake, persistAll],
  );

  // =========================================================================
  // Chat-First Intake v2 Actions
  // =========================================================================

  const startNewIntakeReset = useCallback(() => {
    if (samplePreviewRef.current !== null) {
      exitSamplePreview();
      return;
    }
    archiveCurrent();
    forgetPendingAi();
    setWebsiteRead(null);
    tabularRowsRef.current = null;
    setForcedIntakeQuestionKey(null);
    const freshCompany = {
      ...buildStarterForArchetype('manufacturing_b2b'),
      id: hostIdRef.current,
    };
    const freshIntake = aop.createInitialIntakeV2State(freshCompany);
    persistAll(freshCompany, [], freshIntake, 'base');
  }, [archiveCurrent, exitSamplePreview, forgetPendingAi, setWebsiteRead, persistAll]);

  const submitFrontDoorInput = useCallback(
    async (
      rawText: string,
      attachedFile?: AttachedIntakeFilePayload | null,
    ): Promise<{ ok: true; companyId: string } | { ok: false; error: string }> => {
      const cleaned = rawText.trim();
      if (!cleaned && !attachedFile) {
        return {
          ok: false,
          error:
            'Vui lòng dán địa chỉ website, chọn một tệp báo cáo, hoặc kể vài dòng về công ty anh/chị (hoặc bấm một ví dụ mẫu bên dưới).',
        };
      }

      if (samplePreviewRef.current !== null) {
        samplePreviewRef.current = null;
        setSamplePreview(null);
      }
      archiveCurrent();
      forgetPendingAi();
      tabularRowsRef.current = attachedFile?.tabularRows ?? null;
      setForcedIntakeQuestionKey(null);

      const { url: frontUrl, story: frontStory } = cleaned
        ? aop.splitIntakeInput(cleaned)
        : { url: null, story: '' };
      let nextProfile: aop.IntakeCompanyProfile;
      let nextFacts: Record<aop.FactKey, aop.FactEntry>;
      let mergedStripped: string[] = [];
      let summaryConfirmed = false;
      let read: WebsiteRead | null = null;
      let paused = false;

      if (frontUrl) {
        const host = aop.extractUrlHostname(frontUrl);
        const localDemo = host ? aop.DEMO_WEBSITE_PROFILES[host] : undefined;
        if (localDemo) {
          nextProfile = { ...localDemo.profile, sourceInput: frontUrl };
          nextFacts = aop.makeEmptyFacts(localDemo.profile.wcLabel, localDemo.profile.unitName);
          for (const [k, v] of Object.entries(localDemo.initialFacts)) {
            if (v) {
              const fk = k as aop.FactKey;
              nextFacts[fk] = { ...nextFacts[fk], value: v.value, source: v.source };
            }
          }
          summaryConfirmed = false;
        } else if (typeof fetch === 'function') {
          try {
            // The model reads up to three pages; the server falls back to rules before this ends.
            const res = await fetchWithDeadline(
              `/api/ceo/companies/${encodeURIComponent(hostIdRef.current)}/aop/ingest`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ kind: 'website', url: frontUrl }),
              },
              WEBSITE_READ_TIMEOUT_MS,
            );
            const data = (await res.json().catch(() => ({}))) as {
              ok?: boolean;
              code?: string;
              message?: string;
              profile?: aop.IntakeCompanyProfile;
              facts?: Record<aop.FactKey, aop.FactEntry>;
              strippedCategories?: string[];
              ai?: unknown;
            };
            if (!res.ok && data.code === 'CEO_BLOCKED_URL') {
              return {
                ok: false,
                error:
                  data.message ??
                  'Địa chỉ mạng nội bộ hoặc máy chủ riêng tư không được phép truy cập.',
              };
            }
            if (
              !res.ok &&
              (res.status === 429 ||
                data.code === RATE_LIMITED_CODE ||
                data.code === 'ANON_RATE_LIMITED')
            ) {
              return {
                ok: false,
                error:
                  'Anh/chị đang gửi quá nhiều lượt đọc website trong giờ này. Đợi vài phút rồi thử lại, hoặc gõ vài dòng mô tả doanh nghiệp nhé.',
              };
            }
            if (!res.ok && res.status === 503 && data.code === SEED_UNAVAILABLE_CODE) {
              setAiSeedNotice(SEED_UNAVAILABLE_INTAKE_KEY);
            }
            if (res.ok && data.profile && data.facts) {
              nextProfile = data.profile;
              nextFacts = data.facts;
              const meta = readWebsiteMeta(data.ai);
              read = meta && host ? { url: frontUrl, host, meta } : null;
              paused = meta?.code === aop.AI_QUOTA_CODE;
              if (Array.isArray(data.strippedCategories)) {
                mergedStripped = [...new Set([...mergedStripped, ...data.strippedCategories])];
              }
            } else {
              const unreach = aop.buildUnreachableUrlIntake(frontUrl);
              nextProfile = unreach.profile;
              nextFacts = unreach.facts;
            }
          } catch {
            const unreach = aop.buildUnreachableUrlIntake(frontUrl);
            nextProfile = unreach.profile;
            nextFacts = unreach.facts;
          }
          summaryConfirmed = false;
        } else {
          const unreach = aop.buildUnreachableUrlIntake(frontUrl);
          nextProfile = unreach.profile;
          nextFacts = unreach.facts;
          summaryConfirmed = false;
        }
        ({ profile: nextProfile, facts: nextFacts } = aop.mergeStoryIntoIntake(
          { profile: nextProfile, facts: nextFacts },
          frontStory,
        ));
      } else if (cleaned) {
        const inferred = aop.inferIntakeFromFreeText(cleaned);
        nextProfile = inferred.profile;
        nextFacts = inferred.facts;
        summaryConfirmed = false;
      } else {
        const baseTitle =
          attachedFile!.name
            .replace(/\.[^.]+$/, '')
            .replace(/[-_]+/g, ' ')
            .trim() || 'Doanh nghiệp từ tệp báo cáo';
        nextProfile = {
          archetype: 'manufacturing_b2b',
          sourceInput: attachedFile!.name,
          isSimulatedWebsite: false,
          unreachableUrl: false,
          name: baseTitle,
          industry: 'Đọc từ tệp báo cáo anh/chị đính kèm',
          products: attachedFile!.summaryNote || 'Theo danh mục trong tệp đính kèm',
          channels: 'Theo dữ liệu bán hàng trong tệp',
          customers: 'Theo sổ theo dõi của doanh nghiệp',
          location: 'Theo hồ sơ doanh nghiệp',
          unitName: 'đơn vị',
          wcLabel: 'Công nợ khách chưa thu',
        };
        nextFacts = aop.makeEmptyFacts('Công nợ khách chưa thu', 'đơn vị');
        nextFacts.name = {
          label: 'Tên doanh nghiệp',
          value: baseTitle,
          unit: '',
          source: 'Từ tệp đính kèm',
        };
        summaryConfirmed = true;
      }

      if (attachedFile) {
        for (const [k, entry] of Object.entries(attachedFile.extractedFacts)) {
          const fk = k as aop.FactKey;
          if (entry && entry.value !== null) {
            nextFacts[fk] = { ...nextFacts[fk], ...entry };
            if (fk === 'name' && typeof entry.value === 'string' && entry.value.trim()) {
              nextProfile.name = entry.value.trim();
            }
          }
        }
      }

      const activeHostId = await ensurePersistedHostId(
        buildCeoCompanyInputFromIntake(nextProfile, nextFacts),
      );
      if (!activeHostId) {
        return {
          ok: false,
          error: localize('com_cos_err_create_company'),
        };
      }

      // Straight to "Hôm nay": what is not known yet is estimated by industry and labelled so; each
      // document asks for its own numbers later. Only a link we could not read, with nothing said
      // about the company, still stops at the description form.
      const knowsCompany = !nextProfile.unreachableUrl || frontStory.trim() !== '';
      let answersLog: aop.AnswerLogItem[] = [];
      if (knowsCompany) {
        ({ facts: nextFacts, log: answersLog } = estimateMissingFacts(
          nextProfile,
          nextFacts,
          [],
          aop.websiteScaleHints(read?.meta),
          { recordLog: false, skipCash: true },
        ));
        nextProfile = { ...nextProfile, unreachableUrl: false };
      }

      const realBatches = bundleRef.current.batches;
      const nextCompany = aop.buildCompanyFromIntakeFacts(
        nextProfile,
        nextFacts,
        tabularRowsRef.current,
        (arch, nm) => ({ ...buildStarterForArchetype(arch, nm), id: activeHostId }),
        null,
        tabularRowsRef.current ? realBatches[0]?.id : undefined,
      );

      let nextIntake: aop.IntakeV2SessionState = {
        stage: 'intake',
        isUserSaved: false,
        savedAt: todayVN(),
        summaryConfirmed,
        strippedCategories: mergedStripped,
        profile: nextProfile,
        facts: nextFacts,
        answersLog,
        studioTurns: [],
        artifacts: aop.makeDefaultArtifactsMap(),
        activeArtifactId: 'today',
        scenarioId: 'base',
        showGoalSeekCard: true,
      };

      if (knowsCompany) {
        nextIntake = { ...buildStudioEntryIntake(nextCompany, nextIntake, false), studioTurns: [] };
      }
      // The site was read by rules because the AI service is paused: said once, under the result.
      if (paused && notePause(hostCompany.id)) {
        nextIntake = {
          ...nextIntake,
          studioTurns: [
            ...nextIntake.studioTurns,
            { role: 'advisor', artifactId: 'today', text: aop.AI_QUOTA_NOTICE },
          ],
        };
      }

      persistAll(nextCompany, realBatches, nextIntake, 'base', true, activeHostId);
      setWebsiteRead(read, activeHostId);
      // The rules read the story at once; the model may read more of it a little later.
      const story = frontUrl ? frontStory : cleaned;
      if (knowsCompany && story.trim()) {
        understandInBackground(story, { profile: nextProfile, facts: nextFacts }, 'today');
      }
      return { ok: true, companyId: activeHostId };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- existing deps, kept as they were; see later list
    [
      archiveCurrent,
      ensurePersistedHostId,
      forgetPendingAi,
      localize,
      setWebsiteRead,
      understandInBackground,
      buildStudioEntryIntake,
      persistAll,
    ],
  );

  const confirmIntakeSummary = useCallback(() => {
    const nextCompany = aop.buildCompanyFromIntakeFacts(
      intakeV2.profile,
      intakeV2.facts,
      tabularRowsRef.current,
      (arch, nm) => ({ ...buildStarterForArchetype(arch, nm), id: company.id }),
      company,
    );
    let nextIntake: aop.IntakeV2SessionState = {
      ...intakeV2,
      summaryConfirmed: true,
    };
    if (aop.getMissingFactKeys(intakeV2.facts).length === 0) {
      nextIntake = buildStudioEntryIntake(nextCompany, nextIntake, false);
    }
    persistAll(nextCompany, batches, nextIntake, scenarioId, true);
  }, [intakeV2, company, batches, scenarioId, buildStudioEntryIntake, persistAll]);

  const updateIntakeSummaryProfile = useCallback(
    (patch: Partial<aop.IntakeCompanyProfile>) => {
      const nextProfile: aop.IntakeCompanyProfile = {
        ...intakeV2.profile,
        ...patch,
        unreachableUrl: false,
      };
      const nextFacts = { ...intakeV2.facts };
      if (patch.name && patch.name.trim()) {
        nextFacts.name = {
          ...nextFacts.name,
          value: patch.name.trim(),
          source: 'Anh/chị sửa',
        };
      }
      const nextCompany = aop.buildCompanyFromIntakeFacts(
        nextProfile,
        nextFacts,
        tabularRowsRef.current,
        (arch, nm) => ({ ...buildStarterForArchetype(arch, nm), id: company.id }),
        company,
      );
      let nextIntake: aop.IntakeV2SessionState = {
        ...intakeV2,
        profile: nextProfile,
        facts: nextFacts,
        summaryConfirmed: true,
      };
      if (aop.getMissingFactKeys(nextFacts).length === 0) {
        nextIntake = buildStudioEntryIntake(nextCompany, nextIntake, false);
      }
      persistAll(nextCompany, batches, nextIntake, scenarioId, true);
    },
    [intakeV2, company, batches, scenarioId, buildStudioEntryIntake, persistAll],
  );

  const applyIntakeSummaryFreeText = useCallback(
    (rawText: string): string => {
      const cleaned = rawText.trim();
      const fix = aop.parseCorrection(
        cleaned,
        { profile: intakeV2.profile, facts: intakeV2.facts },
        { whole: true },
      );
      const res =
        fix.changes.length > 0
          ? {
              profile: fix.profile,
              facts: fix.facts,
              strippedCategories: [] as string[],
              notice: fix.reply,
            }
          : aop.applySummaryTextCorrectionToProfile(intakeV2.profile, intakeV2.facts, rawText);
      const mergedStripped = [
        ...new Set([...intakeV2.strippedCategories, ...res.strippedCategories]),
      ];
      const nextCompany = aop.buildCompanyFromIntakeFacts(
        res.profile,
        res.facts,
        tabularRowsRef.current,
        (arch, nm) => ({ ...buildStarterForArchetype(arch, nm), id: company.id }),
        company,
      );
      persistAll(nextCompany, batches, {
        ...intakeV2,
        profile: res.profile,
        facts: res.facts,
        ownerProfileFields: ownerFieldsAfterLine(
          intakeV2.profile,
          res.profile,
          intakeV2.ownerProfileFields,
        ),
        strippedCategories: mergedStripped,
      });
      return res.notice;
    },
    [intakeV2, company, batches, persistAll],
  );

  const applyIntakeCorrection = useCallback(
    (rawText: string): string => {
      const fix = aop.parseCorrection(rawText.trim(), {
        profile: intakeV2.profile,
        facts: intakeV2.facts,
      });
      if (fix.changes.length === 0) {
        return '';
      }
      const nextCompany = aop.buildCompanyFromIntakeFacts(
        fix.profile,
        fix.facts,
        tabularRowsRef.current,
        (arch, nm) => ({ ...buildStarterForArchetype(arch, nm), id: company.id }),
        company,
      );
      let nextIntake: aop.IntakeV2SessionState = {
        ...intakeV2,
        profile: fix.profile,
        facts: fix.facts,
        ownerProfileFields: ownerFieldsAfterLine(
          intakeV2.profile,
          fix.profile,
          intakeV2.ownerProfileFields,
        ),
      };
      if (intakeV2.summaryConfirmed && aop.getMissingFactKeys(fix.facts).length === 0) {
        nextIntake = buildStudioEntryIntake(nextCompany, nextIntake, false);
      }
      persistAll(nextCompany, batches, nextIntake, scenarioId, true);
      return fix.reply;
    },
    [intakeV2, company, batches, scenarioId, buildStudioEntryIntake, persistAll],
  );

  const answerIntakeQuestion = useCallback(
    (
      key: aop.FactKey,
      val: number | string,
      answerLabel: string,
      isEstimate: boolean,
      rangeLabel?: string,
    ) => {
      let source = OWNER_SOURCE;
      if (isEstimate) {
        source = aop.INDUSTRY_ESTIMATE_SOURCE;
      } else if (rangeLabel) {
        source = `${RANGE_SOURCE_PREFIX}${rangeLabel}`;
      }
      const nextFacts: Record<aop.FactKey, aop.FactEntry> = {
        ...intakeV2.facts,
        [key]: { ...intakeV2.facts[key], value: val, source },
      };
      const nextProfile: aop.IntakeCompanyProfile =
        key === 'name' && typeof val === 'string' && val.trim()
          ? { ...intakeV2.profile, name: val.trim() }
          : intakeV2.profile;
      const nextLog = intakeV2.answersLog
        .filter((a) => a.key !== key)
        .concat({
          key,
          questionShort: intakeV2.facts[key].label,
          answer: answerLabel,
        });
      setForcedIntakeQuestionKey(null);

      const nextCompany = aop.buildCompanyFromIntakeFacts(
        nextProfile,
        nextFacts,
        tabularRowsRef.current,
        (arch, nm) => ({ ...buildStarterForArchetype(arch, nm), id: company.id }),
        company,
      );

      let nextIntake: aop.IntakeV2SessionState = {
        ...intakeV2,
        profile: nextProfile,
        facts: nextFacts,
        answersLog: nextLog,
      };
      if (aop.getMissingFactKeys(nextFacts).length === 0) {
        nextIntake = buildStudioEntryIntake(
          nextCompany,
          nextIntake,
          aop.countConfirmedArtifacts(intakeV2.artifacts) > 0,
        );
      }
      persistAll(nextCompany, batches, nextIntake, scenarioId, true);
    },
    [intakeV2, company, batches, scenarioId, buildStudioEntryIntake, persistAll],
  );

  const estimateMissingIntakeFacts = useCallback(() => {
    if (aop.getMissingFactKeys(intakeV2.facts).length === 0) {
      return;
    }
    const { facts: nextFacts, log: nextLog } = estimateMissingFacts(
      intakeV2.profile,
      intakeV2.facts,
      intakeV2.answersLog,
      aop.websiteScaleHints(websiteRead?.meta),
    );
    setForcedIntakeQuestionKey(null);
    const nextCompany = aop.buildCompanyFromIntakeFacts(
      intakeV2.profile,
      nextFacts,
      tabularRowsRef.current,
      (arch, nm) => ({ ...buildStarterForArchetype(arch, nm), id: company.id }),
      company,
    );
    let nextIntake: aop.IntakeV2SessionState = {
      ...intakeV2,
      profile: { ...intakeV2.profile, unreachableUrl: false },
      summaryConfirmed: true,
      facts: nextFacts,
      answersLog: nextLog,
    };
    if (aop.getMissingFactKeys(nextFacts).length === 0) {
      nextIntake = buildStudioEntryIntake(
        nextCompany,
        nextIntake,
        aop.countConfirmedArtifacts(intakeV2.artifacts) > 0,
      );
    }
    persistAll(nextCompany, batches, nextIntake, scenarioId, true);
  }, [intakeV2, company, batches, scenarioId, buildStudioEntryIntake, persistAll, websiteRead]);

  const rewindIntakeQuestion = useCallback(
    (key: aop.FactKey) => {
      setForcedIntakeQuestionKey(key);
      const nextFacts: Record<aop.FactKey, aop.FactEntry> = {
        ...intakeV2.facts,
        [key]: { ...intakeV2.facts[key], value: null, source: '' },
      };
      persistAll(company, batches, {
        ...intakeV2,
        stage: 'intake',
        summaryConfirmed: true,
        facts: nextFacts,
      });
    },
    [intakeV2, company, batches, persistAll],
  );

  const editIntakeFactInline = useCallback(
    (
      key: aop.FactKey,
      val: number | string,
      source = 'Anh/chị sửa',
      range?: { low: number; high: number },
      plan2?: aop.plan2.Plan2Saved,
    ) => {
      const entry = { ...intakeV2.facts[key], value: val, source, range: undefined };
      const nextFacts: Record<aop.FactKey, aop.FactEntry> = {
        ...intakeV2.facts,
        [key]: range && range.high > range.low ? aop.withFactRange(entry, range, source) : entry,
      };
      const nextProfile: aop.IntakeCompanyProfile =
        key === 'name' && typeof val === 'string' && val.trim()
          ? { ...intakeV2.profile, name: val.trim() }
          : intakeV2.profile;

      const hasProgress =
        intakeV2.isUserSaved || aop.countConfirmedArtifacts(intakeV2.artifacts) > 0;
      // A plan built from research is only overwritten by what the owner told, never by estimates.
      const ownerFacts = hasProgress ? ownerOnlyFacts(nextFacts) : null;
      const nextCompany = aop.buildCompanyFromIntakeFacts(
        ownerFacts ? { ...nextProfile, archetype: company.archetype } : nextProfile,
        ownerFacts ?? nextFacts,
        tabularRowsRef.current,
        (arch, nm) => ({ ...buildStarterForArchetype(arch, nm), id: company.id }),
        hasProgress ? company : null,
      );

      let nextIntake: aop.IntakeV2SessionState = {
        ...intakeV2,
        profile: nextProfile,
        facts: nextFacts,
        ...(plan2 ? { plan2Owner: mergePlan2Owner(intakeV2.plan2Owner, plan2) } : {}),
      };
      if (
        intakeV2.stage === 'intake' &&
        intakeV2.summaryConfirmed &&
        aop.getMissingFactKeys(nextFacts).length === 0 &&
        !hasProgress
      ) {
        nextIntake = buildStudioEntryIntake(nextCompany, nextIntake, false);
      }
      persistAll(nextCompany, batches, nextIntake, scenarioId, true);
    },
    [intakeV2, company, batches, scenarioId, buildStudioEntryIntake, persistAll],
  );

  const applyResearchDossier = useCallback(
    (dossier: aop.Dossier, owner?: aop.OwnerPosture) => {
      const bridged = aop.companyFromDossier(dossier, { id: company.id, owner }).company;
      const facts = researchFacts(intakeV2.facts, bridged);
      const ownerFacts = hasOwnerFacts(facts) ? ownerOnlyFacts(facts) : null;
      const nextCompany = ownerFacts
        ? aop.buildCompanyFromIntakeFacts(
            { ...intakeV2.profile, archetype: bridged.archetype },
            ownerFacts,
            tabularRowsRef.current,
            (arch, nm) => ({ ...buildStarterForArchetype(arch, nm), id: company.id }),
            bridged,
          )
        : bridged;
      // Saved so a later edit builds on this plan instead of starting again from estimates.
      persistAll(nextCompany, batches, { ...intakeV2, facts, isUserSaved: true }, scenarioId, true);
    },
    [intakeV2, company.id, batches, scenarioId, persistAll],
  );

  const answerMonthCash = useCallback(
    (key: aop.MonthCashKey, dong: number | null, plan2?: aop.plan2.Plan2Saved, said?: string) => {
      const monthCash = { ...(intakeV2.monthCash ?? {}), [key]: dong };
      const plan2Owner = plan2 ? mergePlan2Owner(intakeV2.plan2Owner, plan2) : intakeV2.plan2Owner;
      // Cash and monthly spend are also the model's opening cash and fixed cost, so every document agrees.
      const factKey: aop.FactKey | null =
        key === 'cash' ? 'cash' : key === 'spend' ? 'fixedCost' : null;
      if (factKey == null || dong == null) {
        persistAll(company, batches, { ...intakeV2, monthCash, plan2Owner }, scenarioId, true);
        return;
      }
      const picked = key === 'cash' ? plan2?.fromRange?.cash : null;
      const label = said?.trim();
      const entry: aop.FactEntry = {
        ...intakeV2.facts[factKey],
        value: Math.round(dong / 1e3) / 1e6,
        source: picked && label ? `${RANGE_SOURCE_PREFIX}${label}` : OWNER_SOURCE,
        range:
          picked && label && picked.high != null && picked.high > picked.low
            ? { low: picked.low, high: picked.high }
            : undefined,
      };
      const nextFacts: Record<aop.FactKey, aop.FactEntry> = { ...intakeV2.facts, [factKey]: entry };
      // The chat repeats what the owner gave this time, not an earlier "ước theo ngành".
      const answer = label || aop.fmtMoney(dong);
      const logged = intakeV2.answersLog.some((a) => a.key === factKey);
      const answersLog = logged
        ? intakeV2.answersLog.map((a) => (a.key === factKey ? { ...a, answer } : a))
        : intakeV2.answersLog.concat({ key: factKey, questionShort: entry.label, answer });
      const nextCompany = aop.buildCompanyFromIntakeFacts(
        intakeV2.profile,
        nextFacts,
        tabularRowsRef.current,
        (arch, nm) => ({ ...buildStarterForArchetype(arch, nm), id: company.id }),
        company,
      );
      persistAll(
        nextCompany,
        batches,
        { ...intakeV2, facts: nextFacts, answersLog, monthCash, plan2Owner },
        scenarioId,
      );
    },
    [intakeV2, company, batches, scenarioId, persistAll],
  );

  const savePlan2Owner = useCallback(
    (patch: aop.plan2.Plan2Saved) => {
      const plan2Owner = mergePlan2Owner(intakeV2.plan2Owner, patch);
      persistAll(company, batches, { ...intakeV2, plan2Owner }, scenarioId, true);
    },
    [intakeV2, company, batches, scenarioId, persistAll],
  );

  const editIntakeProfile = useCallback(
    (field: aop.OwnerProfileField, value: string) => {
      const text = value.trim();
      if (!text) {
        return;
      }
      let nextProfile: aop.IntakeCompanyProfile = { ...intakeV2.profile, [field]: text };
      if (field === 'industry') {
        const detected = aop.detectIndustryFromText(text.toLowerCase());
        if (detected.matched) {
          nextProfile = {
            ...nextProfile,
            archetype: detected.archetype,
            unitName: detected.unitName,
            wcLabel: detected.wcLabel,
          };
        }
      }
      const nextFacts: Record<aop.FactKey, aop.FactEntry> =
        field === 'name'
          ? {
              ...intakeV2.facts,
              name: { ...intakeV2.facts.name, value: text, source: OWNER_SOURCE },
            }
          : intakeV2.facts;
      const nextCompany = aop.buildCompanyFromIntakeFacts(
        nextProfile,
        nextFacts,
        tabularRowsRef.current,
        (arch, nm) => ({ ...buildStarterForArchetype(arch, nm), id: company.id }),
        company,
      );
      const ownerProfileFields = Array.from(
        new Set([...(intakeV2.ownerProfileFields ?? []), field]),
      );
      persistAll(
        nextCompany,
        batches,
        {
          ...intakeV2,
          profile: nextProfile,
          facts: nextFacts,
          ownerProfileFields,
        },
        scenarioId,
        true,
      );
    },
    [intakeV2, company, batches, scenarioId, persistAll],
  );

  const openIntakeEditorFromStudio = useCallback(() => {
    persistAll(company, batches, {
      ...intakeV2,
      stage: 'intake',
      summaryConfirmed: true,
    });
  }, [company, batches, intakeV2, persistAll]);

  const returnToStudioFromIntakeEditor = useCallback(() => {
    persistAll(company, batches, {
      ...intakeV2,
      stage: 'studio',
      summaryConfirmed: true,
    });
  }, [company, batches, intakeV2, persistAll]);

  const selectStudioArtifact = useCallback(
    (artifactId: aop.ArtifactId) => {
      const meta = aop.getArtifactMeta(artifactId);
      if (meta.sheetIndex) {
        setActiveSheet(meta.sheetIndex);
      }
      const nextArtifacts: Record<aop.ArtifactId, aop.ArtifactState> = { ...intakeV2.artifacts };
      let nextTurns = [...intakeV2.studioTurns];

      for (const m of aop.ARTIFACT_CATALOG) {
        if (m.id !== artifactId && nextArtifacts[m.id].status === 'questioning') {
          nextArtifacts[m.id] = { status: 'pending' };
        }
      }

      const cur = nextArtifacts[artifactId];
      if (cur.status === 'pending') {
        nextArtifacts[artifactId] = { status: 'questioning' };
        const prompt = aop.getArtifactBuildPrompt(artifactId, company);
        nextTurns = [
          ...nextTurns,
          {
            role: 'advisor',
            artifactId,
            text: `Đang dựng "${meta.fullTitle}". ${prompt.question}`,
          },
        ];
      }

      persistAll(company, batches, {
        ...intakeV2,
        stage: 'studio',
        activeArtifactId: artifactId,
        artifacts: nextArtifacts,
        studioTurns: nextTurns,
      });
    },
    [company, batches, intakeV2, persistAll],
  );

  const answerArtifactBuildChip = useCallback(
    (artifactId: aop.ArtifactId, code: string, label: string) => {
      const mutated = aop.applyArtifactPromptCodeToState(
        {
          company,
          scenarioId,
          activeArtifactId: artifactId,
          artifacts: intakeV2.artifacts,
          studioTurns: intakeV2.studioTurns,
          showGoalSeekCard: intakeV2.showGoalSeekCard,
        },
        artifactId,
        code,
        label,
      );
      const pickedByOwner = label !== ESTIMATE_CHIP_TEXT;
      persistAll(
        mutated.company,
        batches,
        {
          ...intakeV2,
          ownerThresholdIds: pickedByOwner
            ? withOwnerThresholds(
                intakeV2.ownerThresholdIds,
                changedOrPickedThresholds(code, company.thresholds, mutated.company.thresholds),
              )
            : intakeV2.ownerThresholdIds,
          stage: 'studio',
          isUserSaved: true,
          activeArtifactId: artifactId,
          artifacts: mutated.artifacts,
          studioTurns: mutated.studioTurns,
          showGoalSeekCard: mutated.showGoalSeekCard,
          scenarioId: mutated.scenarioId,
        },
        mutated.scenarioId,
      );
    },
    [company, scenarioId, batches, intakeV2, persistAll],
  );

  const sendStudioChatMessage = useCallback(
    (userText: string) => {
      const cleanText = userText.trim();
      if (!cleanText) {
        return;
      }
      const baseIntake =
        intakeV2.stage === 'returning' ? { ...intakeV2, stage: 'studio' as const } : intakeV2;
      const artifactId = baseIntake.activeArtifactId;
      const userTurn: aop.StudioChatTurn = { role: 'user', artifactId, text: cleanText };
      const turnsWith = (reply: string): aop.StudioChatTurn[] => [
        ...baseIntake.studioTurns,
        userTurn,
        { role: 'advisor', artifactId, text: reply },
      ];
      const pre = { profile: baseIntake.profile, facts: baseIntake.facts };
      const openQuestion = aop.getArtifactBuildPrompt(artifactId, company).question;
      const aiOn =
        canReachServer() &&
        !aop.isZeroCompanyDraftId(hostIdRef.current) &&
        samplePreviewRef.current === null;
      const evaluated = aop.evaluateCompany(company, { scenarioId });
      const trimmed = cleanText;
      /** Rules answer first where they can; the free chat answers from the research and the owner. */
      const history = chatHistory(baseIntake.studioTurns, artifactId);
      const chat = (input: {
        fallbackText: string;
        replaceIdx?: number;
        replaceAlways?: boolean;
      }) => chatInBackground({ question: trimmed, artifactId, history, ...input });
      // What the owner asserts corrects the profile; what they ask, and every number in it, goes to
      // the adviser ("Nếu tôi mở thêm 10 cửa hàng..." is not a company with 10 stores).
      const said = aop.splitOwnerMessage(trimmed);

      const fix = aop.parseCorrection(cleanText, pre);
      if (fix.changes.length > 0) {
        const asksToo = said.question !== '';
        const fixedCompany = aop.buildCompanyFromIntakeFacts(
          fix.profile,
          fix.facts,
          tabularRowsRef.current,
          (arch, nm) => ({ ...buildStarterForArchetype(arch, nm), id: company.id }),
          company,
        );
        const owners = baseIntake.ownerProfileFields ?? [];
        const ruledOwners = ownerFieldsAfterLine(baseIntake.profile, fix.profile, owners);
        persistAll(
          fixedCompany,
          batches,
          {
            ...baseIntake,
            profile: fix.profile,
            facts: fix.facts,
            ownerProfileFields: ruledOwners,
            stage: 'studio',
            isUserSaved: true,
            studioTurns:
              asksToo && !aiOn
                ? [
                    ...turnsWith(fix.reply),
                    { role: 'advisor', artifactId, text: CHAT_OFFLINE_TEXT },
                  ]
                : turnsWith(fix.reply),
          },
          scenarioId,
          true,
        );
        if (asksToo && aiOn) {
          // The adviser answers the question on the corrected facts, the asserted one among them.
          addChatFacts(hostIdRef.current, [said.assertion]);
          chatInBackground({
            question: said.question,
            artifactId,
            history,
            fallbackText: CHAT_OFFLINE_TEXT,
          });
        }
        understandInBackground(
          asksToo ? said.assertion : trimmed,
          { ...pre, ownerProfileFields: owners },
          artifactId,
          openQuestion,
          {
            rules: { profile: fix.profile, facts: fix.facts, ownerProfileFields: ruledOwners },
            replyIdx: turnsWith(fix.reply).length - 1,
            replyText: fix.reply,
          },
        );
        return;
      }
      const asked = aop.answerQuestion(trimmed, company, evaluated, baseIntake.facts);
      // A what-if always goes to the adviser, past any rule answer that would ignore its "nếu"; a
      // question the rules did not understand too. Asking for the days customers may take stays with
      // the rules, which solve it backwards.
      const toAdviser =
        said.question !== '' &&
        !aop.GOAL_SEEK_DAYS.test(trimmed) &&
        (said.whatIf || (asked != null && !asked.understood));
      if (asked?.understood && !toAdviser) {
        const turns = turnsWith(asked.text);
        persistAll(
          company,
          batches,
          { ...baseIntake, stage: 'studio', isUserSaved: true, studioTurns: turns },
          scenarioId,
        );
        if (aiOn) {
          chat({ fallbackText: asked.text, replaceIdx: turns.length - 1 });
        }
        return;
      }
      // A question is never an answer to the open build question, and its numbers change nothing.
      if (toAdviser) {
        const fallbackText = asked && !said.whatIf ? asked.text : CHAT_OFFLINE_TEXT;
        persistAll(
          company,
          batches,
          {
            ...baseIntake,
            stage: 'studio',
            isUserSaved: true,
            studioTurns: aiOn ? [...baseIntake.studioTurns, userTurn] : turnsWith(fallbackText),
          },
          scenarioId,
        );
        if (aiOn) {
          chat({ fallbackText });
        }
        return;
      }
      const mutated = aop.interpretStudioChatMessage(
        {
          company,
          scenarioId,
          activeArtifactId: artifactId,
          artifacts: baseIntake.artifacts,
          studioTurns: baseIntake.studioTurns,
          showGoalSeekCard: baseIntake.showGoalSeekCard,
        },
        cleanText,
      );
      // A question nobody understood must say so, not read the summary back.
      const lastTurn = mutated.studioTurns[mutated.studioTurns.length - 1];
      const readSummaryBack =
        asked != null &&
        !asked.understood &&
        lastTurn?.role === 'advisor' &&
        lastTurn.text.startsWith(aop.SUMMARY_READBACK_PREFIX);
      let studioTurns = mutated.studioTurns;
      if (readSummaryBack) {
        studioTurns = aiOn
          ? mutated.studioTurns.slice(0, -1)
          : [...mutated.studioTurns.slice(0, -1), { ...lastTurn, text: asked.text }];
      }
      persistAll(
        mutated.company,
        batches,
        {
          ...baseIntake,
          ownerThresholdIds: withOwnerThresholds(
            baseIntake.ownerThresholdIds,
            changedThresholdIds(company.thresholds, mutated.company.thresholds),
          ),
          stage: 'studio',
          isUserSaved: true,
          artifacts: mutated.artifacts,
          studioTurns,
          showGoalSeekCard: mutated.showGoalSeekCard,
          scenarioId: mutated.scenarioId,
        },
        mutated.scenarioId,
      );
      if (readSummaryBack && aiOn) {
        chat({ fallbackText: asked.text });
        return;
      }
      // A line the rules only read back the summary for: when the model calls it a question, the
      // free chat answers it in place of the summary.
      const readback =
        aiOn &&
        asked == null &&
        lastTurn?.role === 'advisor' &&
        lastTurn.text.startsWith(aop.SUMMARY_READBACK_PREFIX)
          ? { idx: mutated.studioTurns.length - 1, text: lastTurn.text }
          : null;
      understandInBackground(
        trimmed,
        pre,
        artifactId,
        openQuestion,
        undefined,
        readback
          ? () =>
              chat({ fallbackText: readback.text, replaceIdx: readback.idx, replaceAlways: true })
          : undefined,
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- existing deps, kept as they were; see later list
    [
      company,
      scenarioId,
      batches,
      intakeV2,
      persistAll,
      chatInBackground,
      understandInBackground,
      hostCompany.id,
    ],
  );

  const confirmActiveStudioArtifact = useCallback(() => {
    const id = intakeV2.activeArtifactId;
    const meta = aop.getArtifactMeta(id);
    const dateStr = todayVN();
    const nextArtifacts: Record<aop.ArtifactId, aop.ArtifactState> = {
      ...intakeV2.artifacts,
      [id]: {
        ...intakeV2.artifacts[id],
        status: 'confirmed',
        confirmedAt: dateStr,
      },
    };
    const doneCount = aop.countConfirmedArtifacts(nextArtifacts);
    const nextPending = aop.getNextPendingArtifactId(nextArtifacts, id);
    const nextText = nextPending
      ? `Đã xác nhận và chuyển "${meta.shortTitle}" vào thanh danh sách bên trái (hoàn tất ${doneCount}/${aop.TOTAL_ARTIFACTS}, ngày ${dateStr}). Tiếp theo anh/chị có thể bấm nút bên dưới để dựng "${aop.getArtifactMeta(nextPending).shortTitle}", hoặc chọn bất kỳ mục "chưa làm" nào ở thanh bên trái.`
      : `Đã xác nhận "${meta.shortTitle}" và hoàn tất trọn bộ ${aop.TOTAL_ARTIFACTS}/${aop.TOTAL_ARTIFACTS} tài liệu trong thanh bên trái (${dateStr}). Anh/chị có thể bấm vào bất kỳ tài liệu nào để mở lại hoặc tiếp tục hỏi quân sư.`;

    persistAll(company, batches, {
      ...intakeV2,
      stage: 'studio',
      isUserSaved: true,
      artifacts: nextArtifacts,
      studioTurns: [
        ...intakeV2.studioTurns,
        {
          role: 'advisor',
          artifactId: id,
          text: nextText,
        },
      ],
    });
  }, [company, batches, intakeV2, persistAll]);

  const openReturningHome = useCallback(
    (loadSampleIfUnsaved = false) => {
      const realIntake = bundleRef.current.intakeV2;
      if (
        !realIntake.isUserSaved &&
        loadSampleIfUnsaved &&
        aop.countConfirmedArtifacts(realIntake.artifacts) === 0
      ) {
        const sampleCompany = {
          ...aop.buildPreset('phu-an'),
          id: aop.SAMPLE_PREVIEW_COMPANY_ID,
        };
        const sampleDemo = aop.DEMO_WEBSITE_PROFILES['baobiphuan.vn'];
        const sampleFacts = deriveFactsFromCompany(
          sampleCompany,
          aop.makeEmptyFacts(sampleDemo.profile.wcLabel, sampleDemo.profile.unitName),
          'Dữ liệu mẫu hoàn tất',
        );
        const allConfirmed = aop.makeDefaultArtifactsMap();
        const dateStr = todayVN();
        for (const m of aop.ARTIFACT_CATALOG) {
          allConfirmed[m.id] = { status: 'confirmed', confirmedAt: dateStr };
        }
        const previewBundle: PersistedAopBundle = {
          company: sampleCompany,
          batches: [],
          intakeV2: {
            ...aop.createInitialIntakeV2State(sampleCompany),
            stage: 'returning',
            isUserSaved: false,
            summaryConfirmed: true,
            profile: { ...sampleDemo.profile },
            facts: sampleFacts,
            artifacts: allConfirmed,
            activeArtifactId: 'today',
            scenarioId: 'base',
            savedAt: dateStr,
          },
        };
        samplePreviewRef.current = previewBundle;
        setSamplePreview(previewBundle);
        setScenarioIdState('base');
        setLastDelta(null);
        return;
      }
      persistAll(company, batches, {
        ...intakeV2,
        stage: 'returning',
      });
    },
    [company, batches, intakeV2, persistAll],
  );

  const toggleGoalSeekCard = useCallback(() => {
    persistAll(company, batches, {
      ...intakeV2,
      isUserSaved: true,
      showGoalSeekCard: !intakeV2.showGoalSeekCard,
    });
  }, [company, batches, intakeV2, persistAll]);

  const dismissDelta = useCallback(() => setLastDelta(null), []);

  // Ensure forcedIntakeQuestionKey stays reflected when rewound
  const effectiveIntakeV2 = useMemo(() => {
    if (!forcedIntakeQuestionKey) {
      return intakeV2;
    }
    return intakeV2;
  }, [intakeV2, forcedIntakeQuestionKey]);

  const value = useMemo<AopGraphContextValue>(
    () => ({
      company,
      adapter,
      scenarioId,
      setScenarioId,
      lens,
      setLens,
      activeSheet,
      setActiveSheet,
      result,
      baseResult,
      scenarioResults,
      explanations,
      impacts,
      lastDelta,
      dismissDelta,
      batches,
      inspectedNodeId,
      inspectNode: setInspectedNodeId,
      intakeOpen,
      setIntakeOpen,
      updateAssumption,
      toggleRiskOpp,
      setNodeOverride,
      clearNodeOverride,
      addTask,
      updateTaskDue,
      cycleTaskStatus,
      recordDecision,
      signAopBaseline,
      undoAopBaseline,
      setExpandMonth,
      updateThresholdLimit,
      ingestEightNumbers,
      ingestTabularText,
      ingestWorkbookBase64,
      switchArchetypeStarter,
      intakeV2: effectiveIntakeV2,
      startNewIntakeReset,
      submitFrontDoorInput,
      isSamplePreview: samplePreview !== null,
      exitSamplePreview,
      answerMonthCash,
      savePlan2Owner,
      editIntakeProfile,
      confirmIntakeSummary,
      updateIntakeSummaryProfile,
      applyIntakeSummaryFreeText,
      applyIntakeCorrection,
      answerIntakeQuestion,
      rewindIntakeQuestion,
      estimateMissingIntakeFacts,
      editIntakeFactInline,
      hostCompanyId: hostCompany.id,
      applyResearchDossier,
      openIntakeEditorFromStudio,
      returnToStudioFromIntakeEditor,
      selectStudioArtifact,
      answerArtifactBuildChip,
      sendStudioChatMessage,
      confirmActiveStudioArtifact,
      openReturningHome,
      toggleGoalSeekCard,
      ingestParsedSpreadsheetToStudio,
      fileWouldReplaceCompany,
      previousVersion,
      restorePreviousVersion,
      websiteRead,
      aiThinking: aiThinking ? { artifactId: aiThinking.artifactId } : null,
      aiUndoTurn: aiUndo?.turnIdx ?? null,
      undoAiUnderstanding,
      answerChatAsk,
      aiSeedNotice,
      syncFailed,
    }),
    [
      company,
      adapter,
      scenarioId,
      setScenarioId,
      lens,
      activeSheet,
      result,
      baseResult,
      scenarioResults,
      explanations,
      impacts,
      lastDelta,
      dismissDelta,
      batches,
      inspectedNodeId,
      intakeOpen,
      updateAssumption,
      toggleRiskOpp,
      setNodeOverride,
      clearNodeOverride,
      addTask,
      updateTaskDue,
      cycleTaskStatus,
      recordDecision,
      signAopBaseline,
      undoAopBaseline,
      setExpandMonth,
      updateThresholdLimit,
      ingestEightNumbers,
      ingestTabularText,
      ingestWorkbookBase64,
      switchArchetypeStarter,
      effectiveIntakeV2,
      startNewIntakeReset,
      submitFrontDoorInput,
      samplePreview,
      exitSamplePreview,
      answerMonthCash,
      savePlan2Owner,
      editIntakeProfile,
      confirmIntakeSummary,
      updateIntakeSummaryProfile,
      applyIntakeSummaryFreeText,
      applyIntakeCorrection,
      answerIntakeQuestion,
      rewindIntakeQuestion,
      estimateMissingIntakeFacts,
      editIntakeFactInline,
      hostCompany.id,
      applyResearchDossier,
      openIntakeEditorFromStudio,
      returnToStudioFromIntakeEditor,
      selectStudioArtifact,
      answerArtifactBuildChip,
      sendStudioChatMessage,
      confirmActiveStudioArtifact,
      openReturningHome,
      toggleGoalSeekCard,
      ingestParsedSpreadsheetToStudio,
      fileWouldReplaceCompany,
      previousVersion,
      restorePreviousVersion,
      websiteRead,
      aiThinking,
      aiUndo,
      undoAiUnderstanding,
      answerChatAsk,
      aiSeedNotice,
      syncFailed,
    ],
  );

  return <AopGraphContext.Provider value={value}>{children}</AopGraphContext.Provider>;
}

export function useOptionalAopGraph(): AopGraphContextValue | null {
  return useContext(AopGraphContext);
}

export function useAopGraph(): AopGraphContextValue {
  const ctx = useContext(AopGraphContext);
  if (!ctx) {
    throw new Error('useAopGraph must be used inside AopGraphProvider');
  }
  return ctx;
}

export interface NodeReading {
  id: string;
  value: number;
  formatted: string;
  label: string;
  unit: string;
  tier: number;
  isLocked: boolean;
  isModifiedByRisk: boolean;
  deps: string[];
}

export function useNode(nodeId: string, opts?: { signed?: boolean }): NodeReading {
  const { result } = useAopGraph();
  const value = result.get(nodeId);
  const spec = result.specs[nodeId];
  const unit = spec?.unit ?? '';
  const isLocked = result.locked.includes(nodeId);
  const isModifiedByRisk = result.modified.includes(nodeId);
  return {
    id: nodeId,
    value,
    formatted: formatNodeValue(value, unit, opts?.signed),
    label: spec?.label ?? nodeId,
    unit,
    tier: result.tiers[nodeId] ?? 0,
    isLocked,
    isModifiedByRisk,
    deps: spec?.deps ?? [],
  };
}

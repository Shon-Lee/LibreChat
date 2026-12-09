import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { aop } from 'librechat-data-provider';
import type { CeoCompany } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import type {
  ArchetypeId,
  CompanyResult,
  CompanyT,
  DataBatchRecord,
  EightNumbersInput,
  ScenarioId,
} from './companyBridge';
import {
  applyEightNumbers,
  applyTabularRows,
  buildStarterForArchetype,
  hydrateFromHostCompany,
  parseDelimitedItems,
} from './companyBridge';

export type WorkspaceLens = 'decision' | 'sheet';
export type AopSheetIndex = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type UnifiedPlanSpace = 'today' | 'growth' | 'leaks' | 'aop';

interface PersistedAopBundle {
  company: CompanyT;
  batches: DataBatchRecord[];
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
  batches: DataBatchRecord[];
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
  setExpandMonth: (optionId: string, month: number) => void;
  updateThresholdLimit: (thresholdId: string, nextLimit: number) => void;
  ingestEightNumbers: (input: EightNumbersInput) => void;
  ingestTabularText: (sourceName: string, rawText: string) => { ok: true; rowCount: number } | { ok: false; error: string };
  ingestWorkbookBase64: (sourceName: string, base64: string) => Promise<{ ok: true; rowCount: number } | { ok: false; error: string }>;
  switchArchetypeStarter: (archetype: ArchetypeId, customName?: string) => void;
}

const AopGraphContext = createContext<AopGraphContextValue | null>(null);

const storageKey = (companyId: string): string => `cos-aop-v1:${companyId}`;

/** Định dạng giá trị của nút qua bộ hàm chuẩn duy nhất của lõi AOP. */
export function formatNodeValue(value: number, unit: string, signed = false): string {
  if (unit === 'dong' || unit === 'đồng') {
    return aop.fmtMoney(value, { signed });
  }
  if (unit === 'months' || unit === 'month' || unit === 'tháng') {
    const prefix = signed && value > 0 ? '+' : '';
    return prefix + aop.fmtMonths(value, 1);
  }
  if (unit === 'x') {
    return aop.fmtNumber(value, 2, signed) + 'x';
  }
  return aop.fmtByUnit(value, unit, signed);
}

function loadStoredBundle(host: CeoCompany): PersistedAopBundle {
  try {
    const raw = localStorage.getItem(storageKey(host.id));
    if (raw) {
      const parsed = JSON.parse(raw) as { company?: unknown; batches?: DataBatchRecord[] };
      const checked = aop.Company.safeParse(parsed.company);
      if (checked.success) {
        return {
          company: checked.data,
          batches: Array.isArray(parsed.batches) ? parsed.batches : [],
        };
      }
    }
  } catch {
    /* ignore storage parse issues */
  }
  return {
    company: hydrateFromHostCompany(host),
    batches: [],
  };
}

function saveStoredBundle(hostId: string, bundle: PersistedAopBundle): void {
  try {
    localStorage.setItem(storageKey(hostId), JSON.stringify(bundle));
  } catch {
    /* ignore quota errors */
  }
}

async function syncServerModel(hostId: string, payload: Record<string, unknown>): Promise<void> {
  if (typeof fetch !== 'function') {
    return;
  }
  try {
    await fetch(`/api/ceo/companies/${encodeURIComponent(hostId)}/aop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
  } catch {
    /* offline or test mode keeps local state authoritative */
  }
}

export function AopGraphProvider({
  hostCompany,
  children,
}: {
  hostCompany: CeoCompany;
  children: ReactNode;
}) {
  const [bundle, setBundle] = useState<PersistedAopBundle>(() => loadStoredBundle(hostCompany));
  const [scenarioId, setScenarioIdState] = useState<ScenarioId>('base');
  const [lens, setLens] = useState<WorkspaceLens>('decision');
  const [activeSheet, setActiveSheet] = useState<AopSheetIndex>(1);
  const [lastDelta, setLastDelta] = useState<aop.GraphDelta | null>(null);
  const [inspectedNodeId, setInspectedNodeId] = useState<string | null>(null);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const hostIdRef = useRef(hostCompany.id);

  useEffect(() => {
    if (hostIdRef.current !== hostCompany.id) {
      hostIdRef.current = hostCompany.id;
      setBundle(loadStoredBundle(hostCompany));
      setScenarioIdState('base');
      setLastDelta(null);
      setInspectedNodeId(null);
    }
  }, [hostCompany]);

  useEffect(() => {
    let active = true;
    if (typeof fetch !== 'function') {
      return undefined;
    }
    fetch(`/api/ceo/companies/${encodeURIComponent(hostCompany.id)}/aop`, {
      method: 'GET',
      credentials: 'include',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { company?: unknown; batches?: DataBatchRecord[] } | null) => {
        if (!active || !data?.company) {
          return;
        }
        const checked = aop.Company.safeParse(data.company);
        if (checked.success) {
          const nextBundle: PersistedAopBundle = {
            company: checked.data,
            batches: Array.isArray(data.batches) ? data.batches : [],
          };
          setBundle(nextBundle);
          saveStoredBundle(hostCompany.id, nextBundle);
        }
      })
      .catch(() => {
        /* local state remains active when API is unreachable */
      });
    return () => {
      active = false;
    };
  }, [hostCompany.id]);

  const company = bundle.company;
  const batches = bundle.batches;
  const adapter = useMemo(() => aop.getAdapter(company.archetype), [company.archetype]);

  const result = useMemo(
    () => aop.evaluateCompany(company, { scenarioId }),
    [company, scenarioId],
  );
  const baseResult = useMemo(
    () => aop.evaluateCompany(company, { scenarioId: 'base' }),
    [company],
  );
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

  const impacts = useMemo(
    () => aop.riskImpacts(company, { scenarioId }),
    [company, scenarioId],
  );

  const commitNext = useCallback(
    (nextCompany: CompanyT, nextBatches: DataBatchRecord[], nextScenario: ScenarioId = scenarioId) => {
      const before = aop.evaluateCompany(company, { scenarioId });
      const after = aop.evaluateCompany(nextCompany, { scenarioId: nextScenario });
      const delta = aop.diffResults(before, after);
      if (delta.changed.length > 0 || delta.flips.length > 0) {
        setLastDelta(delta);
      }
      const nextBundle: PersistedAopBundle = { company: nextCompany, batches: nextBatches };
      setBundle(nextBundle);
      saveStoredBundle(hostCompany.id, nextBundle);
      void syncServerModel(hostCompany.id, { company: nextCompany, batches: nextBatches });
    },
    [company, scenarioId, hostCompany.id],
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
        const nextBundle = { company: nextCompany, batches };
        setBundle(nextBundle);
        saveStoredBundle(hostCompany.id, nextBundle);
      }
      const before = aop.evaluateCompany(company, { scenarioId });
      const after = aop.evaluateCompany(nextCompany, { scenarioId: nextId });
      setLastDelta(aop.diffResults(before, after));
      setScenarioIdState(nextId);
    },
    [company, batches, scenarioId, hostCompany.id],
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
      commitNext({ ...company, thresholds: nextThresholds }, batches);
    },
    [company, batches, commitNext],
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
      if (!Number.isFinite(value) || !result.has(nodeId) || !aop.isEditableNodeId(company, nodeId)) {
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
      const nextBundle = { company: nextCompany, batches };
      setBundle(nextBundle);
      saveStoredBundle(hostCompany.id, nextBundle);
      void syncServerModel(hostCompany.id, nextBundle);
    },
    [company, adapter.departments, batches, hostCompany.id],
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
      const nextBundle = { company: nextCompany, batches };
      setBundle(nextBundle);
      saveStoredBundle(hostCompany.id, nextBundle);
      void syncServerModel(hostCompany.id, nextBundle);
      return true;
    },
    [company, batches, hostCompany.id],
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
      const nextBundle = { company: nextCompany, batches };
      setBundle(nextBundle);
      saveStoredBundle(hostCompany.id, nextBundle);
      void syncServerModel(hostCompany.id, nextBundle);
    },
    [company, batches, hostCompany.id],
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
      const nextBundle = { company: nextCompany, batches };
      setBundle(nextBundle);
      saveStoredBundle(hostCompany.id, nextBundle);
      void syncServerModel(hostCompany.id, nextBundle);
    },
    [company, scenarioId, result, batches, hostCompany.id],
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
      const nextCompany: CompanyT = { ...company, signedAopSnapshot: snapshot };
      const nextBundle = { company: nextCompany, batches };
      setBundle(nextBundle);
      saveStoredBundle(hostCompany.id, nextBundle);
      void syncServerModel(hostCompany.id, nextBundle);
    },
    [company, scenarioId, result, batches, hostCompany.id],
  );

  const ingestEightNumbers = useCallback(
    (input: EightNumbersInput) => {
      const batchId = `bat_${Date.now().toString(36)}`;
      const nextCompany = applyEightNumbers(company, input, batchId);
      const batch: DataBatchRecord = {
        id: batchId,
        sourceName: 'Thông tin cơ bản',
        importedAt: new Date().toISOString(),
        rowCount: 8,
        kind: 'eight_numbers',
      };
      setScenarioIdState('base');
      commitNext(nextCompany, [batch, ...batches], 'base');
    },
    [company, batches, commitNext],
  );

  const ingestTabularText = useCallback(
    (sourceName: string, rawText: string): { ok: true; rowCount: number } | { ok: false; error: string } => {
      const parsed = parseDelimitedItems(rawText);
      if (!parsed.ok) {
        return parsed;
      }
      const batchId = `bat_${Date.now().toString(36)}`;
      const nextCompany = applyTabularRows(company, parsed.rows, batchId);
      const batch: DataBatchRecord = {
        id: batchId,
        sourceName: sourceName || 'Tệp bảng tính',
        importedAt: new Date().toISOString(),
        rowCount: parsed.rows.length,
        kind: 'tabular',
      };
      commitNext(nextCompany, [batch, ...batches]);
      return { ok: true, rowCount: parsed.rows.length };
    },
    [company, batches, commitNext],
  );

  const ingestWorkbookBase64 = useCallback(
    async (
      sourceName: string,
      base64: string,
    ): Promise<{ ok: true; rowCount: number } | { ok: false; error: string }> => {
      if (typeof fetch !== 'function') {
        return { ok: false, error: 'Trình duyệt không hỗ trợ kết nối nạp tệp Excel.' };
      }
      try {
        const res = await fetch(`/api/ceo/companies/${encodeURIComponent(hostCompany.id)}/aop/ingest`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ kind: 'xlsx', sourceName, base64 }),
        });
        const data = (await res.json()) as {
          company?: unknown;
          batches?: DataBatchRecord[];
          message?: string;
        };
        if (!res.ok || !data.company) {
          return {
            ok: false,
            error:
              data.message ??
              'Chưa thể nhập số liệu từ tệp Excel. Hãy kiểm tra tệp rồi thử lại.',
          };
        }
        const checked = aop.Company.safeParse(data.company);
        if (!checked.success) {
          return {
            ok: false,
            error: 'Chưa thể nhập số liệu từ tệp Excel. Hãy kiểm tra tệp rồi thử lại.',
          };
        }
        const nextBatches = Array.isArray(data.batches) ? data.batches : batches;
        commitNext(checked.data, nextBatches);
        return { ok: true, rowCount: checked.data.items.length };
      } catch {
        return {
          ok: false,
          error: 'Không kết nối được máy chủ đọc Excel. Anh/chị có thể lưu tệp dưới dạng CSV/TSV để nạp tức thì.',
        };
      }
    },
    [hostCompany.id, batches, commitNext],
  );

  const switchArchetypeStarter = useCallback(
    (archetype: ArchetypeId, customName?: string) => {
      const nextCompany = {
        ...buildStarterForArchetype(archetype, customName),
        id: company.id,
      };
      setScenarioIdState('base');
      commitNext(nextCompany, [], 'base');
    },
    [company.id, commitNext],
  );

  const dismissDelta = useCallback(() => setLastDelta(null), []);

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
      setExpandMonth,
      updateThresholdLimit,
      ingestEightNumbers,
      ingestTabularText,
      ingestWorkbookBase64,
      switchArchetypeStarter,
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
      setExpandMonth,
      updateThresholdLimit,
      ingestEightNumbers,
      ingestTabularText,
      ingestWorkbookBase64,
      switchArchetypeStarter,
    ],
  );

  return <AopGraphContext.Provider value={value}>{children}</AopGraphContext.Provider>;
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

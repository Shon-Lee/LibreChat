import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { DynamicStructuredTool } from '@librechat/agents/langchain/tools';
import {
  CEO_LIMITS,
  CEO_FUNCTIONS,
  CEO_SKILL_MODES,
  ceoLeanIdeaStateSchema,
  ceoWeeklyStatusSchema,
  computePlanMetrics,
  formatCeoContextToon,
  computeWeeklyProgress,
  computeDepartmentRollups,
} from 'librechat-data-provider';
import type {
  CeoPlanDoc,
  CeoWeeklyDoc,
  AgentToolOptions,
  CeoLeanDecisions,
} from 'librechat-data-provider';
import type { CeoScope, CeoMethods } from '@librechat/data-schemas';
import { CEO_MATH_ENGINES, formatMathToon, runCeoMathEngine, detectHardCounters } from '../math';
import { CEO_SKILL_CATALOG, routeConsultingSkill } from '../skills';
import { assignPlanIds, planChangeNote } from '../content';
import { applyPlanDelta } from '../advisor/llm';

export const CEO_TOOL_NAMES: readonly [
  'ceo_get_compact_context',
  'ceo_simulate_scenario',
  'ceo_patch_plan_targets',
  'ceo_toggle_lean_decision',
  'ceo_manage_weekly_tasks',
  'ceo_read_file_numbers_toon',
  'ceo_run_math_engine',
  'ceo_route_consulting_skill',
] = [
  'ceo_get_compact_context',
  'ceo_simulate_scenario',
  'ceo_patch_plan_targets',
  'ceo_toggle_lean_decision',
  'ceo_manage_weekly_tasks',
  'ceo_read_file_numbers_toon',
  'ceo_run_math_engine',
  'ceo_route_consulting_skill',
] as const;

export type CeoToolName = (typeof CEO_TOOL_NAMES)[number];

const rawCeoToolSchemas = {
  ceo_get_compact_context: z.object({
    companyId: z.string().regex(/^[a-f0-9]{24}$/i),
    includeFiles: z.boolean().default(true),
  }),
  ceo_simulate_scenario: z.object({
    companyId: z.string().regex(/^[a-f0-9]{24}$/i),
    cashOnHand: z.number().finite().min(0).optional(),
    monthlyFixedCost: z.number().finite().min(0).optional(),
    resolvedOverlapKeys: z.array(z.string().min(1).max(260)).max(CEO_LIMITS.routines).optional(),
    ideaStates: z.record(z.string().min(1).max(120), ceoLeanIdeaStateSchema).optional(),
    targetBudgetOverrides: z
      .record(z.string().min(1).max(40), z.number().finite().min(0))
      .optional(),
  }),
  ceo_patch_plan_targets: z.object({
    companyId: z.string().regex(/^[a-f0-9]{24}$/i),
    headline: z.string().trim().min(1).max(300).optional(),
    bottleneck: z.string().trim().max(300).optional(),
    targetPatches: z
      .array(
        z.object({
          targetId: z.string().trim().min(1).max(40),
          title: z.string().trim().min(1).max(200).optional(),
          to: z.number().finite().optional(),
          budget: z.number().finite().min(0).optional(),
          ownerRole: z.string().trim().min(1).max(40).optional(),
        }),
      )
      .min(1)
      .max(15),
  }),
  ceo_toggle_lean_decision: z.object({
    companyId: z.string().regex(/^[a-f0-9]{24}$/i),
    toggleOverlapKey: z.string().trim().min(1).max(260).optional(),
    ideaId: z.string().trim().min(1).max(120).optional(),
    ideaState: ceoLeanIdeaStateSchema.optional(),
  }),
  ceo_manage_weekly_tasks: z.object({
    companyId: z.string().regex(/^[a-f0-9]{24}$/i),
    weeklyDocId: z
      .string()
      .regex(/^[a-f0-9]{24}$/i)
      .optional(),
    op: z.enum(['summary', 'accept_all', 'patch_status', 'add_item']),
    itemId: z.string().trim().min(1).max(40).optional(),
    status: ceoWeeklyStatusSchema.optional(),
    newItem: z
      .object({
        function: z.enum(CEO_FUNCTIONS),
        title: z.string().trim().min(1).max(200),
        ownerRole: z.string().trim().min(1).max(40),
        expectedResult: z.string().trim().min(1).max(300),
        hoursLimit: z.number().finite().min(0).max(200),
        moneyLimit: z.number().finite().min(0),
        targetId: z.string().trim().max(40).optional(),
      })
      .optional(),
  }),
  ceo_read_file_numbers_toon: z.object({
    companyId: z.string().regex(/^[a-f0-9]{24}$/i),
    fileId: z
      .string()
      .regex(/^[a-f0-9]{24}$/i)
      .optional(),
  }),
  ceo_run_math_engine: z.object({
    companyId: z.string().regex(/^[a-f0-9]{24}$/i),
    engine: z.enum(CEO_MATH_ENGINES),
    params: z.record(z.string(), z.unknown()).optional(),
  }),
  ceo_route_consulting_skill: z.object({
    companyId: z.string().regex(/^[a-f0-9]{24}$/i),
    query: z.string().trim().min(1).max(4000),
    mode: z.enum(CEO_SKILL_MODES).optional(),
  }),
} as const;

export const ceoToolSchemas: Record<CeoToolName, z.ZodTypeAny> = rawCeoToolSchemas;

const descriptions: Record<CeoToolName, string> = {
  ceo_get_compact_context:
    'Read bound CEO OS company profile, plan, 5-department rollups and workload summary in compact TOON format (~60% fewer tokens).',
  ceo_simulate_scenario:
    'Run deterministic sandbox simulation (cash, burn, runway, 5-dept budgets, role overload & lean savings) without modifying stored data.',
  ceo_patch_plan_targets:
    'Apply compact delta target patches onto a draft plan (auto-forking a new draft if the active plan is locked; never mutates locked records).',
  ceo_toggle_lean_decision:
    'Toggle overlap resolution or lean-org suggestion state on the draft plan and return live recalculated workload metrics.',
  ceo_manage_weekly_tasks:
    'Summarize, bulk-accept, update status, or add an owner-scoped weekly deliverable linked to a yearly target.',
  ceo_read_file_numbers_toon:
    'Read extracted numbers from uploaded Excel/PDF files in compact pipe-delimited TOON rows.',
  ceo_run_math_engine:
    'Run deterministic CEO-Kit v12 financial/operations/game-theory math engine (runway, whale_curve, ackerman, weitzman, rcf, rule_of_five, valuation_roic, forecast_spc).',
  ceo_route_consulting_skill:
    'Route an executive question via 2-tier lazy loading to load only the single matching consulting playbook (~380 tokens) and detect SME rationalizations.',
};

type CeoJsonSchema = ReturnType<typeof zodToJsonSchema<'jsonSchema7'>>;

export const ceoToolDefinitions: Record<
  CeoToolName,
  {
    name: CeoToolName;
    description: string;
    schema: CeoJsonSchema;
    toolType: 'builtin';
    deferLoading: true;
  }
> = Object.fromEntries(
  CEO_TOOL_NAMES.map((name) => [
    name,
    {
      name,
      description: descriptions[name],
      schema: zodToJsonSchema(ceoToolSchemas[name], { $refStrategy: 'none' }),
      toolType: 'builtin' as const,
      deferLoading: true as const,
    },
  ]),
) as Record<
  CeoToolName,
  {
    name: CeoToolName;
    description: string;
    schema: CeoJsonSchema;
    toolType: 'builtin';
    deferLoading: true;
  }
>;

export const isCeoTool: (name: string) => name is CeoToolName = (
  name: string,
): name is CeoToolName => Object.prototype.hasOwnProperty.call(ceoToolSchemas, name);

/**
 * Generates LibreChat `AgentToolOptions` with `defer_loading: true` and programmatic execution
 * (`allowed_callers: ['direct', 'code_execution']`) so turn-start schema cost stays near 0 tokens.
 */
export function buildCeoDeferredToolOptions(): AgentToolOptions {
  return Object.fromEntries(
    CEO_TOOL_NAMES.map((name) => [
      name,
      {
        defer_loading: true,
        allowed_callers: ['direct', 'code_execution'],
      },
    ]),
  );
}

export interface CeoToolDependencies {
  db: CeoMethods;
  now?: () => Date;
}

export interface CeoToolCallerContext {
  userId?: string;
}

async function ensureDraftPlan(
  db: CeoMethods,
  scope: CeoScope,
): Promise<{ draft: CeoPlanDoc | null; lockedExists: boolean }> {
  const state = await db.getCeoPlanState(scope);
  if (state.pendingPlan) {
    return { draft: state.pendingPlan, lockedExists: state.plan?.status === 'locked' };
  }
  if (!state.plan) {
    return { draft: null, lockedExists: false };
  }
  if (state.plan.status === 'draft') {
    return { draft: state.plan, lockedExists: false };
  }
  const forked = (await db.createCeoDoc(scope, {
    kind: 'annual_plan',
    title: state.plan.title,
    content: state.plan.content,
    mode: 'ai',
    seriesId: state.plan.seriesId,
    sourceFileIds: state.plan.sourceFileIds,
    changeNote: 'Bản nháp mới từ Quân sư',
  })) as CeoPlanDoc;
  return { draft: forked, lockedExists: true };
}

export type CeoToolExecutor = (
  name: CeoToolName,
  rawInput: unknown,
  caller: CeoToolCallerContext,
) => Promise<Record<string, unknown>>;

export function createCeoToolExecutor(deps: CeoToolDependencies): CeoToolExecutor {
  const { db } = deps;
  const now = deps.now ?? (() => new Date());

  return async function executeCeoTool(
    name: CeoToolName,
    rawInput: unknown,
    caller: CeoToolCallerContext,
  ): Promise<Record<string, unknown>> {
    if (!caller.userId) {
      return { ok: false, code: 'CEO_UNAUTHORIZED' };
    }
    const schema = ceoToolSchemas[name];
    const parsed = schema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      return { ok: false, code: 'CEO_INVALID' };
    }
    const scope: CeoScope = {
      userId: caller.userId,
      companyId: parsed.data.companyId,
    };
    const company = await db.getCeoCompany(scope);
    if (!company) {
      return { ok: false, code: 'CEO_NOT_FOUND' };
    }

    switch (name) {
      case 'ceo_get_compact_context': {
        const input = parsed.data as z.output<typeof rawCeoToolSchemas.ceo_get_compact_context>;
        const [planState, weekly, files] = await Promise.all([
          db.getCeoPlanState(scope),
          db.getLatestCeoWeekly(scope),
          input.includeFiles ? db.listCeoFiles(scope) : Promise.resolve([]),
        ]);
        const activePlan = planState.pendingPlan ?? planState.plan;
        const toon = formatCeoContextToon({
          today: now().toISOString().slice(0, 10),
          company,
          plan: activePlan ? { status: activePlan.status, content: activePlan.content } : null,
          lockedPlanExists: planState.plan?.status === 'locked',
          files: files.slice(0, 5),
        });
        if (!activePlan) {
          return { ok: true, toon };
        }
        const metrics = computePlanMetrics(activePlan.content, company, weekly?.content);
        const rollups = computeDepartmentRollups(activePlan.content, metrics, weekly?.content);
        const summaryToon = [
          toon,
          `#TONG_HOP:nganSach=${metrics.totalBudget}|chiThang=${metrics.monthlyBurn}|thangDuTien=${metrics.runwayMonths ?? 'null'}|vaiQuaTai=${
            metrics.roles
              .filter((r) => r.status === 'over')
              .map((r) => `${r.key}(${r.loadHours}/${r.capacityHours}g)`)
              .join(',') || '0'
          }|chongCheo=${metrics.overlapHoursPerWeek}g|tietKiem=${metrics.moneySavedPerMonth}/thang+${metrics.hoursSavedPerWeek}g`,
          `#5_PHONG(key|nganSach|gioDinhKy|gioTuan|soViec|quaTai):` +
            rollups
              .map(
                (r) =>
                  `${r.key}|${r.budget}|${r.routineHours}|${r.weeklyHours}|${r.activeTaskCount}|${r.overloaded ? 1 : 0}`,
              )
              .join(';'),
        ].join('\n');
        return { ok: true, toon: summaryToon };
      }

      case 'ceo_simulate_scenario': {
        const input = parsed.data as z.output<typeof rawCeoToolSchemas.ceo_simulate_scenario>;
        const [planState, weekly] = await Promise.all([
          db.getCeoPlanState(scope),
          db.getLatestCeoWeekly(scope),
        ]);
        const active = planState.pendingPlan ?? planState.plan;
        if (!active) {
          return { ok: false, code: 'CEO_NOT_FOUND' };
        }
        const overrides = input.targetBudgetOverrides ?? {};
        const simFunctions = active.content.functions.map((fn) => ({
          ...fn,
          targets: fn.targets.map((tg) =>
            overrides[tg.id] !== undefined ? { ...tg, budget: overrides[tg.id] } : tg,
          ),
        }));
        const decisions: CeoLeanDecisions = {
          resolvedOverlapKeys:
            input.resolvedOverlapKeys ?? active.content.leanDecisions?.resolvedOverlapKeys ?? [],
          ideaStates: input.ideaStates ?? active.content.leanDecisions?.ideaStates ?? {},
        };
        const metrics = computePlanMetrics(
          { ...active.content, functions: simFunctions },
          {
            cashOnHand: input.cashOnHand ?? company.cashOnHand,
            monthlyFixedCost: input.monthlyFixedCost ?? company.monthlyFixedCost,
          },
          weekly?.content,
          decisions,
        );
        const rollups = computeDepartmentRollups(
          { functions: simFunctions },
          metrics,
          weekly?.content,
        );
        return {
          ok: true,
          totalBudget: metrics.totalBudget,
          monthlyBurn: metrics.monthlyBurn,
          runwayMonths: metrics.runwayMonths,
          overlapHoursPerWeek: metrics.overlapHoursPerWeek,
          appliedLeanCount: metrics.appliedLeanCount,
          overloadedRoles: metrics.roles
            .filter((r) => r.status === 'over')
            .map((r) => ({
              key: r.key,
              name: r.name,
              loadHours: r.loadHours,
              cap: r.capacityHours,
            })),
          departments: rollups,
        };
      }

      case 'ceo_patch_plan_targets': {
        const input = parsed.data as z.output<typeof rawCeoToolSchemas.ceo_patch_plan_targets>;
        const { draft } = await ensureDraftPlan(db, scope);
        if (!draft) {
          return { ok: false, code: 'CEO_NOT_FOUND' };
        }
        const merged = applyPlanDelta(draft.content, input);
        const nextContent = assignPlanIds(merged);
        const saved = await db.saveCeoDocContent(scope, draft.id, nextContent, {
          statuses: ['draft'],
          updatedAt: draft.updatedAt,
        });
        if (!saved.ok) {
          return { ok: false, code: saved.error.code };
        }
        const metrics = computePlanMetrics(nextContent, company);
        return {
          ok: true,
          docId: saved.value.id,
          version: saved.value.version,
          status: 'draft',
          changeNote: planChangeNote(draft.content, merged),
          totalBudget: metrics.totalBudget,
          runwayMonths: metrics.runwayMonths,
          cursorTarget: `fn-${nextContent.functions.find((fn) => fn.targets.some((t) => input.targetPatches.some((p) => p.targetId === t.id)))?.key ?? 'sales'}`,
        };
      }

      case 'ceo_toggle_lean_decision': {
        const input = parsed.data as z.output<typeof rawCeoToolSchemas.ceo_toggle_lean_decision>;
        if (!input.toggleOverlapKey && !(input.ideaId && input.ideaState)) {
          return { ok: false, code: 'CEO_INVALID' };
        }
        const { draft } = await ensureDraftPlan(db, scope);
        if (!draft) {
          return { ok: false, code: 'CEO_NOT_FOUND' };
        }
        const resolved = new Set(draft.content.leanDecisions?.resolvedOverlapKeys ?? []);
        const ideaStates = { ...(draft.content.leanDecisions?.ideaStates ?? {}) };
        if (input.toggleOverlapKey) {
          if (resolved.has(input.toggleOverlapKey)) {
            resolved.delete(input.toggleOverlapKey);
          } else {
            resolved.add(input.toggleOverlapKey);
          }
        }
        if (input.ideaId && input.ideaState) {
          if (input.ideaState === 'pending') {
            delete ideaStates[input.ideaId];
          } else {
            ideaStates[input.ideaId] = input.ideaState;
          }
        }
        const nextContent = {
          ...draft.content,
          leanDecisions: { resolvedOverlapKeys: [...resolved], ideaStates },
        };
        const saved = await db.saveCeoDocContent(scope, draft.id, nextContent, {
          statuses: ['draft'],
          updatedAt: draft.updatedAt,
        });
        if (!saved.ok) {
          return { ok: false, code: saved.error.code };
        }
        const weekly = await db.getLatestCeoWeekly(scope);
        const metrics = computePlanMetrics(nextContent, company, weekly?.content);
        return {
          ok: true,
          docId: saved.value.id,
          appliedLeanCount: metrics.appliedLeanCount,
          overlapHoursPerWeek: metrics.overlapHoursPerWeek,
          overloadedRoles: metrics.roles
            .filter((r) => r.status === 'over')
            .map((r) => `${r.key}:${r.loadHours}/${r.capacityHours}g`),
        };
      }

      case 'ceo_manage_weekly_tasks': {
        const input = parsed.data as z.output<typeof rawCeoToolSchemas.ceo_manage_weekly_tasks>;
        const rawDoc = input.weeklyDocId
          ? await db.getCeoDoc(scope, input.weeklyDocId)
          : await db.getLatestCeoWeekly(scope);
        const doc = rawDoc && rawDoc.kind === 'weekly_tasks' ? (rawDoc as CeoWeeklyDoc) : null;
        if (!doc) {
          return { ok: false, code: 'CEO_NOT_FOUND' };
        }
        if (input.op === 'summary') {
          return {
            ok: true,
            docId: doc.id,
            weekOf: doc.content.weekOf,
            progress: computeWeeklyProgress(doc.content),
            itemsToon: doc.content.items
              .map(
                (i) =>
                  `${i.id}|${i.function}|${i.ownerRole}|${i.status}|${i.hoursLimit}g|${i.moneyLimit}|${i.targetId ?? ''}|${i.title}`,
              )
              .join('\n'),
          };
        }
        if (doc.status === 'old') {
          return { ok: false, code: 'CEO_DOC_OLD' };
        }
        let items = doc.content.items;
        if (input.op === 'accept_all') {
          items = items.map((i) => (i.status === 'suggested' ? { ...i, status: 'accepted' } : i));
        } else if (input.op === 'patch_status') {
          if (!input.itemId || !input.status || !items.some((i) => i.id === input.itemId)) {
            return { ok: false, code: 'CEO_INVALID' };
          }
          items = items.map((i) => (i.id === input.itemId ? { ...i, status: input.status! } : i));
        } else if (input.op === 'add_item') {
          if (!input.newItem || items.length >= CEO_LIMITS.weeklyItems) {
            return { ok: false, code: 'CEO_INVALID' };
          }
          const used = new Set(items.map((i) => i.id));
          let idx = items.length + 1;
          while (used.has(`w${idx}`)) idx += 1;
          items = [
            ...items,
            { ...input.newItem, id: `w${idx}`, status: 'accepted', editedByOwner: true },
          ];
        }
        const saved = await db.saveCeoDocContent(
          scope,
          doc.id,
          { ...doc.content, items },
          { statuses: ['draft', 'locked'], updatedAt: doc.updatedAt },
        );
        if (!saved.ok) {
          return { ok: false, code: saved.error.code };
        }
        return {
          ok: true,
          docId: saved.value.id,
          progress: computeWeeklyProgress((saved.value as CeoWeeklyDoc).content),
        };
      }

      case 'ceo_read_file_numbers_toon': {
        const input = parsed.data as z.output<typeof rawCeoToolSchemas.ceo_read_file_numbers_toon>;
        const files = input.fileId
          ? [await db.getCeoFile(scope, input.fileId)].filter(Boolean)
          : (await db.listCeoFiles(scope)).slice(0, 10);
        if (input.fileId && files.length === 0) {
          return { ok: false, code: 'CEO_NOT_FOUND' };
        }
        const toon = files
          .map(
            (f) =>
              `#TEP:${f!.id}|${f!.name}|${f!.readStatus}|${f!.summary}\n` +
              f!.numbers.map((n) => `${n.label}|${n.value}|${n.unit}|${n.where}`).join('\n'),
          )
          .join('\n');
        return { ok: true, count: files.length, toon };
      }

      case 'ceo_run_math_engine': {
        const input = parsed.data as z.output<typeof rawCeoToolSchemas.ceo_run_math_engine>;
        const result = runCeoMathEngine(input.engine, input.params ?? {});
        return {
          ok: true,
          engine: input.engine,
          toon: formatMathToon(input.engine, result),
          result,
        };
      }

      case 'ceo_route_consulting_skill': {
        const input = parsed.data as z.output<typeof rawCeoToolSchemas.ceo_route_consulting_skill>;
        const decision = routeConsultingSkill({ text: input.query, explicitMode: input.mode });
        const entry = decision.matchedSkill ? CEO_SKILL_CATALOG[decision.matchedSkill] : null;
        return {
          ok: true,
          matchedSkill: decision.matchedSkill,
          reason: decision.reason,
          hardCounters: detectHardCounters(input.query),
          playbook: entry?.playbook ?? null,
        };
      }
    }
  };
}

/** Creates a LangChain `DynamicStructuredTool` bound strictly to the authenticated `userId`. */
export function createCeoNativeTool(
  name: CeoToolName,
  deps: CeoToolDependencies,
  caller: CeoToolCallerContext,
): DynamicStructuredTool | null {
  if (!caller.userId) {
    return null;
  }
  const execute = createCeoToolExecutor(deps);
  const fields = {
    name,
    description: descriptions[name],
    func: async (input: unknown) => JSON.stringify(await execute(name, input, caller)),
  };
  const advertised = new DynamicStructuredTool({
    ...fields,
    schema: ceoToolDefinitions[name].schema,
  });
  const runner = new DynamicStructuredTool({ ...fields, schema: {} });
  advertised.call = runner.call.bind(runner);
  return advertised;
}

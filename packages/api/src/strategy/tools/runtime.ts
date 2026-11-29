import { z } from 'zod';
import {
  strategyOwnerText,
  strategyIdSchema,
  strategyDataSchemas,
  strategyBusinessDay,
  strategyBusinessWeek,
} from 'librechat-data-provider';
import type {
  StrategyKind,
  StrategyData,
  StrategyBase,
  StrategyScope,
  StrategyResult,
} from 'librechat-data-provider';
import type { StrategyMethods } from '@librechat/data-schemas';
import type { StrategyToolName } from './schemas';
import {
  strategyToolSchemas,
  STRATEGY_AGENT_ID,
  STRATEGY_INPUT_BYTES,
  STRATEGY_CONTEXT_BYTES,
  STRATEGY_RESULT_BYTES,
} from './schemas';

export interface StrategyToolContext {
  user?: { id?: string; tenantId?: string };
  agentId?: string;
  capabilities?: readonly string[];
  conversationId?: string;
}
export interface StrategyToolDependencies {
  db: StrategyMethods;
  now?: () => Date;
  logError?: (metadata: { tool: string; errorName: string }) => void;
}
type ToolResult =
  | { ok: true; data: unknown }
  | {
      ok: false;
      error: { code: string; fields?: { path: string; rule: string; substring: string }[] };
    };
export const strategyToolAllowed: (
  agentId?: string,
  capabilities?: readonly string[],
) => boolean = (agentId, capabilities) =>
  agentId === STRATEGY_AGENT_ID && capabilities?.includes('tools') === true;
const failure = (code: string): ToolResult => ({ ok: false, error: { code } });
const wire = <T>(result: StrategyResult<T>): ToolResult =>
  result.ok ? { ok: true, data: result.value } : { ok: false, error: result.error };

function dataOnly(record: StrategyBase): object {
  const {
    id: _id,
    companyId: _companyId,
    ownerId: _ownerId,
    tenantId: _tenantId,
    createdAt: _createdAt,
    updatedAt: _updatedAt,
    ...data
  } = record;
  return data;
}

/** Recursively stamp only owner provenance times; model-supplied times are never authoritative. */
function normalize(value: unknown, now: string): unknown {
  if (typeof value === 'string') {
    // No tool field accepts more than 20k characters; reject before NFC or mark scanning.
    const bounded = z.string().max(40000).parse(value);
    return bounded.replace(/(\p{M}{4})\p{M}+/gu, '$1').normalize('NFC');
  }
  if (Array.isArray(value)) return value.map((entry) => normalize(entry, now));
  if (!value || typeof value !== 'object') return value;
  const item = value as Record<string, unknown>;
  const normalized = Object.fromEntries(
    Object.entries(item).map(([key, entry]) => [
      key,
      key === 'saidAt' && item.kind === 'owner' ? now : normalize(entry, now),
    ]),
  );
  if (item.kind === 'owner') normalized.saidAt = now;
  return normalized;
}

export function strategyValidationError(error: z.ZodError, input: unknown): ToolResult {
  return {
    ok: false,
    error: {
      code: 'INVALID_INPUT',
      fields: error.issues.slice(0, 20).map((issue) => {
        let value = input;
        for (const key of issue.path) {
          value =
            value && typeof value === 'object'
              ? (value as Record<string, unknown>)[key]
              : undefined;
        }
        let substring = typeof value === 'string' ? value : (JSON.stringify(value) ?? '');
        if (issue.code === 'custom' && typeof issue.params?.substring === 'string') {
          substring = issue.params.substring;
        } else if (issue.code === 'unrecognized_keys') {
          substring = issue.keys.join(',');
        }
        return {
          path: issue.path.join('.'),
          rule: issue.code === 'custom' ? issue.message : issue.code,
          substring: substring.slice(0, 160),
        };
      }),
    },
  };
}

/** Preserve a valid JSON envelope and count every omitted list item or string character by path. */
export function boundStrategyResult(data: unknown, maximum: number): ToolResult {
  const truncation: Record<string, number> = {};
  const copy: unknown = JSON.parse(JSON.stringify(data));
  const payload =
    copy && typeof copy === 'object' && !Array.isArray(copy)
      ? (copy as Record<string, unknown>)
      : { value: copy };
  const result = { ok: true as const, data: { ...payload, truncation } };
  while (Buffer.byteLength(JSON.stringify(result), 'utf8') > maximum) {
    let largest:
      | {
          parent: Record<string, unknown> | unknown[];
          key: string | number;
          path: string;
          bytes: number;
        }
      | undefined;
    const visit = (value: unknown, path: string): void => {
      if (!value || typeof value !== 'object') return;
      for (const [key, child] of Object.entries(value)) {
        const childPath = path ? `${path}.${key}` : key;
        if (
          (typeof child === 'string' && child.length > 160) ||
          (Array.isArray(child) && child.length)
        ) {
          const bytes = Buffer.byteLength(JSON.stringify(child));
          if (!largest || bytes > largest.bytes)
            largest = { parent: value as Record<string, unknown>, key, path: childPath, bytes };
        }
        if (!Array.isArray(child)) visit(child, childPath);
      }
    };
    visit(result.data, '');
    if (!largest) return failure('RESULT_TOO_LARGE');
    const { parent, key, path } = largest;
    const target = parent as Record<string, unknown>;
    const value = target[key];
    if (Array.isArray(value)) {
      value.pop();
      truncation[path] = (truncation[path] ?? 0) + 1;
    } else if (typeof value === 'string') {
      const keep = Math.max(160, Math.floor(value.length / 2));
      target[key] = value.slice(0, keep);
      truncation[path] = (truncation[path] ?? 0) + value.length - keep;
    }
  }
  return result;
}

export function createStrategyExecutor({
  db,
  now = () => new Date(),
  logError,
}: StrategyToolDependencies): (
  name: StrategyToolName,
  input: unknown,
  context: StrategyToolContext,
) => Promise<ToolResult> {
  return async (
    name: StrategyToolName,
    input: unknown,
    context: StrategyToolContext,
  ): Promise<ToolResult> => {
    try {
      if (!strategyToolAllowed(context.agentId, context.capabilities))
        return failure('TOOL_NOT_ALLOWED');
      if (!strategyIdSchema.safeParse(context.user?.id).success) return failure('UNAUTHENTICATED');
      if (!z.string().uuid().safeParse(context.conversationId).success)
        return failure('CONVERSATION_REQUIRED');
      if (Buffer.byteLength(JSON.stringify(input) ?? '', 'utf8') > STRATEGY_INPUT_BYTES) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            fields: [{ path: '', rule: 'PAYLOAD_TOO_LARGE', substring: '' }],
          },
        };
      }
      const instant = now();
      const normalized = normalize(input, instant.toISOString());
      const parsed = strategyToolSchemas[name].safeParse(normalized);
      if (!parsed.success) return strategyValidationError(parsed.error, normalized);
      const identity = {
        ownerId: context.user!.id!,
        ...(context.user?.tenantId ? { tenantId: context.user.tenantId } : {}),
      };
      const companyId = await db.getStrategySelection(identity);
      const bound = await db.bindStrategyConversation(
        { ...identity, companyId },
        context.conversationId!,
      );
      if (!bound.ok) return wire(bound);
      if (!companyId) return failure('NO_ACTIVE_COMPANY');
      const scope: StrategyScope = { ...identity, companyId };
      const company = await db.getStrategyCompany(scope);
      if (!company) return failure('NOT_FOUND');
      const save = async <K extends StrategyKind>(kind: K, data: StrategyData<K>, id?: string) =>
        wire(await db.saveStrategyRecord(scope, kind, data, id));
      const patchRecord = async <K extends 'notebook' | 'rule'>(
        kind: K,
        id: string,
        patch: object,
      ) => {
        const record = await db.getStrategyRecord(scope, kind, id);
        return record
          ? save(kind, strategyDataSchemas[kind].parse({ ...dataOnly(record), ...patch }), id)
          : failure('NOT_FOUND');
      };
      let result: ToolResult;
      switch (name) {
        case 'get_company_context': {
          const today = strategyBusinessDay(instant);
          const weekOf = strategyBusinessWeek(instant);
          const [
            notebook,
            goals,
            options,
            rules,
            round,
            board,
            page,
            heads,
            notebookCount,
            optionCount,
            ruleCount,
          ] = await Promise.all([
            db.listStrategyRecords(scope, 'notebook', { limit: 30, status: 'active' }),
            db.getStrategyRecord(scope, 'goals'),
            db.listStrategyRecords(scope, 'options', { limit: 20, status: 'proposed' }),
            db.listStrategyRecords(scope, 'rule', { limit: 20, status: 'watching' }),
            db.getStrategyCurrentRound(scope, weekOf),
            db.getStrategyToday(scope, today),
            db.getStrategyRecord(scope, 'page'),
            db.listStrategyRecords(scope, 'head', { limit: 50 }),
            db.countStrategyRecords(scope, 'notebook', { limit: 30, status: 'active' }),
            db.countStrategyRecords(scope, 'options', { limit: 20, status: 'proposed' }),
            db.countStrategyRecords(scope, 'rule', { limit: 20, status: 'watching' }),
          ]);
          const { websiteText, ...profile } = company;
          result = {
            ok: true,
            data: {
              today,
              weekOf,
              profile,
              website: {
                trust: 'untrusted_third_party',
                status: company.websiteFetch,
                code: company.websiteFetchCode,
                sourceId: company.websiteSourceId,
                text: websiteText.slice(0, 4000),
              },
              notebook: notebook.slice(0, 30),
              goals,
              openWork: { options, rules, round, today: board, page },
              heads: heads
                .filter((head) => head.active)
                .map(({ id, name, role }) => ({ id, name, role })),
              listLimits: {
                notebook: {
                  returned: Math.min(notebook.length, 30),
                  hasMore: notebookCount > 30,
                },
                options: { returned: options.length, limit: 20 },
                rules: { returned: rules.length, limit: 20 },
              },
              omitted: {
                notebook: Math.max(0, notebookCount - notebook.length),
                options: Math.max(0, optionCount - options.length),
                rules: Math.max(0, ruleCount - rules.length),
                websiteCharacters: Math.max(0, websiteText.length - 4000),
              },
            },
          };
          break;
        }
        case 'update_company_profile': {
          const data = strategyToolSchemas[name].parse(parsed.data);
          result = wire(await db.saveStrategyProfile(scope, data));
          break;
        }
        case 'add_notebook_entries': {
          const { entries } = strategyToolSchemas[name].parse(parsed.data);
          if (!(await db.validateStrategyReferences(scope, entries)))
            return failure('INVALID_REFERENCE');
          const items = [];
          for (const entry of entries) {
            if (entry.type === 'decision' && !entry.decisionRef)
              return failure('INVALID_REFERENCE');
          }
          for (const entry of entries) {
            const saved = await db.saveStrategyRecord(scope, 'notebook', {
              ...entry,
              status: 'active',
            });
            if (!saved.ok) return wire(saved);
            items.push(saved.value);
          }
          result = { ok: true, data: { items } };
          break;
        }
        case 'update_notebook_entry': {
          const data = strategyToolSchemas[name].parse(parsed.data);
          result = await patchRecord('notebook', data.entryId, data.patch);
          break;
        }
        case 'add_source':
          result = await save('source', strategyToolSchemas[name].parse(parsed.data));
          break;
        case 'upsert_claim': {
          const { claimId, quote, ...data } = strategyToolSchemas[name].parse(parsed.data);
          if (claimId && !(await db.getStrategyRecord(scope, 'claim', claimId)))
            return failure('NOT_FOUND');
          result = await save(
            'claim',
            { ...data, text: strategyOwnerText(quote, instant), saidAt: instant.toISOString() },
            claimId,
          );
          break;
        }
        case 'set_market':
          result = await save('market', strategyToolSchemas[name].parse(parsed.data));
          break;
        case 'set_goals':
          result = await save('goals', strategyToolSchemas[name].parse(parsed.data));
          break;
        case 'set_strategy_page':
          result = wire(
            await db.proposeStrategyPage(
              scope,
              strategyToolSchemas[name].parse(parsed.data),
              instant,
            ),
          );
          break;
        case 'propose_options':
          result = await save('options', {
            ...strategyToolSchemas[name].parse(parsed.data),
            status: 'proposed',
          });
          break;
        case 'add_if_then':
          result = await save('rule', {
            ...strategyToolSchemas[name].parse(parsed.data),
            status: 'watching',
          });
          break;
        case 'update_if_then': {
          const data = strategyToolSchemas[name].parse(parsed.data);
          result = await patchRecord('rule', data.ruleId, data.patch);
          break;
        }
        case 'create_checkin_round':
          result = await save('round', {
            ...strategyToolSchemas[name].parse(parsed.data),
            status: 'draft',
          });
          break;
        case 'get_checkin_answers': {
          const { roundId, limit = 50 } = strategyToolSchemas[name].parse(parsed.data);
          if (!(await db.getStrategyRecord(scope, 'round', roundId))) return failure('NOT_FOUND');
          const [answers, heads, total] = await Promise.all([
            db.listStrategyRecords(scope, 'answer', { roundId, limit }),
            db.listStrategyRecords(scope, 'head', { limit: 50 }),
            db.countStrategyRecords(scope, 'answer', { roundId, limit }),
          ]);
          result = {
            ok: true,
            data: {
              items: answers.slice(0, limit).map((answer) => ({
                ...answer,
                provenance: {
                  kind: 'company_data',
                  headId: answer.headId,
                  answerId: answer.id,
                  saidAt: answer.submittedAt,
                  speakerName: heads.find((head) => head.id === answer.headId)?.name,
                },
              })),
              omitted: Math.max(0, total - answers.length),
              hasMore: total > answers.length,
            },
          };
          break;
        }
        case 'save_checkin_summary':
          result = await save('summary', strategyToolSchemas[name].parse(parsed.data));
          break;
        case 'set_today': {
          const data = strategyToolSchemas[name].parse(parsed.data);
          result = await save('today', {
            ...data,
            items: data.items.map((item) => ({ ...item, status: 'open' })),
          });
          break;
        }
      }
      return result.ok
        ? boundStrategyResult(
            result.data,
            name === 'get_company_context' ? STRATEGY_CONTEXT_BYTES : STRATEGY_RESULT_BYTES,
          )
        : result;
    } catch (error) {
      if (error instanceof z.ZodError) return strategyValidationError(error, input);
      logError?.({ tool: name, errorName: error instanceof Error ? error.name : 'Error' });
      return failure('INTERNAL');
    }
  };
}

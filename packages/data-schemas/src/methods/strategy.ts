import { z } from 'zod';
import { Types } from 'mongoose';
import { isDeepStrictEqual } from 'node:util';
import {
  STRATEGY_LIMITS,
  strategyIdSchema,
  strategyOwnerText,
  strategyOwnerSchemas,
  strategyDataSchemas,
  strategyParts,
  strategyProposalSchema,
  parseStrategyInvariant,
} from 'librechat-data-provider';
import type {
  StrategyKind,
  StrategyData,
  StrategyRecord,
  StrategyIdentity,
  StrategyScope,
  StrategyResult,
  StrategyListOptions,
  StrategyProposal,
} from 'librechat-data-provider';
import type { Model, FilterQuery } from 'mongoose';
import type { StrategyStorage, StrategyOwnerStateStorage } from '~/schema/strategy';
import { strategyModelNames } from '~/models/strategy';
import { createIndexesWithRetry } from '~/utils/retry';

export type StrategyAction =
  | { kind: 'option_decide'; label: 'A' | 'B' | 'C' }
  | { kind: 'option_reject' }
  | { kind: 'page_decide'; parts: (typeof strategyParts)[number][] }
  | { kind: 'round_open' | 'round_close' | 'head_deactivate' }
  | { kind: 'today_status'; itemId: string; status: 'done' | 'dismissed' };

import type { StrategyPublicMethods } from './strategyPublic';
import { createStrategyPublicMethods } from './strategyPublic';

export interface StrategyMethods extends StrategyPublicMethods {
  patchStrategyCompany(
    scope: StrategyScope,
    input: z.infer<typeof strategyOwnerSchemas.companyPatch>,
    previousWebsiteUrl: string | undefined,
    now: Date,
  ): Promise<StrategyResult<StrategyRecord<'company'>>>;
  saveStrategyProfile(
    scope: StrategyScope,
    input: Pick<StrategyData<'company'>, 'profileSummary'> &
      Partial<Pick<StrategyData<'company'>, 'industry' | 'region'>>,
  ): Promise<StrategyResult<StrategyRecord<'company'>>>;
  validateStrategyReferences(scope: StrategyScope, input: object): Promise<boolean>;
  bindStrategyConversation(
    scope: StrategyIdentity & { companyId: string | null },
    conversationId: string,
  ): Promise<StrategyResult<string>>;
  saveStrategyWebsite(
    scope: StrategyScope,
    websiteUrl: string,
    result:
      | { status: 'pending' }
      | { status: 'failed'; code: string }
      | { status: 'ready'; text: string; source: StrategyData<'source'> },
  ): Promise<StrategyRecord<'company'> | null>;
  listStrategyCompanies(
    identity: StrategyIdentity,
    limit: number,
  ): Promise<StrategyRecord<'company'>[]>;
  createStrategyCompany(
    identity: StrategyIdentity,
    data: StrategyData<'company'>,
  ): Promise<StrategyResult<StrategyRecord<'company'>>>;
  getStrategyCompany(scope: StrategyScope): Promise<StrategyRecord<'company'> | null>;
  getStrategySelection(identity: StrategyIdentity): Promise<string | null>;
  setStrategySelection(scope: StrategyScope): Promise<boolean>;
  getStrategyRecord<K extends StrategyKind>(
    scope: StrategyScope,
    kind: K,
    id?: string,
  ): Promise<StrategyRecord<K> | null>;
  listStrategyRecords<K extends StrategyKind>(
    scope: StrategyScope,
    kind: K,
    options: StrategyListOptions,
  ): Promise<StrategyRecord<K>[]>;
  countStrategyRecords(
    scope: StrategyScope,
    kind: StrategyKind,
    options: StrategyListOptions,
  ): Promise<number>;
  saveStrategyRecord<K extends StrategyKind>(
    scope: StrategyScope,
    kind: K,
    data: StrategyData<K>,
    id?: string,
  ): Promise<StrategyResult<StrategyRecord<K>>>;
  deleteStrategyRecord(
    scope: StrategyScope,
    kind: 'notebook' | 'rule' | 'round',
    id: string,
  ): Promise<StrategyResult<boolean>>;
  transitionStrategyRecord(
    scope: StrategyScope,
    kind: 'options' | 'page' | 'round' | 'today' | 'head',
    id: string,
    action: StrategyAction,
    now: Date,
  ): Promise<StrategyResult<boolean>>;
  getStrategyToday(scope: StrategyScope, date: string): Promise<StrategyRecord<'today'> | null>;
  getStrategyCurrentRound(
    scope: StrategyScope,
    weekOf: string,
  ): Promise<StrategyRecord<'round'> | null>;
  proposeStrategyPage(
    scope: StrategyScope,
    input: StrategyProposal,
    now: Date,
  ): Promise<StrategyResult<StrategyRecord<'page'>>>;
}

const failure = (code: string): { ok: false; error: { code: string } } => ({
  ok: false,
  error: { code },
});
const identityFilter = (identity: StrategyIdentity): FilterQuery<StrategyStorage> => ({
  ownerId: strategyIdSchema.parse(identity.ownerId),
  tenantId: identity.tenantId || { $in: [null, ''] },
});
const scopeFilter = (scope: StrategyScope): FilterQuery<StrategyStorage> => ({
  ...identityFilter(scope),
  companyId: strategyIdSchema.parse(scope.companyId),
});

/** The codec is the only boundary accepting the driver's untyped document shape. */
function toRecord<K extends StrategyKind>(kind: K, document: object): StrategyRecord<K> {
  const wire: Record<string, unknown> = JSON.parse(JSON.stringify(document));
  delete wire.goalDecisionRevision;
  const { _id, companyId, ownerId, tenantId, createdAt, updatedAt, ...data } = wire;
  return {
    ...parseStrategyInvariant(strategyDataSchemas[kind], data),
    id: String(_id),
    companyId,
    ownerId,
    ...(tenantId ? { tenantId } : {}),
    createdAt,
    updatedAt,
  } as StrategyRecord<K>;
}

function duplicate(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 11000;
}

export function createStrategyMethods(mongoose: typeof import('mongoose')): StrategyMethods {
  const model = (kind: StrategyKind): Model<StrategyStorage> =>
    mongoose.models[strategyModelNames[kind]];
  const state = mongoose.models.StrategyOwnerState as Model<StrategyOwnerStateStorage>;
  let indexPromise: Promise<unknown> | null = null;
  function ensureIndexes(): Promise<unknown> {
    if (!indexPromise) {
      indexPromise = Promise.all(
        [...Object.values(strategyModelNames).map((name) => mongoose.models[name]), state]
          .filter(
            (entry) =>
              entry.modelName === 'StrategyNotebook' ||
              entry.schema.indexes().some(([, options]) => options.unique),
          )
          .map((entry) => createIndexesWithRetry(entry)),
      ).catch((error: unknown) => {
        indexPromise = null;
        throw error;
      });
    }
    return indexPromise;
  }

  async function getStrategyCompany(
    scope: StrategyScope,
  ): Promise<StrategyRecord<'company'> | null> {
    const company = await model('company')
      .findOne({ ...scopeFilter(scope), _id: scope.companyId })
      .lean();
    return company ? toRecord('company', company) : null;
  }

  /** Owner edits never write a stale snapshot of asynchronously fetched evidence. */
  async function patchStrategyCompany(
    scope: StrategyScope,
    input: Parameters<StrategyMethods['patchStrategyCompany']>[1],
    previousWebsiteUrl: string | undefined,
    now: Date,
  ): Promise<StrategyResult<StrategyRecord<'company'>>> {
    const patch = strategyOwnerSchemas.companyPatch.parse(input);
    const changedUrl = patch.websiteUrl !== undefined && patch.websiteUrl !== previousWebsiteUrl;
    const fields = {
      ...patch,
      ...(patch.ownerDescription !== undefined
        ? {
            ownerSaidAt: now.toISOString(),
            ownerProvenance: strategyOwnerText(patch.ownerDescription, now).provenance,
          }
        : {}),
      ...(changedUrl ? { websiteText: '', websiteFetch: 'pending' } : {}),
    };
    const document = await model('company')
      .findOneAndUpdate(
        {
          ...scopeFilter(scope),
          _id: scope.companyId,
          ...(patch.websiteUrl !== undefined ? { websiteUrl: previousWebsiteUrl ?? null } : {}),
        },
        {
          $set: fields,
          ...(changedUrl ? { $unset: { websiteSourceId: 1, websiteFetchCode: 1 } } : {}),
        },
        { new: true, runValidators: true },
      )
      .lean();
    if (document) return { ok: true, value: toRecord('company', document) };
    return failure((await getStrategyCompany(scope)) ? 'WEBSITE_CHANGED' : 'NOT_FOUND');
  }

  async function saveStrategyProfile(
    scope: StrategyScope,
    input: Parameters<StrategyMethods['saveStrategyProfile']>[1],
  ): Promise<StrategyResult<StrategyRecord<'company'>>> {
    const schema = strategyDataSchemas.company.innerType();
    const data = schema
      .pick({ profileSummary: true })
      .extend({
        industry: schema.shape.industry.optional(),
        region: schema.shape.region.optional(),
      })
      .strict()
      .parse(input);
    if (data.profileSummary && 'provenance' in data.profileSummary)
      return failure('OWNER_DECISION_REQUIRED');
    if (!(await getStrategyCompany(scope))) return failure('NOT_FOUND');
    if (!(await referencesValid(scope, data))) return failure('INVALID_REFERENCE');
    const document = await model('company')
      .findOneAndUpdate(
        { ...scopeFilter(scope), _id: scope.companyId },
        { $set: data },
        { new: true, runValidators: true },
      )
      .lean();
    return document ? { ok: true, value: toRecord('company', document) } : failure('NOT_FOUND');
  }

  async function listStrategyCompanies(
    identity: StrategyIdentity,
    limit: number,
  ): Promise<StrategyRecord<'company'>[]> {
    z.number().int().min(1).max(100).parse(limit);
    const companies = await model('company')
      .find(identityFilter(identity))
      .sort({ updatedAt: -1, _id: -1 })
      .limit(Math.min(limit, STRATEGY_LIMITS.companies))
      .lean();
    return companies.map((company) => toRecord('company', company));
  }

  async function createStrategyCompany(
    identity: StrategyIdentity,
    input: StrategyData<'company'>,
  ): Promise<StrategyResult<StrategyRecord<'company'>>> {
    await ensureIndexes();
    const data = strategyDataSchemas.company.parse(input);
    const filter = identityFilter(identity);
    if ((await model('company').countDocuments(filter)) >= STRATEGY_LIMITS.companies) {
      return failure('LIMIT_REACHED');
    }
    const id = new Types.ObjectId();
    const document = await model('company').create({
      ...data,
      ...identity,
      _id: id,
      companyId: id.toHexString(),
    });
    const retained = await model('company')
      .find(filter)
      .sort({ createdAt: 1, _id: 1 })
      .limit(STRATEGY_LIMITS.companies)
      .select('_id')
      .lean();
    if (!retained.some((company) => String(company._id) === String(id))) {
      await model('company').deleteOne({ ...filter, _id: id, companyId: id.toHexString() });
      return failure('LIMIT_REACHED');
    }
    try {
      await state.findOneAndUpdate(
        filter,
        { $setOnInsert: { ...identity, activeCompanyId: id.toHexString() } },
        { upsert: true, runValidators: true },
      );
    } catch (error) {
      if (!duplicate(error)) {
        throw error;
      }
    }
    return { ok: true, value: toRecord('company', document.toObject()) };
  }

  async function getStrategySelection(identity: StrategyIdentity): Promise<string | null> {
    const selection = await state.findOne(identityFilter(identity)).lean();
    if (!selection?.activeCompanyId) {
      return null;
    }
    return (await getStrategyCompany({ ...identity, companyId: selection.activeCompanyId }))
      ? selection.activeCompanyId
      : null;
  }

  async function setStrategySelection(scope: StrategyScope): Promise<boolean> {
    await ensureIndexes();
    if (!(await getStrategyCompany(scope))) {
      return false;
    }
    const write = (upsert: boolean) =>
      state.findOneAndUpdate(
        identityFilter(scope),
        {
          $set: { activeCompanyId: scope.companyId },
          $setOnInsert: {
            ownerId: scope.ownerId,
            ...(scope.tenantId ? { tenantId: scope.tenantId } : {}),
          },
        },
        { upsert, runValidators: true },
      );
    await write(true).catch((error: unknown) => {
      if (!duplicate(error)) {
        throw error;
      }
      return write(false);
    });
    return true;
  }

  async function bindStrategyConversation(
    scope: StrategyIdentity & { companyId: string | null },
    conversationId: string,
  ): Promise<StrategyResult<string>> {
    await ensureIndexes();
    strategyDataSchemas.binding.parse({ conversationId });
    const key = { ...identityFilter(scope), conversationId };
    const current = await model('binding').findOne(key).lean();
    if (current && String(current.companyId) !== scope.companyId) return failure('COMPANY_CHANGED');
    if (!scope.companyId) return failure('NO_ACTIVE_COMPANY');
    if (!(await getStrategyCompany({ ...scope, companyId: scope.companyId })))
      return failure('NOT_FOUND');
    if (current) return { ok: true, value: scope.companyId };
    const write = (upsert: boolean) =>
      model('binding')
        .findOneAndUpdate(
          key,
          { $setOnInsert: { ...scope, conversationId } },
          { upsert, new: true, runValidators: true },
        )
        .lean();
    const binding = await write(true).catch((error: unknown) => {
      if (!duplicate(error)) throw error;
      return write(false);
    });
    if (!binding) throw new Error('Strategy binding disappeared');
    return String(binding.companyId) === scope.companyId
      ? { ok: true, value: scope.companyId }
      : failure('COMPANY_CHANGED');
  }

  async function getStrategyRecord<K extends StrategyKind>(
    scope: StrategyScope,
    kind: K,
    id?: string,
  ): Promise<StrategyRecord<K> | null> {
    const document = await model(kind)
      .findOne({
        ...scopeFilter(scope),
        ...(kind === 'answer' ? { publicPending: { $ne: true } } : {}),
        ...(id ? { _id: strategyIdSchema.parse(id) } : {}),
      })
      .lean();
    return document ? toRecord(kind, document) : null;
  }

  function recordFilter(
    scope: StrategyScope,
    kind: StrategyKind,
    options: StrategyListOptions,
  ): FilterQuery<StrategyStorage> {
    const statuses: Partial<Record<StrategyKind, readonly [string, ...string[]]>> = {
      notebook: ['active', 'archived'],
      options: ['proposed', 'decided', 'rejected'],
      rule: ['watching', 'triggered', 'retired'],
      round: ['draft', 'open', 'closed'],
    };
    const allowedStatuses = statuses[kind];
    z.object({
      limit: z
        .number()
        .int()
        .min(1)
        .max(kind === 'head' ? STRATEGY_LIMITS.heads : 100),
      status: allowedStatuses ? z.enum(allowedStatuses).optional() : z.never().optional(),
      type:
        kind === 'notebook'
          ? z
              .enum([
                'fact',
                'decision',
                'owner_claim',
                'promise',
                'open_question',
                'owner_preference',
              ])
              .optional()
          : z.never().optional(),
      verdict:
        kind === 'claim'
          ? z.enum(['unchecked', 'true', 'false', 'insufficient']).optional()
          : z.never().optional(),
      roundId: ['answer', 'summary'].includes(kind)
        ? strategyIdSchema.optional()
        : z.never().optional(),
    })
      .strict()
      .parse(options);
    const { status, type, verdict, roundId } = options;
    return {
      ...scopeFilter(scope),
      ...(kind === 'answer' ? { publicPending: { $ne: true } } : {}),
      ...(status ? { status } : {}),
      ...(type ? { type } : {}),
      ...(verdict ? { verdict } : {}),
      ...(roundId ? { roundId: strategyIdSchema.parse(roundId) } : {}),
    };
  }

  async function countStrategyRecords(
    scope: StrategyScope,
    kind: StrategyKind,
    options: StrategyListOptions,
  ): Promise<number> {
    return model(kind).countDocuments(recordFilter(scope, kind, options));
  }

  async function listStrategyRecords<K extends StrategyKind>(
    scope: StrategyScope,
    kind: K,
    options: StrategyListOptions,
  ): Promise<StrategyRecord<K>[]> {
    const documents = await model(kind)
      .find(recordFilter(scope, kind, options))
      .sort(kind === 'head' ? { active: -1, updatedAt: -1, _id: -1 } : { updatedAt: -1, _id: -1 })
      .limit(Math.max(1, Math.min(options.limit, kind === 'head' ? STRATEGY_LIMITS.heads : 100)))
      .lean();
    return documents.map((document) => toRecord(kind, document));
  }

  async function referencesValid(scope: StrategyScope, input: object): Promise<boolean> {
    const refs = new Map<StrategyKind | 'goal', Set<string>>();
    const decisions = new Map<'options' | 'page', Set<string>>();
    const companyData: {
      headId: string;
      speakerName: string;
      saidAt: string;
      answerId?: string;
    }[] = [];
    const add = (kind: StrategyKind | 'goal', id: string) => {
      const ids = refs.get(kind) ?? new Set<string>();
      ids.add(id);
      refs.set(kind, ids);
    };
    const refKinds: Record<string, StrategyKind | 'goal'> = {
      claim: 'claim',
      goal: 'goal',
      options: 'options',
      if_then: 'rule',
      round: 'round',
      notebook: 'notebook',
      strategy: 'page',
    };
    const walk = (value: unknown, key = ''): void => {
      if (Array.isArray(value)) {
        if (key === 'inputSourceIds') {
          value.forEach((id: string) => add('source', id));
        }
        value.forEach((child) => walk(child));
        return;
      }
      if (!value || typeof value !== 'object') {
        return;
      }
      const item = value as Record<string, unknown>;
      if (key === 'decisionRef' && typeof item.id === 'string') {
        const kind = item.kind === 'options' ? 'options' : 'page';
        const ids = decisions.get(kind) ?? new Set<string>();
        ids.add(item.id);
        decisions.set(kind, ids);
      }
      for (const [field, child] of Object.entries(item)) {
        const target: Record<string, StrategyKind | 'goal'> = {
          sourceId: 'source',
          websiteSourceId: 'source',
          headId: 'head',
          answerId: 'answer',
          roundId: 'round',
          goalId: 'goal',
        };
        if (target[field] && typeof child === 'string') {
          add(target[field], child);
        }
        if (
          field === 'id' &&
          typeof child === 'string' &&
          typeof item.kind === 'string' &&
          refKinds[item.kind]
        ) {
          add(refKinds[item.kind], child);
        }
        walk(child, field);
      }
      if (item.kind === 'company_data') {
        companyData.push(item as (typeof companyData)[number]);
      }
    };
    walk(input);
    if ('bottleneck' in input && 'goals' in input) {
      const page = strategyDataSchemas.page.parse(input);
      for (const id of [
        ...(page.goals.proposal?.content ?? []),
        ...(page.goals.decided?.content ?? []),
      ]) {
        add('goal', id);
      }
    }
    const checks = await Promise.all(
      [...refs].map(async ([kind, ids]) => {
        if (kind === 'goal') {
          const goals = await getStrategyRecord(scope, 'goals');
          return [...ids].every((id) => goals?.goals.some((goal) => goal.id === id));
        }
        return (
          (await model(kind).countDocuments({ ...scopeFilter(scope), _id: { $in: [...ids] } })) ===
          ids.size
        );
      }),
    );
    if (checks.some((valid) => !valid)) {
      return false;
    }
    const decisionChecks = await Promise.all(
      [...decisions].map(async ([kind, ids]) => {
        const documents = await model(kind)
          .find({ ...scopeFilter(scope), _id: { $in: [...ids] } })
          .lean();
        return (
          documents.length === ids.size &&
          documents.every((document) => {
            if (kind === 'options') return toRecord('options', document).status === 'decided';
            const page = toRecord('page', document);
            return strategyParts.some((part) => page[part].decided);
          })
        );
      }),
    );
    if (decisionChecks.some((valid) => !valid)) return false;
    const headIds = [...new Set(companyData.map((entry) => entry.headId))];
    const answerIds = [
      ...new Set(companyData.flatMap((entry) => (entry.answerId ? [entry.answerId] : []))),
    ];
    const [heads, answers] = companyData.length
      ? await Promise.all([
          model('head')
            .find({ ...scopeFilter(scope), _id: { $in: headIds } })
            .lean(),
          model('answer')
            .find({
              ...scopeFilter(scope),
              $or: [
                { _id: { $in: answerIds }, publicPending: { $ne: true } },
                {
                  headId: { $in: headIds },
                  submittedAt: { $in: companyData.map((entry) => new Date(entry.saidAt)) },
                },
              ],
            })
            .lean(),
        ])
      : [[], []];
    const headMap = new Map(heads.map((head) => [String(head._id), toRecord('head', head)]));
    const answerMap = new Map(
      answers.map((answer) => [String(answer._id), toRecord('answer', answer)]),
    );
    const submitted = new Set(
      [...answerMap.values()].map((answer) => `${answer.headId}:${Date.parse(answer.submittedAt)}`),
    );
    for (const provenance of companyData) {
      const head = headMap.get(provenance.headId);
      if (head?.name !== provenance.speakerName) {
        return false;
      }
      if (provenance.answerId) {
        const answer = answerMap.get(provenance.answerId);
        if (
          answer?.headId !== provenance.headId ||
          Date.parse(answer.submittedAt) !== Date.parse(provenance.saidAt)
        ) {
          return false;
        }
      } else if (!submitted.has(`${provenance.headId}:${Date.parse(provenance.saidAt)}`)) {
        return false;
      }
    }
    return true;
  }

  async function saveStrategyRecord<K extends StrategyKind>(
    scope: StrategyScope,
    kind: K,
    input: StrategyData<K>,
    id?: string,
  ): Promise<StrategyResult<StrategyRecord<K>>> {
    await ensureIndexes();
    if (kind === 'binding') return failure('BINDING_REQUIRED');
    if (kind === 'page') {
      return failure('PROPOSAL_REQUIRED');
    }
    if (!(await getStrategyCompany(scope))) {
      return failure('NOT_FOUND');
    }
    const data = strategyDataSchemas[kind].parse(input);
    const checkOwnerText = (value: unknown): boolean => {
      if (Array.isArray(value)) return value.every(checkOwnerText);
      if (!value || typeof value !== 'object') return true;
      const item = value as Record<string, unknown>;
      if (typeof item.text === 'string' && item.provenance && typeof item.provenance === 'object') {
        const provenance = item.provenance as Record<string, unknown>;
        if (provenance.kind === 'owner' && provenance.quote !== item.text) return false;
      }
      return Object.values(item).every(checkOwnerText);
    };
    if (!checkOwnerText(data)) return failure('OWNER_QUOTE_MISMATCH');
    if (kind === 'options') {
      const options = strategyDataSchemas.options.parse(data);
      if (
        options.status !== 'proposed' ||
        options.decidedLabel ||
        options.decidedBy ||
        options.decidedAt
      ) {
        return failure('OWNER_DECISION_REQUIRED');
      }
    }
    if (!(await referencesValid(scope, data))) {
      return failure('INVALID_REFERENCE');
    }
    const filter = scopeFilter(scope);
    let goalDecisionRevision: number | null = null;
    let existingGoals = false;
    const singleton = ['company', 'market', 'goals', 'summary', 'today'].includes(kind);
    if (kind === 'company' && (!id || id !== scope.companyId)) {
      return failure('NOT_FOUND');
    }
    if (
      kind === 'head' &&
      strategyDataSchemas.head.parse(data).active &&
      (!id || !(await getStrategyRecord(scope, 'head', id))?.active) &&
      (await model(kind).countDocuments({ ...filter, active: true })) >= STRATEGY_LIMITS.heads
    ) {
      return failure('LIMIT_REACHED');
    }
    if (kind === 'goals') {
      const stored = await model('goals').findOne(filter).select('+goalDecisionRevision').lean();
      existingGoals = Boolean(stored);
      goalDecisionRevision = stored?.goalDecisionRevision ?? null;
      const previous = stored ? toRecord('goals', stored) : null;
      const nextGoals = new Map(
        strategyDataSchemas.goals.parse(data).goals.map((goal) => [goal.id, goal]),
      );
      const removed =
        previous?.goals.filter((goal) => !nextGoals.has(goal.id)).map((goal) => goal.id) ?? [];
      // Status and progress are observations; terms of a submitted or signed goal require a new decision.
      const terms = ({
        status: _status,
        progress: _progress,
        ...rest
      }: StrategyData<'goals'>['goals'][number]) => rest;
      const revised =
        previous?.goals.flatMap((old) => {
          const next = nextGoals.get(old.id);
          return next && !isDeepStrictEqual(terms(old), terms(next)) ? [old.id] : [];
        }) ?? [];
      if (
        revised.length &&
        (await model('page').exists({
          ...filter,
          $or: [
            { 'goals.proposal.content': { $in: revised } },
            { 'goals.decided.content': { $in: revised } },
          ],
        }))
      )
        return failure('OWNER_DECISION_REQUIRED');
      if (removed.length) {
        const referenced = await Promise.all([
          model('today').exists({
            ...filter,
            items: { $elemMatch: { 'ref.kind': 'goal', 'ref.id': { $in: removed } } },
          }),
          model('page').exists({
            ...filter,
            $or: [
              { 'goals.proposal.content': { $in: removed } },
              { 'goals.decided.content': { $in: removed } },
            ],
          }),
          model('summary').exists({ ...filter, 'perGoal.goalId': { $in: removed } }),
        ]);
        if (referenced.some(Boolean)) {
          return failure('REFERENCED');
        }
      }
    }
    if (kind === 'notebook') {
      const note = strategyDataSchemas.notebook.parse(data);
      if (note.type === 'decision') {
        if (!note.decisionRef) {
          return failure('INVALID_REFERENCE');
        }
        const decision =
          note.decisionRef.kind === 'options'
            ? await getStrategyRecord(scope, 'options', note.decisionRef.id)
            : await getStrategyRecord(scope, 'page', note.decisionRef.id);
        if (
          !decision ||
          ('status' in decision
            ? decision.status !== 'decided'
            : !strategyParts.some((part) => decision[part].decided))
        ) {
          return failure('INVALID_REFERENCE');
        }
      }
    }
    if (kind === 'round') {
      const round = strategyDataSchemas.round.parse(data);
      if (round.status !== 'draft') return failure('OWNER_DECISION_REQUIRED');
      const heads = round.questions.map((group) => group.headId);
      if (
        (await model('head').countDocuments({ ...filter, _id: { $in: heads }, active: true })) !==
        heads.length
      ) {
        return failure('INVALID_REFERENCE');
      }
      if (id && (await getStrategyRecord(scope, 'round', id))?.status !== 'draft') {
        return failure('ROUND_NOT_DRAFT');
      }
    }
    if (kind === 'answer') {
      const answer = strategyDataSchemas.answer.parse(data);
      const round = await getStrategyRecord(scope, 'round', answer.roundId);
      const assigned =
        round?.questions
          .find((group) => group.headId === answer.headId)
          ?.items.map((item) => item.id) ?? [];
      const ids = answer.answers.map((item) => item.questionId);
      if (
        new Set(ids).size !== ids.length ||
        ids.some((questionId) => !assigned.includes(questionId))
      ) {
        return failure('INVALID_REFERENCE');
      }
    }
    const key: FilterQuery<StrategyStorage> = {
      ...filter,
      ...(kind === 'goals'
        ? { goalDecisionRevision: goalDecisionRevision ?? { $exists: false } }
        : {}),
      ...(id ? { _id: strategyIdSchema.parse(id) } : {}),
    };
    if (kind === 'today') {
      key.date = strategyDataSchemas.today.parse(data).date;
    }
    if (kind === 'summary') {
      key.roundId = strategyDataSchemas.summary.parse(data).roundId;
    }
    if (kind === 'round' && id) {
      key.status = 'draft';
    }
    if (kind === 'options' && id) {
      key.status = 'proposed';
    }
    const unset: Record<string, 1> = {};
    if (kind === 'company') {
      const profile = strategyDataSchemas.company.parse(data);
      if (profile.websiteSourceId === undefined) {
        unset.websiteSourceId = 1;
      }
      if (profile.websiteFetchCode === undefined) {
        unset.websiteFetchCode = 1;
      }
    }
    if (kind === 'head' && !('email' in data)) {
      unset.email = 1;
    }
    try {
      let document;
      if (id || singleton) {
        const write = (upsert: boolean) =>
          model(kind)
            .findOneAndUpdate(
              key,
              {
                $set: data,
                ...(Object.keys(unset).length ? { $unset: unset } : {}),
                ...(!id
                  ? {
                      $setOnInsert: {
                        ownerId: scope.ownerId,
                        companyId: scope.companyId,
                        ...(scope.tenantId ? { tenantId: scope.tenantId } : {}),
                      },
                    }
                  : {}),
              },
              { new: true, upsert, runValidators: true },
            )
            .lean();
        if (kind === 'today') {
          // Merge owner statuses inside the atomic update, including racing status transitions.
          const cast = new (model(kind))({ ...data, ...scope }).toObject();
          const { _id: _generatedId, ...fields } = cast;
          const writeToday = (upsert: boolean) =>
            model(kind)
              .findOneAndUpdate(
                key,
                [
                  {
                    $set: {
                      ...Object.fromEntries(
                        Object.entries(fields)
                          .filter(([field]) => field !== 'items')
                          .map(([field, value]) => [field, { $literal: value }]),
                      ),
                      createdAt: { $ifNull: ['$createdAt', '$$NOW'] },
                      items: {
                        $map: {
                          input: { $literal: cast.items },
                          as: 'item',
                          in: {
                            $mergeObjects: [
                              '$$item',
                              {
                                status: {
                                  $ifNull: [
                                    {
                                      $getField: {
                                        field: 'status',
                                        input: {
                                          $arrayElemAt: [
                                            {
                                              $filter: {
                                                input: { $ifNull: ['$items', []] },
                                                as: 'saved',
                                                cond: { $eq: ['$$saved.id', '$$item.id'] },
                                              },
                                            },
                                            0,
                                          ],
                                        },
                                      },
                                    },
                                    'open',
                                  ],
                                },
                              },
                            ],
                          },
                        },
                      },
                    },
                  },
                ],
                { new: true, upsert, updatePipeline: true },
              )
              .lean();
          document = await writeToday(!id).catch((error: unknown) => {
            if (!duplicate(error) || id) {
              throw error;
            }
            return writeToday(false);
          });
        } else {
          document = await write(!id && !existingGoals).catch((error: unknown) => {
            if (!duplicate(error) || id || !singleton) {
              throw error;
            }
            return write(false);
          });
        }
      } else {
        document = (await model(kind).create({ ...data, ...scope })).toObject();
      }
      if (!document) {
        if (kind === 'goals' && !id) return failure('OWNER_DECISION_REQUIRED');
        if (kind === 'round') {
          return failure('ROUND_NOT_DRAFT');
        }
        return failure(kind === 'options' ? 'ALREADY_DECIDED' : 'NOT_FOUND');
      }
      const result = toRecord(kind, document);
      if (kind === 'head' && strategyDataSchemas.head.parse(data).active) {
        const retained = await model(kind)
          .find({ ...filter, active: true })
          .sort({ createdAt: 1, _id: 1 })
          .limit(STRATEGY_LIMITS.heads)
          .select('_id')
          .lean();
        if (!retained.some((head) => String(head._id) === result.id)) {
          if (id) {
            await model(kind).updateOne({ ...filter, _id: result.id }, { $set: { active: false } });
          } else {
            await model(kind).deleteOne({ ...filter, _id: result.id });
          }
          return failure('LIMIT_REACHED');
        }
      }
      if (kind === 'notebook') {
        const excess = await model(kind)
          .find({ ...filter, status: 'active' })
          .sort({ date: -1, _id: -1 })
          .skip(STRATEGY_LIMITS.notebookActive)
          .select('_id')
          .lean();
        if (excess.length) {
          await model(kind).updateMany(
            { ...filter, _id: { $in: excess.map((note) => note._id) }, status: 'active' },
            { $set: { status: 'archived' } },
            { runValidators: true },
          );
          if (excess.some((entry) => String(entry._id) === result.id)) {
            const archived = await getStrategyRecord(scope, kind, result.id);
            if (!archived) {
              throw new Error('Archived Strategy note disappeared');
            }
            return { ok: true, value: archived };
          }
        }
      }
      return { ok: true, value: result };
    } catch (error) {
      if (duplicate(error)) {
        return failure(kind === 'round' ? 'ROUND_EXISTS' : 'ALREADY_EXISTS');
      }
      throw error;
    }
  }

  async function deleteStrategyRecord(
    scope: StrategyScope,
    kind: 'notebook' | 'rule' | 'round',
    id: string,
  ): Promise<StrategyResult<boolean>> {
    const current = await getStrategyRecord(scope, kind, id);
    if (!current) {
      return failure('NOT_FOUND');
    }
    const refKind = { notebook: 'notebook', rule: 'if_then', round: 'round' }[kind];
    if (
      await model('today').exists({
        ...scopeFilter(scope),
        items: { $elemMatch: { 'ref.kind': refKind, 'ref.id': id } },
      })
    ) {
      return failure('REFERENCED');
    }
    if (kind === 'round') {
      const dependents = await Promise.all([
        model('answer').exists({ ...scopeFilter(scope), roundId: id }),
        model('summary').exists({ ...scopeFilter(scope), roundId: id }),
      ]);
      if (dependents.some(Boolean)) {
        return failure('REFERENCED');
      }
    }
    const deleted = await model(kind).deleteOne({
      ...scopeFilter(scope),
      _id: id,
      ...(kind === 'round' ? { status: 'draft' } : {}),
    });
    return deleted.deletedCount
      ? { ok: true, value: true }
      : failure(kind === 'round' ? 'ROUND_NOT_DRAFT' : 'NOT_FOUND');
  }

  async function transitionStrategyRecord(
    scope: StrategyScope,
    kind: 'options' | 'page' | 'round' | 'today' | 'head',
    id: string,
    action: StrategyAction,
    now: Date,
  ): Promise<StrategyResult<boolean>> {
    await ensureIndexes();
    const current = await getStrategyRecord(scope, kind, id);
    if (!current) {
      return failure('NOT_FOUND');
    }
    const filter: FilterQuery<StrategyStorage> = { ...scopeFilter(scope), _id: id };
    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};
    let code = 'ALREADY_DECIDED';
    if (
      kind === 'options' &&
      (action.kind === 'option_decide' || action.kind === 'option_reject')
    ) {
      filter.status = 'proposed';
      set.status = action.kind === 'option_decide' ? 'decided' : 'rejected';
      if (action.kind === 'option_decide') {
        if (
          !('options' in current) ||
          !current.options.some((option) => option.label === action.label)
        ) {
          return failure('INVALID_REFERENCE');
        }
        filter['options.label'] = action.label;
        Object.assign(set, {
          decidedLabel: action.label,
          decidedAt: now,
          decidedBy: scope.ownerId,
        });
      }
    } else if (kind === 'page' && action.kind === 'page_decide') {
      if (!('bottleneck' in current)) {
        throw new Error('Invalid Strategy page');
      }
      const page = current;
      for (const part of action.parts) {
        const proposal = page[part].proposal;
        if (!proposal) {
          return failure('ALREADY_DECIDED');
        }
        if (part === 'goals' && page.goals.proposal?.content.length) {
          // On standalone Mongo the page and goals live in different documents. Invalidate
          // writers that checked references before this proposal existed, before signing it.
          const locked = await model('goals').updateOne(
            { ...scopeFilter(scope), 'goals.id': { $all: page.goals.proposal.content } },
            { $inc: { goalDecisionRevision: 1 } },
          );
          if (!locked.matchedCount) return failure('INVALID_REFERENCE');
        }
        filter[`${part}.proposal.proposedAt`] = new Date(proposal.proposedAt);
        filter[`${part}.proposal.content`] = proposal.content;
        set[`${part}.decided`] = {
          content: proposal.content,
          decidedAt: now,
          decidedBy: scope.ownerId,
        };
        unset[`${part}.proposal`] = 1;
      }
    } else if (
      kind === 'round' &&
      (action.kind === 'round_open' || action.kind === 'round_close')
    ) {
      filter.status = action.kind === 'round_open' ? 'draft' : 'open';
      if (action.kind === 'round_open') {
        filter.closesAt = { $gt: now };
      }
      set.status = action.kind === 'round_open' ? 'open' : 'closed';
      code = action.kind === 'round_open' ? 'ROUND_NOT_DRAFT' : 'ROUND_NOT_OPEN';
    } else if (kind === 'today' && action.kind === 'today_status') {
      filter.items = { $elemMatch: { id: action.itemId, status: 'open' } };
      set['items.$.status'] = action.status;
      code = 'ITEM_NOT_OPEN';
    } else if (kind === 'head' && action.kind === 'head_deactivate') {
      if ('active' in current && !current.active) {
        return { ok: true, value: true };
      }
      filter.active = true;
      Object.assign(set, { active: false, revokedAt: now });
      unset.tokenHash = 1;
    } else {
      throw new Error('Invalid Strategy transition');
    }
    try {
      const updated = await model(kind)
        .findOneAndUpdate(
          filter,
          { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
          { runValidators: true },
        )
        .lean();
      if (!updated && kind === 'round' && action.kind === 'round_open') {
        const round = await getStrategyRecord(scope, 'round', id);
        if (round?.status === 'draft' && Date.parse(round.closesAt) <= now.valueOf()) {
          return failure('ROUND_EXPIRED');
        }
      }
      return updated ? { ok: true, value: true } : failure(code);
    } catch (error) {
      if (duplicate(error)) {
        return failure('OPEN_ROUND_EXISTS');
      }
      throw error;
    }
  }

  async function getStrategyToday(
    scope: StrategyScope,
    date: string,
  ): Promise<StrategyRecord<'today'> | null> {
    const document = await model('today')
      .findOne({ ...scopeFilter(scope), date: { $lte: date } })
      .sort({ date: -1 })
      .lean();
    return document ? toRecord('today', document) : null;
  }

  async function getStrategyCurrentRound(
    scope: StrategyScope,
    weekOf: string,
  ): Promise<StrategyRecord<'round'> | null> {
    const open = await model('round')
      .findOne({ ...scopeFilter(scope), status: 'open' })
      .lean();
    if (open) {
      return toRecord('round', open);
    }
    const document = await model('round')
      .findOne({ ...scopeFilter(scope), weekOf: { $lte: weekOf } })
      .sort({ weekOf: -1, _id: -1 })
      .lean();
    return document ? toRecord('round', document) : null;
  }

  async function proposeStrategyPage(
    scope: StrategyScope,
    input: StrategyProposal,
    now: Date,
  ): Promise<StrategyResult<StrategyRecord<'page'>>> {
    await ensureIndexes();
    if (!(await getStrategyCompany(scope))) {
      return failure('NOT_FOUND');
    }
    const proposals = strategyProposalSchema.parse(input);
    const set: Record<string, unknown> = {};
    const initial: Record<string, object> = {};
    const candidate = { bottleneck: {}, direction: {}, notDoing: {}, goals: {} };
    for (const part of strategyParts) {
      if (proposals[part] !== undefined) {
        const proposal = { content: proposals[part], proposedAt: now.toISOString() };
        set[`${part}.proposal`] = proposal;
        Object.assign(candidate, { [part]: { proposal } });
      } else {
        initial[part] = {};
      }
    }
    if (!(await referencesValid(scope, candidate))) {
      return failure('INVALID_REFERENCE');
    }
    const write = (upsert: boolean) =>
      model('page')
        .findOneAndUpdate(
          scopeFilter(scope),
          {
            $set: set,
            $setOnInsert: {
              ...initial,
              ownerId: scope.ownerId,
              companyId: scope.companyId,
              ...(scope.tenantId ? { tenantId: scope.tenantId } : {}),
            },
          },
          { upsert, new: true, runValidators: true },
        )
        .lean();
    const document = await write(true).catch((error: unknown) => {
      if (!duplicate(error)) {
        throw error;
      }
      return write(false);
    });
    if (!document) {
      throw new Error('Strategy page write returned no document');
    }
    return { ok: true, value: toRecord('page', document) };
  }

  /** Update website fields only; late jobs cannot overwrite a changed URL or owner text. */
  async function saveStrategyWebsite(
    scope: StrategyScope,
    websiteUrl: string,
    result: Parameters<StrategyMethods['saveStrategyWebsite']>[2],
  ): Promise<StrategyRecord<'company'> | null> {
    const key = {
      ...scopeFilter(scope),
      _id: scope.companyId,
      websiteUrl,
      ...(result.status !== 'pending' ? { websiteFetch: 'pending' } : {}),
    };
    const previous = await model('company').findOne(key).lean();
    if (!previous) return null;
    let sourceId: string | undefined;
    let source: StrategyData<'source'> | undefined;
    if (result.status === 'ready') {
      source = strategyDataSchemas.source.parse(result.source);
      sourceId = new Types.ObjectId().toHexString();
    } else if (result.status === 'failed') {
      z.enum([
        'BLOCKED_ADDRESS',
        'INVALID_URL',
        'SOCIAL_LINK',
        'DNS',
        'TIMEOUT',
        'TOO_LARGE',
        'BAD_TYPE',
        'HTTP_ERROR',
        'REDIRECT_LIMIT',
        'BUSY',
        'RATE_LIMITED',
        'INTERNAL',
      ]).parse(result.code);
    }
    const fields = {
      websiteFetch: result.status,
      ...(result.status === 'ready' ? { websiteText: result.text } : {}),
      ...(sourceId ? { websiteSourceId: sourceId } : {}),
      ...(result.status === 'failed' ? { websiteFetchCode: result.code } : {}),
    };
    // Validate the complete candidate, while the write touches only website evidence fields.
    const { websiteFetchCode: _code, ...current } = toRecord('company', previous);
    const {
      id: _id,
      companyId: _company,
      ownerId: _owner,
      tenantId: _tenant,
      createdAt: _created,
      updatedAt: _updated,
      ...data
    } = current;
    strategyDataSchemas.company.parse({ ...data, ...fields });
    if (source && sourceId) {
      await model('source').create({ _id: sourceId, ...scope, ...source });
    }
    const document = await model('company')
      .findOneAndUpdate(
        key,
        {
          $set: fields,
          $unset: {
            ...(result.status !== 'failed' ? { websiteFetchCode: 1 } : {}),
          },
        },
        { new: true, runValidators: true },
      )
      .lean();
    if (!document && sourceId) {
      await model('source').deleteOne({ ...scopeFilter(scope), _id: sourceId });
    }
    return document ? toRecord('company', document) : null;
  }

  return {
    ...createStrategyPublicMethods(mongoose),
    getStrategyCurrentRound,
    listStrategyCompanies,
    createStrategyCompany,
    getStrategyCompany,
    saveStrategyProfile,
    patchStrategyCompany,
    getStrategySelection,
    setStrategySelection,
    getStrategyRecord,
    listStrategyRecords,
    countStrategyRecords,
    saveStrategyRecord,
    deleteStrategyRecord,
    transitionStrategyRecord,
    getStrategyToday,
    proposeStrategyPage,
    saveStrategyWebsite,
    bindStrategyConversation,
    validateStrategyReferences: referencesValid,
  };
}

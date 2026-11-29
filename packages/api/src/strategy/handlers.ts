import { z } from 'zod';
import {
  strategyOwnerText,
  strategyOwnerSchemas,
  strategyDataSchemas,
  strategyIdSchema,
  strategyDaySchema,
  strategyListSchema,
  strategyBusinessDay,
  strategyBusinessWeek,
  parseStrategyInvariant,
  strategyRoundWindowSchema,
} from 'librechat-data-provider';
import type {
  StrategyKind,
  StrategyScope,
  StrategyBase,
  StrategyResult,
  StrategyListOptions,
} from 'librechat-data-provider';
import type { StrategyMethods, StrategyAction } from '@librechat/data-schemas';
import type { Request, Response, RequestHandler } from 'express';
import type { WebsiteService } from './websiteService';
import { strategyPrivateDto } from './public';

export type StrategyOperation =
  | 'companies'
  | 'companyCreate'
  | 'companyPatch'
  | 'websiteRefresh'
  | 'selection'
  | 'select'
  | 'overview'
  | 'notebook'
  | 'notebookPatch'
  | 'notebookDelete'
  | 'source'
  | 'claims'
  | 'claimCreate'
  | 'market'
  | 'goals'
  | 'page'
  | 'pageDecide'
  | 'options'
  | 'optionCreate'
  | 'optionDecide'
  | 'optionReject'
  | 'rules'
  | 'ruleCreate'
  | 'rulePatch'
  | 'ruleDelete'
  | 'heads'
  | 'headCreate'
  | 'headPatch'
  | 'headDelete'
  | 'rounds'
  | 'roundCreate'
  | 'roundPatch'
  | 'roundDelete'
  | 'roundOpen'
  | 'roundClose'
  | 'answers'
  | 'summary'
  | 'today'
  | 'todayPatch';

export interface StrategyHandlerDependencies {
  db: StrategyMethods;
  now?: () => Date;
  website: WebsiteService;
  logError: (metadata: {
    operation: StrategyOperation;
    ownerId: string;
    companyId?: string;
    errorName: string;
    mongoCode?: number;
  }) => void;
}

interface StrategyRequest extends Request {
  user?: { id?: string; tenantId?: string };
}
const scopeParams = z.object({ companyId: strategyIdSchema }).strict();
const empty = strategyOwnerSchemas.empty;
const itemParams = (key: string) => scopeParams.extend({ [key]: strategyIdSchema }).strict();
const dateQuery = z.object({ date: strategyDaySchema.optional() }).strict();
const listQueries = {
  notebook: strategyListSchema.extend({
    status: z.enum(['active', 'archived']).optional(),
    type: z
      .enum(['fact', 'decision', 'owner_claim', 'promise', 'open_question', 'owner_preference'])
      .optional(),
  }),
  claims: strategyListSchema.extend({
    verdict: z.enum(['unchecked', 'true', 'false', 'insufficient']).optional(),
  }),
  options: strategyListSchema.extend({
    status: z.enum(['proposed', 'decided', 'rejected']).optional(),
  }),
  rules: strategyListSchema.extend({
    status: z.enum(['watching', 'triggered', 'retired']).optional(),
  }),
  rounds: strategyListSchema.extend({ status: z.enum(['draft', 'open', 'closed']).optional() }),
  heads: strategyListSchema.extend({
    limit: strategyListSchema.shape.limit.pipe(z.number().max(50)),
  }),
  answers: strategyListSchema,
  goals: strategyListSchema,
};
const itemKeys: Partial<Record<StrategyOperation, string>> = {
  notebookPatch: 'entryId',
  notebookDelete: 'entryId',
  source: 'sourceId',
  optionDecide: 'optionId',
  optionReject: 'optionId',
  rulePatch: 'ruleId',
  ruleDelete: 'ruleId',
  headPatch: 'headId',
  headDelete: 'headId',
  roundPatch: 'roundId',
  roundDelete: 'roundId',
  roundOpen: 'roundId',
  roundClose: 'roundId',
  answers: 'roundId',
  summary: 'roundId',
};
const bodies: Partial<Record<StrategyOperation, z.ZodTypeAny>> = {
  companyCreate: strategyOwnerSchemas.companyCreate,
  companyPatch: strategyOwnerSchemas.companyPatch,
  select: strategyOwnerSchemas.active,
  notebookPatch: strategyOwnerSchemas.notebookPatch,
  claimCreate: strategyOwnerSchemas.claimCreate,
  pageDecide: strategyOwnerSchemas.pageDecide,
  optionDecide: strategyOwnerSchemas.optionDecide,
  optionCreate: strategyOwnerSchemas.optionCreate,
  ruleCreate: strategyOwnerSchemas.ruleCreate,
  rulePatch: strategyOwnerSchemas.rulePatch,
  headCreate: strategyOwnerSchemas.headCreate,
  headPatch: strategyOwnerSchemas.headPatch,
  roundCreate: strategyOwnerSchemas.roundCreate,
  roundPatch: strategyOwnerSchemas.roundPatch,
  todayPatch: strategyOwnerSchemas.todayPatch,
};
const operations = new Set<string>([
  ...Object.keys(bodies),
  ...Object.keys(itemKeys),
  ...Object.keys(listQueries),
  'companies',
  'selection',
  'overview',
  'market',
  'page',
  'today',
  'websiteRefresh',
]);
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
const statusFor = (code: string): number => {
  if (code === 'NOT_FOUND') {
    return 404;
  }
  return code === 'INVALID_REFERENCE' ? 422 : 409;
};
const errorResponse = (res: Response, code: string): Response =>
  res.status(statusFor(code)).json({ error: { code } });
function sendResult<T>(res: Response, result: StrategyResult<T>, status = 200): Response {
  return result.ok
    ? res.status(status).json({ data: strategyPrivateDto(result.value) })
    : errorResponse(res, result.error.code);
}
function defaultClose(weekOf: string): string {
  return new Date(new Date(`${weekOf}T00:00:00+07:00`).valueOf() + 7 * 86400000 - 1).toISOString();
}
function invalidInput(res: Response, error: z.ZodError): void {
  res.status(400).json({
    error: {
      code: 'INVALID_INPUT',
      fields: error.issues.map((issue) => ({
        path: issue.path.join('.'),
        rule: issue.code === 'custom' ? issue.message : issue.code,
        ...(issue.code === 'custom' && typeof issue.params?.substring === 'string'
          ? { substring: issue.params.substring }
          : {}),
      })),
    },
  });
}

export function createStrategyHandlers({
  db,
  now = () => new Date(),
  logError,
  website,
}: StrategyHandlerDependencies): (operation: StrategyOperation) => RequestHandler {
  if (!website) throw new Error('Strategy website service is required');
  return (operation) => {
    if (!operations.has(operation)) {
      throw new Error('Unknown Strategy operation');
    }
    return async (request: StrategyRequest, res: Response): Promise<void> => {
      const ownerId = request.user?.id ?? '';
      let inputValidated = false;
      try {
        const identity = {
          ownerId: strategyIdSchema.parse(ownerId),
          ...(request.user?.tenantId ? { tenantId: request.user.tenantId } : {}),
        };
        const unscoped = ['companies', 'companyCreate', 'selection', 'select'].includes(operation);
        let params: z.ZodTypeAny = itemKeys[operation]
          ? itemParams(itemKeys[operation])
          : scopeParams;
        if (operation === 'todayPatch') {
          params = scopeParams
            .extend({ boardId: strategyIdSchema, itemId: strategyIdSchema })
            .strict();
        }
        (unscoped ? empty : params).parse(request.params);
        let querySchema: z.ZodTypeAny = listQueries[operation as keyof typeof listQueries] ?? empty;
        if (operation === 'companies') {
          querySchema = strategyListSchema;
        }
        if (operation === 'today' || operation === 'overview') {
          querySchema = dateQuery;
        }
        const query = querySchema.parse(request.query) as StrategyListOptions & { date?: string };
        const parsedBody: unknown = (bodies[operation] ?? empty).parse(request.body ?? {});
        const bodyFor = <K extends keyof typeof strategyOwnerSchemas>(
          key: K,
        ): z.infer<(typeof strategyOwnerSchemas)[K]> => {
          // The operation selected this exact schema at the request boundary above.
          void key;
          return parsedBody as z.infer<(typeof strategyOwnerSchemas)[K]>;
        };
        inputValidated = true;
        const timestamp = now();
        const scope: StrategyScope = { ...identity, companyId: request.params.companyId ?? '' };
        const company = unscoped ? null : await db.getStrategyCompany(scope);
        if (!unscoped && !company) {
          errorResponse(res, 'NOT_FOUND');
          return;
        }
        const listOperation = operation === 'companies' || operation in listQueries;
        const options: StrategyListOptions = listOperation ? query : { limit: 50 };
        const date =
          operation === 'today' || operation === 'overview'
            ? (query.date ?? strategyBusinessDay(timestamp))
            : strategyBusinessDay(timestamp);
        const read = async <K extends StrategyKind>(kind: K, id?: string): Promise<void> => {
          const record = await db.getStrategyRecord(scope, kind, id);
          if (id && !record) {
            errorResponse(res, 'NOT_FOUND');
            return;
          }
          res.json({ data: strategyPrivateDto(record) });
        };
        const list = async (kind: StrategyKind): Promise<void> => {
          res.json({
            data: { items: strategyPrivateDto(await db.listStrategyRecords(scope, kind, options)) },
          });
        };
        const transition = async (
          kind: 'options' | 'page' | 'round' | 'today' | 'head',
          id: string,
          action: StrategyAction,
        ): Promise<void> => {
          const result = await db.transitionStrategyRecord(scope, kind, id, action, timestamp);
          if (!result.ok) {
            errorResponse(res, result.error.code);
            return;
          }
          await read(kind, id);
        };
        switch (operation) {
          case 'companies':
            res.json({
              data: {
                items: (await db.listStrategyCompanies(identity, options.limit)).map(
                  ({ websiteText: _websiteText, ...company }) => company,
                ),
              },
            });
            return;
          case 'companyCreate': {
            const body = bodyFor('companyCreate');
            const result = await db.createStrategyCompany(identity, {
              name: body.name ?? '',
              industry: body.industry ?? null,
              region: body.region ?? null,
              ...(body.websiteUrl ? { websiteUrl: body.websiteUrl } : {}),
              ownerDescription: body.ownerDescription ?? '',
              ownerSaidAt: timestamp.toISOString(),
              ...(body.ownerDescription
                ? {
                    ownerProvenance: strategyOwnerText(body.ownerDescription, timestamp).provenance,
                  }
                : {}),
              websiteText: '',
              profileSummary: null,
              activeAt: timestamp.toISOString(),
              websiteFetch: body.websiteUrl ? 'pending' : 'not_requested',
            });
            if (!result.ok) {
              errorResponse(res, result.error.code);
              return;
            }
            if (result.value.websiteUrl) void website.start(result.value);
            const { websiteText: _websiteText, ...created } = result.value;
            res
              .status(201)
              .json({ data: { company: created, websiteFetch: result.value.websiteFetch } });
            return;
          }
          case 'selection':
            res.json({ data: { companyId: await db.getStrategySelection(identity) } });
            return;
          case 'select': {
            const body = bodyFor('active');
            if (!(await db.setStrategySelection({ ...identity, companyId: body.companyId }))) {
              errorResponse(res, 'NOT_FOUND');
              return;
            }
            res.json({ data: body });
            return;
          }
          case 'companyPatch': {
            if (!company) {
              errorResponse(res, 'NOT_FOUND');
              return;
            }
            const body = bodyFor('companyPatch');
            const result = await db.patchStrategyCompany(
              scope,
              body,
              company.websiteUrl,
              timestamp,
            );
            if (
              result.ok &&
              body.websiteUrl !== undefined &&
              body.websiteUrl !== company.websiteUrl &&
              result.value.websiteUrl
            ) {
              void website.start(result.value);
            }
            if (!result.ok) {
              errorResponse(res, result.error.code);
              return;
            }
            const { websiteText: _websiteText, ...patched } = result.value;
            res.json({ data: patched });
            return;
          }
          case 'websiteRefresh': {
            if (!company?.websiteUrl) {
              res.status(409).json({ error: { code: 'NO_WEBSITE' } });
              return;
            }
            const pending = await db.saveStrategyWebsite(scope, company.websiteUrl, {
              status: 'pending',
            });
            if (!pending) {
              res.status(409).json({ error: { code: 'WEBSITE_CHANGED' } });
              return;
            }
            void website.start(pending);
            const { websiteText: _websiteText, ...refreshed } = pending;
            res.status(202).json({ data: refreshed });
            return;
          }
          case 'overview': {
            const [
              today,
              goals,
              strategy,
              market,
              claims,
              optionsList,
              ifThens,
              notebook,
              heads,
              round,
              bindings,
              blocks,
            ] = await Promise.all([
              db.getStrategyToday(scope, date),
              db.getStrategyRecord(scope, 'goals'),
              db.getStrategyRecord(scope, 'page'),
              db.getStrategyRecord(scope, 'market'),
              db.listStrategyRecords(scope, 'claim', options),
              db.listStrategyRecords(scope, 'options', options),
              db.listStrategyRecords(scope, 'rule', options),
              db.listStrategyRecords(scope, 'notebook', { ...options, status: 'active' }),
              db.listStrategyRecords(scope, 'head', options),
              db.getStrategyCurrentRound(scope, strategyBusinessWeek(timestamp)),
              db.listStrategyRecords(scope, 'binding', { limit: 1 }),
              db.listStrategyRecords(scope, 'block', { limit: 100 }),
            ]);
            const [answers, summary] = round
              ? await Promise.all([
                  db.listStrategyRecords(scope, 'answer', { limit: 50, roundId: round.id }),
                  db.listStrategyRecords(scope, 'summary', { limit: 1, roundId: round.id }),
                ])
              : [[], []];
            const { websiteText: _websiteText, ...profile } = company!;
            res.json({
              data: strategyPrivateDto({
                company: profile,
                today,
                goals: {
                  items: goals?.goals ?? [],
                  ...(goals?.conclusion ? { conclusion: goals.conclusion } : {}),
                },
                strategy,
                market,
                claims: { items: claims },
                options: { items: optionsList },
                ifThens: { items: ifThens },
                notebook: { items: notebook },
                heads: { items: heads },
                round,
                answers: { items: answers },
                summary: summary.find((entry) => entry.roundId === round?.id) ?? null,
                blocks: { items: blocks },
                conversationId: bindings[0]?.conversationId ?? null,
                agent: { ready: false },
              }),
            });
            return;
          }
          case 'notebook':
            await list('notebook');
            return;
          case 'notebookPatch': {
            const record = await db.getStrategyRecord(scope, 'notebook', request.params.entryId);
            if (!record) {
              errorResponse(res, 'NOT_FOUND');
              return;
            }
            const body = bodyFor('notebookPatch');
            const submittedText = body.text;
            const ownerText =
              submittedText === undefined ? null : strategyOwnerText(submittedText, timestamp);
            const data = parseStrategyInvariant(strategyDataSchemas.notebook, {
              ...dataOnly(record),
              ...body,
              ...(body.text !== undefined ? { text: ownerText } : {}),
              ...(ownerText ? { provenance: ownerText.provenance } : {}),
            });
            sendResult(res, await db.saveStrategyRecord(scope, 'notebook', data, record.id));
            return;
          }
          case 'notebookDelete':
          case 'ruleDelete':
          case 'roundDelete': {
            const kinds = {
              notebookDelete: 'notebook',
              ruleDelete: 'rule',
              roundDelete: 'round',
            } as const;
            const kind = kinds[operation];
            const result = await db.deleteStrategyRecord(
              scope,
              kind,
              request.params[itemKeys[operation]!],
            );
            if (!result.ok) {
              errorResponse(res, result.error.code);
              return;
            }
            res.json({ data: { deleted: true } });
            return;
          }
          case 'source':
            await read('source', request.params.sourceId);
            return;
          case 'claims':
            await list('claim');
            return;
          case 'claimCreate': {
            const body = bodyFor('claimCreate');
            sendResult(
              res,
              await db.saveStrategyRecord(scope, 'claim', {
                text: strategyOwnerText(body.text, timestamp),
                saidAt: body.saidAt,
                verdict: 'unchecked',
                evidence: [],
                cheapCheck: { text: '', numbers: [] },
                note: { text: '', numbers: [] },
              }),
              201,
            );
            return;
          }
          case 'market':
            await read('market');
            return;
          case 'goals':
            res.json({
              data: {
                items:
                  (await db.getStrategyRecord(scope, 'goals'))?.goals.slice(0, options.limit) ?? [],
              },
            });
            return;
          case 'page':
            await read('page');
            return;
          case 'pageDecide': {
            const page = await db.getStrategyRecord(scope, 'page');
            if (!page) {
              errorResponse(res, 'NOT_FOUND');
              return;
            }
            await transition('page', page.id, {
              kind: 'page_decide',
              ...bodyFor('pageDecide'),
            });
            return;
          }
          case 'options':
            await list('options');
            return;
          case 'optionCreate': {
            const body = bodyFor('optionCreate');
            const option = (label: 'A' | 'B', summary: string) => ({
              label,
              summary: strategyOwnerText(summary, timestamp),
              cost: { text: '', numbers: [] },
              risk: { text: '', numbers: [] },
            });
            sendResult(
              res,
              await db.saveStrategyRecord(scope, 'options', {
                createdVia: 'owner_form',
                question: strategyOwnerText(body.question, timestamp),
                options: [option('A', body.optionA), option('B', body.optionB)],
                recommended: body.preferred,
                status: 'proposed',
              }),
              201,
            );
            return;
          }
          case 'optionDecide':
            await transition('options', request.params.optionId, {
              kind: 'option_decide',
              ...bodyFor('optionDecide'),
            });
            return;
          case 'optionReject':
            await transition('options', request.params.optionId, { kind: 'option_reject' });
            return;
          case 'rules':
            await list('rule');
            return;
          case 'ruleCreate': {
            const body = bodyFor('ruleCreate');
            sendResult(
              res,
              await db.saveStrategyRecord(scope, 'rule', {
                ...body,
                ifText: strategyOwnerText(body.ifText, timestamp),
                thenText: strategyOwnerText(body.thenText, timestamp),
                earlySignal: strategyOwnerText(body.earlySignal, timestamp),
                status: 'watching',
              }),
              201,
            );
            return;
          }
          case 'rulePatch': {
            const record = await db.getStrategyRecord(scope, 'rule', request.params.ruleId);
            if (!record) {
              errorResponse(res, 'NOT_FOUND');
              return;
            }
            const body = bodyFor('rulePatch');
            const data = { ...dataOnly(record), ...body };
            for (const key of ['ifText', 'thenText', 'earlySignal'] as const) {
              if (body[key] !== undefined) {
                Object.assign(data, { [key]: strategyOwnerText(body[key], timestamp) });
              }
            }
            sendResult(
              res,
              await db.saveStrategyRecord(
                scope,
                'rule',
                parseStrategyInvariant(strategyDataSchemas.rule, data),
                record.id,
              ),
            );
            return;
          }
          case 'heads':
            await list('head');
            return;
          case 'headCreate':
            sendResult(
              res,
              await db.saveStrategyRecord(scope, 'head', {
                ...bodyFor('headCreate'),
                active: true,
              }),
              201,
            );
            return;
          case 'headPatch': {
            const record = await db.getStrategyRecord(scope, 'head', request.params.headId);
            if (!record) {
              errorResponse(res, 'NOT_FOUND');
              return;
            }
            const body = bodyFor('headPatch');
            const candidate = { ...dataOnly(record), ...body };
            if (body.email === null) {
              delete candidate.email;
            }
            const data = parseStrategyInvariant(strategyDataSchemas.head, candidate);
            if (record.active && !data.active) {
              const result = await db.transitionStrategyRecord(
                scope,
                'head',
                record.id,
                { kind: 'head_deactivate' },
                timestamp,
              );
              if (!result.ok) {
                errorResponse(res, result.error.code);
                return;
              }
            }
            sendResult(res, await db.saveStrategyRecord(scope, 'head', data, record.id));
            return;
          }
          case 'headDelete': {
            const result = await db.transitionStrategyRecord(
              scope,
              'head',
              request.params.headId,
              { kind: 'head_deactivate' },
              timestamp,
            );
            if (!result.ok) {
              errorResponse(res, result.error.code);
              return;
            }
            res.json({ data: { deleted: true } });
            return;
          }
          case 'rounds':
            await list('round');
            return;
          case 'roundCreate':
          case 'roundPatch': {
            const record =
              operation === 'roundPatch'
                ? await db.getStrategyRecord(scope, 'round', request.params.roundId)
                : null;
            if (operation === 'roundPatch' && !record) {
              errorResponse(res, 'NOT_FOUND');
              return;
            }
            const body: Partial<z.infer<typeof strategyOwnerSchemas.roundCreate>> =
              operation === 'roundPatch' ? bodyFor('roundPatch') : bodyFor('roundCreate');
            const weekOf = body.weekOf ?? record!.weekOf;
            const closesAt =
              body.closesAt ??
              (body.weekOf !== undefined && body.weekOf !== record?.weekOf
                ? defaultClose(weekOf)
                : (record?.closesAt ?? defaultClose(weekOf)));
            // Validate the submitted deadline against its week before parsing the server candidate.
            if (body.weekOf !== undefined || body.closesAt !== undefined) {
              const window = strategyRoundWindowSchema.safeParse({ weekOf, closesAt });
              if (!window.success) {
                invalidInput(res, window.error);
                return;
              }
            }
            const questions =
              body.questions?.map((group) => ({
                ...group,
                items: group.items.map((item) => ({
                  ...item,
                  text: strategyOwnerText(item.text, timestamp),
                })),
              })) ??
              record?.questions ??
              [];
            const data = parseStrategyInvariant(strategyDataSchemas.round, {
              ...(record ? dataOnly(record) : { status: 'draft' }),
              ...body,
              weekOf,
              closesAt,
              questions,
            });
            sendResult(
              res,
              await db.saveStrategyRecord(scope, 'round', data, record?.id),
              operation === 'roundCreate' ? 201 : 200,
            );
            return;
          }
          case 'roundOpen':
            await transition('round', request.params.roundId, { kind: 'round_open' });
            return;
          case 'roundClose':
            await transition('round', request.params.roundId, { kind: 'round_close' });
            return;
          case 'answers':
          case 'summary': {
            if (!(await db.getStrategyRecord(scope, 'round', request.params.roundId))) {
              errorResponse(res, 'NOT_FOUND');
              return;
            }
            if (operation === 'answers') {
              res.json({
                data: {
                  items: await db.listStrategyRecords(scope, 'answer', {
                    limit: options.limit,
                    roundId: request.params.roundId,
                  }),
                },
              });
              return;
            }
            res.json({
              data:
                (
                  await db.listStrategyRecords(scope, 'summary', {
                    limit: 1,
                    roundId: request.params.roundId,
                  })
                )[0] ?? null,
            });
            return;
          }
          case 'today':
            res.json({ data: await db.getStrategyToday(scope, date) });
            return;
          case 'todayPatch': {
            const board = await db.getStrategyRecord(scope, 'today', request.params.boardId);
            if (!board?.items.some((item) => item.id === request.params.itemId)) {
              errorResponse(res, 'NOT_FOUND');
              return;
            }
            await transition('today', board.id, {
              kind: 'today_status',
              itemId: request.params.itemId,
              ...bodyFor('todayPatch'),
            });
            return;
          }
        }
      } catch (error) {
        if (!inputValidated && error instanceof z.ZodError) {
          invalidInput(res, error);
          return;
        }
        logError({
          operation,
          ownerId,
          ...(strategyIdSchema.safeParse(request.params.companyId).success
            ? { companyId: request.params.companyId }
            : {}),
          errorName: error instanceof Error ? error.name : 'UnknownError',
          ...(error instanceof Error && 'code' in error && typeof error.code === 'number'
            ? { mongoCode: error.code }
            : {}),
        });
        res.status(500).json({ error: { code: 'INTERNAL' } });
      }
    };
  };
}

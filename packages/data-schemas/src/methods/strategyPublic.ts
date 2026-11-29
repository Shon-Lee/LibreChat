import {
  strategyIdSchema,
  strategyDataSchemas,
  strategyPublicSubmissionSchema,
} from 'librechat-data-provider';
import type {
  StrategyScope,
  StrategyResult,
  StrategyPublicCheckin,
  StrategyPublicSubmission,
  StrategyPublicReceipt,
} from 'librechat-data-provider';
import type { Model } from 'mongoose';
import type { StrategyStorage } from '~/schema/strategy';
import { createIndexesWithRetry } from '~/utils/retry';
import { runAsSystem } from '~/config/tenantContext';

export interface StrategyPublicMethods {
  setStrategyHeadToken(
    scope: StrategyScope,
    headId: string,
    token: { hash: string; createdAt: Date; expiresAt: Date } | null,
    now: Date,
  ): Promise<boolean>;
  getStrategyPublicCheckin(hash: string, now: Date): Promise<StrategyPublicCheckin | null>;
  submitStrategyPublicCheckin(
    hash: string,
    input: StrategyPublicSubmission,
    now: Date,
  ): Promise<StrategyResult<StrategyPublicReceipt>>;
}

export function createStrategyPublicMethods(
  mongoose: typeof import('mongoose'),
): StrategyPublicMethods {
  const model = (name: string): Model<StrategyStorage> => mongoose.models[name];
  const scoped = (scope: StrategyScope) => ({
    companyId: strategyIdSchema.parse(scope.companyId),
    ownerId: strategyIdSchema.parse(scope.ownerId),
    tenantId: scope.tenantId || { $in: [null, ''] },
  });
  let indexes: Promise<unknown> | undefined;
  const ensureIndexes = () => {
    indexes ??= createIndexesWithRetry(model('StrategyAnswer')).catch((error) => {
      indexes = undefined;
      throw error;
    });
    return indexes;
  };
  async function resolve(hash: string, now: Date) {
    if (!/^[a-f0-9]{64}$/.test(hash)) return null;
    const head = await model('StrategyHead')
      .findOne({ tokenHash: hash, active: true, revokedAt: null, tokenExpiresAt: { $gt: now } })
      .lean();
    if (!head) return null;
    const scope = scoped(head);
    const [company, round] = await Promise.all([
      model('StrategyCompany').findOne(scope).select('name').lean(),
      model('StrategyRound')
        .findOne({ ...scope, status: 'open', closesAt: { $gt: now } })
        .lean(),
    ]);
    if (!company || !round) return null;
    const parsed = strategyDataSchemas.round.parse({
      weekOf: round.weekOf,
      status: round.status,
      closesAt: new Date(String(round.closesAt)).toISOString(),
      questions: JSON.parse(JSON.stringify(round.questions)),
    });
    const questions = parsed.questions.find((group) => group.headId === String(head._id));
    if (!questions?.items.length) return null;
    const value: StrategyPublicCheckin = {
      headName: String(head.name),
      companyName: String(company.name),
      roundId: String(round._id),
      weekOf: parsed.weekOf,
      questions: questions.items.map(({ id, text }) => ({
        id,
        text:
          'numbers' in text
            ? text.text.replace(/\{(\d+)\}/g, (_match, index: string) => {
                const quantity = text.numbers[Number(index)];
                return quantity ? `${quantity.value} ${quantity.unit}` : '';
              })
            : text.text,
      })),
    };
    return { head, scope, value };
  }
  const unavailable = (): StrategyResult<StrategyPublicReceipt> => ({
    ok: false,
    error: { code: 'LINK_UNAVAILABLE' },
  });
  return {
    async setStrategyHeadToken(scope, headId, token, now) {
      if (!(await model('StrategyCompany').exists(scoped(scope)))) return false;
      const result = await model('StrategyHead').updateOne(
        {
          ...scoped(scope),
          _id: strategyIdSchema.parse(headId),
          ...(token ? { active: true } : {}),
        },
        token
          ? {
              $set: {
                tokenHash: token.hash,
                tokenCreatedAt: token.createdAt,
                tokenExpiresAt: token.expiresAt,
                revokedAt: null,
              },
            }
          : {
              $unset: { tokenHash: 1, tokenCreatedAt: 1, tokenExpiresAt: 1 },
              $set: { revokedAt: now },
            },
        { runValidators: true },
      );
      return result.matchedCount === 1;
    },
    async getStrategyPublicCheckin(hash, now) {
      return runAsSystem(async () => (await resolve(hash, now))?.value ?? null);
    },
    async submitStrategyPublicCheckin(hash, input, now) {
      return runAsSystem<StrategyResult<StrategyPublicReceipt>>(async () => {
        const started = Date.now();
        const parsed = strategyPublicSubmissionSchema.safeParse(input);
        if (!parsed.success) return unavailable();
        const context = await resolve(hash, now);
        if (!context || context.value.roundId !== parsed.data.roundId) return unavailable();
        const { head, scope, value } = context;
        if (
          parsed.data.answers.some(
            (answer) => !value.questions.some((q) => q.id === answer.questionId),
          )
        )
          return unavailable();
        const answers = [...parsed.data.answers].sort((a, b) =>
          a.questionId.localeCompare(b.questionId),
        );
        await ensureIndexes();
        const filter = { ...scope, roundId: value.roundId, headId: String(head._id) };
        let document;
        try {
          document = (
            await model('StrategyAnswer').create({
              ...filter,
              tenantId: head.tenantId,
              answers,
              submittedAt: now,
              publicPending: true,
            })
          ).toObject();
        } catch (error) {
          if (!(error instanceof Error && 'code' in error && error.code === 11000)) throw error;
          document = await model('StrategyAnswer').findOne(filter).select('+publicPending').lean();
        }
        // Close/revoke is cross-document: recheck and keep pending writes out of all owner/tool reads.
        const current = await resolve(hash, new Date(now.valueOf() + Date.now() - started));
        if (!document || !current || current.value.roundId !== value.roundId) return unavailable();
        const stored = strategyDataSchemas.answer.shape.answers
          .parse(document.answers)
          .sort((a, b) => a.questionId.localeCompare(b.questionId));
        if (JSON.stringify(stored) !== JSON.stringify(answers)) {
          return { ok: false, error: { code: 'ALREADY_SUBMITTED' } };
        }
        await model('StrategyAnswer').updateOne(
          { ...filter, _id: document._id },
          { $unset: { publicPending: 1 } },
        );
        return {
          ok: true,
          value: {
            receiptId: String(document._id),
            submittedAt: new Date(String(document.submittedAt)).toISOString(),
          },
        };
      });
    },
  };
}

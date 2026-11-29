import { Router, json } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import {
  strategyIdSchema,
  strategyOwnerSchemas,
  strategyPublicSubmissionSchema,
} from 'librechat-data-provider';
import type { RequestHandler, ErrorRequestHandler } from 'express';
import type { StrategyMethods } from '@librechat/data-schemas';
import type { Store } from 'express-rate-limit';

export const hashStrategyToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/** Apply at response boundaries, leaving persistence data available to internal patch operations. */
export function strategyPrivateDto(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(strategyPrivateDto);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !/^(?:email|token.*|revokedAt|checkinUrl|publicPending)$/i.test(key))
        .map(([key, entry]) => [key, strategyPrivateDto(entry)]),
    );
  }
  return value;
}

export interface PublicBudgets {
  ttlDays: number;
  getIp: number;
  getToken: number;
  postIp: number;
  postToken: number;
  rotate: number;
}

// B4 operational deployment knobs deliberately use STRATEGY_* env configuration per spec §5.
export function strategyPublicBudgets(env: Record<string, string | undefined>): PublicBudgets {
  const read = (name: string, fallback: number, max = 100000) => {
    const raw = env[`STRATEGY_PUBLIC_${name}`];
    if (!raw) return fallback;
    if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > max) {
      throw new Error('Invalid strategy public configuration');
    }
    return Number(raw);
  };
  return {
    ttlDays: read('TOKEN_TTL_DAYS', 90, 3650),
    getIp: read('GET_IP_PER_MINUTE', 60),
    getToken: read('GET_TOKEN_PER_MINUTE', 20),
    postIp: read('POST_IP_PER_MINUTE', 20),
    postToken: read('POST_TOKEN_PER_MINUTE', 5),
    rotate: read('TOKEN_ROTATE_PER_HOUR', 10),
  };
}

export const strategyPublicHeaders: RequestHandler = (_req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  next();
};
/** Reapply after the configurable generic shell cache policy. */
export const strategyCheckinShellHeaders: RequestHandler = (req, res, next) => {
  if (/^\/checkin(?:\/|$)/i.test(req.path)) {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  }
  next();
};
const unavailable: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'LINK_UNAVAILABLE' } });
};

export function createStrategyPublicLimiter(
  store: Store | undefined,
  limit: number,
  key: 'ip' | 'token' | 'owner',
  windowMs = 60000,
): RequestHandler {
  return rateLimit({
    store,
    limit,
    windowMs,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      if (key === 'ip') return ipKeyGenerator(req.ip ?? '');
      if (key === 'token') return hashStrategyToken(String(req.params.token ?? ''));
      const user: { id?: string; tenantId?: string } | undefined = req.user;
      return JSON.stringify([user?.tenantId ?? '', user?.id ?? '']);
    },
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'RATE_LIMITED' } });
    },
  });
}

interface Dependencies {
  db: Pick<
    StrategyMethods,
    'getStrategyPublicCheckin' | 'submitStrategyPublicCheckin' | 'setStrategyHeadToken'
  >;
  now?: () => Date;
  logError: (metadata: { operation: string }) => void;
}

export function createStrategyPublicRouter({
  db,
  now = () => new Date(),
  logError,
  stores,
  budgets,
}: Dependencies & {
  stores: { getIp?: Store; getToken?: Store; postIp?: Store; postToken?: Store };
  budgets: PublicBudgets;
}): Router {
  const router = Router();
  router.use(strategyPublicHeaders);
  router.use(json({ limit: '16kb' }));
  const handler =
    (submit: boolean): RequestHandler =>
    async (req, res) => {
      try {
        if (
          !/^[A-Za-z0-9_-]{43}$/.test(String(req.params.token)) ||
          Object.keys(req.query).length
        ) {
          unavailable(req, res, () => {});
          return;
        }
        const hash = hashStrategyToken(String(req.params.token));
        if (!submit) {
          const value = await db.getStrategyPublicCheckin(hash, now());
          if (!value) {
            unavailable(req, res, () => {});
            return;
          }
          res.json({ data: value });
          return;
        }
        const input = strategyPublicSubmissionSchema.safeParse(req.body);
        if (!input.success) {
          unavailable(req, res, () => {});
          return;
        }
        const result = await db.submitStrategyPublicCheckin(hash, input.data, now());
        if (!result.ok) {
          res
            .status(result.error.code === 'ALREADY_SUBMITTED' ? 409 : 404)
            .json({ error: result.error });
          return;
        }
        res.json({ data: result.value });
      } catch {
        logError({ operation: submit ? 'publicSubmit' : 'publicRead' });
        res.status(500).json({ error: { code: 'INTERNAL' } });
      }
    };
  router.get(
    '/checkin/:token',
    createStrategyPublicLimiter(stores.getIp, budgets.getIp, 'ip'),
    createStrategyPublicLimiter(stores.getToken, budgets.getToken, 'token'),
    handler(false),
  );
  router.post(
    '/checkin/:token',
    createStrategyPublicLimiter(stores.postIp, budgets.postIp, 'ip'),
    createStrategyPublicLimiter(stores.postToken, budgets.postToken, 'token'),
    handler(true),
  );
  const parseError: ErrorRequestHandler = (error, _req, res, _next) => {
    const parserFailures = [
      'entity.too.large',
      'entity.parse.failed',
      'encoding.unsupported',
      'charset.unsupported',
      'request.aborted',
      'request.size.invalid',
      'stream.encoding.set',
      'stream.not.readable',
    ];
    if (!parserFailures.includes(error?.type)) {
      logError({ operation: 'publicMiddleware' });
      res.status(500).json({ error: { code: 'INTERNAL' } });
      return;
    }
    res.status(error?.type === 'entity.too.large' ? 413 : 404).json({
      error: { code: error?.type === 'entity.too.large' ? 'BODY_TOO_LARGE' : 'LINK_UNAVAILABLE' },
    });
  };
  router.use(parseError);
  router.use(unavailable);
  return router;
}

export function createStrategyTokenHandler({
  db,
  now = () => new Date(),
  logError,
  domain,
  budgets,
}: Dependencies & { domain: string; budgets: PublicBudgets }): RequestHandler {
  // Validate deployment configuration once, never derive link origins from a request Host header.
  const origin = new URL(domain.includes('://') ? domain : `https://${domain}`);
  if (
    !['http:', 'https:'].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  )
    throw new Error('Invalid strategy public origin');
  origin.protocol = 'https:';
  return async (req, res) => {
    strategyPublicHeaders(req, res, () => {});
    const user: { id?: string; tenantId?: string } | undefined = req.user;
    if (!user?.id) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED' } });
      return;
    }
    if (
      !strategyIdSchema.safeParse(req.params.companyId).success ||
      !strategyIdSchema.safeParse(req.params.headId).success ||
      Object.keys(req.query).length ||
      !strategyOwnerSchemas.empty.safeParse(req.body ?? {}).success
    ) {
      res.status(400).json({ error: { code: 'INVALID_INPUT' } });
      return;
    }
    try {
      const timestamp = now();
      const token = req.method === 'POST' ? randomBytes(32).toString('base64url') : null;
      const changed = await db.setStrategyHeadToken(
        { ownerId: user.id, tenantId: user.tenantId, companyId: String(req.params.companyId) },
        String(req.params.headId),
        token
          ? {
              hash: hashStrategyToken(token),
              createdAt: timestamp,
              expiresAt: new Date(timestamp.valueOf() + budgets.ttlDays * 86400000),
            }
          : null,
        timestamp,
      );
      if (!changed) {
        res.status(404).json({ error: { code: 'NOT_FOUND' } });
        return;
      }
      res.json({ data: token ? { url: `${origin.origin}/checkin/${token}` } : { revoked: true } });
    } catch {
      logError({ operation: 'tokenChange' });
      res.status(500).json({ error: { code: 'INTERNAL' } });
    }
  };
}

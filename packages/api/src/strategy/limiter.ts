import { rateLimit } from 'express-rate-limit';
import { STRATEGY_LIMITS } from 'librechat-data-provider';
import type { Store } from 'express-rate-limit';
import type { RequestHandler } from 'express';

export function createStrategyLimiter(store?: Store): RequestHandler {
  return rateLimit({
    windowMs: 60000,
    limit: STRATEGY_LIMITS.ownerRequests,
    store,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const user: { id?: string; tenantId?: string } | undefined = req.user;
      return JSON.stringify([user?.tenantId ?? '', user?.id ?? '']);
    },
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'RATE_LIMITED' } });
    },
  });
}

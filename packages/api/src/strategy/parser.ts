import express from 'express';
import type { Router, ErrorRequestHandler } from 'express';

/** Mount after the public router and before the global 3 MB body parser. */
export function createStrategyOwnerParser(): Router {
  const router = express.Router();
  router.use(express.json({ limit: '64kb' }));
  const invalidBody: ErrorRequestHandler = (_error, _req, res, _next) => {
    res.status(400).json({ error: { code: 'INVALID_INPUT' } });
  };
  router.use(invalidBody);
  return router;
}

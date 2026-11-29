const express = require('express');
const { logger } = require('@librechat/data-schemas');
const {
  createStrategyHandlers,
  createStrategyLimiter,
  createStrategyTokenHandler,
  createStrategyPublicLimiter,
  strategyPublicBudgets,
  assembleWebsiteService,
  limiterCache,
} = require('@librechat/api');
const { requireJwtAuth } = require('~/server/middleware');
const db = require('~/models');

const router = express.Router();
const handlers = createStrategyHandlers({
  db,
  website: assembleWebsiteService({
    db,
    env: process.env,
    store: limiterCache('strategy_website_limiter'),
    logError: (scope) => logger.error('[strategy:website]', scope),
  }),
  logError: (metadata) => logger.error('[strategy]', metadata),
});
const publicBudgets = strategyPublicBudgets(process.env);
const tokenHandler = createStrategyTokenHandler({
  db,
  budgets: publicBudgets,
  domain: process.env.DOMAIN_CLIENT || 'https://localhost:3080',
  logError: (metadata) => logger.error('[strategy:token]', metadata),
});
const rotateLimiter = createStrategyPublicLimiter(
  limiterCache('strategy_public_rotate'),
  publicBudgets.rotate,
  'owner',
  3600000,
);
router.use(requireJwtAuth);
router.use(createStrategyLimiter(limiterCache('strategy_owner_limiter')));
router.post('/companies/:companyId/heads/:headId/token', rotateLimiter, tokenHandler);
router.delete('/companies/:companyId/heads/:headId/token', tokenHandler);
router.get('/companies', handlers('companies'));
router.post('/companies', handlers('companyCreate'));
router.get('/active-company', handlers('selection'));
router.put('/active-company', handlers('select'));
router.patch('/companies/:companyId', handlers('companyPatch'));
router.post('/companies/:companyId/website/refresh', handlers('websiteRefresh'));
router.get('/companies/:companyId/overview', handlers('overview'));
router.get('/companies/:companyId/notebook', handlers('notebook'));
router.patch('/companies/:companyId/notebook/:entryId', handlers('notebookPatch'));
router.delete('/companies/:companyId/notebook/:entryId', handlers('notebookDelete'));
router.get('/companies/:companyId/sources/:sourceId', handlers('source'));
router.get('/companies/:companyId/claims', handlers('claims'));
router.post('/companies/:companyId/claims', handlers('claimCreate'));
router.get('/companies/:companyId/market', handlers('market'));
router.get('/companies/:companyId/goals', handlers('goals'));
router.get('/companies/:companyId/one-page', handlers('page'));
router.post('/companies/:companyId/one-page/decide', handlers('pageDecide'));
router.get('/companies/:companyId/options', handlers('options'));
router.post('/companies/:companyId/options', handlers('optionCreate'));
router.post('/companies/:companyId/options/:optionId/decide', handlers('optionDecide'));
router.post('/companies/:companyId/options/:optionId/reject', handlers('optionReject'));
router.get('/companies/:companyId/if-then', handlers('rules'));
router.post('/companies/:companyId/if-then', handlers('ruleCreate'));
router.patch('/companies/:companyId/if-then/:ruleId', handlers('rulePatch'));
router.delete('/companies/:companyId/if-then/:ruleId', handlers('ruleDelete'));
router.get('/companies/:companyId/heads', handlers('heads'));
router.post('/companies/:companyId/heads', handlers('headCreate'));
router.patch('/companies/:companyId/heads/:headId', handlers('headPatch'));
router.delete('/companies/:companyId/heads/:headId', handlers('headDelete'));
router.get('/companies/:companyId/rounds', handlers('rounds'));
router.post('/companies/:companyId/rounds', handlers('roundCreate'));
router.patch('/companies/:companyId/rounds/:roundId', handlers('roundPatch'));
router.delete('/companies/:companyId/rounds/:roundId', handlers('roundDelete'));
router.post('/companies/:companyId/rounds/:roundId/open', handlers('roundOpen'));
router.post('/companies/:companyId/rounds/:roundId/close', handlers('roundClose'));
router.get('/companies/:companyId/rounds/:roundId/answers', handlers('answers'));
router.get('/companies/:companyId/rounds/:roundId/summary', handlers('summary'));
router.get('/companies/:companyId/today', handlers('today'));
router.patch('/companies/:companyId/today/:boardId/items/:itemId', handlers('todayPatch'));

module.exports = router;

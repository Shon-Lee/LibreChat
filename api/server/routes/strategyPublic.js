const { logger } = require('@librechat/data-schemas');
const {
  createStrategyPublicRouter,
  strategyPublicBudgets,
  limiterCache,
} = require('@librechat/api');
const db = require('~/models');

module.exports = createStrategyPublicRouter({
  db,
  budgets: strategyPublicBudgets(process.env),
  stores: {
    getIp: limiterCache('strategy_public_get_ip'),
    getToken: limiterCache('strategy_public_get_token'),
    postIp: limiterCache('strategy_public_post_ip'),
    postToken: limiterCache('strategy_public_post_token'),
  },
  logError: (metadata) => logger.error('[strategy:public]', metadata),
});

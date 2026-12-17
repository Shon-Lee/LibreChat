import { createCeoHandlers } from '../vendor/ceo/handlers';
import type { CeoOperation } from '../vendor/ceo/handlers';
import { createD1CeoDb } from './d1-ceo-db';
import { createEdgeAdvisor } from './edge-advisor';
import { createD1SiteCache, createEdgeAiClient } from './edge-ai';
import {
  createD1ResearchStore,
  createEdgeResearchClient,
  createEdgeResearchOverrides,
  createEdgeResearchTuning,
} from './edge-research';

/** Per-request handler factory: no module-level state, bindings arrive through `env`. */
export function buildHandlers(env: Env, advisor = createEdgeAdvisor(env)) {
  const db = createD1CeoDb(env.DB);
  return {
    db,
    handlers: createCeoHandlers({
      db,
      advisor,
      ai: createEdgeAiClient(env),
      siteCache: createD1SiteCache(env.DB),
      research: {
        ...createEdgeResearchOverrides(env),
        client: createEdgeResearchClient(env),
        store: createD1ResearchStore(env.DB),
        tuning: createEdgeResearchTuning(env),
      },
      uploadDir: '/tmp/ceo',
      logger: {
        error: (message, meta) =>
          console.error(JSON.stringify({ level: 'error', msg: message, ...meta })),
      },
    }),
  };
}

export type { CeoOperation };

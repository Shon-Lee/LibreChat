import type { aop } from 'librechat-data-provider';

/** One model call's output plus which model answered and what it cost in tokens. */
export interface AiResult<T> {
  value: T;
  model: string;
  usage?: { input: number; output: number };
  /** An earlier client in the chain refused the account (balance, key); this answer is the fallback's. */
  afterRefusal?: true;
}

export interface AiCallOptions {
  system: string;
  user: string;
  /** JSON schema the answer follows. Providers that cannot enforce it still get it in the prompt. */
  schema?: Record<string, unknown>;
  maxTokens?: number;
  /** Wall-clock budget for the whole call, fallbacks included. */
  timeoutMs: number;
  /** 'low' for extraction, 'medium' only when advice quality needs it. */
  effort?: 'low' | 'medium' | 'high';
}

/** Dependency every AI path takes from its caller; the edge and Express each supply their own. */
export interface CeoAiClient {
  /** Answer parsed as one JSON object; throws CeoAiError when no provider produced one. */
  json(options: AiCallOptions): Promise<AiResult<unknown>>;
  /** Free text answer. */
  text(options: AiCallOptions): Promise<AiResult<string>>;
}

export class CeoAiError extends Error {
  constructor(
    readonly code: 'CEO_AI_UNAVAILABLE' | 'CEO_AI_TIMEOUT' | 'CEO_AI_INVALID' | 'CEO_AI_QUOTA',
    detail = '',
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'CeoAiError';
  }
}

/** Where a host's finished website reading is kept between visitors (7 days on the edge). */
export interface CeoSiteCache {
  get(host: string): Promise<unknown | null>;
  put(host: string, value: unknown): Promise<void>;
}

export interface CeoAiDeps {
  ai?: CeoAiClient;
  siteCache?: CeoSiteCache;
  directory?: aop.PiiDirectory;
}

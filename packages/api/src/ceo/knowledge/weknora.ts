import type { KnowledgeHit } from './chunks';
import type { KnowledgeTier } from './parse';

export const WEKNORA_DEFAULT_URL = 'https://weknora.194.233.79.182.sslip.io';
/** Calibrated on the golden set (weknora_ask.py NGUONG_MAC_DINH): vector 0.15, keyword 0.30. */
export const WEKNORA_VECTOR_THRESHOLD = 0.15;
export const WEKNORA_KEYWORD_THRESHOLD = 0.3;

export interface WeknoraConfig {
  url: string;
  apiKey: string;
  kbId: string;
}

/** Reads WEKNORA_URL / WEKNORA_API_KEY / WEKNORA_KB_ID; null unless the key and the base are set. */
export function weknoraConfigFromEnv(env: NodeJS.ProcessEnv): WeknoraConfig | null {
  const apiKey = env.WEKNORA_API_KEY?.trim();
  const kbId = env.WEKNORA_KB_ID?.trim();
  if (!apiKey || !kbId) {
    return null;
  }
  return { url: env.WEKNORA_URL?.trim() || WEKNORA_DEFAULT_URL, apiKey, kbId };
}

export function weknoraBase(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:') {
    throw new Error('WEKNORA_URL must be https');
  }
  const path = parsed.pathname.replace(/\/+$/, '');
  if (path !== '' && path !== '/api/v1') {
    throw new Error('WEKNORA_URL path must be empty or /api/v1');
  }
  return `${parsed.origin}/api/v1`;
}

interface WeknoraRow {
  id?: string;
  content?: string;
  knowledge_id?: string;
  knowledge_filename?: string;
  knowledge_title?: string;
  score?: number;
  chunk_index?: number;
}

export interface WeknoraClient {
  search(query: string, matchCount?: number): Promise<KnowledgeHit[]>;
}

/** One hybrid-search request (vector plus keyword, no extra LLM hop); failures return no hits. */
export function createWeknoraClient(
  config: WeknoraConfig,
  options: { fetch?: typeof fetch; timeoutMs?: number; tier?: KnowledgeTier } = {},
): WeknoraClient {
  const doFetch = options.fetch ?? fetch;
  const base = weknoraBase(config.url);
  return {
    async search(query, matchCount = 5) {
      try {
        const response = await doFetch(
          `${base}/knowledge-bases/${encodeURIComponent(config.kbId)}/hybrid-search`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'X-API-Key': config.apiKey,
            },
            body: JSON.stringify({
              query_text: query,
              vector_threshold: WEKNORA_VECTOR_THRESHOLD,
              keyword_threshold: WEKNORA_KEYWORD_THRESHOLD,
              match_count: matchCount,
            }),
            signal: AbortSignal.timeout(options.timeoutMs ?? 8000),
            redirect: 'error',
          },
        );
        if (!response.ok) {
          return [];
        }
        const body = (await response.json()) as { data?: WeknoraRow[] };
        return (body.data ?? [])
          .filter((row) => typeof row.content === 'string' && row.content.trim())
          .map((row, i) => ({
            docId: row.knowledge_id ?? row.id ?? `weknora-${i}`,
            title: row.knowledge_title ?? row.knowledge_filename ?? 'Kho tri thức',
            tier: options.tier ?? 'B3',
            chunk: row.chunk_index ?? i,
            text: (row.content ?? '').normalize('NFC'),
            score: typeof row.score === 'number' ? row.score : 0,
            via: 'weknora' as const,
          }));
      } catch {
        return [];
      }
    },
  };
}

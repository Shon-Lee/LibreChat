import axios from 'axios';
import { isIP } from 'node:net';
import { Resolver } from 'node:dns/promises';
import { Worker } from 'node:worker_threads';
import type { Agent, ClientRequestArgs } from 'node:http';
import type { Agent as HttpsAgent } from 'node:https';
import type { Readable } from 'node:stream';
import type { Socket } from 'node:net';
import { createSSRFSafeAgents } from '../auth/agent';
import { isPrivateIP } from '../auth/ip';

export interface WebsiteBudgets {
  timeoutMs: number;
  maxBytes: number;
  maxRedirects: number;
  concurrency: number;
  ratePerMinute: number;
}

export type WebsiteCode =
  | 'BLOCKED_ADDRESS'
  | 'INVALID_URL'
  | 'SOCIAL_LINK'
  | 'DNS'
  | 'TIMEOUT'
  | 'TOO_LARGE'
  | 'BAD_TYPE'
  | 'HTTP_ERROR'
  | 'REDIRECT_LIMIT';

export type WebsiteResult =
  | { ok: true; value: { url: string; title: string; text: string; accessedAt: string } }
  | { ok: false; error: { code: WebsiteCode } };

export interface WebsiteClock {
  now: () => number;
  setTimeout: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeout: (timer: ReturnType<typeof setTimeout>) => void;
}

export interface WebsiteResponse {
  status: number;
  headers: Record<string, string | undefined>;
  body: Readable;
}

export interface WebsiteDependencies {
  resolve: (
    hostname: string,
    signal?: AbortSignal,
  ) => Promise<{ address: string; family: number }[]>;
  request: (url: string, config: WebsiteRequest) => Promise<WebsiteResponse>;
  parse: (
    body: string,
    html: boolean,
    signal?: AbortSignal,
  ) => { title: string; text: string } | Promise<{ title: string; text: string }>;
  clock: WebsiteClock;
  budgets: WebsiteBudgets;
}

/** Transport contract deliberately independent of axios. */
export interface WebsiteRequest {
  httpAgent: Agent;
  httpsAgent: HttpsAgent;
  proxy: false;
  maxRedirects: number;
  decompress: boolean;
  responseType: 'stream';
  timeout: number;
  signal: AbortSignal;
  maxContentLength: number;
  maxBodyLength: number;
  headers: Record<string, string>;
  validateStatus: (status: number) => boolean;
}

class WebsiteError extends Error {
  constructor(readonly code: WebsiteCode) {
    super(code);
  }
}

const socialHosts = [
  'facebook.com',
  'fb.com',
  'zalo.me',
  'shopee.vn',
  'tiktok.com',
  'lazada.vn',
  'instagram.com',
  'fb.me',
  'fb.watch',
  'm.me',
  'shope.ee',
  'tiki.vn',
  'sendo.vn',
  'youtube.com',
  'linkedin.com',
];

function target(input: string): URL {
  // Reject ambiguous backslash authority/path forms before WHATWG normalization.
  if (input.includes('\\')) throw new WebsiteError('INVALID_URL');
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new WebsiteError('INVALID_URL');
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.port ||
    url.username ||
    url.password ||
    url.href.length > 2048
  ) {
    throw new WebsiteError('INVALID_URL');
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') && !host.includes(':')) throw new WebsiteError('BLOCKED_ADDRESS');
  if (socialHosts.some((social) => host === social || host.endsWith(`.${social}`))) {
    throw new WebsiteError('SOCIAL_LINK');
  }
  url.hash = '';
  return url;
}

export function websiteTargetCode(input: string): WebsiteCode | undefined {
  try {
    target(input);
    return undefined;
  } catch (error) {
    return error instanceof WebsiteError ? error.code : 'INVALID_URL';
  }
}

function blocked(address: string): boolean {
  if (!isIP(address)) {
    return true;
  }
  if (address.includes('%')) return true;
  // URL canonicalization compresses expanded IPv6 before the shared range checks.
  const normalized =
    isIP(address) === 6 ? new URL(`http://[${address}]/`).hostname.slice(1, -1) : address;
  return (
    isPrivateIP(normalized) ||
    /^(?:ff[0-9a-f]{2}:|2001:(?:0:|:)|64:ff9b:1:|::ffff:0:|fe[c-f][0-9a-f]:|100::|2001:db8:)/i.test(
      normalized,
    )
  );
}

async function addresses(
  hostname: string,
  resolve: WebsiteDependencies['resolve'],
  signal: AbortSignal,
) {
  const host = hostname.replace(/^\[|\]$/g, '');
  let results: { address: string; family: number }[];
  try {
    if (signal.aborted) throw new WebsiteError('TIMEOUT');
    results = isIP(host) ? [{ address: host, family: isIP(host) }] : await resolve(host, signal);
  } catch {
    if (signal.aborted) throw new WebsiteError('TIMEOUT');
    throw new WebsiteError('DNS');
  }
  if (!results.length) {
    throw new WebsiteError('DNS');
  }
  if (results.some(({ address, family }) => blocked(address) || isIP(address) !== family)) {
    throw new WebsiteError('BLOCKED_ADDRESS');
  }
  return results.sort((a, b) => a.family - b.family);
}

type ConnectAgent = {
  createConnection: (
    options: ClientRequestArgs,
    callback: (error: Error | null, socket?: Socket) => void,
  ) => Socket | undefined;
};

/** Fresh DNS at connect, then pin that validated IP; retain the unchanged shared agent guard. */
function guardConnect(agent: Agent, deps: WebsiteDependencies, signal: AbortSignal): void {
  const internal = agent as unknown as ConnectAgent;
  const connect = internal.createConnection.bind(agent);
  internal.createConnection = (options, callback) => {
    const hostname = String(options.host ?? '');
    void addresses(hostname, deps.resolve, signal).then(
      (resolved) => {
        if (signal.aborted) {
          callback(new WebsiteError('TIMEOUT'));
          return;
        }
        let index = 0;
        const attempt = () => {
          if (signal.aborted) return callback(new WebsiteError('TIMEOUT'));
          let settled = false;
          let socket: Socket | undefined;
          const cleanup = () => {
            signal.removeEventListener('abort', abort);
            socket?.removeListener('connect', connected);
            socket?.removeListener('error', failed);
          };
          const failed = (error: Error) => {
            if (settled) return;
            settled = true;
            cleanup();
            socket?.destroy();
            if (!signal.aborted && index < resolved.length) attempt();
            else callback(error);
          };
          const abort = () => failed(new WebsiteError('TIMEOUT'));
          const connected = () => {
            if (settled) return;
            settled = true;
            cleanup();
            callback(null, socket);
          };
          const created = (error: Error | null, value?: Socket) => {
            if (settled) return;
            if (error) return failed(error);
            if (socket) return;
            socket = value;
            if (socket?.connecting) {
              socket.once('error', failed);
              socket.once('connect', connected);
              signal.addEventListener('abort', abort, { once: true });
            } else connected();
          };
          try {
            const value = connect({ ...options, host: resolved[index++].address }, created);
            if (value) created(null, value);
          } catch (error) {
            failed(error instanceof Error ? error : new WebsiteError('HTTP_ERROR'));
          }
        };
        attempt();
      },
      (error: Error) => callback(error),
    );
    return undefined;
  };
}

// A literal survives tsdown/rollup unchanged; no worker asset or source path is needed in dist.
// Resolve the existing sanitizer's production dependency on the host, never relative to eval/CWD.
const parseWorkerCode = String.raw`
(() => {
  const { parentPort, workerData } = require('node:worker_threads');
  const { getHeapStatistics } = require('node:v8');
  const { body, html, parserPath } = workerData;
  // Parent --max-old-space-size can override resourceLimits (the image sets it).
  // Check heap use during extraction as well; the byte/tag caps bound work between checks.
  let events = 0;
  const checkHeap = () => {
    if (getHeapStatistics().used_heap_size > 64 * 1024 * 1024) {
      throw Object.assign(new Error('Parser heap limit'), { code: 'PARSE_HEAP_LIMIT' });
    }
  };
  const tick = () => { if ((++events & 511) === 0) checkHeap(); };
  const clean = (value, limit) => value.replace(/\s+/g, ' ')
    .replace(/[\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    // Bound canonical reordering before entering ICU's uninterruptible NFC call.
    .replace(/(\p{M}{4})\p{M}+/gu, '$1')
    .trim().slice(0, limit).normalize('NFC').trim();
  // Reject above 20k tags as TOO_LARGE (an existing persisted resource-limit code).
  const tags = /<\/?[a-z]/gi;
  let count = 0;
  while (html && tags.exec(body)) {
    if (++count > 20000) {
      parentPort.postMessage({ error: 'TOO_LARGE' });
      return;
    }
  }
  if (!html) {
    parentPort.postMessage({ title: '', text: clean(body, 20000) });
    return;
  }
  const { Parser } = require(parserPath);
  checkHeap();
  const dropped = new Set(['script', 'style', 'nav', 'header', 'footer', 'form',
    'iframe', 'object', 'template', 'noscript', 'svg', 'button', 'select']);
  const text = [], title = [];
  let skipDepth = 0, inTitle = false, seenTitle = false;
  new Parser({
    onopentag(tag, attrs) {
      tick();
      if (skipDepth) { skipDepth++; return; }
      if (dropped.has(tag) || 'hidden' in attrs ||
          (attrs['aria-hidden'] || '').trim().toLowerCase() === 'true' ||
          /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\s*(?:!important\s*)?(?:;|$)/i.test(attrs.style || '')) {
        skipDepth = 1;
        return;
      }
      text.push(' ');
      if (tag === 'title' && !seenTitle) { inTitle = true; seenTitle = true; }
    },
    onclosetag(tag) {
      tick();
      if (skipDepth) { skipDepth--; return; }
      text.push(' ');
      if (tag === 'title') inTitle = false;
    },
    ontext(value) {
      tick();
      if (skipDepth) return;
      text.push(value);
      if (inTitle) title.push(value);
    }
  }, { decodeEntities: true }).end(body);
  checkHeap();
  parentPort.postMessage({ title: clean(title.join(''), 500),
    text: clean(text.join(''), 20000) });
})();
`;

export function parseWebsite(
  body: string,
  html: boolean,
  signal: AbortSignal = AbortSignal.timeout(8000),
): Promise<{ title: string; text: string }> {
  if (signal.aborted) return Promise.reject(new WebsiteError('TIMEOUT'));
  return new Promise((resolve, reject) => {
    const worker = new Worker(parseWorkerCode, {
      eval: true,
      // Keep parent loaders/preloads and NODE_OPTIONS out of this isolated parser.
      execArgv: [],
      env: {},
      workerData: {
        body,
        html,
        parserPath: require.resolve('htmlparser2', { paths: [require.resolve('sanitize-html')] }),
      },
      resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 },
    });
    let settled = false;
    const finish = (error?: WebsiteError, value?: { title: string; text: string }) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', abort);
      // Request termination before settling the parser promise.
      void worker.terminate().then(() => {
        if (error) reject(error);
        else resolve(value!);
      }, reject);
    };
    const abort = () => finish(new WebsiteError('TIMEOUT'));
    signal.addEventListener('abort', abort, { once: true });
    worker.once('message', (value: { title: string; text: string; error?: WebsiteCode }) =>
      value.error ? finish(new WebsiteError(value.error)) : finish(undefined, value),
    );
    worker.once('error', (error: NodeJS.ErrnoException) =>
      finish(
        new WebsiteError(
          ['ERR_WORKER_OUT_OF_MEMORY', 'PARSE_HEAP_LIMIT'].includes(error.code ?? '')
            ? 'TOO_LARGE'
            : 'HTTP_ERROR',
        ),
      ),
    );
    worker.once('exit', () => finish(new WebsiteError('HTTP_ERROR')));
    if (signal.aborted) abort();
  });
}

function decode(body: Buffer, contentType: string, html: boolean): string {
  const charset = /charset\s*=\s*["']?([\w-]+)/i;
  const label = (
    charset.exec(contentType)?.[1] ??
    (html
      ? /<meta\b[^>]*charset\s*=\s*["']?([\w-]+)/i.exec(
          body.subarray(0, 8192).toString('latin1'),
        )?.[1]
      : '') ??
    'utf-8'
  ).toLowerCase();
  const allowed = new Set([
    'utf-8',
    'utf8',
    'windows-1258',
    'windows-1252',
    'iso-8859-1',
    'us-ascii',
  ]);
  return new TextDecoder(allowed.has(label) ? label : 'utf-8').decode(body);
}

export const websiteClock: WebsiteClock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (timer) => clearTimeout(timer),
};

export function websiteDefaults(budgets: WebsiteBudgets): WebsiteDependencies {
  return {
    budgets,
    clock: websiteClock,
    parse: parseWebsite,
    resolve: async (host, signal) => {
      const resolver = new Resolver({ timeout: budgets.timeoutMs, tries: 1 });
      const abort = () => resolver.cancel();
      if (signal?.aborted) throw new WebsiteError('TIMEOUT');
      signal?.addEventListener('abort', abort, { once: true });
      try {
        const answers = await Promise.allSettled([
          resolver.resolve4(host),
          resolver.resolve6(host),
        ]);
        if (signal?.aborted) throw new WebsiteError('TIMEOUT');
        const resolved = answers.flatMap((answer, index) =>
          answer.status === 'fulfilled'
            ? answer.value.map((address) => ({ address, family: index === 0 ? 4 : 6 }))
            : [],
        );
        // No-data for one family is normal; timeouts/operational failures fail closed.
        if (
          answers.some(
            (answer) =>
              answer.status === 'rejected' &&
              !['ENODATA', 'ENOTFOUND'].includes(String(answer.reason?.code)),
          )
        ) {
          throw new WebsiteError('DNS');
        }
        return resolved;
      } finally {
        signal?.removeEventListener('abort', abort);
        resolver.cancel();
      }
    },
    request: async (url, config) => {
      const response = await axios.get<Readable>(url, config);
      const headers: WebsiteResponse['headers'] = {};
      for (const name of ['location', 'content-type', 'content-encoding', 'content-length']) {
        const value = response.headers[name];
        headers[name] = typeof value === 'string' ? value : undefined;
      }
      return { status: response.status, headers, body: response.data };
    },
  };
}

export function createWebsiteReader(
  deps: WebsiteDependencies,
): (input: string, signal?: AbortSignal) => Promise<WebsiteResult> {
  return async (input: string, signal?: AbortSignal): Promise<WebsiteResult> => {
    const controller = new AbortController();
    const agents = createSSRFSafeAgents(null, null, { blockLiteralHosts: true });
    guardConnect(agents.httpAgent, deps, controller.signal);
    guardConnect(agents.httpsAgent, deps, controller.signal);
    let body: Readable | undefined;
    const deadline = deps.clock.now() + deps.budgets.timeoutMs;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let onAbort: () => void;
    const timeout = new Promise<never>((_resolve, reject) => {
      onAbort = () => {
        controller.abort();
        body?.destroy();
        reject(new WebsiteError('TIMEOUT'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      timer = deps.clock.setTimeout(onAbort, deps.budgets.timeoutMs);
      if (signal?.aborted) onAbort();
    });
    const read = async (): Promise<WebsiteResult> => {
      let url = target(input);
      for (let redirects = 0; ; redirects++) {
        await addresses(url.hostname, deps.resolve, controller.signal);
        if (controller.signal.aborted || deps.clock.now() >= deadline) {
          throw new WebsiteError('TIMEOUT');
        }
        const response = await deps.request(url.href, {
          ...agents,
          proxy: false,
          maxRedirects: 0,
          decompress: false,
          responseType: 'stream',
          timeout: Math.max(1, deadline - deps.clock.now()),
          signal: controller.signal,
          // Own the streamed limit so axios cannot turn TOO_LARGE into ERR_BAD_RESPONSE.
          maxContentLength: -1,
          maxBodyLength: deps.budgets.maxBytes,
          headers: { Accept: 'text/html, text/plain', 'Accept-Encoding': 'identity' },
          validateStatus: () => true,
        });
        body = response.body;
        if (controller.signal.aborted) {
          body.destroy();
          throw new WebsiteError('TIMEOUT');
        }
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          body.destroy();
          if (redirects >= deps.budgets.maxRedirects) {
            throw new WebsiteError('REDIRECT_LIMIT');
          }
          if (!response.headers.location) {
            throw new WebsiteError('HTTP_ERROR');
          }
          const next = target(new URL(response.headers.location, url).href);
          if (url.protocol === 'https:' && next.protocol === 'http:') {
            throw new WebsiteError('INVALID_URL');
          }
          url = next;
          continue;
        }
        if (response.status < 200 || response.status >= 300) {
          throw new WebsiteError('HTTP_ERROR');
        }
        const type = response.headers['content-type']?.split(';')[0].trim().toLowerCase();
        const encoding = response.headers['content-encoding']?.trim().toLowerCase();
        if (
          !['text/html', 'text/plain'].includes(type ?? '') ||
          (encoding && encoding !== 'identity')
        ) {
          throw new WebsiteError('BAD_TYPE');
        }
        if (Number(response.headers['content-length']) > deps.budgets.maxBytes) {
          throw new WebsiteError('TOO_LARGE');
        }
        const chunks: Buffer[] = [];
        let bytes = 0;
        for await (const chunk of body) {
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          bytes += buffer.length;
          if (bytes > deps.budgets.maxBytes) {
            throw new WebsiteError('TOO_LARGE');
          }
          chunks.push(buffer);
        }
        const parsed = await deps.parse(
          decode(
            Buffer.concat(chunks),
            response.headers['content-type'] ?? '',
            type === 'text/html',
          ),
          type === 'text/html',
          controller.signal,
        );
        if (deps.clock.now() >= deadline || controller.signal.aborted) {
          throw new WebsiteError('TIMEOUT');
        }
        // Evidence only: no prompt construction or instruction interpretation belongs here.
        return {
          ok: true,
          value: {
            url: url.href,
            title: parsed.title.normalize('NFC').slice(0, 500) || url.hostname,
            text: parsed.text.normalize('NFC').slice(0, 20000),
            accessedAt: new Date(deps.clock.now()).toISOString(),
          },
        };
      }
    };
    try {
      return await Promise.race([read(), timeout]);
    } catch (error) {
      let code: WebsiteCode = 'HTTP_ERROR';
      if (error instanceof WebsiteError) {
        code = error.code;
      } else if (error instanceof Error && 'code' in error) {
        if (['ECONNABORTED', 'ETIMEDOUT', 'ERR_CANCELED'].includes(String(error.code))) {
          code = 'TIMEOUT';
        } else if (error.code === 'ESSRF' || error.code === 'BLOCKED_ADDRESS') {
          code = 'BLOCKED_ADDRESS';
        } else if (['ENOTFOUND', 'EAI_AGAIN', 'DNS'].includes(String(error.code))) {
          code = 'DNS';
        }
      }
      return { ok: false, error: { code } };
    } finally {
      signal?.removeEventListener('abort', onAbort!);
      if (timer !== undefined) deps.clock.clearTimeout(timer);
      controller.abort();
      body?.destroy();
      agents.httpAgent.destroy();
      agents.httpsAgent.destroy();
    }
  };
}

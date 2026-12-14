const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const MAX_HOPS = 3;
const MAX_HTML = 300_000;

export type PageFetch =
  | { ok: true; url: string; html: string }
  | { ok: false; reason: 'blocked' | 'unreachable' };

export interface PageFetchDeps {
  fetchImpl: typeof fetch;
  /** Returns the offending host when the address must not be requested (SSRF guard). */
  blockedHost: (url: string) => Promise<string | null>;
  /** Epoch ms after which no further request starts. */
  deadline: number;
}

/** http(s) only, default ports only, no credentials in the address. */
function plainPublicUrl(u: URL): boolean {
  return (
    /^https?:$/.test(u.protocol) &&
    !u.username &&
    !u.password &&
    (u.port === '' || u.port === '80' || u.port === '443')
  );
}

/**
 * Reads at most `maxBytes` UTF-8 bytes from a response stream and cancels the rest so an
 * oversized or endless target page cannot OOM a 128 MB Cloudflare Worker.
 */
async function readLimitedText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body || typeof res.body.getReader !== 'function') {
    return (await res.text()).slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const take = Math.min(value.byteLength, maxBytes - total);
      chunks.push(take === value.byteLength ? value : value.subarray(0, take));
      total += take;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(out).slice(0, maxBytes);
}

/**
 * Fetches one page and follows at most three redirects itself (workerd accepts only 'follow' or 'manual'),
 * checking every hop against the SSRF guard before it is requested.
 */
export async function fetchPage(start: string, deps: PageFetchDeps): Promise<PageFetch> {
  let url = start;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      return { ok: false, reason: 'unreachable' };
    }
    if (!plainPublicUrl(target) || (await deps.blockedHost(target.href))) {
      return { ok: false, reason: 'blocked' };
    }
    const left = deps.deadline - Date.now();
    if (left < 500) return { ok: false, reason: 'unreachable' };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), left);
    try {
      // Called as a bare function: workerd throws "Illegal invocation" when fetch runs with another object as `this`.
      const { fetchImpl } = deps;
      const res = await fetchImpl(target.href, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.6',
          'User-Agent': BROWSER_UA,
        },
      });
      const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (location) {
        await res.body?.cancel().catch(() => undefined);
        url = new URL(location, target).href;
        continue;
      }
      const type = (res.headers.get('content-type') ?? '').toLowerCase();
      if (!res.ok || (!type.includes('text/html') && !type.includes('xhtml'))) {
        await res.body?.cancel().catch(() => undefined);
        return { ok: false, reason: 'unreachable' };
      }
      return { ok: true, url: target.href, html: await readLimitedText(res, MAX_HTML) };
    } catch {
      return { ok: false, reason: 'unreachable' };
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, reason: 'unreachable' };
}

/** The address itself, then the www or non-www twin, then the https twin of an http address. */
export function addressVariants(url: string): string[] {
  try {
    const u = new URL(url);
    const out = [u.href];
    const twin = new URL(u.href);
    twin.hostname = u.hostname.startsWith('www.') ? u.hostname.slice(4) : `www.${u.hostname}`;
    out.push(twin.href);
    if (u.protocol === 'http:') {
      const secure = new URL(u.href);
      secure.protocol = 'https:';
      out.unshift(secure.href);
    }
    return [...new Set(out)];
  } catch {
    return [url];
  }
}

/** Home page under the first address variant that answers, each variant tried against the shared deadline. */
export async function fetchHome(start: string, deps: PageFetchDeps): Promise<PageFetch> {
  let last: PageFetch = { ok: false, reason: 'unreachable' };
  for (const variant of addressVariants(start)) {
    const got = await fetchPage(variant, deps);
    if (got.ok || got.reason === 'blocked') return got;
    last = got;
  }
  return last;
}

import {
  bearer,
  readCookie,
  refreshCookie,
  REFRESH_COOKIE,
  sessionKey,
  signToken,
  verifyToken,
} from './auth';
import { publicUser, startupConfig } from './boot';
import { buildHandlers } from './handlers';
import { ensureDemoWorkspace } from './seed';
import { createAnonUser, takeAiSlot, takeResearchSlot } from './anon';
import { ingestPlanDossier } from './edge-knowledge';
import { runHandler } from './shim';
import { ingestUploadedFile } from './upload';
import { assertSafeZipSize } from './zip';
import { createMcpKey, handleMcpGateway, listMcpKeys, revokeMcpKey } from './edge-mcp';
import type { CeoOperation } from './handlers';
import type { CeoFile } from 'librechat-data-provider';

const MAX_JSON_BYTES = 2 * 1024 * 1024;
/** Workbook ingest sends the file as base64 inside JSON, so it needs room for a full upload. */
const MAX_INGEST_JSON_BYTES = 20 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

type Route = [method: string, pattern: string, operation: CeoOperation];
/** Mirrors api/server/routes/ceo.js 1:1. */
const ROUTES: Route[] = [
  ['GET', '/status', 'status'],
  ['GET', '/mcp', 'mcpManifest'],
  ['GET', '/companies', 'companies'],
  ['POST', '/companies', 'companyCreate'],
  ['PATCH', '/companies/:companyId', 'companyPatch'],
  ['GET', '/companies/:companyId/overview', 'overview'],
  ['GET', '/companies/:companyId/threads', 'threads'],
  ['POST', '/companies/:companyId/threads', 'threadCreate'],
  ['GET', '/companies/:companyId/threads/:threadId', 'thread'],
  ['POST', '/companies/:companyId/threads/:threadId/messages', 'message'],
  ['POST', '/companies/:companyId/threads/:threadId/messages/stream', 'messageStream'],
  ['GET', '/companies/:companyId/docs', 'docs'],
  ['GET', '/companies/:companyId/docs/:docId', 'doc'],
  ['POST', '/companies/:companyId/docs/:docId/lock', 'docLock'],
  ['POST', '/companies/:companyId/docs/:docId/share', 'docShare'],
  ['POST', '/companies/:companyId/docs/:docId/weekly', 'weekly'],
  ['PATCH', '/companies/:companyId/docs/:docId/lean', 'leanPatch'],
  ['PATCH', '/companies/:companyId/docs/:docId/actuals', 'actualsPatch'],
  ['PATCH', '/companies/:companyId/docs/:docId/targets/:targetId', 'targetPatch'],
  ['PATCH', '/companies/:companyId/docs/:docId/blocks', 'blocksPatch'],
  ['PATCH', '/companies/:companyId/docs/:docId/flows', 'flowsPatch'],
  ['POST', '/companies/:companyId/fast-onboard', 'fastOnboard'],
  ['POST', '/companies/:companyId/docs/:docId/items', 'itemCreate'],
  ['POST', '/companies/:companyId/docs/:docId/items/accept-all', 'itemsAcceptAll'],
  ['PATCH', '/companies/:companyId/docs/:docId/items/:itemId', 'itemPatch'],
  ['POST', '/companies/:companyId/files', 'fileUpload'],
  ['GET', '/companies/:companyId/files', 'files'],
  ['GET', '/companies/:companyId/files/:fileId', 'file'],
  ['GET', '/companies/:companyId/aop', 'aopGet'],
  ['POST', '/companies/:companyId/aop', 'aopSave'],
  ['POST', '/companies/:companyId/aop/ingest', 'aopIngest'],
  ['POST', '/companies/:companyId/aop/override', 'aopOverride'],
  ['POST', '/companies/:companyId/aop/understand', 'aopUnderstand'],
  ['POST', '/companies/:companyId/aop/advise', 'aopAdvise'],
  ['POST', '/companies/:companyId/aop/research', 'aopResearch'],
  ['GET', '/companies/:companyId/aop/research/:jobId', 'aopResearchGet'],
  ['GET', '/company/:companyId/graph', 'aopGet'],
  ['POST', '/company/:companyId/ingest', 'aopIngest'],
  ['POST', '/company/:companyId/override', 'aopOverride'],
  ['POST', '/company/:companyId/understand', 'aopUnderstand'],
  ['POST', '/company/:companyId/advise', 'aopAdvise'],
];

const DOSSIER_OPS = new Set<CeoOperation>(['message', 'docLock', 'fastOnboard']);
const AI_RATE_LIMITED_OPS = new Set<CeoOperation>([
  'message',
  'messageStream',
  'aopIngest',
  'aopUnderstand',
  'aopAdvise',
  'fileUpload',
  'fastOnboard',
]);

/** Clones headers (required for immutable ASSETS responses) and applies baseline security headers. */
function withSecurityHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), geolocation=(), payment=(), microphone=(self)');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

function matchRoute(method: string, path: string) {
  const segments = path.split('/').filter(Boolean);
  for (const [m, pattern, operation] of ROUTES) {
    if (m !== method) continue;
    const parts = pattern.split('/').filter(Boolean);
    if (parts.length !== segments.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    parts.forEach((part, i) => {
      if (!ok) return;
      if (part.startsWith(':')) {
        try {
          params[part.slice(1)] = decodeURIComponent(segments[i]);
        } catch {
          ok = false;
        }
      } else if (part !== segments[i]) {
        ok = false;
      }
    });
    if (ok) return { operation, params };
  }
  return null;
}

/** Empty answers for chrome endpoints the SPA shell polls but the CEO workspace does not use. */
const EMPTY_LISTS: Record<string, unknown> = {
  '/api/files': [],
  '/api/projects': { projects: [], nextCursor: null, hasNextPage: false },
  '/api/convos': { conversations: [], nextCursor: null },
  '/api/search/enable': false,
  '/api/agents/chat/active': { activeJobIds: [] },
  '/api/user/settings/favorites': [],
  /* The SPA types this as string[] and iterates it; an object here crashes the sidebar render. */
  '/api/user/settings/pinned-order': [],
};

const json = (body: unknown, status = 200, headers?: HeadersInit) =>
  Response.json(body, { status, headers });
const noStore = { 'Cache-Control': 'no-store' };

/**
 * Public demo entry: a valid refresh cookie keeps its own anonymous visitor; a missing, expired or
 * legacy shared-demo cookie gets a new one. Capped per IP per hour so D1 cannot be spammed.
 */
async function anonSession(request: Request, env: Env): Promise<Response> {
  const cookie = readCookie(request.headers.get('Cookie'), REFRESH_COOKIE);
  const userId = cookie ? await verifyToken(await sessionKey(env), cookie, 'refresh') : null;
  const own = userId ? await userById(env, userId) : null;
  if (own && own.email !== SHARED_DEMO_EMAIL(env)) return sessionResponse(env, own.id);
  const created = await createAnonUser(env, request.headers.get('CF-Connecting-IP') ?? '');
  if (!created.ok) {
    return json(
      { code: created.error.code, message: 'Too many new visitors from this network' },
      429,
      { ...noStore, 'Retry-After': '3600' },
    );
  }
  return sessionResponse(env, created.userId);
}

/** The retired shared account: cookies still pointing at it are replaced, never reused. */
const SHARED_DEMO_EMAIL = (env: Env) =>
  (env.CEO_OS_DEMO_EMAIL || 'demo@ceo-os.local').trim().toLowerCase();

async function userById(env: Env, id: string) {
  return env.DB.prepare('SELECT * FROM users WHERE id = ?')
    .bind(id)
    .first<{ id: string; email: string; name: string; created_at: string }>();
}

async function sessionResponse(env: Env, userId: string, status = 200): Promise<Response> {
  const user = await userById(env, userId);
  if (!user) return json({ message: 'Unauthorized' }, 401, noStore);
  const key = await sessionKey(env);
  const [token, refresh] = await Promise.all([
    signToken(key, userId, 'access'),
    signToken(key, userId, 'refresh'),
  ]);
  const headers = new Headers(noStore);
  headers.append('Set-Cookie', refreshCookie(refresh));
  headers.append('Set-Cookie', 'token_provider=librechat; Path=/; Secure; SameSite=Lax');
  return json({ token, user: publicUser(user) }, status, headers);
}

async function authenticate(request: Request, env: Env): Promise<string | null> {
  const token = bearer(request.headers.get('Authorization'));
  if (!token) return null;
  return verifyToken(await sessionKey(env), token, 'access');
}

async function readBodyCapped(request: Request, maxBytes: number): Promise<string | null> {
  if (!request.body || typeof request.body.getReader !== 'function') {
    const text = await request.text();
    return new TextEncoder().encode(text).byteLength > maxBytes ? null : text;
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder('utf-8').decode(out);
}

async function readJson(
  request: Request,
  maxBytes = MAX_JSON_BYTES,
): Promise<{ ok: true; value: unknown } | { ok: false }> {
  if (request.method === 'GET' || request.method === 'HEAD') return { ok: true, value: {} };
  const length = Number(request.headers.get('Content-Length') ?? 0);
  if (length > maxBytes) return { ok: false };
  const text = await readBodyCapped(request, maxBytes);
  if (text === null) return { ok: false };
  if (!text.trim()) return { ok: true, value: {} };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

async function handleCeo(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  url: URL,
): Promise<Response> {
  const path = url.pathname.slice('/api/ceo'.length) || '/';
  if (request.method === 'POST' && path === '/demo-session') {
    if (env.ALLOW_DEMO_SESSION !== 'true') return json({ code: 'CEO_NOT_FOUND' }, 404, noStore);
    return anonSession(request, env);
  }
  if (request.method === 'POST' && path === '/demo-sample') {
    // The finished Phú An story, built inside the caller's own space on request.
    const sampleUser = await authenticate(request, env);
    if (!sampleUser) return json({ code: 'CEO_UNAUTHORIZED' }, 401, noStore);
    if (env.ALLOW_DEMO_SESSION !== 'true') return json({ code: 'CEO_NOT_FOUND' }, 404, noStore);
    await ensureDemoWorkspace(env, ctx, sampleUser);
    return json({ ok: true }, 200, noStore);
  }
  const publicToken = /^\/public\/dossier\/([^/]+)$/.exec(path);
  if (request.method === 'GET' && publicToken) {
    let token = '';
    try {
      token = decodeURIComponent(publicToken[1]);
    } catch {
      return json({ code: 'CEO_NOT_FOUND' }, 404, noStore);
    }
    const res = await runHandler(
      buildHandlers(env).handlers('publicDossier'),
      { params: { token }, query: {}, body: {}, userId: '', signal: request.signal },
      ctx,
    );
    const headers = new Headers(res.headers);
    headers.set('Cache-Control', 'no-store');
    headers.set('X-Robots-Tag', 'noindex');
    return new Response(res.body, { status: res.status, headers });
  }
  const userId = await authenticate(request, env);
  if (!userId) return json({ message: 'Unauthorized' }, 401, noStore);

  // MCP API key management for connecting external AIs (Claude, ChatGPT, Cursor, Gemini CLI).
  if (request.method === 'GET' && path === '/mcp/keys') {
    return listMcpKeys(env, userId, url.origin);
  }
  if (request.method === 'POST' && path === '/mcp/keys') {
    const body = await readJson(request);
    if (!body.ok) return json({ code: 'CEO_INVALID' }, 400);
    return createMcpKey(env, userId, body.value);
  }
  const mcpKeyMatch = /^\/mcp\/keys\/([^/]+)$/.exec(path);
  if (request.method === 'DELETE' && mcpKeyMatch) {
    return revokeMcpKey(env, userId, decodeURIComponent(mcpKeyMatch[1]));
  }

  const route = matchRoute(request.method, path);
  if (!route) return json({ code: 'CEO_NOT_FOUND' }, 404);
  if (route.operation === 'aopResearch' && !(await takeResearchSlot(env, userId))) {
    return json(
      { code: 'CEO_RATE_LIMITED', message: 'Quá nhiều lượt nghiên cứu trong một giờ' },
      429,
      { ...noStore, 'Retry-After': '3600' },
    );
  }
  if (AI_RATE_LIMITED_OPS.has(route.operation) && !(await takeAiSlot(env, userId))) {
    return json({ code: 'CEO_RATE_LIMITED', message: 'Quá nhiều yêu cầu AI trong một giờ' }, 429, {
      ...noStore,
      'Retry-After': '3600',
    });
  }

  const { handlers } = buildHandlers(env);
  const query: Record<string, unknown> = Object.fromEntries(url.searchParams);
  if (route.operation === 'fileUpload') {
    const length = Number(request.headers.get('Content-Length') ?? 0);
    if (length > MAX_UPLOAD_BYTES + 1024 * 1024) return json({ code: 'CEO_FILE_TOO_LARGE' }, 400);
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return json({ code: 'CEO_INVALID' }, 400);
    }
    const part = form.get('file');
    if (!(part instanceof File)) return json({ code: 'CEO_INVALID' }, 400);
    if (part.size > MAX_UPLOAD_BYTES) return json({ code: 'CEO_FILE_TOO_LARGE' }, 400);
    const bytes = new Uint8Array(await part.arrayBuffer());
    // Reject zip bombs (OOXML .xlsx or renamed ZIP) at the edge before storing a file row or parsing.
    if (bytes.byteLength >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
      try {
        await assertSafeZipSize(bytes, { name: part.name });
      } catch (err) {
        const msg = (err as Error)?.message;
        const code = msg === 'CEO_ZIP_TOO_MANY_ENTRIES' ? msg : 'CEO_ZIP_TOO_LARGE';
        return json({ code }, 400);
      }
    }
    const res = await runHandler(
      handlers('fileUpload'),
      {
        params: route.params,
        query,
        body: {},
        userId,
        // Multer exposes names decoded as latin1; the handler repairs that, so mirror it.
        file: {
          buffer: Buffer.from(bytes),
          size: bytes.length,
          originalname: Buffer.from(part.name, 'utf8').toString('latin1'),
          mimetype: part.type,
        },
        signal: request.signal,
      },
      ctx,
    );
    if (res.status === 201) {
      const file = (await res.clone().json()) as CeoFile;
      await ingestUploadedFile(
        env,
        { userId, companyId: route.params.companyId ?? '' },
        file,
        bytes,
      );
    }
    return res;
  }
  const body = await readJson(
    request,
    route.operation === 'aopIngest' ? MAX_INGEST_JSON_BYTES : MAX_JSON_BYTES,
  );
  if (!body.ok) return json({ code: 'CEO_INVALID' }, 400);
  const res = await runHandler(
    handlers(route.operation),
    { params: route.params, query, body: body.value, userId, signal: request.signal },
    ctx,
  );
  if (res.ok && DOSSIER_OPS.has(route.operation)) {
    const scope = { userId, companyId: route.params.companyId ?? '' };
    const copy = res.clone();
    ctx.waitUntil(
      copy
        .json()
        .then((out) => ingestPlanDossier(env, scope, (out as { doc?: unknown }).doc ?? out))
        .catch(() => undefined),
    );
  }
  return res;
}

async function handleApi(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  url: URL,
): Promise<Response> {
  const { pathname } = url;
  const method = request.method;
  if (pathname === '/api/ceo' || pathname.startsWith('/api/ceo/'))
    return handleCeo(request, env, ctx, url);
  if (method === 'GET' && pathname === '/api/config')
    return json(startupConfig(url.origin), 200, noStore);
  // LibreChat reads any truthy body as a banner and draws an empty dismissible strip; none is null.
  if (method === 'GET' && pathname === '/api/banner') return json(null, 200, noStore);
  if (method === 'GET' && pathname === '/api/endpoints') return json({}, 200, noStore);
  if (method === 'GET' && pathname === '/api/models') return json({}, 200, noStore);
  if (method === 'GET' && pathname in EMPTY_LISTS) return json(EMPTY_LISTS[pathname], 200, noStore);
  if (method === 'GET' && pathname.startsWith('/api/roles/')) {
    return json(
      { name: decodeURIComponent(pathname.slice('/api/roles/'.length)), permissions: {} },
      200,
      noStore,
    );
  }
  if (method === 'POST' && pathname === '/api/auth/refresh') {
    if (env.ALLOW_DEMO_SESSION === 'true') return anonSession(request, env);
    const cookie = readCookie(request.headers.get('Cookie'), REFRESH_COOKIE);
    const userId = cookie ? await verifyToken(await sessionKey(env), cookie, 'refresh') : null;
    if (userId) return sessionResponse(env, userId);
    return json({ message: 'Refresh token not provided' }, 401, noStore);
  }
  if (method === 'POST' && pathname === '/api/auth/logout') {
    const headers = new Headers(noStore);
    headers.append('Set-Cookie', refreshCookie(null));
    return json({ message: 'Logout successful' }, 200, headers);
  }
  if (method === 'GET' && pathname === '/api/user') {
    const userId = await authenticate(request, env);
    const user = userId ? await userById(env, userId) : null;
    return user
      ? json(publicUser(user), 200, noStore)
      : json({ message: 'Unauthorized' }, 401, noStore);
  }
  return json({ code: 'NOT_FOUND' }, 404, noStore);
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/health') {
        return withSecurityHeaders(json({ status: 'ok', service: 'ceo-os-edge' }, 200, noStore));
      }
      if (url.pathname === '/api/mcp' || url.pathname === '/mcp') {
        return withSecurityHeaders(await handleMcpGateway(request, env, ctx, url));
      }
      if (url.pathname.startsWith('/api/')) {
        return withSecurityHeaders(await handleApi(request, env, ctx, url));
      }
      if (
        env.ALLOW_DEMO_SESSION === 'true' &&
        /^\/(?:login(?:\/.*)?|register|forgot-password|reset-password)\/?$/i.test(url.pathname)
      ) {
        return withSecurityHeaders(
          new Response(null, {
            status: 302,
            headers: { Location: '/chat', ...noStore },
          }),
        );
      }
      return withSecurityHeaders(await env.ASSETS.fetch(request));
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          msg: 'unhandled',
          path: url.pathname,
          name: (error as Error)?.name,
        }),
      );
      return withSecurityHeaders(json({ code: 'CEO_INTERNAL' }, 500, noStore));
    }
  },
} satisfies ExportedHandler<Env>;

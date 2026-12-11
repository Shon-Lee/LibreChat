#!/usr/bin/env node
// Local dev tool, never bundled into the Worker or the client.
// An OpenAI-compatible bridge (POST /responses, POST /chat/completions) in front of `claude -p` on Sonnet, so the
// live research test and the local app can run on this machine's Claude Code login (subscription quota) while the
// deployed Worker stays on AIXING. Loopback only; it needs no key and ignores the Authorization header.
//
//   node scripts/ceo/claude-bridge.mjs            # listens on 127.0.0.1:8799
//   BRIDGE_PORT=9000 BRIDGE_MAX=4 BRIDGE_TIMEOUT_MS=900000 node scripts/ceo/claude-bridge.mjs
//
// Each CLI call runs in an empty temp folder, with no MCP server, no plugin, no hook/skill/setting source and a
// one-line system prompt; only WebSearch and the raw page reader (scripts/ceo/claude-pagereader-mcp.mjs, no model in
// between; WebFetch is disallowed) are ever allowed, and only on /responses (or on
// /chat/completions when the request carries a web_search tool). The prompt text is never logged.
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = Number(process.env.BRIDGE_PORT) || 8799;
const MAX_PROCS = Math.max(1, Number(process.env.BRIDGE_MAX) || 8);
const CALL_TIMEOUT_MS = Number(process.env.BRIDGE_TIMEOUT_MS) || 900_000;
/** Headers are sent early when a call runs long, so the client's own header timeout (300 s in undici) never fires. */
const EARLY_HEADERS_MS = Number(process.env.BRIDGE_EARLY_HEADERS_MS) || 200_000;
const MAX_BODY = 4_000_000;
const AUDIT_DIR = path.join(root, '.audit', 'bridge');
const MODEL = 'sonnet';

const SYSTEM_RESEARCH = [
  'You are a precise web research assistant. Follow the requested output format exactly. Cite sources as markdown links.',
  'Tool use: search in both Vietnamese and English. Open the primary sources (company annual and financial reports and filings, government statistics offices, the stock exchange) with read_page instead of relying on search snippets. read_page returns a long document in chunks: when the part you need is not in the first chunk, call it again with `from` set to the offset it gives at the end. Quote figures exactly as written, with their unit and date.',
].join(' ');
const READER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'claude-pagereader-mcp.mjs');
const WEB_TOOLS = ['WebSearch', 'mcp__pages__read_page'];
const SYSTEM_PLAIN = 'You are a precise assistant. Follow the instructions in the message exactly and answer in the format they ask for.';

// ---------- limiter ----------
let running = 0;
const waiting = [];
function acquire(isGone) {
  return new Promise((resolve, reject) => {
    const take = () => {
      if (isGone()) return reject(Object.assign(new Error('client gone'), { code: 'GONE' }));
      running += 1;
      resolve(() => {
        running -= 1;
        waiting.shift()?.();
      });
    };
    if (running < MAX_PROCS) take();
    else waiting.push(take);
  });
}

// ---------- audit ----------
function audit(line) {
  try {
    mkdirSync(AUDIT_DIR, { recursive: true });
    const day = new Date().toISOString().slice(0, 10);
    appendFileSync(path.join(AUDIT_DIR, `calls-${day}.log`), `${JSON.stringify({ ts: new Date().toISOString(), ...line })}\n`);
  } catch {
    /* the audit must never break a call */
  }
}

// ---------- helpers ----------
const scrub = (s) => String(s ?? '').replace(/(sk-[\w-]+|Bearer\s+\S+|[A-Za-z0-9_-]{32,})/g, '[x]').replace(/\s+/g, ' ').trim().slice(0, 160);
const QUOTA = /hit your (session |usage |weekly |five.hour |5.hour )?limit|usage limit|session limit|limit reached|reached your .*limit|rate.?limit|quota|out of (extra )?usage/i;

class BridgeError extends Error {
  constructor(status, kind, reason) {
    super(reason);
    this.status = status;
    this.kind = kind;
  }
}

function contentText(c) {
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((p) => (typeof p === 'string' ? p : p?.text ?? p?.content ?? '')).filter(Boolean).join('\n');
  return c == null ? '' : String(c);
}

const effortOf = (e) => (['low', 'medium', 'high'].includes(e) ? e : undefined);

function markdownCitations(text) {
  const out = [];
  const seen = new Set();
  for (const m of text.matchAll(/\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)/g)) {
    if (seen.has(m[2])) continue;
    seen.add(m[2]);
    out.push({ type: 'url_citation', url: m[2], title: m[1], start_index: m.index, end_index: m.index + m[0].length });
  }
  return out;
}

function searchSources(content) {
  const text = contentText(content);
  const list = /Links:\s*(\[[\s\S]*?\])\s*(?:\n|$)/.exec(text);
  if (list) {
    try {
      return JSON.parse(list[1]).map((r) => r?.url).filter((u) => typeof u === 'string');
    } catch {
      /* fall through to a plain scan */
    }
  }
  return [...new Set(text.match(/https?:\/\/[^\s"'<>)\]]+/g) ?? [])];
}

// ---------- one CLI call ----------
async function runClaude({ system, prompt, web, effort, signal }) {
  const cwd = mkdtempSync(path.join(os.tmpdir(), 'ceo-bridge-'));
  const args = [
    '-p',
    '--model', MODEL,
    '--output-format', 'stream-json',
    '--verbose',
    '--no-session-persistence',
    '--strict-mcp-config',
    '--mcp-config', JSON.stringify({ mcpServers: web ? { pages: { command: process.execPath, args: [READER] } } : {} }),
    '--setting-sources', '',
    '--disable-slash-commands',
    '--permission-mode', 'dontAsk',
    '--tools', web ? 'WebSearch' : '',
    ...(web ? ['--allowedTools', WEB_TOOLS.join(','), '--disallowedTools', 'WebFetch'] : []),
    '--system-prompt', system,
    ...(effort ? ['--effort', effort] : []),
  ];
  // The subscription login is used only when no API credential is in the environment.
  const env = { ...process.env };
  for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX']) delete env[k];

  const state = { model: undefined, calls: [], byId: new Map(), lastText: '', result: undefined, rejected: false, stderr: '' };
  try {
    await new Promise((resolve, reject) => {
      const child = spawn('claude', args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      let buf = '';
      const kill = () => child.kill();
      const timer = setTimeout(() => {
        kill();
        reject(new BridgeError(502, 'timeout', 'cli timeout'));
      }, CALL_TIMEOUT_MS);
      signal.addEventListener('abort', () => {
        kill();
        clearTimeout(timer);
        reject(Object.assign(new Error('client gone'), { code: 'GONE' }));
      });
      const line = (raw) => {
        let e;
        try {
          e = JSON.parse(raw);
        } catch {
          return;
        }
        if (e.type === 'system' && e.subtype === 'init') state.model = e.model;
        else if (e.type === 'rate_limit_event' && e.rate_limit_info?.status === 'rejected') state.rejected = true;
        else if (e.type === 'assistant') {
          state.model = e.message?.model || state.model;
          for (const b of e.message?.content ?? []) {
            if (b.type === 'text') state.lastText = b.text;
            else if (b.type === 'tool_use' && b.name === 'WebSearch') {
              const c = { kind: 'search', query: String(b.input?.query ?? ''), sources: [] };
              state.calls.push(c);
              state.byId.set(b.id, c);
            } else if (b.type === 'tool_use' && (b.name === 'mcp__pages__read_page' || b.name === 'WebFetch')) {
              const c = { kind: 'open', url: String(b.input?.url ?? '') };
              state.calls.push(c);
              state.byId.set(b.id, c);
            }
          }
        } else if (e.type === 'user') {
          for (const b of Array.isArray(e.message?.content) ? e.message.content : []) {
            const c = b.type === 'tool_result' ? state.byId.get(b.tool_use_id) : undefined;
            if (c?.kind === 'search') c.sources = searchSources(b.content);
            else if (c) c.failed = Boolean(b.is_error);
          }
        } else if (e.type === 'result') state.result = e;
      };
      child.stdout.on('data', (d) => {
        buf += d.toString('utf8');
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          line(buf.slice(0, i));
          buf = buf.slice(i + 1);
        }
      });
      child.stderr.on('data', (d) => {
        state.stderr = (state.stderr + d.toString('utf8')).slice(-1500);
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(new BridgeError(502, 'spawn', scrub(`cannot start claude: ${err.code ?? err.message}`)));
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (buf.trim()) line(buf);
        state.exit = code;
        resolve();
      });
      child.stdin.on('error', () => undefined);
      child.stdin.end(prompt);
    });
  } finally {
    try {
      rmSync(cwd, { recursive: true, force: true });
    } catch {
      /* temp folder, best effort */
    }
  }

  const r = state.result;
  const text = typeof r?.result === 'string' && r.result.trim() ? r.result : state.lastText;
  const failedText = r?.is_error ? String(r.result ?? '') : '';
  if (state.rejected || QUOTA.test(failedText) || (!r && QUOTA.test(state.stderr))) {
    throw new BridgeError(429, 'quota', 'quota: Claude usage or session limit reached');
  }
  if (!r) throw new BridgeError(502, 'cli', scrub(`cli exit ${state.exit}: ${state.stderr}`));
  if (r.is_error) throw new BridgeError(502, 'cli', scrub(`cli error ${r.subtype ?? ''}: ${failedText}`));
  if (!text.trim()) throw new BridgeError(502, 'empty', 'cli returned no text');

  const u = r.usage ?? {};
  const input = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
  const output = u.output_tokens ?? 0;
  const side = {};
  for (const [name, m] of Object.entries(r.modelUsage ?? {})) {
    if (state.model && name === state.model) continue;
    side[name] = (m.inputTokens ?? 0) + (m.cacheReadInputTokens ?? 0) + (m.cacheCreationInputTokens ?? 0) + (m.outputTokens ?? 0);
  }
  return { text, model: state.model || `claude-${MODEL}`, chars: text.length, jsonLike: /^\s*(```(?:json)?\s*)?\{/.test(text), input, output, calls: state.calls, side, costUsd: r.total_cost_usd };
}

// ---------- endpoints ----------
function responsesPrompt(body) {
  const input = body.input;
  const text = Array.isArray(input)
    ? input.map((m) => (typeof m === 'string' ? m : contentText(m?.content))).join('\n\n')
    : contentText(input);
  const n = Number(body.max_tool_calls);
  const cap = Number.isFinite(n) && n > 0 ? `\n\nUse at most ${n} tool calls in total.` : '';
  return { prompt: text + cap, effort: effortOf(body.reasoning?.effort) };
}

async function handleResponses(body, signal) {
  const { prompt, effort } = responsesPrompt(body);
  const r = await runClaude({ system: SYSTEM_RESEARCH, prompt, web: true, effort, signal });
  const output = r.calls.map((c, i) => ({
    type: 'web_search_call',
    id: `ws_${i}`,
    status: 'completed',
    action:
      c.kind === 'search'
        ? { type: 'search', query: c.query, queries: [c.query], sources: c.sources.map((url) => ({ type: 'url', url })) }
        : { type: 'open_page', url: c.url },
  }));
  output.push({
    type: 'message',
    id: 'msg_0',
    status: 'completed',
    role: 'assistant',
    content: [{ type: 'output_text', text: r.text, annotations: markdownCitations(r.text) }],
  });
  return {
    r,
    json: { id: `resp_${Date.now().toString(36)}`, object: 'response', status: 'completed', model: r.model, output, usage: { input_tokens: r.input, output_tokens: r.output, total_tokens: r.input + r.output } },
  };
}

function chatPrompt(body) {
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const system = messages.filter((m) => m?.role === 'system' || m?.role === 'developer').map((m) => contentText(m.content)).join('\n\n');
  const rest = messages.filter((m) => m?.role !== 'system' && m?.role !== 'developer');
  const rf = body.response_format;
  let format = '';
  if (rf?.type === 'json_schema') {
    format = `Reply with ONE JSON object only, no prose, no code fence, matching this JSON schema:\n${JSON.stringify(rf.json_schema?.schema ?? rf.json_schema ?? {})}`;
  } else if (rf?.type === 'json_object') {
    format = 'Reply with ONE JSON object only, no prose, no code fence.';
  }
  const turns =
    rest.length === 1 && rest[0].role === 'user'
      ? contentText(rest[0].content)
      : rest.map((m) => `[${m.role ?? 'user'}]\n${contentText(m.content)}`).join('\n\n') + '\n\n[assistant]';
  const prompt = [system && `<instructions>\n${system}\n</instructions>`, format && `<format>\n${format}\n</format>`, turns].filter(Boolean).join('\n\n');
  const web = (Array.isArray(body.tools) && body.tools.some((t) => /web_search/.test(t?.type ?? ''))) || Boolean(body.web_search_options);
  return { prompt, web, effort: effortOf(body.reasoning_effort) };
}

async function handleChat(body, signal) {
  const { prompt, web, effort } = chatPrompt(body);
  const r = await runClaude({ system: web ? SYSTEM_RESEARCH : SYSTEM_PLAIN, prompt, web, effort, signal });
  return {
    r,
    json: {
      id: `chatcmpl_${Date.now().toString(36)}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: r.model,
      choices: [{ index: 0, message: { role: 'assistant', content: r.text }, finish_reason: 'stop' }],
      usage: { prompt_tokens: r.input, completion_tokens: r.output, total_tokens: r.input + r.output },
    },
  };
}

// ---------- server ----------
const isLoopback = (a = '') => a === '::1' || a.startsWith('127.') || a.startsWith('::ffff:127.');
const loopbackHost = (h = '') => /^(127\.\d+\.\d+\.\d+|localhost|\[::1\])(:\d+)?$/i.test(h);

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const parts = [];
    req.on('data', (d) => {
      size += d.length;
      if (size > MAX_BODY) {
        reject(new BridgeError(413, 'too_large', 'body too large'));
        req.destroy();
      } else parts.push(d);
    });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const send = (status, obj) => {
    if (res.headersSent) return res.end(JSON.stringify(obj));
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(obj));
  };
  if (!isLoopback(req.socket.remoteAddress) || !loopbackHost(req.headers.host)) return send(403, { error: { message: 'loopback only' } });
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const endpoint = url.pathname.replace(/^\/v1(?=\/)/, '').replace(/\/+$/, '');
  if (req.method === 'GET' && (endpoint === '' || endpoint === '/health')) return send(200, { ok: true, running, queued: waiting.length, max: MAX_PROCS });
  if (req.method !== 'POST' || !['/responses', '/chat/completions'].includes(endpoint)) return send(404, { error: { message: 'not found' } });

  const started = Date.now();
  const ctl = new AbortController();
  let finished = false;
  res.on('close', () => {
    if (!finished) ctl.abort();
  });
  let queuedMs = 0;
  let release;
  let early;
  const rec = { endpoint, status: 0, ms: 0, queuedMs: 0, input: 0, output: 0, searches: 0, fetches: 0 };
  try {
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch (e) {
      if (e instanceof BridgeError) throw e;
      throw new BridgeError(400, 'bad_json', 'invalid json');
    }
    const t = Date.now();
    release = await acquire(() => ctl.signal.aborted);
    queuedMs = Date.now() - t;
    // After a long wait the headers go out with a blank keepalive; a later failure is then sent in the body.
    early = setTimeout(() => {
      if (res.headersSent) return;
      res.writeHead(200, { 'content-type': 'application/json' });
      early = setInterval(() => res.write(' '), 20_000);
    }, EARLY_HEADERS_MS);
    const { r, json } = await (endpoint === '/responses' ? handleResponses(body, ctl.signal) : handleChat(body, ctl.signal));
    Object.assign(rec, { status: 200, input: r.input, output: r.output, model: r.model, side: r.side, costUsd: r.costUsd });
    rec.searches = r.calls.filter((c) => c.kind === 'search').length;
    rec.fetches = r.calls.filter((c) => c.kind === 'open').length;
    rec.fetchErrors = r.calls.filter((c) => c.kind === 'open' && c.failed).length;
    rec.chars = r.chars;
    rec.jsonLike = r.jsonLike;
    send(200, json);
  } catch (e) {
    if (e?.code === 'GONE') rec.status = 499;
    else {
      const status = e instanceof BridgeError ? e.status : 502;
      const reason = e instanceof BridgeError ? e.message : 'bridge failure';
      rec.status = status;
      rec.reason = e instanceof BridgeError ? e.kind : 'internal';
      const error = { message: reason, type: status === 429 ? 'insufficient_quota' : 'bridge_error', code: status === 429 ? 'insufficient_quota' : e?.kind ?? 'bridge_error' };
      // Once the headers are out the status is fixed, so the failure travels as a failed response body.
      send(status, res.headersSent ? { object: 'response', status: 'failed', error } : { error });
    }
  } finally {
    finished = true;
    clearTimeout(early);
    clearInterval(early);
    release?.();
    rec.ms = Date.now() - started;
    rec.queuedMs = queuedMs;
    audit(rec);
  }
});

server.requestTimeout = 0;
server.timeout = 0;
server.listen(PORT, '127.0.0.1', () => {
  console.log(`[claude-bridge] http://127.0.0.1:${PORT}  model=${MODEL}  max=${MAX_PROCS}  audit=${path.relative(root, AUDIT_DIR)}`);
});

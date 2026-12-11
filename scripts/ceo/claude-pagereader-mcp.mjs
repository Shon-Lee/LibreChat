#!/usr/bin/env node
// Local dev tool for scripts/ceo/claude-bridge.mjs, never bundled. A stdio MCP server with ONE tool, `read_page`,
// that hands the model the page's own text with no model in between (the CLI's WebFetch lets a small model answer a
// prompt about the page, so exact figures get lost).
//
//   read_page(url, from?, maxChars?)  ->  header line + a chunk of the page text; `from` continues a long document.
//
// Same public-site rules as the engine's packages/api/src/ceo/ai/fetch.ts: http(s) only, default ports, no credentials in
// the address, at most three redirects each checked against an SSRF guard, the same browser user agent, no login and no
// getting around a block (a refusal is reported as such). The HTML-to-text step is a copy of `htmlToText` and
// `decodeEntities` in packages/api/src/ceo/ai/html.ts (plain Node cannot load that TypeScript); PDF text comes from
// pdfjs-dist, the same reader packages/api/src/ceo/research/pages.ts uses.
// stdout carries the protocol: anything a library logs must go to stderr.
console.log = console.info = console.warn = console.error;
import dns from 'node:dns/promises';
import net from 'node:net';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const MAX_HOPS = 3;
const FETCH_MS = 40_000;
const MAX_HTML_BYTES = 4_000_000;
const MAX_PDF_BYTES = 30 * 1024 * 1024;
const MAX_PDF_PAGES = 400;
const DEFAULT_CHARS = 15_000;
const MAX_CHARS = 40_000;
const KEEP_DOCS = 12;

// ---------- copied from packages/api/src/ceo/ai/html.ts ----------
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', hellip: '...' };
const safeChar = (code) => {
  try {
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
  } catch {
    return ' ';
  }
};
const decodeEntities = (s) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeChar(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);

function htmlToText(html) {
  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/?(?:p|div|br|li|ul|ol|h[1-6]|tr|td|th|section|article|header|footer|nav|main|table|form)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const seen = new Set();
  const lines = [];
  for (const raw of decodeEntities(stripped).split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (line.length < 3 || seen.has(line)) continue;
    seen.add(line);
    lines.push(line);
  }
  return lines.join('\n');
}

function htmlHead(html) {
  const title = /<title[^>]*>([\s\S]{1,300}?)<\/title>/i.exec(html)?.[1];
  const desc = /<meta\b[^>]*\bname\s*=\s*["']description["'][^>]*>/i.exec(html)?.[0];
  const content = desc && /\bcontent\s*=\s*["']([^"']*)["']/i.exec(desc)?.[1];
  return [title && `Title: ${decodeEntities(title).replace(/\s+/g, ' ').trim()}`, content && `Description: ${decodeEntities(content).trim()}`]
    .filter(Boolean)
    .join('\n');
}

// ---------- fetch policy (same as packages/api/src/ceo/ai/fetch.ts, plus an SSRF guard) ----------
const plainPublicUrl = (u) => /^https?:$/.test(u.protocol) && !u.username && !u.password && (u.port === '' || u.port === '80' || u.port === '443');

function privateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return privateAddress(v.slice(7));
  return v === '::' || v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb');
}

async function blockedHost(url) {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  if (/^localhost$|\.local$|\.internal$/i.test(host)) return true;
  if (net.isIP(host)) return privateAddress(host);
  try {
    const found = await dns.lookup(host, { all: true });
    return found.length === 0 || found.some((f) => privateAddress(f.address));
  } catch {
    return false; // unresolvable: the fetch itself will report it
  }
}

async function readBytes(res, cap) {
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > cap) {
      chunks.push(chunk.subarray(0, chunk.length - (size - cap)));
      break;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function download(start) {
  let url = start;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    let target;
    try {
      target = new URL(url);
    } catch {
      return { error: 'not a valid address' };
    }
    if (!plainPublicUrl(target) || (await blockedHost(target.href))) return { error: 'blocked: only public http(s) pages on default ports can be read' };
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), FETCH_MS);
    try {
      const res = await fetch(target.href, {
        method: 'GET',
        redirect: 'manual',
        signal: ctl.signal,
        headers: { Accept: 'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.1', 'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.6', 'User-Agent': BROWSER_UA },
      });
      const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (location) {
        await res.body?.cancel().catch(() => undefined);
        url = new URL(location, target).href;
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel().catch(() => undefined);
        return { error: `unreachable (HTTP ${res.status})` };
      }
      const type = (res.headers.get('content-type') ?? '').toLowerCase();
      const pdf = type.includes('pdf') || /\.pdf$/i.test(target.pathname);
      const bytes = await readBytes(res, pdf ? MAX_PDF_BYTES : MAX_HTML_BYTES);
      return { url: target.href, type, pdf, bytes };
    } catch (e) {
      return { error: e?.name === 'AbortError' ? 'unreachable (timeout)' : 'unreachable' };
    } finally {
      clearTimeout(timer);
    }
  }
  return { error: 'unreachable (too many redirects)' };
}

// ---------- text of a document, cached so `from` continues cheaply ----------
async function pdfText(bytes) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= Math.min(pdf.numPages, MAX_PDF_PAGES); i++) {
    const content = await (await pdf.getPage(i)).getTextContent();
    const text = content.items.map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : '')).join('').replace(/[ \t]+\n/g, '\n').trim();
    pages.push(`[page ${i}]\n${text}`);
  }
  const body = pages.join('\n\n');
  return { kind: `PDF, ${pdf.numPages} pages${pdf.numPages > MAX_PDF_PAGES ? ` (first ${MAX_PDF_PAGES} read)` : ''}`, text: body.replace(/\[page \d+\]\s*/g, '').trim() ? body : '' };
}

const docs = new Map();
async function load(url) {
  const hit = docs.get(url);
  if (hit) return hit;
  const got = await download(url);
  if (got.error) return got;
  let doc;
  if (got.pdf) {
    try {
      const p = await pdfText(got.bytes);
      doc = p.text ? { url: got.url, kind: p.kind, text: p.text } : { error: 'PDF has no text layer (a scan); it cannot be read here' };
    } catch {
      doc = { error: 'PDF could not be read' };
    }
  } else if (/html|xhtml/.test(got.type) || got.type === '') {
    const html = got.bytes.toString('utf8');
    const head = htmlHead(html);
    const body = htmlToText(html);
    doc = body.trim() || head ? { url: got.url, kind: 'HTML', text: [head, body].filter(Boolean).join('\n\n') } : { error: 'the page has no text in its HTML (it is built by script)' };
  } else if (/^text\/|json|xml|csv/.test(got.type)) {
    doc = { url: got.url, kind: got.type.split(';')[0], text: got.bytes.toString('utf8') };
  } else {
    doc = { error: `not a readable document (${got.type.split(';')[0] || 'unknown type'})` };
  }
  if (!doc.error) {
    docs.set(url, doc);
    if (docs.size > KEEP_DOCS) docs.delete(docs.keys().next().value);
  }
  return doc;
}

async function readPage({ url, from, maxChars }) {
  if (typeof url !== 'string' || !url.trim()) return { error: 'url is required' };
  const start = Math.max(0, Math.floor(Number(from) || 0));
  const size = Math.min(MAX_CHARS, Math.max(1000, Math.floor(Number(maxChars) || DEFAULT_CHARS)));
  const doc = await load(url.trim());
  if (doc.error) return { error: doc.error };
  const total = doc.text.length;
  if (start >= total) return { error: `from=${start} is past the end of the document (${total} characters)` };
  const end = Math.min(total, start + size);
  const more = end < total ? `\n\n[More: ${total - end} characters follow. Call read_page again with from=${end} to continue.]` : '\n\n[End of document.]';
  return { text: `URL: ${doc.url}\nType: ${doc.kind}\nCharacters ${start}-${end} of ${total}\n\n${doc.text.slice(start, end)}${more}` };
}

// ---------- MCP ----------
const server = new Server({ name: 'pages', version: '1.0.0' }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'read_page',
      description:
        "Returns the page's own text (HTML or PDF) exactly as published, with no summarising model in between. Long documents come in chunks: call again with `from` set to the offset given at the end of the previous chunk. Public web pages only.",
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'Full http(s) address of the page or PDF.' },
          from: { type: 'integer', minimum: 0, description: 'Character offset to start from (default 0).' },
          maxChars: { type: 'integer', minimum: 1000, maximum: MAX_CHARS, description: `Characters to return (default ${DEFAULT_CHARS}, at most ${MAX_CHARS}).` },
        },
        required: ['url'],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  if (req.params.name !== 'read_page') return { isError: true, content: [{ type: 'text', text: 'unknown tool' }] };
  const out = await readPage(req.params.arguments ?? {});
  return out.error ? { isError: true, content: [{ type: 'text', text: `read_page failed: ${out.error}` }] } : { content: [{ type: 'text', text: out.text }] };
});

await server.connect(new StdioServerTransport());

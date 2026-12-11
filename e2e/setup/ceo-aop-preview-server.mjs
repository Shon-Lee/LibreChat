import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');
const clientRoot = path.join(repoRoot, 'client');
const PORT = Number(process.env.CEO_AOP_E2E_PORT || 4189);
const distDir = path.join(os.tmpdir(), `ceo-os-aop-e2e-preview-${PORT}`);
fs.mkdirSync(distDir, { recursive: true });

const requireFromRepo = createRequire(path.join(repoRoot, 'package.json'));
const requireFromClient = createRequire(path.join(clientRoot, 'package.json'));

const esbuild = requireFromClient('esbuild');
const { aop } = requireFromRepo('./packages/data-provider/dist/index.js');
const XLSX = requireFromRepo('xlsx');

const HOST_ID = '65f000000000000000000002';
const E2E_TOKEN = 'e2e-jwt-token';
const {
  aop: _unusedAop,
  ceoCompanyInputSchema,
  ceoCompanyPatchSchema,
} = requireFromRepo('./packages/data-provider/dist/index.js');

function makeSeedHostCompany() {
  const phuan = aop.buildPreset('phu-an');
  return {
    id: HOST_ID,
    name: phuan.name,
    industry: 'manufacturing',
    region: 'Bình Dương',
    headcount: 214,
    revenueLastYear: 186_400_000_000,
    cashOnHand: 29_000_000_000,
    monthlyFixedCost: 1_650_000_000,
    description: 'Sản xuất bao bì carton B2B cho nhà máy thực phẩm và kho lạnh',
    roles: [],
    createdAt: '2026-12-09T00:00:00.000Z',
    updatedAt: '2026-12-09T00:00:00.000Z',
  };
}

function freshPhuAnBundle(companyId = HOST_ID) {
  const company = aop.buildPreset('phu-an');
  const withId = { ...company, id: companyId };
  return {
    company: withId,
    batches: [],
    intakeV2: aop.createInitialIntakeV2State(withId),
    updatedAt: new Date().toISOString(),
  };
}

let createdCounter = 100;
const companiesStore = new Map();
const idempotencyStore = new Map();
const memoryStore = new Map();
const outboundAiLog = [];

function resetServerStores({ empty = false } = {}) {
  companiesStore.clear();
  idempotencyStore.clear();
  memoryStore.clear();
  outboundAiLog.length = 0;
  createdCounter = 100;
  if (!empty) {
    companiesStore.set(HOST_ID, makeSeedHostCompany());
    memoryStore.set(HOST_ID, freshPhuAnBundle(HOST_ID));
  }
}

resetServerStores({ empty: false });

const viJsonPath = path.join(clientRoot, 'src/locales/vi/translation.json');
const viTranslations = fs.existsSync(viJsonPath)
  ? JSON.parse(fs.readFileSync(viJsonPath, 'utf8'))
  : {};

const entryTsx = path.join(distDir, 'entry.tsx');
const mockHooksTs = path.join(distDir, 'mockHooks.ts');
const mockDataProviderTs = path.join(distDir, 'mockDataProvider.ts');

fs.writeFileSync(
  mockHooksTs,
  `
const dict: Record<string, string> = ${JSON.stringify(viTranslations)};
export function useLocalize() {
  return (key: string, opts?: Record<string, string | number>) => {
    let raw = dict[key] ?? key;
    if (opts) {
      for (const [k, v] of Object.entries(opts)) {
        raw = raw.replace(new RegExp('\\\\{\\\\{' + k + '\\\\}\\\\}', 'g'), String(v));
      }
    }
    return raw;
  };
}
export function useAuthContext() {
  return { logout: () => {} };
}
`,
  'utf8',
);

const normClient = clientRoot.replace(/\\/g, '/');

fs.writeFileSync(
  mockDataProviderTs,
  `export * from '${normClient}/src/data-provider/Ceo/index.ts';\n`,
  'utf8',
);

fs.writeFileSync(
  entryTsx,
  `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setTokenHeader } from 'librechat-data-provider';
import CeoApp from '${normClient}/src/components/Ceo';
import '${normClient}/src/components/Ceo/ceo-v1.css';
import '${normClient}/src/components/Ceo/aop/aop.css';

if (!(window as unknown as { __CEO_E2E_STRIP_AUTH__?: boolean }).__CEO_E2E_STRIP_AUTH__) {
  setTokenHeader('${E2E_TOKEN}');
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false },
    mutations: { retry: false },
  },
});

const el = document.getElementById('root')!;
createRoot(el).render(
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <div style={{ height: '100vh', width: '100vw', overflow: 'hidden', fontFamily: 'Inter, system-ui, sans-serif' }}>
        <CeoApp />
      </div>
    </BrowserRouter>
  </QueryClientProvider>,
);
`,
  'utf8',
);

const realDataProviderMjs = path.join(repoRoot, 'packages/data-provider/dist/index.mjs');

const aliasPlugin = {
  name: 'ceo-aop-e2e-aliases',
  setup(build) {
    build.onResolve({ filter: /^~\/hooks$/ }, () => ({ path: mockHooksTs }));
    build.onResolve({ filter: /^~\/data-provider$/ }, () => ({ path: mockDataProviderTs }));
    build.onResolve({ filter: /^~\// }, (args) => {
      const rel = args.path.slice(2);
      const base = path.join(clientRoot, 'src', rel);
      for (const cand of [
        base,
        `${base}.ts`,
        `${base}.tsx`,
        path.join(base, 'index.ts'),
        path.join(base, 'index.tsx'),
      ]) {
        if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
          return { path: cand };
        }
      }
      return { path: base };
    });
    build.onResolve({ filter: /^librechat-data-provider$/ }, () => ({ path: realDataProviderMjs }));
    build.onResolve({ filter: /^(node:)?crypto$/ }, () => ({
      path: 'crypto',
      namespace: 'browser-crypto-shim',
    }));
    build.onLoad({ filter: /.*/, namespace: 'browser-crypto-shim' }, () => ({
      contents:
        'const c = typeof globalThis !== "undefined" && globalThis.crypto ? globalThis.crypto : {}; export default c; export const randomUUID = () => (typeof c.randomUUID === "function" ? c.randomUUID() : Math.random().toString(36).slice(2));',
      loader: 'js',
    }));
  },
};

await esbuild.build({
  entryPoints: [entryTsx],
  bundle: true,
  outfile: path.join(distDir, 'bundle.js'),
  format: 'esm',
  target: ['es2020'],
  jsx: 'automatic',
  external: ['/fonts/*'],
  plugins: [aliasPlugin],
  nodePaths: [path.join(clientRoot, 'node_modules'), path.join(repoRoot, 'node_modules')],
  define: {
    'process.env.NODE_ENV': '"production"',
    'import.meta.env.MODE': '"production"',
    'import.meta.env.DEV': 'false',
    'import.meta.env.PROD': 'true',
    'import.meta.env.BASE_URL': '"/"',
    'import.meta.env': '{"MODE":"production","DEV":false,"PROD":true,"BASE_URL":"/"}',
  },
});

const htmlShell = `<!DOCTYPE html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Sổ Điều Hành - CEO OS</title>
    <link rel="stylesheet" href="/bundle.css" />
    <style>
      html, body, #root { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }
      *, *::before, *::after { box-sizing: border-box; }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/bundle.js"></script>
  </body>
</html>`;

/**
 * Stand-ins for the edge model (W7's /aop/understand, /aop/advise and the website reader's `ai`
 * evidence), so the client's rules-first, model-later flow can be driven without a real model.
 * They are off unless CEO_PREVIEW_AI=1, so the default server answers as one without a model (no AI
 * routes, tvpfood.com unreachable); CEO_PREVIEW_AI_DELAY_MS holds each model answer back.
 */
const AI_DELAY_MS = Number(process.env.CEO_PREVIEW_AI_DELAY_MS || 0);
const AI_ON = process.env.CEO_PREVIEW_AI === '1';
const waitForModel = () => new Promise((resolve) => setTimeout(resolve, AI_DELAY_MS));

const TVP_FOOD = {
  profile: {
    archetype: 'manufacturing_b2b',
    isSimulatedWebsite: false,
    unreachableUrl: false,
    name: 'TVP Food',
    industry: 'Xưởng nhân bánh mì',
    products: 'Pate, Chà bông',
    channels: 'Bán sỉ cho tiệm bánh mì',
    customers: 'Tiệm bánh mì',
    location: 'Bình Dương',
    unitName: 'tấn',
    wcLabel: 'Công nợ khách chưa thu',
  },
  ai: {
    model: 'gpt-6.2-astra',
    evidence: [
      { field: 'industry', quote: 'chuyên sản xuất nhân bánh mì và pate' },
      { field: 'products', quote: 'Pate, chà bông, xúc xích tươi' },
      { field: 'customers', quote: 'cung cấp cho hơn 2.000 tiệm bánh mì' },
      { field: 'channels', quote: 'giao sỉ tận tiệm mỗi sáng' },
      { field: 'location', quote: 'Nhà máy tại Bình Dương' },
    ],
    pagesRead: [
      'https://tvpfood.com/',
      'https://tvpfood.com/gioi-thieu',
      'https://tvpfood.com/san-pham',
    ],
    sectorId: 'food_processing',
    products: ['Pate', 'Chà bông'],
    scaleHints: [{ kind: 'staff', value: 130, floor: true, quote: 'đội ngũ 130+ nhân viên' }],
  },
};

function tvpFoodIngest(rawUrl) {
  const facts = aop.makeEmptyFacts(TVP_FOOD.profile.wcLabel, TVP_FOOD.profile.unitName);
  facts.name = { ...facts.name, value: 'TVP Food', source: 'Từ website công khai' };
  facts.staff = {
    ...facts.staff,
    value: 130,
    source: 'Từ website công khai, trang nêu 130+ (mức tối thiểu)',
  };
  return {
    ok: true,
    profile: { ...TVP_FOOD.profile, sourceInput: rawUrl },
    facts,
    strippedCategories: [],
    ai: TVP_FOOD.ai,
  };
}

const VI_TENS = { 'hai mươi': 20, 'ba mươi': 30, 'bốn mươi': 40, 'năm mươi': 50 };
const VI_UNITS = { mốt: 1, hai: 2, ba: 3, bốn: 4, lăm: 5, năm: 5, sáu: 6, bảy: 7, tám: 8, chín: 9 };

/** Reads a figure written in words ("hai mươi tám tỷ"), which the rules do not. */
function wordsBillions(text) {
  const m = text.match(
    /((?:hai|ba|bốn|năm) mươi)(?: (mốt|hai|ba|bốn|lăm|năm|sáu|bảy|tám|chín))? tỷ/u,
  );
  if (!m) return null;
  return { value: VI_TENS[m[1]] + (m[2] ? VI_UNITS[m[2]] : 0), quote: m[0] };
}

function mockUnderstand(body) {
  const text = typeof body.text === 'string' ? body.text : '';
  const lower = text.toLowerCase();
  const updates = [];
  const staff = text.match(/(\d+)\s*người/u);
  if (staff) updates.push({ key: 'staff', value: Number(staff[1]), quote: staff[0] });
  const revenue =
    wordsBillions(lower) ||
    (() => {
      const m = lower.match(/(?:doanh thu|bán được|làm được)[^\d]{0,20}(\d+(?:[.,]\d+)?)\s*tỷ/u);
      return m ? { value: Number(m[1].replace(',', '.')), quote: m[0] } : null;
    })();
  if (revenue) updates.push({ key: 'revenue', value: revenue.value, quote: revenue.quote });
  const customers = text.match(/khách (?:chính )?là ([^,.;]+)/u);
  if (customers)
    updates.push({ key: 'customers', value: customers[1].trim(), quote: customers[1].trim() });
  const intent = /\?\s*$/.test(text)
    ? 'question'
    : /(sửa|nhầm|không phải)/u.test(lower)
      ? 'correction'
      : body.lastQuestion
        ? 'answer'
        : 'story';
  return { intent, updates, source: 'ai' };
}

function mockAdvise(body) {
  const numbers = Array.isArray(body?.context?.numbers) ? body.context.numbers : [];
  const pick = (label) => numbers.find((n) => n.label === label)?.text;
  const question = typeof body?.question === 'string' ? body.question.toLowerCase() : '';
  const net = pick('Lãi ròng năm kế hoạch');
  const gross = pick('Lãi gộp năm kế hoạch');
  const opex = pick('Chi phí vận hành năm kế hoạch');
  const runway = pick('Tiền đủ chi thấp nhất');
  if (/(vì sao|tại sao)/u.test(question) && net && gross && opex) {
    return {
      answer: `Lãi ròng năm kế hoạch là ${net} vì lãi gộp ${gross} phải gánh chi phí vận hành ${opex}, còn lại mới trừ khấu hao, lãi vay và thuế. Muốn lãi ròng lên, chỗ dễ đổi nhất là chi phí vận hành. Nên xem tiếp bảng chi phí vận hành.`,
      source: 'ai',
    };
  }
  const base = runway
    ? `Tháng mỏng nhất tiền chỉ đủ chi ${runway}.`
    : 'Bộ số hiện chưa đủ để trả lời chắc.';
  return {
    answer: `${base} Một khoản mua lớn nên đợi đến khi tiền đủ chi trên hai tháng, hoặc trả góp để không dồn vào một tháng. Nên xem tiếp bảng dòng tiền theo tháng.`,
    source: 'ai',
  };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const method = req.method || 'GET';

  if (urlPath === '/bundle.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
    res.end(fs.readFileSync(path.join(distDir, 'bundle.js')));
    return;
  }
  if (urlPath === '/bundle.css') {
    res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
    res.end(fs.readFileSync(path.join(distDir, 'bundle.css')));
    return;
  }
  if (urlPath.startsWith('/fonts/')) {
    const fontFile = path.join(clientRoot, 'public', urlPath);
    if (fs.existsSync(fontFile)) {
      res.writeHead(200, { 'Content-Type': 'font/woff2' });
      res.end(fs.readFileSync(fontFile));
      return;
    }
  }

  if (urlPath === '/api/ceo/__reset' && method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    resetServerStores({ empty: Boolean(body?.empty) });
    sendJson(res, 200, { ok: true, companies: companiesStore.size });
    return;
  }

  if (urlPath === '/api/ceo/__state' && method === 'GET') {
    sendJson(res, 200, {
      companies: [...companiesStore.values()],
      aopBundles: [...memoryStore.entries()].map(([id, b]) => ({
        companyId: id,
        companyName: b.company?.name ?? '',
        confirmedCount: b.intakeV2 ? aop.countConfirmedArtifacts(b.intakeV2.artifacts) : 0,
        isUserSaved: Boolean(b.intakeV2?.isUserSaved),
        studioTurns: b.intakeV2?.studioTurns ?? [],
      })),
      outboundAiLog,
    });
    return;
  }

  if (urlPath.startsWith('/api/ceo/')) {
    const auth = req.headers['authorization'] || '';
    if (auth !== `Bearer ${E2E_TOKEN}`) {
      sendJson(res, 401, { code: 'UNAUTHORIZED', message: 'Unauthorized' });
      return;
    }
  }

  if (urlPath === '/api/ceo/status' && method === 'GET') {
    sendJson(res, 200, { mode: AI_ON ? 'ai' : 'demo' });
    return;
  }

  if (urlPath === '/api/ceo/companies' && method === 'GET') {
    sendJson(res, 200, { items: [...companiesStore.values()] });
    return;
  }

  if (urlPath === '/api/ceo/companies' && method === 'POST') {
    const body = await readBody(req);
    const parsed = ceoCompanyInputSchema.safeParse(body);
    if (!parsed.success) {
      sendJson(res, 400, { code: 'CEO_INVALID', message: 'Dữ liệu hồ sơ công ty chưa hợp lệ.' });
      return;
    }
    const { idempotencyKey, ...companyFields } = parsed.data;
    if (idempotencyKey && idempotencyStore.has(idempotencyKey)) {
      const existingId = idempotencyStore.get(idempotencyKey);
      const existingCo = companiesStore.get(existingId);
      if (existingCo) {
        sendJson(res, 201, existingCo);
        return;
      }
    }
    createdCounter += 1;
    const id = `65f000000000000000000${String(createdCounter).padStart(3, '0')}`;
    const nowIso = new Date().toISOString();
    const created = {
      ...companyFields,
      id,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    companiesStore.set(id, created);
    if (idempotencyKey) {
      idempotencyStore.set(idempotencyKey, id);
    }
    sendJson(res, 201, created);
    return;
  }

  const companyItemMatch = urlPath.match(
    /^\/api\/ceo\/companies\/([^/]+)(\/(overview|threads|docs|files))?$/,
  );
  if (companyItemMatch) {
    const companyId = decodeURIComponent(companyItemMatch[1]);
    const sub = companyItemMatch[3] || '';
    const existing = companiesStore.get(companyId);
    if (!existing) {
      sendJson(res, 404, { code: 'CEO_NOT_FOUND', message: 'Không tìm thấy công ty.' });
      return;
    }
    if (!sub && method === 'PATCH') {
      const body = await readBody(req);
      const parsed = ceoCompanyPatchSchema.safeParse(body);
      if (!parsed.success) {
        sendJson(res, 400, { code: 'CEO_INVALID', message: 'Dữ liệu cập nhật chưa hợp lệ.' });
        return;
      }
      const updated = {
        ...existing,
        ...parsed.data,
        updatedAt: new Date().toISOString(),
      };
      companiesStore.set(companyId, updated);
      sendJson(res, 200, updated);
      return;
    }
    if (sub === 'overview' && method === 'GET') {
      sendJson(res, 200, { company: existing, plan: null, pendingPlan: null, weekly: null });
      return;
    }
    if (sub === 'threads' && method === 'GET') {
      sendJson(res, 200, { items: [] });
      return;
    }
    if (sub === 'docs' && method === 'GET') {
      sendJson(res, 200, { items: [] });
      return;
    }
    if (sub === 'files' && method === 'GET') {
      sendJson(res, 200, { items: [] });
      return;
    }
  }

  const aopMatch = urlPath.match(
    /^\/api\/ceo\/companies\/([^/]+)\/aop(\/(ingest|override|understand|advise))?$/,
  );
  if (aopMatch) {
    const companyId = decodeURIComponent(aopMatch[1]);
    const sub = aopMatch[3] || '';
    const isStateless = aop.isStatelessPreviewOrDraftId(companyId);
    if (!isStateless && !companiesStore.has(companyId)) {
      sendJson(res, 404, { code: 'CEO_NOT_FOUND', message: 'Không tìm thấy công ty.' });
      return;
    }
    if (isStateless && sub !== 'ingest') {
      sendJson(res, 404, { code: 'CEO_NOT_FOUND', message: 'Chưa khởi tạo công ty.' });
      return;
    }
    const current = memoryStore.get(companyId) || freshPhuAnBundle(companyId);

    if (!sub && method === 'GET') {
      const evaluated = aop.evaluateCompany(current.company);
      sendJson(res, 200, {
        company: current.company,
        batches: current.batches,
        ...(current.intakeV2 ? { intakeV2: current.intakeV2 } : {}),
        ...(current.updatedAt ? { updatedAt: current.updatedAt } : {}),
        summary: aop.summarize(evaluated),
        explanations: aop.explain(evaluated),
      });
      return;
    }

    const body = await readBody(req);

    if (!sub && method === 'POST') {
      const checked = aop.Company.safeParse(body.company);
      if (!checked.success) {
        sendJson(res, 400, {
          code: 'CEO_INVALID_AOP',
          message: 'Mô hình AOP không đúng cấu trúc chuẩn.',
        });
        return;
      }
      const intakeCheck = body.intakeV2 ? aop.IntakeV2SessionSchema.safeParse(body.intakeV2) : null;
      const nowIso = new Date().toISOString();
      const next = {
        company: checked.data,
        batches: Array.isArray(body.batches) ? body.batches : current.batches,
        intakeV2: intakeCheck && intakeCheck.success ? intakeCheck.data : current.intakeV2,
        updatedAt: nowIso,
      };
      memoryStore.set(companyId, next);
      const evaluated = aop.evaluateCompany(next.company);
      sendJson(res, 200, {
        company: next.company,
        batches: next.batches,
        ...(next.intakeV2 ? { intakeV2: next.intakeV2 } : {}),
        updatedAt: nowIso,
        summary: aop.summarize(evaluated),
      });
      return;
    }

    if (sub === 'understand' && method === 'POST') {
      const dir = aop.extractKnownDirectoryFromCompany(current.company);
      const masker = aop.createPiiMasker(dir);
      const maskedBody = aop.maskValue(masker, body);
      outboundAiLog.push({ op: 'understand', payload: maskedBody });
      if (AI_ON) {
        await waitForModel();
        sendJson(res, 200, aop.restoreValue(masker, mockUnderstand(maskedBody)));
        return;
      }
      sendJson(res, 200, { intent: 'other', updates: [], reply: '', source: 'rules' });
      return;
    }

    if (sub === 'advise' && method === 'POST') {
      const dir = aop.extractKnownDirectoryFromCompany(current.company);
      const masker = aop.createPiiMasker(dir);
      const maskedBody = aop.maskValue(masker, {
        question: typeof body.question === 'string' ? body.question : '',
        context: {
          numbers: Array.isArray(body?.context?.numbers) ? body.context.numbers : [],
          trace: Array.isArray(body?.context?.trace) ? body.context.trace : [],
          sources: Array.isArray(body?.context?.sources) ? body.context.sources : [],
        },
      });
      outboundAiLog.push({ op: 'advise', payload: maskedBody });
      if (AI_ON) {
        await waitForModel();
        sendJson(res, 200, aop.restoreValue(masker, mockAdvise(maskedBody)));
        return;
      }
      sendJson(res, 200, { answer: '', source: 'template' });
      return;
    }

    if (sub === 'ingest' && method === 'POST') {
      if (body.kind === 'website') {
        const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
        const host = aop.extractUrlHostname(rawUrl);
        if (!host) {
          sendJson(res, 400, { code: 'CEO_INVALID_URL', message: 'Địa chỉ website chưa hợp lệ.' });
          return;
        }
        if (
          host === 'localhost' ||
          host === '127.0.0.1' ||
          host.endsWith('.local') ||
          host.startsWith('10.') ||
          host.startsWith('192.168.')
        ) {
          sendJson(res, 400, {
            code: 'CEO_BLOCKED_URL',
            message: 'Địa chỉ mạng nội bộ hoặc máy chủ riêng tư không được phép đọc.',
          });
          return;
        }
        if (AI_ON && (host === 'tvpfood.com' || host === 'www.tvpfood.com')) {
          await waitForModel();
          sendJson(res, 200, tvpFoodIngest(rawUrl));
          return;
        }
        const demo = aop.DEMO_WEBSITE_PROFILES[host];
        if (demo) {
          const facts = aop.makeEmptyFacts(demo.profile.wcLabel, demo.profile.unitName);
          for (const [k, v] of Object.entries(demo.initialFacts)) {
            if (v) facts[k] = { ...facts[k], value: v.value, source: v.source };
          }
          sendJson(res, 200, {
            ok: true,
            profile: { ...demo.profile, sourceInput: rawUrl },
            facts,
            strippedCategories: [],
          });
          return;
        }
        const unreach = aop.buildUnreachableUrlIntake(rawUrl);
        sendJson(res, 200, { ok: true, ...unreach, strippedCategories: [] });
        return;
      }
      if (body.kind === 'intake_xlsx') {
        try {
          const buf = Buffer.from(typeof body.base64 === 'string' ? body.base64 : '', 'base64');
          const wb = XLSX.read(buf, { type: 'buffer' });
          const firstSheet = wb.SheetNames[0];
          if (!firstSheet) {
            sendJson(res, 400, {
              code: 'CEO_INVALID_TABLE',
              message: 'Tệp Excel không có trang tính nào.',
            });
            return;
          }
          const matrix = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], {
            header: 1,
            raw: true,
            defval: '',
          });
          const parsed = aop.parseIntakeSpreadsheetMatrix(
            typeof body.sourceName === 'string' ? body.sourceName : 'Tệp Excel',
            matrix,
            typeof body.wcLabel === 'string' ? body.wcLabel : undefined,
            typeof body.unitName === 'string' ? body.unitName : undefined,
          );
          if (!parsed.ok) {
            sendJson(res, 400, { code: 'CEO_INVALID_TABLE', message: parsed.error });
            return;
          }
          sendJson(res, 200, parsed);
          return;
        } catch {
          sendJson(res, 400, { code: 'CEO_INVALID_TABLE', message: 'Không đọc được tệp Excel.' });
          return;
        }
      }
      if (isStateless) {
        sendJson(res, 404, { code: 'CEO_NOT_FOUND', message: 'Chưa khởi tạo công ty.' });
        return;
      }
      if (body.kind === 'xlsx') {
        try {
          const buf = Buffer.from(typeof body.base64 === 'string' ? body.base64 : '', 'base64');
          const wb = XLSX.read(buf, { type: 'buffer' });
          const firstSheet = wb.SheetNames[0];
          if (!firstSheet) {
            sendJson(res, 400, {
              code: 'CEO_INVALID_XLSX',
              message: 'Tệp Excel không có sheet dữ liệu nào.',
            });
            return;
          }
          const matrix = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], {
            header: 1,
            raw: true,
            defval: '',
          });
          const parsed = aop.parseTabularAopMatrix(matrix);
          if (!parsed.ok) {
            sendJson(res, 400, { code: 'CEO_INVALID_XLSX', message: parsed.error });
            return;
          }
          const batchId = `bat_${Date.now().toString(36)}`;
          const nextCompany = aop.applyTabularItemsToCompany(current.company, parsed.rows, batchId);
          const batch = {
            id: batchId,
            sourceName: typeof body.sourceName === 'string' ? body.sourceName : 'Tệp Excel',
            importedAt: new Date().toISOString(),
            rowCount: parsed.rows.length,
            kind: 'tabular',
          };
          const next = {
            company: nextCompany,
            batches: [batch, ...current.batches],
          };
          memoryStore.set(companyId, next);
          const evaluated = aop.evaluateCompany(next.company);
          sendJson(res, 201, {
            company: next.company,
            batches: next.batches,
            summary: aop.summarize(evaluated),
          });
          return;
        } catch {
          sendJson(res, 400, { code: 'CEO_INVALID_XLSX', message: 'Không đọc được tệp Excel.' });
          return;
        }
      }
      if (body.kind === 'tabular') {
        const parsed = aop.parseDelimitedAopText(
          typeof body.rawText === 'string' ? body.rawText : '',
        );
        if (!parsed.ok) {
          sendJson(res, 400, { code: 'CEO_INVALID_CSV', message: parsed.error });
          return;
        }
        const batchId = `bat_${Date.now().toString(36)}`;
        const nextCompany = aop.applyTabularItemsToCompany(current.company, parsed.rows, batchId);
        const batch = {
          id: batchId,
          sourceName: typeof body.sourceName === 'string' ? body.sourceName : 'Tệp bảng tính',
          importedAt: new Date().toISOString(),
          rowCount: parsed.rows.length,
          kind: 'tabular',
        };
        const next = {
          company: nextCompany,
          batches: [batch, ...current.batches],
        };
        memoryStore.set(companyId, next);
        const evaluated = aop.evaluateCompany(next.company);
        sendJson(res, 201, {
          company: next.company,
          batches: next.batches,
          summary: aop.summarize(evaluated),
        });
        return;
      }
      sendJson(res, 400, {
        code: 'CEO_UNSUPPORTED_INGEST',
        message: 'Loại dữ liệu nạp không hỗ trợ.',
      });
      return;
    }

    if (sub === 'override' && method === 'POST') {
      if (body.action === 'set_threshold') {
        const nextThresholds = current.company.thresholds.map((thr) =>
          thr.id === body.thresholdId ? aop.withThresholdLimit(thr, Number(body.limit)) : thr,
        );
        const next = {
          company: { ...current.company, thresholds: nextThresholds },
          batches: current.batches,
        };
        memoryStore.set(companyId, next);
        const evaluated = aop.evaluateCompany(next.company);
        sendJson(res, 200, {
          company: next.company,
          batches: next.batches,
          summary: aop.summarize(evaluated),
        });
        return;
      }
      sendJson(res, 400, { code: 'CEO_UNSUPPORTED_ACTION', message: 'Thao tác không hỗ trợ.' });
      return;
    }
    sendJson(res, 404, { code: 'CEO_NOT_FOUND', message: 'Không có.' });
    return;
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(htmlShell);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`CEO AOP E2E server listening on http://127.0.0.1:${PORT}`);
});

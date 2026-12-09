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
const distDir = path.join(os.tmpdir(), 'ceo-os-aop-e2e-preview');
fs.mkdirSync(distDir, { recursive: true });

const requireFromRepo = createRequire(path.join(repoRoot, 'package.json'));
const requireFromClient = createRequire(path.join(clientRoot, 'package.json'));

const esbuild = requireFromClient('esbuild');
const { aop } = requireFromRepo('./packages/data-provider/dist/index.js');
const XLSX = requireFromRepo('xlsx');

const PORT = Number(process.env.CEO_AOP_E2E_PORT || 4189);
const HOST_ID = '65f000000000000000000002';

function freshPhuAnBundle() {
  const company = aop.buildPreset('phu-an');
  return {
    company: { ...company, id: HOST_ID },
    batches: [],
  };
}

const memoryStore = new Map();
memoryStore.set(HOST_ID, freshPhuAnBundle());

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

fs.writeFileSync(
  mockDataProviderTs,
  `
export function useCeoThreadsQuery() {
  return {
    data: {
      items: [
        {
          id: 'th-01',
          title: 'Rà kế hoạch 2027 và rút hạn thu nợ đại lý về 37 ngày',
          lastText: 'Giải phóng 13,4 tỷ tiền mặt một lần để mua cụm phủ chống ẩm.',
          updatedAt: '2026-12-09T03:00:00.000Z',
        },
      ],
    },
  };
}
export function useCeoDocsQuery() {
  return { data: { items: [{ id: 'doc-1' }] } };
}
`,
  'utf8',
);

const normClient = clientRoot.replace(/\\/g, '/');

fs.writeFileSync(
  entryTsx,
  `
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, useLocation, useNavigate } from 'react-router-dom';
import { Upload, Sun, Plus, MessageSquare } from 'lucide-react';
import { aop } from 'librechat-data-provider';
import type { CeoCompany } from 'librechat-data-provider';
import { CeoProvider } from '${normClient}/src/components/Ceo/context';
import LiquidSidebar from '${normClient}/src/components/Ceo/LiquidSidebar';
import { parseRoute } from '${normClient}/src/components/Ceo/paths';
import {
  AopGraphProvider,
  AopWorkspaceShell,
  DataIntakeModal,
  useAopGraph,
} from '${normClient}/src/components/Ceo/aop';
import type { UnifiedPlanSpace } from '${normClient}/src/components/Ceo/aop';
import '${normClient}/src/components/Ceo/ceo-v1.css';
import '${normClient}/src/components/Ceo/aop/aop.css';

const phuan = aop.buildPreset('phu-an');
const hostCompany: CeoCompany = {
  id: '${HOST_ID}',
  name: phuan.name,
  industry: 'manufacturing',
  region: 'Bình Dương',
  headcount: 218,
  revenueLastYear: 186_400_000_000,
  cashOnHand: 29_000_000_000,
  monthlyFixedCost: 1_650_000_000,
  description: 'Sản xuất bao bì carton B2B cho nhà máy thực phẩm và kho lạnh',
  roles: [],
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
};

const TITLES: Record<UnifiedPlanSpace, string> = {
  today: 'Hôm nay',
  growth: 'Thị trường và tăng trưởng',
  leaks: 'Rò rỉ lợi nhuận',
  aop: 'Kế hoạch năm',
};

function ChatWorkspacePreview() {
  const { setIntakeOpen, company, explanations } = useAopGraph();
  return (
    <div className="cos-aop-shell">
      <section className="aop-card">
        <div className="aop-card-hd">
          <div>
            <span className="aop-card-title">Trao đổi với quân sư và nạp số liệu ({company.name})</span>
            <div style={{ fontSize: 12, color: 'var(--aop-muted)', marginTop: 2 }}>
              Hỏi trực tiếp bằng tiếng Việt, nhập thông tin cơ bản hoặc tải file Excel, CSV, sổ MISA để cập nhật kế hoạch năm
            </div>
          </div>
          <button
            type="button"
            className="aop-btn"
            data-variant="primary"
            onClick={() => setIntakeOpen(true)}
          >
            <Upload size={14} aria-hidden="true" />
            <span>Nạp dữ liệu (5 phút)</span>
          </button>
        </div>
        <div className="aop-card-body">
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              background: 'var(--aop-subtle)',
              border: '1px solid var(--aop-border)',
              fontSize: 13,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <strong>Tóm tắt nhanh tình hình hiện tại:</strong>
            {explanations.map((line, i) => (
              <div key={i}>• {line}</div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              className="aop-input"
              style={{ flex: 1, padding: '10px 12px' }}
              readOnly
              value="Nếu giá giấy tăng 12% trong quý 2, khách cần trả tiền trong bao nhiêu ngày để xưởng vẫn đủ tiền chi hơn 2 tháng?"
            />
            <button type="button" className="aop-btn" data-variant="primary">
              <MessageSquare size={14} aria-hidden="true" />
              <span>Gửi câu hỏi</span>
            </button>
          </div>
        </div>
      </section>
      <DataIntakeModal />
    </div>
  );
}

function PreviewShell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [largeFont, setLargeFont] = useState(false);
  const route = parseRoute(pathname);
  const space: UnifiedPlanSpace =
    route.screen === 'plan' &&
    (route.view === 'today' || route.view === 'growth' || route.view === 'leaks' || route.view === 'aop')
      ? route.view
      : 'today';

  return (
    <CeoProvider
      company={hostCompany}
      mode="demo"
      askAdvisor={() => navigate('/chat')}
      attachFile={() => navigate('/chat')}
      theme="light"
      setTheme={() => {}}
      toggleTheme={() => {}}
    >
      <AopGraphProvider hostCompany={hostCompany}>
        <div
          className="cos"
          data-cos-theme="light"
          data-screen={route.screen}
          style={{ height: '100vh', width: '100vw', overflow: 'hidden', fontFamily: 'Inter, system-ui, sans-serif' }}
        >
          <LiquidSidebar
            company={hostCompany}
            route={route}
            largeFont={largeFont}
            onToggleLargeFont={() => setLargeFont(!largeFont)}
            onOpenSettings={() => {}}
            companies={[hostCompany]}
            onNewChat={() => navigate('/chat')}
          />
          <div className="cos-main" id="cos-main-workspace" style={{ minWidth: 0, overflowY: 'auto' }}>
            <header className="cos-top cos-top-plan">
              <div className="cos-company">
                <h1>{route.screen === 'chat' ? 'Trò chuyện và dữ liệu' : TITLES[space]}</h1>
                <small>{hostCompany.name}</small>
              </div>
              <div className="cos-top-actions">
                <span className="cos-icon-btn">
                  <Sun size={16} aria-hidden="true" />
                </span>
                <button
                  type="button"
                  className="cos-btn cos-btn-sm cos-btn-pri"
                  onClick={() => navigate('/chat')}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>Hỏi quân sư</span>
                </button>
              </div>
            </header>
            {route.screen === 'chat' ? (
              <ChatWorkspacePreview />
            ) : (
              <main className="cos-plan">
                <AopWorkspaceShell space={space} />
              </main>
            )}
          </div>
        </div>
      </AopGraphProvider>
    </CeoProvider>
  );
}

const el = document.getElementById('root')!;
createRoot(el).render(
  <BrowserRouter>
    <PreviewShell />
  </BrowserRouter>,
);
`,
  'utf8',
);

const aliasPlugin = {
  name: 'ceo-aop-e2e-aliases',
  setup(build) {
    build.onResolve({ filter: /^~\/hooks$/ }, () => ({ path: mockHooksTs }));
    build.onResolve({ filter: /^~\/data-provider$/ }, () => ({ path: mockDataProviderTs }));
    build.onResolve({ filter: /^~\// }, (args) => {
      const rel = args.path.slice(2);
      const base = path.join(clientRoot, 'src', rel);
      for (const cand of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
        if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
          return { path: cand };
        }
      }
      return { path: base };
    });
    build.onResolve({ filter: /^librechat-data-provider$/ }, () => ({
      path: path.join(repoRoot, 'packages/data-provider/src/ceo.ts'),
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
    memoryStore.clear();
    memoryStore.set(HOST_ID, freshPhuAnBundle());
    sendJson(res, 200, { ok: true });
    return;
  }

  const aopMatch = urlPath.match(/^\/api\/ceo\/companies\/([^/]+)\/aop(\/(ingest|override))?$/);
  if (aopMatch) {
    const companyId = decodeURIComponent(aopMatch[1]);
    const sub = aopMatch[3] || '';
    const current = memoryStore.get(companyId) || freshPhuAnBundle();

    if (!sub && method === 'GET') {
      const evaluated = aop.evaluateCompany(current.company);
      sendJson(res, 200, {
        company: current.company,
        batches: current.batches,
        summary: aop.summarize(evaluated),
        explanations: aop.explain(evaluated),
      });
      return;
    }

    const body = await readBody(req);

    if (!sub && method === 'POST') {
      const checked = aop.Company.safeParse(body.company);
      if (!checked.success) {
        sendJson(res, 400, { code: 'CEO_INVALID_AOP', message: 'Mô hình AOP không đúng cấu trúc chuẩn.' });
        return;
      }
      const next = {
        company: checked.data,
        batches: Array.isArray(body.batches) ? body.batches : current.batches,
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

    if (sub === 'ingest' && method === 'POST') {
      if (body.kind === 'xlsx') {
        try {
          const buf = Buffer.from(typeof body.base64 === 'string' ? body.base64 : '', 'base64');
          const wb = XLSX.read(buf, { type: 'buffer' });
          const firstSheet = wb.SheetNames[0];
          if (!firstSheet) {
            sendJson(res, 400, { code: 'CEO_INVALID_XLSX', message: 'Tệp Excel không có sheet dữ liệu nào.' });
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
        const parsed = aop.parseDelimitedAopText(typeof body.rawText === 'string' ? body.rawText : '');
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
      sendJson(res, 400, { code: 'CEO_UNSUPPORTED_INGEST', message: 'Loại dữ liệu nạp không hỗ trợ.' });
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
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(htmlShell);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`CEO AOP E2E server listening on http://127.0.0.1:${PORT}`);
});

import { aop } from 'librechat-data-provider';
import type { CeoCompany } from 'librechat-data-provider';
import { applyAopAction, hydrateAopFromHostCompany } from '../vendor/ceo/aop';
import { CEO_IRON_LAWS } from '../vendor/ceo/skills';
import { createD1CeoDb } from './d1-ceo-db';
import { newId } from './ids';

const PROTOCOL_VERSION = '2025-06-18';
const SERVER_INFO = {
  name: 'ceo-os',
  title: 'Sổ Điều Hành (CEO OS)',
  version: '1.0.0',
};

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, x-api-key, x-mcp-toolset, Mcp-Protocol-Version, Mcp-Session-Id',
  'Access-Control-Max-Age': '86400',
};

export type McpKeyScope = 'read' | 'full';

export interface McpKeySummary {
  id: string;
  name: string;
  keyPrefix: string;
  companyId: string | null;
  scope: McpKeyScope;
  maskPii: boolean;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

interface McpKeyRow {
  id: string;
  user_id: string;
  company_id: string | null;
  name: string;
  key_prefix: string;
  scope: string;
  mask_pii: number;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

const enc = new TextEncoder();

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomKey(): { raw: string; prefix: string } {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  const raw = `ceomcp_${hex}`;
  return { raw, prefix: `${raw.slice(0, 15)}…` };
}

function toSummary(row: McpKeyRow): McpKeySummary {
  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.key_prefix,
    companyId: row.company_id ?? null,
    scope: row.scope === 'full' ? 'full' : 'read',
    maskPii: row.mask_pii !== 0,
    lastUsedAt: row.last_used_at ?? null,
    revokedAt: row.revoked_at ?? null,
    createdAt: row.created_at,
  };
}

/** Extracts `Authorization: Bearer <key>` or `x-api-key: <key>` (mirrors An Thái mount.ts). */
function extractApiKey(request: Request): string | null {
  const authHeader = request.headers.get('Authorization');
  const bearer = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  return bearer || request.headers.get('x-api-key')?.trim() || null;
}

function parseRequestedToolset(request: Request, url: URL): 'read' | 'all' {
  const raw = (url.searchParams.get('toolset') ?? request.headers.get('x-mcp-toolset') ?? '')
    .trim()
    .toLowerCase();
  return raw === 'read' ? 'read' : 'all';
}

function mcpJson(body: unknown, status = 200, extra?: Record<string, string>): Response {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
      ...(extra ?? {}),
    },
  });
}

function rpcOk(id: unknown, result: unknown): Response {
  return mcpJson({ jsonrpc: '2.0', id: id ?? null, result }, 200);
}

function rpcError(id: unknown, code: number, message: string, status = 200): Response {
  return mcpJson({ jsonrpc: '2.0', id: id ?? null, error: { code, message } }, status);
}

function toolResult(payload: unknown, isError = false) {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
  return {
    content: [{ type: 'text' as const, text }],
    ...(typeof payload === 'object' && payload !== null ? { structuredContent: payload } : {}),
    ...(isError ? { isError: true } : {}),
  };
}

// ============================================================================
// 1. Key Management REST Endpoints (authenticated by logged-in CEO OS session)
// ============================================================================
export async function listMcpKeys(env: Env, userId: string, origin: string): Promise<Response> {
  const res = await env.DB.prepare(
    `SELECT id, user_id, company_id, name, key_prefix, scope, mask_pii, last_used_at, revoked_at, created_at
     FROM mcp_api_keys WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
  )
    .bind(userId)
    .all<McpKeyRow>();
  const mcpUrl = `${origin}/api/mcp`;
  return Response.json(
    {
      mcpUrl,
      readOnlyUrl: `${mcpUrl}?toolset=read`,
      keys: (res.results ?? []).map(toSummary),
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function createMcpKey(env: Env, userId: string, body: unknown): Promise<Response> {
  const raw = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const name =
    String(raw.name ?? '')
      .trim()
      .slice(0, 80) || 'Khóa kết nối AI';
  const scope: McpKeyScope = raw.scope === 'full' ? 'full' : 'read';
  const maskPii = raw.maskPii === false ? 0 : 1;
  const companyIdRaw = typeof raw.companyId === 'string' ? raw.companyId.trim() : '';
  let companyId: string | null = null;
  if (companyIdRaw && /^[a-f0-9]{24}$/i.test(companyIdRaw)) {
    const db = createD1CeoDb(env.DB);
    const owned = await db.getCeoCompany({ userId, companyId: companyIdRaw });
    if (!owned) {
      return Response.json(
        { code: 'CEO_NOT_FOUND', message: 'Không tìm thấy công ty này.' },
        { status: 404 },
      );
    }
    companyId = owned.id;
  }

  const activeCount = await env.DB.prepare(
    'SELECT COUNT(*) AS n FROM mcp_api_keys WHERE user_id = ? AND revoked_at IS NULL',
  )
    .bind(userId)
    .first<{ n: number }>();
  if ((activeCount?.n ?? 0) >= 20) {
    return Response.json(
      {
        code: 'CEO_MCP_KEY_LIMIT',
        message: 'Tối đa 20 khóa đang hoạt động. Hãy thu hồi khóa cũ trước.',
      },
      { status: 400 },
    );
  }

  const id = newId();
  const { raw: secretKey, prefix } = randomKey();
  const hash = await sha256Hex(secretKey);
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO mcp_api_keys (id, user_id, company_id, name, key_prefix, key_hash, scope, mask_pii, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, userId, companyId, name, prefix, hash, scope, maskPii, now)
    .run();

  const item: McpKeySummary = {
    id,
    name,
    keyPrefix: prefix,
    companyId,
    scope,
    maskPii: maskPii === 1,
    lastUsedAt: null,
    revokedAt: null,
    createdAt: now,
  };
  return Response.json(
    { key: secretKey, item },
    { status: 201, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function revokeMcpKey(env: Env, userId: string, keyId: string): Promise<Response> {
  if (!/^[a-f0-9]{24}$/i.test(keyId)) {
    return Response.json({ code: 'CEO_INVALID' }, { status: 400 });
  }
  const now = new Date().toISOString();
  const result = await env.DB.prepare(
    'UPDATE mcp_api_keys SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL',
  )
    .bind(now, keyId, userId)
    .run();
  if (!result.meta.changes) {
    return Response.json({ code: 'CEO_NOT_FOUND' }, { status: 404 });
  }
  return Response.json(
    { ok: true, id: keyId, revokedAt: now },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}

// ============================================================================
// 2. Slim MCP Tool Catalog (An Thái pattern: ~2.3k tokens, filtered by scope)
// ============================================================================
interface ToolDef {
  name: string;
  description: string;
  readOnly: boolean;
  inputSchema: Record<string, unknown>;
}

const TOOLS: readonly ToolDef[] = [
  {
    name: 'list_companies',
    description:
      'Liệt kê các công ty trong Sổ Điều Hành mà khóa API này được phép xem (id, tên, ngành, địa bàn, doanh thu, tiền mặt, nhân sự). Gọi trước tiên nếu chưa biết companyId.',
    readOnly: true,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_company_overview',
    description:
      'Đọc bức tranh điều hành của 1 công ty: doanh thu, lãi gộp, lãi ròng, tiền mặt cuối năm, đáy tiền mặt (tháng), 5 ngưỡng an toàn và so sánh nhanh 3 kịch bản (Thận trọng / Chuẩn / Bứt phá).',
    readOnly: true,
    inputSchema: {
      type: 'object',
      properties: {
        companyId: {
          type: 'string',
          description: 'ID 24 ký tự của công ty (bỏ trống nếu khóa chỉ gắn 1 công ty).',
        },
        scenario: {
          type: 'string',
          enum: ['conservative', 'base', 'stretch'],
          description: 'Kịch bản cần đọc (mặc định base).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_annual_plan_sheet',
    description:
      'Đọc chi tiết 1 trong 7 bảng Kế hoạch năm: 1=Danh mục hàng, 2=Cầu doanh thu, 3=Công suất 3 kịch bản, 4=Lịch phối hợp 12 tháng, 5=Chi phí & nhân sự, 6=Tiền mặt & lãi lỗ 12 tháng, 7=Rủi ro & 5 ngưỡng.',
    readOnly: true,
    inputSchema: {
      type: 'object',
      required: ['sheet'],
      properties: {
        companyId: { type: 'string' },
        sheet: { type: 'integer', minimum: 1, maximum: 7 },
        scenario: { type: 'string', enum: ['conservative', 'base', 'stretch'] },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'simulate_scenario',
    description:
      'Chạy thử giả định "nếu-thì" không lưu (vd: đổi số ngày thu tiền dso_days, giá bán price_delta, giá vốn) và trả về chênh lệch doanh thu, lãi ròng, tiền cuối năm, đáy tiền mặt.',
    readOnly: true,
    inputSchema: {
      type: 'object',
      required: ['overrides'],
      properties: {
        companyId: { type: 'string' },
        scenario: { type: 'string', enum: ['conservative', 'base', 'stretch'] },
        overrides: {
          type: 'object',
          additionalProperties: { type: 'number' },
          description: 'Cặp { assumptionId: giá_trị_mới }, ví dụ { "dso_days": 45 }.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_company_files',
    description:
      'Liệt kê các tệp Excel, CSV, sổ MISA đã nạp của công ty cùng tóm tắt số liệu đã trích xuất.',
    readOnly: true,
    inputSchema: {
      type: 'object',
      properties: { companyId: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'list_tasks_and_decisions',
    description: 'Đọc danh sách đầu việc đã giao cho bộ phận và nhật ký quyết định CEO đã chốt.',
    readOnly: true,
    inputSchema: {
      type: 'object',
      properties: { companyId: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'update_assumption',
    description:
      'Cập nhật và lưu một giả định (như dso_days, price_delta) vào mô hình công ty. Chỉ khả dụng với khóa Đọc & Ghi.',
    readOnly: false,
    inputSchema: {
      type: 'object',
      required: ['assumptionId', 'value'],
      properties: {
        companyId: { type: 'string' },
        assumptionId: { type: 'string' },
        value: { type: 'number' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'add_decision_note',
    description:
      'Ghi thêm một quyết định đã chốt vào sổ ký ức CEO của công ty. Chỉ khả dụng với khóa Đọc & Ghi.',
    readOnly: false,
    inputSchema: {
      type: 'object',
      required: ['text'],
      properties: {
        companyId: { type: 'string' },
        text: { type: 'string', minLength: 1, maxLength: 600 },
      },
      additionalProperties: false,
    },
  },
];

const SERVER_INSTRUCTIONS = [
  'Sổ Điều Hành (CEO OS) MCP Server.',
  'Gọi list_companies trước nếu chưa biết companyId. Nếu người dùng chỉ có 1 công ty, companyId có thể bỏ trống.',
  'Mọi con số tài chính (doanh thu, lãi lỗ, dòng tiền 12 tháng, 5 ngưỡng an toàn) được tính trực tiếp từ đồ thị nhân quả evaluateCompany() theo đơn vị đồng nguyên.',
  'Dùng simulate_scenario để trả lời các câu hỏi "nếu-thì" (đổi hạn thu tiền, đổi giá bán, thử kịch bản) mà không sửa dữ liệu gốc.',
  'Trả lời bằng tiếng Việt rõ ràng, thực tế cho chủ doanh nghiệp.',
].join(' ');

function listedTools(effectiveScope: McpKeyScope) {
  return TOOLS.filter((t) => effectiveScope === 'full' || t.readOnly).map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
    annotations: t.readOnly
      ? { readOnlyHint: true, destructiveHint: false, idempotentHint: true }
      : { readOnlyHint: false, destructiveHint: false },
  }));
}

async function resolveCompany(
  env: Env,
  keyRow: McpKeyRow,
  requestedCompanyId?: unknown,
): Promise<
  | {
      ok: true;
      host: CeoCompany;
      aopCompany: aop.CompanyT;
      batches: unknown[];
      intakeV2?: aop.IntakeV2SessionState;
    }
  | { ok: false; error: string }
> {
  const db = createD1CeoDb(env.DB);
  const all = (await db.listCeoCompanies(keyRow.user_id)).filter(
    (c) => !aop.isZeroCompanyDraftId(c.id),
  );
  const allowed = keyRow.company_id ? all.filter((c) => c.id === keyRow.company_id) : all;
  if (allowed.length === 0) {
    return { ok: false, error: 'Tài khoản này chưa có công ty nào trong Sổ Điều Hành.' };
  }

  let target: CeoCompany | undefined;
  const reqId = typeof requestedCompanyId === 'string' ? requestedCompanyId.trim() : '';
  if (reqId) {
    target = allowed.find((c) => c.id === reqId);
    if (!target) {
      return { ok: false, error: 'Khóa API này không có quyền truy cập công ty được yêu cầu.' };
    }
  } else if (allowed.length === 1) {
    target = allowed[0];
  } else {
    return {
      ok: false,
      error: `Có ${allowed.length} công ty. Hãy gọi list_companies và truyền đúng companyId.`,
    };
  }

  const bundle = await db.getCeoAopModel?.({ userId: keyRow.user_id, companyId: target.id });
  const aopCompany = bundle?.company ?? hydrateAopFromHostCompany(target);
  return {
    ok: true,
    host: target,
    aopCompany,
    batches: bundle?.batches ?? [],
    intakeV2: bundle?.intakeV2,
  };
}

function parseScenario(raw: unknown): aop.ScenarioId {
  return raw === 'conservative' || raw === 'stretch' ? raw : 'base';
}

function applyMaskIfEnabled<T>(keyRow: McpKeyRow, aopCompany: aop.CompanyT | null, payload: T): T {
  if (keyRow.mask_pii === 0) {
    return payload;
  }
  const directory = aop.extractKnownDirectoryFromCompany(aopCompany);
  const masker = aop.createPiiMasker(directory);
  const masked = aop.maskValue(masker, payload);
  aop.logScrub('mcp.call', masker);
  return masked;
}

const getNum = (r: aop.CompanyResult, id: string, fallback = 0): number =>
  r.has(id) ? r.get(id) : fallback;

function buildSheetPayload(
  sheet: number,
  company: aop.CompanyT,
  host: CeoCompany,
  r: aop.CompanyResult,
  scenarioId: aop.ScenarioId,
) {
  switch (sheet) {
    case 1:
      return {
        sheet: 1,
        title: 'Danh mục hàng bán, dịch vụ và lãi từng đơn vị',
        scenario: scenarioId,
        items: company.items.map((p) => ({
          id: p.id,
          name: p.name,
          group: p.group,
          unitLabel: p.unitLabel,
          baseVolume: p.base.volume,
          planVolume: p.plan.volume,
          netPrice: p.plan.netPrice,
          unitCost: p.plan.unitCost,
          unitMargin: p.plan.netPrice - p.plan.unitCost,
          planRevenue: p.plan.volume * p.plan.netPrice,
        })),
      };
    case 2: {
      const adapter = aop.getAdapter(company.archetype);
      const comps = aop.BRIDGE_COMPONENTS[adapter.bridgeKind];
      return {
        sheet: 2,
        title: 'Cầu doanh thu so với năm trước',
        scenario: scenarioId,
        baseRevenue: getNum(r, 'bridge.base'),
        closingRevenue: getNum(r, 'bridge.closing'),
        totalChange: getNum(r, 'bridge.total'),
        components: comps.map((k) => ({ key: k, value: getNum(r, `bridge.${k}`) })),
      };
    }
    case 3: {
      const scenarios = (['conservative', 'base', 'stretch'] as const).map((sc) => {
        const ev = aop.evaluateCompany(company, { scenarioId: sc });
        return {
          scenario: sc,
          revenue: getNum(ev, 'pl.revenue'),
          grossProfit: getNum(ev, 'pl.gross'),
          netProfit: getNum(ev, 'pl.net'),
          peakUtil: getNum(ev, 'capacity.peakUtil'),
          blockedUnits: getNum(ev, 'capacity.blockedUnits'),
          minRunwayMonths: getNum(ev, 'cash.minRunwayMonths'),
        };
      });
      return {
        sheet: 3,
        title: 'Công suất thực tế và so sánh 3 kịch bản',
        resourceName: company.capacity.resourceName,
        scenarios,
      };
    }
    case 4:
      return {
        sheet: 4,
        title: 'Lịch phối hợp 12 tháng và đầu việc bộ phận',
        scenario: scenarioId,
        assumptions: company.assumptions.map((a) => ({
          id: a.id,
          label: a.label,
          value: a.value,
          unit: a.unit,
        })),
        tasks: company.memory.tasks,
      };
    case 5:
      return {
        sheet: 5,
        title: 'Chi phí vận hành, mua sắm tài sản và nhân sự',
        scenario: scenarioId,
        opexTotal: getNum(r, 'pl.opex'),
        depreciation: getNum(r, 'pl.depreciation'),
        interest: getNum(r, 'pl.interest'),
        capexOneOff: getNum(r, 'cash.oneOff'),
        headcount: host.headcount,
      };
    case 6:
      return {
        sheet: 6,
        title: 'Lãi lỗ theo quý và dòng tiền 12 tháng',
        scenario: scenarioId,
        plAnnual: {
          revenue: getNum(r, 'pl.revenue'),
          cogs: getNum(r, 'pl.cogs'),
          gross: getNum(r, 'pl.gross'),
          opex: getNum(r, 'pl.opex'),
          depreciation: getNum(r, 'pl.depreciation'),
          interest: getNum(r, 'pl.interest'),
          tax: getNum(r, 'pl.tax'),
          net: getNum(r, 'pl.net'),
        },
        quarters: [1, 2, 3, 4].map((q) => ({
          quarter: q,
          revenue: getNum(r, aop.quarterId('pl.revenue', q)),
          gross: getNum(r, aop.quarterId('pl.gross', q)),
          net: getNum(r, aop.quarterId('pl.net', q)),
        })),
        cashMonths: aop.MONTHS.map((m) => ({
          month: m,
          balance: getNum(r, aop.monthId('cash.balance', m)),
        })),
        cashEnd: getNum(r, 'cash.end'),
        minRunwayMonths: getNum(r, 'cash.minRunwayMonths'),
      };
    case 7:
    default:
      return {
        sheet: 7,
        title: 'Rủi ro và 5 ngưỡng an toàn',
        scenario: scenarioId,
        thresholds: company.thresholds.map((t) => ({
          id: t.id,
          label: t.label,
          op: t.op,
          limit: t.limit,
          unit: t.unit,
          current: getNum(r, `thr.${t.id}.value`),
          ok: getNum(r, `thr.${t.id}.ok`) === 1,
          reason: t.reason,
        })),
        riskImpacts: aop.riskImpacts(company, { scenarioId }).map((ri) => ({
          id: ri.id,
          kind: ri.kind,
          title: ri.title,
          netImpact: ri.netImpact,
          cashImpact: ri.cashImpact,
          runwayImpact: ri.runwayImpact,
          on: ri.on,
        })),
      };
  }
}

async function handleToolCall(
  env: Env,
  keyRow: McpKeyRow,
  effectiveScope: McpKeyScope,
  name: string,
  args: Record<string, unknown>,
) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) {
    return toolResult({ error: `Không tồn tại công cụ "${name}".` }, true);
  }
  if (!tool.readOnly && effectiveScope !== 'full') {
    return toolResult(
      {
        error: `Công cụ "${name}" yêu cầu quyền ghi. Khóa hoặc đường dẫn MCP hiện tại đang ở chế độ chỉ đọc.`,
      },
      true,
    );
  }

  const db = createD1CeoDb(env.DB);

  if (name === 'list_companies') {
    const all = (await db.listCeoCompanies(keyRow.user_id)).filter(
      (c) => !aop.isZeroCompanyDraftId(c.id),
    );
    const visible = keyRow.company_id ? all.filter((c) => c.id === keyRow.company_id) : all;
    const payload = {
      count: visible.length,
      companies: visible.map((c) => ({
        id: c.id,
        name: c.name,
        industry: c.industry,
        customIndustry: c.customIndustry ?? null,
        region: c.region,
        website: c.website ?? null,
        headcount: c.headcount,
        revenueLastYear: c.revenueLastYear,
        cashOnHand: c.cashOnHand,
        monthlyFixedCost: c.monthlyFixedCost,
      })),
    };
    return toolResult(applyMaskIfEnabled(keyRow, null, payload));
  }

  const resolved = await resolveCompany(env, keyRow, args.companyId);
  if (!resolved.ok) {
    return toolResult({ error: resolved.error }, true);
  }
  const { host, aopCompany, batches, intakeV2 } = resolved;
  const scenarioId = parseScenario(args.scenario);

  if (name === 'get_company_overview') {
    const r = aop.evaluateCompany(aopCompany, { scenarioId });
    const scenarios = (['conservative', 'base', 'stretch'] as const).map((sc) => {
      const ev = aop.evaluateCompany(aopCompany, { scenarioId: sc });
      return {
        scenario: sc,
        revenue: getNum(ev, 'pl.revenue'),
        netProfit: getNum(ev, 'pl.net'),
        cashEnd: getNum(ev, 'cash.end'),
        minRunwayMonths: getNum(ev, 'cash.minRunwayMonths'),
      };
    });
    const payload = {
      company: {
        id: host.id,
        name: aopCompany.name,
        archetype: aopCompany.archetype,
        fiscalYear: aopCompany.fiscalYear,
        asOf: aopCompany.asOf,
        region: host.region,
        headcount: host.headcount,
      },
      scenario: scenarioId,
      headline: {
        revenue: getNum(r, 'pl.revenue'),
        grossProfit: getNum(r, 'pl.gross'),
        opex: getNum(r, 'pl.opex'),
        netProfit: getNum(r, 'pl.net'),
        cashEnd: getNum(r, 'cash.end'),
        minRunwayMonths: getNum(r, 'cash.minRunwayMonths'),
        peakCapacityUtil: getNum(r, 'capacity.peakUtil'),
      },
      thresholds: aopCompany.thresholds.map((t) => ({
        id: t.id,
        label: t.label,
        op: t.op,
        limit: t.limit,
        unit: t.unit,
        current: getNum(r, `thr.${t.id}.value`),
        ok: getNum(r, `thr.${t.id}.ok`) === 1,
      })),
      explanations: aop.explain(r),
      scenarios,
      assumptions: aopCompany.assumptions.map((a) => ({
        id: a.id,
        label: a.label,
        value: a.value,
        unit: a.unit,
        min: a.min,
        max: a.max,
      })),
    };
    return toolResult(applyMaskIfEnabled(keyRow, aopCompany, payload));
  }

  if (name === 'get_annual_plan_sheet') {
    const sheet = Number(args.sheet);
    if (!Number.isInteger(sheet) || sheet < 1 || sheet > 7) {
      return toolResult({ error: 'sheet phải là số nguyên từ 1 đến 7.' }, true);
    }
    const r = aop.evaluateCompany(aopCompany, { scenarioId });
    const payload = buildSheetPayload(sheet, aopCompany, host, r, scenarioId);
    return toolResult(applyMaskIfEnabled(keyRow, aopCompany, payload));
  }

  if (name === 'simulate_scenario') {
    const rawOverrides =
      args.overrides && typeof args.overrides === 'object'
        ? (args.overrides as Record<string, unknown>)
        : {};
    const before = aop.evaluateCompany(aopCompany, { scenarioId });
    let nextCompany = aopCompany;
    const applied: Array<{ id: string; from: number; to: number }> = [];
    for (const [id, val] of Object.entries(rawOverrides)) {
      const num = Number(val);
      const found = nextCompany.assumptions.find((a) => a.id === id);
      if (found && Number.isFinite(num)) {
        const clamped = Math.min(found.max, Math.max(found.min, num));
        const currentOverride = nextCompany.memory.overrides.find((o) => o.nodeId === id);
        const fromVal = currentOverride ? currentOverride.value : found.value;
        const res = applyAopAction(nextCompany, {
          action: 'set_override',
          nodeId: id,
          value: clamped,
          by: 'MCP',
        });
        if (res.ok) {
          applied.push({ id, from: fromVal, to: clamped });
          nextCompany = res.value.company;
        }
      }
    }
    const after = aop.evaluateCompany(nextCompany, { scenarioId });
    const payload = {
      scenario: scenarioId,
      applied,
      before: {
        revenue: getNum(before, 'pl.revenue'),
        netProfit: getNum(before, 'pl.net'),
        cashEnd: getNum(before, 'cash.end'),
        minRunwayMonths: getNum(before, 'cash.minRunwayMonths'),
      },
      after: {
        revenue: getNum(after, 'pl.revenue'),
        netProfit: getNum(after, 'pl.net'),
        cashEnd: getNum(after, 'cash.end'),
        minRunwayMonths: getNum(after, 'cash.minRunwayMonths'),
      },
      delta: {
        revenue: getNum(after, 'pl.revenue') - getNum(before, 'pl.revenue'),
        netProfit: getNum(after, 'pl.net') - getNum(before, 'pl.net'),
        cashEnd: getNum(after, 'cash.end') - getNum(before, 'cash.end'),
        minRunwayMonths: Number(
          (getNum(after, 'cash.minRunwayMonths') - getNum(before, 'cash.minRunwayMonths')).toFixed(
            2,
          ),
        ),
      },
      explanations: aop.explain(after, before),
    };
    return toolResult(applyMaskIfEnabled(keyRow, aopCompany, payload));
  }

  if (name === 'list_company_files') {
    const files = await db.listCeoFiles({ userId: keyRow.user_id, companyId: host.id });
    const masked = applyMaskIfEnabled(keyRow, aopCompany, {
      count: files.length,
      files: files.map((f) => ({
        id: f.id,
        name: f.name,
        kind: f.kind,
        readStatus: f.readStatus,
        summary: f.summary,
        numbers: f.numbers,
        uploadedAt: f.uploadedAt,
      })),
    });
    return toolResult({ companyId: host.id, ...masked });
  }

  if (name === 'list_tasks_and_decisions') {
    const masked = applyMaskIfEnabled(keyRow, aopCompany, {
      tasks: aopCompany.memory.tasks,
      decisions: aopCompany.memory.decisions,
    });
    return toolResult({ companyId: host.id, ...masked });
  }

  if (name === 'update_assumption') {
    const assumptionId = typeof args.assumptionId === 'string' ? args.assumptionId.trim() : '';
    const value = Number(args.value);
    const found = aopCompany.assumptions.find((a) => a.id === assumptionId);
    if (!found || !Number.isFinite(value)) {
      return toolResult({ error: `Không tìm thấy giả định hợp lệ "${assumptionId}".` }, true);
    }
    const clamped = Math.min(found.max, Math.max(found.min, value));
    const currentOverride = aopCompany.memory.overrides.find((o) => o.nodeId === assumptionId);
    const fromVal = currentOverride ? currentOverride.value : found.value;
    const applied = applyAopAction(aopCompany, {
      action: 'set_override',
      nodeId: assumptionId,
      value: clamped,
      by: 'MCP',
    });
    if (!applied.ok) {
      return toolResult({ error: applied.error.message }, true);
    }
    const updated = applied.value.company;
    await db.saveCeoAopModel?.(
      { userId: keyRow.user_id, companyId: host.id },
      { company: updated, batches: batches as [], ...(intakeV2 ? { intakeV2 } : {}) },
    );
    const r = aop.evaluateCompany(updated, { scenarioId: 'base' });
    const payload = {
      ok: true,
      assumptionId,
      from: fromVal,
      to: clamped,
      newHeadline: {
        revenue: getNum(r, 'pl.revenue'),
        netProfit: getNum(r, 'pl.net'),
        cashEnd: getNum(r, 'cash.end'),
        minRunwayMonths: getNum(r, 'cash.minRunwayMonths'),
      },
    };
    return toolResult(applyMaskIfEnabled(keyRow, updated, payload));
  }

  if (name === 'add_decision_note') {
    const text = typeof args.text === 'string' ? args.text.trim().slice(0, 600) : '';
    if (!text) {
      return toolResult({ error: 'Nội dung quyết định không được trống.' }, true);
    }
    const evalBase = aop.evaluateCompany(aopCompany, { scenarioId: 'base' });
    const snapshotHash = (await sha256Hex(JSON.stringify(aop.summarize(evalBase)))).slice(0, 16);
    const entry = {
      id: newId(),
      at: new Date().toISOString(),
      text,
      snapshotHash,
    };
    const updated = aop.Company.parse({
      ...aopCompany,
      memory: {
        ...aopCompany.memory,
        decisions: [...aopCompany.memory.decisions, entry],
      },
    });
    await db.saveCeoAopModel?.(
      { userId: keyRow.user_id, companyId: host.id },
      { company: updated, batches: batches as [], ...(intakeV2 ? { intakeV2 } : {}) },
    );
    return toolResult(
      applyMaskIfEnabled(keyRow, updated, {
        ok: true,
        totalDecisions: updated.memory.decisions.length,
        latest: entry,
      }),
    );
  }

  return toolResult({ error: `Chưa hỗ trợ công cụ "${name}".` }, true);
}

const RESOURCES = [
  {
    uri: 'ceo://rules/hard-gates',
    name: '4 nguyên tắc giữ an toàn tiền mặt',
    mimeType: 'text/markdown',
    description: 'Các ngưỡng và nguyên tắc cốt lõi bảo vệ dòng tiền doanh nghiệp.',
  },
  {
    uri: 'ceo://guide/7-sheets',
    name: 'Cấu trúc 7 bảng Kế hoạch năm',
    mimeType: 'text/markdown',
    description: 'Giải thích ý nghĩa và liên kết giữa 7 bảng trong Sổ Điều Hành.',
  },
];

function readResource(uri: string): { uri: string; mimeType: string; text: string } | null {
  if (uri === 'ceo://rules/hard-gates') {
    return {
      uri,
      mimeType: 'text/markdown',
      text: CEO_IRON_LAWS.map((l) => `- **${l.title}**: ${l.rule}`).join('\n'),
    };
  }
  if (uri === 'ceo://guide/7-sheets') {
    return {
      uri,
      mimeType: 'text/markdown',
      text: aop.ARTIFACT_CATALOG.filter((m) => m.group === 'sheets')
        .map((m) => `- **${m.fullTitle}**`)
        .join('\n'),
    };
  }
  return null;
}

// ============================================================================
// 3. Stateless Streamable HTTP MCP Endpoint (/api/mcp and /mcp)
// ============================================================================
export async function handleMcpGateway(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  url: URL,
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== 'POST') {
    return mcpJson(
      { jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null },
      405,
      { Allow: 'POST' },
    );
  }

  const rawKey = extractApiKey(request);
  if (!rawKey) {
    return mcpJson(
      {
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Thiếu khóa API MCP (Authorization: Bearer <KEY>).' },
        id: null,
      },
      401,
      { 'WWW-Authenticate': 'Bearer realm="ceo-os-mcp"' },
    );
  }

  const hash = await sha256Hex(rawKey);
  const keyRow = await env.DB.prepare(
    `SELECT id, user_id, company_id, name, key_prefix, scope, mask_pii, last_used_at, revoked_at, created_at
     FROM mcp_api_keys WHERE key_hash = ? LIMIT 1`,
  )
    .bind(hash)
    .first<McpKeyRow>();

  if (!keyRow || keyRow.revoked_at) {
    return mcpJson(
      {
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Khóa API MCP không hợp lệ hoặc đã bị thu hồi.' },
        id: null,
      },
      401,
      { 'WWW-Authenticate': 'Bearer realm="ceo-os-mcp", error="invalid_token"' },
    );
  }

  // Record last_used_at asynchronously without slowing down the RPC response
  ctx.waitUntil(
    env.DB.prepare('UPDATE mcp_api_keys SET last_used_at = ? WHERE id = ?')
      .bind(new Date().toISOString(), keyRow.id)
      .run()
      .catch(() => undefined),
  );

  let rpc: { jsonrpc?: string; id?: unknown; method?: string; params?: Record<string, unknown> };
  try {
    rpc = (await request.json()) as typeof rpc;
  } catch {
    return rpcError(null, -32700, 'JSON không hợp lệ.', 400);
  }

  if (!rpc || typeof rpc !== 'object' || typeof rpc.method !== 'string') {
    return rpcError(null, -32600, 'Yêu cầu JSON-RPC không hợp lệ.', 400);
  }

  const requestedToolset = parseRequestedToolset(request, url);
  const keyScope: McpKeyScope = keyRow.scope === 'full' ? 'full' : 'read';
  // ?toolset=read narrows a full key to read-only, never widens a read-only key.
  const effectiveScope: McpKeyScope = requestedToolset === 'read' ? 'read' : keyScope;

  if (rpc.method === 'notifications/initialized' || rpc.method.startsWith('notifications/')) {
    return new Response(null, { status: 202, headers: CORS_HEADERS });
  }

  if (rpc.method === 'ping') {
    return rpcOk(rpc.id, {});
  }

  if (rpc.method === 'initialize') {
    return rpcOk(rpc.id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {
        tools: { listChanged: false },
        resources: { listChanged: false },
      },
      serverInfo: SERVER_INFO,
      instructions: SERVER_INSTRUCTIONS,
    });
  }

  if (rpc.method === 'tools/list') {
    return rpcOk(rpc.id, { tools: listedTools(effectiveScope) });
  }

  if (rpc.method === 'tools/call') {
    const name = typeof rpc.params?.name === 'string' ? rpc.params.name : '';
    const args =
      rpc.params?.arguments && typeof rpc.params.arguments === 'object'
        ? (rpc.params.arguments as Record<string, unknown>)
        : {};
    const result = await handleToolCall(env, keyRow, effectiveScope, name, args);
    return rpcOk(rpc.id, result);
  }

  if (rpc.method === 'resources/list') {
    return rpcOk(rpc.id, { resources: RESOURCES });
  }

  if (rpc.method === 'resources/read') {
    const uri = typeof rpc.params?.uri === 'string' ? rpc.params.uri : '';
    const item = readResource(uri);
    if (!item) {
      return rpcError(rpc.id, -32602, `Không tìm thấy tài nguyên "${uri}".`);
    }
    return rpcOk(rpc.id, { contents: [item] });
  }

  return rpcError(rpc.id, -32601, `Không hỗ trợ phương thức "${rpc.method}".`);
}

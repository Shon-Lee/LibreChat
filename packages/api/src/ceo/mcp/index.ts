import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CEO_SKILL_MODES,
  computePlanMetrics,
  formatCeoContextToon,
  computeDepartmentRollups,
} from 'librechat-data-provider';
import type { CeoActiveSkill, CeoMcpManifest } from 'librechat-data-provider';
import type { CeoMethods } from '@librechat/data-schemas';
import {
  CEO_IRON_LAWS,
  CEO_SKILL_CATALOG,
  GRILL_BRANCH_LABELS,
  routeConsultingSkill,
} from '../skills';
import { CEO_MATH_ENGINES, formatMathToon, runCeoMathEngine, detectHardCounters } from '../math';

export const CEO_MCP_SERVER_NAME = 'ceo-os-advisor-mcp';
export const CEO_MCP_SERVER_VERSION = '12.0.0';

const BOOKS_29_SUMMARY = [
  '# KHO 29 SÁCH QUẢN TRỊ THỰC CHIẾN (LAZY RESOURCE — 0 TOKEN KHỞI ĐỘNG)',
  '1. Scaling Up (Harnish) · 2. Simple Numbers (Crabtree) · 3. The Goal TOC (Goldratt) · 4. 80/20 (Koch)',
  '5. Built to Sell (Warrillow: +35% phụ phí đồ thửa, gói mồi trả trước 100%)',
  '6. Never Split the Difference (Voss: 4 nấc Ackerman chốt số lẻ, câu hỏi hướng chữ Không)',
  '7. TDABC Whale Curve (Kaplan: giờ đổi mẫu 1.5x + phí giam nợ 18%/năm)',
  '8. How Big Things Get Done (Flyvbjerg: dự phòng P80 + chia khối Lego)',
  '9. How to Measure Anything (Hubbard: 5 mẫu = 93,75% CI + thưởng Weitzman)',
  '10. Flawless Consulting (Block: gỡ vâng dạ giả tạo + im lặng 4 giây)',
  '11..29. Culture Map, Thinking Fast & Slow, Antifragile Barbell 85/15, Blue Ocean, Toyota SMED, Traction EOS, Corporate Turnaround 100 Days, Cracking Sales Management Code (Activity->Objective->Result), Minto Pyramid SCQA, McKinsey Valuation ROIC, Future Ready SPC.',
].join('\n');

export function getCeoMcpManifest(): CeoMcpManifest {
  return {
    serverName: CEO_MCP_SERVER_NAME,
    version: CEO_MCP_SERVER_VERSION,
    protocol: 'Tính toán nội bộ trên máy',
    tokenSavingsPct: 82,
    ironLaws: CEO_IRON_LAWS,
    tools: [
      {
        name: 'ceo_skill_router',
        label: 'Chọn đúng chủ đề cần hỏi',
        description:
          'Tự nhận diện câu hỏi của anh/chị (tiền mặt, đơn hàng, mua sắm lớn, nhắc nợ, tính thưởng) để trả lời gọn và sát việc nhất.',
        deferLoading: true,
      },
      {
        name: 'ceo_math_engine',
        label: 'Bộ công thức tính tiền mặt & chi phí',
        description:
          'Tính trực tiếp số ngày tiền mặt đủ chi, lãi thực thu theo nhóm đơn hàng, 4 bước thương lượng giá, bảng chia thưởng và tiền dự phòng phát sinh.',
        deferLoading: true,
      },
      {
        name: 'ceo_grill_step',
        label: 'Hỏi kỹ 4 câu trước khi chi lớn',
        description:
          'Đi lần lượt từng câu hỏi kiểm tra rủi ro, tổng hợp đề xuất và gợi ý cách làm thử 2 tuần tốn ít tiền nhất.',
        deferLoading: true,
      },
      {
        name: 'ceo_company_toon',
        label: 'Đọc số liệu doanh nghiệp & tệp tải lên',
        description:
          'Đọc số liệu công ty, kế hoạch 5 mảng, khối lượng việc và các tệp Excel/PDF anh/chị đã gửi để không hỏi lại số đã có.',
        deferLoading: true,
      },
    ],
    resources: [
      { uri: 'ceo://skills/catalog', name: 'Danh sách 7 chủ đề tư vấn thực tế', tokensApprox: 140 },
      ...Object.values(CEO_SKILL_CATALOG).map((entry) => ({
        uri: `ceo://skills/${entry.slug}`,
        name: entry.label,
        tokensApprox: entry.tokensApprox,
      })),
      {
        uri: 'ceo://rules/hard-gates',
        name: '4 nguyên tắc giữ an toàn tiền mặt',
        tokensApprox: 260,
      },
      {
        uri: 'ceo://books/29-classics',
        name: 'Tài liệu tham chiếu quản trị doanh nghiệp',
        tokensApprox: 220,
      },
    ],
  };
}

export interface CeoMcpServerOptions {
  db?: CeoMethods;
  defaultUserId?: string;
}

/**
 * Creates a real `@modelcontextprotocol/sdk` `McpServer` exposing CEO OS's 2-tier lazy skills,
 * deterministic `ceo-math` engines, `/grill-me` branch controller, and TOON company context.
 */
export function createCeoMcpServer(options: CeoMcpServerOptions = {}): McpServer {
  const server = new McpServer({
    name: CEO_MCP_SERVER_NAME,
    version: CEO_MCP_SERVER_VERSION,
  });

  // 1. Lazy MCP Resources (0 startup prompt bloat)
  server.resource('skills-catalog', 'ceo://skills/catalog', async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: 'text/plain',
        text: Object.values(CEO_SKILL_CATALOG)
          .map((s) => `${s.slug}|${s.shortLabel}|${s.whenToUse}`)
          .join('\n'),
      },
    ],
  }));

  for (const entry of Object.values(CEO_SKILL_CATALOG)) {
    server.resource(`skill-${entry.slug}`, `ceo://skills/${entry.slug}`, async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text: `# ${entry.label}\nKhi dùng: ${entry.whenToUse}\n\n${entry.playbook}`,
        },
      ],
    }));
  }

  server.resource('hard-gates', 'ceo://rules/hard-gates', async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: 'text/markdown',
        text: CEO_IRON_LAWS.map((l) => `- **${l.title}**: ${l.rule}`).join('\n'),
      },
    ],
  }));

  server.resource('books-29', 'ceo://books/29-classics', async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: 'text/markdown',
        text: BOOKS_29_SUMMARY,
      },
    ],
  }));

  // 2. Token-Lean MCP Tools
  server.tool(
    'ceo_skill_router',
    'Route an executive question to the single matching CEO-Kit playbook (~380 tokens) and detect SME rationalizations.',
    {
      query: z.string().min(1).max(4000),
      mode: z.enum(CEO_SKILL_MODES).optional(),
    },
    async ({ query, mode }) => {
      const decision = routeConsultingSkill({ text: query, explicitMode: mode });
      const entry = decision.matchedSkill ? CEO_SKILL_CATALOG[decision.matchedSkill] : null;
      const hardCounters = detectHardCounters(query);
      const lines = [
        `#ROUTE:skill=${decision.matchedSkill ?? 'standard_plan'}|reason=${decision.reason}|grillBranch=${decision.grillBranch ?? 0}`,
        ...(hardCounters.length
          ? hardCounters.map((h) => `#CHAN_NGUY_BIEN:${h.id}|${h.counterRule}`)
          : []),
        ...(entry ? [entry.playbook] : []),
      ];
      return {
        content: [{ type: 'text' as const, text: lines.join('\n') }],
      };
    },
  );

  server.tool(
    'ceo_math_engine',
    'Execute deterministic CEO-Kit v12 financial/operations/game-theory math (zero LLM arithmetic).',
    {
      engine: z.enum(CEO_MATH_ENGINES),
      params: z.record(z.string(), z.unknown()).optional(),
    },
    async ({ engine, params }) => {
      const output = runCeoMathEngine(engine, params ?? {});
      const toon = formatMathToon(engine, output);
      return {
        content: [
          {
            type: 'text' as const,
            text: `${toon}\n${JSON.stringify(output)}`,
          },
        ],
      };
    },
  );

  server.tool(
    'ceo_grill_step',
    'Advance one branch of the 4-branch /grill-me Socratic stress-test Decision Tree.',
    {
      topic: z.string().min(1).max(300),
      branch: z.number().int().min(1).max(5),
      answers: z.array(z.string()).max(4).optional(),
    },
    async ({ topic, branch, answers }) => {
      const b = branch as 1 | 2 | 3 | 4 | 5;
      const focus =
        b <= 4
          ? `Nhánh ${b}/4 (${GRILL_BRANCH_LABELS[b - 1]})`
          : 'Bước 5/5: Khóa Bản Chốt Phán Quyết + 3 Rào trước Nếu–Thì';
      const text = [
        `#GRILL_STEP:branch=${b}|focus=${focus}|topic=${topic}`,
        ...(answers?.length ? [`#DA_TRA_LOI:${answers.join(' | ')}`] : []),
        CEO_SKILL_CATALOG['grill-me'].playbook,
      ].join('\n');
      return {
        content: [{ type: 'text' as const, text }],
      };
    },
  );

  server.tool(
    'ceo_company_toon',
    'Read CEO OS company profile, 5-department plan rollups and uploaded file numbers in compact TOON format.',
    {
      companyId: z.string().regex(/^[a-f0-9]{24}$/i),
      userId: z.string().optional(),
    },
    async ({ companyId, userId }) => {
      const uid = userId ?? options.defaultUserId;
      if (!options.db || !uid) {
        return {
          content: [{ type: 'text' as const, text: '#ERROR:DB_OR_USER_UNAVAILABLE' }],
          isError: true,
        };
      }
      const scope = { userId: uid, companyId };
      const company = await options.db.getCeoCompany(scope);
      if (!company) {
        return {
          content: [{ type: 'text' as const, text: '#ERROR:CEO_NOT_FOUND' }],
          isError: true,
        };
      }
      const [planState, weekly, files] = await Promise.all([
        options.db.getCeoPlanState(scope),
        options.db.getLatestCeoWeekly(scope),
        options.db.listCeoFiles(scope),
      ]);
      const active = planState.pendingPlan ?? planState.plan;
      const toon = formatCeoContextToon({
        today: new Date().toISOString().slice(0, 10),
        company,
        plan: active ? { status: active.status, content: active.content } : null,
        lockedPlanExists: planState.plan?.status === 'locked',
        files: files.slice(0, 5),
      });
      if (!active) {
        return { content: [{ type: 'text' as const, text: toon }] };
      }
      const metrics = computePlanMetrics(active.content, company, weekly?.content);
      const rollups = computeDepartmentRollups(active.content, metrics, weekly?.content);
      const compact = [
        toon,
        `#TONG_HOP:chiThang=${metrics.monthlyBurn}|thangDuTien=${metrics.runwayMonths ?? 'null'}|tietKiem=${metrics.moneySavedPerMonth}`,
        `#5_PHONG:${rollups.map((r) => `${r.key}:${r.budget}`).join('|')}`,
      ].join('\n');
      return { content: [{ type: 'text' as const, text: compact }] };
    },
  );

  return server;
}

export async function startCeoMcpStdioServer(
  options: CeoMcpServerOptions = {},
): Promise<McpServer> {
  const server = createCeoMcpServer(options);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  return server;
}

export function getSkillBadgeLabel(skill: CeoActiveSkill): string {
  return CEO_SKILL_CATALOG[skill].shortLabel;
}

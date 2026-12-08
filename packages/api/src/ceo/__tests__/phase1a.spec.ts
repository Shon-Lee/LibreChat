import path from 'node:path';
import {
  ceoVisualBlockSchema,
  ceoPlanDraftSchema,
  ceoOperationalFlowSchema,
  ceoRedLineSchema,
  ceoStageBetSchema,
  ceoDutyConflictSchema,
  ceoIncentiveHazardSchema,
  CEO_INDUSTRIES,
  CEO_FUNCTIONS,
} from 'librechat-data-provider';
import type { CeoActiveSkill } from 'librechat-data-provider';
import { loadDeploymentSkillsFromDirectory } from '../../skills/deployment';
import { ceoTestCompany, ceoTestInput } from '../fixtures.helper';
import { loadCeoSkills, CEO_SKILL_SLUGS, clearCeoSkillCache } from '../skills/loader';
import { resolveCeoProvider, ceoAdvisorMode, createCeoAdvisor } from '../advisor';
import { buildOperationalModel } from '../advisor/model';
import { buildVisualBlocks } from '../advisor/visual';
import { buildPlanDraft } from '../advisor/templates';
import { CEO_DOMAIN_KEYS, getDomainProfile } from '../advisor/domain';
import { DOMAIN_FLOW_SEEDS } from '../advisor/flowseeds';
import { createLlmAdvisor } from '../advisor/llm';

const skillDir = path.resolve(__dirname, '../../../../../skill');
const JARGON = /SBSC|APQC|COSO|RAROC|RCSA|TOWS|\bKRI\b|\bKCI\b|Dựa W\d|Dựa S\d/;

describe('distilled SKILL.md packages', () => {
  it('loads all seven through the deployment skill loader', async () => {
    const registry = await loadDeploymentSkillsFromDirectory(skillDir);
    const names = registry.list().map((skill) => skill.name);
    for (const slug of CEO_SKILL_SLUGS) {
      expect(names).toContain(slug);
    }
  });

  it('reads body and the industry backbones reference through the CEO loader', () => {
    clearCeoSkillCache();
    const loader = loadCeoSkills(skillDir);
    expect(loader.all()).toHaveLength(CEO_SKILL_SLUGS.length);
    const soi = loader.get('soi-luong-va-chot-chan');
    expect(soi?.body.length).toBeGreaterThan(200);
    expect(Object.keys(soi?.references ?? {})).toContain('industry-backbones.md');
    expect(loader.select({ mode: 'triage-cash' })?.name).toBe('dinh-gia-don-va-thu-no');
    expect(loader.select({ text: 'ghi lại sự cố suýt mất tiền' })?.name).toBe(
      'ghi-su-co-va-vong-phan-hoi',
    );
    expect(loader.promptFor({ mode: 'diagnose' })).toContain('soi-luong-va-chot-chan');
  });

  it('never prints jargon to the owner', () => {
    const loader = loadCeoSkills(skillDir);
    for (const pkg of loader.all()) {
      const shown = `${pkg.description}\n${pkg.body}`
        .split(/\r?\n/)
        .filter((line) => !/không bao giờ|không in ra|cấm in/i.test(line))
        .join('\n');
      expect(shown).not.toMatch(JARGON);
    }
  });
});

describe('operational model per domain', () => {
  const company = ceoTestCompany();
  const owner = () => 'giam_doc';

  it.each(CEO_DOMAIN_KEYS)('%s validates against the shared schemas', (domain) => {
    const model = buildOperationalModel({
      domain,
      company,
      rev0: 18.2e9,
      revT: 21e9,
      owner,
      targetIds: {
        sales: ['sales-1'],
        ops: ['ops-1'],
        finance: ['finance-1'],
        people: ['people-1'],
      },
    });
    expect(model.flows).toHaveLength(4);
    model.flows.forEach((flow) => ceoOperationalFlowSchema.parse(flow));
    model.redLines.forEach((line) => ceoRedLineSchema.parse(line));
    model.strategicBets.forEach((bet) => ceoStageBetSchema.parse(bet));
    model.dutyConflicts.forEach((item) => ceoDutyConflictSchema.parse(item));
    model.incentiveHazards.forEach((item) => ceoIncentiveHazardSchema.parse(item));
    expect(model.flows[0].linkedTargetIds).toContain('sales-1');
    const text = JSON.stringify(model);
    expect(text).not.toMatch(JARGON);
    for (const flow of model.flows) {
      const gap = flow.gaps[0];
      expect(flow.steps[gap.stepOrder - 1].status).toBe('bad');
      expect(flow.patches.map((p) => p.speed).sort()).toEqual(['this_week', 'this_year']);
      expect(flow.patches.find((p) => p.speed === 'this_week')?.habitWeeksRequired).toBe(4);
    }
  });

  it('marks the cash floor from real cash and fixed cost, and skips it without them', () => {
    const real = buildOperationalModel({
      domain: 'logistics',
      company: { cashOnHand: 1e9, monthlyFixedCost: 600e6 },
      rev0: 10e9,
      revT: 12e9,
      owner,
    });
    const line = real.redLines.find((item) => item.id === 'cash-floor');
    expect(line).toMatchObject({ current: 1.7, status: 'breached' });
    const blank = buildOperationalModel({
      domain: 'logistics',
      company: { cashOnHand: 0, monthlyFixedCost: 0 },
      rev0: 10e9,
      revT: 12e9,
      owner,
    });
    expect(blank.redLines.find((item) => item.id === 'cash-floor')).toBeUndefined();
  });

  it('caps a first-stage bet at 30% of cash on hand', () => {
    const model = buildOperationalModel({
      domain: 'retail_fnb',
      company: { cashOnHand: 100e6, monthlyFixedCost: 50e6 },
      rev0: 50e9,
      revT: 55e9,
      owner,
    });
    expect(model.strategicBets[0].stage1CapVnd).toBeLessThanOrEqual(30e6);
  });

  it('every domain seed names four flows with a gap inside its steps', () => {
    for (const key of CEO_DOMAIN_KEYS) {
      for (const flow of DOMAIN_FLOW_SEEDS[key].flows) {
        expect(flow.gap.step).toBeLessThanOrEqual(flow.steps.length);
      }
    }
  });
});

describe('plan draft carries the operational model', () => {
  it.each([...CEO_INDUSTRIES])(
    '%s plan validates, has warnings and no empty headcount target',
    (industry) => {
      const company = ceoTestCompany(industry);
      const draft = buildPlanDraft(company, {
        year: 2027,
        revenueBase: 18.2e9,
        revenueSource: 'owner',
      });
      ceoPlanDraftSchema.parse(draft);
      expect(draft.flows?.length).toBe(4);
      expect(draft.redLines?.length).toBeGreaterThan(0);
      expect(draft.strategicBets?.length).toBeGreaterThan(0);
      for (const fn of draft.functions) {
        const lead = fn.targets[0];
        expect(lead.earlyWarning).toBeDefined();
        expect(draft.flows?.map((flow) => flow.slug)).toContain(lead.blockingFlowSlug);
      }
      const people = draft.functions.find((fn) => fn.key === 'people');
      for (const target of people?.targets ?? []) {
        expect(target.from === target.to && target.from != null).toBe(false);
      }
      expect(JSON.stringify(draft)).not.toMatch(JARGON);
      expect(CEO_FUNCTIONS.every((key) => draft.functions.some((fn) => fn.key === key))).toBe(true);
    },
  );
});

describe('visual blocks', () => {
  const domain = getDomainProfile('logistics');
  const skills: CeoActiveSkill[] = [
    'triage-cash',
    'whale-curve',
    'options-gate',
    'capex-gate',
    'diagnose',
    'sbsc-map',
    'negotiate',
    'org-bonus',
  ];

  it.each(skills)('%s yields only schema-valid blocks', (skill) => {
    const blocks = buildVisualBlocks({
      skill,
      domain,
      cashVnd: 1.2e9,
      burnVnd: 400e6,
      revenueVnd: 12e9,
    });
    expect(blocks.length).toBeGreaterThan(0);
    blocks.forEach((block) => ceoVisualBlockSchema.parse(block));
  });

  it('draws no money chart without the owner numbers', () => {
    const empty = { domain, cashVnd: null, burnVnd: null, revenueVnd: null };
    expect(buildVisualBlocks({ skill: 'triage-cash', ...empty })).toEqual([]);
    expect(buildVisualBlocks({ skill: 'whale-curve', ...empty })).toEqual([]);
    expect(buildVisualBlocks({ skill: 'options-gate', ...empty })).toEqual([]);
  });

  it('the waterfall ends at cash minus spend plus inflow', () => {
    const [block] = buildVisualBlocks({
      skill: 'triage-cash',
      domain,
      cashVnd: 1e9,
      burnVnd: 300e6,
      revenueVnd: 12e9,
    });
    if (block.type !== 'waterfall_bridge') {
      throw new Error('expected waterfall');
    }
    const total = block.steps[block.steps.length - 1];
    expect(total.kind).toBe('total');
    expect(total.valueVnd).toBe(1e9 - 300e6 + Math.round((12e9 / 12) * 0.82));
  });
});

describe('provider and mode', () => {
  it('prefers Aixing, then CEO_OS_*, then a real OpenAI key, otherwise demo', () => {
    expect(
      resolveCeoProvider({
        AIXING_API_KEY: 'a',
        AIXING_BASE_URL: 'https://a.test/v1',
        CEO_OS_API_KEY: 'c',
        CEO_OS_BASE_URL: 'https://c.test/v1',
      } as NodeJS.ProcessEnv),
    ).toEqual({ baseUrl: 'https://a.test/v1', apiKey: 'a' });
    expect(
      resolveCeoProvider({
        CEO_OS_API_KEY: 'c',
        CEO_OS_BASE_URL: 'https://c.test/v1',
        OPENAI_API_KEY: 'sk-x',
      } as NodeJS.ProcessEnv),
    ).toEqual({ baseUrl: 'https://c.test/v1', apiKey: 'c' });
    expect(resolveCeoProvider({ OPENAI_API_KEY: 'sk-real' } as NodeJS.ProcessEnv)).toEqual({
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-real',
    });
    expect(resolveCeoProvider({ OPENAI_API_KEY: 'user_provided' } as NodeJS.ProcessEnv)).toBeNull();
    expect(resolveCeoProvider({} as NodeJS.ProcessEnv)).toBeNull();
    expect(ceoAdvisorMode({ OPENAI_API_KEY: 'sk-real' } as NodeJS.ProcessEnv)).toBe('ai');
    expect(
      ceoAdvisorMode({ OPENAI_API_KEY: 'sk-real', CEO_OS_ADVISOR: 'demo' } as NodeJS.ProcessEnv),
    ).toBe('demo');
    expect(ceoAdvisorMode({} as NodeJS.ProcessEnv)).toBe('demo');
  });

  it('falls back to the demo advisor when no provider is configured', () => {
    expect(createCeoAdvisor({ env: {} as NodeJS.ProcessEnv, promptPath: 'x' }).mode).toBe('demo');
  });
});

describe('LLM advisor keeps the model insight and charts', () => {
  const llmReply = (content: unknown) =>
    new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  const chart = {
    type: 'action_script_card',
    title: 'Tin nhắn mẫu',
    channel: 'zalo',
    body: 'Chào anh, em xin nhắc khoản còn thiếu.',
  };

  async function run(
    content: unknown,
    extra: Partial<Parameters<typeof createLlmAdvisor>[0]> = {},
  ) {
    const bodies: { messages: { role: string; content: string }[] }[] = [];
    const fetchFake = (async (_url: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return llmReply(content);
    }) as unknown as typeof fetch;
    const advisor = createLlmAdvisor({
      baseUrl: 'https://llm.example.test/v1',
      apiKey: 'k',
      model: 'm',
      systemPrompt: 'Luật quân sư',
      fetch: fetchFake,
      ...extra,
    });
    const turn = await advisor.reply(
      ceoTestInput('Soạn tin Zalo nhắc nợ 300 triệu', {
        company: ceoTestCompany('manufacturing', {
          revenueLastYear: 12e9,
          cashOnHand: 1e9,
          monthlyFixedCost: 300e6,
        }),
      }),
    );
    return { turn, bodies };
  }

  it('keeps visualBlocks returned by the model instead of the generated ones', async () => {
    const { turn } = await run({
      text: 'Đây là tin nhắn.',
      action: 'none',
      quickReplies: [],
      visualBlocks: [chart],
    });
    expect(turn.insight?.visualBlocks).toEqual([chart]);
  });

  it('keeps an insight returned by the model untouched', async () => {
    const insight = {
      kind: 'math',
      skill: 'negotiate',
      badge: 'Em tính',
      headline: 'Tiêu đề do mô hình viết',
      visualBlocks: [chart],
    };
    const { turn } = await run({ text: 'Xong.', action: 'none', quickReplies: [], insight });
    expect(turn.insight?.headline).toBe('Tiêu đề do mô hình viết');
    expect(turn.insight?.visualBlocks).toEqual([chart]);
  });

  it('injects the matched SKILL.md and the company knowledge into the system messages', async () => {
    const { bodies } = await run(
      { text: 'Ok.', action: 'none', quickReplies: [] },
      {
        skills: loadCeoSkills(skillDir),
        knowledge: () => '#KHO_TRI_THUC_CHUNG\n[1] (file) bảng.xlsx: nợ khách A 300 triệu',
      },
    );
    const system = bodies[0].messages.filter((m) => m.role === 'system').map((m) => m.content);
    expect(system.some((s) => s.includes('KỸ NĂNG ĐÃ CHƯNG CẤT'))).toBe(true);
    expect(system.some((s) => s.includes('#KHO_TRI_THUC_CHUNG'))).toBe(true);
  });
});

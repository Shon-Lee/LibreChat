import { ceoEaSystemSchema, ceoFlowsPatchSchema, foldVietnamese } from 'librechat-data-provider';
import type { CeoCompany, CeoIndustry, CeoPlanContent } from 'librechat-data-provider';
import { buildCeoEaSystem, ensurePlanEaSystem, eaSystemDocs } from './eaSystem';
import { buildPlanDraft, ceoDefaultRoles } from './templates';
import { applyFlowsPatch } from '../flows';
import { assignPlanIds } from '../content';

const stamp = '2026-12-01T03:00:00.000Z';

function company(industry: CeoIndustry, extra: Partial<CeoCompany> = {}): CeoCompany {
  return {
    id: 'c'.repeat(24),
    createdAt: stamp,
    updatedAt: stamp,
    name: 'Bao Bì Phú An',
    industry,
    region: 'Bình Dương',
    headcount: 46,
    revenueLastYear: 18.2e9,
    cashOnHand: 3.1e9,
    monthlyFixedCost: 620e6,
    description: '',
    roles: ceoDefaultRoles(industry, 46),
    ...extra,
  };
}

function planFor(c: CeoCompany): CeoPlanContent {
  return assignPlanIds(
    buildPlanDraft(c, {
      year: 2027,
      revenueBase: c.revenueLastYear,
      revenueSource: 'owner',
      extraText: '',
    }),
  );
}

const JARGON =
  /\b(TOGAF|ADM|ABB|SBB|ARB|ADR|CAPEX|OPEX|TCO|ROI|SLA|POC|SBSC|APQC|COSO|SOX|ERM|KRI|SWOT|TAM|SAM|SOM|OKR|KPI)\b/i;

const strings = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    value.forEach((item) => strings(item, out));
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach((item) => strings(item, out));
  }
  return out;
};

const industries: Array<[string, CeoCompany]> = [
  ['manufacturing', company('manufacturing')],
  ['retail_fnb', company('retail_fnb')],
  ['services', company('services')],
  ['custom industry', company('services', { customIndustry: 'Vận tải container' })],
];

describe('buildCeoEaSystem', () => {
  it.each(industries)('builds a valid, jargon-free system for %s', (_name, c) => {
    const plan = planFor(c);
    const ea = buildCeoEaSystem(c, plan, stamp);
    expect(ceoEaSystemSchema.safeParse(ea).success).toBe(true);
    expect(ea.capabilities.length).toBeGreaterThanOrEqual(6);
    expect(ea.capabilities.length).toBeLessThanOrEqual(8);
    expect(ea.capabilities.some((cap) => cap.nature === 'differentiating')).toBe(true);
    expect(ea.capabilities.some((cap) => cap.nature === 'commodity')).toBe(true);
    expect(ea.capabilities.every((cap) => cap.currentTools.length > 0)).toBe(true);
    expect(ea.principles.length).toBeGreaterThanOrEqual(5);
    expect(ea.principles.length).toBeLessThanOrEqual(6);
    expect(ea.decisionRecords).toHaveLength(3);
    for (const d of ea.decisionRecords) {
      expect(d.doNothing.annualCostVnd).toBeGreaterThan(0);
      expect(d.optionA.upfrontVnd).toBeLessThan(d.optionB.upfrontVnd * 10);
    }
    expect(ea.roadmapMoves.length).toBeGreaterThanOrEqual(8);
    expect(new Set(ea.roadmapMoves.map((m) => m.lane)).size).toBe(4);
    expect(new Set(ea.roadmapMoves.map((m) => m.horizon)).size).toBe(3);
    const ids = new Set(ea.roadmapMoves.map((m) => m.id));
    for (const move of ea.roadmapMoves) {
      if (move.dependsOnId) {
        expect(ids.has(move.dependsOnId)).toBe(true);
        expect(move.dependencyKind).toBeDefined();
      }
    }
    expect(ea.exceptions).toHaveLength(1);
    expect(ea.exceptions[0].status).toBe('active');
    const text = strings(ea).join('\n');
    expect(text).not.toMatch(JARGON);
    const slugs = new Set((plan.flows ?? []).map((f) => f.slug));
    for (const cap of ea.capabilities) {
      if (cap.linkedFlowSlug) {
        expect(slugs.has(cap.linkedFlowSlug)).toBe(true);
      }
    }
  });

  it('differs across sectors and scales with revenue', () => {
    const names = (c: CeoCompany) =>
      buildCeoEaSystem(c, planFor(c), stamp)
        .decisionRecords.map((d) => d.title)
        .join('|');
    expect(new Set(industries.slice(0, 3).map(([, c]) => names(c))).size).toBe(3);
    const small = company('manufacturing', { revenueLastYear: 5e9 });
    const big = company('manufacturing', { revenueLastYear: 50e9 });
    const loss = (c: CeoCompany) =>
      buildCeoEaSystem(c, planFor(c), stamp).decisionRecords[0].doNothing.annualCostVnd;
    expect(loss(big)).toBeGreaterThan(loss(small));
  });

  it('survives a company with no revenue', () => {
    const c = company('retail_fnb', { revenueLastYear: 0, monthlyFixedCost: 0 });
    expect(ceoEaSystemSchema.safeParse(buildCeoEaSystem(c, planFor(c), stamp)).success).toBe(true);
  });

  it('picks cash safety when runway is short', () => {
    const c = company('manufacturing', { cashOnHand: 400e6 });
    expect(buildCeoEaSystem(c, planFor(c), stamp).optimizationPriority).toBe('cash_safety');
  });

  it('hydrates once and keeps an existing system', () => {
    const c = company('manufacturing');
    const plan = planFor(c);
    const hydrated = ensurePlanEaSystem({ company: c, plan, nowIso: stamp });
    expect(hydrated.eaSystem).toBeDefined();
    expect(ensurePlanEaSystem({ company: c, plan: hydrated }).eaSystem).toBe(hydrated.eaSystem);
  });

  it('indexes principles and decision records for the vault', () => {
    const c = company('services');
    const ea = buildCeoEaSystem(c, planFor(c), stamp);
    const docs = eaSystemDocs(ea);
    expect(docs.map((d) => d.id)).toEqual(
      expect.arrayContaining(['ea:principles', 'ea:capabilities', 'ea:decision:dec1']),
    );
    expect(docs.map((d) => d.text).join('\n')).not.toMatch(JARGON);
  });
});

describe('applyFlowsPatch EA mutations', () => {
  const c = company('manufacturing');
  const base = ensurePlanEaSystem({ company: c, plan: planFor(c), nowIso: stamp });
  const run = (patch: unknown, content: CeoPlanContent = base, now = stamp) => {
    const parsed = ceoFlowsPatchSchema.parse(patch);
    return applyFlowsPatch(content, parsed, now);
  };

  it('selects a decision option and rejects unknown ids', () => {
    const ok = run({ selectDecisionOption: { decisionId: 'dec1', selectedOption: 'B' } });
    expect(ok.ok && ok.value.content.eaSystem?.decisionRecords[0].selectedOption).toBe('B');
    const missing = run({ selectDecisionOption: { decisionId: 'nope', selectedOption: 'A' } });
    expect(missing).toEqual({ ok: false, error: { code: 'CEO_FLOW_PATCH_NOT_FOUND' } });
  });

  it('cycles a roadmap move planned → active → done → planned', () => {
    const seen: string[] = [];
    let content = base;
    for (let i = 0; i < 3; i++) {
      const res = run({ toggleRoadmapMoveId: 'mv1' }, content);
      if (!res.ok) {
        throw new Error('patch failed');
      }
      content = res.value.content;
      seen.push(content.eaSystem?.roadmapMoves[0].status ?? '');
    }
    expect(seen).toEqual(['active', 'done', 'planned']);
    expect(run({ toggleRoadmapMoveId: 'zzz' }).ok).toBe(false);
  });

  const exception = {
    flowSlug: 'don-hang',
    ruleName: 'Nhận đơn khách lớn',
    businessReason: 'Khách đặt gấp',
    compensatingControl: 'Chủ ký tay',
    ownerRole: 'Chủ doanh nghiệp',
  };

  it('adds exceptions with unique ids, expiry and repeat count', () => {
    const first = run({ addException: { ...exception, expiresDays: 10 } });
    if (!first.ok) {
      throw new Error('patch failed');
    }
    const added = first.value.content.eaSystem?.exceptions ?? [];
    expect(added.map((e) => e.id)).toEqual(['exc1', 'exc2']);
    expect(added[1].repeatCount).toBe(1);
    expect(added[1].exposureVnd).toBe(0);
    expect(added[1].expiresAt).toBe(new Date(Date.parse(stamp) + 10 * 86_400_000).toISOString());
    const second = run(
      { addException: { ...exception, ruleName: 'NHẬN ĐƠN KHÁCH LỚN' } },
      first.value.content,
    );
    if (!second.ok) {
      throw new Error('patch failed');
    }
    const last = second.value.content.eaSystem?.exceptions[2];
    expect(last?.id).toBe('exc3');
    expect(last?.repeatCount).toBe(2);
    expect(last?.expiresAt).toBe(new Date(Date.parse(stamp) + 30 * 86_400_000).toISOString());
    expect(foldVietnamese(last?.ruleName ?? '')).toBe('NHAN DON KHACH LON'.toLowerCase());
  });

  it('closes or promotes an exception and notes the paved road', () => {
    const closed = run({ resolveException: { exceptionId: 'exc1', status: 'closed' } });
    expect(closed.ok && closed.value.content.eaSystem?.exceptions[0].status).toBe('closed');
    const promoted = run({ resolveException: { exceptionId: 'exc1', status: 'promoted' } });
    if (!promoted.ok) {
      throw new Error('patch failed');
    }
    const ea = promoted.value.content.eaSystem;
    expect(ea?.exceptions[0].status).toBe('promoted');
    expect(ea?.principles[ea.principles.length - 1].id).toBe('from-exc1');
    expect(ceoEaSystemSchema.safeParse(ea).success).toBe(true);
    const again = run(
      { resolveException: { exceptionId: 'exc1', status: 'promoted' } },
      promoted.value.content,
    );
    expect(again.ok && again.value.content.eaSystem?.principles).toHaveLength(
      ea?.principles.length ?? 0,
    );
    expect(run({ resolveException: { exceptionId: 'x', status: 'closed' } }).ok).toBe(false);
  });

  it('marks overdue active exceptions as expired', () => {
    const later = new Date(Date.parse(stamp) + 60 * 86_400_000).toISOString();
    const res = run({ addException: exception }, base, later);
    expect(res.ok && res.value.content.eaSystem?.exceptions[0].status).toBe('expired');
  });

  it('refuses EA patches on a plan without a system', () => {
    const bare = planFor(c);
    expect(run({ toggleRoadmapMoveId: 'mv1' }, bare).ok).toBe(false);
  });
});

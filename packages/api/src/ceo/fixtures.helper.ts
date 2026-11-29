import type { CeoCompany, CeoIndustry, CeoPlanDoc } from 'librechat-data-provider';
import type { AdvisorInput } from './advisor/types';
import { ceoDefaultRoles, buildPlanDraft } from './advisor/templates';
import { assignPlanIds, planTitle } from './content';

export const CEO_TEST_NOW = new Date('2026-11-30T03:00:00.000Z');

/** The seeded demo company (Bao Bì Phú An) or a same-shaped company in another industry. */
export function ceoTestCompany(
  industry: CeoIndustry = 'manufacturing',
  overrides: Partial<CeoCompany> = {},
): CeoCompany {
  return {
    id: 'c'.repeat(24),
    name: 'Bao Bì Phú An',
    industry,
    region: 'Bình Dương',
    headcount: 46,
    revenueLastYear: 18.2e9,
    cashOnHand: 3.1e9,
    monthlyFixedCost: 620e6,
    description: 'Xưởng thùng carton.',
    roles: ceoDefaultRoles(industry, 46),
    createdAt: CEO_TEST_NOW.toISOString(),
    updatedAt: CEO_TEST_NOW.toISOString(),
    ...overrides,
  };
}

export function ceoTestPlanDoc(
  company: CeoCompany,
  status: CeoPlanDoc['status'] = 'locked',
  year = 2027,
): CeoPlanDoc {
  return {
    id: 'd'.repeat(24),
    companyId: company.id,
    kind: 'annual_plan',
    title: planTitle(year),
    status,
    version: 1,
    seriesId: 'd'.repeat(24),
    content: assignPlanIds(
      buildPlanDraft(company, {
        year,
        revenueBase: company.revenueLastYear,
        revenueSource: 'owner',
      }),
    ),
    sourceFileIds: [],
    mode: 'demo',
    ...(status === 'locked' ? { lockedAt: CEO_TEST_NOW.toISOString() } : {}),
    createdAt: CEO_TEST_NOW.toISOString(),
    updatedAt: CEO_TEST_NOW.toISOString(),
  };
}

export function ceoTestInput(text: string, overrides: Partial<AdvisorInput> = {}): AdvisorInput {
  return {
    company: ceoTestCompany(),
    history: [],
    text,
    files: [],
    plan: null,
    pendingPlan: null,
    now: CEO_TEST_NOW,
    ...overrides,
  };
}

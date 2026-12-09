import * as aop from '../index';

const input = (company: aop.CompanyT) => ({
  company,
  scenarioId: 'base' as const,
  activeArtifactId: 'sheet-7' as aop.ArtifactId,
  artifacts: { ...aop.makeDefaultArtifactsMap(), 'sheet-7': { status: 'questioning' as const } },
  studioTurns: [],
  showGoalSeekCard: false,
});

describe('Bật thử rủi ro nặng nhất', () => {
  const companies: Array<[string, aop.CompanyT]> = [
    ['phu-an', aop.buildPreset('phu-an')],
    ...(Object.keys(aop.SECTORS) as aop.SectorId[]).map(
      (id): [string, aop.CompanyT] => [
        id,
        aop.genericStarter(aop.SECTORS[id].archetype, { sector: id, name: 'Cong ty thu', revenueTy: 12, headcount: 15 }),
      ],
    ),
  ];

  it.each(companies)('%s: the chip turns on the risk with the biggest profit hit, the same one the advice names', (_n, company) => {
    const impacts = aop.riskImpacts(company).filter((x) => x.kind === 'risk');
    const worst = impacts.reduce((a, b) => (b.netImpact < a.netImpact ? b : a));
    expect(aop.worstRiskId(company)).toBe(worst.id);

    const applied = aop.applyArtifactPromptCodeToState(input(company), 'sheet-7', 'risk0:on', 'x');
    const on = applied.company.riskOpps.filter((r) => r.on).map((r) => r.id);
    expect(on).toEqual([worst.id]);
    // the change the owner sees is the same hit the advice quoted
    const before = aop.evaluateCompany(company).get('pl.net');
    const after = aop.evaluateCompany(applied.company).get('pl.net');
    expect(after - before).toBeCloseTo(worst.netImpact, 0);

    const off = aop.applyArtifactPromptCodeToState(input(applied.company), 'sheet-7', 'risk0:off', 'x');
    expect(off.company.riskOpps.some((r) => r.on)).toBe(false);
  });

  it('labels the chip as the worst risk, not number 1', () => {
    const prompt = aop.getArtifactBuildPrompt('sheet-7', aop.buildPreset('phu-an'));
    const labels = JSON.stringify(prompt ?? '');
    expect(labels).not.toContain('rủi ro số 1');
  });
});

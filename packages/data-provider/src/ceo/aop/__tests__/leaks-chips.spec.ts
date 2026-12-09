import * as aop from '../index';

describe('Rò rỉ lợi nhuận: collection-day chips name the baseline they compare with', () => {
  const phuan = aop.buildPreset('phu-an');
  const chips = aop.getArtifactBuildPrompt('leaks', phuan).chips;
  const input = {
    company: phuan,
    scenarioId: 'base' as const,
    activeArtifactId: 'leaks' as aop.ArtifactId,
    artifacts: { ...aop.makeDefaultArtifactsMap(), leaks: { status: 'questioning' as const } },
    studioTurns: [],
    showGoalSeekCard: false,
  };
  const endCash = (c: aop.CompanyT) => aop.evaluateCompany(c).get('cash.end');

  it('keeps plan, midpoint and current days, each with what it means against the plan in use', () => {
    const plan = phuan.assumptions.find((a) => a.id === 'dso_days')!.value;
    const current = phuan.assumptions.find((a) => a.id === 'dso_days_current')!.value;
    expect(plan).toBeLessThan(current);
    const byCode = (code: string) => chips.find((c) => c.code === code)!;
    expect(byCode(`dso:${plan}`).label).toContain('kế hoạch đang dùng');
    expect(byCode(`dso:${Math.round((plan + current) / 2)}`).label).toContain('ít tiền hơn kế hoạch');
    expect(byCode(`dso:${current}`).label).toContain('không rút');
  });

  it('a slower target than the plan in use lowers year-end cash, as the label says', () => {
    const plan = phuan.assumptions.find((a) => a.id === 'dso_days')!.value;
    const current = phuan.assumptions.find((a) => a.id === 'dso_days_current')!.value;
    const mid = Math.round((plan + current) / 2);
    const applied = aop.applyArtifactPromptCodeToState(input, 'leaks', `dso:${mid}`, 'x');
    expect(endCash(applied.company)).toBeLessThan(endCash(phuan));
  });
});

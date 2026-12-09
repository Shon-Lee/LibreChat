import { aop } from 'librechat-data-provider';
import type { DocContext } from '../intake/docGuide';
import {
  OWNER_SOURCE,
  RANGE_SOURCE_PREFIX,
  changedOrPickedThresholds,
  guessedMoneyFacts,
  isStaleTurn,
  planBasis,
  rangeOf,
  stampTurns,
  thresholdOrigin,
  thresholdSummary,
  thresholdVerdict,
  withOwnerThresholds,
} from '../aop/evidence';
import { formatFactDisplay, sourceLabel } from '../intake/parts';
import { adviseDoc } from '../intake/docGuide';

type Facts = Record<aop.FactKey, aop.FactEntry>;

const VALUES: Record<aop.FactKey, number | string> = {
  name: 'Công ty Thử',
  revenue: 40,
  grossMargin: 22,
  fixedCost: 0.8,
  cash: 6,
  wc: 9,
  staff: 60,
  volume: 3,
};

function factsWith(source: string, overrides: Partial<Record<aop.FactKey, string>> = {}): Facts {
  const facts = aop.makeEmptyFacts('Công nợ khách chưa thu', 'triệu thùng');
  for (const key of aop.QUESTION_ORDER) {
    facts[key] = { ...facts[key], value: VALUES[key], source: overrides[key] ?? source };
  }
  return facts;
}

function ctxWith(facts: Facts, ownerThresholdIds?: string[]): DocContext {
  const company = aop.buildPreset('phu-an');
  return {
    company,
    result: aop.evaluateCompany(company),
    adapter: aop.getAdapter(company.archetype),
    scenarioId: 'base',
    impacts: aop.riskImpacts(company),
    facts,
    ownerThresholdIds,
  };
}

describe('estimated inputs never read as a verdict', () => {
  it('gives no An toàn or Cảnh báo while any money fact is estimated', () => {
    const guessed = factsWith(OWNER_SOURCE, { revenue: aop.INDUSTRY_ESTIMATE_SOURCE });
    expect(guessedMoneyFacts(guessed)).toEqual(['revenue']);
    expect(thresholdVerdict(true, guessed)).toBe('unsure');
    expect(thresholdVerdict(false, guessed)).toBe('unsure');

    const given = factsWith(OWNER_SOURCE);
    expect(thresholdVerdict(true, given)).toBe('ok');
    expect(thresholdVerdict(false, given)).toBe('breach');
  });

  it('never says 5/5 ngưỡng an toàn on estimated inputs', () => {
    const company = aop.buildPreset('phu-an');
    const guessed = factsWith('Mô phỏng từ website');
    expect(thresholdSummary(company.thresholds, 0, guessed)).toBe(
      `${company.thresholds.length} ngưỡng: chưa đủ số để kết luận`,
    );
    expect(thresholdSummary(company.thresholds, 0, factsWith(OWNER_SOURCE))).toBe(
      `${company.thresholds.length}/${company.thresholds.length} ngưỡng an toàn`,
    );
  });

  it('does not treat the sample company before any intake as estimated', () => {
    expect(guessedMoneyFacts(aop.makeEmptyFacts('x', 'y'))).toEqual([]);
    expect(guessedMoneyFacts(factsWith('Từ biểu mẫu 8 số'))).toEqual([]);
  });

  it('the Hôm nay advice withholds the verdict and the cash document marks annual profit as ước', () => {
    const today = adviseDoc('today', ctxWith(factsWith(aop.INDUSTRY_ESTIMATE_SOURCE))).notes.join(
      ' ',
    );
    expect(today).toContain('Chưa đủ số để kết luận');
    expect(today).not.toMatch(/\d+\/\d+ ngưỡng an toàn/);
    const cash = adviseDoc('sheet-6', ctxWith(factsWith(aop.INDUSTRY_ESTIMATE_SOURCE)));
    expect(cash.notes.join(' ')).toMatch(/lãi ròng cả năm ước .*đang là số ước/);
  });
});

describe('whose threshold it is', () => {
  it('is the industry suggestion until the owner sets or picks it', () => {
    expect(thresholdOrigin({}, 't1')).toBe('industry');
    const owned = withOwnerThresholds(undefined, ['t1']);
    expect(thresholdOrigin({ ownerThresholdIds: owned }, 't1')).toBe('owner');
    expect(thresholdOrigin({ ownerThresholdIds: owned }, 't2')).toBe('industry');
    expect(withOwnerThresholds(owned, ['t1', 't3'])).toEqual(['t1', 't3']);
  });

  it('counts the cash chip as the owner choosing the cash threshold, even at the suggested limit', () => {
    const { thresholds } = aop.buildPreset('phu-an');
    expect(changedOrPickedThresholds('thr_cash:3', thresholds, thresholds)).toEqual(['t1']);
    expect(changedOrPickedThresholds('other', thresholds, thresholds)).toEqual([]);
  });

  it('the advice says gợi ý theo ngành, and anh/chị đặt only after the owner set it', () => {
    const facts = factsWith(OWNER_SOURCE);
    const below = (ids?: string[]) => {
      const ctx = ctxWith(facts, ids);
      const t1 = ctx.company.thresholds.find((t) => t.id === 't1');
      if (!t1) {
        throw new Error('preset has no cash threshold');
      }
      const company = {
        ...ctx.company,
        thresholds: ctx.company.thresholds.map((t) => (t.id === 't1' ? { ...t, limit: 99 } : t)),
      };
      return adviseDoc('sheet-6', { ...ctx, company }).notes.join(' ');
    };
    expect(below()).toContain('gợi ý theo ngành');
    expect(below()).not.toContain('anh/chị đặt');
    expect(below(['t1'])).toContain('anh/chị đặt');
  });
});

describe('a picked range stays a range', () => {
  it('shows the range with the figure used for now, not an exact number the owner gave', () => {
    const entry: aop.FactEntry = {
      label: 'Doanh thu',
      value: 35,
      unit: 'tỷ',
      source: `${RANGE_SOURCE_PREFIX}Dưới 50 tỷ`,
    };
    expect(rangeOf(entry)).toBe('Dưới 50 tỷ');
    expect(formatFactDisplay('revenue', entry)).toBe('Dưới 50 tỷ, đang tính tạm 35 tỷ');
    expect(sourceLabel(entry.source)).toBe('Anh/chị chọn khoảng');
    expect(sourceLabel(OWNER_SOURCE)).toBe(OWNER_SOURCE);
  });
});

describe('advisor answers given on old numbers', () => {
  it('stamps new answers and flags them once the numbers change', () => {
    const company = aop.buildPreset('phu-an');
    const basis = planBasis(company, 'base');
    const turns = stampTurns(
      [
        { role: 'user', text: 'Còn mấy ngưỡng?' },
        { role: 'advisor', text: 'Đang vượt 4 ngưỡng.' },
      ],
      basis,
    );
    expect(turns[0].basis).toBeUndefined();
    expect(turns[1].basis).toBe(basis);
    expect(isStaleTurn(turns[1], basis)).toBe(false);

    const changed = {
      ...company,
      assumptions: company.assumptions.map((a, i) => (i === 0 ? { ...a, value: a.value + 1 } : a)),
    };
    expect(isStaleTurn(turns[1], planBasis(changed, 'base'))).toBe(true);
    expect(isStaleTurn(turns[1], planBasis(company, 'stretch'))).toBe(true);
    expect(stampTurns(turns, 'other')[1].basis).toBe(basis);
  });
});

import { inferIntakeFromWebsiteHtml, getIntakeQuestionSpec, leavesForAsk, makeEmptyFacts } from './intake';
import { showsSize, websiteScaleHints } from './scale';

const hint = (kind: 'staff' | 'branches' | 'factories' | 'stores' | 'years', value: number, floor = false) => ({
  kind,
  value,
  floor,
  quote: `${value} ${kind}`,
});

describe('what a website shows about size', () => {
  it('turns a listing or a group into the flags the question uses', () => {
    expect(websiteScaleHints({ size: { listed: true } })).toEqual({ listed: true });
    expect(websiteScaleHints({ size: { group: true } })).toEqual({ group: true });
  });

  it('treats stores and branches as premises, and a staff floor as a floor', () => {
    expect(websiteScaleHints({ scaleHints: [hint('stores', 400), hint('branches', 12), hint('factories', 2)] })).toEqual({
      branches: 400,
      factories: 2,
    });
    expect(websiteScaleHints({ scaleHints: [hint('staff', 3000, true)] })).toEqual({ staffFloor: 3000 });
    expect(websiteScaleHints({ scaleHints: [hint('staff', 45)] })).toEqual({ staff: 45 });
  });

  it('shows size for a listing, a group, a stated staff count or any premises, not for years or nothing', () => {
    expect(showsSize(websiteScaleHints({ size: { listed: true } }))).toBe(true);
    expect(showsSize(websiteScaleHints({ size: { group: true } }))).toBe(true);
    expect(showsSize(websiteScaleHints({ scaleHints: [hint('stores', 400)] }))).toBe(true);
    expect(showsSize(websiteScaleHints({ scaleHints: [hint('staff', 45)] }))).toBe(true);
    expect(showsSize(websiteScaleHints({ scaleHints: [hint('years', 20)] }))).toBe(false);
    expect(showsSize(websiteScaleHints(null))).toBe(false);
    expect(showsSize(undefined)).toBe(false);
  });
});

describe('what is left empty to ask when a page shows size', () => {
  const profile = inferIntakeFromWebsiteHtml('hoanhai.vn', '<html><head><title>Tiệm Hoa Nhài</title></head><body><p>Bán hoa.</p></body></html>');
  const facts = () => makeEmptyFacts(profile.profile.wcLabel, profile.profile.unitName);
  const listed = { listed: true };

  it('leaves staff, revenue and every revenue-scaled fact empty, and keeps size-free guesses', () => {
    for (const key of ['staff', 'revenue', 'fixedCost', 'cash', 'wc', 'volume'] as const) {
      expect(leavesForAsk(key, facts(), listed)).toBe(true);
    }
    expect(leavesForAsk('grossMargin', facts(), listed)).toBe(false);
    expect(leavesForAsk('name', facts(), listed)).toBe(false);
  });

  it('estimates as before when the page shows no size', () => {
    for (const key of ['staff', 'revenue', 'fixedCost', 'cash', 'wc', 'volume'] as const) {
      expect(leavesForAsk(key, facts(), {})).toBe(false);
      expect(leavesForAsk(key, facts(), undefined)).toBe(false);
    }
  });

  it('lets the revenue-scaled facts follow a revenue that is stated, but still asks the staff', () => {
    const told = facts();
    told.revenue = { ...told.revenue, value: 35000 };
    expect(leavesForAsk('cash', told, listed)).toBe(false);
    expect(leavesForAsk('staff', told, listed)).toBe(true);
    expect(leavesForAsk('cash', facts(), { ...listed, revenueBillions: 500 })).toBe(false);
  });

  it('offers no industry-estimate chip from a default scale to a company that shows size, and keeps it for a small one', () => {
    const f = facts();
    for (const key of ['revenue', 'fixedCost', 'cash', 'wc', 'volume'] as const) {
      expect(getIntakeQuestionSpec(key, profile.profile, f, listed).chips.some((c) => c.isEstimate)).toBe(false);
      expect(getIntakeQuestionSpec(key, profile.profile, f).chips.some((c) => c.isEstimate)).toBe(true);
    }
  });
});

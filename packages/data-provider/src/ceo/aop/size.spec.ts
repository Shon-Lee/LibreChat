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

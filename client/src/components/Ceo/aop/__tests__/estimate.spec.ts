import { aop } from 'librechat-data-provider';
import { estimateMissingFacts } from '../GraphProvider';

const SHOP = '<html><head><title>Tiệm Hoa Nhài</title></head><body><p>Tiệm Hoa Nhài bán hoa tươi tại quận 3.</p></body></html>';
const read = () => aop.inferIntakeFromWebsiteHtml('hoanhai.vn', SHOP);

const REVENUE_SCALED: aop.FactKey[] = ['fixedCost', 'cash', 'wc', 'volume'];
const entry = (facts: ReturnType<typeof estimateMissingFacts>['facts'], key: aop.FactKey) => facts[key];

describe('estimating the facts a website left missing', () => {
  it('a small shop page is estimated by industry for every missing fact, as before', () => {
    const { profile, facts } = read();
    const out = estimateMissingFacts(profile, facts, [], aop.websiteScaleHints(null));
    for (const key of ['revenue', 'staff', 'grossMargin', ...REVENUE_SCALED] as aop.FactKey[]) {
      expect(typeof entry(out.facts, key).value).toBe('number');
      expect(entry(out.facts, key).source).toBe(aop.INDUSTRY_ESTIMATE_SOURCE);
    }
  });

  it('a listed company with no stated revenue leaves staff, revenue and every revenue-scaled fact empty to be asked', () => {
    const { profile, facts } = read();
    const out = estimateMissingFacts(profile, facts, [], aop.websiteScaleHints({ size: { listed: true } }));
    for (const key of ['revenue', 'staff', ...REVENUE_SCALED] as aop.FactKey[]) {
      expect(entry(out.facts, key).value).toBeNull();
    }
    expect(out.log.map((a) => a.key)).not.toEqual(expect.arrayContaining(['cash']));
    // A guess that does not depend on size stays.
    expect(typeof entry(out.facts, 'grossMargin').value).toBe('number');
  });

  it('a site that states a count of stores is treated the same way', () => {
    const { profile, facts } = read();
    const scale = aop.websiteScaleHints({
      scaleHints: [{ kind: 'stores', value: 400, floor: false, quote: 'hệ thống 400 cửa hàng' }],
    });
    const out = estimateMissingFacts(profile, facts, [], scale);
    for (const key of ['revenue', 'staff', ...REVENUE_SCALED] as aop.FactKey[]) {
      expect(entry(out.facts, key).value).toBeNull();
    }
  });

  it('a stated revenue lets the other guesses scale from it, and they follow it', () => {
    const { profile, facts } = read();
    const scale = aop.websiteScaleHints({ size: { listed: true } });
    const told = { ...facts, revenue: { ...facts.revenue, value: 35000, source: 'Trang nêu' } };
    const out = estimateMissingFacts(profile, told, [], scale);
    expect(out.facts.revenue.value).toBe(35000);
    expect(out.facts.staff.value).toBeNull();
    const cash = out.facts.cash.value as number;
    const fixed = out.facts.fixedCost.value as number;
    expect(cash).toBeGreaterThan(1000);
    expect(fixed).toBeGreaterThan(100);
    const small = estimateMissingFacts(profile, facts, [], aop.websiteScaleHints(null)).facts.cash.value as number;
    expect(cash).toBeGreaterThan(small * 100);
  });

  it('a revenue the owner gave through the hints also lets the guesses scale', () => {
    const { profile, facts } = read();
    const out = estimateMissingFacts(profile, facts, [], { listed: true, revenueBillions: 500 });
    expect(typeof out.facts.cash.value).toBe('number');
  });
});

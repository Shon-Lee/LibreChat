import { aop } from 'librechat-data-provider';
import { RESEARCH_SOURCE, ownerOnlyFacts, researchFacts, scaleHintsOf } from '../apply';

const bridged = (facts: aop.CompanyT['facts']): aop.CompanyT =>
  ({ facts, assumptions: [] }) as unknown as aop.CompanyT;

const sourced: aop.ProvT = {
  status: 'sourced',
  cite: 'C5',
  source: { title: 'Báo cáo thường niên', url: 'https://example.com/a.pdf' },
};

describe('dossier figures into the intake facts', () => {
  it('replaces an estimate with a sourced figure, in the intake unit', () => {
    const facts = aop.makeEmptyFacts();
    facts.revenue = { ...facts.revenue, value: 25, source: 'Ước theo ngành' };
    const next = researchFacts(
      facts,
      bridged([{ key: 'revenue', label: 'Doanh thu', unit: 'dong', value: 120e9, prov: sourced }]),
    );
    expect(next.revenue.value).toBe(120);
    expect(next.revenue.source).toBe(`${RESEARCH_SOURCE}, mục C5`);
    expect(next.revenue.source).not.toMatch(/ước|mô phỏng/i);
  });

  it('never replaces what the owner told, and skips a figure the dossier does not have', () => {
    const facts = aop.makeEmptyFacts();
    facts.revenue = { ...facts.revenue, value: 90, source: 'Anh/chị nhập' };
    const next = researchFacts(
      facts,
      bridged([
        { key: 'revenue', label: 'Doanh thu', unit: 'dong', value: 120e9, prov: sourced },
        {
          key: 'staff',
          label: 'Số nhân sự',
          unit: 'count',
          value: null,
          prov: { status: 'missing' },
        },
      ]),
    );
    expect(next.revenue.value).toBe(90);
    expect(next.staff.value).toBeNull();
  });

  it('rebuilds a research plan from the owner figures only', () => {
    const facts = aop.makeEmptyFacts();
    facts.revenue = { ...facts.revenue, value: 120, source: `${RESEARCH_SOURCE}, mục C5` };
    facts.cash = { ...facts.cash, value: 3, source: 'Ước theo ngành' };
    facts.staff = { ...facts.staff, value: 400, source: 'Anh/chị nhập' };
    const out = ownerOnlyFacts(facts);
    expect(out?.revenue.value).toBeNull();
    expect(out?.cash.value).toBeNull();
    expect(out?.staff.value).toBe(400);
    expect(ownerOnlyFacts(aop.makeEmptyFacts())).toBeNull();
  });

  it('passes known size to the intake question, never an estimate', () => {
    const facts = aop.makeEmptyFacts();
    facts.revenue = { ...facts.revenue, value: 120, source: `${RESEARCH_SOURCE}, mục C5` };
    facts.staff = { ...facts.staff, value: 30, source: 'Ước theo ngành' };
    expect(scaleHintsOf({ scale: { kind: 'listed', factories: 3 } }, facts)).toEqual({
      listed: true,
      factories: 3,
      revenueBillions: 120,
    });
  });

  it('adds what the website showed: a listing, a count of stores, a staff floor; what the plan holds wins', () => {
    const facts = aop.makeEmptyFacts();
    const site = {
      size: { listed: true },
      scaleHints: [
        { kind: 'stores' as const, value: 400, floor: false, quote: 'hệ thống 400 cửa hàng' },
        { kind: 'staff' as const, value: 3000, floor: true, quote: 'hơn 3.000 nhân viên' },
      ],
    };
    expect(scaleHintsOf({ scale: undefined }, facts, site)).toEqual({ listed: true, branches: 400, staffFloor: 3000 });
    expect(scaleHintsOf({ scale: { kind: 'private', branches: 2 } }, facts, site)).toMatchObject({ branches: 2 });
    expect(scaleHintsOf({ scale: undefined }, facts, null)).toEqual({});
  });
});

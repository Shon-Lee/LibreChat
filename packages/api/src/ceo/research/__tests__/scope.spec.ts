import { aop } from 'librechat-data-provider';
import type { NormalizedSection } from '../normalize';
import { ObservedUrls, normalizeSection } from '../normalize';
import { digestItems, synthesisPrompt } from '../prompts';
import { revenueScope, scopeMismatch } from '../scope';
import { groundSynthesis } from '../synth';

const NOW = new Date('2026-12-11T00:00:00Z');
const URL = 'https://example.vn/bao-cao.pdf';
const fig = (label: string, value: number, period: string): aop.DossierFigure => ({ label, value, unit: 'tỷ đồng', period, consolidated: true });
const sourced = (elementId: aop.ElementId, figures: aop.DossierFigure[]): aop.DossierItem => ({ elementId, status: 'sourced', summary: 'Số của báo cáo.', figures, sources: [{ title: 'Nguồn', url: URL }] });

describe('revenue scope on every revenue figure (rule scope)', () => {
  it('reads thuần, gộp and unstated from the label, and ignores gross profit, cost of goods and ratios', () => {
    expect(revenueScope('Doanh thu thuần hợp nhất')).toBe('net');
    expect(revenueScope('Doanh thu gộp kế hoạch 2026')).toBe('gross');
    expect(revenueScope('Tổng doanh thu kế hoạch 2026')).toBe('gross');
    expect(revenueScope('Doanh thu kế hoạch 2026')).toBe('unstated');
    expect(revenueScope('Doanh thu bán hàng và cung cấp dịch vụ')).toBe('unstated');
    expect(revenueScope('Lợi nhuận gộp hợp nhất')).toBeUndefined();
    expect(revenueScope('Giá vốn hàng bán')).toBeUndefined();
    expect(revenueScope('Tỷ lệ lãi gộp trên doanh thu')).toBeUndefined();
  });

  const reply = (id: string, label: string): string => JSON.stringify({ items: [{ elementId: id, status: 'sourced', summary: 'Kế hoạch năm 2026.', figures: [{ label, value: 39057.31, unit: 'tỷ đồng', period: '2026' }], sources: [{ title: 'Nghị quyết', url: URL }] }] });

  it('PNJ C12: a plan labelled only "Doanh thu" is logged as scope and the row says it is not yet comparable', () => {
    const out = normalizeSection(reply('C12', 'Doanh thu kế hoạch 2026'), { allowed: ['C12'], observed: new ObservedUrls([URL]), now: NOW });
    expect(out.rejected).toEqual([{ elementId: 'C12', rule: 'scope' }]);
    expect(out.items[0].summary).toContain('chưa ghi rõ là thuần hay gộp');
    expect(out.items[0].figures).toHaveLength(1);
  });

  it('a labelled plan and a revenue figure outside C5, C6, C12 have no note', () => {
    expect(normalizeSection(reply('C12', 'Doanh thu gộp kế hoạch 2026'), { allowed: ['C12'], observed: new ObservedUrls([URL]), now: NOW }).rejected).toEqual([]);
    expect(normalizeSection(reply('B1', 'Doanh thu ngành 2026'), { allowed: ['B1'], observed: new ObservedUrls([URL]), now: NOW }).rejected).toEqual([]);
  });
});

describe('plan against actual compare like with like', () => {
  const C6 = sourced('C6', [fig('Doanh thu thuần hợp nhất', 35410.59, '2025'), fig('Lợi nhuận gộp hợp nhất', 7683.85, '2025')]);

  it('PNJ: a gross plan of 39.057,31 tỷ against net revenue gets a line that forbids the direct comparison', () => {
    const note = scopeMismatch([C6, sourced('C12', [fig('Doanh thu gộp kế hoạch 2026', 39057.31, '2026')])]);
    expect(note).toContain('kế hoạch ở C12 là gộp');
    expect(note).toContain('thực hiện ở C6 là thuần');
    expect(note).toContain('không so trực tiếp');
  });

  it('same scope on both sides, or one side missing, says nothing', () => {
    expect(scopeMismatch([C6, sourced('C12', [fig('Doanh thu thuần kế hoạch 2026', 39000, '2026')])])).toBeUndefined();
    expect(scopeMismatch([C6])).toBeUndefined();
  });

  it('a plan whose scope is not stated is not comparable either', () => {
    expect(scopeMismatch([C6, sourced('C12', [fig('Doanh thu kế hoạch 2026', 39057.31, '2026')])])).toContain('chưa rõ thuần hay gộp');
  });

  it('the F4 prompt carries the like-with-like rule', () => {
    expect(synthesisPrompt(NOW, 'pnj.com.vn', undefined, 'C6 ...', false, ['F4'])).toContain('Compare like with like');
  });
});

describe('the cost-of-goods stake uses net revenue only', () => {
  const run = (c6: aop.DossierItem) => {
    const f4 = {
      elementId: 'F4',
      status: 'inferred',
      summary: 'Hướng đi.',
      basis: ['C6'],
      kindsConsidered: aop.DIRECTION_KINDS.map((k) => ({ directionKind: k, kept: k === 'streamline', line: k === 'streamline' ? 'Giá vốn 2025 = 35410,59 − 7683,85 = 27726,74 tỷ. Phục vụ mục tiêu số 1: bớt chi phí để giữ biên lãi.' : 'Hồ sơ không có dữ kiện cho loại này.', basis: ['C6'] })),
      entries: (['0', 'A', 'B'] as const).map((o) => ({ kind: 'option', direction: 'Tinh gọn: giá vốn', directionKind: 'streamline', basis: ['C6'], option: o, summary: 'Đổi nhà cung cấp.', scoreAgainstD1: 'Giữ biên lãi.', gains: ['a'], giveUps: ['b'], constraintChecks: [{ elementId: 'E1', verdict: 'ok', note: 'Không cần vốn thêm.' }] })),
    } as unknown as aop.DossierItem;
    const out = { items: [f4], invalid: [], rejected: [], extra: {}, stats: { accepted: 1, dropped: 0, downgraded: 0, aged: 0, noMitigation: 0 } } as unknown as NormalizedSection;
    const findings = [c6, sourced('D1', [])];
    groundSynthesis(out, digestItems(findings), findings);
    return out.items.find((i) => i.elementId === 'F4')?.kindsConsidered?.find((r) => r.directionKind === 'streamline')?.line ?? '';
  };

  it('net revenue minus gross profit: the code writes the cost of goods', () => {
    expect(run(sourced('C6', [fig('Doanh thu thuần hợp nhất', 35410.59, '2025'), fig('Lợi nhuận gộp hợp nhất', 7683.85, '2025')]))).toMatch(/Giá vốn 2025 = 35\.410,6 − 7\.683,9/);
  });

  it('gross revenue listed beside the net one is not the figure the code subtracts from', () => {
    const line = run(sourced('C6', [fig('Doanh thu gộp hợp nhất', 36100, '2025'), fig('Doanh thu thuần hợp nhất', 35410.59, '2025'), fig('Lợi nhuận gộp hợp nhất', 7683.85, '2025')]));
    expect(line).toMatch(/Giá vốn 2025 = 35\.410,6 − 7\.683,9/);
    expect(line).not.toContain('36.100');
  });

  it('only a gross revenue: no cost of goods is written from it', () => {
    expect(run(sourced('C6', [fig('Doanh thu gộp hợp nhất', 36100, '2025'), fig('Lợi nhuận gộp hợp nhất', 7683.85, '2025')]))).not.toMatch(/Giá vốn 2025 = 36\.100/);
  });
});

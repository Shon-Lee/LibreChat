import { aop } from 'librechat-data-provider';
import type { ResearchCall, ResearchClient } from '../client';
import type { ResearchEvent } from '../pipeline';
import { daysItems, daysOf, orderRivals, revenueBillions, withCompanyDays, withRivalDays } from '../days';
import { createMemoryResearchStore } from '../store';
import { startResearch } from '../pipeline';

const SRC = [{ title: 'BCTC hợp nhất 2025', url: 'https://cdn.example.vn/bctc-2025.pdf#page=6' }];
const fig = (label: string, value: number, period = '2025', unit = 'tỷ đồng', consolidated?: boolean): aop.DossierFigure => ({ label, value, unit, period, ...(consolidated === undefined ? {} : { consolidated }) });
const item = (elementId: string, figures: aop.DossierFigure[], summary = 'Tóm tắt.', entries?: aop.DossierEntry[]): aop.DossierItem =>
  ({ elementId, status: 'sourced', summary, figures, sources: SRC, ...(entries ? { entries } : {}) }) as aop.DossierItem;
const rival = (name: string, revenue?: string): aop.CompetitorEntry => ({ kind: 'competitor', name, ...(revenue ? { revenue } : {}) });

describe('days of stock and of receivables: one formula', () => {
  it('stock days = stock / cost of goods x 365; receivable days = trade receivables / net revenue x 365', () => {
    const days = daysOf({ inventory: 1200, cogs: 4000, receivable: 900, revenue: 5200 });
    expect(days.inventory).toBe(109.5);
    expect(days.receivable).toBeCloseTo(63.173, 3);
  });

  it('with the opening balance the days use the average of opening and closing, and keep every digit', () => {
    const days = daysOf({ inventory: 1200, cogs: 4000, receivable: 900, revenue: 5200 }, { inventory: 800, receivable: 500 });
    expect(days.inventory).toBe(91.25);
    expect(days.receivable).toBeCloseTo(49.1346, 4);
    expect(days.averaged).toEqual({ inventory: true, receivable: true });
    expect(daysOf({ inventory: 1200, cogs: 4000 }).averaged).toEqual({ inventory: false, receivable: false });
  });

  it('a missing or zero base gives no figure, never a guess', () => {
    expect(daysOf({ inventory: 1200 })).toEqual({});
    expect(daysOf({ inventory: 1200, cogs: 0, receivable: 10, revenue: 0 })).toEqual({});
    expect(daysOf({ inventory: 1200, cogs: 4000 }, { receivable: 10 }).receivable).toBeUndefined();
  });
});

describe('C8 of the company is computed from its own C6', () => {
  const c6 = item('C6', [
    fig('Doanh thu thuần', 5200),
    fig('Giá vốn hàng bán', 4000),
    fig('Hàng tồn kho', 1200),
    fig('Phải thu ngắn hạn của khách hàng', 900),
    fig('Hàng tồn kho', 1500, 'Q3/2026'),
    fig('Doanh thu thuần', 4000, '2024'),
  ]);

  it('uses the newest full year and writes the formula and the inputs into the summary', () => {
    const c8 = withCompanyDays(undefined, c6);
    expect(c8?.figures?.map((f) => [f.label, f.unit, f.period, f.how])).toEqual([
      ['Ngày tồn kho (tự tính)', 'ngày', '2025', 'computed'],
      ['Ngày thu tiền (tự tính)', 'ngày', '2025', 'computed'],
    ]);
    expect(c8?.figures?.[0].value).toBe(109.5);
    expect(c8?.summary).toContain('hàng tồn kho cuối năm / giá vốn x 365');
    expect(c8?.summary).toContain('hàng tồn kho cuối năm 1.200');
    expect(c8?.summary).toContain('Chưa có số đầu năm');
    expect(c8?.sources).toEqual(SRC);
  });

  it('replaces the model\'s own days with the computed ones and keeps the industry benchmark', () => {
    const model = item('C8', [fig('Số ngày tồn kho', 140, '2025', 'ngày'), fig('Ngày tồn kho trung bình ngành', 95, '2025', 'ngày')], 'Tồn kho 140 ngày, cao hơn ngành.');
    const c8 = withCompanyDays(model, c6);
    expect(c8?.figures?.map((f) => f.label)).toEqual(['Ngày tồn kho (tự tính)', 'Ngày thu tiền (tự tính)', 'Ngày tồn kho trung bình ngành']);
    expect(c8?.summary).not.toContain('140');
  });

  it('keeps the model\'s sentence when it wrote no days of its own', () => {
    const model = item('C8', [fig('Ngày tồn kho trung bình ngành', 95, '2025', 'ngày')], 'Chuẩn ngành khoảng 95 ngày.');
    expect(withCompanyDays(model, c6)?.summary).toContain('Chuẩn ngành khoảng 95 ngày.');
  });

  it('a C8 that already carries the computed days is left alone', () => {
    const first = withCompanyDays(undefined, c6) as aop.DossierItem;
    expect(withCompanyDays(first, c6)).toBeUndefined();
  });

  it('uses the average of the opening and the closing balance when the prior year balances are there, and says so in the basis line', () => {
    const two = item('C6', [
      fig('Doanh thu thuần', 5200),
      fig('Giá vốn hàng bán', 4000),
      fig('Hàng tồn kho', 1200),
      fig('Phải thu khách hàng', 900),
      fig('Hàng tồn kho', 800, '2024'),
      fig('Phải thu khách hàng', 500, '2024'),
    ]);
    const c8 = withCompanyDays(undefined, two) as aop.DossierItem;
    expect(c8.figures?.[0].value).toBe(91.25);
    expect(c8.figures?.[1].value).toBeCloseTo(49.1346, 4);
    expect(c8.basis?.[0]).toContain('bình quân ((đầu năm + cuối năm) / 2)');
    expect(c8.basis?.[0]).toContain('hàng tồn kho bình quân 1.000 (đầu năm 800, cuối năm 1.200)');
    expect(c8.basis?.[0]).not.toContain('Chưa có số đầu năm');
  });

  it('keeps a day figure the report prints (published, with its page) and puts the computed one beside it under its own label', () => {
    const printed = item('C8', [{ ...fig('Số ngày thu tiền bình quân', 6.4, '2025', 'ngày'), how: 'published' }], 'Báo cáo in 6,4 ngày.');
    const paged = { ...printed, sources: [{ title: 'Báo cáo thường niên 2025', url: 'https://cdn.example.vn/ar-2025.pdf', page: 41 }] } as aop.DossierItem;
    const c8 = withCompanyDays(paged, c6) as aop.DossierItem;
    const byLabel = (l: string): aop.DossierFigure | undefined => c8.figures?.find((f) => f.label === l);
    expect(byLabel('Số ngày thu tiền bình quân')).toMatchObject({ value: 6.4, how: 'published' });
    expect(byLabel('Ngày thu tiền (tự tính)')).toBeUndefined();
    expect(byLabel('Ngày tồn kho (tự tính)')).toMatchObject({ value: 109.5, how: 'computed' });
    expect(c8.sources?.[0].page).toBe(41);
    expect(c8.basis?.[0]).not.toContain('ngày thu tiền =');
  });

  it('a day figure without a page is not trusted as printed: the computed one replaces it', () => {
    const unpaged = item('C8', [{ ...fig('Số ngày thu tiền bình quân', 6.4, '2025', 'ngày'), how: 'published' }]);
    const c8 = withCompanyDays(unpaged, c6) as aop.DossierItem;
    expect(c8.figures?.map((f) => f.label)).toContain('Ngày thu tiền (tự tính)');
    expect(c8.figures?.map((f) => f.label)).not.toContain('Số ngày thu tiền bình quân');
  });

  it('prefers the consolidated line to the parent-only line, and a net revenue line to a general one', () => {
    const both = item('C6', [fig('Giá vốn hàng bán', 3000, '2025', 'tỷ đồng', false), fig('Giá vốn hàng bán', 4000, '2025', 'tỷ đồng', true), fig('Hàng tồn kho', 1000), fig('Doanh thu', 9999), fig('Doanh thu thuần', 5000)]);
    expect(withCompanyDays(undefined, both)?.figures?.[0]).toMatchObject({ label: 'Ngày tồn kho (tự tính)', value: 91.25 });
  });

  it('reads a unit in triệu đồng as the same amount, and skips a provision line and other receivables', () => {
    const mixed = item('C6', [fig('Giá vốn hàng bán', 4_000_000, '2025', 'triệu đồng'), fig('Hàng tồn kho', 1200, '2025'), fig('Dự phòng giảm giá hàng tồn kho', 50), fig('Phải thu khác', 777), fig('Doanh thu thuần', 5200)]);
    const c8 = withCompanyDays(undefined, mixed);
    expect(c8?.figures?.map((f) => f.label)).toEqual(['Ngày tồn kho (tự tính)']);
    expect(c8?.figures?.[0].value).toBe(109.5);
  });

  it('no C6, an unsourced C6 or one without a full year give no C8', () => {
    expect(withCompanyDays(undefined, undefined)).toBeUndefined();
    expect(withCompanyDays(undefined, item('C6', [fig('Hàng tồn kho', 1500, 'Q3/2026')]))).toBeUndefined();
    expect(withCompanyDays(undefined, { elementId: 'C6', status: 'missing', summary: 'Chưa tìm thấy.' } as aop.DossierItem)).toBeUndefined();
  });
});

describe('the same formula for the competitors', () => {
  const lines = (name: string, year: string, inv: number, cogs: number, rec: number, rev: number): aop.DossierFigure[] => [
    fig(`${name}: Doanh thu thuần`, rev, year),
    fig(`${name}: Giá vốn hàng bán`, cogs, year),
    fig(`${name}: Hàng tồn kho`, inv, year),
    fig(`${name}: Phải thu khách hàng`, rec, year),
  ];

  it('gives each listed rival the days from its own statement lines, equal to the company\'s for the same lines', () => {
    const b10 = item('B10', [...lines('Hóa chất Alpha', '2025', 1200, 4000, 900, 5200), ...lines('Thép Beta', '2025', 300, 2000, 400, 2500)]);
    const out = withRivalDays(b10) as aop.DossierItem;
    const get = (label: string): number | undefined => out.figures?.find((f) => f.label === label)?.value;
    expect(get('Hóa chất Alpha: ngày tồn kho')).toBe(109.5);
    expect(get('Hóa chất Alpha: ngày thu tiền')).toBeCloseTo(63.173, 3);
    expect(get('Thép Beta: ngày tồn kho')).toBe(54.75);
    expect(out.figures?.find((f) => f.label === 'Thép Beta: ngày tồn kho')?.how).toBe('computed');
    const same = withCompanyDays(undefined, item('C6', [fig('Doanh thu thuần', 5200), fig('Giá vốn hàng bán', 4000), fig('Hàng tồn kho', 1200), fig('Phải thu khách hàng', 900)]));
    expect(same?.figures?.[0].value).toBe(get('Hóa chất Alpha: ngày tồn kho'));
    expect(same?.figures?.[1].value).toBe(get('Hóa chất Alpha: ngày thu tiền'));
  });

  it('replaces days a model wrote for a rival, and a rival with no lines gets none', () => {
    const b10 = item('B10', [...lines('Hóa chất Alpha', '2025', 1200, 4000, 900, 5200), fig('Hóa chất Alpha: ngày tồn kho', 200, '2025', 'ngày'), fig('Nhựa Gamma: ngày tồn kho', 77, '2025', 'ngày')]);
    const out = withRivalDays(b10) as aop.DossierItem;
    expect(out.figures?.filter((f) => f.label === 'Hóa chất Alpha: ngày tồn kho')).toHaveLength(1);
    expect(out.figures?.find((f) => f.label === 'Hóa chất Alpha: ngày tồn kho')?.value).toBe(109.5);
    expect(out.figures?.some((f) => f.label.startsWith('Nhựa Gamma'))).toBe(true);
  });

  it('uses the newest year for which the four lines are complete', () => {
    const b10 = item('B10', [...lines('Hóa chất Alpha', '2025', 1200, 4000, 900, 5200), fig('Hóa chất Alpha: Hàng tồn kho', 5000, '2026')]);
    expect((withRivalDays(b10) as aop.DossierItem).figures?.[0]).toMatchObject({ label: 'Hóa chất Alpha: ngày tồn kho', period: '2025' });
  });

  it('nothing to compute gives nothing', () => {
    expect(withRivalDays(item('B10', [fig('Tổng doanh thu ngành', 90000)]))).toBeUndefined();
    expect(withRivalDays(undefined)).toBeUndefined();
  });
});

describe('the set of competitors in a fixed order', () => {
  it('reads revenue text: 138.855 tỷ đồng, 1,2 nghìn tỷ, 800 triệu', () => {
    expect(revenueBillions('138.855 tỷ đồng năm 2024')).toBe(138855);
    expect(revenueBillions('1,2 nghìn tỷ đồng năm 2024')).toBe(1200);
    expect(revenueBillions('800 triệu đồng')).toBeCloseTo(0.8);
    expect(revenueBillions('chưa công bố')).toBeNaN();
    expect(revenueBillions(undefined)).toBeNaN();
  });

  const a = [rival('Nhựa Gamma', '3.000 tỷ đồng năm 2025'), rival('Thép Beta', '9.500 tỷ đồng năm 2025'), rival('Công ty Delta'), rival('Hóa chất Alpha', '9.500 tỷ đồng năm 2025')];

  it('largest revenue first, equal revenue by name, unreadable revenue last by name', () => {
    const out = orderRivals(item('B10', [], 'x', a));
    expect((out.entries as aop.CompetitorEntry[]).map((e) => e.name)).toEqual(['Hóa chất Alpha', 'Thép Beta', 'Nhựa Gamma', 'Công ty Delta']);
  });

  it('the same competitors in any order come out in the same order', () => {
    const orders = [a, [...a].reverse(), [a[2], a[0], a[3], a[1]]];
    const names = orders.map((o) => (orderRivals(item('B10', [], 'x', o)).entries as aop.CompetitorEntry[]).map((e) => e.name));
    expect(names[1]).toEqual(names[0]);
    expect(names[2]).toEqual(names[0]);
  });

  it('an ordered list is returned as it is', () => {
    const once = orderRivals(item('B10', [], 'x', a));
    expect(orderRivals(once)).toBe(once);
  });

  it('daysItems returns only the lines that change', () => {
    const c6 = item('C6', [fig('Doanh thu thuần', 5200), fig('Giá vốn hàng bán', 4000), fig('Hàng tồn kho', 1200)]);
    const b10 = item('B10', [], 'x', a);
    const out = daysItems([c6, b10]);
    expect(out.map((i) => i.elementId).sort()).toEqual(['B10', 'C8']);
    expect(daysItems(out.concat([c6]).reverse())).toEqual([]);
  });
});

/** Hai lần chạy cùng dữ liệu: B10 và C6 do mô hình giả trả; cuối cùng C8 và B10 phải giống hệt nhau về số ngày và thứ tự. */
function client(order: 'forward' | 'reverse'): ResearchClient {
  const rivals = [rival('Nhựa Gamma', '3.000 tỷ đồng năm 2025'), rival('Hóa chất Alpha', '9.500 tỷ đồng năm 2025'), rival('Thép Beta', '5.000 tỷ đồng năm 2025'), rival('Giấy Delta', '1.000 tỷ đồng năm 2025')];
  const src = { title: 'BCTC', url: 'https://cdn.example.vn/bctc-2025.pdf' };
  const b10Figures = ['Hóa chất Alpha', 'Thép Beta'].flatMap((n, i) => [fig(`${n}: Doanh thu thuần`, 5200 - i * 2000), fig(`${n}: Giá vốn hàng bán`, 4000 - i * 1500), fig(`${n}: Hàng tồn kho`, 1200 - i * 700), fig(`${n}: Phải thu khách hàng`, 900 - i * 500)]);
  return {
    async search({ input }): Promise<ResearchCall> {
      const asked = [...input.matchAll(/^- ([A-G]\d{1,2}) /gm)].map((m) => m[1]);
      const company = input.includes('SECTION: the company itself');
      const items = asked.map((id) => {
        if (id === 'B10') return { elementId: 'B10', status: 'sourced', summary: 'Các đối thủ lớn.', sources: [src], figures: b10Figures, entries: (order === 'forward' ? rivals : [...rivals].reverse()).map((r) => ({ ...r, url: src.url })) };
        if (company && id === 'C6') return { elementId: 'C6', status: 'sourced', summary: 'Năm 2025.', sources: [src], figures: [fig('Doanh thu thuần', 5200), fig('Giá vốn hàng bán', 4000), fig('Hàng tồn kho', 1200), fig('Phải thu khách hàng', 900)] };
        if (company && id === 'C8') return { elementId: 'C8', status: 'sourced', summary: 'Tồn kho khoảng 150 ngày.', sources: [src], figures: [fig('Số ngày tồn kho', 150, '2025', 'ngày')] };
        return { elementId: id, status: 'missing', summary: 'Chưa tìm thấy.' };
      });
      return { text: JSON.stringify({ items, company: { name: 'Công ty Mẫu', industryLabel: 'hóa chất', archetype: 'manufacturing_b2b', listed: false } }), observedUrls: [src.url], model: 'fake', usage: { input: 10, output: 5 } };
    },
  };
}

async function run(order: 'forward' | 'reverse'): Promise<aop.DossierItem[]> {
  const events: ResearchEvent[] = [];
  await startResearch({ client: client(order), store: createMemoryResearchStore(), newId: () => 'job', callTimeoutMs: 5_000, totalBudgetMs: 60_000, now: () => new Date('2026-12-11T00:00:00Z') }, { userId: 'u', companyId: 'c' }, { url: 'https://example.vn' }, (e) => events.push(e));
  const last = events[events.length - 1];
  if (last?.type !== 'done') throw new Error(`not done: ${last?.type}`);
  return last.dossier.items.filter((i) => i.elementId === 'B10' || i.elementId === 'C8');
}

describe('in a run', () => {
  it('two runs on the same inputs give the same competitors in the same order and the same days', async () => {
    const [x, y] = [await run('forward'), await run('reverse')];
    expect(y).toEqual(x);
    const b10 = x.find((i) => i.elementId === 'B10') as aop.DossierItem;
    expect((b10.entries as aop.CompetitorEntry[]).map((e) => e.name)).toEqual(['Hóa chất Alpha', 'Thép Beta', 'Nhựa Gamma', 'Giấy Delta']);
    expect(b10.figures?.find((f) => f.label === 'Hóa chất Alpha: ngày tồn kho')?.value).toBe(109.5);
    const c8 = x.find((i) => i.elementId === 'C8') as aop.DossierItem;
    expect(c8.figures?.[0]).toMatchObject({ label: 'Ngày tồn kho (tự tính)', value: 109.5, how: 'computed' });
    expect(c8.summary).not.toContain('150');
  });
});

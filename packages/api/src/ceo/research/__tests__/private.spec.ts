import { aop } from 'librechat-data-provider';
import type { NormalizedSection } from '../normalize';
import { digestItems, synthesisPrompt } from '../prompts';
import { AWAIT_CASH, groundSynthesis } from '../synth';
import { buildOpenQuestions } from '../questions';

const src = [{ title: 'Nguồn', url: 'https://example.vn/bao-cao.html' }];
const fig = (label: string, value: number, unit: string, period: string): aop.DossierFigure => ({ label, value, unit, period });
const sourced = (elementId: aop.ElementId, summary: string, figures: aop.DossierFigure[] = []): aop.DossierItem => ({ elementId, status: 'sourced', summary, sources: src, ...(figures.length ? { figures } : {}) });

/** Công ty chưa niêm yết: có số riêng của mảng bán trên sàn, có số thị trường của ngành, chưa có số tiền nào. */
const FINDINGS: aop.DossierItem[] = [
  sourced('C5', 'Mảng bán trên sàn thương mại điện tử của công ty đạt 85 tỷ đồng năm 2025.', [fig('Doanh thu mảng bán trên sàn', 85, 'tỷ đồng', '2025'), fig('Tổng doanh thu', 410, 'tỷ đồng', '2025')]),
  sourced('C7', 'Một xưởng, công suất 2 triệu sản phẩm mỗi năm.'),
  sourced('B1', 'Sản phẩm này bán trên các sàn khoảng 457,1 tỷ đồng mỗi năm.', [fig('Doanh số cả nhóm hàng trên các sàn', 457.1, 'tỷ đồng', '2025')]),
  sourced('D1', 'Tăng doanh thu.'),
];
const digest = digestItems(FINDINGS);
const D1 = ' Phục vụ mục tiêu số 1: tăng doanh thu nhờ phần lợi ích này.';
const review = (directionKind: string, line: string, basis: string[] = ['C5']) => ({ directionKind, kept: true, line: line + D1, basis });
const dropped = (except: string[]) => aop.DIRECTION_KINDS.filter((k) => !except.includes(k)).map((k) => ({ directionKind: k, kept: false, line: 'Hồ sơ không có dữ kiện cho loại này.', basis: ['C5'] }));
const option = (direction: string, kind: string, o: '0' | 'A' | 'B', checks: { elementId: string; verdict: string; note: string }[] = []) => ({
  kind: 'option',
  direction,
  directionKind: kind,
  basis: ['C5'],
  option: o,
  summary: `Phương án ${o}.`,
  scoreAgainstD1: 'Phục vụ mục tiêu số 1.',
  gains: ['a'],
  giveUps: ['b'],
  constraintChecks: checks,
});
const direction = (name: string, kind: string, checks?: { elementId: string; verdict: string; note: string }[]) => (['0', 'A', 'B'] as const).map((o) => option(name, kind, o, checks));
const f4 = (over: Record<string, unknown>): aop.DossierItem => ({ elementId: 'F4', status: 'inferred', summary: 'Hướng đi.', basis: ['C5'], ...over }) as aop.DossierItem;
const section = (item: aop.DossierItem): NormalizedSection => ({ items: [item], invalid: [], rejected: [], extra: {}, stats: { accepted: 1, dropped: 0, downgraded: 0, aged: 0, noMitigation: 0 } }) as unknown as NormalizedSection;
const run = (item: aop.DossierItem, unlisted: boolean, items = FINDINGS) => {
  const out = section(item);
  groundSynthesis(out, digestItems(items), items, '', unlisted);
  return { out, f4: out.items.find((i) => i.elementId === 'F4'), rules: out.rejected.map((r) => r.rule) };
};
const OWN = 'Mảng bán trên sàn của công ty đạt 85 tỷ đồng (C5), nhóm hàng đang tăng.';
const MARKET = 'Cả nhóm hàng này bán trên các sàn khoảng 457,1 tỷ đồng mỗi năm (B1).';
const both = (own: string, market: string) =>
  f4({
    kindsConsidered: [review('product', own), review('region', market, ['B1']), ...dropped(['product', 'region'])],
    entries: [...direction('Mở rộng sản phẩm: bán thêm trên sàn', 'product'), ...direction('Vùng mới: miền Trung', 'region')],
  });

describe('F4 of a private company: the stake is the company\'s own, never the market', () => {
  it('a kind whose only stake is the size of the market on platforms is not kept, and the refusal says why', () => {
    const { f4: kept, rules } = run(both(OWN, MARKET), true);
    const kinds = new Set((kept?.entries ?? []).flatMap((e) => (e.kind === 'option' ? [e.directionKind] : [])));
    expect(kinds).toEqual(new Set(['product']));
    expect(rules).toEqual(expect.arrayContaining(['market_scale', 'own_scale']));
    expect(kept?.kindsConsidered?.find((k) => k.directionKind === 'region')?.line).toContain('chưa có số của riêng công ty');
  });

  it('the same lines for a listed company are unchanged: the market of the product is a valid stake there', () => {
    const { f4: kept, rules } = run(both(OWN, MARKET), false);
    const kinds = new Set((kept?.entries ?? []).flatMap((e) => (e.kind === 'option' ? [e.directionKind] : [])));
    expect(kinds).toEqual(new Set(['product', 'region']));
    expect(rules).not.toContain('market_scale');
  });

  it('a stake that has the company\'s own figure beside the market size is kept', () => {
    const both2 = `${OWN} Cả nhóm hàng bán trên các sàn khoảng 457,1 tỷ đồng mỗi năm (B1).`;
    const { f4: kept } = run(f4({ kindsConsidered: [review('product', both2), ...dropped(['product'])], entries: direction('Mở rộng sản phẩm: bán thêm trên sàn', 'product') }), true);
    expect(kept?.entries?.length).toBe(3);
  });

  it('the prompt asks for the company\'s own figure only for a private company', () => {
    expect(synthesisPrompt(new Date('2026-12-11'), 'mau.vn', undefined, digest, false, ['F4'], '', 'kinds', '', true)).toContain('PRIVATE COMPANY');
    expect(synthesisPrompt(new Date('2026-12-11'), 'mau.vn', undefined, digest, false, ['F4'], '', 'kinds')).not.toContain('PRIVATE COMPANY');
  });
});

describe('F4 of a private company: every option line has a cash ceiling or waits for the owner', () => {
  const kept = f4({ kindsConsidered: [review('product', OWN), ...dropped(['product'])], entries: direction('Mở rộng sản phẩm: bán thêm trên sàn', 'product') });

  it('with no cash figure, the three options carry an E1 line in the awaiting form and the owner question is asked', () => {
    const { f4: done } = run(kept, true);
    for (const e of done?.entries ?? []) {
      if (e.kind !== 'option') continue;
      const e1 = e.constraintChecks.filter((c) => c.elementId === 'E1');
      expect(e1).toHaveLength(1);
      expect(e1[0].note).toContain('chờ số từ anh/chị');
      expect(e1[0].verdict).toBe(e.option === '0' ? 'ok' : 'unknown');
    }
    expect(AWAIT_CASH).toContain('chờ số từ anh/chị');
    const ask = buildOpenQuestions([...FINDINGS, sourced('E1', 'Vốn.')], new Set(), false, ['E1']);
    expect(ask.some((q) => q.elementId === 'E1' && q.question.includes('dùng được ngay'))).toBe(true);
  });

  it('a model-written E1 line with an invented ceiling is replaced by the awaiting form', () => {
    const invented = f4({ kindsConsidered: [review('product', OWN), ...dropped(['product'])], entries: direction('Mở rộng sản phẩm: bán thêm trên sàn', 'product', [{ elementId: 'E1', verdict: 'ok', note: 'Trần tiền khoảng 900 tỷ đồng, đủ.' }]) });
    const { f4: done } = run(invented, true);
    const notes = (done?.entries ?? []).flatMap((e) => (e.kind === 'option' ? e.constraintChecks.filter((c) => c.elementId === 'E1').map((c) => c.note) : []));
    expect(notes).toHaveLength(3);
    for (const n of notes) expect(n).not.toContain('900');
  });

  it('with a cash figure the ceiling is the figure, not the awaiting form; and a listed company is not changed', () => {
    const rich = [...FINDINGS, sourced('E1', 'Tiền dùng được.', [{ ...fig('Tiền và tương đương tiền', 120, 'tỷ đồng', '2025'), key: 'cash' }])];
    const { f4: done } = run(kept, true, rich);
    const text = JSON.stringify(done?.entries);
    expect(text).toContain('120');
    expect(text).not.toContain('Chờ số từ anh/chị');
    const listed = run(kept, false, rich);
    expect(JSON.stringify(listed.f4?.entries)).not.toContain('Chờ số từ anh/chị');
  });

  it('a listed company whose statements gave no cash figure also gets the awaiting form, since the options have no ceiling', () => {
    const listed = run(kept, false);
    const notes = (listed.f4?.entries ?? []).flatMap((e) => (e.kind === 'option' ? e.constraintChecks.filter((c) => c.elementId === 'E1').map((c) => c.note) : []));
    expect(notes).toHaveLength(3);
    for (const n of notes) expect(n).toContain('chờ số từ anh/chị');
  });

  it('E1 written as text with no money is asked of the owner, while a company with a cash figure is not', () => {
    const text = (items: aop.DossierItem[]) => buildOpenQuestions(items, new Set(), false, []).filter((q) => q.elementId === 'E1' && q.question.includes('dùng được ngay'));
    expect(text([...FINDINGS, sourced('E1', 'Chưa có số tiền.')])).toHaveLength(1);
    expect(text([...FINDINGS, sourced('E1', 'Tiền.', [{ ...fig('Tiền và tương đương tiền', 120, 'tỷ đồng', '2025'), key: 'cash' }])])).toHaveLength(0);
  });
});

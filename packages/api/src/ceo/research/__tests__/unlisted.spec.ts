import { aop } from 'librechat-data-provider';
import type { ResearchCall, ResearchClient } from '../client';
import type { ResearchEvent } from '../pipeline';
import { MAX_OPEN_QUESTIONS, buildOpenQuestions } from '../questions';
import { ObservedUrls, normalizeSection } from '../normalize';
import { assemble, startResearch } from '../pipeline';
import { foundByPress, pressTargets } from '../press';
import { createMemoryResearchStore } from '../store';
import { UNDATED, datedFigures } from '../dated';
import { pressPrompt } from '../prompts';

const NOW = new Date('2026-12-11T00:00:00Z');
const PAGE = 'https://baochi.example.vn/phong-van-giam-doc.html';
const JOB = 'https://tuyendung.example.vn/tuyen-dung/ke-toan-truong';
const read = (items: unknown[], observed: string[], extra: Record<string, unknown> = {}) => normalizeSection(JSON.stringify({ items, ...extra }), { allowed: ['C3', 'C4', 'C12', 'C1'], observed: new ObservedUrls(observed), now: NOW, host: 'mau.vn' });
const fig = (label: string, value: number, period: string, unit = 'người'): aop.DossierFigure => ({ label, value, unit, period });

describe('a public fact older than the usual window keeps its year and asks the owner', () => {
  it('a share of 2003 on a page with no date is a fact of 2003, not the present', () => {
    const out = read([{ elementId: 'C4', status: 'sourced', summary: 'Năm 2003 công ty chiếm 30% thị phần xuất khẩu hạt điều của cả nước.', sources: [{ title: 'Báo', url: PAGE }] }], [PAGE]);
    const item = out.items[0];
    expect(item.status).toBe('inferred');
    expect(item.summary).toContain('năm 2003');
    expect(item.summary).toContain('cần anh/chị xác nhận còn đúng không');
    expect(item.summary).toContain('30% thị phần');
  });

  it('a shareholder-meeting article of 2023 stays a dated fact', () => {
    const out = read([{ elementId: 'C12', status: 'sourced', summary: 'Đại hội cổ đông tháng 4/2023 đặt mục tiêu doanh thu 900 tỷ đồng.', asOf: '2023-04', sources: [{ title: 'Báo', url: PAGE, publishedAt: '2023-04-20' }] }], [PAGE]);
    expect(out.items[0].status).toBe('inferred');
    expect(out.items[0].summary).toContain('năm 2023');
    expect(out.items[0].summary).toContain('cần anh/chị xác nhận còn đúng không');
    expect(out.items[0].summary).toContain('mục tiêu doanh thu 900 tỷ đồng');
  });

  it('an old founding year beside a recent figure, and an identity element, are not aged', () => {
    const recent = read([{ elementId: 'C4', status: 'sourced', summary: 'Thành lập năm 2003; doanh thu năm 2025 là 900 tỷ đồng.', sources: [{ title: 'Báo', url: PAGE }] }], [PAGE]);
    expect(recent.items[0].status).toBe('sourced');
    const identity = read([{ elementId: 'C1', status: 'sourced', summary: 'Công ty thành lập năm 2003, vốn điều lệ 200 tỷ đồng.', sources: [{ title: 'Đăng ký kinh doanh', url: PAGE }] }], [PAGE]);
    expect(identity.items[0].status).toBe('sourced');
  });
});

describe('a page with no date never sets the period of a figure', () => {
  const job = { title: 'Tuyển dụng', url: JOB };

  it('a job post that says "đang có 500 nhân viên" gives a figure of "không rõ ngày", whatever period the model wrote', () => {
    const out = read([{ elementId: 'C3', status: 'sourced', summary: 'Tin tuyển dụng nói công ty có 500 nhân viên.', figures: [fig('Nhân viên', 500, '2026')], sources: [job] }], [JOB]);
    expect(out.items[0].figures?.[0].period).toBe(UNDATED);
    expect(out.items[0].summary).toContain('không ghi ngày');
    // Số không rõ ngày mà không có số có ngày nào thay thì được giữ: không phải là mục bị loại.
    expect(out.rejected).not.toContainEqual({ elementId: 'C3', rule: 'undated' });
  });

  it('the only figure of a measure from a page with no date is kept as "không rõ ngày", on the own page of the company too', () => {
    const own = 'https://congty.example.vn/gioi-thieu';
    const out = read([{ elementId: 'C3', status: 'sourced', summary: 'Trang giới thiệu nêu 3.852 người.', figures: [fig('Tổng nhân sự', 3852, UNDATED)], sources: [{ title: 'Giới thiệu', url: own }] }], [own]);
    expect(out.items[0].status).toBe('sourced');
    expect(out.items[0].figures?.map((f) => [f.value, f.period])).toEqual([[3852, UNDATED]]);
    expect(out.rejected.filter((r) => r.rule === 'undated')).toEqual([]);
  });

  it('a dated figure of the same measure in the same row beats the undated one, and only then is the rule logged', () => {
    const own = 'https://congty.example.vn/gioi-thieu';
    const out = read([{ elementId: 'C3', status: 'sourced', summary: 'Trang giới thiệu và một bài báo nêu số người.', figures: [fig('Tổng nhân sự', 3852, UNDATED), fig('Tổng nhân sự', 3400, '2025')], sources: [{ title: 'Giới thiệu', url: own }, { title: 'Báo', url: PAGE, publishedAt: '2026-03' }] }], [own, PAGE]);
    expect(out.items[0].figures?.map((f) => [f.value, f.period])).toEqual([[3400, '2025']]);
    expect(out.rejected).toContainEqual({ elementId: 'C3', rule: 'undated' });
  });

  it('a dated page for the same measure wins over the undated one', () => {
    const got = datedFigures([fig('Nhân viên', 500, UNDATED), fig('Nhân viên', 430, '2025')], [{ title: 'Báo', url: PAGE, publishedAt: '2026-03' }, job]);
    expect(got.figures.map((f) => [f.value, f.period])).toEqual([[430, '2025']]);
    expect(got.beaten).toHaveLength(1);
  });

  it('an undated figure of another measure stays, and a row with a dated source keeps the period the model wrote', () => {
    expect(datedFigures([fig('Nhân viên', 500, UNDATED), fig('Số nhà máy', 3, '2025', 'nhà máy')], [job]).figures).toHaveLength(2);
    const mixed = datedFigures([fig('Nhân viên', 500, '2026')], [{ title: 'Báo', url: PAGE, publishedAt: '2026-03' }, job]);
    expect(mixed.figures[0].period).toBe('2026');
    expect(mixed.undated).toEqual([]);
  });
});

describe('the second press pass', () => {
  const item = (elementId: aop.ElementId, status: aop.DossierItem['status'] = 'sourced'): aop.DossierItem =>
    ({ elementId, status, summary: 'x', ...(status === 'sourced' ? { sources: [{ title: 'n', url: PAGE }] } : {}) }) as aop.DossierItem;

  it('runs only when more than a third of the company elements are missing after the first pass', () => {
    const none = (ids: aop.ElementId[]) => ids.map((id) => item(id, 'missing'));
    const all = pressTargets([]);
    expect(all.length).toBeGreaterThan(0);
    expect(pressTargets(['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9', 'C10', 'C11', 'C12', 'C13', 'D4', 'D5', 'D6', 'D8', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8', 'F2', 'F12'].map((id) => item(id as aop.ElementId)))).toEqual([]);
    const nine = pressTargets([...none(['C3', 'C6', 'C7', 'D4', 'D5', 'D6', 'E1', 'E2', 'E6']), ...['C1', 'C2', 'C4', 'C5', 'C8', 'C9', 'C10', 'C11', 'C12', 'C13', 'D8', 'E3', 'E4', 'E5', 'E7', 'E8', 'F2', 'F12'].map((id) => item(id as aop.ElementId))]);
    expect(nine).toEqual([]);
    const ten = pressTargets([...none(['C3', 'C6', 'C7', 'D4', 'D5', 'D6', 'E1', 'E2', 'E6', 'E7']), ...['C1', 'C2', 'C4', 'C5', 'C8', 'C9', 'C10', 'C11', 'C12', 'C13', 'D8', 'E3', 'E4', 'E5', 'E8', 'F2', 'F12'].map((id) => item(id as aop.ElementId))]);
    expect(ten).toEqual(['C3', 'C6', 'C7', 'D4', 'D5', 'D6', 'E1', 'E2', 'E6', 'E7']);
  });

  it('only fills what is missing', () => {
    expect(foundByPress(item('C3', 'missing'), item('C3'))?.status).toBe('sourced');
    expect(foundByPress(undefined, item('C3'))?.status).toBe('sourced');
    expect(foundByPress(item('C3'), item('C3'))).toBeUndefined();
    expect(foundByPress(item('C3', 'missing'), item('C3', 'missing'))).toBeUndefined();
  });

  it('the prompt names every place and the undated job post', () => {
    const text = pressPrompt(NOW, 'mau.vn', undefined, undefined, ['C3', 'E8']);
    for (const place of ['Press interviews', 'Trade fairs', 'Export and import records', 'Job posts', 'business registry', 'Bond-issue']) expect(text).toContain(place);
    expect(text).toContain('không rõ ngày');
    expect(text).toContain('- C3 ');
  });

  /** Lượt đầu chỉ tìm được C1, C2 và C4; lượt hai (báo chí) tìm được C3 và C7. */
  function client(listed: boolean): { client: ResearchClient; press: () => number } {
    let press = 0;
    return {
      press: () => press,
      client: {
        async search({ input }): Promise<ResearchCall> {
          const asked = [...input.matchAll(/^- ([A-G]\d{1,2}) /gm)].map((m) => m[1]);
          const second = input.includes('second search for a private company');
          if (second) press += 1;
          const found: Record<string, aop.DossierItem> = second
            ? {
                C3: { elementId: 'C3', status: 'sourced', summary: 'Theo báo Mẫu, 12/2025: công ty có 320 nhân viên.', figures: [fig('Nhân viên', 320, '12/2025')], sources: [{ title: 'Báo Mẫu', url: PAGE, publishedAt: '2025-12' }] },
                C7: { elementId: 'C7', status: 'sourced', summary: 'Nhà máy công suất 40.000 tấn mỗi năm, theo báo Mẫu.', sources: [{ title: 'Báo Mẫu', url: PAGE }] },
                C1: { elementId: 'C1', status: 'sourced', summary: 'Đổi lại không được.', sources: [{ title: 'Báo Mẫu', url: PAGE }] },
              }
            : {
                C1: { elementId: 'C1', status: 'sourced', summary: 'Công ty Mẫu, lập 2010.', sources: [{ title: 'ĐKKD', url: PAGE }] } as aop.DossierItem,
                C2: { elementId: 'C2', status: 'sourced', summary: 'Công ty không có công ty mẹ.', sources: [{ title: 'ĐKKD', url: PAGE }] } as aop.DossierItem,
                C4: { elementId: 'C4', status: 'sourced', summary: 'Bán hạt điều.', sources: [{ title: 'Website', url: PAGE }] } as aop.DossierItem,
              };
          const items = asked.map((id) => found[id] ?? { elementId: id, status: 'missing', summary: 'Chưa tìm thấy.' });
          return { text: JSON.stringify({ items, company: { name: 'Công ty Mẫu', industryLabel: 'hạt điều', archetype: 'manufacturing_b2b', listed } }), observedUrls: [PAGE], model: 'fake', usage: { input: 10, output: 5 } };
        },
      },
    };
  }

  async function run(listed: boolean): Promise<{ events: ResearchEvent[]; press: number }> {
    const { client: c, press } = client(listed);
    const events: ResearchEvent[] = [];
    await startResearch({ client: c, store: createMemoryResearchStore(), newId: () => 'job', callTimeoutMs: 5_000, totalBudgetMs: 60_000, now: () => NOW }, { userId: 'u', companyId: 'c' }, { url: 'https://example.vn' }, (e) => events.push(e));
    return { events, press: press() };
  }

  it('an unlisted company with most of the elements missing gets one more pass that fills C3 and C7 and leaves C1 as it was', async () => {
    const { events, press } = await run(false);
    const last = events[events.length - 1];
    if (last?.type !== 'done') throw new Error(`not done: ${last?.type}`);
    const map = aop.dossierItemMap(last.dossier);
    expect(press).toBe(1);
    expect(map.get('C3')?.figures?.[0].value).toBe(320);
    expect(map.get('C7')?.status).toBe('sourced');
    expect(map.get('C1')?.summary).toBe('Công ty Mẫu, lập 2010.');
  });

  it('a listed company is not sent to the press pass', async () => {
    expect((await run(true)).press).toBe(0);
  });
});

describe('owner questions for an unlisted company survive a failed read', () => {
  const missing = (ids: aop.ElementId[]): aop.DossierItem[] => ids.map((id) => ({ elementId: id, status: 'missing', summary: 'Chưa tìm thấy.' }) as aop.DossierItem);

  it('E1, D4, E6 and E7 are asked when the notes group could not be read, and the other questions give way within eight', () => {
    const job = {
      id: 'j',
      userId: 'u',
      companyId: 'c',
      host: 'mau.vn',
      status: 'running',
      request: { url: 'https://mau.vn' },
      steps: [],
      items: [],
      failures: [{ group: 'regulation', message: 'Chưa đọc được.', elementIds: ['D4', 'E1', 'E6', 'E7'] }],
      sectionsDone: [],
      cached: {},
      companyMeta: { name: 'Công ty Mẫu', listed: false },
      createdAt: 0,
      updatedAt: 0,
      leaseUntil: 0,
    } as unknown as Parameters<typeof assemble>[0];
    const dossier = assemble(job, {}, NOW);
    const asked = dossier.openQuestions.map((q) => q.elementId);
    for (const id of ['E1', 'D4', 'E6', 'E7'] as const) expect(asked).toContain(id);
    expect(dossier.openQuestions.length).toBeLessThanOrEqual(MAX_OPEN_QUESTIONS);
  });

  it('the four stay inside a short limit even with three kinds waiting for a figure', () => {
    const f4 = {
      elementId: 'F4',
      status: 'inferred',
      summary: 'x',
      basis: ['C6'],
      kindsConsidered: (['region', 'export', 'direct'] as const).map((directionKind) => ({ directionKind, kept: false, line: 'Chưa có số.', basis: [], awaiting: { question: `Số của ${directionKind}?`, unit: '%' } })),
    } as unknown as aop.DossierItem;
    const items = [...missing(['C3', 'C6', 'C7', 'D4', 'E1', 'E6', 'E7', 'D2', 'D3']), f4];
    const plain = buildOpenQuestions(items).map((q) => q.elementId);
    const kept = buildOpenQuestions(items, new Set(), false, ['E1', 'D4', 'E6', 'E7'], 8);
    expect(kept.map((q) => q.elementId)).toEqual(expect.arrayContaining(['E1', 'D4', 'E6', 'E7']));
    expect(kept).toHaveLength(8);
    expect(plain).toContain('E7');
    expect(plain.length).toBeLessThanOrEqual(MAX_OPEN_QUESTIONS);
  });

  it('a listed company is still not asked for the public figures', () => {
    const asked = buildOpenQuestions(missing(['E1', 'D4', 'E6', 'E7']), new Set(), true, []);
    expect(asked.map((q) => q.elementId)).not.toEqual(expect.arrayContaining(['D4']));
    expect(asked.map((q) => q.elementId)).not.toContain('E6');
    expect(asked.map((q) => q.elementId)).not.toContain('E7');
    // Báo cáo không công bố tiền dùng được: khi chưa có số tiền nào, phương án chờ trần tiền nên câu này vẫn được hỏi, cùng câu về hạn mức vay.
    const e1 = asked.filter((q) => q.elementId === 'E1').map((q) => q.question);
    expect(e1).toHaveLength(2);
    expect(e1.some((q) => q.includes('dùng được ngay'))).toBe(true);
    expect(e1).toContain('Hạn mức vay còn dùng được ở ngân hàng khoảng bao nhiêu?');
  });
});

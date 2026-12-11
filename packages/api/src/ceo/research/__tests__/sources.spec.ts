import type { aop } from 'librechat-data-provider';
import type { PageText } from '../sources';
import { Book, SCAN_NOTE, checkPages, checkSourcePeriods, expiringUrl, figureOnPage, garbled, pagedItems, publishedRank } from '../sources';
import { ObservedUrls, normalizeSection } from '../normalize';
import { askedItems, askedPages } from '../asked';
import { fetchPages } from '../pages';

type Fig = aop.DossierFigure;
const fig = (label: string, value: number, period: string, unit = 'tỷ đồng'): Fig => ({ label, value, unit, period, consolidated: true });
const NOW = new Date('2026-12-11T00:00:00Z');

const filler = 'Công ty cổ phần báo cáo tài chính hợp nhất cho kỳ kế toán kết thúc ngày 30 tháng 9 năm 2026 đơn vị tính đồng Việt Nam thuyết minh';
/** Trang có chữ đọc được và có hai số lớn để không bị coi là bản quét. */
const page = (...lines: string[]): string => `${filler} ${lines.join(' ')} 1.234.567 2.345.678 3.456.789`;
const doc = (pages: string[]): PageText => ({ kind: 'text', pages: pages.length, read: async (n) => pages[n - 1] ?? '' });
const reader = (files: Record<string, PageText>) => async (url: string): Promise<PageText> => files[url] ?? null;

const BMP_AR = 'https://binhminhplastic.com.vn/files/bctn-2025.pdf';
const PNJ_WGC = 'https://pnj.com.vn/files/wgc-gold-demand.pdf';

describe('expiring URLs (rule page)', () => {
  it('rejects a link that carries a token, a signature, an Expires or a JWT in its path', () => {
    expect(expiringUrl('https://fisc.vn/dl/report.pdf?token=abc123&x=1')).toBe(true);
    expect(expiringUrl('https://s3.ap.amazonaws.com/b/r.pdf?X-Amz-Signature=deadbeef&X-Amz-Expires=300')).toBe(true);
    expect(expiringUrl('https://cdn.example.vn/eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36P/report.pdf')).toBe(true);
    expect(expiringUrl('https://binhminhplastic.com.vn/files/bctn-2025.pdf')).toBe(false);
    expect(expiringUrl('https://vnexpress.net/bai-viet.html?utm_source=x')).toBe(false);
  });

  it('a sourced item whose only source expires becomes missing with rule page, so the model is asked again', () => {
    const url = 'https://fisc.vn/dl/report.pdf?token=abc123';
    const out = normalizeSection(JSON.stringify({ items: [{ elementId: 'C6', status: 'sourced', summary: 'Doanh thu 5.509 tỷ.', sources: [{ title: 'FISC', url }] }] }), { allowed: ['C6'], observed: new ObservedUrls([url]), now: NOW });
    expect(out.items[0].status).toBe('missing');
    expect(out.rejected).toEqual([{ elementId: 'C6', rule: 'page' }]);
  });
});

describe('source_period', () => {
  it('reads the publishing month from publishedAt, a quarterly file name or an annual report name', () => {
    expect(publishedRank({ title: 't', url: 'https://x.vn/a.pdf', publishedAt: '2026-10-28' })).toBe(202610);
    expect(publishedRank({ title: 't', url: 'https://x.vn/BCTC-Quy-3-2026.pdf' })).toBe(202610);
    expect(publishedRank({ title: 't', url: BMP_AR })).toBe(202604);
    expect(publishedRank({ title: 't', url: 'https://x.vn/page' })).toBe(0);
  });

  it('a Q3/2026 figure cited only from the 2025 annual report is dropped; the 2025 figure from the same file stays', () => {
    const r = checkSourcePeriods([fig('Doanh thu', 5509.6, 'Q3/2026'), fig('Doanh thu', 6000, '2025')], [{ title: 'BCTN 2025', url: BMP_AR }]);
    expect(r.dropped.map((f) => f.period)).toEqual(['Q3/2026']);
    expect(r.kept.map((f) => f.period)).toEqual(['2025']);
  });

  it('keeps the figure when one source is newer than the period or a source has no date at all', () => {
    const quarter = { title: 'BCTC quý 3', url: 'https://binhminhplastic.com.vn/files/bctc-quy-3-2026.pdf' };
    expect(checkSourcePeriods([fig('Tiền', 713, 'Q3/2026')], [{ title: 'BCTN 2025', url: BMP_AR }, quarter]).dropped).toEqual([]);
    expect(checkSourcePeriods([fig('Tiền', 713, 'Q3/2026')], [{ title: 'trang', url: 'https://x.vn/page' }]).dropped).toEqual([]);
  });

  it('a rule in force from a future month (minimum wage from 01/2027) is not a reported period and is never dropped', () => {
    const wage = [fig('Lương tối thiểu tháng vùng I', 5310000, '01/2027', 'đồng')];
    const src = [{ title: 'Nghị định 399', url: 'https://x.vn/nd399.htm', publishedAt: '2026-11' }];
    expect(checkSourcePeriods(wage, src, 'A11').dropped).toEqual([]);
    expect(checkSourcePeriods([fig('Tiền', 713, 'Q3/2026')], [{ title: 'BCTN 2025', url: BMP_AR }], 'E1').dropped).toHaveLength(1);
  });

  it('normalizeSection drops the figure, says so in the summary and logs source_period', () => {
    const out = normalizeSection(
      JSON.stringify({ items: [{ elementId: 'C6', status: 'sourced', summary: 'Doanh thu quý 3.', figures: [fig('Doanh thu', 5509.6, 'Q3/2026')], sources: [{ title: 'BCTN 2025', url: BMP_AR }] }] }),
      { allowed: ['C6'], observed: new ObservedUrls([BMP_AR]), now: NOW },
    );
    expect(out.items[0].figures).toBeUndefined();
    expect(out.items[0].summary).toContain('Bỏ số kỳ Q3/2026');
    expect(out.rejected).toContainEqual({ elementId: 'C6', rule: 'source_period' });
  });
});

describe('page: a figure must be on the page it cites', () => {
  it('finds a number written the Vietnamese way, the English way, or in millions of dong', () => {
    expect(figureOnPage(fig('Vay', 4320.57, 'Q3/2026'), 'Vay ngắn hạn 4.320,57')).toBe(true);
    expect(figureOnPage(fig('Vay', 4320.57, 'Q3/2026'), 'Short-term borrowings 4,320.57')).toBe(true);
    expect(figureOnPage(fig('Vay', 4321.6, 'Q3/2026'), 'Vay 4.320.570 triệu đồng')).toBe(false);
    expect(figureOnPage(fig('Vay', 4320.57, 'Q3/2026'), 'Vay 4.320.570')).toBe(true);
    expect(figureOnPage(fig('Vay', 4320.57, 'Q3/2026'), 'Vay 9.999,00')).toBe(false);
  });

  it('BMP B10: Tiền Phong revenue cited on p6 but printed on p7: the page is corrected to 7', async () => {
    const f = [fig('Doanh thu Nhựa Tiền Phong', 7954.3, '2025')];
    const files = { [BMP_AR]: doc([page('mục lục'), page('cơ cấu'), page('doanh thu 6.100'), page('doanh thu Nhựa Tiền Phong 7.954,3'), page('khác')]) };
    const v = await checkPages(f, [{ title: 'BCTN', url: `${BMP_AR}#page=3`, page: 3 }], reader(files));
    expect(v.dropped).toEqual([]);
    expect(v.corrected).toBe(1);
    expect(v.sources[0].page).toBe(4);
    expect(v.sources[0].url).toBe(`${BMP_AR}#page=4`);
  });

  it('BMP B13: 70% and 20% cited on p22 are printed on p23: corrected, both kept', async () => {
    const f = [fig('Tỷ trọng sản lượng nhựa xây dựng', 70, '2025', '%'), fig('Tỷ trọng xuất khẩu', 20, '2025', '%')];
    const pages = Array.from({ length: 24 }, (_, i) => (i === 22 ? page('cơ cấu 70% xây dựng và 20% xuất khẩu') : page(`trang ${i + 1}`)));
    const v = await checkPages(f, [{ title: 'BCTN', url: `${BMP_AR}#page=22`, page: 22 }], reader({ [BMP_AR]: doc(pages) }));
    expect(v.figures).toHaveLength(2);
    expect(v.corrected).toBe(2);
    expect(v.sources[0].page).toBe(23);
  });

  it('PNJ B1: 15,1 tấn printed on no page of the cited file is dropped', async () => {
    const files = { [PNJ_WGC]: doc([page('nhu cầu vàng 2023 1.200'), page('đầu tư 945,6'), page('trang trí 2.001')]) };
    const v = await checkPages([fig('Nhu cầu vàng Việt Nam năm 2023', 15.1, '2023', 'tấn'), fig('Nhu cầu đầu tư', 945.6, '2023', 'tấn')], [{ title: 'WGC', url: `${PNJ_WGC}#page=2`, page: 2 }], reader(files));
    expect(v.dropped.map((f) => f.value)).toEqual([15.1]);
    expect(v.figures.map((f) => f.value)).toEqual([945.6]);
  });

  it('PNJ B1: 15,1 tấn (2023) cited to the Full Year 2025 report is printed in the Full Year 2024 report the run has read: the source is moved there, the figure stays', async () => {
    const WGC24 = 'https://pnj.com.vn/files/wgc-gold-demand-2024.pdf';
    const files = { [PNJ_WGC]: doc([page('nhu cầu 2024 13,2'), page('nhu cầu 2025 11,9'), page('trang trí')]), [WGC24]: doc([page('bìa'), page('bảng 2 Việt Nam 2023 15,1 2024 13,2'), page('hết')]) };
    const mk = (id: string, url: string, p: number, figures: Fig[]): aop.DossierItem => ({ elementId: id, status: 'sourced', summary: `Dòng ${id}.`, figures, sources: [{ title: id === 'B1' ? 'WGC Full Year 2025' : 'WGC Full Year 2024', url: `${url}#page=${p}`, page: p }] }) as aop.DossierItem;
    const items = [mk('B1', PNJ_WGC, 2, [fig('Nhu cầu vàng trang sức Việt Nam năm 2023', 15.1, '2023', 'tấn')]), mk('B2', WGC24, 2, [fig('Nhu cầu vàng trang sức Việt Nam năm 2024', 13.2, '2024', 'tấn')])];
    const out = await pagedItems(items, new Book(reader(files)));
    const b1 = out.items.find((i) => i.elementId === 'B1');
    expect(out.dropped).toEqual([]);
    expect(out.recited).toBe(1);
    expect(b1?.figures?.map((f) => f.value)).toEqual([15.1]);
    expect(b1?.sources?.some((s) => s.url === `${WGC24}#page=2` && s.page === 2 && s.title === 'WGC Full Year 2024')).toBe(true);
    expect(b1?.summary).toContain('nguồn đã chuyển sang đó');
  });

  it('the year must be on the page too: 15,1 printed beside other years elsewhere is not a re-cite', async () => {
    const WGC24 = 'https://pnj.com.vn/files/wgc-gold-demand-2024.pdf';
    const files = { [PNJ_WGC]: doc([page('nhu cầu 2024 13,2'), page('trang')]), [WGC24]: doc([page('bảng 2020 15,1 2021 9,9')]) };
    const book = new Book(reader(files));
    await book.file(WGC24);
    const v = await checkPages([fig('Nhu cầu 2023', 15.1, '2023', 'tấn')], [{ title: 'WGC', url: `${PNJ_WGC}#page=1`, page: 1 }], book);
    expect(v.dropped).toHaveLength(1);
    expect(v.recited).toEqual([]);
  });

  it('a file that cannot be opened proves nothing: figures stay', async () => {
    const v = await checkPages([fig('Doanh thu', 100, '2025')], [{ title: 'x', url: `${BMP_AR}#page=2`, page: 2 }], reader({}));
    expect(v.dropped).toEqual([]);
    expect(v.unchecked).toBe(0);
  });

  it('a scanned file is exempt and counted as unchecked', async () => {
    const v = await checkPages([fig('Doanh thu', 100, '2025')], [{ title: 'x', url: `${BMP_AR}#page=2`, page: 2 }], reader({ [BMP_AR]: { kind: 'scan' } }));
    expect(v.dropped).toEqual([]);
    expect(v.unchecked).toBe(1);
  });
});

/** Trang 3 của báo cáo hợp nhất Q3/2026 của Hòa Phát: lớp chữ hỏng, số không đọc được; ảnh trang thật in 78.615.048.528.530. */
const HPG_GARBLED = 'Vay vd ng thu€ tdi chinh ngdn h4n 7B.6l5.O48.s28.53O Vay vd ng thu€ tdi chinh dai h4n 2l.4S6.l2O.7B9.@ Chi phi tdi chinh ph4i tr4 l.2$ 8.@';

describe('page: a garbled text layer counts as a scan (note 2)', () => {
  it('recognizes the Hòa Phát layer as garbled and a normal statements page as readable', () => {
    expect(garbled(HPG_GARBLED)).toBe(true);
    expect(garbled('Vay và nợ thuê tài chính ngắn hạn 78.615.048.528.530 Vay dài hạn 21.456.120.789.100 Chi phí tài chính 1.234.567.890')).toBe(false);
    expect(garbled('')).toBe(true);
  });

  it('the figure on a garbled page is kept, not failed, and counted as unchecked', async () => {
    const f = [fig('Vay và nợ thuê tài chính ngắn hạn', 78615.0485, 'Q3/2026')];
    const files = { 'https://hoaphat.com.vn/bctc-q3-2026.pdf': doc([page('mục lục'), page('bảng cân đối'), page('tài sản'), HPG_GARBLED, page('nguồn vốn')]) };
    const v = await checkPages(f, [{ title: 'BCTC hợp nhất Q3/2026', url: 'https://hoaphat.com.vn/bctc-q3-2026.pdf#page=4', page: 4 }], reader(files));
    expect(v.dropped).toEqual([]);
    expect(v.figures).toHaveLength(1);
    expect(v.unchecked).toBe(1);
  });

  it('an item with a figure on a garbled page gets the note "bản quét, chưa kiểm số trên trang"', async () => {
    const item: aop.DossierItem = { elementId: 'E7', status: 'sourced', summary: 'Vay ngắn hạn theo thuyết minh.', figures: [fig('Vay ngắn hạn', 78615.0485, 'Q3/2026')], sources: [{ title: 'BCTC', url: 'https://hoaphat.com.vn/bctc-q3-2026.pdf#page=4', page: 4 }] };
    const files = { 'https://hoaphat.com.vn/bctc-q3-2026.pdf': doc([page('a'), page('b'), page('c'), HPG_GARBLED]) };
    const out = await pagedItems([item], reader(files));
    expect(out.items[0].summary).toContain(SCAN_NOTE);
    expect(out.items[0].figures).toHaveLength(1);
    expect(out.dropped).toEqual([]);
  });

  it('with a garbled page in the file, a figure absent from the readable pages is not dropped (it may be on the garbled one)', async () => {
    const files = { [BMP_AR]: doc([page('a 111'), HPG_GARBLED, page('c 222')]) };
    const v = await checkPages([fig('Doanh thu', 999.9, '2025')], [{ title: 'x', url: `${BMP_AR}#page=1`, page: 1 }], reader(files));
    expect(v.dropped).toEqual([]);
  });
});

describe('fetchPages (the real reader, with a fake network and a fake PDF extractor)', () => {
  const res = (body: string, type: string, ok = true): Response => new Response(body, { status: ok ? 200 : 404, headers: { 'content-type': type } });
  const fetchOf = (r: Response): typeof fetch => (async () => r) as unknown as typeof fetch;

  it('turns a PDF into text pages and remembers the file', async () => {
    let calls = 0;
    const read = fetchPages((async () => (calls++, res('x', 'application/pdf'))) as unknown as typeof fetch, async () => ['một', 'hai']);
    const a = await read('https://x.vn/a.pdf');
    await read('https://x.vn/a.pdf');
    expect(calls).toBe(1);
    expect(a?.kind === 'text' && a.pages).toBe(2);
    expect(a?.kind === 'text' && (await a.read(2))).toBe('hai');
  });

  it('a PDF without any text is a scan; a failed download or an HTML page is null', async () => {
    expect(await fetchPages(fetchOf(res('x', 'application/pdf')), async () => ['', ' '])('https://x.vn/s.pdf')).toEqual({ kind: 'scan' });
    expect(await fetchPages(fetchOf(res('no', 'text/html', false)), async () => ['a'])('https://x.vn/n.pdf')).toBeNull();
    expect(await fetchPages(fetchOf(res('<p>', 'text/html')), async () => ['a'])('https://x.vn/page')).toBeNull();
  });
});

describe('sourced_or_asked: a number in the words must be on the cited page, in figures, or in the basis', () => {
  const sentence = 'Nhu cầu vàng Việt Nam năm 2023 là 15,1 tấn. Nhu cầu đầu tư là 945,6 tấn.';
  const item = (summary: string): aop.DossierItem => ({ elementId: 'B1', status: 'sourced', summary, figures: [fig('Nhu cầu đầu tư', 945.6, '2023', 'tấn')], sources: [{ title: 'WGC', url: `${PNJ_WGC}#page=2`, page: 2 }] });

  it('PNJ B1: the sentence with 15,1 tấn, printed on no page of the whole file, is cut and the cut is said', async () => {
    const files = { [PNJ_WGC]: doc([page('a 1.200'), page('đầu tư 945,6'), page('b 2.001')]) };
    const out = await askedPages([item(sentence)], new Book(reader(files)));
    expect(out.touched).toEqual(['B1']);
    expect(out.items[0].summary).toContain('Nhu cầu đầu tư là 945,6 tấn.');
    expect(out.items[0].summary).not.toContain('15,1');
    expect(out.items[0].summary).toContain('Một câu');
  });

  it('keeps the sentence when the number is on any page of the file, when the file cannot be read, or when a page is a scan', async () => {
    const onPage = { [PNJ_WGC]: doc([page('a 15,1'), page('b'), page('c')]) };
    expect((await askedPages([item(sentence)], new Book(reader(onPage)))).touched).toEqual([]);
    expect((await askedPages([item(sentence)], new Book(reader({})))).touched).toEqual([]);
    const withScan = { [PNJ_WGC]: doc([page('a'), HPG_GARBLED, page('c')]) };
    expect((await askedPages([item(sentence)], new Book(reader(withScan)))).touched).toEqual([]);
  });

  it('an inferred line may only repeat numbers that its basis lines carry', () => {
    const basis: aop.DossierItem = { elementId: 'B1', status: 'sourced', summary: 'Nhu cầu 380.000 tấn năm 2025.', figures: [fig('Sản lượng', 380000, '2025', 'tấn')], sources: [{ title: 's', url: 'https://x.vn/a' }] };
    const inferred: aop.DossierItem = { elementId: 'B2', status: 'inferred', basis: ['B1'], summary: 'Cầu tăng theo sản lượng 380.000 tấn. Mức tiêu thụ thực tế là 91.234 tấn.' };
    const out = askedItems([basis, inferred]);
    expect(out.touched).toEqual(['B2']);
    expect(out.items[0].summary).toContain('380.000 tấn');
    expect(out.items[0].summary).not.toContain('91.234');
  });

  it('a figure kept in a small unit may be written in a bigger one in the words (15.000.000 đồng as 15 triệu đồng, 7.600 tỷ as 7,6 nghìn tỷ), and the other way round', () => {
    const basis: aop.DossierItem = { elementId: 'C5', status: 'sourced', summary: 'x', figures: [fig('Lương tối thiểu', 15000000, '2026', 'đồng'), fig('Vốn', 750, '2026', 'triệu đồng')], sources: [{ title: 's', url: 'https://x.vn/a' }] };
    const inferred: aop.DossierItem = { elementId: 'B2', status: 'inferred', basis: ['C5'], summary: 'Lương khoảng 15 triệu đồng một tháng. Vốn gần 0,75 tỷ đồng.' };
    expect(askedItems([basis, inferred]).touched).toEqual([]);
  });

  it('a sentence that writes its arithmetic from grounded figures is left alone', () => {
    const basis: aop.DossierItem = { elementId: 'B1', status: 'sourced', summary: 'x', figures: [fig('Sản lượng', 380000, '2025', 'tấn')], sources: [{ title: 's', url: 'https://x.vn/a' }] };
    const inferred: aop.DossierItem = { elementId: 'B2', status: 'inferred', basis: ['B1'], summary: 'Nhà ở: 380.000 x 70% = 266.000 tấn.' };
    expect(askedItems([basis, inferred]).touched).toEqual([]);
  });
});

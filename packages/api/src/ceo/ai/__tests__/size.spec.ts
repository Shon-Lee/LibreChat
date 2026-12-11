import { aop } from 'librechat-data-provider';
import type { CeoAiClient } from '../types';
import { hasSizeSign, readSizeSigns } from '../size';
import { readWebsite } from '../website';
import { CeoAiError } from '../types';

const page = (title: string, body: string, nav = ''): string =>
  `<html><head><title>${title}</title></head><body><nav>${nav}</nav><main>${body}</main></body></html>`;

/** A listed company: a ticker on the page and an investor-relations link, but no staff or revenue figure. */
const LISTED = page(
  'Công ty Cổ phần Vàng Bạc Mẫu',
  '<p>Công ty Cổ phần Vàng Bạc Mẫu chuyên chế tác và bán lẻ trang sức.</p><p>Mã chứng khoán: VBM (HOSE)</p>',
  '<a href="/quan-he-co-dong">Quan hệ cổ đông</a><a href="/san-pham">Sản phẩm</a>',
);

/** A chain that states a count of stores and nothing about staff or money. */
const CHAIN = page('Bánh Mì Hạt Dẻ', '<p>Bánh Mì Hạt Dẻ làm bánh mì tươi mỗi ngày, hệ thống 400 cửa hàng trên cả nước.</p>');

/** A small shop: no sign of size at all. */
const SHOP = page('Tiệm Hoa Nhài', '<p>Tiệm Hoa Nhài bán hoa tươi và quà tặng tại quận 3, giao trong ngày.</p>');

const rules = (html: string) => ({ ...aop.inferIntakeFromWebsiteHtml('example.vn', html) });

/** A model that never answers in time, so the rules reading is the one returned and carries the size signs. */
const slow: CeoAiClient = {
  json: async () => {
    throw new CeoAiError('CEO_AI_TIMEOUT', '');
  },
  text: async () => {
    throw new CeoAiError('CEO_AI_TIMEOUT', '');
  },
};

const read = async (html: string) => {
  const fetchImpl = (async () => new Response(html, { status: 200, headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch;
  const out = await readWebsite({
    url: 'https://example.vn/',
    host: 'example.vn',
    input: 'example.vn',
    fetchImpl,
    blockedHost: async () => null,
    rules,
    ai: slow,
  });
  if (out.kind !== 'ok') throw new Error('expected ok');
  return out;
};

describe('readSizeSigns', () => {
  it('sees a listing from the exchange, the ticker or an investor link', () => {
    expect(readSizeSigns('Cổ phiếu niêm yết trên HOSE').listed).toBe(true);
    expect(readSizeSigns('Mã chứng khoán: ABC').listed).toBe(true);
    expect(readSizeSigns('Mã CK ABC').listed).toBe(true);
    expect(readSizeSigns('Quan hệ cổ đông').listed).toBe(true);
    expect(readSizeSigns('Thông tin', '<a href="/investor-relations">IR</a>').listed).toBe(true);
    expect(readSizeSigns('Thông tin', '<a href="/x">Nhà đầu tư</a>').listed).toBe(true);
  });

  it('does not take a garden hose, or a call for investors, for a listing', () => {
    expect(readSizeSigns('Vòi hose tưới vườn 20m').listed).toBe(false);
    expect(readSizeSigns('Chúng tôi đang tìm nhà đầu tư thiên thần cho dự án').listed).toBe(false);
  });

  it('sees a group, but not a kind of customer', () => {
    expect(readSizeSigns('Tập đoàn Mẫu là tập đoàn đa ngành').group).toBe(true);
    expect(readSizeSigns('Chúng tôi phục vụ các tập đoàn lớn').group).toBe(false);
  });

  it('reads stated counts as written, the largest of each kind, with the floor mark', () => {
    const s = readSizeSigns('Hệ thống 400 cửa hàng, 12 chi nhánh. Hơn 3.000 nhân viên và 2 nhà máy.');
    const by = (k: string) => s.hints.find((h) => h.kind === k);
    expect(by('stores')).toMatchObject({ value: 400, floor: false });
    expect(by('branches')).toMatchObject({ value: 12 });
    expect(by('staff')).toMatchObject({ value: 3000, floor: true });
    expect(by('factories')).toMatchObject({ value: 2 });
    expect(by('stores')?.quote).toContain('400 cửa hàng');
  });

  it('does not take a year, or a label without a count, for a count', () => {
    expect(readSizeSigns('Thành lập năm 2005 cơ sở đầu tiên').hints).toEqual([]);
    expect(readSizeSigns('Danh sách cửa hàng gần bạn').hints).toEqual([]);
  });

  it('reads a stated annual revenue in billions, and ignores a claim made for customers', () => {
    expect(readSizeSigns('Doanh thu năm 2023 đạt 35.000 tỷ đồng.').revenue?.billions).toBe(35000);
    expect(readSizeSigns('Doanh thu hơn 1,2 nghìn tỷ đồng').revenue?.billions).toBe(1200);
    expect(readSizeSigns('Doanh thu khoảng 85 tỷ').revenue?.billions).toBe(85);
    expect(readSizeSigns('Giúp tăng doanh thu 30 tỷ cho khách hàng').revenue).toBeUndefined();
  });

  it('shows no sign on a small shop page', () => {
    expect(hasSizeSign(readSizeSigns('Tiệm hoa tươi tại quận 3, giao trong ngày.'))).toBe(false);
  });
});

describe('website ingest and the size of the company', () => {
  it('a listed page with a ticker and an investor link is marked listed and leaves staff and revenue unknown', async () => {
    const out = await read(LISTED);
    expect(out.ai?.size).toMatchObject({ listed: true });
    expect(out.facts.staff.value).toBeNull();
    expect(out.facts.revenue.value).toBeNull();
    expect(aop.showsSize(aop.websiteScaleHints(out.ai))).toBe(true);
  });

  it('a page that states "hệ thống 400 cửa hàng" carries that as a scale hint with its words, and guesses no staff', async () => {
    const out = await read(CHAIN);
    expect(out.ai?.scaleHints).toEqual([expect.objectContaining({ kind: 'stores', value: 400 })]);
    expect(out.ai?.scaleHints?.[0].quote).toContain('400 cửa hàng');
    expect(out.facts.staff.value).toBeNull();
    expect(aop.showsSize(aop.websiteScaleHints(out.ai))).toBe(true);
  });

  it('a page that states staff and revenue uses the figures with their source', async () => {
    const html = page('Tập đoàn Mẫu', '<p>Tập đoàn Mẫu có hơn 3.000 nhân viên. Doanh thu năm 2023 đạt 35.000 tỷ đồng.</p>');
    const out = await read(html);
    expect(out.facts.staff).toMatchObject({ value: 3000 });
    expect(out.facts.staff.source).toContain(aop.AI_WEBSITE_SOURCE);
    expect(out.facts.revenue).toMatchObject({ value: 35000 });
    expect(out.facts.revenue.source).toContain(aop.AI_WEBSITE_SOURCE);
    expect(out.ai?.size).toMatchObject({ group: true });
  });

  it('a small shop page still gets no size sign, so the industry guess stays allowed', async () => {
    const out = await read(SHOP);
    expect(out.ai?.size).toBeUndefined();
    expect(out.ai?.scaleHints).toBeUndefined();
    expect(aop.showsSize(aop.websiteScaleHints(out.ai))).toBe(false);
  });
});

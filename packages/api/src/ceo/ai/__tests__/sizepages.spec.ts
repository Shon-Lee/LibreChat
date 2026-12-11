import { aop } from 'librechat-data-provider';
import type { CeoAiClient } from '../types';
import { readSizeSigns, readSiteSigns } from '../size';
import { findSizeSubpages } from '../html';
import { readWebsite } from '../website';
import { CeoAiError } from '../types';

const page = (title: string, body: string, nav = ''): string =>
  `<html><head><title>${title}</title></head><body><nav>${nav}</nav><main>${body}</main></body></html>`;

const rules = (html: string) => ({ ...aop.inferIntakeFromWebsiteHtml('example.vn', html) });

/** The model never answers in time, so the rules reading is returned and carries the size signs. */
const slow: CeoAiClient = {
  json: async () => {
    throw new CeoAiError('CEO_AI_TIMEOUT', '');
  },
  text: async () => {
    throw new CeoAiError('CEO_AI_TIMEOUT', '');
  },
};

const html = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'text/html' } });

/** A site made of pages by path; an unknown path is a 404. `asked` records every path requested. */
function site(pages: Record<string, string>, asked: string[] = []): typeof fetch {
  return (async (input: string | URL | Request) => {
    const path = new URL(String(input instanceof Request ? input.url : input)).pathname;
    asked.push(path);
    return path in pages ? html(pages[path]) : new Response('no', { status: 404 });
  }) as unknown as typeof fetch;
}

const read = async (fetchImpl: typeof fetch, extra: { fetchBudgetMs?: number } = {}) => {
  const out = await readWebsite({
    url: 'https://example.vn/',
    host: 'example.vn',
    input: 'example.vn',
    fetchImpl,
    blockedHost: async () => null,
    rules,
    ai: slow,
    ...extra,
  });
  if (out.kind !== 'ok') throw new Error('expected ok, got ' + out.kind);
  return out;
};

describe('the home page itself', () => {
  it('a thin home page whose footer says "Công ty Cổ phần" and gives a stock code is listed, and no linked page is needed', async () => {
    const asked: string[] = [];
    const home = page(
      'Mẫu',
      '<p>Chào mừng.</p><footer><p>Công ty Cổ phần Mẫu</p><p>Giấy CNĐKDN số 0301234567</p><p>Stock code: VBM</p></footer>',
      '<a href="/gioi-thieu">Giới thiệu</a><a href="/he-thong-cua-hang">Hệ thống cửa hàng</a>',
    );
    const out = await read(site({ '/': home, '/gioi-thieu': page('Giới thiệu', '<p>Chúng tôi.</p>') }, asked));
    expect(out.ai?.size).toMatchObject({ listed: true });
    expect(out.ai?.size?.url).toBeUndefined();
    expect(out.facts.staff.value).toBeNull();
    expect(asked).not.toContain('/he-thong-cua-hang');
  });

  it('reads the ticker and the staff count from JSON-LD, and words kept only in attributes', () => {
    const ld = (o: object) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
    const withLd = page('Mẫu', '<p>Xin chào</p>') + ld({ '@type': 'Organization', legalName: 'Công ty Cổ phần Mẫu', tickerSymbol: 'HOSE: VBM', numberOfEmployees: { '@type': 'QuantitativeValue', value: 2500 } });
    const s = readSizeSigns('Xin chào', withLd);
    expect(s.listed).toBe(true);
    expect(s.hints).toEqual([expect.objectContaining({ kind: 'staff', value: 2500, floor: false })]);
    expect(readSizeSigns('Xin chào', '<img alt="Hệ thống 400 cửa hàng trên cả nước" src="a.png">').hints[0]).toMatchObject({
      kind: 'stores',
      value: 400,
    });
    expect(readSizeSigns('Xin chào', '<a href="https://ir.example.vn/">Thông tin</a>').listed).toBe(true);
    expect(readSizeSigns('Mã cổ phiếu: ABC').listed).toBe(true);
    expect(readSizeSigns('Công ty Cổ phần Mẫu. Giấy CNĐKDN số 0301234567').listed).toBe(false);
  });
});

describe('linked pages when the home page shows no size', () => {
  it('a thin home page linking to an investor page that names the exchange is listed, with that page as the source', async () => {
    const asked: string[] = [];
    const home = page('Mẫu', '<p>Chào mừng.</p>', '<a href="/cong-bo-thong-tin">Công bố thông tin</a><a href="/san-pham">Sản phẩm</a>');
    const out = await read(
      site({ '/': home, '/cong-bo-thong-tin': page('Công bố thông tin', '<p>Cổ phiếu niêm yết trên HOSE từ năm 2009.</p>') }, asked),
    );
    expect(asked).toContain('/cong-bo-thong-tin');
    expect(out.ai?.size).toMatchObject({ listed: true, url: 'https://example.vn/cong-bo-thong-tin' });
    expect(out.facts.staff.value).toBeNull();
    expect(out.facts.revenue.value).toBeNull();
    expect(aop.showsSize(aop.websiteScaleHints(out.ai))).toBe(true);
  });

  it('a thin home page linking to a store page with a count carries the count and the page it came from', async () => {
    const home = page('Mẫu', '<p>Chào mừng.</p>', '<a href="/he-thong-cua-hang">Hệ thống cửa hàng</a>');
    const out = await read(site({ '/': home, '/he-thong-cua-hang': page('Cửa hàng', '<p>Hệ thống 400 cửa hàng trên cả nước.</p>') }));
    expect(out.ai?.scaleHints).toEqual([
      expect.objectContaining({ kind: 'stores', value: 400, url: 'https://example.vn/he-thong-cua-hang' }),
    ]);
    expect(out.ai?.scaleHints?.[0].quote).toContain('400 cửa hàng');
    expect(out.facts.staff.value).toBeNull();
    expect(aop.showsSize(aop.websiteScaleHints(out.ai))).toBe(true);
  });

  it('a stated staff figure on a linked page is used with that page named in its source', async () => {
    const home = page('Mẫu', '<p>Chào mừng.</p>', '<a href="/gioi-thieu">Giới thiệu</a>');
    const out = await read(site({ '/': home, '/gioi-thieu': page('Giới thiệu', '<p>Mẫu có hơn 3.000 nhân viên.</p>') }));
    expect(out.facts.staff).toMatchObject({ value: 3000 });
    expect(out.facts.staff.source).toContain('https://example.vn/gioi-thieu');
  });

  it('a small shop with an about page that shows nothing is still guessed by industry', async () => {
    const home = page('Tiệm Hoa Nhài', '<p>Tiệm Hoa Nhài bán hoa tươi tại quận 3.</p>', '<a href="/gioi-thieu">Giới thiệu</a><a href="/cua-hang">Cửa hàng</a>');
    const asked: string[] = [];
    const out = await read(
      site({ '/': home, '/gioi-thieu': page('Giới thiệu', '<p>Chúng tôi trồng hoa.</p>'), '/cua-hang': page('Cửa hàng', '<p>Số 5 quận 3.</p>') }, asked),
    );
    expect(asked).toContain('/cua-hang');
    expect(out.ai?.size).toBeUndefined();
    expect(out.ai?.scaleHints).toBeUndefined();
    expect(aop.showsSize(aop.websiteScaleHints(out.ai))).toBe(false);
  });

  it('a page that gives no text at all (rendered by script) shows no sign, so the labelled guess stays', async () => {
    const shell = '<html><head><title>App</title></head><body><div id="root"></div><script src="/app.js"></script></body></html>';
    const out = await read(site({ '/': shell }));
    expect(out.ai?.size).toBeUndefined();
    expect(aop.showsSize(aop.websiteScaleHints(out.ai))).toBe(false);
  });

  it('a linked page that does not answer in time leaves the home page reading, inside the budget', async () => {
    const home = page('Mẫu', '<p>Chào mừng.</p>', '<a href="/he-thong-cua-hang">Hệ thống cửa hàng</a><a href="/gioi-thieu">Giới thiệu</a>');
    // Honors the abort signal, as a real fetch does.
    const hangs: typeof fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (new URL(String(input)).pathname === '/') return html(home);
      return new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    }) as unknown as typeof fetch;
    const started = Date.now();
    const out = await read(hangs, { fetchBudgetMs: 1200 });
    expect(Date.now() - started).toBeLessThan(2500);
    expect(out.profile.name).toContain('Mẫu');
    expect(out.ai?.size).toBeUndefined();
  });

  it('never waits past the budget even when a fetch ignores the abort signal', async () => {
    const home = page('Mẫu', '<p>Chào mừng.</p>', '<a href="/he-thong-cua-hang">Hệ thống cửa hàng</a>');
    const stuck: typeof fetch = (async (input: string | URL | Request) => {
      if (new URL(String(input)).pathname === '/') return html(home);
      return new Promise(() => undefined);
    }) as unknown as typeof fetch;
    const started = Date.now();
    const out = await read(stuck, { fetchBudgetMs: 1200 });
    expect(Date.now() - started).toBeLessThan(2500);
    expect(out.profile.name).toContain('Mẫu');
  });
});

describe('findSizeSubpages', () => {
  const nav = [
    '<a href="/gioi-thieu">Giới thiệu</a>',
    '<a href="/he-thong-cua-hang">Hệ thống cửa hàng</a>',
    '<a href="/cong-bo-thong-tin">Công bố thông tin</a>',
    '<a href="/tin-tuc">Tin tức</a>',
    '<a href="https://other.example/investor">Investors</a>',
    '<a href="/tuyen-dung">Tuyển dụng</a>',
  ].join('');

  it('picks the investor, store and about pages of the same site, three at most, and skips pages already fetched', () => {
    const all = findSizeSubpages(page('x', '', nav), 'https://example.vn/');
    expect(all).toEqual([
      'https://example.vn/cong-bo-thong-tin',
      'https://example.vn/he-thong-cua-hang',
      'https://example.vn/gioi-thieu',
    ]);
    expect(findSizeSubpages(page('x', '', nav), 'https://example.vn/', ['https://example.vn/gioi-thieu'])).toEqual([
      'https://example.vn/cong-bo-thong-tin',
      'https://example.vn/he-thong-cua-hang',
    ]);
  });

  it('finds links in the embedded data of a page rendered by script', () => {
    const shell = '<html><body><script id="__NEXT_DATA__">{"menu":[{"url":"https://example.vn/quan-he-nha-dau-tu/"},{"url":"https://cdn.example.vn/a.png"}]}</script></body></html>';
    expect(findSizeSubpages(shell, 'https://example.vn/')).toEqual(['https://example.vn/quan-he-nha-dau-tu/']);
  });
});

describe('readSiteSigns', () => {
  it('keeps the largest count of each kind and the address of the page it was found on', () => {
    const s = readSiteSigns([
      { url: 'https://example.vn/', text: 'Hơn 50 cửa hàng', html: '' },
      { url: 'https://example.vn/he-thong', text: 'Hệ thống 400 cửa hàng', html: '' },
    ]);
    expect(s.hints).toEqual([expect.objectContaining({ kind: 'stores', value: 400, url: 'https://example.vn/he-thong' })]);
  });
});

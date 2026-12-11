import { aop } from 'librechat-data-provider';
import type { ResearchCall, ResearchClient } from '../client';
import type { PageReader } from '../sources';
import type { OwnSite } from '../site';
import {
  MAX_POSTS,
  REPORT_DATE,
  brandHosts,
  brandLabel,
  compact,
  discover,
  kindOfLink,
  linksOf,
  ownBlock,
  pageDate,
  parseDate,
  postsOf,
  readOwnSite,
  reportPages,
} from '../site';
import { createMemoryResearchStore } from '../store';
import { startResearch } from '../pipeline';
import { UNDATED } from '../dated';

const NOW = new Date('2026-12-11T00:00:00Z');
const HOME = 'https://acme.vn/vi/';

const home = `<html><head><title>Acme Foods</title></head><body>
<nav><a href="/vi/gioi-thieu">Giới thiệu</a><a href="/vi/he-thong-phan-phoi">Hệ thống phân phối</a><a href="/vi/tin-tuc">Tin tức</a>
<a href="/vi/tuyen-dung">Tuyển dụng</a><a href="/vi/lien-he">Liên hệ</a><a href="/en/about-us">About us</a>
<a href="https://acmebeauty.vn/">Acme Beauty</a><a href="https://www.facebook.com/acme">Facebook</a><a href="https://unrelated.com/">Đối tác</a>
<a href="/files/bao-cao-phat-trien-ben-vung-2024.pdf">Báo cáo phát triển bền vững 2024</a>
<a href="/files/bao-cao-phat-trien-ben-vung-2025.pdf">Báo cáo phát triển bền vững 2025</a></nav>
<p>Acme có 3 nhà máy và hơn 40 cửa hàng trên cả nước.</p></body></html>`;

const about = `<html><head><title>Giới thiệu Acme</title></head><body><h1>Về chúng tôi</h1><p>Acme thành lập năm 1990, tầm nhìn đến năm 2030 là trở thành thương hiệu hàng đầu.</p><p>Hiện có 1.200 nhân viên và 3 nhà máy.</p></body></html>`;
const stores = `<html><head><title>Hệ thống phân phối</title></head><body><p>Có mặt tại 65 quốc gia và 4.500 điểm bán trong nước.</p></body></html>`;

const news = `<html><body><h1>Tin tức</h1>
<div><a href="/vi/tin-tuc/acme-khai-truong-nha-may-moi-tai-khu-cong-nghiep">Acme khai trương nhà máy mới tại khu công nghiệp</a> <span>05/03/2026</span></div>
<div><a href="/vi/tin-tuc/acme-ky-hop-dong-xuat-khau-sang-nhat-ban">Acme ký hợp đồng xuất khẩu sang Nhật Bản</a> <span>20/11/2026</span></div>
<div><a href="/vi/tin-tuc/acme-tham-du-trien-lam-quoc-te-lan-thu-ba">Acme tham dự triển lãm quốc tế lần thứ ba</a> <span>02/09/2025</span></div>
<div><a href="/vi/tin-tuc/acme-cong-bo-ket-qua-kinh-doanh-quy-ba">Acme công bố kết quả kinh doanh quý ba</a> <span>10/11/2026</span></div>
<div><a href="/vi/tin-tuc/acme-nhan-giai-thuong-chat-luong-cua-nam">Acme nhận giải thưởng chất lượng của năm</a></div>
<div><a href="/vi/tin-tuc/acme-tuyen-sinh-chuong-trinh-thuc-tap">Acme tuyển sinh chương trình thực tập</a> <span>15/12/2030</span></div>
<a href="/vi/tin-tuc?page=2">2</a><a href="/vi/tin-tuc/trang-2">Trang 2</a><a href="/vi/lien-he">Liên hệ</a>
</body></html>`;

const post = (date: string | null, body: string): string =>
  `<html><head><title>Bài tin</title>${date ? `<meta property="article:published_time" content="${date}">` : ''}</head><body><p>${body}</p></body></html>`;

const brand = `<html><head><title>Acme Beauty</title></head><body><a href="/pages/about-us">About us</a><a href="/pages/he-thong-cua-hang">Hệ thống cửa hàng</a><p>Acme Beauty có 25 cửa hàng.</p></body></html>`;
const brandAbout = `<html><body><p>Acme Beauty được lập năm 2012 với 300 nhân viên.</p></body></html>`;
const brandStores = `<html><body><p>Hệ thống 25 cửa hàng tại 12 tỉnh thành.</p></body></html>`;

const PAGES: Record<string, string> = {
  'https://acme.vn/vi/': home,
  'https://acme.vn/vi/gioi-thieu': about,
  'https://acme.vn/vi/he-thong-phan-phoi': stores,
  'https://acme.vn/vi/tin-tuc': news,
  'https://acme.vn/vi/tin-tuc/acme-khai-truong-nha-may-moi-tai-khu-cong-nghiep': post('2026-03-05T08:00:00+07:00', 'Nhà máy mới có công suất 20.000 tấn mỗi năm.'),
  'https://acme.vn/vi/tin-tuc/acme-ky-hop-dong-xuat-khau-sang-nhat-ban': post('2026-11-20', 'Hợp đồng trị giá 12 triệu đô la.'),
  'https://acme.vn/vi/tin-tuc/acme-tham-du-trien-lam-quoc-te-lan-thu-ba': post('2025-09-02', 'Triển lãm có 300 gian hàng.'),
  'https://acme.vn/vi/tin-tuc/acme-cong-bo-ket-qua-kinh-doanh-quy-ba': post('2026-11-10', 'Doanh thu quý ba tăng 12%.'),
  'https://acme.vn/vi/tin-tuc/acme-nhan-giai-thuong-chat-luong-cua-nam': post(null, 'Giải thưởng chất lượng.'),
  'https://acmebeauty.vn/': brand,
  'https://acmebeauty.vn/pages/about-us': brandAbout,
  'https://acmebeauty.vn/pages/he-thong-cua-hang': brandStores,
};

const asked: string[] = [];
const fetchImpl = (async (input: RequestInfo | URL) => {
  const url = String(input);
  asked.push(url);
  const html = PAGES[url];
  return html === undefined
    ? new Response('not found', { status: 404, headers: { 'content-type': 'text/html' } })
    : new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
}) as typeof fetch;

const deps = { fetchImpl, blockedHost: async () => null };
const options = { maxPages: 14, deadline: Date.now() + 60_000, now: NOW };

describe('discovering the pages of the company\'s own site', () => {
  const links = linksOf(home, HOME);

  it('finds the about, distribution, news and report pages, skips jobs, contact and the English twin, and takes the newest report', () => {
    const t = discover(links, HOME);
    expect(t.about).toEqual(['https://acme.vn/vi/gioi-thieu']);
    expect(t.stores).toEqual(['https://acme.vn/vi/he-thong-phan-phoi']);
    expect(t.news).toEqual(['https://acme.vn/vi/tin-tuc']);
    expect(t.report).toEqual(['https://acme.vn/files/bao-cao-phat-trien-ben-vung-2025.pdf']);
  });

  it('classifies by the path first and the link text second', () => {
    const at = (url: string, text = ''): ReturnType<typeof kindOfLink> => kindOfLink({ url, text, near: '' }, HOME);
    expect(at('https://acme.vn/vn/vision')).toBe('about');
    expect(at('https://acme.vn/vn/news/year/2026/')).toBe('news');
    expect(at('https://acme.vn/vn/stores')).toBe('stores');
    expect(at('https://acme.vn/p/12', 'Giới thiệu công ty')).toBe('about');
    expect(at('https://acme.vn/vi/tuyen-dung')).toBeUndefined();
    expect(at('https://acme.vn/files/x.pdf', 'Hình sản phẩm')).toBeUndefined();
  });

  it('finds another domain of the same brand and none of the social networks or unrelated sites', () => {
    expect(brandHosts(links, HOME)).toEqual(['https://acmebeauty.vn/']);
    expect(brandLabel('www.shop.acme.com.vn')).toBe('acme');
  });

  it('reads the links an embedded script carries when the page has no anchors', () => {
    const spa = '<html><script>{"menu":[{"url":"/vi/gioi-thieu"},{"href":"/vi/he-thong-phan-phoi"}]}</script></html>';
    const t = discover(linksOf(spa, HOME), HOME);
    expect(t.about).toHaveLength(1);
    expect(t.stores).toHaveLength(1);
  });
});

describe('dates a page states', () => {
  it('reads the usual Vietnamese and English forms and refuses a date in the future or one that does not exist', () => {
    expect(parseDate('Ngày 5 tháng 3 năm 2026', NOW)).toBe('2026-03-05');
    expect(parseDate('05/03/2026', NOW)).toBe('2026-03-05');
    expect(parseDate('2026-11-20T08:00:00+07:00', NOW)).toBe('2026-11-20');
    expect(parseDate('5 tháng 3, 2026', NOW)).toBe('2026-03-05');
    expect(parseDate('March 5, 2026', NOW)).toBe('2026-03-05');
    expect(parseDate('https://x.example.vn/2026/04/12/bai-viet', NOW)).toBe('2026-04-12');
    expect(parseDate('15/12/2030', NOW)).toBeUndefined();
    expect(parseDate('31/02/2026', NOW)).toBeUndefined();
    expect(parseDate('không có ngày', NOW)).toBeUndefined();
  });

  it('takes the date from the meta tags, then the time tag, then the top of the text; a page with none has none', () => {
    expect(pageDate(post('2026-03-05T08:00:00+07:00', 'x'), NOW)).toBe('2026-03-05');
    expect(pageDate('<html><body><time datetime="2026-04-01">1 tháng 4</time><p>x</p></body></html>', NOW)).toBe('2026-04-01');
    expect(pageDate('<html><body><p>Đăng ngày 07/05/2026</p></body></html>', NOW)).toBe('2026-05-07');
    expect(pageDate(post(null, 'Giải thưởng'), NOW)).toBeUndefined();
  });
});

describe('the news list', () => {
  const list = 'https://acme.vn/vi/tin-tuc';

  it('gives the posts newest first, undated ones after the dated ones, with no pagination, contact page or future date', () => {
    const posts = postsOf(news, list, NOW);
    expect(posts.map((p) => p.date)).toEqual(['2026-11-20', '2026-11-10', '2026-03-05', '2025-09-02', undefined, undefined]);
    expect(posts.every((p) => !/page=|trang-2|lien-he/.test(p.url))).toBe(true);
  });
});

describe('reading the own site without a model', () => {
  beforeEach(() => {
    asked.length = 0;
  });

  it('opens the about, distribution and news pages, the newest posts first, the other brand domain and its pages', async () => {
    const site = await readOwnSite('acme.vn/vi/', deps, options);
    expect(site).not.toBeNull();
    const kinds = (site?.pages ?? []).map((p) => `${p.kind}:${p.url.replace('https://', '')}`);
    expect(kinds).toContain('about:acme.vn/vi/gioi-thieu');
    expect(kinds).toContain('stores:acme.vn/vi/he-thong-phan-phoi');
    expect(kinds).toContain('news:acme.vn/vi/tin-tuc');
    expect(kinds).toContain('brand:acmebeauty.vn/');
    expect(kinds).toContain('brand:acmebeauty.vn/pages/about-us');
    expect(kinds).toContain('brand:acmebeauty.vn/pages/he-thong-cua-hang');
    const posts = (site?.pages ?? []).filter((p) => p.kind === 'post');
    expect(posts.map((p) => p.date)).toEqual(['2026-11-20', '2026-11-10', '2026-03-05', '2025-09-02', UNDATED]);
    // Thứ tự trong khối: giới thiệu, phân phối, tên miền khác, danh sách tin, rồi bài.
    expect((site?.pages ?? []).map((p) => p.kind)).toEqual(['about', 'about', 'stores', 'brand', 'brand', 'brand', 'news', 'post', 'post', 'post', 'post', 'post']);
  });

  it('never opens a job, contact or English page, nor a page of a social network', async () => {
    await readOwnSite('https://acme.vn/vi/', deps, options);
    expect(asked.some((u) => /tuyen-dung|lien-he|about-us$|facebook/.test(u) && !u.includes('acmebeauty'))).toBe(false);
  });

  it('keeps the page budget, and a smaller budget drops the posts first', async () => {
    const small = await readOwnSite('https://acme.vn/vi/', deps, { ...options, maxPages: 5 });
    expect(asked.length).toBeLessThanOrEqual(5);
    expect(small?.pages.some((p) => p.kind === 'about')).toBe(true);
    expect(small?.pages.filter((p) => p.kind === 'post').length).toBeLessThan(MAX_POSTS);
    asked.length = 0;
    expect(await readOwnSite('https://acme.vn/vi/', deps, { ...options, maxPages: 0 })).toBeNull();
    expect(asked).toEqual([]);
  });

  it('a page without a date stays "không rõ ngày"; a dated post carries its own date', async () => {
    const site = await readOwnSite('https://acme.vn/vi/', deps, options);
    expect(site?.pages.find((p) => p.url.endsWith('gioi-thieu'))?.date).toBe(UNDATED);
    expect(site?.pages.find((p) => p.url.endsWith('quy-ba'))?.date).toBe('2026-11-10');
    expect(site?.pages.find((p) => p.url.endsWith('cua-nam'))?.date).toBe(UNDATED);
  });

  it('every opened address is reported, and a home page that cannot be read gives null', async () => {
    const site = await readOwnSite('https://acme.vn/vi/', deps, options);
    expect(site?.opened).toEqual(expect.arrayContaining(['https://acme.vn/vi/gioi-thieu', 'https://acmebeauty.vn/']));
    expect(await readOwnSite('https://khong-co.example.vn/', deps, options)).toBeNull();
  });

  it('refuses an address the guard blocks', async () => {
    const blocked = { fetchImpl, blockedHost: async () => 'acme.vn' };
    expect(await readOwnSite('https://acme.vn/vi/', blocked, options)).toBeNull();
  });

  it('adds the pages of the newest report that speak of size, with the page number in the address', async () => {
    const read: PageReader = async () => ({
      kind: 'text',
      pages: 4,
      read: async (n) => [`Mục lục\nGiới thiệu`, `Năm 2025 công ty có 1.250 nhân viên, 3 nhà máy và 42 cửa hàng trên cả nước.`, `Thông điệp của chủ tịch`, `Doanh thu 2.100 tỷ đồng, công suất 20.000 tấn.`][n - 1],
    });
    const site = await readOwnSite('https://acme.vn/vi/', deps, { ...options, readPages: read });
    const report = (site?.pages ?? []).filter((p) => p.kind === 'report');
    expect(report.map((p) => p.url)).toEqual(['https://acme.vn/files/bao-cao-phat-trien-ben-vung-2025.pdf#page=2', 'https://acme.vn/files/bao-cao-phat-trien-ben-vung-2025.pdf#page=4']);
    expect(report[0].date).toBe(REPORT_DATE);
    expect(report[0].text).toContain('1.250 nhân viên');
  });

  it('a report that cannot be read, or is a scan, adds nothing', async () => {
    expect(await reportPages('https://acme.vn/x.pdf', async () => null)).toEqual([]);
    expect(await reportPages('https://acme.vn/x.pdf', async () => ({ kind: 'scan' }))).toEqual([]);
  });
});

describe('the block handed to the prompts', () => {
  it('names each page with its address and date, says "không rõ ngày" for a page without one, and stays within the cap', async () => {
    const site = await readOwnSite('https://acme.vn/vi/', deps, options);
    const text = ownBlock(site ?? undefined);
    expect(text).toContain('https://acme.vn/vi/gioi-thieu | ngày: không rõ ngày');
    expect(text).toContain('| ngày: 2026-11-20');
    expect(text).toContain('Hiện có 1.200 nhân viên');
    expect(text.indexOf('2026-11-20')).toBeLessThan(text.indexOf('2025-09-02'));
    expect(ownBlock(site ?? undefined, 900).length).toBeLessThanOrEqual(900);
    expect(ownBlock(undefined)).toBe('');
    expect(ownBlock({ pages: [], opened: [] })).toBe('');
  });

  it('keeps the lines with a number and drops menu lines', () => {
    expect(compact('Trang chủ\nCó 40 cửa hàng\nMột dòng giới thiệu khá dài của công ty\nTin', 500)).toBe('Có 40 cửa hàng\nMột dòng giới thiệu khá dài của công ty');
  });
});

describe('the company group receives the pages the engine opened itself', () => {
  const SITE: OwnSite = {
    pages: [
      { url: 'https://acme.vn/vi/gioi-thieu', kind: 'about', date: UNDATED, title: 'Giới thiệu', text: 'Acme có 1.200 nhân viên và 3 nhà máy.' },
      { url: 'https://acme.vn/vi/tin-tuc/ky-hop-dong', kind: 'post', date: '2026-11-20', title: 'Hợp đồng', text: 'Hợp đồng trị giá 12 triệu đô la.' },
    ],
    opened: ['https://acme.vn/vi/', 'https://acme.vn/vi/gioi-thieu', 'https://acme.vn/vi/tin-tuc/ky-hop-dong'],
  };

  function run(listed: boolean, readOwn: (() => Promise<OwnSite | null>) | undefined) {
    const inputs: string[] = [];
    const client: ResearchClient = {
      async search({ input }): Promise<ResearchCall> {
        inputs.push(input);
        const asked = [...input.matchAll(/^- ([A-G]\d{1,2}) /gm)].map((m) => m[1]);
        const items = asked.map((id) =>
          id === 'C3'
            ? { elementId: id, status: 'sourced', summary: 'Trang giới thiệu của công ty nêu 1.200 nhân viên, trang không ghi ngày.', figures: [{ label: 'Nhân viên', value: 1200, unit: 'người', period: UNDATED }], sources: [{ title: 'Giới thiệu', url: 'https://acme.vn/vi/gioi-thieu' }] }
            : { elementId: id, status: 'missing', summary: 'Chưa tìm thấy.' },
        );
        return { text: JSON.stringify({ items, company: { name: 'Acme', industryLabel: 'thực phẩm', archetype: 'manufacturing_b2b', listed } }), observedUrls: [], model: 'fake', usage: { input: 10, output: 5 } };
      },
    };
    const events: Array<{ type: string; dossier?: aop.Dossier }> = [];
    const done = startResearch(
      { client, store: createMemoryResearchStore(), newId: () => 'job', callTimeoutMs: 5_000, totalBudgetMs: 60_000, now: () => NOW, ...(readOwn ? { readOwn: async () => readOwn() } : {}) },
      { userId: 'u', companyId: 'c' },
      { url: 'https://acme.vn' },
      (e) => events.push(e as { type: string; dossier?: aop.Dossier }),
    );
    return { inputs, events, done };
  }

  it('an unlisted company gets every page with its address and date in the company prompt, and a source on a page the engine opened is kept', async () => {
    const r = run(false, async () => SITE);
    await r.done;
    const company = r.inputs.filter((i) => i.includes('SECTION: the company itself.'));
    expect(company.length).toBeGreaterThan(0);
    for (const input of company) {
      expect(input).toContain('https://acme.vn/vi/gioi-thieu | ngày: không rõ ngày');
      expect(input).toContain('https://acme.vn/vi/tin-tuc/ky-hop-dong | ngày: 2026-11-20');
    }
    const last = r.events[r.events.length - 1];
    const c3 = last.dossier?.items.find((i) => i.elementId === 'C3');
    expect(c3?.status).toBe('sourced');
    expect(c3?.figures?.[0].period).toBe(UNDATED);
  });

  it('no reader configured means the company prompt carries no block', async () => {
    const none = run(false, undefined);
    await none.done;
    expect(none.inputs.some((i) => i.includes('OWN SITE, already read'))).toBe(false);
  });

  it('a reader that throws or finds nothing leaves the company prompt without the block and the research still ends', async () => {
    const a = run(false, async () => {
      throw new Error('boom');
    });
    await a.done;
    const b = run(false, async () => null);
    await b.done;
    for (const r of [a, b]) {
      expect(r.inputs.some((i) => i.includes('OWN SITE, already read'))).toBe(false);
      expect(r.events[r.events.length - 1].type).toBe('done');
    }
  });
});

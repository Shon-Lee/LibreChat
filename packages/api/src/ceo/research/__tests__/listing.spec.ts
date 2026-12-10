import type { SiteSeed } from '../store';
import { companyPrompt, regulationPrompt } from '../prompts';
import { listingHint } from '../listing';

const NOW = new Date('2026-12-11T00:00:00Z');
const seed = (over: Partial<SiteSeed>): SiteSeed => ({ companyName: 'Công ty', industryLabel: 'sản xuất', archetype: 'manufacturing_b2b', products: [], pagesRead: [], summary: '', ...over });

describe('listing decided before the search pass', () => {
  it('a company already known from an earlier run decides it', () => {
    expect(listingHint({ listed: false }, seed({ summary: 'Niêm yết trên HOSE' }))).toBe(false);
    expect(listingHint({ ticker: 'BMP' }, undefined)).toBe(true);
  });

  it('BMP and PNJ sites that talk to shareholders read as listed', () => {
    expect(listingHint(undefined, seed({ companyName: 'Công ty cổ phần Nhựa Bình Minh', pagesRead: ['https://binhminhplastic.com.vn/quan-he-co-dong'] }))).toBe(true);
    expect(listingHint(undefined, seed({ companyName: 'Công ty cổ phần Vàng bạc Đá quý Phú Nhuận', summary: 'Cổ phiếu PNJ niêm yết trên HOSE.' }))).toBe(true);
  });

  it('Kềm Nghĩa and Pizza 4P\'s read as unlisted: a limited-liability name, or "chưa niêm yết"', () => {
    expect(listingHint(undefined, seed({ companyName: 'Công ty TNHH Kềm Nghĩa' }))).toBe(false);
    expect(listingHint(undefined, seed({ companyName: 'Pizza 4P\'s Co., Ltd' }))).toBe(false);
    expect(listingHint(undefined, seed({ companyName: 'Công ty cổ phần TVP Food', summary: 'Công ty chưa niêm yết, thuộc nhóm gia đình.' }))).toBe(false);
  });

  it('no sign either way is unknown, never a guess', () => {
    expect(listingHint(undefined, seed({ companyName: 'Công ty cổ phần Thực phẩm Việt' }))).toBeUndefined();
    expect(listingHint(undefined, undefined)).toBeUndefined();
  });
});

describe('the company prompt has a branch for a company that is not listed', () => {
  const ids = ['C1', 'C2', 'C3', 'C6', 'C7', 'C12'] as const;
  const unlisted = companyPrompt(NOW, 'kemnghia.com.vn', seed({}), undefined, ids, false, false);

  it('names the registry, HNX bond disclosures, environmental permits, leadership interviews and the owner as the last resort', () => {
    expect(unlisted).toContain('dangkykinhdoanh.gov.vn');
    expect(unlisted).toContain('corporate bond market of HNX');
    expect(unlisted).toContain('environmental permit');
    expect(unlisted).toContain('Leadership interviews');
    expect(unlisted).toContain('theo báo <name>, <date of the article>');
    expect(unlisted).toContain('never fill a gap by estimating');
    expect(unlisted).not.toContain('take every figure from its annual report');
  });

  it('a listed company keeps the annual-report branch and gets none of the unlisted sources', () => {
    const listed = companyPrompt(NOW, 'binhminhplastic.com.vn', seed({}), undefined, ids, false, true);
    expect(listed).toContain('take every figure from its annual report');
    expect(listed).not.toContain('dangkykinhdoanh.gov.vn');
    expect(listed).not.toContain('Leadership interviews');
  });

  it('unknown carries both branches', () => {
    const both = companyPrompt(NOW, 'x.vn', seed({}), undefined, ids);
    expect(both).toContain('take every figure from its annual report');
    expect(both).toContain('dangkykinhdoanh.gov.vn');
  });

  it('the sources follow the elements of the slice', () => {
    const only = companyPrompt(NOW, 'x.vn', seed({}), undefined, ['C9'], false, false);
    expect(only).not.toContain('dangkykinhdoanh.gov.vn');
    expect(only).not.toContain('Leadership interviews');
  });
});

describe('the regulation prompt reads debt, commitments and permits of a company that is not listed from the right place', () => {
  it('D4, E1, E6, E7 from HNX bond disclosures; E2, E4 from the environmental permit; the owner is asked for the rest', () => {
    const text = regulationPrompt(NOW, 'kemnghia.com.vn', seed({}), 'dụng cụ cầm tay', ['D4', 'E1', 'E2', 'E6', 'E7'], false, false);
    expect(text).toContain('bond-issue disclosures on HNX');
    expect(text).toContain('environmental impact assessment');
    expect(text).toContain('the owner is asked');
    expect(regulationPrompt(NOW, 'pnj.com.vn', seed({}), 'trang sức', ['D4', 'E1'], false, true)).not.toContain('bond-issue disclosures on HNX');
  });
});

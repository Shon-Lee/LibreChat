import * as aop from '../index';

const src = { title: 'Báo cáo thường niên 2024', url: 'https://example.vn/bc2024.pdf', page: 12 };

function item(over: Record<string, unknown>) {
  return { elementId: 'C3', status: 'sourced', summary: 'Có 32.780 người.', sources: [src], ...over };
}

describe('element ids', () => {
  it('has 87 ids in 7 groups', () => {
    expect(aop.ELEMENT_IDS).toHaveLength(87);
    expect(aop.ELEMENT_IDS[0]).toBe('A1');
    expect(aop.ELEMENT_IDS[86]).toBe('G7');
    expect(aop.elementsOfGroup('B')).toHaveLength(19);
    expect(aop.isElementId('A17')).toBe(false);
    expect(aop.isElementId('G7')).toBe(true);
  });
});

describe('DossierItemSchema', () => {
  it('accepts a sourced item with a sourced figure', () => {
    const ok = aop.DossierItemSchema.safeParse(
      item({ figures: [{ label: 'Nhân sự', value: 32780, unit: 'người', period: '2024', consolidated: true }] }),
    );
    expect(ok.success).toBe(true);
  });
  it('rejects a sourced item with no source url', () => {
    expect(aop.DossierItemSchema.safeParse(item({ sources: [] })).success).toBe(false);
    expect(aop.DossierItemSchema.safeParse(item({ sources: undefined })).success).toBe(false);
  });
  it('rejects an inferred item with no basis, accepts one with a basis', () => {
    expect(aop.DossierItemSchema.safeParse({ elementId: 'B9', status: 'inferred', summary: 'x' }).success).toBe(false);
    expect(aop.DossierItemSchema.safeParse({ elementId: 'B9', status: 'inferred', summary: 'x', basis: ['B10'] }).success).toBe(true);
  });
  it('allows an unsourced figure only when the owner said it', () => {
    const fig = [{ label: 'Nhân sự', value: 40, unit: 'người', period: '2025' }];
    expect(aop.DossierItemSchema.safeParse({ elementId: 'C3', status: 'owner', summary: 'Anh nói 40 người.', figures: fig }).success).toBe(true);
    expect(aop.DossierItemSchema.safeParse({ elementId: 'C3', status: 'inferred', summary: 'x', basis: ['B19'], figures: fig }).success).toBe(false);
  });
  it('a missing item carries nothing', () => {
    expect(aop.DossierItemSchema.safeParse({ elementId: 'C6', status: 'missing', summary: 'Chưa có số công khai.' }).success).toBe(true);
    expect(
      aop.DossierItemSchema.safeParse({ elementId: 'C6', status: 'missing', summary: 'x', figures: [{ label: 'a', value: 1, unit: 'u', period: '2024' }] }).success,
    ).toBe(false);
  });
  it('keeps a range as low and high and refuses collapsing it', () => {
    const range = { label: 'Doanh thu', low: 20, high: 30, unit: 'tỷ đồng', period: '2025' };
    expect(aop.DossierItemSchema.safeParse({ elementId: 'C6', status: 'owner', summary: 'x', figures: [range] }).success).toBe(true);
    expect(aop.DossierItemSchema.safeParse({ elementId: 'C6', status: 'owner', summary: 'x', figures: [{ ...range, value: 25 }] }).success).toBe(false);
    expect(aop.DossierItemSchema.safeParse({ elementId: 'C6', status: 'owner', summary: 'x', figures: [{ ...range, high: undefined }] }).success).toBe(false);
    expect(aop.DossierItemSchema.safeParse({ elementId: 'C6', status: 'owner', summary: 'x', figures: [{ ...range, low: 40 }] }).success).toBe(false);
  });
  it('rejects an unknown element id and an unknown affects line', () => {
    expect(aop.DossierItemSchema.safeParse(item({ elementId: 'Z9' })).success).toBe(false);
    expect(aop.DossierItemSchema.safeParse(item({ affects: ['finance.magic'] })).success).toBe(false);
    expect(aop.DossierItemSchema.safeParse(item({ elementId: 'A3', affects: ['finance.interest'] })).success).toBe(true);
  });
  it('a risk entry needs a url', () => {
    const risk = { kind: 'risk', title: 'Thuế chống bán phá giá', why: 'Mỹ điều tra thép.', likelihood: 'medium', impact: 'high', polarity: 'risk' };
    expect(aop.DossierItemSchema.safeParse(item({ elementId: 'G4', entries: [{ ...risk, sources: [src] }] })).success).toBe(true);
    expect(aop.DossierItemSchema.safeParse(item({ elementId: 'G4', entries: [{ ...risk, sources: [] }] })).success).toBe(false);
  });
  it('accepts option entries checked against E elements', () => {
    const option = {
      kind: 'option',
      direction: 'Mở rộng xuất khẩu',
      option: 'A',
      summary: 'Thêm một thị trường.',
      gains: ['Thêm doanh thu'],
      giveUps: ['Tiền mặt'],
      constraintChecks: [{ elementId: 'E2', verdict: 'ok', note: 'Còn công suất' }],
    };
    expect(aop.DossierItemSchema.safeParse({ elementId: 'F4', status: 'inferred', summary: 'x', basis: ['D1', 'E2'], entries: [option] }).success).toBe(true);
  });
});

describe('DossierSchema', () => {
  const base = {
    id: 'job1',
    host: 'hoaphat.com.vn',
    companyName: 'Hòa Phát',
    industry: { label: 'Thép', archetype: 'manufacturing_b2b' },
    createdAt: '2026-12-10T00:00:00.000Z',
    items: [item({})],
    openQuestions: [],
    failures: [],
  };
  it('accepts a minimal dossier and rejects a duplicate element', () => {
    expect(aop.DossierSchema.safeParse(base).success).toBe(true);
    expect(aop.DossierSchema.safeParse({ ...base, items: [item({}), item({})] }).success).toBe(false);
  });
  it('rejects more than 24 open questions and an unknown archetype', () => {
    const q = { elementId: 'D2', question: 'Mức lỗ tối đa năm nay là bao nhiêu?', acceptsRange: true, unit: 'tỷ đồng', why: 'Để đặt ngưỡng lỗ.', priority: 1 };
    expect(aop.DossierSchema.safeParse({ ...base, openQuestions: Array(25).fill(q) }).success).toBe(false);
    expect(aop.DossierSchema.safeParse({ ...base, openQuestions: Array(24).fill(q) }).success).toBe(true);
    expect(aop.DossierSchema.safeParse({ ...base, openQuestions: [q] }).success).toBe(true);
    expect(aop.DossierSchema.safeParse({ ...base, industry: { label: 'x', archetype: 'mining' } }).success).toBe(false);
  });
  it('counts items by status per group, absent items as missing', () => {
    const counts = aop.countByStatus({ items: [item({}) as never] }, 'C');
    expect(counts).toEqual({ sourced: 1, inferred: 0, owner: 0, missing: 12 });
  });
});

describe('failures and partial retry', () => {
  it('a failure may list the element ids it could not read, and only real ids', () => {
    const ok = { group: 'company', message: 'Chưa đọc được báo cáo tài chính lần này, thử lại.', elementIds: ['C3', 'C6'] };
    expect(aop.DossierFailureSchema.safeParse(ok).success).toBe(true);
    expect(aop.DossierFailureSchema.safeParse({ group: 'company', message: 'x' }).success).toBe(true);
    expect(aop.DossierFailureSchema.safeParse({ ...ok, elementIds: ['Z9'] }).success).toBe(false);
  });
  it('a research request may name the groups to retry and the job to build on', () => {
    expect(aop.ResearchRequestSchema.safeParse({ url: 'hoaphat.com.vn', retry: ['company'], jobId: 'rs_1' }).success).toBe(true);
    expect(aop.ResearchRequestSchema.safeParse({ url: 'hoaphat.com.vn', retry: [] }).success).toBe(false);
    expect(aop.ResearchRequestSchema.safeParse({ url: 'hoaphat.com.vn', retry: ['site'] }).success).toBe(false);
    expect(aop.ResearchRequestSchema.safeParse({ retry: ['company'], jobId: 'rs_1' }).success).toBe(true);
    expect(aop.ResearchRequestSchema.safeParse({ retry: ['company'] }).success).toBe(false);
  });
});


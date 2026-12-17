import { aop } from 'librechat-data-provider';
import type { NormalizedSection } from '../normalize';
import type { SelfIdentity } from '../compete';
import { ObservedUrls, normalizeSection, rankSources } from '../normalize';
import { competitorCount, mentionsSelf, withoutSelf } from '../compete';
import { groundSynthesis, numberedRules, MAX_RULES } from '../synth';
import { buildOpenQuestions } from '../questions';

const BMP: SelfIdentity = {
  host: 'binhminhplastic.com.vn',
  names: ['Công ty Cổ phần Nhựa Bình Minh', 'Nhựa Bình Minh'],
  ticker: 'BMP',
};
const OWN = 'https://binhminhplastic.com.vn/bao-cao-thuong-nien-2025.pdf';
const OLD = 'https://binhminhplastic.com.vn/bao-cao-thuong-nien-2014.pdf';
const NEWS = 'https://cafef.vn/bmp.chn';
const NOW = new Date('2026-12-10T00:00:00Z');
const observed = new ObservedUrls([OWN, OLD, NEWS, 'https://hosc.vn/bmp']);

const competitor = (name: string, extra: Record<string, unknown> = {}) => ({
  kind: 'competitor',
  name,
  share: 'chưa công bố',
  ...extra,
});
const b10 = (entries: aop.DossierEntry[], figures: aop.DossierFigure[] = []): aop.DossierItem => ({
  elementId: 'B10',
  status: 'sourced',
  summary: 'Các công ty lớn trong ngành ống nhựa.',
  sources: [{ title: 'Báo cáo ngành', url: OWN }],
  ...(figures.length ? { figures } : {}),
  entries,
});

describe('B10: the company is never its own competitor', () => {
  const entries = [
    competitor('Công ty Cổ phần Nhựa Bình Minh', {
      website: 'https://www.binhminhplastic.com.vn',
      share: 'khoảng 21% thị phần ống nhựa',
    }),
    competitor('Nhựa Tiền Phong', { website: 'https://tienphong.vn' }),
    competitor('Nhựa Hoa Sen', { website: 'https://hoasen.vn' }),
    competitor('Nhựa Đạt Hòa'),
    competitor('BMP'),
  ] as aop.DossierEntry[];

  it('drops the company by host, by name and by stock code, and names at least three others', () => {
    const out = withoutSelf(b10(entries), BMP);
    const names = (out.entries ?? []).map((e) => (e.kind === 'competitor' ? e.name : ''));
    expect(names).toEqual(['Nhựa Tiền Phong', 'Nhựa Hoa Sen', 'Nhựa Đạt Hòa']);
    expect(competitorCount(out)).toBeGreaterThanOrEqual(3);
  });

  it('keeps the company position it was given in the summary, for the comparison step', () => {
    const out = withoutSelf(b10(entries), BMP);
    expect(out.summary).toContain('Vị trí của công ty trong ngành: khoảng 21% thị phần ống nhựa');
    expect(withoutSelf(out, BMP)).toBe(out);
  });

  it('drops a figure whose label is the company and leaves the others alone', () => {
    const out = withoutSelf(
      b10(entries, [
        { label: 'Thị phần Nhựa Bình Minh', value: 21, unit: '%', period: '2025' },
        { label: 'Thị phần Nhựa Tiền Phong', value: 30, unit: '%', period: '2025' },
      ]),
      BMP,
    );
    expect(out.figures?.map((f) => f.label)).toEqual(['Thị phần Nhựa Tiền Phong']);
  });

  it('the same shared industry result is company-relative for another company', () => {
    const other: SelfIdentity = {
      host: 'tienphong.vn',
      names: ['Công ty Cổ phần Nhựa Thiếu niên Tiền Phong'],
      ticker: 'NTP',
    };
    const out = withoutSelf(b10(entries), other);
    expect((out.entries ?? []).map((e) => (e.kind === 'competitor' ? e.name : ''))).not.toContain(
      'Nhựa Tiền Phong',
    );
    expect(
      (out.entries ?? []).some((e) => e.kind === 'competitor' && /Bình Minh/.test(e.name)),
    ).toBe(true);
  });

  it('does not take a one-word name for a match', () => {
    expect(mentionsSelf('Hòa Phát', { host: 'hoa.vn', names: ['Hòa'] })).toBe(false);
  });
});

describe('G4 and the owner: a risk row needs a suggested mitigation', () => {
  it('keeps a row with a mitigation, drops one without, and never fills the holder', () => {
    const row = {
      kind: 'risk',
      title: 'Giá hạt nhựa',
      why: 'Biến động giá đầu vào.',
      likelihood: 'high',
      impact: 'high',
      polarity: 'risk',
      url: OWN,
    };
    const text = JSON.stringify({
      items: [
        {
          elementId: 'G4',
          status: 'sourced',
          summary: 'Rủi ro.',
          sources: [{ title: 'a', url: OWN }],
          entries: [
            { ...row, mitigation: 'Ký hợp đồng giá cố định theo quý.' },
            { ...row, title: 'Tỷ giá' },
          ],
        },
      ],
    });
    const out = normalizeSection(text, { allowed: ['G4'], observed, now: NOW });
    const g4 = out.items[0];
    expect(g4.entries).toHaveLength(1);
    expect(g4.entries?.[0]).toMatchObject({
      kind: 'risk',
      mitigation: 'Ký hợp đồng giá cố định theo quý.',
    });
    expect(JSON.stringify(g4.entries)).not.toMatch(/owner|holder|người giữ/i);
  });

  it('a G4 where no row has a mitigation is not kept as a finished item', () => {
    const row = {
      kind: 'risk',
      title: 'Tỷ giá',
      why: 'USD tăng.',
      likelihood: 'medium',
      impact: 'medium',
      polarity: 'risk',
      url: OWN,
    };
    const text = JSON.stringify({
      items: [
        {
          elementId: 'G4',
          status: 'sourced',
          summary: 'Rủi ro.',
          sources: [{ title: 'a', url: OWN }],
          entries: [row],
        },
      ],
    });
    const out = normalizeSection(text, { allowed: ['G4'], observed, now: NOW });
    expect(out.items.find((i) => i.elementId === 'G4')?.status).not.toBe('sourced');
  });
});

describe('freshness and source order', () => {
  it('a source from 2014 cannot stand as current practice: the item is inferred and names the year', () => {
    const text = JSON.stringify({
      items: [
        {
          elementId: 'E5',
          status: 'sourced',
          summary: 'Mùa vụ cao điểm quý 2.',
          asOf: '2014-12',
          sources: [{ title: 'BCTN 2014', url: OLD, publishedAt: '2014-12-31' }],
        },
      ],
    });
    const out = normalizeSection(text, { allowed: ['E5'], observed, now: NOW, host: BMP.host });
    expect(out.items[0].status).toBe('inferred');
    expect(out.items[0].summary).toMatch(/2014/);
    expect(out.items[0].basis?.length).toBeGreaterThan(0);
  });

  it('a recent source stays sourced', () => {
    const text = JSON.stringify({
      items: [
        {
          elementId: 'E5',
          status: 'sourced',
          summary: 'Mùa vụ cao điểm quý 2.',
          asOf: '2025-12',
          sources: [{ title: 'BCTN 2025', url: OWN, publishedAt: '2026-03-31' }],
        },
      ],
    });
    expect(
      normalizeSection(text, { allowed: ['E5'], observed, now: NOW, host: BMP.host }).items[0]
        .status,
    ).toBe('sourced');
  });

  it('puts the company own host first, then the exchange, then mirrors', () => {
    const ranked = rankSources(
      [
        { title: 'Báo', url: NEWS },
        { title: 'Sàn', url: 'https://hosc.vn/bmp' },
        { title: 'Công ty', url: OWN },
      ],
      BMP.host,
    );
    expect(ranked.map((s) => s.url)).toEqual([OWN, 'https://hosc.vn/bmp', NEWS]);
  });
});

describe('synthesis: directions, rules and numbers to watch', () => {
  const digest =
    'C6 Tài chính [sourced]: Tiền và tương đương tiền: 297 tỷ đồng (2025) | Tiền gửi có kỳ hạn: 1435,6 tỷ đồng (Q3/2026); Doanh thu mảng ống: 3200 tỷ đồng (2025)\nA4 Tỷ giá [sourced]: Tỷ giá trung tâm: 25692 đồng (12/2026)';
  const known: aop.DossierItem[] = (['C6', 'A4', 'B13', 'G4', 'D1'] as const).map((id) => ({
    elementId: id,
    status: 'sourced',
    summary: id,
    sources: [{ title: 'x', url: OWN }],
    ...(id === 'C6'
      ? {
          figures: [
            { label: 'Tiền gửi có kỳ hạn', value: 1435.6, unit: 'tỷ đồng', period: 'Q3/2026' },
            { label: 'Doanh thu mảng ống', value: 3200, unit: 'tỷ đồng', period: '2025' },
          ],
        }
      : {}),
    ...(id === 'A4'
      ? {
          figures: [
            { label: 'Tỷ giá trung tâm', value: 25692, unit: 'VND/USD', period: '11/2026' },
          ],
        }
      : {}),
  }));
  const section = (items: aop.DossierItem[]): NormalizedSection =>
    ({
      items,
      invalid: [] as aop.ElementId[],
      rejected: [],
      extra: {},
      stats: { accepted: items.length, dropped: 0, downgraded: 0, aged: 0, noMitigation: 0 },
    }) as unknown as NormalizedSection;
  const option = (
    direction: string,
    directionKind: string,
    o: '0' | 'A' | 'B',
    basis: string[],
  ) => ({
    kind: 'option',
    direction,
    directionKind,
    basis,
    option: o,
    summary: `Phương án ${o}`,
    scoreAgainstD1: 'Phục vụ D1.',
    gains: ['a'],
    giveUps: ['b'],
    constraintChecks: [],
  });
  const direction = (name: string, kind: string, basis: string[]) =>
    (['0', 'A', 'B'] as const).map((o) => option(name, kind, o, basis));

  const reviews = (kept: string[]): aop.KindReview[] =>
    aop.DIRECTION_KINDS.map((k) => ({
      directionKind: k,
      kept: kept.includes(k),
      line: kept.includes(k)
        ? 'Vì sao chọn: tỷ giá 25692 đồng ở A4, mảng ống 3200 tỷ và tiền 1435,6 tỷ.'
        : 'Hồ sơ không có dữ kiện cho loại này.',
      basis: ['C6'],
    }));

  it('F4 keeps up to three directions, each one of the framework kinds, each resting on real items', () => {
    const f4: aop.DossierItem = {
      elementId: 'F4',
      status: 'inferred',
      summary: 'Hướng đi (C6, B13).',
      basis: ['C6'],
      kindsConsidered: reviews(['export', 'streamline', 'alliance', 'acquire']),
      entries: [
        ...direction('Xuất khẩu: Campuchia', 'export', ['B13', 'C6']),
        ...direction('Tinh gọn: giảm kho', 'streamline', ['C6']),
        ...direction('Mua hạt nhựa theo quý', 'procurement', ['C6']),
        ...direction('Làm xanh: nhựa tái chế', 'green', ['ZZ99']),
        ...direction('Liên minh: nhà phân phối', 'alliance', ['G4']),
        ...direction('Mua lại: nhà máy nhỏ', 'acquire', ['G4']),
      ] as aop.DossierEntry[],
    };
    const result = section([f4]);
    groundSynthesis(result, digest, known);
    const kept = (result.items.find((i: aop.DossierItem) => i.elementId === 'F4')?.entries ??
      []) as aop.OptionEntry[];
    const kinds = [...new Set(kept.map((e) => e.directionKind))];
    // Thứ tự theo hàng xếp của mô hình trong kindsConsidered; loại thứ tư bị cắt vì chỉ giữ ba hướng.
    expect(kinds).toEqual(['export', 'alliance', 'acquire']);
    expect(kept).toHaveLength(9);
    expect(kinds.every((k) => aop.DIRECTION_KINDS.includes(k as aop.DirectionKind))).toBe(true);
    expect(kept.every((e) => (e.basis ?? []).length > 0)).toBe(true);
  });

  it('F4 with only operational tactics is not kept (it goes back for a retry)', () => {
    const f4: aop.DossierItem = {
      elementId: 'F4',
      status: 'inferred',
      summary: 'Mua hạt nhựa.',
      basis: ['C6'],
      entries: direction('Báo giá dự án', 'procurement', ['C6']) as aop.DossierEntry[],
    };
    const result = section([f4]);
    groundSynthesis(result, digest, known);
    expect(result.items.find((i: aop.DossierItem) => i.elementId === 'F4')).toBeUndefined();
    expect(result.invalid).toContain('F4');
  });

  const g5 = (n: number): aop.DossierItem => ({
    elementId: 'G5',
    status: 'inferred',
    summary: [
      'Nguyên tắc kiểm được:',
      ...Array.from({ length: n }, (_, i) => `${i + 1}. Quy tắc ${i + 1}: so một con số.`),
    ].join('\n'),
    basis: ['C6'],
  });

  it('G5 keeps 5 to 10 rules, cuts to 10, and refuses fewer than 5', () => {
    const rulesOf = (n: number) => {
      const result = section([g5(n)]);
      groundSynthesis(result, digest, known);
      const item = result.items.find((i: aop.DossierItem) => i.elementId === 'G5');
      return item ? numberedRules(item.summary).length : 0;
    };
    expect(rulesOf(4)).toBe(0);
    expect(rulesOf(5)).toBe(5);
    expect(rulesOf(10)).toBe(10);
    expect(rulesOf(14)).toBe(MAX_RULES);
  });

  const g7 = (figures: aop.DossierFigure[]): aop.DossierItem => ({
    elementId: 'G7',
    status: 'inferred',
    summary: 'Xem lại khi tỷ giá vượt 25.692 đồng.',
    basis: ['A4'],
    sources: [{ title: 'x', url: OWN }],
    figures,
  });

  it('G7 shows the current sourced value and "chưa đặt mức", never "vượt mức hôm nay"', () => {
    const result = section([
      g7([{ label: 'Tỷ giá trung tâm', value: 25692, unit: 'đồng', period: '12/2026' }]),
    ]);
    groundSynthesis(result, digest, known);
    const item = result.items.find((i: aop.DossierItem) => i.elementId === 'G7') as aop.DossierItem;
    expect(item.status).toBe('inferred');
    expect(item.summary).toContain('25.692');
    expect(item.summary).toContain('chưa đặt mức');
    expect(item.summary).not.toMatch(/vượt/i);
    expect(item.sources?.length).toBeGreaterThan(0);
  });

  it('G7 drops a number that is not in the findings, and with none left it is missing', () => {
    const result = section([
      g7([{ label: 'Lãi vay', value: 13.37, unit: '%', period: '12/2026' }]),
    ]);
    groundSynthesis(result, digest, known);
    expect(result.items.find((i: aop.DossierItem) => i.elementId === 'G7')?.status).toBe('missing');
  });

  it('G7 that copies its figures from FINDINGS but leaves "sources" empty takes the sources of the lines that hold each number', () => {
    const item: aop.DossierItem = {
      ...g7([
        { label: 'Tỷ giá trung tâm', value: 25692, unit: 'VND/USD', period: '12/2026' },
        { label: 'Tiền gửi có kỳ hạn', value: 1435.6, unit: 'tỷ đồng', period: 'Q3/2026' },
      ]),
      sources: [],
    };
    const result = section([item]);
    groundSynthesis(result, digest, known);
    const out = result.items.find((i: aop.DossierItem) => i.elementId === 'G7') as aop.DossierItem;
    expect(out.status).toBe('inferred');
    expect(out.figures?.map((f) => f.value)).toEqual([25692, 1435.6]);
    expect(out.sources?.map((s) => s.url)).toEqual([OWN]);
    expect(out.summary).toContain('1.435,6');
    expect(result.rejected).toEqual([]);
  });

  it('G7 with empty sources drops a figure that no existing line holds, and is missing when none is left', () => {
    const lone: aop.DossierItem = {
      ...g7([{ label: 'Giá gạo', value: 7777, unit: 'đồng', period: '12/2026' }]),
      sources: [],
    };
    const result = section([lone]);
    groundSynthesis(
      result,
      `${digest}
B13 Gạo [sourced]: Giá gạo: 7777 đồng (12/2026)`,
      known,
    );
    expect(result.items.find((i: aop.DossierItem) => i.elementId === 'G7')?.status).toBe('missing');
    expect(result.rejected).toContainEqual({ elementId: 'G7', rule: 'no_watch_figure' });
    const mixed: aop.DossierItem = {
      ...g7([
        { label: 'Tỷ giá trung tâm', value: 25692, unit: 'VND/USD', period: '12/2026' },
        { label: 'Giá gạo', value: 7777, unit: 'đồng', period: '12/2026' },
      ]),
      sources: [],
    };
    const second = section([mixed]);
    groundSynthesis(
      second,
      `${digest}
B13 Gạo [sourced]: Giá gạo: 7777 đồng (12/2026)`,
      known,
    );
    expect(
      (
        second.items.find((i: aop.DossierItem) => i.elementId === 'G7') as aop.DossierItem
      ).figures?.map((f) => f.value),
    ).toEqual([25692]);
  });

  it('asks the owner for one tolerance, in percent, once G7 has figures; nothing is asked when G7 is missing', () => {
    const withFigure: aop.DossierItem = {
      ...g7([{ label: 'Tỷ giá', value: 25692, unit: 'đồng', period: '12/2026' }]),
    };
    const only = (id: aop.ElementId) => new Set(aop.ELEMENT_IDS.filter((x) => x !== id));
    const asked = buildOpenQuestions([withFigure], only('G7')).filter((q) => q.elementId === 'G7');
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ unit: '%', acceptsRange: false });
    expect(
      buildOpenQuestions(
        [{ elementId: 'G7', status: 'missing', summary: 'Chưa soạn được.' }],
        only('G7'),
      ).some((q) => q.elementId === 'G7'),
    ).toBe(false);
  });
});

describe('D8, E8, E3: say what is left for the owner', () => {
  it('asks when the item ends with "Còn lại cho chủ" and not when it does not', () => {
    const item = (id: 'D8' | 'E8' | 'E3', summary: string): aop.DossierItem => ({
      elementId: id,
      status: 'sourced',
      summary,
      sources: [{ title: 'x', url: OWN }],
    });
    const ids = (items: aop.DossierItem[]) => {
      const id = items[0].elementId;
      return buildOpenQuestions(items, new Set(aop.ELEMENT_IDS.filter((x) => x !== id))).map(
        (q) => q.elementId,
      );
    };
    expect(
      ids([
        item(
          'D8',
          'Công ty không dùng công cụ phòng ngừa. Còn lại cho chủ: mức đã khóa tỷ giá thực tế.',
        ),
      ]),
    ).toContain('D8');
    expect(ids([item('E8', 'Nhà cung cấp lớn nhất là Công ty X.')])).not.toContain('E8');
    expect(ids([{ elementId: 'E3', status: 'missing', summary: 'Chưa tìm thấy.' }])).toContain(
      'E3',
    );
  });
});

describe('inline numbered G5 rules and Vietnamese F4 direction prefix normalization', () => {
  it('splits inline numbered rules (1. ... 2. ...) when the model writes G5 on one paragraph', () => {
    const inline =
      '1. Khóa giá hạt nhựa PVC theo quý khi biên gộp xuống dưới 40%. 2. Giữ tiền mặt và tiền gửi tối thiểu 1.500 tỷ đồng. 3. Không mở tín dụng đại lý quá 45 ngày. 4. Ưu tiên dòng ống PP-R biên cao tại miền Nam. 5. Cắt SKU quay vòng trên 90 ngày.';
    const rules = numberedRules(inline);
    expect(rules).toHaveLength(5);
    expect(rules[0]).toMatch(/^1\. Khóa giá hạt nhựa PVC/);
    expect(rules[4]).toMatch(/^5\. Cắt SKU quay vòng/);
  });

  it('replaces raw English <directionKind>: prefixes on F4 option directions with Vietnamese labels', () => {
    const raw = JSON.stringify({
      items: [
        {
          elementId: 'F4',
          status: 'inferred',
          summary: 'Các hướng chiến lược.',
          basis: ['B10', 'C6'],
          entries: [
            {
              kind: 'option',
              direction: 'defend: Rút tiền khỏi kho và thu hồi nợ đại lý',
              directionKind: 'defend',
              basis: ['C6'],
              option: 'A',
              summary: 'Thu hồi công nợ quá hạn.',
              scoreAgainstD1: 'Phục vụ mục tiêu số 1.',
              gains: ['Tăng dòng tiền'],
              giveUps: ['Giảm doanh số đại lý chậm trả'],
              constraintChecks: [{ elementId: 'E1', verdict: 'ok', note: 'Đủ vốn.' }],
            },
          ],
        },
      ],
    });
    const out = normalizeSection(raw, { allowed: ['F4'], observed, now: NOW });
    const entry = out.items[0]?.entries?.[0];
    expect(entry && entry.kind === 'option' ? entry.direction : '').toBe(
      `${aop.DIRECTION_KIND_LABELS.defend}: Rút tiền khỏi kho và thu hồi nợ đại lý`,
    );
  });
});

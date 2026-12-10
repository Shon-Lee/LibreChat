import { aop } from 'librechat-data-provider';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { OwnerAnswer } from '../state';
import { cashFigures } from '../Place';
import { ORIGIN_LABEL, factOrigin } from '../../aop/evidence';
import { RESEARCH_SOURCE } from '../apply';
import { ownerPosture } from '../state';
import { splitBlocks } from '../stream';
import ElementLine, { stripIds } from '../Line';
import { figureLabel, headlineFigure } from '../Status';

jest.mock('../../aop', () => ({ useAopGraph: () => ({}) }));

const source = { title: 'Báo cáo tài chính hợp nhất 2025', url: 'https://example.com/bctc.pdf' };

describe('term deposits beside cash on Bảng 6', () => {
  it('keeps each keyed figure as its own line, cash first, newest year first', () => {
    const item: aop.DossierItem = {
      elementId: 'C6',
      status: 'sourced',
      summary: 'Tiền và tiền gửi.',
      sources: [source],
      figures: [
        {
          label: 'Tiền gửi có kỳ hạn',
          key: 'term_deposits',
          value: 900,
          unit: 'tỷ đồng',
          period: '2025',
        },
        { label: 'Doanh thu', value: 5000, unit: 'tỷ đồng', period: '2025' },
        { label: 'Tiền', key: 'cash', value: 300, unit: 'tỷ đồng', period: '2025' },
        { label: 'Tiền', key: 'cash', value: 250, unit: 'tỷ đồng', period: '2024' },
      ],
    };
    expect(cashFigures([item]).map((r) => `${r.key} ${r.figure.period}`)).toEqual([
      'cash 2025',
      'term_deposits 2025',
      'cash 2024',
    ]);
  });
});

describe('risk and option lines', () => {
  it('shows a suggested mitigation and leaves the owner to pick who holds it', () => {
    const item: aop.DossierItem = {
      elementId: 'G4',
      status: 'sourced',
      summary: 'Rủi ro chính.',
      entries: [
        {
          kind: 'risk',
          title: 'Giá thép giảm',
          why: 'Cung thừa trong khu vực.',
          likelihood: 'medium',
          impact: 'high',
          polarity: 'risk',
          sources: [source],
          mitigation: 'Khóa giá bán với khách lớn theo quý.',
        },
      ],
    };
    render(<ElementLine id="G4" item={item} status="sourced" open />);
    expect(
      screen.getByText(
        /Cách giảm \(gợi ý\): Khóa giá bán với khách lớn theo quý\. Người giữ: anh\/chị chọn\./,
      ),
    ).toBeInTheDocument();
  });

  it('names the framework kind of a direction and the elements it rests on', () => {
    const item: aop.DossierItem = {
      elementId: 'F4',
      status: 'inferred',
      summary: 'Hướng đi.',
      entries: [
        {
          kind: 'option',
          direction: 'Bán sang Đông Nam Á',
          directionKind: 'export',
          basis: ['A8', 'B7'],
          option: 'A',
          summary: 'Mở thêm hai thị trường.',
          gains: [],
          giveUps: [],
          constraintChecks: [],
        },
      ],
    };
    render(<ElementLine id="F4" item={item} status="inferred" open />);
    expect(screen.getByText('Loại hướng đi: Xuất khẩu')).toBeInTheDocument();
    expect(screen.getByText('A8 Xuất nhập khẩu và thuế quan')).toBeInTheDocument();
    expect(screen.getByText('B7 Cung toàn ngành')).toBeInTheDocument();
  });
});

describe('the kinds of direction F4 weighed', () => {
  const option = (directionKind: aop.DirectionKind, opt: '0' | 'A' | 'B'): aop.DossierEntry => ({
    kind: 'option',
    direction: aop.DIRECTION_KIND_LABELS[directionKind],
    directionKind,
    option: opt,
    summary: `Phương án ${opt} của ${directionKind}.`,
    gains: [],
    giveUps: [],
    constraintChecks: [],
  });
  const base: aop.DossierItem = {
    elementId: 'F4',
    status: 'inferred',
    summary: 'Tóm tắt bị cắt…',
    entries: [option('export', '0'), option('export', 'A'), option('export', 'B')],
  };

  it('puts why each kept direction was chosen above its options, then every dropped kind in full', () => {
    const item: aop.DossierItem = {
      ...base,
      kindsConsidered: [
        {
          directionKind: 'export',
          kept: true,
          line: 'Thị trường lân cận còn rộng.',
          basis: ['A8'],
        },
        { directionKind: 'acquire', kept: false, line: 'Tiền mặt không đủ.', basis: ['E1'] },
      ],
    };
    render(<ElementLine id="F4" item={item} status="inferred" open />);
    const kept = screen.getByRole('region', { name: 'Xuất khẩu' });
    expect(within(kept).getByText('Vì sao chọn:').parentElement).toHaveTextContent(
      'Vì sao chọn: Thị trường lân cận còn rộng.',
    );
    expect(within(kept).getByText('A8 Xuất nhập khẩu và thuế quan')).toBeInTheDocument();
    const options = within(kept).getByRole('list', { name: 'Phương án của Xuất khẩu' });
    expect(within(options).getAllByRole('listitem')).toHaveLength(3);
    const dropped = screen.getByRole('list', { name: 'Đã xét và bỏ' });
    expect(dropped).toHaveTextContent('Mua lại: Tiền mặt không đủ.');
    expect(within(dropped).getByText('E1 Vốn')).toBeInTheDocument();
    expect(dropped.closest('details')).toHaveAttribute('open');
    expect(screen.queryByText('Tóm tắt bị cắt…')).not.toBeInTheDocument();
  });

  it('shows an old dossier with no kinds weighed as its summary and option cards', () => {
    render(<ElementLine id="F4" item={base} status="inferred" open />);
    expect(screen.getByText('Tóm tắt bị cắt…')).toBeInTheDocument();
    expect(screen.getAllByText(/^Xuất khẩu, Phương án/)).toHaveLength(3);
    expect(screen.queryByRole('list', { name: 'Đã xét và bỏ' })).not.toBeInTheDocument();
  });
});

describe('the stream keepalive', () => {
  it('skips a comment block and keeps the events around it', () => {
    const stream = [
      'event: step',
      'data: {"type":"step","label":"a"}',
      '',
      ': keepalive',
      '',
      'event: step',
      'data: {"type":"step","label":"b"}',
      '',
      '',
    ].join('\n');
    const { events } = splitBlocks(stream);
    expect(events.map((e) => (e.type === 'step' ? e.label : e.type))).toEqual(['a', 'b']);
  });
});

describe('the G7 level the owner sets', () => {
  const answer = (patch: Partial<OwnerAnswer>): OwnerAnswer => ({
    elementId: 'G7',
    label: 'Mức lệch chịu được',
    unit: '%',
    low: 10,
    high: 10,
    text: '10 %',
    ...patch,
  });

  it('stores one percentage as a fraction under every watched assumption', () => {
    const out = ownerPosture({ answers: { g7: answer({}) } }, ['asm.fx', 'asm.steel']);
    expect(out.tolerances).toEqual({ 'asm.fx': 0.1, 'asm.steel': 0.1 });
  });

  it('takes the middle of a range, and sets nothing with no answer or nothing watched', () => {
    expect(
      ownerPosture({ answers: { g7: answer({ low: 5, high: 15, text: '5 đến 15 %' }) } }, ['a'])
        .tolerances,
    ).toEqual({ a: 0.1 });
    expect(ownerPosture({ answers: {} }, ['a']).tolerances).toBeUndefined();
    expect(ownerPosture({ answers: { g7: answer({}) } }, []).tolerances).toBeUndefined();
  });
});

describe('a figure taken from the dossier in the facts card', () => {
  it('reads as sourced, never as the owner word', () => {
    const empty = aop.makeEmptyFacts('Tồn kho', 'tấn').revenue;
    const entry = { ...empty, value: 156116.1, source: `${RESEARCH_SOURCE}, mục C4` };
    expect(factOrigin(entry)).toBe('research');
    expect(ORIGIN_LABEL[factOrigin(entry)]).toBe('có nguồn');
    expect(factOrigin({ ...empty, value: 100, source: 'Anh/chị nhập' })).toBe('owner');
  });
});

describe('an F4 option card', () => {
  const card: aop.DossierEntry = {
    kind: 'option',
    direction: 'Tinh gọn: tổ chức lại sản xuất giữa các nhà máy',
    directionKind: 'streamline',
    basis: ['B13', 'C7', 'E8', 'D1', 'E1'],
    option: 'A',
    summary: 'Giao từng nhà máy phụ trách các dòng ống bán nhiều trong vùng (B13, C7, E8, D1).',
    scoreAgainstD1: 'Ưu tiên A nếu cước tiết kiệm lớn hơn chi phí khuôn trùng.',
    gains: ['Rút ngắn quãng đường chở ống cồng kềnh.', 'Bổ sung hàng bán chạy nhanh hơn.'],
    giveUps: ['Phải duy trì một số khuôn tại nhiều địa điểm.'],
    constraintChecks: [
      {
        elementId: 'E1',
        verdict: 'unknown',
        note: 'Trần tiền dùng được khoảng 2.148,8 tỷ đồng (E1: tiền 713,16 + tiền gửi có kỳ hạn 1.435,65, Q3/2026).',
      },
      { elementId: 'E2', verdict: 'exceeds', note: 'Cần thêm 20.000 tấn công suất.' },
      { elementId: 'E4', verdict: 'ok', note: 'Không phải đổi giấy phép.' },
    ],
  };
  const item: aop.DossierItem = {
    elementId: 'F4',
    status: 'inferred',
    summary: 'Giữ 1 hướng đi.',
    entries: [{ ...card, option: '0', summary: 'Giữ cách phân công hiện tại (C7, C8, D1).' }, card],
    kindsConsidered: [{ directionKind: 'streamline', kept: true, line: 'Lý do (C5, C7).' }],
  };

  it('shows what each option gains and gives up, its D1 score and every constraint in full', () => {
    render(<ElementLine id="F4" item={item} status="inferred" open />);
    const cards = screen
      .getAllByRole('listitem')
      .filter((li) => li.classList.contains('rs-option'));
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveTextContent(/^Phương án 0: giữ nguyên: Giữ cách phân công hiện tại\./);
    const a = cards[1];
    expect(a).toHaveTextContent(
      /^Phương án A: Giao từng nhà máy phụ trách các dòng ống bán nhiều trong vùng\./,
    );
    expect(a).not.toHaveTextContent('(B13, C7, E8, D1)');
    const terms = within(a)
      .getAllByRole('term')
      .map((t) => t.textContent);
    expect(terms).toEqual(['Được', 'Mất', 'So với mục tiêu số 1', 'Ràng buộc']);
    expect(within(a).getByText('Rút ngắn quãng đường chở ống cồng kềnh.')).toBeInTheDocument();
    expect(
      within(a).getByText('Phải duy trì một số khuôn tại nhiều địa điểm.'),
    ).toBeInTheDocument();
    expect(
      within(a).getByText('Ưu tiên A nếu cước tiết kiệm lớn hơn chi phí khuôn trùng.'),
    ).toBeInTheDocument();
    const e1 = within(a).getByText('E1 Vốn').closest('li');
    expect(e1).toHaveTextContent(
      'E1 Vốn chưa biết Trần tiền dùng được khoảng 2.148,8 tỷ đồng (E1: tiền 713,16 + tiền gửi có kỳ hạn 1.435,65, Q3/2026).',
    );
    expect(within(a).getByText('vượt')).toHaveAttribute('data-verdict', 'exceeds');
    expect(within(a).getByText('vừa')).toHaveAttribute('data-verdict', 'ok');
    expect(within(a).getByText('chưa biết')).toHaveAttribute('data-verdict', 'unknown');
    expect(screen.getByText(/^Lý do\.$/)).toBeInTheDocument();
  });

  it('shows three chips, then "và N mục khác" that opens the rest', () => {
    render(<ElementLine id="F4" item={item} status="inferred" open />);
    const a = screen.getAllByRole('listitem').filter((li) => li.classList.contains('rs-option'))[1];
    expect(within(a).queryByText('D1 Mục tiêu số 1 lúc này')).not.toBeInTheDocument();
    fireEvent.click(within(a).getByRole('button', { name: 'và 2 mục khác' }));
    expect(within(a).getByText('D1 Mục tiêu số 1 lúc này')).toBeInTheDocument();
    expect(within(a).getByText('E1 Vốn', { selector: '.rs-chip' })).toBeInTheDocument();
  });
});

describe('element ids at the end of a line', () => {
  it('drops a closing bracket of ids only, and keeps any other bracket', () => {
    expect(stripIds('Giữ nguyên (A7, B12, B15, B17, D1).')).toBe('Giữ nguyên.');
    expect(stripIds('Giữ nguyên (C7, C8, D1)')).toBe('Giữ nguyên');
    expect(stripIds('Tiền gửi (Q3/2026).')).toBe('Tiền gửi (Q3/2026).');
    expect(stripIds('Trần (E1: tiền 713,16).')).toBe('Trần (E1: tiền 713,16).');
  });
});

describe('the number a folded line shows', () => {
  const fig = (label: string, period: string, value: number): aop.DossierFigure => ({
    label,
    period,
    value,
    unit: 'tấn',
  });
  const b1 = [
    fig('Sản lượng ống nhựa', '2023', 325000),
    fig('Sản lượng ống nhựa', '2024', 340000),
    fig('Sản lượng ống nhựa dự báo', '2025', 380000),
    fig('Sản lượng ống nhựa dự báo', '2027', 440000),
  ];

  it('takes the latest measured period, with its label and period beside the number', () => {
    expect(headlineFigure(b1)?.figure.period).toBe('2024');
    expect(
      headlineFigure([fig('Doanh thu', 'Q3/2026', 1), fig('Doanh thu', '2025', 2)])?.figure.value,
    ).toBe(1);
    render(
      <ElementLine
        id="B1"
        item={{ elementId: 'B1', status: 'sourced', summary: 'Ngành.', figures: b1 }}
        status="sourced"
      />,
    );
    const head = document.querySelector('.rs-line-figure');
    expect(head).toHaveTextContent('Sản lượng ống nhựa (2024): 340.000 tấn');
  });

  it('falls back to the latest forecast only when every figure is one, and says so', () => {
    const ahead = b1.slice(2);
    expect(headlineFigure(ahead)).toMatchObject({ forecast: true, figure: { period: '2027' } });
    expect(figureLabel(fig('Sản lượng ống nhựa', '2026', 410000), true)).toBe(
      'Sản lượng ống nhựa (2026, dự báo)',
    );
    expect(figureLabel(ahead[1], true)).toBe('Sản lượng ống nhựa dự báo (2027)');
    expect(headlineFigure([fig('Doanh thu kế hoạch', '2026', 1)])?.forecast).toBe(true);
  });

  it('skips a target and a period after the line date while a measured figure exists', () => {
    const a1 = [
      fig('Tăng trưởng GDP ước tính so với cùng kỳ', 'Q3/2026', 9.95),
      fig('Mức tăng trưởng GDP tối thiểu Chính phủ phấn đấu đạt', '2027', 10),
      fig('Tăng trưởng GDP của Ngân hàng Thế giới', '2027', 8.6),
    ];
    expect(headlineFigure(a1, '2026-12-09')?.figure.value).toBe(9.95);
    const e5 = [fig('Số ngày nghỉ Tết theo quy định', '02/2027', 5)];
    expect(headlineFigure(e5, '2026-12-10')).toMatchObject({
      forecast: false,
      figure: { value: 5 },
    });
  });
});

describe('a basis that names pages', () => {
  const item: aop.DossierItem = {
    elementId: 'B9',
    status: 'inferred',
    summary: 'Sức ép từ khách mua mạnh.',
    basis: ['B10', 'B12', 'https://www.bsc.com.vn/bao-cao/15777/', 'https://stroman.vn/vi', 'C8'],
    sources: [
      {
        title: 'Báo cáo ngành nhựa BSC',
        url: 'https://www.bsc.com.vn/bao-cao/15777/',
      } as aop.DossierSource,
    ],
  };

  it('never prints a raw URL: a page shows as its site, with the title on hover', () => {
    render(<ElementLine id="B9" item={item} status="inferred" open />);
    expect(screen.queryByText(/https?:\/\//)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'và 2 mục khác' }));
    const bsc = screen.getByRole('link', { name: 'bsc.com.vn' });
    expect(bsc).toHaveAttribute('title', 'Báo cáo ngành nhựa BSC');
    expect(screen.getByText('stroman.vn', { selector: 'a' })).toBeInTheDocument();
    expect(screen.getAllByText('Cơ sở:')).toHaveLength(1);
  });

  it('folded, names the first three and how many more, and the tag stays short', () => {
    render(<ElementLine id="B9" item={item} status="inferred" />);
    const peek = document.querySelector('.rs-line-basis');
    expect(peek).toHaveTextContent('Suy ra từ: B10 Đối thủ chính');
    expect(peek).toHaveTextContent('và 2 mục khác');
    expect(peek?.querySelector('a')).toBeNull();
    expect(screen.getByText('suy ra')).toHaveAttribute(
      'title',
      expect.stringContaining('bsc.com.vn'),
    );
  });
});

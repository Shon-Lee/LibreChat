import { aop } from 'librechat-data-provider';
import { render, screen, within } from '@testing-library/react';
import type { OwnerAnswer } from '../state';
import { cashFigures } from '../Place';
import { ORIGIN_LABEL, factOrigin } from '../../aop/evidence';
import { RESEARCH_SOURCE } from '../apply';
import { ownerPosture } from '../state';
import { splitBlocks } from '../stream';
import ElementLine from '../Line';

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
    expect(
      screen.getByText(
        'Loại hướng đi: Xuất khẩu · Dựa vào: A8 Xuất nhập khẩu và thuế quan, B7 Cung toàn ngành',
      ),
    ).toBeInTheDocument();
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
        { directionKind: 'export', kept: true, line: 'Thị trường lân cận còn rộng.', basis: ['A8'] },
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
    expect(screen.getAllByText(/^Xuất khẩu, phương án/)).toHaveLength(3);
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

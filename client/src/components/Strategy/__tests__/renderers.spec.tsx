import { render, screen } from '@testing-library/react';
import type { StrategyRecord } from 'librechat-data-provider';
import {
  addDays,
  businessDay,
  businessMonday,
  formatDay,
  formatQuantity,
  formatTime,
  honorific,
  initials,
  plainText,
  weekNumber,
  QUOTED_UNIT,
  QUOTED_PAD_UNIT,
} from '../format';
import { groupAnswers, nextRoundWindow } from '../pages/CheckInsPage';
import { blockSources, provenancesIn } from '../blocks';
import { Q, Sources, Txt, strategyYear } from '../ui';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string, values?: Record<string, string | number>) =>
    values ? `${key}:${Object.values(values).join('|')}` : key,
  useAuthContext: () => ({ user: { name: 'Anh Tuấn' } }),
}));
jest.mock('~/data-provider/Strategy', () => ({}));
jest.mock('../Advisor', () => ({ useAdvisor: () => ({ ready: false, open: jest.fn() }) }));

const estimate = { kind: 'estimate', method: 'Khảo sát' } as const;
const base = { ownerId: 'o', companyId: 'c', createdAt: '', updatedAt: '' };

describe('strategy number and date format', () => {
  it('writes numbers the Vietnamese way', () => {
    expect(formatQuantity({ value: 2.1, unit: 'tỷ đồng' })).toBe('2,1 tỷ đồng');
    expect(formatQuantity({ value: 1250, unit: 'khách' })).toBe('1.250 khách');
    expect(formatQuantity({ value: 15, unit: '%' })).toBe('15%');
  });

  it('reads a quoted number with no unit of its own as written', () => {
    expect(formatQuantity({ value: 10, unit: QUOTED_UNIT })).toBe('10');
    expect(formatQuantity({ value: 2027, unit: QUOTED_UNIT })).toBe('2027');
    expect(formatQuantity({ value: 26800, unit: QUOTED_UNIT })).toBe('26.800');
    // Only plausible years read without a separator; "8.000 căn" keeps its dot.
    expect(formatQuantity({ value: 8000, unit: QUOTED_UNIT })).toBe('8.000');
    // A date part written "03" keeps its zero, so "31/03" reads as quoted.
    expect(formatQuantity({ value: 3, unit: QUOTED_PAD_UNIT })).toBe('03');
    expect(formatQuantity({ value: 12, unit: QUOTED_PAD_UNIT })).toBe('12');
  });

  it('counts weeks the way people say them', () => {
    expect(weekNumber('2026-10-26')).toBe(44);
    expect(weekNumber('2027-03-01')).toBe(9);
    expect(weekNumber('2027-01-01')).toBe(53);
  });

  it('reads business days and times in Vietnam time', () => {
    expect(formatDay('2026-10-27')).toBe('27/10/2026');
    expect(formatTime('2026-10-31T09:05:00.000Z')).toBe('16:05');
    // 23:30 UTC on the 26th is already the 27th in Hồ Chí Minh City.
    expect(businessDay(new Date('2026-10-26T23:30:00Z'))).toBe('2026-10-27');
    expect(businessMonday(new Date('2026-11-01T10:00:00Z'))).toBe('2026-10-26');
    expect(addDays('2026-10-26', 7)).toBe('2026-11-02');
  });

  it('writes numbers into plain text and initials', () => {
    expect(
      plainText({
        text: 'Nợ {0} trước {1}',
        numbers: [
          { value: 2.1, unit: 'tỷ đồng', provenance: estimate },
          { value: 2, unit: 'tuần', provenance: estimate },
        ],
      }),
    ).toBe('Nợ 2,1 tỷ đồng trước 2 tuần');
    expect(initials('Nguyễn Văn Tuấn')).toBe('NT');
    expect(initials('chị Hà')).toBe('H');
    expect(initials('  ')).toBe('?');
    expect(honorific('anh Tuấn')).toBe('anh');
    expect(honorific('Mai Anh Tuấn')).toBe('anh/chị');
    expect(plainText({ text: 'Thắng bằng **giao đúng hẹn**', numbers: [] })).toBe(
      'Thắng bằng giao đúng hẹn',
    );
  });
});

describe('strategy renderers', () => {
  it('turns narrative placeholders into plain numbers with the source in the tooltip', () => {
    render(
      <Txt
        value={{
          text: 'Có {0} khách',
          numbers: [{ value: 1250, unit: 'khách', provenance: estimate }],
        }}
      />,
    );
    const number = screen.getByText('1.250 khách');
    expect(number).toHaveAttribute('title', 'com_ceo_prov_estimate:Khảo sát');
    expect(screen.queryByText(/theo trích dẫn/)).not.toBeInTheDocument();
  });

  it('labels a lone number with where it came from', () => {
    render(<Q quantity={{ value: 54, unit: 'ngày', provenance: estimate }} />);
    expect(screen.getByLabelText('54 ngày (com_ceo_prov_estimate:Khảo sát)')).toBeInTheDocument();
  });

  it('links each web source once, safely', () => {
    render(
      <Sources
        provenances={[
          { kind: 'web', sourceId: 'source-1' },
          { kind: 'web', sourceId: 'source-1' },
        ]}
        sources={{
          'source-1': { title: 'Báo cáo', url: 'https://example.com', publisher: 'GSO' },
        }}
      />,
    );
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer');
    expect(links[0]).toHaveAttribute('target', '_blank');
  });

  it('folds every estimate into one short entry with the methods on hover', () => {
    render(
      <Sources provenances={[estimate, { kind: 'estimate', method: 'Phiên năm' }, estimate]} />,
    );
    const entry = screen.getByText('com_ceo_src_estimate');
    expect(entry).toHaveAttribute('title', 'Khảo sát\nPhiên năm');
    expect(screen.queryByText(/Khảo sát/)).not.toBeInTheDocument();
  });

  it('bolds the marked words of advisor text, never the owner words', () => {
    render(<Txt value={{ text: 'Thắng bằng **giao đúng hẹn**, không đua giá', numbers: [] }} />);
    expect(screen.getByText('giao đúng hẹn').closest('b')).not.toBeNull();
    render(
      <Txt
        value={{
          text: 'Cứ **mở rộng** là bán được',
          provenance: { kind: 'owner', saidAt: '2026-10-12T02:00:00.000Z', quote: 'x' },
        }}
      />,
    );
    expect(screen.getByText('Cứ **mở rộng** là bán được')).toBeInTheDocument();
  });

  it('names the company paper a number comes from', () => {
    render(
      <Sources
        provenances={[
          { kind: 'record', title: 'Sổ sách' },
          { kind: 'record', title: 'Sổ sách' },
          { kind: 'record', title: 'Khảo sát T9/2026', outside: true },
        ]}
      />,
    );
    expect(screen.getAllByText('Sổ sách')).toHaveLength(1);
    expect(screen.getByText('Khảo sát T9/2026')).toHaveClass('src', 'ext');
    expect(screen.getByText('Sổ sách')).toHaveClass('src', 'so');
  });

  it('finds every source inside a block, or the ones it names', () => {
    const books = { kind: 'record', title: 'Sổ sách' } as const;
    const block = {
      slot: 'core',
      order: 1,
      title: { text: 'Tiền dùng được', numbers: [] },
      big: { quantity: { value: 6.8, unit: 'tỷ', provenance: books } },
    };
    expect(provenancesIn(block)).toEqual([books]);
    expect(blockSources(block as never)).toEqual([books]);
    expect(blockSources({ ...block, sources: [estimate] } as never)).toEqual([estimate]);
  });

  it('takes the breadcrumb year from the latest goal deadline', () => {
    const goal = {
      id: 'a'.repeat(24),
      title: { text: 'Giao đúng hẹn', numbers: [] },
      metric: 'tỷ lệ',
      target: { value: 95, unit: '%', provenance: estimate },
      deadline: '2027-12-31',
      ownerName: 'Hà',
      status: 'on_track' as const,
    };
    const overview = { goals: { items: [goal, { ...goal, deadline: '2028-06-30' }] } };
    expect(strategyYear(overview as never)).toBe(2028);
    expect(strategyYear(undefined, new Date('2026-10-27T00:00:00Z'))).toBe(2027);
  });
});

describe('weekly questions', () => {
  const head = (id: string, name: string) => ({
    ...base,
    id,
    name,
    role: 'Kinh doanh',
    active: true,
  });
  const round = {
    ...base,
    id: 'r',
    weekOf: '2026-10-26',
    status: 'closed',
    closesAt: '2026-10-30T09:00:00.000Z',
    questions: [
      { headId: 'h1', items: [{ id: 'q1', text: { text: 'Tuần sau làm gì?', numbers: [] } }] },
      { headId: 'h2', items: [{ id: 'q2', text: { text: 'Tuần sau làm gì? ', numbers: [] } }] },
    ],
  } as unknown as StrategyRecord<'round'>;

  it('groups answers by question and keeps who has not answered', () => {
    const answers = [
      {
        ...base,
        id: 'a1',
        roundId: 'r',
        headId: 'h1',
        answers: [{ questionId: 'q1', text: 'Gặp 3 dự án' }],
        submittedAt: '2026-10-30T08:40:00.000Z',
      },
    ] as unknown as StrategyRecord<'answer'>[];
    const groups = groupAnswers(round, [head('h1', 'chị Hà'), head('h2', 'anh Quang')], answers);
    expect(groups).toHaveLength(1);
    expect(groups[0].rows.map((row) => [row.head.name, row.text])).toEqual([
      ['chị Hà', 'Gặp 3 dự án'],
      ['anh Quang', undefined],
    ]);
  });

  it('asks about next week once Friday 16:00 has passed', () => {
    expect(nextRoundWindow(new Date('2026-10-27T03:00:00Z'))).toEqual({
      weekOf: '2026-10-26',
      closesAt: '2026-10-30T09:00:00.000Z',
    });
    expect(nextRoundWindow(new Date('2026-10-30T10:00:00Z'))).toEqual({
      weekOf: '2026-11-02',
      closesAt: '2026-11-06T09:00:00.000Z',
    });
  });
});

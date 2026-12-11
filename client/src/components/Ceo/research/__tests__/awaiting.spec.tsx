import { getDefaultStore } from 'jotai';
import { request } from 'librechat-data-provider';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { aop } from 'librechat-data-provider';
import type { ResearchRecord } from '../state';
import { clearResearch, researchAtom, useResearchRecord } from '../store';
import { effectiveDossier, newRecord, unreadIds } from '../state';
import ElementLine, { Lines } from '../Line';
import { viewOf } from '../hooks';

jest.mock('../../aop', () => ({ useAopGraph: () => ({}) }));

const COMPANY = 'co-awaiting';
const DIRECT_Q = 'Tại ngày 30/09/2026, đối tác thu hộ còn phải chuyển về bao nhiêu tiền?';
const UNREAD_LINE = 'Chưa kịp tổng hợp tầm nhìn và hướng đi lần này, bấm chạy lại phần này.';

const f4: aop.DossierItem = {
  elementId: 'F4',
  status: 'inferred',
  summary: 'Giữ 2 hướng đi.',
  kindsConsidered: [
    { directionKind: 'streamline', kept: true, line: 'Tồn kho tăng từ 140,4 lên 192,9 ngày.' },
    { directionKind: 'defend', kept: true, line: 'Tổn thất thu đổi dự kiến 7.071,14 tỷ đồng.' },
    {
      directionKind: 'direct',
      kept: false,
      line: 'Chưa biết phần tiền bán trực tiếp còn chờ đối tác chuyển về.',
      awaiting: { question: DIRECT_Q, unit: 'tỷ đồng' },
    },
    { directionKind: 'acquire', kept: false, line: 'Chưa có mục tiêu mua phù hợp.' },
  ],
};

const sse = (events: object[]): string =>
  events
    .map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`)
    .join('');

const fakeResponse = (text: string) =>
  ({ ok: true, status: 200, body: null, text: async () => text }) as unknown as Response;

function seed(patch: Partial<ResearchRecord>) {
  const rec: ResearchRecord = {
    ...newRecord('https://pnj.com.vn', 'pnj.com.vn', 0),
    status: 'done',
    jobId: 'job-1',
    ...patch,
  };
  act(() => {
    getDefaultStore().set(researchAtom, { [COMPANY]: rec });
  });
}

function Harness() {
  const rec = useResearchRecord(COMPANY);
  return rec ? <Lines view={viewOf(COMPANY, rec)} ids={['F4']} open /> : null;
}

afterEach(() => {
  clearResearch(COMPANY);
  jest.restoreAllMocks();
});

describe('F4 kinds waiting for the owner', () => {
  it('puts a waiting kind in its own block, never under "Đã xét và bỏ", and a kept defend first', () => {
    render(<ElementLine id="F4" item={f4} status="inferred" open />);
    const kept = screen
      .getAllByRole('heading', { level: 4 })
      .map((h) => h.textContent)
      .filter((t) => t === 'Xử lý rủi ro lớn nhất' || t === 'Tinh gọn');
    expect(kept).toEqual(['Xử lý rủi ro lớn nhất', 'Tinh gọn']);

    const waiting = screen.getByRole('region', { name: 'Chờ số từ anh/chị' });
    expect(within(waiting).getByText('Bán thẳng cho người dùng')).toBeInTheDocument();
    expect(within(waiting).getByText(DIRECT_Q, { exact: false })).toBeInTheDocument();

    const dropped = screen.getByRole('list', { name: 'Đã xét và bỏ' });
    expect(within(dropped).queryByText('Bán thẳng cho người dùng')).not.toBeInTheDocument();
    expect(within(dropped).getByText('Mua lại')).toBeInTheDocument();
    expect(screen.getByText('Đã xét và bỏ (1)')).toBeInTheDocument();
  });

  it('names kinds synthesis did not weigh on one quiet line, not under "Đã xét và bỏ"', () => {
    const item: aop.DossierItem = {
      ...f4,
      kindsConsidered: [
        { directionKind: 'streamline', kept: true, line: 'Tồn kho tăng từ 140,4 lên 192,9 ngày.' },
        { directionKind: 'acquire', kept: false, line: 'Chưa có mục tiêu mua phù hợp.' },
        { directionKind: 'green', kept: false, line: 'Chưa xét lần này.' },
        { directionKind: 'export', kept: false, line: '  Chưa xét lần này vì thiếu số.' },
      ],
    };
    const { container } = render(<ElementLine id="F4" item={item} status="inferred" open />);
    const quiet = container.querySelector('[data-unexamined]') as HTMLElement;
    expect(quiet).toHaveTextContent('Chưa xét lần này: Làm xanh, Xuất khẩu.');
    expect(quiet).toHaveAttribute('data-unexamined', '2');
    const dropped = screen.getByRole('list', { name: 'Đã xét và bỏ' });
    expect(within(dropped).getByText('Mua lại')).toBeInTheDocument();
    expect(within(dropped).queryByText('Làm xanh')).not.toBeInTheDocument();
    expect(screen.getByText('Đã xét và bỏ (1)')).toBeInTheDocument();
  });

  it('saves the number, then "Tính lại hướng đi" reruns synthesis with the answer', async () => {
    seed({
      items: [f4],
      dossier: { id: 'd1', items: [f4], failures: [] } as unknown as aop.Dossier,
    });
    const fetchSpy = jest
      .spyOn(request, 'authenticatedFetch')
      .mockResolvedValue(fakeResponse(sse([{ type: 'job', jobId: 'job-2' }])));
    render(<Harness />);

    const waiting = screen.getByRole('region', { name: 'Chờ số từ anh/chị' });
    const recompute = within(waiting).getByRole('button', { name: 'Tính lại hướng đi' });
    expect(recompute).toBeDisabled();

    fireEvent.change(within(waiting).getByLabelText(DIRECT_Q), { target: { value: '120' } });
    fireEvent.click(within(waiting).getByRole('button', { name: 'Lưu' }));
    expect(within(waiting).getByText('Anh/chị nói: 120 tỷ đồng')).toBeInTheDocument();

    fireEvent.click(within(waiting).getByRole('button', { name: 'Tính lại hướng đi' }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).toEqual({
      url: 'https://pnj.com.vn',
      retry: ['synthesis'],
      jobId: 'job-1',
      ownerAnswers: [{ directionKind: 'direct', answer: '120 tỷ đồng' }],
    });
  });

  it('keeps a direction answer out of the F4 line the engine reads', () => {
    const rec: ResearchRecord = {
      ...newRecord('https://pnj.com.vn', 'pnj.com.vn', 0),
      status: 'done',
      items: [f4],
      dossier: { id: 'd1', items: [f4], failures: [] } as unknown as aop.Dossier,
      answers: {
        [`F4:${DIRECT_Q}`]: {
          elementId: 'F4',
          label: 'Bán thẳng cho người dùng',
          unit: 'tỷ đồng',
          low: 120,
          high: 120,
          text: '120 tỷ đồng',
          directionKind: 'direct',
        },
      },
    };
    expect(effectiveDossier(rec)?.items).toEqual([f4]);
  });
});

describe('an element synthesis did not reach', () => {
  const unreadF4: aop.DossierItem = { elementId: 'F4', status: 'missing', summary: UNREAD_LINE };
  const failure: aop.DossierFailure = {
    group: 'synthesis',
    message: UNREAD_LINE,
    elementIds: ['F4', 'F1'],
  };

  it('is unread when the failure lists it, even though the dossier has a missing row', () => {
    const found: aop.DossierItem = { elementId: 'F1', status: 'inferred', summary: 'Tầm nhìn.' };
    expect([...unreadIds([failure], [unreadF4, found]).keys()]).toEqual(['F4']);
  });

  it('shows the reason once and "Chạy lại phần này" reruns synthesis', async () => {
    seed({
      items: [unreadF4],
      failures: [failure],
      dossier: { id: 'd1', items: [unreadF4], failures: [failure] } as unknown as aop.Dossier,
    });
    const fetchSpy = jest
      .spyOn(request, 'authenticatedFetch')
      .mockResolvedValue(fakeResponse(sse([{ type: 'job', jobId: 'job-2' }])));
    render(<Harness />);

    expect(screen.getAllByText(UNREAD_LINE)).toHaveLength(1);
    expect(screen.queryByText('Hồ sơ chưa có dòng này.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Chạy lại phần này' }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).toEqual({
      url: 'https://pnj.com.vn',
      retry: ['synthesis'],
      jobId: 'job-1',
    });
  });

  it('a synthesis rerun carries the numbers the owner already gave', async () => {
    seed({
      items: [unreadF4],
      failures: [failure],
      dossier: { id: 'd1', items: [unreadF4], failures: [failure] } as unknown as aop.Dossier,
      answers: {
        [`F4:${DIRECT_Q}`]: {
          elementId: 'F4',
          label: 'Bán thẳng cho người dùng',
          unit: 'tỷ đồng',
          low: 120,
          high: 120,
          text: '120 tỷ đồng',
          directionKind: 'direct',
        },
      },
    });
    const fetchSpy = jest
      .spyOn(request, 'authenticatedFetch')
      .mockResolvedValue(fakeResponse(sse([{ type: 'job', jobId: 'job-2' }])));
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Chạy lại phần này' }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)).ownerAnswers).toEqual([
      { directionKind: 'direct', answer: '120 tỷ đồng' },
    ]);
  });

  it('a row searched and not found stays as it is, with no retry', () => {
    const notFound: aop.DossierItem = {
      elementId: 'F4',
      status: 'missing',
      summary: 'Chưa tìm thấy dữ kiện công khai cho mục này.',
    };
    seed({ items: [notFound] });
    render(<Harness />);
    expect(screen.getByText('Chưa tìm thấy dữ kiện công khai cho mục này.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chạy lại phần này' })).not.toBeInTheDocument();
  });
});

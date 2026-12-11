import { aop } from 'librechat-data-provider';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ResearchRecord } from '../state';
import { STEPS, STEP_ELEMENTS, checklist, stepOfLabel } from '../checklist';
import { applyEvent, applySnapshot, newRecord } from '../state';
import ResearchProgress from '../Progress';
import { viewOf } from '../hooks';

jest.mock('../../aop', () => ({ useAopGraph: () => ({}) }));

/** The labels the research server sends today, one per step. */
const LABELS: Record<aop.DossierGroup, string> = {
  site: 'Đang đọc website của công ty',
  macro: 'Đang tìm số liệu kinh tế vĩ mô của Việt Nam',
  industry: 'Đang tìm tình hình ngành và đối thủ',
  company: 'Đang đọc báo cáo tài chính và báo cáo thường niên của công ty',
  regulation: 'Đang tìm quy định, rủi ro và ràng buộc',
  synthesis: 'Đang soạn tầm nhìn, hướng đi và điểm xem lại',
};

const item = (elementId: aop.ElementId, title?: string): aop.DossierItem => ({
  elementId,
  status: 'sourced',
  summary: `Dòng ${elementId}.`,
  ...(title ? { sources: [{ title, url: 'https://example.com/a.pdf' }] } : {}),
});

const fold = (events: aop.ResearchStreamEvent[]): ResearchRecord =>
  events.reduce(
    (rec, e) => applyEvent(rec, e, 0),
    newRecord('https://hoaphat.com.vn', 'hoaphat.com.vn', 0),
  );

const stateOf = (rec: ResearchRecord) =>
  Object.fromEntries(checklist(rec).map((row) => [row.step, row.state]));

describe('the step checklist', () => {
  it('knows every step the server labels today, and covers each searched element once', () => {
    for (const step of STEPS) {
      expect(stepOfLabel(LABELS[step])).toBe(step);
    }
    expect(stepOfLabel('Đã có số liệu vĩ mô tuần này, dùng lại')).toBe('macro');
    expect(stepOfLabel('Đã có thông tin ngành tuần này, dùng lại')).toBe('industry');
    const all = STEPS.flatMap((s) => STEP_ELEMENTS[s]);
    expect(new Set(all).size).toBe(all.length);
  });

  it('takes its elements from the server sections, counting A15 and A16 under the macro step', () => {
    const server = new Set(Object.values(aop.SECTION_ELEMENTS).flat());
    expect(new Set(STEPS.flatMap((s) => STEP_ELEMENTS[s]))).toEqual(server);
    expect(STEP_ELEMENTS.macro).toContain('A15');
    expect(STEP_ELEMENTS.regulation).not.toContain('A15');
    expect(STEP_ELEMENTS.regulation).toContain('E1');
  });

  it('reads the steps in order from labels alone: waiting, working, done with a count', () => {
    const rec = fold([
      { type: 'step', label: LABELS.macro },
      { type: 'step', label: LABELS.site },
      { type: 'item', item: item('A1') },
      { type: 'item', item: item('A3') },
      { type: 'step', label: LABELS.industry },
    ]);
    expect(stateOf(rec)).toEqual({
      site: 'done',
      macro: 'now',
      industry: 'now',
      company: 'wait',
      regulation: 'wait',
      synthesis: 'wait',
    });
    const macro = checklist(rec).find((r) => r.step === 'macro');
    expect(macro).toMatchObject({ found: 2, total: 16, live: 'Vừa có: A3 Lãi suất và tín dụng' });
  });

  it('marks the earlier steps done once synthesis starts, and a failed step with its message', () => {
    const failure: aop.DossierFailure = {
      group: 'company',
      message: 'Chưa đọc được báo cáo tài chính lần này, thử lại.',
      elementIds: ['C5', 'C6'],
    };
    let rec = fold(STEPS.map((s) => ({ type: 'step', label: LABELS[s] }) as const));
    expect(stateOf(rec).company).toBe('done');
    expect(stateOf(rec).synthesis).toBe('now');
    rec = { ...rec, status: 'done', failures: [failure] };
    const row = checklist(rec).find((r) => r.step === 'company');
    expect(row?.state).toBe('failed');
    expect(row?.failure).toBe(failure);
  });

  it('shows what the active step searches and reads when the step event says so', () => {
    const searching = fold([
      {
        type: 'step',
        label: 'Đang tìm báo cáo thường niên',
        section: 'company',
        phase: 'search',
        query: 'Hòa Phát báo cáo thường niên 2025',
      },
    ]);
    expect(checklist(searching).find((r) => r.step === 'company')?.live).toBe(
      'Đang tìm: Hòa Phát báo cáo thường niên 2025',
    );
    const reading = fold([
      {
        type: 'step',
        label: 'Đang đọc một trang',
        section: 'company',
        phase: 'read',
        source: { title: 'Báo cáo thường niên 2025', host: 'hoaphat.com.vn' },
      },
    ]);
    expect(checklist(reading).find((r) => r.step === 'company')?.live).toBe(
      'Đang đọc: Báo cáo thường niên 2025 (hoaphat.com.vn)',
    );
  });

  it('takes a step as done with the count the server sends, before the run ends', () => {
    const rec = fold([
      { type: 'step', label: LABELS.macro, section: 'macro', phase: 'start' },
      { type: 'step', label: 'Xong phần vĩ mô', section: 'macro', phase: 'done', count: 14 },
    ]);
    expect(checklist(rec).find((r) => r.step === 'macro')).toMatchObject({
      state: 'done',
      found: 14,
    });
  });

  it('rebuilds the same rows from the GET replay of step events', () => {
    const events: aop.ResearchStep[] = [
      { label: LABELS.macro, section: 'macro', phase: 'start' },
      {
        label: 'Đang đọc một trang',
        section: 'macro',
        phase: 'read',
        source: { title: 'Niên giám thống kê', host: 'gso.gov.vn' },
      },
    ];
    const live = fold(events.map((e) => ({ type: 'step', ...e }) as const));
    const reloaded = applySnapshot(newRecord('https://hoaphat.com.vn', 'hoaphat.com.vn', 0), {
      id: 'job-1',
      status: 'running',
      steps: events.map((e) => e.label),
      stepEvents: events,
      items: [],
      failures: [],
    });
    expect(checklist(reloaded)).toEqual(checklist(live));
  });

  it('gives the same states after a reload that replays every step, then every line', () => {
    const live = fold([
      { type: 'step', label: LABELS.macro },
      { type: 'item', item: item('A1') },
      { type: 'step', label: LABELS.site },
      { type: 'step', label: LABELS.company },
      { type: 'item', item: item('C3') },
    ]);
    const replay = fold([
      { type: 'step', label: LABELS.macro },
      { type: 'step', label: LABELS.site },
      { type: 'step', label: LABELS.company },
      { type: 'item', item: item('A1') },
      { type: 'item', item: item('C3') },
    ]);
    expect(checklist({ ...replay, stepDetails: undefined })).toEqual(checklist(live));
  });
});

describe('the wait screen', () => {
  it('shows the checklist, the count out of 87, the plain expectation and no countdown', () => {
    const rec = fold([
      { type: 'step', label: LABELS.macro },
      { type: 'step', label: LABELS.site },
      { type: 'item', item: item('A1') },
    ]);
    render(<ResearchProgress view={viewOf('co-wait', rec)} />);
    const list = screen.getByRole('list', { name: 'Các bước tìm hiểu' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.map((r) => r.getAttribute('data-step'))).toEqual([...STEPS]);
    expect(within(rows[1]).getByText('đang làm · 1/16')).toBeInTheDocument();
    expect(within(rows[2]).getByText('chờ')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Đã có 1 trên 87 mục');
    expect(
      screen.getByText('Thường mất khoảng 5 phút; anh/chị có thể đọc phần đã xong trong lúc chờ.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/còn lại|còn khoảng/)).not.toBeInTheDocument();
  });

  it('opens a group to read the lines already found, with their source', () => {
    const rec = fold([
      { type: 'step', label: LABELS.macro },
      { type: 'item', item: item('A3', 'Ngân hàng Thế giới') },
    ]);
    const { container } = render(<ResearchProgress view={viewOf('co-wait', rec)} />);
    const groupA = container.querySelector('[data-group="A"]') as HTMLElement;
    fireEvent.click(within(groupA).getByText('A. Vĩ mô chung'));
    expect(within(groupA).getByText('Lãi suất và tín dụng')).toBeInTheDocument();
    expect(within(groupA).getAllByText(/Ngân hàng Thế giới/).length).toBeGreaterThan(0);
  });

  it('shows how long the research took only when it was watched, never "0 giây"', () => {
    const loaded = applySnapshot(newRecord('https://hoaphat.com.vn', 'hoaphat.com.vn', 0), {
      id: 'job-1',
      status: 'done',
      steps: [LABELS.macro],
      items: [item('A1')],
      failures: [],
      dossier: { id: 'd1', items: [item('A1')], failures: [] } as unknown as aop.Dossier,
    });
    expect(loaded.status).toBe('done');
    expect(loaded.finishedAt).toBeNull();
    const { unmount } = render(<ResearchProgress view={viewOf('co-wait', loaded)} />);
    expect(screen.getByRole('status')).not.toHaveTextContent(/giây|phút/);
    unmount();

    const watched: ResearchRecord = {
      ...fold([{ type: 'step', label: LABELS.macro }]),
      status: 'done',
      jobId: 'job-1',
      startedAt: 0,
      finishedAt: 95_000,
    };
    render(<ResearchProgress view={viewOf('co-wait', watched)} />);
    expect(screen.getByRole('status')).toHaveTextContent(' · 1 phút 35 giây');
  });

  it('gives a failed step its own "Thử lại" that reruns only that step', () => {
    const rec: ResearchRecord = {
      ...fold(STEPS.map((s) => ({ type: 'step', label: LABELS[s] }) as const)),
      status: 'done',
      jobId: 'job-1',
      failures: [
        { group: 'industry', message: 'Chưa tìm được thông tin ngành; phần này để trống.' },
      ],
    };
    const view = { ...viewOf('co-wait', rec), retry: jest.fn() };
    render(<ResearchProgress view={view} />);
    expect(
      screen.getByText('Chưa tìm được thông tin ngành; phần này để trống.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại bước Ngành' }));
    expect(view.retry).toHaveBeenCalledWith('industry');
  });
});

import { getDefaultStore } from 'jotai';
import { request } from 'librechat-data-provider';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { aop } from 'librechat-data-provider';
import type { ResearchRecord } from '../state';
import { clearResearch, researchAtom, startResearch, useResearchRecord } from '../store';
import { applyEvent, newRecord, unreadIds } from '../state';
import ResearchProgress, { FailureLines } from '../Progress';
import { ResearchHttpError, postResearch, splitBlocks } from '../stream';
import { viewOf } from '../hooks';
import en from '~/locales/en/translation.json';

const COMPANY = 'co-retry';
const FAILURE: aop.DossierFailure = {
  group: 'company',
  message: 'Chưa đọc được báo cáo tài chính lần này, thử lại.',
  elementIds: ['C5', 'C6'],
};

const sse = (events: object[]): string =>
  events
    .map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`)
    .join('');

function fakeResponse(text: string) {
  return { ok: true, status: 200, body: null, text: async () => text } as unknown as Response;
}

function Harness() {
  const rec = useResearchRecord(COMPANY);
  return rec ? <FailureLines view={viewOf(COMPANY, rec)} /> : null;
}

afterEach(() => {
  clearResearch(COMPANY);
  jest.restoreAllMocks();
});

describe('stream parser', () => {
  it('reads complete blocks and keeps the unfinished tail for the next chunk', () => {
    const text = sse([
      { type: 'job', jobId: 'j1' },
      { type: 'step', label: 'Đang đọc website' },
    ]);
    const { events, rest } = splitBlocks(`${text}event: step\ndata: {"type":"st`);
    expect(events).toEqual([
      { type: 'job', jobId: 'j1' },
      { type: 'step', label: 'Đang đọc website' },
    ]);
    expect(rest).toBe('event: step\ndata: {"type":"st');
  });

  it('replaces a line when the same element id arrives again', () => {
    const item = (summary: string): aop.DossierItem => ({
      elementId: 'A1',
      status: 'sourced',
      summary,
    });
    let rec = newRecord('https://example.com', 'example.com', 0);
    rec = applyEvent(rec, { type: 'item', item: item('một') });
    rec = applyEvent(rec, { type: 'item', item: item('hai') });
    expect(rec.items).toEqual([item('hai')]);
  });
});

describe('failure line with retry', () => {
  it('treats the listed ids as unread, not missing', () => {
    const unread = unreadIds([FAILURE], []);
    expect([...unread.keys()]).toEqual(['C5', 'C6']);
  });

  it('names the missing part and reruns only that group on "Thử lại"', async () => {
    const rec: ResearchRecord = {
      ...newRecord('https://example.com', 'example.com', 0),
      status: 'done',
      jobId: 'job-1',
      failures: [FAILURE],
      dossier: { id: 'd1', failures: [FAILURE] } as unknown as aop.Dossier,
    };
    act(() => {
      getDefaultStore().set(researchAtom, { [COMPANY]: rec });
    });
    const fetchSpy = jest
      .spyOn(request, 'authenticatedFetch')
      .mockResolvedValue(fakeResponse(sse([{ type: 'job', jobId: 'job-2' }])));

    render(<Harness />);
    expect(screen.getByText(FAILURE.message)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));

    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe(`/api/ceo/companies/${COMPANY}/aop/research`);
    expect(JSON.parse(String(init?.body))).toEqual({
      url: 'https://example.com',
      retry: ['company'],
      jobId: 'job-1',
    });
    // The line goes away while that part is read again.
    expect(screen.queryByText(FAILURE.message)).not.toBeInTheDocument();
  });

  it('Round 7 M-2: carries code on ResearchHttpError and shows the localized ceo_seed_unavailable message, not the server text, in the research error state', async () => {
    jest.spyOn(request, 'authenticatedFetch').mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({
        code: 'ceo_seed_unavailable',
        message: 'raw server text',
      }),
    } as unknown as Response);

    await expect(
      postResearch(
        COMPANY,
        { url: 'https://example.com' },
        () => undefined,
        new AbortController().signal,
      ),
    ).rejects.toBeInstanceOf(ResearchHttpError);
    await expect(
      postResearch(
        COMPANY,
        { url: 'https://example.com' },
        () => undefined,
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({
      status: 503,
      code: 'ceo_seed_unavailable',
    });

    function ProgressHarness() {
      const rec = useResearchRecord(COMPANY);
      return rec ? <ResearchProgress view={viewOf(COMPANY, rec)} /> : null;
    }

    render(<ProgressHarness />);
    act(() => {
      startResearch(COMPANY, 'https://example.com', 'example.com');
    });

    expect(await screen.findByText(en.com_cos_research_seed_unavailable)).toBeInTheDocument();
    expect(screen.queryByText('raw server text')).not.toBeInTheDocument();

    // A rerun that fails for another reason shows that reason, not the earlier localized line.
    jest
      .spyOn(request, 'authenticatedFetch')
      .mockResolvedValue(fakeResponse(sse([{ type: 'error', message: 'Lỗi khác khi đọc lại.' }])));
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Lỗi khác khi đọc lại.')).toBeInTheDocument();
    expect(screen.queryByText(en.com_cos_research_seed_unavailable)).not.toBeInTheDocument();
  });
});

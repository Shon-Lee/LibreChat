import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PublicCheckin from '../PublicCheckin';

jest.mock('~/hooks', () => ({ useLocalize: () => (key: string) => key }));
const mockFetch = jest.fn();
const data = {
  companyName: 'Company',
  headName: 'Lan',
  roundId: 'a'.repeat(24),
  weekOf: '2026-10-26',
  questions: Array.from({ length: 4 }, (_, i) => ({ id: String(i), text: `Question ${i}` })),
};
function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    logger: { log: () => {}, warn: () => {}, error: () => {} },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/checkin/private-token']}>
        <Routes>
          <Route path="/checkin/:token" element={<PublicCheckin />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  globalThis.fetch = mockFetch;
  mockFetch.mockReset().mockResolvedValue({ ok: true, json: async () => ({ data }) });
});
it('renders loading without requiring auth', () => {
  mockFetch.mockReturnValue(new Promise(() => {}));
  renderPage();
  expect(screen.getByRole('status')).toHaveTextContent('com_strategy_public_loading');
});
it('shows company/head and four labeled textareas, submits round identity and shows success', async () => {
  renderPage();
  expect(await screen.findByText('Company')).toBeInTheDocument();
  expect(screen.getByText('Lan')).toBeInTheDocument();
  expect(screen.getAllByRole('textbox')).toHaveLength(4);
  expect(screen.getByRole('button', { name: 'com_strategy_public_submit' })).toBeDisabled();
  for (const textarea of screen.getAllByRole('textbox'))
    fireEvent.change(textarea, { target: { value: 'Progress' } });
  fireEvent.click(screen.getByRole('button', { name: 'com_strategy_public_submit' }));
  expect(await screen.findByText('com_strategy_public_success')).toBeInTheDocument();
  expect(mockFetch).toHaveBeenLastCalledWith(
    expect.stringContaining('/api/strategy/public/checkin/private-token'),
    expect.objectContaining({
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      body: JSON.stringify({
        roundId: data.roundId,
        answers: data.questions.map((q) => ({ questionId: q.id, text: 'Progress' })),
      }),
    }),
  );
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});
it.each([
  ['LINK_UNAVAILABLE', 'com_strategy_public_unavailable'],
  ['RATE_LIMITED', 'com_strategy_public_rate'],
  ['REQUEST_FAILED', 'com_strategy_public_error'],
])('shows friendly load error %s', async (code, expected) => {
  const statuses: Record<string, number> = {
    LINK_UNAVAILABLE: 404,
    RATE_LIMITED: 429,
    REQUEST_FAILED: 500,
  };
  mockFetch.mockResolvedValue({ ok: false, status: statuses[code] });
  renderPage();
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(expected);
});
it.each(['ALREADY_SUBMITTED', 'LINK_UNAVAILABLE', 'REQUEST_FAILED'])(
  'handles submit error %s and preserves input on retryable failures',
  async (code) => {
    const statuses: Record<string, number> = {
      ALREADY_SUBMITTED: 409,
      LINK_UNAVAILABLE: 404,
      REQUEST_FAILED: 500,
    };
    mockFetch
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data }) })
      .mockResolvedValue({ ok: false, status: statuses[code] });
    renderPage();
    await screen.findByText('Company');
    for (const textarea of screen.getAllByRole('textbox'))
      fireEvent.change(textarea, { target: { value: 'Progress' } });
    fireEvent.click(screen.getByRole('button', { name: 'com_strategy_public_submit' }));
    await screen.findByRole('alert');
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
    if (code === 'REQUEST_FAILED')
      expect(screen.getAllByRole('textbox')[0]).toHaveValue('Progress');
    else expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  },
);

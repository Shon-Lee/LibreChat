import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { EModelEndpoint } from 'librechat-data-provider';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { TModelSpec } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import { AdvisorPanel, AdvisorProvider, advisorUrl, useAdvisor } from '../Advisor';
import { ADVISOR_AGENT, ADVISOR_SPEC } from '../constants';
import mockVi from '~/locales/vi/translation.json';
import StartPage from '../pages/StartPage';

const spec: TModelSpec = {
  name: ADVISOR_SPEC,
  label: 'Quân sư',
  preset: { endpoint: EModelEndpoint.agents, agent_id: ADVISOR_AGENT },
};
const mockMutate = jest.fn();
let mockSpecs = [spec];
let mockAgents: Record<string, object> | undefined = { [ADVISOR_AGENT]: { id: ADVISOR_AGENT } };
let mockCreateState = { isLoading: false, isSuccess: false, isError: false };
let mockCatalogError = false;

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: keyof typeof mockVi, options?: Record<string, string | number>) =>
    Object.entries(options ?? {}).reduce<string>(
      (text, [name, value]) => text.replace(`{{${name}}}`, String(value)),
      mockVi[key] ?? key,
    ),
}));
jest.mock('~/Providers', () => ({ useAgentsMapContext: () => mockAgents }));
jest.mock('~/data-provider', () => ({
  useGetStartupConfig: () => ({ data: { modelSpecs: { list: mockSpecs } } }),
  useListAgentsQuery: () => ({ isError: mockCatalogError }),
}));
jest.mock('~/data-provider/Strategy', () => ({
  useCreateStrategyCompanyMutation: () => ({ ...mockCreateState, mutate: mockMutate }),
}));

function Opener({
  text = '',
  submit,
  conversationId,
}: {
  text?: string;
  submit?: boolean;
  conversationId?: string;
}) {
  const advisor = useAdvisor();
  return (
    <>
      <button type="button" onClick={() => advisor.open(text, submit)}>
        {OPEN}
      </button>
      <button type="button" onClick={() => advisor.toggle(conversationId)}>
        {TOGGLE}
      </button>
    </>
  );
}

const OPEN = 'open';
const TOGGLE = 'toggle';

function mount(children: ReactNode, path = '/strategy/today') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AdvisorProvider>
        {children}
        <AdvisorPanel context="Hôm nay" />
      </AdvisorProvider>
    </MemoryRouter>,
  );
}

const frameTitle = mockVi.com_ceo_assistant_frame;
const frameUrl = () =>
  new URL(screen.getByTitle(frameTitle).getAttribute('src') ?? '', 'https://x');

beforeEach(() => {
  mockMutate.mockReset();
  mockSpecs = [spec];
  mockAgents = { [ADVISOR_AGENT]: { id: ADVISOR_AGENT } };
  mockCreateState = { isLoading: false, isSuccess: false, isError: false };
  mockCatalogError = false;
});

describe('advisorUrl', () => {
  it('opens the bound conversation when there is nothing to ask', () => {
    expect(advisorUrl({ conversationId: 'bound-chat' })).toBe('/c/bound-chat');
    expect(advisorUrl({ conversationId: 'a/b' })).toBe('/c/a%2Fb');
  });

  it('starts a fresh Quân sư chat with the text left in the composer', () => {
    const url = new URL(advisorUrl({ text: 'Giúp em', conversationId: 'bound-chat' }), 'https://x');
    expect(url.pathname).toBe('/c/new');
    expect(url.searchParams.get('spec')).toBe(ADVISOR_SPEC);
    expect(url.searchParams.get('prompt')).toBe('Giúp em');
    expect(url.searchParams.has('submit')).toBe(false);
  });

  it('auto-sends only when asked', () => {
    const url = new URL(advisorUrl({ text: 'Bắt đầu', submit: true }), 'https://x');
    expect(url.searchParams.get('submit')).toBe('true');
  });
});

describe('advisor panel', () => {
  it('opens a fresh chat with an editable starter', () => {
    mount(<Opener text="Kiểm giùm em lời này" />);
    expect(screen.queryByTitle(frameTitle)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(frameUrl().pathname).toBe('/c/new');
    expect(frameUrl().searchParams.get('prompt')).toBe('Kiểm giùm em lời này');
    expect(frameUrl().searchParams.has('submit')).toBe(false);
    expect(screen.getByText(/Hôm nay/)).toBeInTheDocument();
  });

  it('shows the bound conversation from the top bar and closes', () => {
    mount(<Opener conversationId="bound-chat" />);
    fireEvent.click(screen.getByRole('button', { name: 'toggle' }));
    expect(screen.getByTitle(frameTitle)).toHaveAttribute('src', '/c/bound-chat');
    fireEvent.click(screen.getByRole('button', { name: mockVi.com_ceo_close_assistant }));
    expect(screen.queryByTitle(frameTitle)).not.toBeInTheDocument();
  });

  it.each([
    ['spec', 'com_strategy_advisor_missing_spec'],
    ['wrong-agent', 'com_strategy_advisor_missing_spec'],
    ['agent', 'com_strategy_advisor_missing_agent'],
    ['loading', 'com_strategy_advisor_loading'],
    ['error', 'com_strategy_advisor_load_error'],
  ] as const)('never opens a chat when the %s is unavailable', (missing, reason) => {
    if (missing === 'spec') mockSpecs = [];
    if (missing === 'wrong-agent')
      mockSpecs = [{ ...spec, preset: { ...spec.preset, agent_id: 'another-agent' } }];
    if (missing === 'agent') mockAgents = {};
    if (missing === 'loading') mockAgents = undefined;
    if (missing === 'error') {
      mockAgents = undefined;
      mockCatalogError = true;
    }
    mount(<Opener text="x" />);
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(screen.queryByTitle(frameTitle)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'toggle' }));
    expect(screen.queryByTitle(frameTitle)).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(mockVi[reason]);
  });
});

describe('start page hand-off', () => {
  it.each(['website', 'description', 'both'])(
    'sends the first message only after %s is saved',
    (input) => {
      mount(<StartPage />, '/strategy/start');
      if (input !== 'description')
        fireEvent.change(screen.getByPlaceholderText(mockVi.com_strategy_start_placeholder), {
          target: { value: 'example.com' },
        });
      if (input !== 'website') {
        fireEvent.click(screen.getByText(mockVi.com_strategy_start_no_website));
        fireEvent.change(
          screen.getByPlaceholderText(mockVi.com_strategy_start_description_placeholder),
          { target: { value: 'Công ty em làm đồ gỗ.' } },
        );
      }
      const button = screen.getByRole('button', { name: mockVi.com_strategy_start_submit });
      fireEvent.click(button);
      fireEvent.click(button);
      expect(mockMutate).toHaveBeenCalledTimes(1);
      expect(screen.queryByTitle(frameTitle)).not.toBeInTheDocument();
      const [payload, callbacks] = mockMutate.mock.calls[0];
      expect(payload).toEqual({
        ...(input !== 'description' ? { websiteUrl: 'https://example.com' } : {}),
        ...(input !== 'website' ? { ownerDescription: 'Công ty em làm đồ gỗ.' } : {}),
      });
      act(() => callbacks.onSuccess());
      const text = [
        input !== 'description' ? 'Đây là website công ty em: https://example.com' : '',
        input !== 'website' ? 'Công ty em làm đồ gỗ.' : '',
        mockVi.com_strategy_handoff_start,
      ]
        .filter(Boolean)
        .join('\n');
      expect(frameUrl().searchParams.get('prompt')).toBe(text);
      expect(frameUrl().searchParams.get('submit')).toBe('true');
    },
  );

  it('allows a retry after company creation fails', () => {
    mount(<StartPage />, '/strategy/start');
    fireEvent.change(screen.getByPlaceholderText(mockVi.com_strategy_start_placeholder), {
      target: { value: 'example.com' },
    });
    const button = screen.getByRole('button', { name: mockVi.com_strategy_start_submit });
    fireEvent.click(button);
    act(() => mockMutate.mock.calls[0][1].onError());
    expect(screen.queryByTitle(frameTitle)).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText(mockVi.com_strategy_start_placeholder)).toHaveValue(
      'example.com',
    );
    fireEvent.click(button);
    expect(mockMutate).toHaveBeenCalledTimes(2);
  });

  it('lets an owner start a named company and compare options without an AI provider', () => {
    mockAgents = {};
    render(
      <MemoryRouter initialEntries={['/strategy/start']}>
        <AdvisorProvider>
          <Routes>
            <Route path="/strategy/start" element={<StartPage />} />
            <Route path="/strategy/options" element={<p>Manual comparison</p>} />
          </Routes>
          <AdvisorPanel context="Bắt đầu" />
        </AdvisorProvider>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText(/Tên công ty/), { target: { value: 'An Thái' } });
    fireEvent.click(screen.getByText(mockVi.com_strategy_start_no_website));
    fireEvent.change(
      screen.getByPlaceholderText(mockVi.com_strategy_start_description_placeholder),
      {
        target: { value: 'Kinh doanh thép' },
      },
    );
    fireEvent.click(screen.getByRole('button', { name: mockVi.com_strategy_start_submit }));
    expect(mockMutate.mock.calls[0][0]).toEqual({
      name: 'An Thái',
      ownerDescription: 'Kinh doanh thép',
    });
    act(() => mockMutate.mock.calls[0][1].onSuccess());
    expect(screen.getByText('Manual comparison')).toBeInTheDocument();
    expect(screen.queryByTitle(frameTitle)).not.toBeInTheDocument();
  });

  it('keeps the start page mounted while the refreshed company list arrives', () => {
    function Start({ hasCompany }: { hasCompany: boolean }) {
      return (
        <MemoryRouter initialEntries={['/strategy/start']}>
          <AdvisorProvider>
            <StartPage hasCompany={hasCompany} />
            <AdvisorPanel context="Bắt đầu" />
          </AdvisorProvider>
        </MemoryRouter>
      );
    }
    const view = render(<Start hasCompany={false} />);
    fireEvent.change(screen.getByPlaceholderText(mockVi.com_strategy_start_placeholder), {
      target: { value: 'example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: mockVi.com_strategy_start_submit }));
    mockCreateState = { isLoading: true, isSuccess: false, isError: false };
    view.rerender(<Start hasCompany />);
    expect(screen.getByPlaceholderText(mockVi.com_strategy_start_placeholder)).toBeInTheDocument();
    mockCreateState = { isLoading: false, isSuccess: true, isError: false };
    view.rerender(<Start hasCompany />);
    expect(screen.getByPlaceholderText(mockVi.com_strategy_start_placeholder)).toBeInTheDocument();
    act(() => mockMutate.mock.calls[0][1].onSuccess());
    expect(screen.getByTitle(frameTitle)).toBeInTheDocument();
  });
});

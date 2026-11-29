import { act, renderHook } from '@testing-library/react';
import { EModelEndpoint } from 'librechat-data-provider';
import useNewConvo from '../useNewConvo';

const mockNavigate = jest.fn();
const mockSetConversation = jest.fn();
const mockSearch = new URLSearchParams('q=old&submit=true&projectId=old-project&agent_id=other');

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [mockSearch],
}));
jest.mock('recoil', () => ({
  useRecoilValue: () => null,
  useRecoilCallback: (factory: () => object) => factory(),
}));
jest.mock('librechat-data-provider/react-query', () => ({
  useGetModelsQuery: () => ({ data: {} }),
}));
jest.mock('~/data-provider', () => ({
  useGetStartupConfig: () => ({ data: {} }),
  useGetEndpointsQuery: () => ({ data: { agents: {} } }),
  useDeleteFilesMutation: () => ({ mutateAsync: jest.fn() }),
}));
jest.mock('../Conversations/useGetConversation', () => () => () => null);
jest.mock('../Conversations/useNavigateToConvo', () => ({ supersedeNavigation: jest.fn() }));
jest.mock('../Assistants/useAssistantListMap', () => () => ({}));
jest.mock('../Files/useFileHandling', () => ({ clearUploadRecovery: jest.fn() }));
jest.mock('../Agents', () => ({ useApplyModelSpecEffects: () => jest.fn() }));
jest.mock('../Audio', () => ({ usePauseGlobalAudio: () => ({ pauseGlobalAudio: jest.fn() }) }));
jest.mock('~/hooks', () => ({ useHasAccess: () => true }));
jest.mock('~/Providers', () => ({ useAgentsMapContext: () => ({}) }));
jest.mock('~/Providers/ChatSettingsContext', () => ({
  useChatSettings: () => ({ saveDrafts: true }),
}));
jest.mock('~/store', () => ({
  __esModule: true,
  default: {
    defaultPreset: 'default',
    useClearConvoState: () => jest.fn(),
    useSetConversationAtom: () => ({ setConversation: mockSetConversation }),
  },
}));
jest.mock('~/utils', () => ({
  ...jest.requireActual('~/utils/drafts'),
  buildDefaultConvo: jest.requireActual('~/utils/buildDefaultConvo').default,
  getDefaultEndpoint: () => 'agents',
  getDefaultModelSpec: () => ({}),
  getLocalStorageItems: () => ({}),
  hasModelSelection: () => true,
  requestChatFocus: jest.fn(),
  logger: { log: jest.fn() },
}));

beforeEach(() => localStorage.clear());

it.each([false, true])('navigates the real new-conversation flow with submit %s', (submit) => {
  const { result } = renderHook(() => useNewConvo());
  const text = 'Owner introduction & questions?\nPlease start.';
  act(() =>
    result.current.newConversation({
      preset: {
        endpoint: EModelEndpoint.agents,
        agent_id: 'agent_ceo_os_quan_su',
        spec: 'quan-su',
      },
      template: { chatProjectId: null },
      initialPrompt: { text, submit },
    }),
  );
  expect(mockSetConversation).toHaveBeenCalledWith(
    expect.objectContaining({
      conversationId: 'new',
      endpoint: EModelEndpoint.agents,
      agent_id: 'agent_ceo_os_quan_su',
      spec: 'quan-su',
      chatProjectId: null,
    }),
  );
  expect(mockNavigate).toHaveBeenCalledTimes(1);
  const url = new URL(mockNavigate.mock.calls[0][0], 'https://example.com');
  expect(url.pathname).toBe('/c/new');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    prompt: text,
    submit: String(submit),
    spec: 'quan-su',
    agent_id: 'agent_ceo_os_quan_su',
  });
});

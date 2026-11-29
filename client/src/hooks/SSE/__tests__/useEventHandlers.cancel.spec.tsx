import { createElement } from 'react';
import { createStore, Provider } from 'jotai';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Constants, dataService, EModelEndpoint } from 'librechat-data-provider';
import type { EventSubmission, TConversation, TMessage } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import { useIsReplacingConversationCodeEnvironment } from '~/data-provider/CodeEnvironments';
import { advisorRecoveryByIndex } from '~/components/Strategy/recovery';
import useEventHandlers from '../useEventHandlers';

let mockConversationId = 'saved';
const mockResetSubagentAtoms = jest.fn();
const mockResetPtcAtoms = jest.fn();

jest.mock('librechat-data-provider', () => {
  const actual = jest.requireActual('librechat-data-provider');
  return { ...actual, dataService: { ...actual.dataService, getConversationById: jest.fn() } };
});
jest.mock('recoil', () => ({
  useSetRecoilState: () => jest.fn(),
  useRecoilCallback: () => jest.fn(),
}));
jest.mock('react-router-dom', () => ({
  useParams: () => ({ conversationId: mockConversationId }),
  useNavigate: () => jest.fn(),
  useLocation: () => ({ pathname: '/c/saved' }),
}));
jest.mock('~/store', () => ({
  __esModule: true,
  default: { abortScroll: 'abortScroll' },
}));
jest.mock('~/hooks/AuthContext', () => ({ useAuthContext: () => ({}) }));
jest.mock('~/Providers', () => ({ useLiveAnnouncer: () => ({ announcePolite: jest.fn() }) }));
jest.mock('~/hooks/Agents', () => ({ useApplyAgentTemplate: () => jest.fn() }));
jest.mock('~/hooks/Chat/useFocusRegeneratedResponse', () => () => jest.fn());
jest.mock('../useContentHandler', () => () => ({
  contentHandler: jest.fn(),
  resetContentHandler: jest.fn(),
}));
jest.mock('../useAttachmentHandler', () => () => jest.fn());
jest.mock('../useStepHandler', () => () => ({
  stepHandler: jest.fn(),
  clearStepMaps: jest.fn(),
  resetSubagentAtoms: mockResetSubagentAtoms,
  resetPtcAtoms: mockResetPtcAtoms,
  prunePtcTraces: jest.fn(),
  syncStepMessage: jest.fn(),
  cancelPendingDeltaFlush: jest.fn(),
  flushPendingDeltas: jest.fn(),
}));
jest.mock('~/data-provider', () => ({
  ...jest.requireActual('~/data-provider/CodeEnvironments'),
  startupConfigKey: ['startup'],
  queueTitleGeneration: jest.fn(),
  markTitleGenerationProcessed: jest.fn(),
  isTitleGenerationProcessed: () => false,
}));
jest.mock('~/utils', () => ({
  logger: { log: jest.fn(), info: jest.fn(), debug: jest.fn(), error: jest.fn() },
  setDraft: jest.fn(),
  scrollToEnd: jest.fn(),
  getConversationDraftId: jest.fn(),
  hasRealTitle: () => false,
  withoutListFlags: (value: unknown) => value,
  setDocumentTitle: jest.fn(),
  requestChatFocus: jest.fn(),
  getAllContentText: () => '',
  upsertConvoInAllQueries: jest.fn(),
  updateConvoInAllQueries: jest.fn(),
  removeConvoFromAllQueries: jest.fn(),
  findConvoInAllQueries: () => undefined,
  findManualConvoTitleInAllQueries: () => undefined,
  preserveStreamedContentIdentity: (_old: unknown, current: unknown) => current,
  isEmptyContentPart: () => false,
  getPartKeyIndex: jest.fn(),
  CONVERSATION_LIST_KEYS: [],
}));

const attempted = {
  codeEnvironmentMode: 'attached' as const,
  codeWorkspaces: [{ environmentId: 'attempted', workspaceId: 'repo' }],
};
const user = {
  conversationId: 'saved',
  messageId: 'user',
  parentMessageId: 'root',
  text: 'run',
  isCreatedByUser: true,
} as TMessage;
const response = {
  conversationId: 'saved',
  messageId: 'response',
  parentMessageId: 'user',
  text: '',
  content: [],
  isCreatedByUser: false,
} as TMessage;
const submission = {
  isTemporary: false,
  endpointOption: { endpoint: EModelEndpoint.agents },
  conversation: { conversationId: 'saved', endpoint: EModelEndpoint.agents },
  userMessage: user,
  initialResponse: response,
  messages: [],
  ...attempted,
} as EventSubmission;

describe('local cancellation decision reconciliation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockConversationId = 'saved';
  });
  afterEach(() => jest.restoreAllMocks());

  it.each([
    'quan-su',
    'other-spec',
    'before-ack',
    'navigated',
    'regenerate',
    'edit',
    'continue',
    'added',
  ])('stages recovery for a failed first %s message', (kind) => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(
        Provider,
        { store },
        createElement(QueryClientProvider, { client: queryClient }, children),
      );
    const failed = {
      ...submission,
      isRegenerate: kind === 'regenerate',
      isEdited: kind === 'edit',
      codeEnvironmentMode: undefined,
      codeWorkspaces: undefined,
      conversation: {
        ...submission.conversation,
        conversationId: kind === 'before-ack' ? 'new' : 'saved',
        spec: kind === 'other-spec' ? 'other-spec' : 'quan-su',
      },
      userMessage: {
        ...user,
        conversationId: kind === 'before-ack' ? undefined : 'saved',
        parentMessageId: kind === 'continue' ? 'previous-turn' : Constants.NO_PARENT,
        text: 'Owner introduction',
      },
    } as unknown as EventSubmission;
    if (kind === 'before-ack') mockConversationId = 'new';
    if (kind === 'navigated') mockConversationId = 'other';
    const { result } = renderHook(
      () =>
        useEventHandlers({
          isAddedRequest: kind === 'added',
          getMessages: () => [failed.userMessage, response],
          setMessages: jest.fn(),
          setCompleted: jest.fn(),
          setConversation: jest.fn(),
          setIsSubmitting: jest.fn(),
          setShowStopButton: jest.fn(),
          newConversation: jest.fn(),
        }),
      { wrapper },
    );
    act(() =>
      result.current.errorHandler({
        data: { text: 'Failed' } as unknown as Parameters<
          typeof result.current.errorHandler
        >[0]['data'],
        submission: failed,
      }),
    );
    let expected: { conversationId: string; text: string } | null = null;
    if (kind === 'quan-su' || kind === 'before-ack')
      expected = {
        conversationId: kind === 'before-ack' ? 'new' : 'saved',
        text: 'Owner introduction',
      };
    expect(store.get(advisorRecoveryByIndex(0))).toEqual(expected);
  });

  it('preserves the selected task only for navigation, not host teardown', () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(
        Provider,
        null,
        createElement(QueryClientProvider, { client: queryClient }, children),
      );
    const { rerender, unmount } = renderHook(
      () =>
        useEventHandlers({
          getMessages: () => [],
          setMessages: jest.fn(),
          setCompleted: jest.fn(),
          setConversation: jest.fn(),
          setIsSubmitting: jest.fn(),
          setShowStopButton: jest.fn(),
          newConversation: jest.fn(),
        }),
      { wrapper },
    );
    expect(mockResetSubagentAtoms).not.toHaveBeenCalled();
    mockConversationId = 'other';
    rerender();
    expect(mockResetSubagentAtoms).toHaveBeenCalledTimes(1);
    expect(mockResetSubagentAtoms).toHaveBeenCalledWith({ preserveSelectedTask: true });
    expect(mockResetPtcAtoms).toHaveBeenCalledTimes(1);
    unmount();
    expect(mockResetSubagentAtoms).toHaveBeenCalledTimes(2);
    expect(mockResetSubagentAtoms).toHaveBeenLastCalledWith();
    expect(mockResetPtcAtoms).toHaveBeenCalledTimes(2);
  });

  it.each(['streamed', 'minimal', 'navigated'])(
    'does not use a synthetic %s cancel as evidence that the server settled',
    async (kind) => {
      const read = jest.spyOn(dataService, 'getConversationById');
      const store = createStore();
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
      const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(
          Provider,
          { store },
          createElement(QueryClientProvider, { client: queryClient }, children),
        );
      const messages = kind === 'minimal' ? [] : [user, response];
      let current = { ...submission.conversation, ...attempted } as TConversation;
      const setConversation = jest.fn((update) => {
        current = typeof update === 'function' ? update(current) : update;
      });
      const setIsSubmitting = jest.fn();
      const newConversation = jest.fn();
      const { result } = renderHook(
        () => ({
          handlers: useEventHandlers({
            getMessages: () => (kind === 'navigated' ? [] : messages),
            setMessages: jest.fn(),
            setCompleted: jest.fn(),
            setConversation,
            setIsSubmitting,
            setShowStopButton: jest.fn(),
            newConversation,
          }),
          blocked: useIsReplacingConversationCodeEnvironment('saved'),
          otherBlocked: useIsReplacingConversationCodeEnvironment('other'),
        }),
        { wrapper },
      );
      const currentOther = { conversationId: 'other', ...attempted } as TConversation;
      if (kind === 'navigated') current = currentOther;

      await act(async () => {
        await result.current.handlers.abortConversation('saved', submission, messages);
      });
      expect(read).not.toHaveBeenCalled();
      expect(result.current.blocked).toBe(false);
      expect(result.current.otherBlocked).toBe(false);
      if (kind === 'minimal') expect(newConversation).toHaveBeenCalled();
      if (kind !== 'navigated') expect(setIsSubmitting).toHaveBeenCalledWith(false);

      if (kind === 'navigated') expect(current).toBe(currentOther);
      else expect(current.codeWorkspaces).toEqual(attempted.codeWorkspaces);
    },
  );
});

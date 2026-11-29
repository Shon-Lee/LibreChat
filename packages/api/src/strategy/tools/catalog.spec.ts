import { database, id, otherId, now, context, conversationId } from './fixtures.helper';
import { createStrategyNativeTool, strategyToolDefinitions } from './catalog';
import { STRATEGY_TOOL_NAMES, STRATEGY_AGENT_ID } from './names';
import { buildToolClassification } from '~/tools/classification';
import { loadToolDefinitions } from '~/tools/definitions';
import { listAvailableTools } from '~/tools/available';

jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  ...jest.requireActual('../../../../data-provider/src/strategy'),
}));

describe('Strategy catalogs and runtime paths', () => {
  it('exposes all sixteen only to the managed agent with tools capability', () => {
    const manifest = STRATEGY_TOOL_NAMES.map((pluginKey) => ({
      name: pluginKey,
      pluginKey,
      description: '',
      icon: '',
      authConfig: [],
      agentsOnly: true,
    }));
    const params = { manifest, toolkits: [], toolDefinitions: strategyToolDefinitions };
    expect(listAvailableTools(params)).toHaveLength(0);
    expect(
      listAvailableTools({
        ...params,
        agentId: STRATEGY_AGENT_ID,
        strategyCapabilities: ['tools'],
      }),
    ).toHaveLength(16);
    expect(
      listAvailableTools({
        ...params,
        agentId: STRATEGY_AGENT_ID,
        strategyCapabilities: [],
        forAssistants: true,
      }),
    ).toHaveLength(0);
  });

  it.each([false, true])(
    'loads enabled definitions and invokes native tools (deferred=%p)',
    async (deferredToolsEnabled) => {
      const deps = { isBuiltInTool: () => true, getOrFetchMCPServerTools: jest.fn() };
      const params = {
        userId: id,
        agentId: STRATEGY_AGENT_ID,
        tools: [...STRATEGY_TOOL_NAMES],
        strategyCapabilities: ['tools'],
        deferredToolsEnabled,
        toolOptions: { set_goals: { defer_loading: true } },
      };
      const loaded = await loadToolDefinitions(params, deps);
      expect(loaded.toolRegistry.size).toBe(deferredToolsEnabled ? 17 : 16);
      expect(loaded.hasDeferredTools).toBe(deferredToolsEnabled);
      expect(loaded.toolRegistry.get('set_goals')).toMatchObject({
        toolType: 'builtin',
        defer_loading: deferredToolsEnabled,
      });
      const denied = await loadToolDefinitions({ ...params, agentId: 'other' }, deps);
      expect(denied.toolDefinitions).toHaveLength(0);
      const db = database();
      const tool = createStrategyNativeTool(
        'get_company_context',
        { db, now: () => now },
        { ...context, conversationId: undefined },
      );
      expect(tool).not.toBeNull();
      const legacy = await buildToolClassification({
        userId: id,
        agentId: STRATEGY_AGENT_ID,
        loadedTools: [tool!],
        deferredToolsEnabled,
        agentToolOptions: { get_company_context: { defer_loading: true } },
      });
      expect(legacy.toolRegistry?.get('get_company_context')).toMatchObject({
        toolType: 'builtin',
        defer_loading: deferredToolsEnabled,
      });
      expect(legacy.hasDeferredTools).toBe(deferredToolsEnabled);
      const output = await tool!.invoke({}, { configurable: { thread_id: conversationId } });
      expect(JSON.parse(output)).toMatchObject({ ok: true });
      expect(db.bindStrategyConversation).toHaveBeenCalledWith(expect.anything(), conversationId);
      expect(
        JSON.parse(
          await tool!.invoke(
            { companyId: otherId },
            { configurable: { thread_id: conversationId } },
          ),
        ),
      ).toMatchObject({ error: { code: 'INVALID_INPUT' } });
      expect(
        createStrategyNativeTool('get_company_context', { db }, { ...context, agentId: 'other' }),
      ).toBeNull();
    },
  );
});

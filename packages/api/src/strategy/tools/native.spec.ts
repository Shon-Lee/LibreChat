import { database, valid, context, conversationId, now } from './fixtures.helper';
import { createStrategyNativeTool } from './catalog';
import { STRATEGY_TOOL_NAMES } from './names';

jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  ...jest.requireActual('../../../../data-provider/src/strategy'),
}));

it.each(STRATEGY_TOOL_NAMES)('invokes native %s with the runtime conversation id', async (name) => {
  const db = database();
  const tool = createStrategyNativeTool(
    name,
    { db, now: () => now },
    { ...context, conversationId: undefined },
  );
  expect(tool).not.toBeNull();
  const output = await tool!.invoke(valid[name], { configurable: { thread_id: conversationId } });
  expect(JSON.parse(output)).toMatchObject({ ok: true });
  expect(db.bindStrategyConversation).toHaveBeenCalledWith(
    expect.objectContaining({ ownerId: context.user!.id }),
    conversationId,
  );
});

it('returns repairable native validation errors instead of throwing LangChain schema errors', async () => {
  const db = database();
  const tool = createStrategyNativeTool('get_company_context', { db }, context);
  const output = await tool!.invoke({ ownerId: 'forged' });
  expect(JSON.parse(output)).toMatchObject({
    ok: false,
    error: { code: 'INVALID_INPUT', fields: [{ rule: 'unrecognized_keys', substring: 'ownerId' }] },
  });
  expect(db.bindStrategyConversation).not.toHaveBeenCalled();
});

it('denies construction without authenticated identity, advisor id or tools capability', () => {
  const deps = { db: database() };
  expect(
    createStrategyNativeTool('get_company_context', deps, { ...context, user: undefined }),
  ).toBeNull();
  expect(
    createStrategyNativeTool('get_company_context', deps, { ...context, agentId: 'other' }),
  ).toBeNull();
  expect(
    createStrategyNativeTool('get_company_context', deps, { ...context, capabilities: [] }),
  ).toBeNull();
});

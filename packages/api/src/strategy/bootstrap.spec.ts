import type { BootstrapGrant, BootstrapStore } from './bootstrap';
import { bootstrapStrategyAgent } from './bootstrap';
import { STRATEGY_TOOL_NAMES } from './tools/names';

const authorId = 'a'.repeat(24);
const options = {
  authorEmail: 'advisor@example.com',
  provider: 'anthropic',
  model: 'claude-sonnet-5-5',
  instructions: 'Cố vấn chiến lược',
  providerConfigured: true,
};

function setup() {
  let agent: { resourceId: string; fields: Record<string, unknown> } | null = null;
  const grants: BootstrapGrant[] = [];
  const store: jest.Mocked<BootstrapStore> = {
    findAuthor: jest.fn().mockResolvedValue({ id: authorId }),
    getAgent: jest.fn(async () => agent),
    saveAgent: jest.fn(async (fields, _exists) => {
      agent = { resourceId: 'b'.repeat(24), fields };
      return agent.resourceId;
    }),
    ensureRoles: jest.fn().mockResolvedValue({
      owner: { id: 'owner-role', bits: 15 },
      viewer: { id: 'viewer-role', bits: 1 },
    }),
    getGrants: jest.fn(async (_resourceId) => grants),
    grant: jest.fn(async (_id, grant, _authorId) => {
      const index = grants.findIndex(
        (entry) =>
          entry.principalType === grant.principalType && entry.principalId === grant.principalId,
      );
      if (index >= 0) grants[index] = grant;
      else grants.push(grant);
    }),
  };
  return { store, grants };
}

it('bootstraps twice with zero agent/ACL writes on the second run and exact grants', async () => {
  const { store, grants } = setup();
  const first = await bootstrapStrategyAgent(store, options);
  expect(first).toMatchObject({
    updated: true,
    grantsWritten: 2,
    promptSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  expect(store.saveAgent).toHaveBeenCalledWith(
    expect.objectContaining({
      author: authorId,
      tools: [...STRATEGY_TOOL_NAMES, 'web_search'],
      actions: [],
      skills_enabled: false,
    }),
    false,
  );
  expect(grants).toEqual([
    { principalType: 'user', principalId: authorId, roleId: 'owner-role', permBits: 15 },
    { principalType: 'public', principalId: null, roleId: 'viewer-role', permBits: 1 },
  ]);
  store.saveAgent.mockClear();
  store.grant.mockClear();
  expect(await bootstrapStrategyAgent(store, options)).toEqual({
    ...first,
    updated: false,
    grantsWritten: 0,
  });
  expect(store.saveAgent).not.toHaveBeenCalled();
  expect(store.grant).not.toHaveBeenCalled();
});

it('updates on prompt/model drift and repairs elevated public grants', async () => {
  const { store, grants } = setup();
  const first = await bootstrapStrategyAgent(store, options);
  grants[1].permBits = 15;
  const second = await bootstrapStrategyAgent(store, {
    ...options,
    instructions: 'New prompt',
    model: 'another-model',
  });
  expect(second.updated).toBe(true);
  expect(second.managedDigest).not.toBe(first.managedDigest);
  expect(second.promptSha256).not.toBe(first.promptSha256);
  expect(grants[1].permBits).toBe(1);
});

it('treats minimized empty storage objects as the same managed defaults', async () => {
  const { store } = setup();
  await bootstrapStrategyAgent(store, options);
  const agent = await store.getAgent();
  delete agent!.fields.tool_resources;
  delete agent!.fields.model_parameters;
  store.saveAgent.mockClear();
  const result = await bootstrapStrategyAgent(store, options);
  expect(result).toMatchObject({ updated: false, grantsWritten: 0 });
  expect(store.saveAgent).not.toHaveBeenCalled();
});

it('fails closed for missing author, endpoint, prompt, or unexpected grants', async () => {
  const { store, grants } = setup();
  await expect(
    bootstrapStrategyAgent(store, { ...options, providerConfigured: false }),
  ).rejects.toThrow('BOOTSTRAP_CONFIGURATION');
  expect(store.saveAgent).not.toHaveBeenCalled();
  store.findAuthor.mockResolvedValueOnce(null);
  await expect(bootstrapStrategyAgent(store, options)).rejects.toThrow(
    'BOOTSTRAP_AUTHOR_NOT_FOUND',
  );
  await bootstrapStrategyAgent(store, options);
  grants.push({ principalType: 'group', principalId: 'other', roleId: 'editor', permBits: 3 });
  await expect(bootstrapStrategyAgent(store, options)).rejects.toThrow(
    'BOOTSTRAP_UNEXPECTED_GRANTS',
  );
});

describe('bootstrap CLI diagnostics and exit', () => {
  const script = fs.readFileSync(
    path.resolve(__dirname, '../../../../config/ceo-os/bootstrap.js'),
    'utf8',
  );
  it.each([
    [
      new Error('BOOTSTRAP_AUTHOR_NOT_FOUND'),
      { reason: 'BOOTSTRAP_AUTHOR_NOT_FOUND', name: 'Error' },
    ],
    [
      Object.assign(new Error('mongodb://user:secret@private/db'), {
        name: 'MongoServerError',
        code: 18,
      }),
      { reason: 'BOOTSTRAP_FAILED', name: 'MongoServerError', code: 18 },
    ],
    [
      Object.assign(new Error('secret-key'), { name: 'SecretError\nsecret', code: 'secret' }),
      { reason: 'BOOTSTRAP_FAILED', name: 'Error' },
    ],
  ])('prints only safe diagnostics for %p and exits nonzero', async (error, expected) => {
    const output = { log: jest.fn(), error: jest.fn() };
    const exit = jest.fn();
    await vm.runInNewContext(script, {
      __dirname: '.',
      console: output,
      process: { exit },
      require: (name: string) => {
        if (name === 'node:path') return path;
        if (name === 'dotenv') return { config: () => ({}) };
        return { runStrategyBootstrap: () => Promise.reject(error) };
      },
    });
    expect(JSON.parse(output.error.mock.calls[0][0])).toEqual(expected);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('exits after success even if imported modules have open handles', async () => {
    const exit = jest.fn();
    const output = { log: jest.fn(), error: jest.fn() };
    await vm.runInNewContext(script, {
      __dirname: '.',
      console: output,
      process: { exit },
      require: (name: string) => {
        if (name === 'node:path') return path;
        if (name === 'dotenv') return { config: () => ({}) };
        return { runStrategyBootstrap: () => Promise.resolve({ updated: false }) };
      },
    });
    expect(output.log).toHaveBeenCalledWith('{"updated":false}');
    expect(exit).toHaveBeenCalledWith(0);
  });
});
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

import fs from 'node:fs';
import yaml from 'js-yaml';
import path from 'node:path';
import mongoose from 'mongoose';
import { configSchema } from 'librechat-data-provider';
import { runStrategyBootstrap } from './bootstrapMain';
import { bootstrapStrategyAgent } from './bootstrap';

jest.mock(
  '@librechat/data-schemas',
  () => ({
    createModels: jest.fn(),
    createMethods: () => ({}),
    tenantStorage: { run: (_scope: object, callback: () => unknown) => callback() },
  }),
  { virtual: true },
);
jest.mock('./bootstrap', () => ({ bootstrapStrategyAgent: jest.fn() }));

const root = path.resolve(__dirname, '../../../..');
const env = {
  CEO_OS_AGENT_PROVIDER: 'aixing',
  CEO_OS_AGENT_MODEL: 'gpt-6-sol',
  CEO_OS_AGENT_AUTHOR_EMAIL: 'author@example.com',
  AIXING_BASE_URL: 'https://gateway.invalid/v1',
  AIXING_API_KEY: 'test-only-key',
  MONGO_URI: 'mongodb://database.invalid/test',
};

beforeEach(() => {
  jest.spyOn(mongoose, 'connect').mockResolvedValue(mongoose);
  jest.spyOn(mongoose, 'disconnect').mockResolvedValue();
});

it.each(['gpt-6-sol', 'gpt-6-luna'])(
  'accepts the configured custom provider and model %s',
  async (model) => {
    await runStrategyBootstrap(root, { ...env, CEO_OS_AGENT_MODEL: model });
    expect(bootstrapStrategyAgent).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        provider: 'aixing',
        model,
        providerConfigured: true,
      }),
    );
    expect(mongoose.disconnect).toHaveBeenCalled();
  },
);

it.each(['anthropic', 'openAI', 'openai'])('preserves the builtin %s path', async (provider) => {
  await runStrategyBootstrap(root, {
    ...env,
    CEO_OS_AGENT_PROVIDER: provider,
    ANTHROPIC_API_KEY: 'test-anthropic',
    OPENAI_API_KEY: 'test-openai',
  });
  expect(bootstrapStrategyAgent).toHaveBeenCalledWith(
    expect.any(Object),
    expect.objectContaining({
      provider: provider === 'openai' ? 'openAI' : provider,
      providerConfigured: true,
    }),
  );
});

it.each([
  [{ CEO_OS_AGENT_PROVIDER: 'missing' }, 'BOOTSTRAP_PROVIDER'],
  [{ CEO_OS_AGENT_MODEL: 'missing' }, 'BOOTSTRAP_MODEL'],
  [{ AIXING_API_KEY: '' }, 'BOOTSTRAP_PROVIDER_KEY'],
  [{ AIXING_BASE_URL: '' }, 'BOOTSTRAP_PROVIDER_KEY'],
  [{ CEO_OS_AGENT_AUTHOR_EMAIL: '' }, 'BOOTSTRAP_AUTHOR_REQUIRED'],
  [{ MONGO_URI: '' }, 'BOOTSTRAP_DATABASE_REQUIRED'],
  [
    { CONFIG_PATH: path.join(root, 'nonexistent-config-for-bootstrap-test.yaml') },
    'BOOTSTRAP_CONFIG_READ',
  ],
])('fails before connecting for invalid configuration %p', async (overrides, code) => {
  await expect(runStrategyBootstrap(root, { ...env, ...overrides })).rejects.toThrow(code);
  expect(mongoose.connect).not.toHaveBeenCalled();
});

it('sanitizes YAML/schema and prompt read failures', async () => {
  const read = jest.spyOn(fs, 'readFileSync');
  read.mockReturnValueOnce('version: [secret: invalid');
  await expect(runStrategyBootstrap(root, env)).rejects.toThrow('BOOTSTRAP_CONFIG_INVALID');
  read.mockReturnValueOnce('version: 1.3.18\n').mockImplementationOnce(() => {
    throw new Error('secret path');
  });
  await expect(
    runStrategyBootstrap(root, { ...env, CEO_OS_AGENT_PROVIDER: 'openAI', OPENAI_API_KEY: 'test' }),
  ).rejects.toThrow('BOOTSTRAP_PROMPT_READ');
});

it('keeps only the Quân sư selector entry, with a Responses gateway and keyless search', () => {
  const config = configSchema.parse(
    yaml.load(fs.readFileSync(path.join(root, 'config/ceo-os/librechat.yaml'), 'utf8')),
  );
  expect(config.interface?.modelSelect).toBe(false);
  expect(config.modelSpecs).toMatchObject({
    enforce: true,
    prioritize: true,
    list: [
      {
        name: 'quan-su',
        default: true,
        preset: { endpoint: 'agents', agent_id: 'agent_ceo_os_quan_su' },
      },
    ],
  });
  expect(config.modelSpecs?.list).toHaveLength(1);
  expect(config.endpoints?.custom).toEqual([
    expect.objectContaining({
      name: 'aixing',
      apiKey: '${AIXING_API_KEY}',
      baseURL: '${AIXING_BASE_URL}',
      models: { default: ['gpt-6-sol', 'gpt-6-luna'], fetch: false },
      addParams: { useResponsesApi: true },
    }),
  ]);
  expect(config.webSearch).toMatchObject({
    searchProvider: 'keenable',
    scraperProvider: 'keenable',
    rerankerType: 'none',
  });
});

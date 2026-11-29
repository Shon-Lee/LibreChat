import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';

const source = fs.readFileSync(
  path.resolve(__dirname, '../../../../../config/ceo-os/seed-demo.js'),
  'utf8',
);

it.each([
  ['success', undefined, 0, undefined],
  ['configuration', new Error('DEMO_CONFIGURATION'), 1, 'DEMO_CONFIGURATION'],
  [
    'credentials',
    new Error('DEMO_LOCAL_CREDENTIALS_MISMATCH'),
    1,
    'DEMO_LOCAL_CREDENTIALS_MISMATCH',
  ],
  [
    'database',
    Object.assign(new Error('mongodb://secret'), { name: 'MongoServerError', code: 11000 }),
    1,
    'DEMO_FAILED',
  ],
])(
  'exits explicitly for %s and prints only stable allowlisted diagnostics',
  async (_kind, error, status, reason) => {
    const exit = jest.fn();
    const log = jest.fn();
    const printError = jest.fn();
    await vm.runInNewContext(source, {
      process: { env: {}, argv: ['node', 'seed-demo.js'], exit },
      console: { log, error: printError },
      require: (name: string) =>
        name === 'dotenv'
          ? { config: () => {} }
          : {
              runDemoSeed: async () => {
                if (error) throw error;
                return { seeded: false };
              },
            },
    });
    expect(exit).toHaveBeenCalledWith(status);
    if (reason) {
      expect(JSON.parse(printError.mock.calls[0][0])).toMatchObject({ reason });
      expect(JSON.stringify(printError.mock.calls)).not.toContain('secret');
    } else expect(JSON.parse(log.mock.calls[0][0])).toEqual({ seeded: false });
  },
);

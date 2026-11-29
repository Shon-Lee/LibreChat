import { getStrategyPublicCheckin, submitStrategyPublicCheckin } from './data-service';
import { strategyPublicSubmissionSchema } from './strategy';
import request from './request';

jest.mock('./request', () => ({ get: jest.fn(), post: jest.fn() }));
const mockFetch = jest.fn();
const originalFetch = globalThis.fetch;
const input = { roundId: 'a'.repeat(24), answers: [{ questionId: 'b'.repeat(24), text: 'Done' }] };
beforeEach(() => {
  globalThis.fetch = mockFetch;
  mockFetch.mockReset();
});
afterAll(() => {
  globalThis.fetch = originalFetch;
});
it('uses an anonymous transport with no auth recovery and encodes bearer URL parameters', async () => {
  mockFetch.mockResolvedValue({ ok: true, json: async () => ({ data: { headName: 'Lan' } }) });
  expect(await getStrategyPublicCheckin('token/value')).toEqual({ headName: 'Lan' });
  expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('/checkin/token%2Fvalue'), {
    method: 'GET',
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  });
  await submitStrategyPublicCheckin('secret', input);
  expect(mockFetch).toHaveBeenLastCalledWith(
    expect.any(String),
    expect.objectContaining({ method: 'POST', credentials: 'omit', body: JSON.stringify(input) }),
  );
  expect(request.get).not.toHaveBeenCalled();
  expect(request.post).not.toHaveBeenCalled();
});
it.each([
  [404, 'LINK_UNAVAILABLE'],
  [409, 'ALREADY_SUBMITTED'],
  [429, 'RATE_LIMITED'],
  [401, 'REQUEST_FAILED'],
  [500, 'REQUEST_FAILED'],
])('maps HTTP %s to a stable safe code', async (status, code) => {
  mockFetch.mockResolvedValue({ ok: false, status });
  await expect(getStrategyPublicCheckin('secret')).rejects.toThrow(String(code));
});
it('suppresses network and JSON error diagnostics which could contain a bearer URL', async () => {
  mockFetch.mockRejectedValue(new Error('/checkin/secret'));
  await expect(getStrategyPublicCheckin('secret')).rejects.toThrow('REQUEST_FAILED');
  mockFetch.mockResolvedValue({
    ok: true,
    json: async () => {
      throw new Error('/checkin/secret');
    },
  });
  await expect(getStrategyPublicCheckin('secret')).rejects.toThrow('REQUEST_FAILED');
});
it('normalizes answer text and rejects duplicate, oversized and extra fields', () => {
  expect(strategyPublicSubmissionSchema.safeParse(input).success).toBe(true);
  expect(
    strategyPublicSubmissionSchema.safeParse({
      ...input,
      answers: [...input.answers, ...input.answers],
    }).success,
  ).toBe(false);
  expect(
    strategyPublicSubmissionSchema.safeParse({ ...input, answers: Array(5).fill(input.answers[0]) })
      .success,
  ).toBe(false);
  expect(strategyPublicSubmissionSchema.safeParse({ ...input, ownerId: 'injected' }).success).toBe(
    false,
  );
});

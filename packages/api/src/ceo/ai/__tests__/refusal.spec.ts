import { aop } from 'librechat-data-provider';
import type { CeoAiClient } from '../types';
import { createChainedAiClient, createOpenAiCompatibleClient } from '../client';
import { understandMessage } from '../chat';
import { adviseGrounded } from '../advise';
import { readWebsite } from '../website';
import { CeoAiError } from '../types';

/** The provider's reply when the account has no balance left. */
const refusedFetch = (async () =>
  new Response(JSON.stringify({ code: 'INSUFFICIENT_BALANCE' }), {
    status: 403,
    headers: { 'content-type': 'application/json' },
  })) as unknown as typeof fetch;

const primary = () =>
  createOpenAiCompatibleClient({ baseUrl: 'https://llm.example.test/v1', apiKey: 'k', model: 'm', fetchImpl: refusedFetch });

/** A second provider that answers, but with something the checks throw away. */
const unusable = (): CeoAiClient => ({
  json: async () => ({ value: { nonsense: true }, model: 'fallback-model' }),
  text: async () => ({ value: 'Doanh thu sẽ đạt 999 tỷ.', model: 'fallback-model' }),
});

const slow = (): CeoAiClient => {
  const fail = async (): Promise<never> => {
    throw new CeoAiError('CEO_AI_TIMEOUT', '');
  };
  return { json: fail, text: fail };
};

const chain = (second: CeoAiClient) => createChainedAiClient([primary(), second]);

const profile = aop.inferIntakeFromFreeText('Công ty bánh mì ở Bình Dương').profile;
const facts = aop.makeEmptyFacts();

const HOME =
  '<html><head><title>TVP Food</title></head><body><p>TVP Food sản xuất bánh mì tại Bình Dương, hơn 130 nhân viên.</p></body></html>';
const site = (async () =>
  new Response(HOME, { status: 200, headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch;
const siteArgs = {
  url: 'https://tvp.vn/',
  host: 'tvp.vn',
  input: 'tvp.vn',
  fetchImpl: site,
  blockedHost: async () => null,
  rules: (html: string) => ({ ...aop.inferIntakeFromWebsiteHtml('tvp.vn', html) }),
};

describe('the chain after an account refusal', () => {
  it('marks a fallback answer so the callers know the account was refused first', async () => {
    const run = await chain(unusable()).json({ system: 's', user: 'u', timeoutMs: 5000 });
    expect(run).toMatchObject({ model: 'fallback-model', afterRefusal: true });
  });

  it('leaves the mark off when the first client answers', async () => {
    const first: CeoAiClient = { json: async () => ({ value: {}, model: 'first' }), text: async () => ({ value: '', model: 'first' }) };
    const run = await createChainedAiClient([first, unusable()]).json({ system: 's', user: 'u', timeoutMs: 5000 });
    expect(run.afterRefusal).toBeUndefined();
  });

  it('website ingest says the pause when the fallback model answered with nothing usable', async () => {
    const out = await readWebsite({ ...siteArgs, ai: chain(unusable()) });
    if (out.kind !== 'ok') throw new Error('expected ok');
    expect(out.ai).toMatchObject({ model: 'rules', code: 'CEO_AI_QUOTA', notice: aop.AI_QUOTA_REASON });
  });

  it('website ingest says the pause when the fallback times out', async () => {
    const out = await readWebsite({ ...siteArgs, ai: chain(slow()) });
    if (out.kind !== 'ok') throw new Error('expected ok');
    expect(out.ai).toMatchObject({ model: 'rules', code: 'CEO_AI_QUOTA' });
  });

  it('website ingest with no refusal at all keeps the plain quick read (no code)', async () => {
    const out = await readWebsite({ ...siteArgs, ai: unusable() });
    if (out.kind !== 'ok') throw new Error('expected ok');
    expect(out.ai?.code).toBeUndefined();
    expect(out.ai?.model).toBe('rules');
  });

  it('/understand keeps the rules answer with the code and the pause sentence once', async () => {
    const text = 'thật ra bên anh có 45 người, doanh thu năm ngoái tầm 28 tỷ';
    const out = await understandMessage(chain(unusable()), { text, profile, facts });
    const rules = await understandMessage(undefined, { text, profile, facts });
    expect(out.code).toBe('CEO_AI_QUOTA');
    expect(out.updates).toEqual(rules.updates);
    expect(out.reply).toContain(aop.AI_QUOTA_NOTICE);
    expect(out.reply?.split(aop.AI_QUOTA_NOTICE).length).toBe(2);
  });

  it('/understand without a refusal keeps the rules answer and no code', async () => {
    const out = await understandMessage(unusable(), { text: 'doanh thu năm ngoái tầm 28 tỷ', profile, facts });
    expect(out.code).toBeUndefined();
  });

  it('/advise falls to the table answer with the code when the fallback wrote numbers that are not in the context', async () => {
    const req = { question: 'Nên làm gì với tiền mặt?', context: { numbers: [{ label: 'Tiền mặt', text: '450 triệu' }], trace: [], sources: [] } };
    const out = await adviseGrounded(chain(unusable()), req, () => 'Tiền mặt 450 triệu.');
    expect(out).toMatchObject({ source: 'template', code: 'CEO_AI_QUOTA' });
    expect(out.answer).toBe(`Tiền mặt 450 triệu. ${aop.AI_QUOTA_ASK}`);
  });
});

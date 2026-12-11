import { aop } from 'librechat-data-provider';
import { ceoTestCompany, ceoTestInput } from '../../fixtures.helper';
import { inspectPublicWebsiteForIntake } from '../../onboard';
import { createOpenAiCompatibleClient } from '../client';
import { isQuota, pauseLine, withPause } from '../quota';
import { createDemoAdvisor } from '../../advisor/demo';
import { createLlmAdvisor } from '../../advisor/llm';
import { understandMessage } from '../chat';
import { adviseGrounded } from '../advise';
import { readWebsite } from '../website';

/** The provider's reply when the account has no balance left. */
const refused = (): typeof fetch =>
  (async () => new Response(JSON.stringify({ code: 'INSUFFICIENT_BALANCE' }), { status: 403, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;

const client = (fetchImpl: typeof fetch = refused()) =>
  createOpenAiCompatibleClient({ baseUrl: 'https://llm.example.test/v1', apiKey: 'k', model: 'm', fetchImpl });

const profile = aop.inferIntakeFromFreeText('Công ty bánh mì ở Bình Dương').profile;
const facts = aop.makeEmptyFacts();

const count = (text: string, part: string) => text.split(part).length - 1;

describe('withPause', () => {
  it('adds one pause sentence, or stands alone when the rules had nothing to say', () => {
    expect(withPause('Tiền mặt đủ 3 tháng.')).toBe(`Tiền mặt đủ 3 tháng. ${aop.AI_QUOTA_ASK}`);
    expect(withPause('Tiền mặt đủ 3 tháng.', false, aop.AI_QUOTA_NOTICE)).toBe(`Tiền mặt đủ 3 tháng. ${aop.AI_QUOTA_NOTICE}`);
    expect(count(withPause(withPause('Tiền mặt đủ 3 tháng.')), aop.AI_QUOTA_ASK)).toBe(1);
    expect(withPause('Em chưa hiểu rõ câu này.', true)).toBe(aop.AI_QUOTA_ASK);
    expect(withPause('')).toBe(aop.AI_QUOTA_ASK);
  });

  it('never stacks the notice and the short answer in one message', () => {
    const once = withPause('Tiền mặt đủ 3 tháng.', false, aop.AI_QUOTA_NOTICE);
    expect(withPause(once)).toBe(once);
    expect(withPause(aop.AI_QUOTA_ASK, false, aop.AI_QUOTA_NOTICE)).toBe(aop.AI_QUOTA_ASK);
  });

  it('picks the notice the first time and the short answer right after a pause line', () => {
    expect(pauseLine()).toBe(aop.AI_QUOTA_NOTICE);
    expect(pauseLine('Tiền mặt đủ 3 tháng.')).toBe(aop.AI_QUOTA_NOTICE);
    expect(pauseLine(`Tiền mặt đủ 3 tháng. ${aop.AI_QUOTA_NOTICE}`)).toBe(aop.AI_QUOTA_ASK);
    expect(pauseLine(aop.AI_QUOTA_ASK)).toBe(aop.AI_QUOTA_ASK);
  });
});

describe('paused AI service (403 INSUFFICIENT_BALANCE) on every model path', () => {
  it('/understand keeps the rules answer and says the pause sentence once, with the code', async () => {
    const text = 'thật ra bên anh có 45 người, doanh thu năm ngoái tầm 28 tỷ';
    const out = await understandMessage(client(), { text, profile, facts });
    const rules = await understandMessage(undefined, { text, profile, facts });
    expect(out.code).toBe('CEO_AI_QUOTA');
    expect(out.source).toBe('rules');
    expect(out.updates).toEqual(rules.updates);
    expect(out.reply).toContain(aop.AI_QUOTA_NOTICE);
    expect(count(out.reply ?? '', aop.AI_QUOTA_NOTICE)).toBe(1);
    expect(out.reply).not.toContain(aop.AI_QUOTA_REASON);
    expect(out.reply).not.toContain('chưa hiểu');
  });

  it('/understand: a message the rules cannot read still gets the pause sentence, not a wrong reading', async () => {
    const out = await understandMessage(client(), { text: 'xin chào', profile, facts });
    expect(out.code).toBe('CEO_AI_QUOTA');
    expect(out.reply).toBe(aop.AI_QUOTA_NOTICE);
  });

  it('/advise keeps the table answer and adds the pause sentence once', async () => {
    const req = { question: 'Nên làm gì với tiền mặt?', context: { numbers: [{ label: 'Tiền mặt', text: '450 triệu' }], trace: [], sources: [] } };
    const out = await adviseGrounded(client(), req, () => 'Tiền mặt 450 triệu.');
    expect(out).toMatchObject({ source: 'template', code: 'CEO_AI_QUOTA' });
    expect(out.answer).toBe(`Tiền mặt 450 triệu. ${aop.AI_QUOTA_ASK}`);
  });

  const HOME = '<html><head><title>TVP Food</title></head><body><p>TVP Food sản xuất bánh mì tại Bình Dương, hơn 130 nhân viên.</p></body></html>';
  const site = (async () => new Response(HOME, { status: 200, headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch;
  const siteArgs = {
    url: 'https://tvp.vn/',
    host: 'tvp.vn',
    input: 'tvp.vn',
    fetchImpl: site,
    blockedHost: async () => null,
    rules: (html: string) => ({ ...aop.inferIntakeFromWebsiteHtml('tvp.vn', html) }),
  };

  it('website ingest keeps the rules reading and marks the AI block once with the code and the sentence', async () => {
    const out = await readWebsite({ ...siteArgs, ai: client() });
    if (out.kind !== 'ok') throw new Error('expected ok');
    expect(out.ai).toMatchObject({ model: 'rules', code: 'CEO_AI_QUOTA', notice: aop.AI_QUOTA_REASON });
    expect(out.profile.name).toBeTruthy();
  });

  it('website ingest does not cache the rules reading while the AI is paused', async () => {
    const put = jest.fn(async () => undefined);
    await readWebsite({ ...siteArgs, ai: client(), siteCache: { get: async () => null, put } });
    expect(put).not.toHaveBeenCalled();
  });

  it('onboard (public website intake) passes the pause block to the response', async () => {
    const result = await inspectPublicWebsiteForIntake('https://xuonggominhlong.example.com', site, { ai: client() });
    expect(result.ok).toBe(true);
    // Without DNS the reader answers "unreachable" and never reaches the model; when it does read, the pause block must be there.
    if (result.ok && !result.profile.unreachableUrl) expect(result.ai).toMatchObject({ code: 'CEO_AI_QUOTA', notice: aop.AI_QUOTA_REASON });
  });

  it('the advisor turn (thread messages) raises the shared quota error, not "unavailable" or an invalid answer', async () => {
    const advisor = createLlmAdvisor({ baseUrl: 'https://llm.example.test/v1', apiKey: 'k', model: 'm', systemPrompt: 'luật', fetch: refused() });
    const error = await advisor.reply(ceoTestInput('Xin chào')).catch((e: unknown) => e);
    expect(isQuota(error)).toBe(true);
  });

  it('the rules engine marks its "chưa hiểu" reply so a pause can replace it', async () => {
    const turn = await createDemoAdvisor().reply(ceoTestInput('asdf qwer zxcv'));
    expect(turn.unmatched).toBe(true);
    const planned = await createDemoAdvisor().reply({ ...ceoTestInput('Lập kế hoạch năm 2027'), company: ceoTestCompany() });
    expect(planned.unmatched).toBeUndefined();
  });
});

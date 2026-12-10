import { aop } from 'librechat-data-provider';
import type { CeoAiClient } from '../types';
import { CeoAiError } from '../types';
import { adviseGrounded, falsePremiseSentence } from '../advise';
import { understandMessage } from '../chat';

const emptyFacts = aop.makeEmptyFacts();
const profile = aop.inferIntakeFromFreeText('Công ty bánh mì ở Bình Dương').profile;
const TEXT = 'thật ra bên anh có 45 người, doanh thu năm ngoái tầm 28 tỷ, bán chủ yếu cho tiệm bánh mì';
const reqOf = (text: string, lastFactKey?: aop.FactKey) => ({
  text,
  profile,
  facts: emptyFacts,
  ...(lastFactKey ? { lastQuestion: { factKey: lastFactKey, text: 'Doanh thu?' } } : {}),
});
const json = (value: unknown): CeoAiClient => ({
  json: async () => ({ value, model: 'm' }),
  text: async () => ({ value: '', model: 'm' }),
});
const failing: CeoAiClient = {
  json: async () => { throw new CeoAiError('CEO_AI_TIMEOUT'); },
  text: async () => { throw new CeoAiError('CEO_AI_TIMEOUT'); },
};

describe('understandMessage', () => {
  it('accepts grounded updates from the model', async () => {
    const out = await understandMessage(
      json({
        intent: 'correction',
        updates: [
          { key: 'staff', value: 45, quote: '45 người' },
          { key: 'revenue', value: 28, quote: '28 tỷ' },
          { key: 'customers', value: 'tiệm bánh mì', quote: 'cho tiệm bánh mì' },
          { key: 'cash', value: 9, quote: 'tiền mặt 9 tỷ' },
        ],
        question: null,
      }),
      reqOf(TEXT),
    );
    expect(out.source).toBe('ai');
    expect(out.updates.map((u) => [u.key, u.value])).toEqual([['staff', 45], ['revenue', 28], ['customers', 'tiệm bánh mì']]);
    expect(out.reply).toContain('45 người');
  });

  it('falls back to the rules when the model fails or returns junk', async () => {
    for (const ai of [failing, json('junk')]) {
      const out = await understandMessage(ai, reqOf(TEXT));
      expect(out.source).toBe('rules');
      expect(out.updates.find((u) => u.key === 'staff')?.value).toBe(45);
      expect(out.updates.find((u) => u.key === 'revenue')?.value).toBe(28);
    }
  });

  it('rules fallback reads monthly sales as yearly revenue and role nouns as staff', async () => {
    const out = await understandMessage(undefined, reqOf('mỗi tháng bán khoảng 300 triệu, có 15 giáo viên'));
    expect(out.source).toBe('rules');
    expect(out.updates.find((u) => u.key === 'revenue')?.value).toBeCloseTo(3.6, 3);
    expect(out.updates.find((u) => u.key === 'staff')?.value).toBe(15);
  });

  it('reads a bare answer to the question just asked', async () => {
    const out = await understandMessage(undefined, reqOf('1,5 tỷ', 'revenue'));
    expect(out).toMatchObject({ intent: 'answer', source: 'rules' });
    expect(out.updates[0]).toMatchObject({ key: 'revenue', value: 1.5 });
  });

  it('turns a count of premises the model put under location into a channels update', async () => {
    const out = await understandMessage(
      json({ intent: 'story', updates: [{ key: 'location', value: '2 cơ sở', quote: '2 cơ sở' }], question: null }),
      reqOf('trung tâm có 2 cơ sở'),
    );
    expect(out.source).toBe('ai');
    expect(out.updates.some((u) => u.key === 'location')).toBe(false);
    const channels = out.updates.find((u) => u.key === 'channels');
    expect(String(channels?.value)).toContain('2 cơ sở');
  });

  it('keeps a real place under location', async () => {
    const out = await understandMessage(
      json({ intent: 'story', updates: [{ key: 'location', value: 'Cầu Giấy', quote: 'Cầu Giấy' }], question: null }),
      reqOf('mở ở Cầu Giấy'),
    );
    expect(out.updates).toEqual([{ key: 'location', value: 'Cầu Giấy', quote: 'Cầu Giấy' }]);
  });

  it('keeps a question as a question', async () => {
    const out = await understandMessage(json({ intent: 'question', updates: [], question: 'Vì sao lỗ?' }), reqOf('vì sao tôi lỗ?'));
    expect(out).toMatchObject({ intent: 'question', updates: [], question: 'Vì sao lỗ?' });
  });
});

describe('adviseGrounded', () => {
  const context = {
    numbers: [{ label: 'Tiền mặt', text: '450 triệu' }, { label: 'Đủ chi', text: '3,2 tháng' }],
    trace: ['Tiền mặt chia chi phí mỗi tháng'],
    sources: ['anh/chị đã nói'],
  };
  const req = { question: 'Nên làm gì với tiền mặt?', context };
  const textAi = (...answers: string[]): CeoAiClient => {
    let i = 0;
    return {
      json: async () => ({ value: {}, model: 'm' }),
      text: async () => ({ value: answers[Math.min(i++, answers.length - 1)], model: 'm' }),
    };
  };

  it('returns the model answer when every number is in the context', async () => {
    const out = await adviseGrounded(textAi('Tiền mặt 450 triệu đủ chi 3,2 tháng.\n- Giữ lại\n- Thu nợ'), req, () => 'mẫu');
    expect(out).toMatchObject({ source: 'ai', model: 'm' });
  });

  it('retries once on an invented number, then takes the second clean answer', async () => {
    const out = await adviseGrounded(textAi('Nên thu thêm 7 tỷ', 'Còn 3,2 tháng.'), req, () => 'mẫu');
    expect(out).toMatchObject({ source: 'ai', answer: 'Còn 3,2 tháng.' });
  });

  it('falls back to the template after two bad answers, on errors, and with no model', async () => {
    expect(await adviseGrounded(textAi('Thu 7 tỷ'), req, () => 'mẫu')).toEqual({ answer: 'mẫu', source: 'template' });
    expect(await adviseGrounded(failing, req, () => 'mẫu')).toEqual({ answer: 'mẫu', source: 'template' });
    expect(await adviseGrounded(undefined, req, () => 'mẫu')).toEqual({ answer: 'mẫu', source: 'template' });
    expect(await adviseGrounded(textAi('Theo KPI thì 3,2 tháng'), req, () => 'mẫu')).toMatchObject({ source: 'template' });
  });
  it('tells the model to name the period of every number and to write lists as "- " lines', async () => {
    const seen: Array<{ system: string; user: string }> = [];
    const ai: CeoAiClient = {
      json: async () => ({ value: {}, model: 'm' }),
      text: async (o) => (seen.push({ system: o.system, user: o.user }), { value: 'Tiền mặt 450 triệu.', model: 'm' }),
    };
    const periods = {
      ...context,
      numbers: [
        { label: 'Doanh thu năm kế hoạch', text: '29,4 tỷ' },
        { label: 'Doanh thu năm trước', text: '28 tỷ' },
      ],
    };
    await adviseGrounded(ai, { question: 'Doanh thu có tăng không?', context: periods }, () => 'mẫu');
    expect(seen[0].system).toContain('doanh thu năm kế hoạch 29,4 tỷ');
    expect(seen[0].system).toContain('"- "');
    expect(seen[0].user).toContain('- Doanh thu năm kế hoạch: 29,4 tỷ');
    expect(seen[0].user).toContain('- Doanh thu năm trước: 28 tỷ');
  });

  describe('a question with a false premise', () => {
    const planContext = {
      numbers: [{ label: 'Lãi ròng', text: '631,2 triệu' }, { label: 'Doanh thu', text: '12 tỷ' }],
      trace: ['Lãi ròng là doanh thu trừ chi phí'],
      sources: ['anh/chị đã nói'],
    };
    const lossReq = { question: 'Vì sao năm kế hoạch lại lỗ?', context: planContext };
    const opens = 'Kế hoạch hiện không lỗ: lãi ròng 631,2 triệu.';

    it('detects a loss question against a positive net profit, and not against a negative one', () => {
      expect(falsePremiseSentence(lossReq.question, planContext)).toBe(opens);
      const negative = { ...planContext, numbers: [{ label: 'Lãi ròng', text: '-200 triệu' }] };
      expect(falsePremiseSentence(lossReq.question, negative)).toBeNull();
      expect(falsePremiseSentence('Vì sao doanh thu tăng?', planContext)).toBeNull();
    });

    it('sends the premise check to the model and retries an answer that explains the profit without correcting it', async () => {
      const prompts: string[] = [];
      let i = 0;
      const answers = ['Lãi ròng 631,2 triệu nhờ doanh thu 12 tỷ.\n- Giữ chi phí', `${opens}\n- Giữ chi phí\n- Xem doanh thu 12 tỷ`];
      const ai: CeoAiClient = {
        json: async () => ({ value: {}, model: 'm' }),
        text: async (o) => {
          prompts.push(o.user);
          return { value: answers[i++], model: 'm' };
        },
      };
      const out = await adviseGrounded(ai, lossReq, () => 'mẫu');
      expect(prompts[0]).toContain('KIỂM TIỀN ĐỀ');
      expect(out.source).toBe('ai');
      expect(out.answer.startsWith(opens)).toBe(true);
    });

    it('opens the template answer with the correction too', async () => {
      const out = await adviseGrounded(undefined, lossReq, () => 'mẫu');
      expect(out).toEqual({ answer: `${opens} mẫu`, source: 'template' });
    });
  });
});

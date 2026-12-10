import { aop } from 'librechat-data-provider';
import type { CeoAiClient } from '../types';
import { CeoAiError } from '../types';
import { adviseGrounded } from '../advise';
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
});

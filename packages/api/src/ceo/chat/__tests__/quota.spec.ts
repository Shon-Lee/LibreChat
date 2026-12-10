import { aop } from 'librechat-data-provider';
import type { CeoAiClient } from '../../ai/types';
import { fakes, ask, pnj } from './kit.helper';
import { CeoAiError } from '../../ai/types';

describe('chat on a refused account', () => {
  it('stops after the first call, answers from the dossier and says the one reason with the code', async () => {
    const f = fakes({ dossier: pnj, ai: 'TRẢ LỜI\nkhông được gọi', web: { text: 'không được gọi', urls: [] } });
    let calls = 0;
    const ai: CeoAiClient = {
      async text() {
        calls += 1;
        throw new CeoAiError('CEO_AI_QUOTA', 'http 403');
      },
      async json() {
        throw new Error('unused');
      },
    };
    const { done } = await ask({ ...f, deps: { ...f.deps, ai } }, 'Tại sao hướng xuất khẩu bị bỏ?');
    expect(calls).toBe(1);
    expect(f.webCalls).toHaveLength(0);
    expect(done.source).toBe('template');
    expect(done.code).toBe('CEO_AI_QUOTA');
    expect(done.answer).toContain(aop.AI_QUOTA_REASON);
  });

  it('a web call refused the same way is the same answer, with no further call', async () => {
    const f = fakes({ dossier: pnj });
    let calls = 0;
    const research = {
      async search(): Promise<never> {
        calls += 1;
        throw new CeoAiError('CEO_AI_QUOTA', 'http 403');
      },
    };
    const { done } = await ask({ ...f, deps: { ...f.deps, research } }, 'Giá vàng miếng SJC hôm nay thế nào?');
    expect(calls).toBe(1);
    expect(done.code).toBe('CEO_AI_QUOTA');
    expect(done.answer).toContain(aop.AI_QUOTA_REASON);
  });
});

import { join } from 'path';
import { readFileSync } from 'fs';
import type { aop } from 'librechat-data-provider';
import type { ResearchClient, ResearchCallOptions } from '../../research/client';
import type { AiCallOptions, CeoAiClient } from '../../ai/types';
import type { ChatDeps } from '../run';
import { parseChatRequest } from '../parse';
import { adviseChat } from '../run';

export type Done = Extract<aop.AiChatEvent, { type: 'done' }>;

export const load = (name: string): aop.Dossier => JSON.parse(readFileSync(join(__dirname, 'fixtures', `${name}.json`), 'utf8'));
export const pnj = load('pnj');
export const bmp = load('bmp');

export const NOW = new Date('2026-12-11T08:00:00Z');
export const IMPLY = 'Với công ty mình, điều này nghĩa là chưa có gì để đổi ngay, nên anh/chị giữ kế hoạch hiện tại.';

export interface Fakes {
  deps: ChatDeps;
  aiCalls: AiCallOptions[];
  webCalls: ResearchCallOptions[];
}

export function fakes(opts: {
  dossier: aop.Dossier | null;
  ai?: string | ((o: AiCallOptions) => string);
  web?: { text: string; urls: string[]; progress?: Array<{ kind: 'search'; query: string } | { kind: 'read'; url: string }> };
  page?: string | null;
}): Fakes {
  const aiCalls: AiCallOptions[] = [];
  const webCalls: ResearchCallOptions[] = [];
  const ai: CeoAiClient | undefined = opts.ai
    ? {
        async text(o) {
          aiCalls.push(o);
          const value = typeof opts.ai === 'function' ? opts.ai(o) : (opts.ai as string);
          return { value, model: 'fake-model', usage: { input: 1000, output: 100 } };
        },
        async json() {
          throw new Error('not used');
        },
      }
    : undefined;
  const research: ResearchClient | undefined = opts.web
    ? {
        async search(o) {
          webCalls.push(o);
          for (const p of opts.web?.progress ?? []) o.onProgress?.(p);
          return { text: opts.web?.text ?? '', observedUrls: opts.web?.urls ?? [], model: 'fake-web', usage: { input: 5000, output: 400 } };
        },
      }
    : undefined;
  return {
    aiCalls,
    webCalls,
    deps: {
      ai,
      research,
      dossier: opts.dossier,
      readPage: opts.page === undefined ? undefined : async () => opts.page ?? null,
      now: () => NOW,
    },
  };
}

export async function ask(f: Fakes, question: string, extra: Partial<{ history: aop.AiChatTurn[]; facts: string[] }> = {}): Promise<{ done: Done; steps: aop.AiChatStep[] }> {
  const input = parseChatRequest({ question, stream: true, history: extra.history ?? [], facts: extra.facts ?? [] });
  if (!input) throw new Error('invalid request');
  const events: aop.AiChatEvent[] = [];
  await adviseChat(f.deps, input, (e) => events.push(e));
  const done = events.filter((e): e is Done => e.type === 'done');
  expect(done).toHaveLength(1);
  expect(events[events.length - 1].type).toBe('done');
  return { done: done[0], steps: events.filter((e): e is Extract<aop.AiChatEvent, { type: 'step' }> => e.type === 'step') };
}

type Fig = aop.DossierFigure;
const fig = (label: string, value: number, period: string, unit = 'tỷ đồng', key?: 'cash' | 'term_deposits'): Fig => ({ label, value, unit, period, consolidated: true, ...(key ? { key } : {}) });
const item = (elementId: string, summary: string, figures: Fig[] = []): aop.DossierItem =>
  ({ elementId, status: 'sourced', summary, figures, sources: [{ title: 'Báo cáo tài chính hợp nhất quý III/2026', url: 'https://example.vn/bctc.pdf#page=4' }] }) as aop.DossierItem;

/** Hồ sơ PNJ làm dữ kiện thử: số của `research/__tests__/ceiling.spec.ts` (tiền 1.242,214, tiền gửi 82,583, vay ngắn hạn 4.320,57; 700 tỷ vay cá nhân đến hạn 25/09/2027). */
export const pnjCash = (): aop.Dossier => ({
  ...pnj,
  items: [
    ...pnj.items.filter((i) => i.elementId !== 'E1' && i.elementId !== 'E7'),
    item('E1', 'Theo báo cáo hợp nhất quý III/2026.', [fig('Tiền và tương đương tiền', 1242.214, 'Q3/2026', 'tỷ đồng', 'cash'), fig('Tiền gửi có kỳ hạn', 82.583, 'Q3/2026', 'tỷ đồng', 'term_deposits')]),
    item('E7', 'Vay theo thuyết minh 16. Trong đó 700 tỷ vay cá nhân không tài sản bảo đảm, lãi suất 10%/năm, đến hạn 25/09/2027.', [
      fig('Vay và nợ thuê tài chính ngắn hạn', 4320.57, 'Q3/2026'),
      fig('Vay cá nhân không tài sản bảo đảm, lãi suất', 10, 'Q3/2026', '%'),
    ]),
  ],
});


/**
 * Opt-in live run of the studio chat on the saved PNJ and BMP dossiers, at most 4 provider calls in all (follow-up 1: three questions):
 * `LIVE_CHAT=1 npx jest src/ceo/chat/__tests__/live.spec.ts`.
 * Provider settings come from deploy/cloudflare/.dev.vars (never printed). Answers and token counts go to .audit/chat/live.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { aop } from 'librechat-data-provider';
import type { ResearchClient } from '../../research/client';
import type { CeoAiClient } from '../../ai/types';
import { createResearchClientFromEnv } from '../../research/client';
import { createCitedReader, createTitleReader } from '../pages';
import { createCeoAiClientFromEnv } from '../../ai/client';
import { fetchPages } from '../../research/pages';
import { CeoAiError } from '../../ai/types';
import { parseChatRequest } from '../parse';
import { pnjCash } from './kit.helper';
import { adviseChat } from '../run';

const root = path.resolve(__dirname, '../../../../../..');
const MAX_CALLS = 4;

function readVars(): Record<string, string> {
  const out: Record<string, string> = {};
  const file = path.join(root, 'deploy/cloudflare/.dev.vars');
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

const load = (name: string): aop.Dossier => (name === 'pnj' ? pnjCash() : JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', `${name}.json`), 'utf8')));

const CASES: ReadonlyArray<{ company: 'pnj' | 'bmp'; question: string; facts?: string[] }> = [
  { company: 'bmp', question: 'Đối thủ Tiền Phong đang làm gì?' },
  { company: 'pnj', question: 'Nếu tôi mở thêm 10 cửa hàng, mỗi cửa hàng khoảng 15 tỷ, thì tiền có đủ không?' },
  { company: 'pnj', question: 'Nên làm gì trước trong 3 tháng tới?' },
];

(process.env.LIVE_CHAT ? describe : describe.skip)('live chat', () => {
  it('answers three questions within the call budget', async () => {
    const env = { ...readVars(), ...(process.env as Record<string, string>) };
    const realAi = createCeoAiClientFromEnv(env);
    const realWeb = createResearchClientFromEnv(env);
    if (!realAi || !realWeb) throw new Error('no provider configured');
    const calls: string[] = [];
    let used = 0;
    const guard = (): void => {
      used += 1;
      if (used > MAX_CALLS) {
        calls.push('refused: call budget reached');
        throw new CeoAiError('CEO_AI_UNAVAILABLE', 'call budget reached');
      }
    };
    const ai: CeoAiClient = {
      json: (o) => realAi.json(o),
      async text(o) {
        guard();
        const t0 = Date.now();
        const r = await realAi.text(o);
        calls.push(`dossier ${((Date.now() - t0) / 1000).toFixed(0)}s in=${r.usage?.input ?? 0} out=${r.usage?.output ?? 0}`);
        return r;
      },
    };
    const research: ResearchClient = {
      async search(o) {
        guard();
        const t0 = Date.now();
        const r = await realWeb.search(o);
        calls.push(`web ${((Date.now() - t0) / 1000).toFixed(0)}s in=${r.usage.input} out=${r.usage.output} urls=${r.observedUrls.length}`);
        return r;
      },
    };
    const out: unknown[] = [];
    for (const c of CASES) {
      const input = parseChatRequest({ question: c.question, stream: true, facts: c.facts ?? [] });
      if (!input) throw new Error('invalid');
      const steps: string[] = [];
      let done: aop.AiChatEvent | undefined;
      const before = calls.length;
      await adviseChat({ ai, research, dossier: load(c.company), readPage: createCitedReader(fetchPages()), readTitle: createTitleReader() }, input, (e) => {
        if (e.type === 'step') steps.push(e.label);
        else done = e;
      });
      out.push({ ...c, steps, calls: calls.slice(before), done });
      expect(done?.type).toBe('done');
    }
    const dir = path.join(root, '.audit/chat');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'live.json'), JSON.stringify({ calls, out }, null, 2));
  }, 600_000);
});

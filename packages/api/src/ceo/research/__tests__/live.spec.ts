/**
 * Opt-in live run against the real provider: `LIVE_RESEARCH_URL=https://hoaphat.com.vn npx jest src/ceo/research/__tests__/live.spec.ts`.
 * Reads the provider settings from deploy/cloudflare/.dev.vars (never printed) and writes the dossier to .audit/research/<host>.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { aop } from 'librechat-data-provider';
import type { ResearchEvent } from '../pipeline';
import type { ResearchClient } from '../client';
import { createCeoAiClientFromEnv } from '../../ai/client';
import { normalizeHost, startResearch } from '../pipeline';
import { createResearchClientFromEnv } from '../client';
import { createMemoryResearchStore } from '../store';
import { readSiteSeed } from '../seed';

const target = process.env.LIVE_RESEARCH_URL;
const root = path.resolve(__dirname, '../../../../../..');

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

(target ? describe : describe.skip)('live research', () => {
  it(`researches ${target}`, async () => {
    const env = { ...readVars(), ...(process.env as Record<string, string>) };
    const real = createResearchClientFromEnv(env);
    if (!real) throw new Error('no provider configured');
    const stats = { calls: 0, input: 0, output: 0, byCall: [] as string[] };
    const client: ResearchClient = {
      async search(o) {
        const t0 = Date.now();
        const r = await real.search(o);
        stats.calls += 1;
        stats.input += r.usage?.input ?? 0;
        stats.output += r.usage?.output ?? 0;
        stats.byCall.push(`${o.input.match(/SECTION: ([a-z ]+)/)?.[1]?.slice(0, 24) ?? 'synthesis'} ${((Date.now() - t0) / 1000).toFixed(0)}s in=${r.usage?.input ?? 0} out=${r.usage?.output ?? 0} urls=${r.observedUrls.length}`);
        return r;
      },
    };
    const ai = createCeoAiClientFromEnv(env);
    const events: ResearchEvent[] = [];
    const t0 = Date.now();
    await startResearch(
      { client, store: createMemoryResearchStore(), readSite: (url) => readSiteSeed(url, { ai }) },
      { userId: 'live', companyId: 'live' },
      { url: target as string, ...(process.env.LIVE_REFRESH ? { refresh: true } : {}) },
      (e) => events.push(e),
    );
    const wall = (Date.now() - t0) / 1000;
    const last = events.at(-1);
    const host = normalizeHost(target as string);
    const dir = path.join(root, '.audit/research');
    fs.mkdirSync(dir, { recursive: true });
    const dossier = last?.type === 'done' ? last.dossier : null;
    fs.writeFileSync(path.join(dir, `${host}.json`), JSON.stringify({ wallSeconds: wall, stats, events: events.map((e) => e.type), last, dossier }, null, 2));
    const perGroup: Record<string, Record<string, number>> = {};
    for (const i of dossier?.items ?? []) {
      const g = aop.elementGroup(i.elementId);
      perGroup[g] ??= {};
      perGroup[g][i.status] = (perGroup[g][i.status] ?? 0) + 1;
    }
    console.log(JSON.stringify({ host, wall, last: last?.type, stats, perGroup, failures: dossier?.failures, openQuestions: dossier?.openQuestions.length }, null, 1));
    expect(last?.type).toBe('done');
  }, 340_000);
});

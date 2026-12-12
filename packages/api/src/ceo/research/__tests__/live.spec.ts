/**
 * Opt-in live retry of one group on a saved dossier, no full run (about 40k tokens for synthesis):
 * `LIVE_RESEARCH_URL=https://binhminhplastic.com.vn LIVE_RETRY=synthesis npx jest src/ceo/research/__tests__/live.spec.ts`.
 * Loads .audit/research/<host>.json, seeds a finished job from it and runs only that group through the real partial-retry path.
 * The result goes to .audit/research/<host>.retry-<group>.json (.retry-<group>.failed.json when the run failed); the saved dossier is not overwritten.
 *
 * Opt-in live run against the real provider: `LIVE_RESEARCH_URL=https://hoaphat.com.vn npx jest src/ceo/research/__tests__/live.spec.ts`.
 * Reads the provider settings from deploy/cloudflare/.dev.vars (never printed) and writes the dossier to .audit/research/<host>.json.
 *
 * Local run on the Claude bridge (`node scripts/ceo/claude-bridge.mjs`, subscription quota) instead of the paid provider:
 * `LIVE_BASE_URL=http://127.0.0.1:8799 LIVE_MODEL=sonnet LIVE_RESEARCH_URL=... npx jest ...`. When LIVE_BASE_URL is set it wins
 * over .dev.vars (which is then not read at all) and a dummy key is used. Optional per-run limits, in milliseconds, for slower
 * calls: LIVE_CALL_MS (search call), LIVE_SYNTH_MS (synthesis call), LIVE_TOTAL_MS (whole run). Unset, the engine defaults apply.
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
import { fetchProbe } from '../verify';
import { readSiteSeed } from '../seed';

const target = process.env.LIVE_RESEARCH_URL;
const retryGroup = aop.RESEARCH_RETRY_GROUPS.find((g) => g === process.env.LIVE_RETRY);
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

/** The bridge override wins over .dev.vars; the key is a placeholder because the bridge ignores it. */
function liveEnv(): Record<string, string> {
  const base = process.env.LIVE_BASE_URL ? {} : readVars();
  const bridge: Record<string, string> = process.env.LIVE_BASE_URL
    ? { AIXING_BASE_URL: process.env.LIVE_BASE_URL, AIXING_API_KEY: 'bridge-local', CEO_OS_MODEL: process.env.LIVE_MODEL || 'sonnet' }
    : {};
  return { ...base, ...(process.env as Record<string, string>), ...bridge };
}

const ms = (name: string): number | undefined => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
const limits = { callTimeoutMs: ms('LIVE_CALL_MS'), synthesisTimeoutMs: ms('LIVE_SYNTH_MS'), totalBudgetMs: ms('LIVE_TOTAL_MS') };
const jestMs = (ms('LIVE_TOTAL_MS') ?? 900_000) + 120_000;

(target && !retryGroup ? describe : describe.skip)('live research', () => {
  it(`researches ${target}`, async () => {
    const env = liveEnv();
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
      { client, store: createMemoryResearchStore(), readSite: (url) => readSiteSeed(url, { ai }), verifyUrl: fetchProbe(), ...limits },
      { userId: 'live', companyId: 'live' },
      { url: target as string, ...(process.env.LIVE_REFRESH ? { refresh: true } : {}) },
      (e) => events.push(e),
    );
    const wall = (Date.now() - t0) / 1000;
    const last = events[events.length - 1];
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
  }, jestMs);
});

(target && retryGroup ? describe : describe.skip)('live retry', () => {
  it(`reruns ${retryGroup} for ${target} from the saved dossier`, async () => {
    const env = liveEnv();
    const real = createResearchClientFromEnv(env);
    if (!real) throw new Error('no provider configured');
    const host = normalizeHost(target as string);
    const file = path.join(root, '.audit/research', `${host}.json`);
    const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as { dossier: aop.Dossier | null };
    const dossier = saved.dossier;
    if (!dossier) throw new Error('saved file has no dossier');

    const stats = { calls: 0, failed: 0, input: 0, output: 0, byCall: [] as string[] };
    const client: ResearchClient = {
      async search(o) {
        const t0 = Date.now();
        const label = o.input.match(/SECTION: ([a-z ]+)/)?.[1]?.trim().slice(0, 24) ?? 'synthesis';
        try {
          const r = await real.search(o);
          stats.calls += 1;
          stats.input += r.usage?.input ?? 0;
          stats.output += r.usage?.output ?? 0;
          stats.byCall.push(`${label} ${((Date.now() - t0) / 1000).toFixed(0)}s in=${r.usage?.input ?? 0} out=${r.usage?.output ?? 0} urls=${r.observedUrls.length}`);
          return r;
        } catch (e) {
          stats.failed += 1;
          stats.byCall.push(`${label} FAILED ${((Date.now() - t0) / 1000).toFixed(0)}s ${(e as Error).name}`);
          throw e;
        }
      },
    };
    const scope = { userId: 'live', companyId: 'live' };
    const store = createMemoryResearchStore();
    const now = Date.now();
    await store.saveJob({
      id: 'saved-run',
      ...scope,
      host: host as string,
      status: 'done',
      request: { url: target as string },
      seed: { companyName: dossier.companyName, industryLabel: dossier.industry.label, archetype: dossier.industry.archetype, products: [], pagesRead: [], summary: '' },
      steps: [],
      items: structuredClone(dossier.items),
      failures: structuredClone(dossier.failures),
      sectionsDone: [...aop.RESEARCH_RETRY_GROUPS],
      cached: { ...dossier.cached },
      companyMeta: { name: dossier.companyName, industryLabel: dossier.industry.label, archetype: dossier.industry.archetype },
      dossier,
      createdAt: now - 60_000,
      updatedAt: now - 60_000,
      leaseUntil: 0,
    });
    const events: ResearchEvent[] = [];
    const t0 = Date.now();
    await startResearch({ client, store, verifyUrl: fetchProbe(), ...limits }, scope, { url: target as string, retry: [retryGroup as aop.ResearchRetryGroup] }, (e) => events.push(e));
    const wall = (Date.now() - t0) / 1000;
    const last = events[events.length - 1];
    const after = last?.type === 'done' ? last.dossier : null;
    // Lượt hỏng (không xong, hay nhóm vừa chạy vẫn ghi lỗi) thì ghi sang `.failed.json`: không đè kết quả tốt đã lưu.
    const failed = !after || after.failures.some((f) => f.group === retryGroup) || stats.calls === 0;
    const out = path.join(root, '.audit/research', `${host}.retry-${retryGroup}${failed ? '.failed' : ''}.json`);
    fs.writeFileSync(out, JSON.stringify({ wallSeconds: wall, stats, last, dossier: after }, null, 2));
    const pick = (id: string) => after?.items.find((i) => i.elementId === id);
    const f4 = pick('F4');
    const summary = {
      host,
      group: retryGroup,
      wall,
      stats,
      failures: after?.failures,
      F1: { status: pick('F1')?.status, basis: pick('F1')?.basis },
      F4: (f4?.entries ?? [])
        .filter((e): e is aop.OptionEntry => e.kind === 'option')
        .map((e) => ({ direction: e.direction, directionKind: e.directionKind, option: e.option, basis: e.basis, checks: e.constraintChecks.map((c) => `${c.elementId}:${c.verdict}`) })),
      statements: ['C5', 'C6', 'C8', 'E1'].map((id) => ({ id, status: pick(id)?.status, summary: pick(id)?.summary.slice(0, 160), figures: (pick(id)?.figures ?? []).map((f) => `${f.label} ${f.value} ${f.unit} (${f.period})`) })),
      openQuestions: (after?.openQuestions ?? []).filter((q) => q.elementId === 'F4'),
      F4kinds: f4?.kindsConsidered,
      F4summary: f4?.summary,
    };
    console.log(JSON.stringify(summary, null, 1));
    expect(last?.type).toBe('done');
  }, jestMs);
});

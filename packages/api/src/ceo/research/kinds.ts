import { aop } from 'librechat-data-provider';
import type { ResearchClient, ResearchProgress } from './client';
import type { RejectRule } from './normalize';
import type { SiteSeed } from './store';
import { ObservedUrls, normalizeSection } from './normalize';
import { getSafeErrorMetadata } from './safeError';
import { synthesisPrompt } from './prompts';

/** Quy tắc hỏng ở dòng xét loại (số lợi ích, năm, mục tiêu số 1, vốn): hỏi lại lượt xét loại, không chỉ lượt phương án. */
export const KIND_RULES: readonly RejectRule[] = ['no_stake', 'macro_stake', 'total_stake', 'own_scale', 'market_scale', 'old_year', 'no_d1_link', 'needs_capital', 'streamline_cost_only'];

export interface KindsRun {
  client: ResearchClient;
  now: Date;
  host: string;
  seed: SiteSeed | undefined;
  digest: string;
  lean: boolean;
  /** Công ty chưa niêm yết: lợi ích của hướng đi phải là số của riêng công ty. */
  own?: boolean;
  /** Địa chỉ nguồn của các mục đã có trong hồ sơ. */
  known: readonly string[];
  /** Hạn của cả lần chạy (ms từ epoch). */
  deadline: number;
  callMs: number;
  minMs: number;
  onProgress?: (progress: ResearchProgress) => void;
}

/**
 * Lượt một của F4 khi tách hai lượt: chín loại với số lợi ích của từng loại, chưa có phương án. Trả các dòng xét loại,
 * hay `undefined` khi lượt gọi hỏng hay không còn dòng nào dùng được (khi đó F4 chưa đọc được, các mục khác của lát vẫn chạy).
 */
export async function reviewKinds(run: KindsRun, fix = ''): Promise<aop.KindReview[] | undefined> {
  const left = run.deadline - Date.now();
  if (left < run.minMs) return undefined;
  try {
    const call = await run.client.search({
      input: synthesisPrompt(run.now, run.host, run.seed, run.digest, run.lean, ['F4'], fix, 'kinds', '', run.own === true),
      timeoutMs: Math.max(5_000, Math.min(run.callMs, left)),
      effort: 'medium',
      onProgress: run.onProgress,
    });
    const observed = new ObservedUrls([...call.observedUrls, ...run.known]);
    const result = normalizeSection(call.text, { allowed: ['F4'], observed, now: run.now, host: run.host });
    const reviews = result.items.find((i) => i.elementId === 'F4')?.kindsConsidered ?? [];
    return reviews.length > 0 ? reviews : undefined;
  } catch (error) {
    if (error instanceof Error) {
      console.error(
        JSON.stringify({
          level: 'warn',
          msg: 'research kinds failed',
          ...getSafeErrorMetadata(error),
        }),
      );
    }
    return undefined;
  }
}

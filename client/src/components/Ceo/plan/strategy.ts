import type {
  CeoSkillMode,
  CeoSbscLayerKey,
  CeoMetricArchetype,
  CeoStrategyBlockKey,
} from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks/useLocalize';
import { PLAN_PATHS } from '../paths';

/** Plain-Vietnamese labels for the 5 causal SBSC layers, ordered top (outcome) to bottom (foundation). */
export const SBSC_LAYER_META: Record<
  CeoSbscLayerKey,
  { index: number; short: TranslationKeys; title: TranslationKeys; causal: TranslationKeys }
> = {
  financial: {
    index: 1,
    short: 'com_cos_sbsc_short_financial',
    title: 'com_cos_sbsc_title_financial',
    causal: 'com_cos_sbsc_causal_financial',
  },
  customer: {
    index: 2,
    short: 'com_cos_sbsc_short_customer',
    title: 'com_cos_sbsc_title_customer',
    causal: 'com_cos_sbsc_causal_customer',
  },
  process: {
    index: 3,
    short: 'com_cos_sbsc_short_process',
    title: 'com_cos_sbsc_title_process',
    causal: 'com_cos_sbsc_causal_process',
  },
  sustainability: {
    index: 4,
    short: 'com_cos_sbsc_short_sustainability',
    title: 'com_cos_sbsc_title_sustainability',
    causal: 'com_cos_sbsc_causal_sustainability',
  },
  people: {
    index: 5,
    short: 'com_cos_sbsc_short_people',
    title: 'com_cos_sbsc_title_people',
    causal: 'com_cos_sbsc_causal_people',
  },
};

export const ARCHETYPE_LABEL: Record<CeoMetricArchetype, TranslationKeys> = {
  cost: 'com_cos_arch_cost',
  cycle_time: 'com_cos_arch_cycle_time',
  efficiency: 'com_cos_arch_efficiency',
  quality_sustainability: 'com_cos_arch_quality',
  productivity: 'com_cos_arch_productivity',
};

/** The 5 progressive lockable blocks: where each lives, which skill pressure-tests it. */
export const BLOCK_META: Record<
  CeoStrategyBlockKey,
  {
    index: number;
    kicker: TranslationKeys;
    title: TranslationKeys;
    tab: TranslationKeys;
    skill: CeoSkillMode;
  }
> = {
  market: {
    index: 1,
    kicker: 'com_cos_blk_kicker_market',
    title: 'com_cos_blk_title_market',
    tab: 'com_cos_blk_tab_market',
    skill: 'market-scan',
  },
  swot: {
    index: 2,
    kicker: 'com_cos_blk_kicker_swot',
    title: 'com_cos_blk_title_swot',
    tab: 'com_cos_blk_tab_swot',
    skill: 'swot-tows',
  },
  options: {
    index: 3,
    kicker: 'com_cos_blk_kicker_options',
    title: 'com_cos_blk_title_options',
    tab: 'com_cos_blk_tab_options',
    skill: 'options-gate',
  },
  sbsc: {
    index: 4,
    kicker: 'com_cos_blk_kicker_sbsc',
    title: 'com_cos_blk_title_sbsc',
    tab: 'com_cos_blk_tab_sbsc',
    skill: 'sbsc-map',
  },
  execution: {
    index: 5,
    kicker: 'com_cos_blk_kicker_execution',
    title: 'com_cos_blk_title_execution',
    tab: 'com_cos_blk_tab_execution',
    skill: 'apqc-breakdown',
  },
};

export type CanvasBlockKey = Extract<CeoStrategyBlockKey, 'market' | 'swot' | 'options'>;

export const CANVAS_BLOCKS: readonly CanvasBlockKey[] = ['market', 'swot', 'options'];

export function isCanvasBlock(key?: string | null): key is CanvasBlockKey {
  return key === 'market' || key === 'swot' || key === 'options';
}

/** Where the "next block" jump lands: blocks 1–3 on the strategy canvas, 4 on the map, 5 on the week. */
export function blockPath(key: CeoStrategyBlockKey): string {
  if (isCanvasBlock(key)) {
    return `${PLAN_PATHS.strategy}?block=${key}`;
  }
  return key === 'sbsc' ? PLAN_PATHS.plan : PLAN_PATHS.week;
}

/** Days of spending the cash covers, rounded down; null when there is nothing to divide. */
export function runwayDays(cashVnd: number, monthlySpendVnd: number): number | null {
  if (cashVnd <= 0 || monthlySpendVnd <= 0) {
    return null;
  }
  return Math.floor((cashVnd / monthlySpendVnd) * 30);
}

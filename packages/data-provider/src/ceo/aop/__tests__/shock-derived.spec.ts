import type { FactEntry, FactKey } from '../intake';
import type { SectorId } from '../sector';
import {
  INDUSTRY_ESTIMATE_SOURCE,
  buildCompanyFromIntakeFacts,
  buildMonthSpanShockCompany,
  getIntakeQuestionSpec,
  getMissingFactKeys,
  inferIntakeFromFreeText,
  solveDsoGoalSeekText,
} from '../intake';
import { evaluateCompany } from '../graph';
import { buildPreset } from '../preset';
import { Company } from '../schema';
import { SECTORS } from '../sector';

/** Sectors whose generic company carries the channel nodes at generic.ts: trade_retail with a channel KPI. */
const CHANNEL_SECTORS: Array<[SectorId, string]> = [
  ['retail', 'Cửa hàng bán lẻ đồ gia dụng ở Đà Nẵng, 10 người'],
  ['restaurant', 'Tôi mở quán cơm văn phòng ở Hà Nội, 8 người, mỗi tháng bán khoảng 300 triệu'],
];

/** The path the app takes: a story, "ước theo ngành" on every open question, save, reload. */
function openedCompany(story: string) {
  const { profile, facts } = inferIntakeFromFreeText(story);
  const filled: Record<FactKey, FactEntry> = { ...facts };
  for (const key of getMissingFactKeys(filled)) {
    const chip = getIntakeQuestionSpec(key, profile, filled).chips.find((c) => c.isEstimate);
    if (chip) {
      filled[key] = { ...filled[key], value: chip.value, source: INDUSTRY_ESTIMATE_SOURCE };
    }
  }
  const built = buildCompanyFromIntakeFacts(profile, filled, null, () => buildPreset('phu-an'), null);
  return Company.parse(JSON.parse(JSON.stringify(built)));
}

describe('a goal-seek over part of the year keeps the channel totals', () => {
  it.each(CHANNEL_SECTORS)('%s: "Trò chuyện và dữ liệu" opens without a graph error', (id, story) => {
    const company = openedCompany(story);
    expect(company.sector).toBe(id);
    expect(SECTORS[id].kpi?.t4).toBeTruthy();
    expect(company.derived.some((d) => d.id === 'channel.store.revenue')).toBe(true);

    // The card in the data document asks: if input costs rise 12% in quarter 2, how many days of credit can we give?
    const text = solveDsoGoalSeekText(company, 'base', 0.12, null, { startM: 4, endM: 6 });
    expect(text.length).toBeGreaterThan(20);
  });

  it.each(CHANNEL_SECTORS)('%s: the quarter-2 split adds both halves into each channel', (_id, story) => {
    const company = openedCompany(story);
    const { evalCompany, evalOpts } = buildMonthSpanShockCompany(company, 0.12, { startM: 4, endM: 6 });
    const store = evalCompany.derived.find((d) => d.id === 'channel.store.revenue');
    expect(store?.args).toEqual(['item.l01_n.revenue', 'item.l01_s.revenue']);

    const whole = evaluateCompany(company, { scenarioId: 'base' });
    const split = evaluateCompany(evalCompany, evalOpts);
    expect(split.get('channel.store.revenue')).toBeGreaterThan(0);
    expect(split.get('channel.store.revenue') + split.get('channel.topExternal.revenue')).toBeCloseTo(
      split.get('pl.revenue'),
      -3,
    );
    expect(whole.get('pl.revenue')).toBeGreaterThan(0);
  });
});

import { evaluateCompany } from './graph';
import type { CompanyT } from './schema';
import type { CompanyResult, EvalOpts } from './graph';

export interface NodeDelta {
  id: string;
  label: string;
  unit: string;
  tier: number;
  before: number;
  after: number;
  delta: number;
}

export interface ThresholdFlip {
  id: string;
  label: string;
  before: boolean;
  after: boolean;
}

export interface GraphDelta {
  changed: NodeDelta[];
  headline: NodeDelta[];
  flips: ThresholdFlip[];
}

export const HEADLINE_NODES = [
  'pl.revenue',
  'pl.gross',
  'pl.net',
  'cash.netAnnual',
  'cash.end',
  'cash.minRunwayMonths',
  'capacity.peakUtil',
  'thr.violations',
];

const toDelta = (id: string, a: CompanyResult, b: CompanyResult): NodeDelta => {
  const spec = b.specs[id] ?? a.specs[id];
  const before = a.get(id);
  const after = b.get(id);
  return { id, label: spec.label, unit: spec.unit, tier: b.tiers[id] ?? 0, before, after, delta: after - before };
};

/** Chênh lệch giữa hai lần tính trên cùng một đồ thị: mọi nút đổi giá trị, các chỉ tiêu chính, và ngưỡng đổi trạng thái. */
export function diffResults(a: CompanyResult, b: CompanyResult): GraphDelta {
  const changed: NodeDelta[] = [];
  for (const id of b.order) {
    if (a.has(id) && a.get(id) !== b.get(id)) {
      changed.push(toDelta(id, a, b));
    }
  }
  const headline = HEADLINE_NODES.filter((id) => a.has(id) && b.has(id)).map((id) => toDelta(id, a, b));
  const flips: ThresholdFlip[] = [];
  for (const t of b.company.thresholds) {
    const before = a.get(`thr.${t.id}.ok`) === 1;
    const after = b.get(`thr.${t.id}.ok`) === 1;
    if (before !== after) {
      flips.push({ id: t.id, label: t.label, before, after });
    }
  }
  return { changed, headline, flips };
}

/** Một thay đổi đầu vào (kịch bản, ghi đè, bật tắt rủi ro) tác động thế nào lên toàn đồ thị. */
export function computeGraphDelta(company: CompanyT, from: EvalOpts, to: EvalOpts): GraphDelta {
  return diffResults(evaluateCompany(company, from), evaluateCompany(company, to));
}

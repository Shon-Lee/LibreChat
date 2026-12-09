import { evaluateCompany } from './graph';
import type { CompanyT } from './schema';
import type { EvalOpts } from './graph';

export interface RiskImpact {
  id: string;
  kind: 'risk' | 'opportunity';
  title: string;
  probability: number;
  on: boolean;
  /** Chênh lãi ròng giữa khi bật và khi tắt, các mục khác giữ nguyên. */
  netImpact: number;
  cashImpact: number;
  runwayImpact: number;
  /** Tác động nhân xác suất. */
  expectedNet: number;
}

/** Bảng tác động từng rủi ro và cơ hội lên lãi ròng, tiền mặt và thời gian chống đỡ. */
export function riskImpacts(company: CompanyT, opts: EvalOpts = {}): RiskImpact[] {
  return company.riskOpps.map((r) => {
    const on = evaluateCompany(company, { ...opts, riskOn: { ...(opts.riskOn ?? {}), [r.id]: true } });
    const off = evaluateCompany(company, { ...opts, riskOn: { ...(opts.riskOn ?? {}), [r.id]: false } });
    const netImpact = on.get('pl.net') - off.get('pl.net');
    return {
      id: r.id,
      kind: r.kind,
      title: r.title,
      probability: r.probability,
      on: r.on,
      netImpact,
      cashImpact: on.get('cash.netAnnual') - off.get('cash.netAnnual'),
      runwayImpact: on.get('cash.minRunwayMonths') - off.get('cash.minRunwayMonths'),
      expectedNet: Math.round(netImpact * r.probability),
    };
  });
}

/** Rủi ro làm lãi ròng giảm nhiều nhất; lời khuyên và nút bật thử cùng dùng một cách chọn này. */
export function worstRiskId(company: CompanyT, opts: EvalOpts = {}): string | null {
  const risks = riskImpacts(company, opts).filter((x) => x.kind === 'risk');
  if (risks.length === 0) {
    return null;
  }
  return risks.reduce((worst, x) => (x.netImpact < worst.netImpact ? x : worst)).id;
}

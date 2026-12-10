import { capFirst, describeCashRunway, fmtMoney, fmtMonths, fmtNumber, fmtPct } from './format';
import { BRIDGE_COMPONENTS, bridgeLabel } from './bridge';
import { companyVocabulary, getAdapter } from './adapters';
import { getSector } from './sector';
import type { CompanyResult } from './graph';

const SCENARIO_NAMES: Record<string, string> = {
  conservative: 'Thận trọng',
  base: 'Chuẩn',
  stretch: 'Bứt phá',
  custom: 'Của tôi',
};

const move = (delta: number, up: string, down: string, same: string): string => (delta > 0 ? up : delta < 0 ? down : same);

const money = (v: number, signed = false): string => fmtMoney(v, { signed });

function describePeakCapacity(archetype: string, resourceName: string, pctText: string): string {
  switch (archetype) {
    case 'manufacturing_b2b':
      return `Lúc bận nhất, xưởng dùng ${pctText} số giờ máy có thể chạy.`;
    case 'trade_retail':
      return `Lúc cao điểm nhất, kho dùng ${pctText} sức chứa tối đa.`;
    case 'service_education':
      return `Lúc đông học viên nhất, trung tâm dùng ${pctText} tổng số chỗ học.`;
    case 'project_agency':
      return `Lúc bận nhất, đội ngũ dùng ${pctText} tổng số giờ làm việc có thể nhận dự án.`;
    case 'saas':
      return `Lúc tải cao nhất, hệ thống dùng ${pctText} năng lực phục vụ hiện có.`;
    default:
      return `Lúc cao điểm nhất, mức sử dụng ${resourceName} đạt ${pctText} khả năng hiện có.`;
  }
}

/** Các số chính đã tính, để bảng so sánh và lời giải thích dùng chung một nguồn. */
export function summarize(r: CompanyResult): Record<string, number> {
  const keys = [
    'pl.revenue',
    'pl.gross',
    'pl.opex',
    'pl.net',
    'cash.netAnnual',
    'cash.oneOff',
    'cash.recurring',
    'cash.end',
    'cash.minRunwayMonths',
    'capacity.peakUtil',
    'capacity.blockedUnits',
    'capacity.breach',
    'wc.deferredShareOfCash',
    'thr.violations',
    'bridge.gap',
  ];
  const out: Record<string, number> = {};
  for (const k of keys) {
    if (r.has(k)) {
      out[k] = r.get(k);
    }
  }
  return out;
}

/** Lời giải thích tiếng Việt sinh từ số đã tính. Từ ngữ đổi chiều khi dấu của chênh lệch đổi. */
export function explain(r: CompanyResult, versus?: CompanyResult): string[] {
  const lines: string[] = [];
  const adapter = getAdapter(r.company.archetype);
  const vocab = companyVocabulary(r.company);
  const revenue = r.get('pl.revenue');
  const net = r.get('pl.net');
  lines.push(`Doanh thu ${money(revenue)}, lãi ròng ${money(net)}.`);

  const parts = BRIDGE_COMPONENTS[adapter.bridgeKind]
    .map((c) => ({ c, v: r.has(`bridge.${c}`) ? r.get(`bridge.${c}`) : 0 }))
    .filter((p) => p.v !== 0)
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  if (parts.length > 0) {
    const total = r.get('bridge.total');
    const head = parts[0];
    lines.push(
      `Doanh thu ${move(total, 'tăng', 'giảm', 'không đổi')} ${money(Math.abs(total))} so với năm gốc, lớn nhất là ${bridgeLabel(head.c, r.company.archetype, r.company.sector).toLowerCase()} ${money(head.v, true)}.`,
    );
  }

  const cap = r.company.capacity;
  const capName = capFirst(cap.resourceName);
  if (r.get('capacity.breach') === 1) {
    lines.push(
      `${capName} vượt mức tối đa trong ${fmtNumber(r.get('capacity.breachMonths'))} tháng, bắt đầu từ tháng ${fmtNumber(r.get('capacity.firstBreachMonth'))}; lỡ mất ${fmtNumber(r.get('capacity.blockedUnits'))} ${vocab.outputUnit}, cần thêm ${money(r.get('capacity.capexNeeded'))} để mở thêm công suất.`,
    );
  } else {
    const pct = fmtPct(r.get('capacity.peakUtil'), 0);
    lines.push(
      r.company.sector
        ? getSector(r.company.sector, r.company.archetype).peak.replace('{pct}', pct)
        : describePeakCapacity(r.company.archetype, cap.resourceName, pct),
    );
  }

  const runway = r.get('cash.minRunwayMonths');
  lines.push(`${capFirst(describeCashRunway(runway, r.get('cash.firstShortMonth'), r.get('cash.end')))}.`);
  const bad = r.company.thresholds.filter((t) => r.get(`thr.${t.id}.ok`) !== 1);
  lines.push(bad.length === 0 ? 'Mọi ngưỡng đều đạt.' : `Ngưỡng vi phạm: ${bad.map((t) => t.label).join(', ')}.`);

  if (versus) {
    const dNet = net - versus.get('pl.net');
    const dCash = r.get('cash.netAnnual') - versus.get('cash.netAnnual');
    const dRun = runway - versus.get('cash.minRunwayMonths');
    const vsLabel = SCENARIO_NAMES[versus.scenarioId] ?? versus.scenarioId;
    lines.push(`So với kịch bản ${vsLabel}: lãi ròng ${move(dNet, 'tăng', 'giảm', 'không đổi')} ${money(Math.abs(dNet))}.`);
    lines.push(`Dòng tiền ròng ${move(dCash, 'tăng', 'giảm', 'không đổi')} ${money(Math.abs(dCash))}, thời gian đủ chi ${move(dRun, 'dài thêm', 'ngắn đi', 'không đổi')} ${fmtMonths(Math.abs(dRun))}.`);
  }
  return lines;
}

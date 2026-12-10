import type { AssumptionT, CompanyT } from './schema';
import type { ProvT, RangeT } from './prov';
import { DEFAULT_BASIS, describeProv, inferredProv, ownerProv, rangeMid } from './prov';
import { fmtCountRange, fmtMoney, fmtMoneyRange, fmtNumber, fmtPct } from './format';
import { withoutEstimateTag } from './generic';

/**
 * Mọi số đi vào bộ máy đều có nguồn gốc: có nguồn, suy ra (kèm cơ sở), anh/chị nói, hoặc chưa có.
 * Số đọc từ mặc định của nhóm ngành được ghi là suy ra với cơ sở "mặc định của nhóm ngành".
 */
export function resolveProv(a: AssumptionT): ProvT {
  if (a.prov) {
    return a.prov;
  }
  switch (a.source) {
    case 'ceo':
      return ownerProv();
    case 'import':
      return ownerProv('số anh/chị nhập hoặc tải lên');
    case 'derived':
      return inferredProv(a.note || 'tính từ các số khác');
    default:
      return inferredProv(DEFAULT_BASIS);
  }
}

export interface InputRow {
  id: string;
  label: string;
  kind: 'assumption' | 'fact' | 'threshold';
  unit: string;
  value: number | null;
  range?: RangeT;
  prov: ProvT;
  /** Dòng tác động trong hồ sơ, nếu giả định này lấy từ đó. */
  affects?: string;
}

/** Danh sách mọi số gốc của kế hoạch kèm nguồn gốc, để hiện một chỗ và kiểm không số nào thiếu nguồn. */
export function listInputs(company: CompanyT): InputRow[] {
  const rows: InputRow[] = [];
  for (const f of company.facts ?? []) {
    rows.push({
      id: `fact.${f.key}`,
      label: f.label,
      kind: 'fact',
      unit: f.unit,
      value: f.value,
      ...(f.range ? { range: f.range } : {}),
      prov: f.prov,
    });
  }
  for (const a of company.assumptions) {
    rows.push({
      id: a.id,
      label: a.label,
      kind: 'assumption',
      unit: a.unit,
      value: a.value,
      ...(a.range ? { range: a.range } : {}),
      prov: resolveProv(a),
      ...(a.affects ? { affects: a.affects } : {}),
    });
  }
  for (const t of company.thresholds) {
    rows.push({
      id: `thr.${t.id}`,
      label: t.label,
      kind: 'threshold',
      unit: t.unit,
      value: t.unmeasured ? null : t.limit,
      prov: t.prov ?? inferredProv(DEFAULT_BASIS),
    });
  }
  return rows;
}

/** Số chưa có: kế hoạch chưa đo được, cần hỏi anh/chị. */
export const missingInputs = (company: CompanyT): InputRow[] =>
  listInputs(company).filter((r) => r.prov.status === 'missing');

/**
 * Một số viết ra cho người đọc. Khoảng thì luôn hiện khoảng ("8-12 tỷ"), không bao giờ thu thành một số;
 * số chưa có hiện "chưa có".
 */
export function describeInput(row: Pick<InputRow, 'unit' | 'value' | 'range' | 'prov'>): string {
  if (row.value === null || row.prov.status === 'missing') {
    return 'chưa có';
  }
  const r = row.range && row.range.high > row.range.low ? row.range : undefined;
  switch (row.unit) {
    case 'dong':
    case 'đồng':
      return r ? fmtMoneyRange(r.low, r.high) : fmtMoney(row.value);
    case 'ratio':
    case '%':
      return r ? `${fmtNumber(r.low * 100, 1).replace(/,0$/, '')}-${fmtPct(r.high, 1).replace(/,0%$/, '%')}` : fmtPct(row.value);
    case 'count':
    case 'người':
      return r ? fmtCountRange(r.low, r.high, 'người') : `${fmtNumber(row.value)} người`;
    default:
      return r
        ? fmtCountRange(r.low, r.high, row.unit)
        : `${fmtNumber(row.value, Number.isInteger(row.value) ? 0 : 2)}${row.unit ? ` ${row.unit}` : ''}`;
  }
}

/** Nguồn gốc viết thành một dòng ngắn: "có nguồn: Báo cáo thường niên 2024, trang 12". */
export const describeInputProv = (row: Pick<InputRow, 'prov'>): string => describeProv(row.prov);

/**
 * Anh/chị nói một khoảng cho một giả định ("8-12 tỷ"). Khoảng được giữ nguyên để hiển thị, số tính là điểm giữa,
 * kịch bản thận trọng lấy đầu xấu và kịch bản bứt phá lấy đầu tốt (`worse` là đầu nào xấu cho kế hoạch).
 */
export function ownerRange(company: CompanyT, id: string, range: RangeT, worse: 'low' | 'high' = 'low'): CompanyT {
  const mid = rangeMid(range);
  return {
    ...company,
    assumptions: company.assumptions.map((a) =>
      a.id === id
        ? {
            ...a,
            label: withoutEstimateTag(a.label),
            value: mid,
            min: Math.min(a.min, range.low),
            max: Math.max(a.max, range.high),
            range,
            worse,
            prov: ownerProv(),
            source: 'ceo' as const,
          }
        : a,
    ),
  };
}

import type { PostureItemT, PostureNoteT, FinYearT } from './ext';
import type { CompanyT, ThresholdT } from './schema';
import type { CompanyResult } from './graph';
import type { ProvT } from './prov';
import { fmtMoney, fmtMonths, fmtNumber, fmtPct } from './format';
import { inferredProv, ownerProv } from './prov';

/**
 * Khẩu vị rủi ro (D). Bộ máy gợi ý D2 đến D5 từ báo cáo tài chính ba năm (C6) và mốc ngành (B19), ghi rõ
 * là "gợi ý" kèm cơ sở. Anh/chị nhập số thì số của anh/chị thắng.
 *
 * Nối vào năm ngưỡng của Bảng 7 (đúng năm, không thêm):
 *   D3 tiền mặt tối thiểu  -> ngưỡng 1 (số tháng tiền đủ chi)
 *   D5 tập trung khách     -> ngưỡng 4 khi ngành có ngưỡng khách lớn nhất, ngược lại vào danh sách rủi ro
 *   D2 mức lỗ tối đa       -> ngưỡng 5 (lãi ròng cả năm không thấp hơn mức lỗ chấp nhận)
 * Không khớp ngưỡng nào thì vào danh sách rủi ro của Bảng 7:
 *   D4 nợ vay tối đa (lần lãi trước lãi vay), D1 và D6 đến D10.
 */
export const SUGGEST_TAG = ' (gợi ý)';

/** Phần lãi ròng trung bình mà bộ máy gợi ý chấp nhận mất trong năm xấu. Chỉ là điểm xuất phát để anh/chị chỉnh. */
export const LOSS_SHARE = 0.25;
/** Doanh thu giảm quá mức này so với năm trước thì gợi ý giữ thêm một tháng tiền mặt. */
export const REVENUE_DROP = 0.1;

const posture = (c: CompanyT): { items: PostureItemT[]; notes: PostureNoteT[]; tolerances: Record<string, number> } => ({
  items: c.posture?.items ?? [],
  notes: c.posture?.notes ?? [],
  tolerances: c.posture?.tolerances ?? {},
});

const sortedHistory = (c: CompanyT): FinYearT[] => [...(c.history ?? [])].sort((a, b) => a.year - b.year);

/**
 * Tiền công ty thật sự có: tiền và tương đương tiền cộng tiền gửi có kỳ hạn ghi riêng ở tài sản ngắn hạn.
 * Chỉ lấy `cash` thì công ty gửi nhiều tiền kỳ hạn bị hiểu là gần hết tiền.
 */
export function liquidCash(y: Pick<FinYearT, 'cash' | 'deposits'>): number | undefined {
  if (y.cash === undefined && y.deposits === undefined) {
    return undefined;
  }
  return (y.cash ?? 0) + (y.deposits ?? 0);
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const bench = (c: CompanyT, key: string) => (c.benchmarks ?? []).find((b) => b.key === key);

function citeOf(parts: Array<string | null>): string {
  return parts.filter(Boolean).join(', ');
}

/** Gợi ý D2 đến D5 từ C6 và B19. Thiếu dữ liệu cho mục nào thì không gợi ý mục đó, và không bịa số. */
export function suggestPosture(c: CompanyT): PostureItemT[] {
  const hist = sortedHistory(c);
  const last = hist[hist.length - 1];
  const out: PostureItemT[] = [];
  const t1 = c.thresholds.find((t) => t.id === 't1');
  const benchCash = bench(c, 'cash_months');

  // D3: số tháng tiền mặt phải giữ. Đã gợi ý rồi thì giữ nguyên, vì ngưỡng 1 lúc này đã mang số gợi ý.
  const prevD3 = (c.posture?.items ?? []).find((i) => i.id === 'D3' && i.suggested);
  const baseMonths = benchCash?.value ?? (t1 && !t1.suggested && t1.nodeId === 'cash.minRunwayMonths' ? t1.limit : null);
  if (prevD3) {
    out.push(prevD3);
  } else if (baseMonths !== null && (hist.length > 0 || benchCash)) {
    const reasons: string[] = [benchCash ? `ngành thường giữ ${fmtNumber(benchCash.value, 1)} tháng (mốc ngành B19)` : 'mức mặc định của nhóm ngành'];
    let extra = 0;
    const lossYear = hist.find((y) => typeof y.net === 'number' && y.net < 0);
    if (lossYear) {
      extra += 1;
      reasons.push(`cộng 1 tháng vì năm ${lossYear.year} lỗ`);
    }
    for (let i = 1; i < hist.length; i += 1) {
      const prev = hist[i - 1].revenue;
      const cur = hist[i].revenue;
      if (prev && cur !== undefined && cur < prev * (1 - REVENUE_DROP)) {
        extra += 1;
        reasons.push(`cộng 1 tháng vì doanh thu năm ${hist[i].year} giảm ${fmtNumber(((prev - cur) / prev) * 100, 0)}% so với năm trước`);
        break;
      }
    }
    const liquid = last ? liquidCash(last) : undefined;
    if (last && liquid !== undefined) {
      const held = last.deposits ? ` (gồm ${fmtMoney(last.deposits)} tiền gửi có kỳ hạn)` : '';
      reasons.push(`năm ${last.year} công ty có ${fmtMoney(liquid)} tiền và tiền gửi${held}`);
    }
    out.push({
      id: 'D3',
      label: 'Tiền mặt tối thiểu',
      value: clamp(Math.round(baseMonths + extra), 1, 12),
      unit: 'tháng',
      prov: inferredProv(`gợi ý: ${reasons.join(', ')}`, citeOf([hist.length ? 'C6' : null, benchCash ? 'B19' : null])),
      suggested: true,
      mappedTo: 't1',
    });
  }

  // D2: mức lỗ tối đa trong năm, tính từ lãi ròng đã công bố.
  const nets = hist.map((y) => y.net).filter((v): v is number => typeof v === 'number');
  if (nets.length > 0) {
    const avg = nets.reduce((s, v) => s + v, 0) / nets.length;
    const value = avg > 0 ? Math.round(avg * LOSS_SHARE) : 0;
    out.push({
      id: 'D2',
      label: 'Mức lỗ tối đa chấp nhận',
      value,
      unit: 'dong',
      prov: inferredProv(
        avg > 0
          ? `gợi ý: ${fmtNumber(LOSS_SHARE * 100, 0)}% của lãi ròng trung bình ${nets.length} năm (${fmtMoney(avg)})`
          : `gợi ý: ${nets.length} năm báo cáo chưa có lãi ròng trung bình dương nên không nên chấp nhận lỗ thêm`,
        'C6',
      ),
      suggested: true,
      mappedTo: 't5',
    });
  }

  // D4: nợ vay tối đa, tính theo lần lãi trước lãi vay.
  const benchDebt = bench(c, 'debt_ebit');
  const currentDebtEbit =
    last && typeof last.debt === 'number' && typeof last.ebit === 'number' && last.ebit > 0 ? last.debt / last.ebit : null;
  const debtLimit = benchDebt?.value ?? currentDebtEbit;
  if (debtLimit !== null) {
    const equityNote =
      last && typeof last.debt === 'number' && typeof last.equity === 'number' && last.equity > 0
        ? `; nợ vay so với vốn chủ hiện ${fmtNumber(last.debt / last.equity, 2)} lần`
        : '';
    out.push({
      id: 'D4',
      label: 'Nợ vay tối đa',
      value: Math.round(debtLimit * 10) / 10,
      unit: 'lần lãi trước lãi vay',
      prov: inferredProv(
        benchDebt
          ? `gợi ý: mốc ngành ${fmtNumber(benchDebt.value, 1)} lần (B19)${currentDebtEbit !== null ? `, hiện ${fmtNumber(currentDebtEbit, 1)} lần` : ''}${equityNote}`
          : `gợi ý: giữ ở mức năm ${last?.year} là ${fmtNumber(debtLimit, 1)} lần${equityNote}`,
        citeOf(['C6', benchDebt ? 'B19' : null]),
      ),
      suggested: true,
      mappedTo: 'list',
    });
  }

  // D5: một khách lớn nhất được chiếm tối đa bao nhiêu doanh thu.
  const benchTop = bench(c, 'top_client');
  const t4 = c.thresholds.find((t) => t.nodeId === 'conc.topClient');
  const prevD5 = (c.posture?.items ?? []).find((i) => i.id === 'D5' && i.suggested);
  const topLimit = benchTop?.value ?? prevD5?.value ?? t4?.limit ?? null;
  if (topLimit !== null) {
    out.push({
      id: 'D5',
      label: 'Tập trung khách hàng',
      value: topLimit,
      unit: 'ratio',
      prov: inferredProv(
        benchTop ? `gợi ý: mốc ngành ${fmtPct(benchTop.value, 0)} (B19)` : 'gợi ý: mặc định của nhóm ngành',
        benchTop ? 'B19' : undefined,
      ),
      suggested: true,
      mappedTo: t4 ? 't4' : 'list',
    });
  }
  return out;
}

export interface OwnerPosture {
  /** D2 đồng, D3 tháng, D4 lần lãi trước lãi vay, D5 tỷ lệ 0 đến 1. */
  D2?: number;
  D3?: number;
  D4?: number;
  D5?: number;
  notes?: PostureNoteT[];
  tolerances?: Record<string, number>;
}

const withTag = (label: string, suggested: boolean): string => `${label.replace(SUGGEST_TAG, '')}${suggested ? SUGGEST_TAG : ''}`;

function mergeItems(suggested: PostureItemT[], prevOwner: PostureItemT[], owner: OwnerPosture): PostureItemT[] {
  const items = new Map<string, PostureItemT>(suggested.map((i) => [i.id, i]));
  for (const k of prevOwner) {
    items.set(k.id, k);
  }
  for (const id of ['D2', 'D3', 'D4', 'D5'] as const) {
    const v = owner[id];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      continue;
    }
    const base = items.get(id);
    const meta = META[id];
    items.set(id, {
      id,
      label: base?.label ?? meta.label,
      value: v,
      unit: base?.unit ?? meta.unit,
      prov: ownerProv(),
      suggested: false,
      mappedTo: base?.mappedTo ?? meta.mappedTo,
    });
  }
  return [...items.values()];
}

const META: Record<'D2' | 'D3' | 'D4' | 'D5', { label: string; unit: string; mappedTo: string }> = {
  D2: { label: 'Mức lỗ tối đa chấp nhận', unit: 'dong', mappedTo: 't5' },
  D3: { label: 'Tiền mặt tối thiểu', unit: 'tháng', mappedTo: 't1' },
  D4: { label: 'Nợ vay tối đa', unit: 'lần lãi trước lãi vay', mappedTo: 'list' },
  D5: { label: 'Tập trung khách hàng', unit: 'ratio', mappedTo: 't4' },
};

function patchThreshold(list: ThresholdT[], id: string, fn: (t: ThresholdT) => ThresholdT): ThresholdT[] {
  return list.map((t) => (t.id === id ? fn(t) : t));
}

/**
 * Áp khẩu vị rủi ro lên doanh nghiệp: gợi ý từ C6 và B19, số anh/chị nhập thắng gợi ý. Chỉ đổi giới hạn
 * của ngưỡng, giữ đúng năm ngưỡng. Mục không khớp ngưỡng nằm trong `posture.items` với `mappedTo: 'list'`.
 */
export function applyPosture(company: CompanyT, owner: OwnerPosture = {}): CompanyT {
  const prevOwner = (company.posture?.items ?? []).filter((i) => !i.suggested);
  const items = mergeItems(suggestPosture(company), prevOwner, owner);
  const byId = new Map(items.map((i) => [i.id, i]));
  let thresholds = company.thresholds;

  const d3 = byId.get('D3');
  if (d3 && thresholds.find((t) => t.id === 't1')?.nodeId === 'cash.minRunwayMonths') {
    thresholds = patchThreshold(thresholds, 't1', (t) => ({
      ...t,
      label: withTag(t.label, d3.suggested),
      limit: d3.value,
      prov: d3.prov,
      suggested: d3.suggested,
      reason: `${d3.suggested ? 'Gợi ý của bộ máy' : 'Anh/chị chọn'}: giữ tối thiểu ${fmtMonths(d3.value, 0)} tiền đủ chi${d3.prov.basis ? `. ${d3.prov.basis}` : ''}`,
    }));
  }
  const d5 = byId.get('D5');
  const topIdx = thresholds.find((t) => t.nodeId === 'conc.topClient');
  if (d5 && topIdx) {
    thresholds = patchThreshold(thresholds, topIdx.id, (t) => ({
      ...t,
      label: withTag(t.label, d5.suggested),
      limit: d5.value,
      prov: d5.prov,
      suggested: d5.suggested,
      reason: `${d5.suggested ? 'Gợi ý của bộ máy' : 'Anh/chị chọn'}: một khách lớn nhất không quá ${fmtPct(d5.value, 0)} doanh thu${d5.prov.basis ? `. ${d5.prov.basis}` : ''}`,
    }));
    byId.set('D5', { ...d5, mappedTo: topIdx.id });
  } else if (d5) {
    byId.set('D5', { ...d5, mappedTo: 'list' });
  }
  const d2 = byId.get('D2');
  if (d2 && thresholds.some((t) => t.id === 't5')) {
    thresholds = patchThreshold(thresholds, 't5', (t) => ({
      ...t,
      label: withTag('Lãi ròng cả năm không lỗ quá mức chịu được', d2.suggested),
      nodeId: 'pl.net',
      op: '>=',
      limit: -d2.value,
      unit: 'dong',
      prov: d2.prov,
      suggested: d2.suggested,
      reason: `${d2.suggested ? 'Gợi ý của bộ máy' : 'Anh/chị chọn'}: chấp nhận lỗ tối đa ${fmtMoney(d2.value)} trong năm${d2.prov.basis ? `. ${d2.prov.basis}` : ''}`,
    }));
  }
  const ordered = (['D2', 'D3', 'D4', 'D5'] as const).flatMap((id) => (byId.has(id) ? [byId.get(id) as PostureItemT] : []));
  const prev = posture(company);
  return {
    ...company,
    thresholds,
    posture: {
      items: ordered,
      notes: owner.notes ?? prev.notes,
      tolerances: { ...prev.tolerances, ...(owner.tolerances ?? {}) },
    },
  };
}

export interface PostureRow {
  id: string;
  label: string;
  /** `Ngưỡng 1` đến `Ngưỡng 5`, hoặc `Danh sách rủi ro`. */
  mappedTo: string;
  limitText: string;
  currentText: string;
  status: 'ok' | 'breach' | 'unmeasured' | 'note';
  prov: ProvT;
  suggested: boolean;
}

const thresholdName = (id: string): string => `Ngưỡng ${id.replace(/^t/, '')}`;

function fmtLimit(item: PostureItemT): string {
  switch (item.id) {
    case 'D2':
      return `không quá ${fmtMoney(item.value)}`;
    case 'D3':
      return `ít nhất ${fmtMonths(item.value, 0)}`;
    case 'D4':
      return `không quá ${fmtNumber(item.value, 1)} lần lãi trước lãi vay`;
    default:
      return `không quá ${fmtPct(item.value, 0)}`;
  }
}

/** Các dòng khẩu vị của Bảng 7 đã đối chiếu số thật của kế hoạch: đạt, vi phạm, hoặc chưa đo. */
export function evaluatePosture(result: CompanyResult): PostureRow[] {
  const c = result.company;
  const rows: PostureRow[] = [];
  for (const item of posture(c).items) {
    const label = withTag(item.label, item.suggested);
    const base = { id: item.id, label, prov: item.prov, suggested: item.suggested, limitText: fmtLimit(item) };
    const t = c.thresholds.find((x) => x.id === item.mappedTo);
    if (t) {
      if (t.unmeasured) {
        rows.push({ ...base, mappedTo: thresholdName(t.id), currentText: 'chưa đo', status: 'unmeasured' });
        continue;
      }
      const v = result.get(`thr.${t.id}.value`);
      const ok = result.get(`thr.${t.id}.ok`) === 1;
      const currentText = item.id === 'D3' ? fmtMonths(v) : item.id === 'D2' ? fmtMoney(v) : fmtPct(v, 1);
      rows.push({ ...base, mappedTo: thresholdName(t.id), currentText, status: ok ? 'ok' : 'breach' });
      continue;
    }
    if (item.id === 'D4') {
      const debt = result.has('debt_balance') ? result.get('debt_balance') : null;
      const ebit = result.get('pl.ebit');
      if (debt === null) {
        rows.push({ ...base, mappedTo: 'Danh sách rủi ro', currentText: 'chưa đo', status: 'unmeasured' });
        continue;
      }
      const multiple = ebit > 0 ? debt / ebit : debt > 0 ? Infinity : 0;
      rows.push({
        ...base,
        mappedTo: 'Danh sách rủi ro',
        currentText: Number.isFinite(multiple) ? `${fmtNumber(multiple, 1)} lần` : 'lãi trước lãi vay không dương',
        status: multiple <= item.value + 1e-9 ? 'ok' : 'breach',
      });
      continue;
    }
    // D5 của ngành không có ngưỡng khách lớn nhất: giữ trong danh sách, chưa có số để đo.
    rows.push({ ...base, mappedTo: 'Danh sách rủi ro', currentText: 'chưa đo', status: 'unmeasured' });
  }
  for (const n of posture(c).notes) {
    rows.push({
      id: n.id,
      label: n.label,
      mappedTo: 'Danh sách rủi ro',
      limitText: n.text,
      currentText: '',
      status: 'note',
      prov: n.prov,
      suggested: false,
    });
  }
  return rows;
}

/** Bản đồ D vào Bảng 7 của một doanh nghiệp cụ thể, để báo lại: mục nào vào ngưỡng nào. */
export function postureMapping(c: CompanyT): Array<{ id: string; to: string }> {
  return [
    ...posture(c).items.map((i) => ({ id: i.id, to: i.mappedTo === 'list' ? 'Danh sách rủi ro' : thresholdName(i.mappedTo) })),
    ...posture(c).notes.map((n) => ({ id: n.id, to: 'Danh sách rủi ro' })),
  ];
}

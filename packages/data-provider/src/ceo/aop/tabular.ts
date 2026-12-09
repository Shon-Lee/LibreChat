import { getAdapter } from './adapters';
import { itemKey } from './core';
import type { CompanyT } from './schema';

export interface TabularAopRow {
  code?: string;
  name: string;
  group: string;
  channel?: string;
  baseVolume: number;
  planVolume: number;
  netPrice: number;
  unitCost: number;
}

export type ParseTabularResult =
  | { ok: true; rows: TabularAopRow[]; format: 'standard' | 'misa' }
  | { ok: false; error: string };

const foldAscii = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Đọc chuỗi số kiểu Việt Nam (1.250.000,50) hoặc quốc tế (1,250,000.50). */
export function parseFlexibleNumber(cell: string | number | undefined): number {
  if (typeof cell === 'number') {
    return cell;
  }
  if (cell === undefined) {
    return Number.NaN;
  }
  const raw = String(cell).trim().replace(/\s+/g, '');
  if (!raw) {
    return Number.NaN;
  }
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw)) {
    return Number(raw.replace(/\./g, '').replace(',', '.'));
  }
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw)) {
    return Number(raw.replace(/,/g, ''));
  }
  if (/^-?\d+,\d+$/.test(raw)) {
    return Number(raw.replace(',', '.'));
  }
  return Number(raw);
}

const EXTERNAL_CHANNEL_RE =
  /\b(shopee|lazada|lazmall|tiktok|tik tok|tiki|sendo|amazon|grab|beamin|gofood|shopeefood|facebook|fb|zalo|instagram|ig|youtube|google|marketplace|platform|affiliate|kol|koc|livestream|dai ly|nha phan phoi|npp|phan phoi|ban si|kenh si|doi tac|partner|distributor|reseller|external|kenh ngoai|san|tmdt|ecom|e commerce|gian hang|mall)\b/;

const OWN_CHANNEL_RE =
  /\b(cua hang|tai quay|quay|showroom|chi nhanh|pos|offline|flagship|website|web|web rieng|app|app rieng|ung dung|d2c|dtc|direct|tu doanh|tu van hanh|noi bo|owned|own store|store|in store|boutique|danh muc da nap)\b/;

/**
 * Phân loại kênh bán hàng cho mô hình bán lẻ:
 * 1. Nếu nhãn chứa tên sàn/đối tác/kênh ngoài (ví dụ "Shopee", "Cửa hàng Shopee", "Đại lý") -> luôn là kênh ngoài (false).
 * 2. Nếu nhãn thuộc cửa hàng/website tự vận hành -> là kênh tự chủ (true).
 * 3. Nếu là cột Kênh tường minh (`explicitChannel = true`) mang tên đối tác bất kỳ khác -> kênh ngoài (false).
 *    Nếu không có cột Kênh mà chỉ có cột Nhóm sản phẩm thuần túy (ví dụ "Clothing") -> giữ ở kênh tự chủ (true).
 */
export function isOwnStoreChannelGroup(label: string, explicitChannel = false): boolean {
  const f = foldAscii(label);
  if (!f) {
    return true;
  }
  if (EXTERNAL_CHANNEL_RE.test(f)) {
    return false;
  }
  if (OWN_CHANNEL_RE.test(f)) {
    return true;
  }
  return !explicitChannel;
}

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === sep && !inQuotes) {
      out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  out.push(cur.trim());
  return out;
}

interface MatchedHeaderColumns {
  codeCol: number;
  nameCol: number;
  baseVolCol: number;
  planVolCol: number;
  priceCol: number;
  costCol: number;
  groupCol: number;
  channelCol: number;
  isMisa: boolean;
  matchedCount: number;
  isComplete: boolean;
}

const CODE_RE = [
  /^ma( hang| mat hang| san pham| vthh| sku| sp)?$/,
  /^(sku|code|item code|product code|sku code)$/,
];
const NAME_RE = [
  /^(ten|ten hang|ten mat hang|mat hang|ten san pham|san pham|ten vthh|vat tu hang hoa|hang hoa|dien giai|ten goi|goi|dich vu|ten dich vu|item|item name|product|product name|sku name)$/,
];
const PLAN_VOL_RE = [
  /^(sl|so luong|san luong) (ke hoach|kh|nam|muc tieu|du kien)$/,
  /^(ke hoach|plan vol|plan volume|planned volume|plan qty|planned qty|target volume|target qty|forecast qty)$/,
];
const BASE_VOL_RE = [
  /^(sl|so luong|san luong)( goc| nam goc| ky truoc| nam truoc| hien tai| nen)?$/,
  /^(base vol|base volume|base qty|base quantity|prior qty|prior volume|qty|quantity|volume)$/,
];
const COST_RE = [
  /^(don gia von|gia von|gia von don vi|gia thanh|chi phi don vi|unit cost|cost per unit|cogs|cost)$/,
];
const PRICE_RE = [
  /^(gia thuc thu|don gia thuc thu|don gia ban|gia ban|don gia|gia|net price|unit price|selling price|sale price|price)$/,
];
const CHANNEL_RE = [
  /^(kenh|kenh ban|kenh ban hang|kenh phan phoi|kenh tieu thu|san|san tmdt|nen tang|channel|sales channel|platform|marketplace)$/,
];
const GROUP_RE = [
  /^(nhom|nhom hang|nhom mat hang|nhom san pham|nhom vthh|loai|loai hang|phan nhom|danh muc|group|product group|item group|category)$/,
];
const MISA_MARKER_RE = /^(ma hang|ma vthh|ten vthh|vat tu hang hoa|nhom vthh|don gia ban|don gia von)$/;

function normalizeHeaderCell(cell: string | number): string {
  return foldAscii(String(cell ?? ''))
    .replace(/\b(dong|vnd|d|usd)\b$/g, '')
    .trim();
}

function matchHeaderColumns(rawRow: Array<string | number>): MatchedHeaderColumns {
  const headers = rawRow.map(normalizeHeaderCell);
  const used = new Set<number>();

  const claim = (patterns: RegExp[]): number => {
    const idx = headers.findIndex((h, i) => !used.has(i) && h.length > 0 && patterns.some((p) => p.test(h)));
    if (idx >= 0) {
      used.add(idx);
    }
    return idx;
  };

  const codeCol = claim(CODE_RE);
  const nameCol = claim(NAME_RE);
  const planVolCol = claim(PLAN_VOL_RE);
  const baseVolCol = claim(BASE_VOL_RE);
  const costCol = claim(COST_RE);
  const priceCol = claim(PRICE_RE);
  const channelCol = claim(CHANNEL_RE);
  const groupCol = claim(GROUP_RE);

  const isMisa = headers.some((h) => MISA_MARKER_RE.test(h));
  const matchedCount = [
    codeCol,
    nameCol,
    baseVolCol,
    planVolCol,
    priceCol,
    costCol,
    groupCol,
    channelCol,
  ].filter((idx) => idx >= 0).length;

  const isComplete = isMisa
    ? nameCol >= 0 && baseVolCol >= 0 && priceCol >= 0 && costCol >= 0
    : nameCol >= 0 && baseVolCol >= 0 && planVolCol >= 0 && priceCol >= 0 && costCol >= 0;

  return {
    codeCol,
    nameCol,
    baseVolCol,
    planVolCol,
    priceCol,
    costCol,
    groupCol,
    channelCol,
    isMisa,
    matchedCount,
    isComplete,
  };
}

/** Phân tích ma trận dòng cột (từ CSV, TSV, xuất MISA hoặc Excel .xlsx). */
export function parseTabularAopMatrix(matrix: Array<Array<string | number>>): ParseTabularResult {
  const nonEmpty = matrix
    .map((row) => row.map((c) => (c === null || c === undefined ? '' : c)))
    .filter((row) => row.some((c) => String(c).trim().length > 0));

  if (nonEmpty.length < 2) {
    return { ok: false, error: 'Tệp cần tối thiểu 1 dòng tiêu đề và 1 dòng mặt hàng.' };
  }

  let headerIdx = -1;
  let matched: MatchedHeaderColumns | null = null;
  const searchLimit = Math.min(nonEmpty.length, 12);

  for (let i = 0; i < searchLimit; i++) {
    const candidate = matchHeaderColumns(nonEmpty[i]);
    if (candidate.isComplete) {
      headerIdx = i;
      matched = candidate;
      break;
    }
  }

  if (!matched || headerIdx < 0) {
    return {
      ok: false,
      error:
        'Tệp thiếu cột tiêu đề bắt buộc (cần Tên mặt hàng, SL gốc, SL kế hoạch, Giá thực thu, Giá vốn; hoặc mẫu MISA gồm Tên VTHH, Số lượng, Đơn giá bán, Đơn giá vốn).',
    };
  }

  const {
    codeCol,
    nameCol,
    baseVolCol,
    planVolCol,
    priceCol,
    costCol,
    groupCol,
    channelCol,
    isMisa,
  } = matched;

  const requiredMaxCol = isMisa
    ? Math.max(nameCol, baseVolCol, priceCol, costCol)
    : Math.max(nameCol, baseVolCol, planVolCol, priceCol, costCol);
  const minColsNeeded = requiredMaxCol + 1;

  const rows: TabularAopRow[] = [];
  for (let r = headerIdx + 1; r < nonEmpty.length; r++) {
    const cols = nonEmpty[r];
    const firstFolded = foldAscii(String(cols[0] ?? ''));
    const nameFolded = foldAscii(String(cols[nameCol] ?? ''));
    if (
      firstFolded.startsWith('tong cong') ||
      firstFolded === 'cong' ||
      firstFolded === 'total' ||
      firstFolded === 'grand total' ||
      nameFolded.startsWith('tong cong') ||
      nameFolded === 'total'
    ) {
      continue;
    }
    if (cols.length < minColsNeeded) {
      return {
        ok: false,
        error: `Dòng ${r + 1} thiếu cột bắt buộc (cần Tên, SL gốc, SL kế hoạch, Giá thực thu, Giá vốn).`,
      };
    }

    const rawName = String(cols[nameCol] ?? '').trim();
    if (!rawName) {
      return {
        ok: false,
        error: `Dòng ${r + 1} thiếu tên mặt hàng.`,
      };
    }

    const baseVolume = parseFlexibleNumber(cols[baseVolCol]);
    const hasPlanCell = planVolCol >= 0 && String(cols[planVolCol] ?? '').trim() !== '';
    if (!isMisa && !hasPlanCell) {
      return {
        ok: false,
        error: `Dòng ${r + 1} thiếu số lượng kế hoạch.`,
      };
    }
    const planVolume = hasPlanCell ? parseFlexibleNumber(cols[planVolCol]) : baseVolume;
    const netPrice = parseFlexibleNumber(cols[priceCol]);
    const unitCost = parseFlexibleNumber(cols[costCol]);

    if ([baseVolume, planVolume, netPrice, unitCost].some((n) => !Number.isFinite(n) || n < 0)) {
      return {
        ok: false,
        error: `Dòng ${r + 1} chứa giá trị âm hoặc không đúng định dạng số.`,
      };
    }

    const rawGroup = groupCol >= 0 ? String(cols[groupCol] ?? '').trim() : '';
    const rawChannel = channelCol >= 0 ? String(cols[channelCol] ?? '').trim() : '';
    const rawCode = codeCol >= 0 ? String(cols[codeCol] ?? '').trim() : '';

    rows.push({
      ...(rawCode ? { code: rawCode } : {}),
      name: rawName,
      group: rawGroup || rawChannel || 'Danh mục đã nạp',
      ...(channelCol >= 0 ? { channel: rawChannel } : {}),
      baseVolume: Math.round(baseVolume),
      planVolume: Math.round(planVolume),
      netPrice: Math.round(netPrice),
      unitCost: Math.round(unitCost),
    });
  }

  if (rows.length === 0) {
    return { ok: false, error: 'Không tìm thấy dòng mặt hàng hợp lệ nào sau tiêu đề.' };
  }

  return { ok: true, rows, format: isMisa ? 'misa' : 'standard' };
}

function detectDelimiter(lines: string[]): string {
  const candidates = ['\t', ';', ','] as const;
  const sample = lines.slice(0, 12);

  let bestCompleteSep: string | null = null;
  let bestCompleteScore = -1;

  for (const sep of candidates) {
    for (const line of sample) {
      if (!line.includes(sep)) {
        continue;
      }
      const cols = splitCsvLine(line, sep);
      const m = matchHeaderColumns(cols);
      if (m.isComplete && m.matchedCount > bestCompleteScore) {
        bestCompleteScore = m.matchedCount;
        bestCompleteSep = sep;
      }
    }
  }
  if (bestCompleteSep) {
    return bestCompleteSep;
  }

  let fallbackSep = ',';
  let fallbackScore = -1;
  for (const sep of candidates) {
    let score = 0;
    for (const line of sample) {
      if (!line.includes(sep)) {
        continue;
      }
      const cols = splitCsvLine(line, sep);
      const m = matchHeaderColumns(cols);
      score += m.matchedCount * 10 + Math.min(cols.length, 10);
    }
    if (score > fallbackScore) {
      fallbackScore = score;
      fallbackSep = sep;
    }
  }
  return fallbackSep;
}

export function parseDelimitedAopText(rawText: string): ParseTabularResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    return { ok: false, error: 'Tệp cần tối thiểu 1 dòng tiêu đề và 1 dòng mặt hàng.' };
  }
  const sep = detectDelimiter(lines);
  const matrix = lines.map((l) => splitCsvLine(l, sep));
  return parseTabularAopMatrix(matrix);
}

const CANONICAL_MARKETPLACES: Array<{ pattern: RegExp; key: string; label: string }> = [
  { pattern: /\b(shopee|shopeefood)\b/, key: 'shopee', label: 'Shopee' },
  { pattern: /\b(lazada|lazmall)\b/, key: 'lazada', label: 'Lazada' },
  { pattern: /\b(tiktok|tik tok)\b/, key: 'tiktok', label: 'TikTok' },
  { pattern: /\b(tiki|tikinow)\b/, key: 'tiki', label: 'Tiki' },
  { pattern: /\bsendo\b/, key: 'sendo', label: 'Sendo' },
  { pattern: /\bamazon\b/, key: 'amazon', label: 'Amazon' },
  { pattern: /\b(grab|grabfood|grabmart)\b/, key: 'grab', label: 'Grab' },
  { pattern: /\b(facebook|fb)\b/, key: 'facebook', label: 'Facebook' },
  { pattern: /\b(instagram|ig)\b/, key: 'instagram', label: 'Instagram' },
  { pattern: /\bzalo\b/, key: 'zalo', label: 'Zalo' },
  { pattern: /\byoutube\b/, key: 'youtube', label: 'YouTube' },
  { pattern: /\bgoogle\b/, key: 'google', label: 'Google' },
];

const DISTRIBUTOR_PREFIX_RE = /^(?:dai ly|nha phan phoi|npp|doi tac|nha cung cap)\b/;

const LEADING_CHANNEL_WRAPPER_RE =
  /^(?:cua hang chinh hang|gian hang chinh hang|cua hang|gian hang|san thuong mai dien tu|san tmdt|san|kenh ban hang|kenh phan phoi|kenh ngoai|kenh|official store|flagship store)\s+/;

const TRAILING_CHANNEL_WRAPPER_RE =
  /\s+(?:official store|flagship store|chinh hang|official|mall|shop|store|tmdt)$/;

/**
 * Gộp các bí danh cùng một sàn/nền tảng ngoài về một định danh chuẩn (ví dụ "Shopee",
 * "Cửa hàng Shopee", "Shopee Mall", "Gian hàng Shopee" đều gộp vào khóa `shopee`),
 * chỉ cắt cụm từ bao ngoài ở đúng ranh giới đầu/cuối nhãn và bảo toàn tuyệt đối tên riêng
 * của từng đại lý/nhà phân phối (ví dụ "Đại lý Hàng Việt" tách biệt với "Đại lý Việt").
 */
export function canonicalExternalChannelIdentity(rawLabel: string): { key: string; label: string } {
  const folded = foldAscii(rawLabel);
  if (!folded) {
    return { key: 'external', label: 'Kênh ngoài' };
  }

  let cur = folded;
  if (DISTRIBUTOR_PREFIX_RE.test(cur)) {
    return {
      key: cur.replace(/\s+/g, '_'),
      label: rawLabel.trim(),
    };
  }

  for (let pass = 0; pass < 2; pass++) {
    const next = cur.replace(LEADING_CHANNEL_WRAPPER_RE, '').trim();
    if (!next || next === cur) {
      break;
    }
    cur = next;
    if (DISTRIBUTOR_PREFIX_RE.test(cur)) {
      return {
        key: cur.replace(/\s+/g, '_'),
        label: rawLabel.trim(),
      };
    }
  }

  for (const m of CANONICAL_MARKETPLACES) {
    if (m.pattern.test(cur)) {
      return { key: m.key, label: m.label };
    }
  }

  for (let pass = 0; pass < 2; pass++) {
    const next = cur.replace(TRAILING_CHANNEL_WRAPPER_RE, '').trim();
    if (!next || next === cur) {
      break;
    }
    cur = next;
  }

  return {
    key: cur.replace(/\s+/g, '_') || 'external',
    label: rawLabel.trim() || 'Kênh ngoài',
  };
}

function resolveItemOwnStore(row: { group: string; channel?: string }): {
  ownStore: boolean;
  channelLabel: string;
} {
  if (row.channel !== undefined) {
    const ch = row.channel.trim();
    if (!ch) {
      return { ownStore: true, channelLabel: 'Cửa hàng' };
    }
    return {
      ownStore: isOwnStoreChannelGroup(ch, true),
      channelLabel: ch,
    };
  }
  return {
    ownStore: isOwnStoreChannelGroup(row.group, false),
    channelLabel: row.group || 'Cửa hàng',
  };
}

/**
 * Nạp danh sách dòng hàng vào mô hình doanh nghiệp, đóng dấu provenance `import`
 * và dựng lại chính xác tỷ trọng kênh ngoài (nếu là bán lẻ) từ cột Kênh (ưu tiên)
 * hoặc cột Nhóm để cửa hàng tự vận hành không bao giờ bị tính nhầm thành sàn/kênh ngoài.
 */
export function applyTabularItemsToCompany(
  baseCompany: CompanyT,
  rows: TabularAopRow[],
  batchId?: string,
): CompanyT {
  const adapter = getAdapter(baseCompany.archetype);
  const items: CompanyT['items'] = rows.map((r, idx) => {
    const { ownStore } = resolveItemOwnStore(r);
    return {
      id: `I${String(idx + 1).padStart(2, '0')}`,
      name: r.name,
      group: r.group || 'Danh mục đã nạp',
      ...(r.channel !== undefined ? { channel: r.channel } : {}),
      unitLabel: adapter.vocabulary.outputUnit,
      isNew: r.baseVolume === 0 && r.planVolume > 0,
      base: {
        volume: r.baseVolume,
        listPrice: r.netPrice,
        discountRate: 0,
        channelFeeRate: 0,
        netPrice: r.netPrice,
        unitCost: r.unitCost,
      },
      plan: {
        volume: r.planVolume,
        listPrice: r.netPrice,
        discountRate: 0,
        channelFeeRate: 0,
        netPrice: r.netPrice,
        unitCost: r.unitCost,
      },
      seasonShare: [0.25, 0.25, 0.25, 0.25],
      serviceCostPerUnit: 0,
      billing: { mode: 'on_delivery', serviceMonths: 1 },
      costFollowsRevenue: false,
      returnable: !ownStore,
      source: 'import',
      ...(batchId ? { batchId } : {}),
    };
  });

  const usagePerUnit: Record<string, number> = {};
  for (const it of items) {
    usagePerUnit[it.id] = 1;
  }

  const firstKey = itemKey(items[0].id);
  const validKeys = new Set(items.map((it) => itemKey(it.id)));
  const remapItemNode = (nodeId: string): string => {
    const match = /^item\.([a-z0-9_]+)\.(.+)$/.exec(nodeId);
    if (!match || validKeys.has(match[1])) {
      return nodeId;
    }
    return `item.${firstKey}.${match[2]}`;
  };

  let nextDerived: CompanyT['derived'];
  const needsChannelConcentration =
    baseCompany.archetype === 'trade_retail' ||
    baseCompany.thresholds.some((t) => t.nodeId === 'conc.topChannel');

  if (needsChannelConcentration) {
    const storeRevIds: string[] = [];
    const extByChannel = new Map<string, { label: string; ids: string[] }>();

    for (const it of items) {
      const revNode = `item.${itemKey(it.id)}.revenue`;
      const { ownStore, channelLabel } = resolveItemOwnStore(it);
      if (ownStore) {
        storeRevIds.push(revNode);
      } else {
        const identity = canonicalExternalChannelIdentity(channelLabel);
        const bucket = extByChannel.get(identity.key) ?? { label: identity.label, ids: [] };
        bucket.ids.push(revNode);
        extByChannel.set(identity.key, bucket);
      }
    }

    nextDerived = [];
    if (storeRevIds.length > 0) {
      nextDerived.push({
        id: 'channel.store.revenue',
        label: 'Doanh thu cửa hàng tự vận hành',
        unit: 'dong',
        op: 'sum',
        args: storeRevIds,
      });
    } else {
      nextDerived.push({
        id: 'channel.store.revenue',
        label: 'Doanh thu cửa hàng tự vận hành',
        unit: 'dong',
        op: 'affine',
        args: ['pl.revenue'],
        scale: 0,
        offset: 0,
      });
    }

    if (extByChannel.size === 0) {
      nextDerived.push({
        id: 'channel.topExternal.revenue',
        label: 'Doanh thu sàn ngoài lớn nhất',
        unit: 'dong',
        op: 'affine',
        args: ['pl.revenue'],
        scale: 0,
        offset: 0,
      });
    } else {
      const extNodeIds: string[] = [];
      let idx = 1;
      for (const [, bucket] of extByChannel.entries()) {
        const nodeId = `channel.ext_${idx}.revenue`;
        idx++;
        extNodeIds.push(nodeId);
        nextDerived.push({
          id: nodeId,
          label: `Doanh thu kênh ngoài ${bucket.label}`,
          unit: 'dong',
          op: 'sum',
          args: bucket.ids,
        });
      }
      nextDerived.push({
        id: 'channel.topExternal.revenue',
        label: 'Doanh thu sàn ngoài lớn nhất',
        unit: 'dong',
        op: 'max',
        args: extNodeIds,
      });
    }

    nextDerived.push({
      id: 'conc.topChannel',
      label: 'Phụ thuộc một sàn/kênh ngoài',
      unit: 'ratio',
      op: 'ratio',
      args: ['channel.topExternal.revenue', 'pl.revenue'],
    });

    for (const d of baseCompany.derived) {
      if (!d.id.startsWith('channel.') && d.id !== 'conc.topChannel') {
        nextDerived.push({
          ...d,
          args: Array.from(new Set(d.args.map(remapItemNode))),
        });
      }
    }
  } else {
    nextDerived = baseCompany.derived.map((d) => ({
      ...d,
      args: Array.from(new Set(d.args.map(remapItemNode))),
    }));
  }

  const nextRisks = baseCompany.riskOpps.map((r) => ({
    ...r,
    effect: { ...r.effect, nodeId: remapItemNode(r.effect.nodeId) },
  }));
  const nextSixP = baseCompany.sixP.map((p) =>
    p.nodeId ? { ...p, nodeId: remapItemNode(p.nodeId) } : p,
  );
  const nextOverrides = baseCompany.memory.overrides.filter((o) => {
    const match = /^item\.([a-z0-9_]+)\./.exec(o.nodeId);
    return !match || validKeys.has(match[1]);
  });

  const peakDemand = items.reduce((s, it) => s + it.plan.volume, 0) / 10;
  return {
    ...baseCompany,
    isDemo: false,
    items,
    derived: nextDerived,
    riskOpps: nextRisks,
    sixP: nextSixP,
    memory: { ...baseCompany.memory, overrides: nextOverrides },
    capacity: {
      ...baseCompany.capacity,
      ceilingPerPeriod: Math.max(10, Math.round(peakDemand)),
      usagePerUnit,
    },
  };
}

/** Tên tệp sổ bán hàng mẫu (khuôn xuất MISA) dùng cho nút "Dùng thử tệp mẫu". */
export const SAMPLE_MISA_FILE_NAME = 'so-ban-hang-misa-2026.xlsx';

/**
 * Dựng sổ bán hàng mẫu theo khuôn xuất MISA (Mã hàng, Tên VTHH, Nhóm VTHH, Số lượng,
 * Đơn giá bán, Đơn giá vốn) từ danh mục hàng thật của một công ty có sẵn.
 * Kết quả là văn bản tách cột bằng tab, đọc lại được bằng `parseDelimitedAopText`.
 */
export function buildMisaSampleText(company: CompanyT): string {
  const header = ['Mã hàng', 'Tên VTHH', 'Nhóm VTHH', 'Số lượng', 'SL kế hoạch', 'Đơn giá bán', 'Đơn giá vốn'];
  const lines = company.items.map((item, idx) =>
    [
      `VT${String(idx + 1).padStart(3, '0')}`,
      item.name,
      item.group,
      item.base.volume,
      item.plan.volume,
      Math.round(item.base.netPrice),
      Math.round(item.base.unitCost),
    ].join('\t'),
  );
  return [header.join('\t'), ...lines].join('\n');
}

import { aop, foldVietnamese } from 'librechat-data-provider';
import { periodRank } from '../research/period';
import { viNumber } from '../research/tidy';

type Item = aop.DossierItem;

const fold = (text: string): string => foldVietnamese(text).toLowerCase();

/** Từ quá chung không giúp tìm yếu tố nào. */
const STOP = new Set(
  'cua toi minh anh chi cho voi mot nhung duoc bao nhieu the nao nay nhu nen khong thi neu khi trong tai den dang roi hay lam vao theo can muon biet nua con cung dau sao tai sao bay gio hien thang nam'.split(' '),
);

/** Câu hỏi thuộc loại nào thì nên đọc những yếu tố nào trước, ngoài việc khớp chữ. */
const INTENTS: ReadonlyArray<readonly [RegExp, readonly aop.ElementId[]]> = [
  [/\b(tien|von|ngan sach|thanh khoan|du tien|du von|mo them|dau tu|tra no|no vay|vay|co tuc)\b/, ['E1', 'C6', 'E7', 'D4', 'C12']],
  [/\b(doi thu|canh tranh|thi phan|ai dang dan)\b/, ['B10', 'B11', 'B9']],
  [/\bgia\b/, ['B5', 'B6']],
  [/\b(huong|tinh gon|bi bo|vi sao chon|chien luoc|mo rong|phuong an)\b/, ['F4', 'F1']],
  [/\b(nen lam gi|lam gi truoc|uu tien|viec dau tien|3 thang|ba thang|quy toi)\b/, ['F4', 'F1', 'E1', 'G4', 'C12', 'D1']],
  [/\b(rui ro|nguy co)\b/, ['G4']],
  [/\b(luat|quy dinh|thue|giay phep)\b/, ['A10', 'B14', 'A16']],
  [/\b(ke hoach|muc tieu)\b/, ['C12', 'D1']],
  [/\b(nhan vien|nhan su|luong|cua hang|nha may)\b/, ['C3', 'A11', 'C7']],
  [/\b(ban chay|khach|nhu cau)\b/, ['B13', 'C4']],
];

export interface Hit {
  item: Item;
  score: number;
}

function haystack(item: Item): { name: string; text: string } {
  const entries = (item.entries ?? []).map((e) => {
    switch (e.kind) {
      case 'competitor':
        return `${e.name} ${e.difference ?? ''}`;
      case 'option':
        return `${e.direction} ${e.summary}`;
      case 'risk':
        return `${e.title} ${e.why}`;
      case 'regulation':
        return `${e.number} ${e.effect}`;
      case 'segment':
        return e.name;
    }
  });
  const kinds = (item.kindsConsidered ?? []).map((k) => `${aop.DIRECTION_KIND_LABELS[k.directionKind]} ${k.line}`);
  return {
    name: fold(aop.ELEMENT_NAMES[item.elementId]),
    text: fold([item.summary, ...(item.figures ?? []).map((f) => f.label), ...entries, ...kinds].join(' ')),
  };
}

/** Các yếu tố có dữ kiện, xếp theo độ khớp với câu hỏi; yếu tố `missing` không bao giờ vào. */
export function retrieve(items: readonly Item[], question: string, limit = 8): Hit[] {
  const q = fold(question);
  const words = [...new Set(q.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w)))];
  const boosted = new Set<aop.ElementId>();
  for (const [re, ids] of INTENTS) if (re.test(q)) for (const id of ids) boosted.add(id);
  const hits: Hit[] = [];
  for (const item of items) {
    if (item.status === 'missing') continue;
    const h = haystack(item);
    let score = boosted.has(item.elementId) ? 6 : 0;
    for (const w of words) {
      if (h.name.includes(w)) score += 3;
      else if (h.text.includes(w)) score += 1;
    }
    if (score >= 3) hits.push({ item, score });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Phạm vi của một yếu tố: nhóm A là cả nước, nhóm B là ngành và đối thủ, còn lại là của chính công ty. */
export type Scale = 'company' | 'market';
export const scaleOf = (id: aop.ElementId): Scale => (id.startsWith('A') || id.startsWith('B') ? 'market' : 'company');

const MARKET_LABEL = /cả nước|toàn ngành|toàn quốc|thị trường|ngành\b|thế giới|bình quân ngành/i;

/** Mỗi nhãn chỉ giữ số của kỳ mới nhất (`latest`): số cũ hơn trong cùng yếu tố không bao giờ đến tay mô hình. */
export function latestFigures(item: Item, max = 10): aop.DossierFigure[] {
  const best = new Map<string, aop.DossierFigure>();
  for (const f of item.figures ?? []) {
    if (f.value === undefined && f.low === undefined) continue;
    const key = fold(f.label).replace(/\s+/g, ' ');
    const have = best.get(key);
    if (!have || periodRank(f.period) > periodRank(have.period)) best.set(key, f);
  }
  return [...best.values()].slice(0, max);
}

export function figureText(f: aop.DossierFigure): string {
  const v = f.value !== undefined ? viNumber(f.value) : `${viNumber(f.low as number)} đến ${viNumber(f.high as number)}`;
  return `${f.label}: ${v} ${f.unit} (kỳ ${f.period}${f.consolidated === true ? ', hợp nhất' : f.consolidated === false ? ', riêng công ty mẹ' : ''})`;
}

export interface Digest {
  /** Chữ đưa cho mô hình. */
  text: string;
  /** Mọi chữ mà số trong đó là số có nguồn (dùng cho `sourced_or_asked`), chia theo phạm vi của yếu tố. */
  company: string[];
  market: string[];
  /** Số của kỳ cũ hơn trong cùng yếu tố, không đưa cho mô hình: nêu lại là sai kỳ mới nhất (`latest`). */
  stale: string[];
  /** Tên các đối thủ có trong hồ sơ: nhắc tới tên họ là nói về công ty khác. */
  rivals: string[];
  citations: aop.AiChatCitation[];
}

const clip = (text: string, n: number): string => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text);

/** Dựng phần "HỒ SƠ" của lời nhắc từ các yếu tố đã chọn. */
export function digestOf(hits: readonly Hit[]): Digest {
  const company: string[] = [];
  const market: string[] = [];
  const stale: string[] = [];
  const rivals: string[] = [];
  const citations: aop.AiChatCitation[] = [];
  const blocks = hits.map(({ item }) => {
    const id = item.elementId;
    const lines: string[] = [`[${id}] ${aop.ELEMENT_NAMES[id]} (${item.status === 'sourced' ? 'có nguồn' : item.status === 'owner' ? 'anh/chị nói' : 'suy ra từ các yếu tố khác'}; phạm vi: ${scaleOf(id) === 'company' ? 'công ty' : id.startsWith('A') ? 'cả nước' : 'ngành hay đối thủ'})`];
    const summary = clip(item.summary, 900);
    lines.push(`  Tóm tắt: ${summary}`);
    const figures = latestFigures(item);
    for (const f of item.figures ?? []) if (!figures.includes(f) && (f.value !== undefined || f.low !== undefined)) stale.push(figureText(f));
    for (const f of figures) lines.push(`  Số: ${figureText(f)}`);
    for (const e of (item.entries ?? []).slice(0, 8)) {
      if (e.kind === 'competitor') {
        rivals.push(e.name);
        lines.push(`  Đối thủ: ${e.name}${e.revenue ? `; doanh thu ${e.revenue}` : ''}${e.share ? `; thị phần ${e.share}` : ''}${e.difference ? `; ${clip(e.difference, 160)}` : ''}`);
      } else if (e.kind === 'risk') lines.push(`  Rủi ro: ${e.title}: ${clip(e.why, 200)}`);
      else if (e.kind === 'regulation') lines.push(`  Văn bản: ${e.number} (${e.year}): ${clip(e.effect, 160)}`);
      else if (e.kind === 'segment') lines.push(`  Mảng: ${e.name}${e.revenue ? `; ${e.revenue}` : ''}${e.share ? `; ${e.share}` : ''}`);
    }
    for (const k of item.kindsConsidered ?? []) {
      lines.push(`  Hướng ${aop.DIRECTION_KIND_LABELS[k.directionKind]}: ${k.kept ? 'giữ' : k.awaiting ? 'chờ số từ anh/chị' : 'bỏ'}: ${clip(k.line, 360)}${k.awaiting ? ` (câu hỏi: ${k.awaiting.question})` : ''}`);
    }
    const sources = (item.sources ?? []).slice(0, 3);
    if (!sources.length) citations.push({ kind: 'dossier', elementId: id, title: aop.ELEMENT_NAMES[id] });
    for (const s of sources) {
      lines.push(`  Nguồn: ${clip(s.title, 100)} | ${s.url}${s.publishedAt ? ` | ${s.publishedAt}` : ''}`);
      citations.push({ kind: 'dossier', elementId: id, title: s.title, url: s.url, ...(s.publishedAt ? { publishedAt: s.publishedAt } : {}) });
    }
    const body = lines.join('\n');
    // Nhãn nói "cả nước/toàn ngành" thì số đó là số thị trường dù nằm ở yếu tố của công ty (`own_scale`).
    const own = scaleOf(id) === 'company';
    const plain = [summary, ...(item.entries ?? []).map((e) => (e.kind === 'competitor' ? `${e.revenue ?? ''} ${e.share ?? ''}` : ''))];
    for (const f of figures) (own && !MARKET_LABEL.test(f.label) ? company : market).push(figureText(f));
    (own ? company : market).push(...plain, ...(item.kindsConsidered ?? []).map((k) => k.line));
    return body;
  });
  return { text: blocks.join('\n\n'), company, market, stale, rivals, citations };
}

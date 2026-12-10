import { aop, foldVietnamese } from 'librechat-data-provider';
import { figureText, latestFigures } from './dossier';
import { viNumber } from '../research/tidy';

const fold = (text: string): string => foldVietnamese(text).toLowerCase();

/** Câu hỏi về đối thủ, giá hay thị trường: cần đặt số của họ cạnh số của chính công ty. */
const TOPIC = /\b(doi thu|canh tranh|thi phan|ai dang dan|gia|bang gia|thi truong|chiet khau|san pham cua)\b/;
const GENERIC = new Set(['nhua', 'cong', 'ty', 'cua', 'gia', 'thi', 'truong', 'cac', 'nhung', 'nhu', 'the', 'nao', 'dang', 'gan', 'day', 'hien', 'moi', 'nhat', 'cho', 'toi', 'minh', 'khong', 'co', 'va', 'la', 'bao', 'nhieu', 'tap', 'doan', 'viet', 'nam']);

export interface Compare {
  /** Các dòng của khối SO SÁNH trong lời nhắc: số của đối thủ và của chính công ty. */
  lines: string[];
  /** Chữ số của chính công ty (làm căn cứ chung) và của đối thủ (số của họ, không phải của công ty). */
  own: string[];
  market: string[];
  /** Phép so do code làm: tỷ số khi hai số cùng kỳ, cùng phạm vi hợp nhất. */
  computed: aop.AiChatComputed[];
  /** Số của công ty mà hồ sơ chưa có để đặt cạnh: hỏi đúng số đó. */
  asks: aop.AiChatAsk[];
}

const words = (text: string): string[] => fold(text).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !GENERIC.has(w));

const itemOf = (items: readonly aop.DossierItem[], id: aop.ElementId): aop.DossierItem | undefined => items.find((i) => i.elementId === id && i.status !== 'missing');

const money = (f: aop.DossierFigure): boolean => f.value !== undefined && f.unit === 'tỷ đồng';

/**
 * Với câu hỏi về đối thủ, giá hay thị trường: số của đối thủ (B10) cạnh doanh thu và lợi nhuận của chính công ty (C6),
 * cùng một phép so khi hai số cùng kỳ. Không có số của công ty để so thì không so và hỏi đúng số đó.
 */
export function compareFor(question: string, items: readonly aop.DossierItem[], open: readonly aop.OpenQuestion[]): Compare | undefined {
  const q = fold(question);
  const b10 = itemOf(items, 'B10');
  const qWords = new Set(words(question));
  const rivalFigs = b10 ? latestFigures(b10, 12).filter((f) => /doanh thu|thi phan|loi nhuan/.test(fold(f.label))) : [];
  const named = rivalFigs.filter((f) => words(f.label).some((w) => qWords.has(w)));
  const entries = (b10?.entries ?? []).filter((e): e is aop.CompetitorEntry => e.kind === 'competitor');
  const namedEntries = entries.filter((e) => words(e.name).some((w) => qWords.has(w)));
  if (!TOPIC.test(q) && !named.length && !namedEntries.length) return undefined;

  const rival = named.length || namedEntries.length ? named : rivalFigs.slice(0, 2);
  const rivalEntries = named.length || namedEntries.length ? namedEntries : entries.slice(0, 2);
  const c6 = itemOf(items, 'C6');
  const own = c6 ? latestFigures(c6, 30).filter((f) => f.value !== undefined && /doanh thu|lai sau thue|loi nhuan/.test(fold(f.label))) : [];

  const out: Compare = { lines: [], own: [], market: [], computed: [], asks: [] };
  for (const f of rival) {
    const text = figureText(f);
    out.lines.push(`Đối thủ: ${text} (B10)`);
    out.market.push(text);
  }
  for (const e of rivalEntries) {
    const text = `${e.name}${e.revenue ? `; doanh thu ${e.revenue}` : ''}${e.share ? `; thị phần ${e.share}` : ''}`;
    if (e.revenue || e.share) {
      out.lines.push(`Đối thủ: ${text} (B10)`);
      out.market.push(`${e.revenue ?? ''} ${e.share ?? ''}`);
    }
  }
  if (!out.market.length) return undefined;
  for (const f of own) {
    const text = figureText(f);
    out.lines.push(`Của chính công ty: ${text} (C6)`);
    out.own.push(text);
  }

  const ownRevenue = own.find((f) => /doanh thu/.test(fold(f.label)) && money(f));
  const rivalRevenue = rival.find((f) => /doanh thu/.test(fold(f.label)) && money(f));
  if (ownRevenue && rivalRevenue) {
    if (ownRevenue.period === rivalRevenue.period && (ownRevenue.consolidated ?? null) === (rivalRevenue.consolidated ?? null) && (ownRevenue.value as number) > 0) {
      const text = `doanh thu đối thủ gấp ${viNumber((rivalRevenue.value as number) / (ownRevenue.value as number))} lần doanh thu của công ty (cùng kỳ ${ownRevenue.period})`;
      out.computed.push({ label: 'So doanh thu', text });
      out.own.push(text);
    } else {
      const text = `kỳ của hai số doanh thu khác nhau (đối thủ ${rivalRevenue.period}, công ty ${ownRevenue.period}) nên chưa so thẳng`;
      out.computed.push({ label: 'So doanh thu', text });
      out.own.push(text);
    }
  }
  if (!ownRevenue) {
    const asked = open.find((o) => o.elementId === 'C6');
    out.asks.push(asked ? { question: asked.question, ...(asked.unit ? { unit: asked.unit } : {}) } : { question: 'Doanh thu năm vừa rồi của công ty khoảng bao nhiêu (tỷ đồng)?', unit: 'tỷ đồng' });
    out.lines.push('Của chính công ty: hồ sơ chưa có doanh thu để so; cần hỏi anh/chị.');
  }
  return out.lines.length ? out : undefined;
}

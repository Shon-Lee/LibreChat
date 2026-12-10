import { aop, foldVietnamese } from 'librechat-data-provider';
import { datesIn, periodRank } from './period';

type Item = aop.DossierItem;

const fold = (text: string): string => foldVietnamese(text).toLowerCase();

/** Thước đo đếm được: lệch bất kỳ giữa hai yếu tố cùng kỳ là trượt (`consistent`). */
const MEASURES: ReadonlyArray<{ key: string; name: string; word: RegExp }> = [
  { key: 'stores', name: 'số cửa hàng', word: /(cua hang|diem ban|diem (?:tai|tren|phan phoi|giao dich|ban))/ },
  { key: 'people', name: 'số người', word: /(nhan vien|nguoi lao dong|lao dong)/ },
  { key: 'plants', name: 'số nhà máy', word: /(nha may)/ },
];

export interface Mention {
  id: string;
  measure: string;
  value: number;
  /** `periodRank` của kỳ số này nói tới; 0 khi không rõ. */
  rank: number;
}

export interface Conflict {
  measure: string;
  rank: number;
  a: Mention;
  b: Mention;
}

const COUNT = /(\d{1,3}(?:[.,]\d{3})+|\d+)\s+((?:cửa hàng|điểm bán|điểm (?:tại|trên|phân phối|giao dịch|bán)|nhân viên|người lao động|lao động|nhà máy))/giu;

/** Mọi số đếm một item nêu: số trong `figures` theo nhãn và đơn vị, và số trong lời ("403 điểm tại 31 tỉnh") theo mốc ngày trong cùng câu. */
export function mentions(item: Item): Mention[] {
  const out: Mention[] = [];
  for (const f of item.figures ?? []) {
    if (f.value === undefined) continue;
    const label = fold(`${f.label} ${f.unit}`);
    const m = MEASURES.find((x) => x.word.test(label) && !/%|ty le|muc tang|tang truong|binh quan/.test(label));
    if (m && Number.isInteger(f.value)) out.push({ id: item.elementId, measure: m.key, value: f.value, rank: periodRank(f.period) });
  }
  for (const sentence of item.summary.split(/(?<=[.!?])\s+/)) {
    const when = datesIn(sentence);
    const rank = when.length ? Math.max(...when) : 0;
    for (const hit of sentence.matchAll(COUNT)) {
      const m = MEASURES.find((x) => x.word.test(fold(hit[2])));
      const value = Number(hit[1].replace(/[.,]/g, ''));
      if (m && value > 0) out.push({ id: item.elementId, measure: m.key, value, rank });
    }
  }
  return out;
}

/** Hai yếu tố nêu cùng một số đếm ở cùng kỳ mà khác nhau, trừ khi có dòng nào đã nêu cả hai số để giải thích. */
export function conflicts(items: readonly Item[]): Conflict[] {
  const all = items.flatMap((i) => mentions(i));
  const out: Conflict[] = [];
  for (let x = 0; x < all.length; x++) {
    for (let y = x + 1; y < all.length; y++) {
      const a = all[x];
      const b = all[y];
      if (a.id === b.id || a.measure !== b.measure || a.rank === 0 || a.rank !== b.rank || a.value === b.value) continue;
      const explained = items.some((i) => {
        const text = `${i.summary} ${(i.figures ?? []).map((f) => f.value).join(' ')}`;
        const digits = text.replace(/[.,]/g, '');
        return digits.includes(String(a.value)) && digits.includes(String(b.value)) && (mentions(i).length > 0 ? mentions(i).some((m) => m.value === a.value) && mentions(i).some((m) => m.value === b.value) : false);
      });
      if (!explained && !out.some((c) => c.measure === a.measure && c.rank === a.rank && c.a.id === a.id && c.b.id === b.id)) out.push({ measure: a.measure, rank: a.rank, a, b });
    }
  }
  return out;
}

const nameOf = (key: string): string => MEASURES.find((m) => m.key === key)?.name ?? key;
const month = (rank: number): string => `${String(rank % 100).padStart(2, '0')}/${Math.floor(rank / 100)}`;

export const CONSISTENT_NOTE = (c: Conflict, self: string): string => {
  const other = self === c.a.id ? c.b : c.a;
  const mine = self === c.a.id ? c.a : c.b;
  return `Lệch số liệu: ${nameOf(c.measure)} ở ${mine.id} là ${mine.value} còn ở ${other.id} là ${other.value} cùng kỳ ${month(c.rank)}; chưa rõ số nào đúng.`;
};

/** Mỗi yếu tố dính vào một chỗ lệch được ghi một câu nói rõ hai số và hai yếu tố; trả các dòng đã đổi. */
export function consistentItems(items: readonly Item[]): { items: Item[]; conflicts: Conflict[] } {
  const found = conflicts(items);
  const out: Item[] = [];
  for (const item of items) {
    const notes = found.filter((c) => c.a.id === item.elementId || c.b.id === item.elementId).map((c) => CONSISTENT_NOTE(c, item.elementId)).filter((n) => !item.summary.includes(n));
    if (notes.length) out.push({ ...item, summary: `${item.summary} ${notes.join(' ')}`.slice(0, 1200) });
  }
  return { items: out, conflicts: found };
}

const ROMAN = ['', 'I', 'II', 'III', 'IV'] as const;
const QUARTER_WORDS: Readonly<Record<string, number>> = { i: 1, ii: 2, iii: 3, iv: 4 };

/** Kỳ của một số: 'Q3/2026', '09/2026', '28/10/2026', '2025' thành một số để so cũ mới (năm x 100 + tháng); không đọc được thì 0. */
export function periodRank(period: string): number {
  const text = period.trim();
  const q = /^Q([1-4])\/(\d{4})$/i.exec(text);
  if (q) return Number(q[2]) * 100 + Number(q[1]) * 3;
  const day = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (day) return Number(day[3]) * 100 + Number(day[2]);
  const m = /^(\d{1,2})\/(\d{4})$/.exec(text);
  if (m) return Number(m[2]) * 100 + Number(m[1]);
  const y = /^(\d{4})$/.exec(text);
  return y ? Number(y[1]) * 100 + 12 : 0;
}

/** Kỳ nói bằng lời: 'Q3/2026' thành "quý III/2026", '09/2026' thành "tháng 9/2026", '2025' thành "năm 2025". */
export function periodWords(period: string): string {
  const q = /^Q([1-4])\/(\d{4})$/i.exec(period.trim());
  if (q) return `quý ${ROMAN[Number(q[1])]}/${q[2]}`;
  const m = /^(\d{1,2})\/(\d{4})$/.exec(period.trim());
  if (m) return `tháng ${Number(m[1])}/${m[2]}`;
  return /^\d{4}$/.test(period.trim()) ? `năm ${period.trim()}` : period.trim();
}

/** Các mốc thời gian một đoạn chữ nêu ("30/09/2026", "tháng 10/2026", "quý III/2026", "Q3/2026"), mỗi mốc là `periodRank` của nó. */
export function datesIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/(\d{1,2})\/(\d{1,2})\/(\d{4})/g)) out.push(Number(m[3]) * 100 + Number(m[2]));
  for (const m of text.matchAll(/(?<![\d/])(?:tháng\s+)?(\d{1,2})\/(\d{4})/gi)) if (Number(m[1]) >= 1 && Number(m[1]) <= 12) out.push(Number(m[2]) * 100 + Number(m[1]));
  for (const m of text.matchAll(/quý\s+(I{1,3}|IV|[1-4])\/(\d{4})/gi)) {
    const q = QUARTER_WORDS[m[1].toLowerCase()] ?? Number(m[1]);
    out.push(Number(m[2]) * 100 + q * 3);
  }
  for (const m of text.matchAll(/Q([1-4])\/(\d{4})/g)) out.push(Number(m[2]) * 100 + Number(m[1]) * 3);
  return out;
}

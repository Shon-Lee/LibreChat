import { aop, foldVietnamese } from 'librechat-data-provider';
import { datesIn, periodRank, periodWords } from './period';
import { viNumber } from './tidy';

const fold = (text: string): string => foldVietnamese(text).toLowerCase();
const RESTRICTED = /hạn chế|phong tỏa|ký quỹ|ký cược|cầm cố|thế chấp/i;
/** Khoản chi tiền đã được quyết sau ngày chốt số dư: cổ tức, mua lại cổ phiếu, hoàn trả, bồi thường, khoản chi đã duyệt. */
const PAYOUT = /co tuc|mua lai co phieu|co phieu quy|da duyet chi|da quyet chi|hoan tra|boi thuong/;
const PAYOUT_SENTENCE = /co tuc|mua lai co phieu|co phieu quy/;
/** Câu phủ định ("không chia cổ tức tiền mặt"): không có khoản chi nào để trừ. */
const NO_PAYOUT = /(khong|chua|huy|dung) (chia|chi|tra|mua lai|tam ung)/;
const SHORT_DEBT = /^(tong |du no )*(no )?vay( va no thue tai chinh)? ngan han/;
const RATE_LABEL = /vay|lai suat|tin chap|the chap/;
const FROM: readonly aop.ElementId[] = ['E7', 'E1', 'C6', 'C12'];

export interface Ceiling {
  total: number;
  /** Chữ nêu số và cách ra số, ví dụ "1.616,7 tỷ đồng (E1: tiền 713,16 + tiền gửi có kỳ hạn 1.435,65 - cổ tức đã duyệt 532,1 (E7, 10/2026), Q3/2026)". */
  text: string;
  /** Câu nói phần chưa trừ: khoản bị hạn chế ở kỳ cũ, khoản chi đã duyệt mà chưa có số tiền. */
  restricted: string;
  /** Vay ngắn hạn đặt cạnh trần: tổng, đến hạn trong 12 tháng, lãi suất cao nhất; rỗng khi hồ sơ chưa có số. */
  debt: string;
}

const itemOf = (items: readonly aop.DossierItem[], id: aop.ElementId): aop.DossierItem | undefined => items.find((i) => i.elementId === id);
const usable = (i: aop.DossierItem | undefined): i is aop.DossierItem => !!i && i.status !== 'missing';
const money = (f: aop.DossierFigure, unit: string): boolean => f.value !== undefined && f.unit === unit;

/** Các khoản chi bằng tiền đã được duyệt sau ngày chốt số dư (kỳ của số là kỳ sau ngày đó), mỗi khoản một lần, kèm mục chứa nó. */
function payoutsAfter(items: readonly aop.DossierItem[], latest: number, unit: string): { id: aop.ElementId; fig: aop.DossierFigure }[] {
  const out: { id: aop.ElementId; fig: aop.DossierFigure }[] = [];
  for (const id of FROM) {
    const item = itemOf(items, id);
    if (!usable(item)) continue;
    for (const fig of item.figures ?? []) {
      if (!money(fig, unit) || !PAYOUT.test(fold(fig.label)) || periodRank(fig.period) <= latest) continue;
      if (out.some((x) => Math.abs((x.fig.value as number) - (fig.value as number)) < 0.05)) continue;
      out.push({ id, fig });
    }
  }
  return out;
}

/** Cổ tức hay mua lại cổ phiếu đã duyệt sau ngày chốt mà hồ sơ chỉ nói bằng chữ, chưa có số tiền: ghi lại để trần không im lặng bỏ qua khoản đó. */
function payoutWithoutFigure(items: readonly aop.DossierItem[], latest: number): { id: aop.ElementId; when: number } | undefined {
  for (const id of ['E7', 'E1', 'C12'] as const) {
    const item = itemOf(items, id);
    if (!usable(item)) continue;
    for (const sentence of item.summary.split(/(?<=[.;])\s+/)) {
      if (!PAYOUT_SENTENCE.test(fold(sentence)) || NO_PAYOUT.test(fold(sentence))) continue;
      const when = Math.max(0, ...datesIn(sentence));
      if (when > latest) return { id, when };
    }
  }
  return undefined;
}

const dateWords = (rank: number): string => `${String(rank % 100).padStart(2, '0')}/${Math.floor(rank / 100)}`;

/** Vay ngắn hạn: số tổng của kỳ mới nhất (khoản lớn nhất trong các số vay ngắn hạn cùng kỳ) và lãi suất cao nhất đã nêu. */
function shortDebt(items: readonly aop.DossierItem[], unit: string): string {
  const pool = FROM.flatMap((id) => (usable(itemOf(items, id)) ? (itemOf(items, id)?.figures ?? []).map((fig) => ({ id, fig })) : []));
  const debts = pool.filter(({ fig }) => money(fig, unit) && SHORT_DEBT.test(fold(fig.label)));
  if (debts.length === 0) return '';
  const latest = Math.max(...debts.map(({ fig }) => periodRank(fig.period)));
  const total = debts.filter(({ fig }) => periodRank(fig.period) === latest).sort((a, b) => (b.fig.value as number) - (a.fig.value as number))[0];
  const rates = pool.filter(({ fig }) => fig.value !== undefined && /%/.test(fig.unit) && RATE_LABEL.test(fold(fig.label)) && periodRank(fig.period) >= latest);
  const top = rates.sort((a, b) => (b.fig.value as number) - (a.fig.value as number))[0];
  const rate = top ? `, lãi suất cao nhất ${viNumber(top.fig.value as number)}%/năm (${top.id}: ${top.fig.label.slice(0, 70).trim()})` : '';
  return `vay ngắn hạn ${viNumber(total.fig.value as number)} ${unit} (${total.id}, ${total.fig.period})${rate}`;
}

/**
 * Trần tiền dùng được do code tính (`after_period`): tiền cộng tiền gửi có kỳ hạn của kỳ mới nhất ở E1 (hay C6), ghép theo `key`,
 * trừ khoản bị hạn chế cùng kỳ và các khoản chi bằng tiền đã duyệt sau ngày chốt số dư; mỗi khoản trừ ghi mục và kỳ của nó.
 * Số bị hạn chế ở kỳ cũ hơn, hay khoản chi đã duyệt mà chưa có số tiền, được nói bằng lời là chưa trừ. Vay ngắn hạn đứng cạnh trần.
 */
export function e1Ceiling(items: readonly aop.DossierItem[]): Ceiling | undefined {
  const hasKeyed = (id: aop.ElementId): boolean => (itemOf(items, id)?.figures ?? []).some((f) => f.value !== undefined && (f.key === 'cash' || f.key === 'term_deposits'));
  // E1 chưa có tiền thì lấy hai số tiền có khóa trong C6 (cùng báo cáo tài chính hợp nhất): đã đọc ở một mục thì mục kia không bỏ trống.
  const from: aop.ElementId = !hasKeyed('E1') && hasKeyed('C6') ? 'C6' : 'E1';
  const figures = (itemOf(items, from)?.figures ?? []).filter((f) => f.value !== undefined);
  const keyed = figures.filter((f) => f.key === 'cash' || f.key === 'term_deposits');
  if (keyed.length === 0) {
    const pick = figures.find((f) => /dùng được/i.test(f.label)) ?? figures.find((f) => /tỷ/.test(f.unit)) ?? figures[0];
    return pick ? { total: pick.value as number, text: `${viNumber(pick.value as number)} ${pick.unit} (${from}, ${pick.period})`, restricted: '', debt: '' } : undefined;
  }
  const latest = Math.max(...keyed.map((f) => periodRank(f.period)));
  const at = (key: 'cash' | 'term_deposits') => keyed.find((f) => f.key === key && periodRank(f.period) === latest);
  const cash = at('cash');
  const deposits = at('term_deposits');
  const parts = [cash, deposits].filter((f): f is aop.DossierFigure => !!f);
  const unit = parts[0].unit;
  if (parts.some((f) => f.unit !== unit)) return undefined;
  const period = parts[0].period;
  const restricted = [...(itemOf(items, 'E1')?.figures ?? []), ...(itemOf(items, 'C6')?.figures ?? [])].filter((f) => f.value !== undefined && RESTRICTED.test(f.label) && f.unit === unit);
  const sameRank = restricted.filter((f) => periodRank(f.period) === latest);
  const older = restricted.filter((f) => periodRank(f.period) < latest).sort((x, y) => periodRank(y.period) - periodRank(x.period))[0];
  const minus = sameRank.reduce((sum, f) => sum + (f.value as number), 0);
  const gross = parts.reduce((sum, f) => sum + (f.value as number), 0);
  const paid = payoutsAfter(items, latest, unit);
  const paidSum = paid.reduce((sum, p) => sum + (p.fig.value as number), 0);
  const total = gross - minus - paidSum;
  const how = [cash && `tiền ${viNumber(cash.value as number)}`, deposits && `tiền gửi có kỳ hạn ${viNumber(deposits.value as number)}`].filter(Boolean).join(' + ');
  const subRestricted = sameRank.length ? ` - khoản bị hạn chế ${viNumber(minus)}` : '';
  const subPaid = paid
    .map(({ id, fig }) => {
      const word = /co tuc/.test(fold(fig.label)) ? 'cổ tức' : /mua lai|co phieu quy/.test(fold(fig.label)) ? 'mua lại cổ phiếu' : 'khoản chi';
      return ` - ${word} đã duyệt ${viNumber(fig.value as number)} (${id}, ${fig.period})`;
    })
    .join('');
  const pending = paid.length === 0 ? payoutWithoutFigure(items, latest) : undefined;
  const notes = [
    sameRank.length ? '' : older ? `chưa trừ khoản bị hạn chế (${older.period}: ${viNumber(older.value as number)} ${older.unit})` : '',
    pending ? `chưa trừ khoản chi đã duyệt ${dateWords(pending.when)} (${pending.id}: chưa có số tiền)` : '',
  ].filter(Boolean);
  return { total, text: `${viNumber(total)} ${unit} (${from}: ${how}${subRestricted}${subPaid}, ${period})`, restricted: notes.join('; '), debt: shortDebt(items, unit) };
}

/**
 * Dòng E1 do code dựng khi E1 chưa có số tiền mà C6 (báo cáo tài chính hợp nhất) đã có tiền và tiền gửi có kỳ hạn theo khóa: một số liệu đã đọc ở
 * một mục thì mục kia không để "chưa tìm được nguồn". Chỉ kỳ mới nhất, nguồn là nguồn của C6; không có nguồn ở C6 thì không dựng.
 */
export function liquidityItem(items: readonly aop.DossierItem[]): aop.DossierItem | undefined {
  const keyedOf = (i: aop.DossierItem | undefined): aop.DossierFigure[] => (i?.figures ?? []).filter((f) => f.value !== undefined && (f.key === 'cash' || f.key === 'term_deposits'));
  if (keyedOf(itemOf(items, 'E1')).length > 0) return undefined;
  const c6 = itemOf(items, 'C6');
  const keyed = keyedOf(c6);
  if (!c6 || c6.status === 'missing' || !c6.sources?.length || keyed.length === 0) return undefined;
  const latest = Math.max(...keyed.map((f) => periodRank(f.period)));
  const figures = keyed.filter((f) => periodRank(f.period) === latest);
  const unit = figures[0].unit;
  if (figures.some((f) => f.unit !== unit)) return undefined;
  const cash = figures.find((f) => f.key === 'cash');
  const deposits = figures.find((f) => f.key === 'term_deposits');
  const total = figures.reduce((sum, f) => sum + (f.value as number), 0);
  const parts = [cash && `tiền ${viNumber(cash.value as number)}`, deposits && `tiền gửi có kỳ hạn ${viNumber(deposits.value as number)}`].filter(Boolean);
  const how = parts.length > 1 ? `${parts.join(' + ')} = ${viNumber(total)} ${unit}` : `${parts[0]} ${unit}`;
  return {
    elementId: 'E1',
    status: 'sourced',
    summary: `Theo báo cáo hợp nhất ${periodWords(figures[0].period)}: ${how}.`,
    figures: figures.map((f) => ({ ...f })),
    sources: c6.sources.map((s) => ({ ...s })),
    ...(c6.asOf ? { asOf: c6.asOf } : {}),
  };
}

const CEILING_MARK = 'Trần tiền dùng được';

/**
 * Câu trần tiền do code viết thêm vào E1 khi có khoản trừ, khoản chưa trừ hay vay ngắn hạn cần đặt cạnh: người đọc E1 thấy cùng con số mà các dòng kiểm của F4 dùng.
 * Trả lại E1 đã thêm câu; không có gì để thêm hay đã có câu thì undefined.
 */
export function ceilingItem(items: readonly aop.DossierItem[]): aop.DossierItem | undefined {
  const e1 = itemOf(items, 'E1');
  const ceiling = e1Ceiling(items);
  if (!usable(e1) || !ceiling || e1.summary.includes(CEILING_MARK)) return undefined;
  if (!ceiling.restricted && !ceiling.debt && !/ - /.test(ceiling.text)) return undefined;
  const sentence = `${CEILING_MARK}: ${ceiling.text}${ceiling.restricted ? `; ${ceiling.restricted}` : ''}${ceiling.debt ? `; ${ceiling.debt}` : ''}.`;
  return { ...e1, summary: `${e1.summary} ${sentence}`.slice(0, 1200) };
}

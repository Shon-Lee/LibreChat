import { aop, foldVietnamese } from 'librechat-data-provider';
import type { NormalizedSection, RejectRule } from './normalize';
import type { Ceiling } from './cash';
import { tidyNumbers, viApprox, viNumber, viTidy } from './tidy';
import { e1Ceiling, liquidityItem, ceilingItem } from './cash';
import { numberTokens, numbersGrounded } from './normalize';
import { revenueScope } from './scope';
import { periodRank } from './period';

export { e1Ceiling, liquidityItem, ceilingItem };
export type { Ceiling };

export const MIN_RULES = 5;
export const MAX_RULES = 10;
export const MAX_DIRECTIONS = 3;
export const WATCH_NOTE =
  'Mức lệch chịu được do anh/chị chọn; chưa đặt mức thì chưa có điểm xem lại nào được kích hoạt.';

const MISSING_G7 = 'Chưa soạn được điểm xem lại có căn cứ từ số liệu đã tìm.';

/** Số dòng đánh số "1." hay "2)" ở đầu dòng (hoặc viết nối tiếp "1. Luật một. 2. Luật hai.") của một danh sách. */
export function numberedRules(text: string): string[] {
  const byLine = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^\d{1,2}\s*[.)]\s*\S/.test(l));
  if (byLine.length >= MIN_RULES) return byLine;
  const byInline = text
    .split(/(?:^|\r?\n|\s+)(?=\d{1,2}\s*[.)]\s+\p{Lu})/u)
    .map((l) => l.trim())
    .filter((l) => /^\d{1,2}\s*[.)]\s*\S/.test(l));
  return byInline.length > byLine.length ? byInline : byLine;
}

function replaceItem(
  result: NormalizedSection,
  id: aop.ElementId,
  next: aop.DossierItem | null,
  rule?: RejectRule,
): void {
  if (rule) result.rejected.push({ elementId: id, rule });
  const at = result.items.findIndex((i) => i.elementId === id);
  if (at < 0) return;
  if (next) {
    result.items[at] = next;
    return;
  }
  // Mục này chưa đọc được: bỏ khỏi kết quả để hồ sơ ghi "chưa đọc được, thử lại" thay vì một dòng thiếu căn cứ.
  result.items.splice(at, 1);
  result.invalid.push(id);
  result.stats.downgraded += 1;
}

/**
 * G5 phải có 5 đến 10 luật kiểm được. Nhiều hơn 10 thì lấy 10 luật đầu; ít hơn 5 thì mục chưa đọc được (thử lại),
 * không đặt luật cho đủ số.
 */
function groundRules(result: NormalizedSection): void {
  const item = result.items.find((i) => i.elementId === 'G5');
  if (!item || item.status === 'missing') return;
  const rules = numberedRules(item.summary);
  if (rules.length < MIN_RULES) {
    replaceItem(result, 'G5', null, 'too_few_rules');
    return;
  }
  if (rules.length <= MAX_RULES) return;
  const head = item.summary.split(/\r?\n/).filter((l) => !/^\s*\d{1,2}\s*[.)]/.test(l) && l.trim());
  const kept = rules.slice(0, MAX_RULES);
  replaceItem(result, 'G5', {
    ...item,
    summary: [...head.slice(0, 1), ...kept].join('\n').slice(0, 1200),
  });
}

/**
 * Một việc làm trong xưởng hay bán hàng (giảm hao hụt, báo giá, giao hàng, tồn kho, lịch sản xuất...) là chiến thuật, không phải hướng đi:
 * nó vào luật của G5. Kiểm trên tên hướng đi, bỏ dấu.
 */
const TACTIC =
  /hao hut|giam hao|bao gia|chiet khau|khuyen mai|giao hang|ton kho|lich san xuat|lich giao|tang ca|cong no|han muc|dat hang|thuong nhan vien|chi phi van chuyen|tiet kiem dien|bao tri/;
export const isTactic = (name: string): boolean => TACTIC.test(foldVietnamese(name).toLowerCase());

/** Năm (1990 đến 2040) đứng một mình không phải số liệu; "2057 tỷ" hay "2030 tấn" có đơn vị theo sau thì vẫn là số. */
const UNIT_AFTER =
  /^\s*(tỷ|ty|triệu|trieu|nghìn|nghin|tấn|tan|người|nguoi|%|đồng|dong|USD|VND|m3|m2|km|ha|kg)/i;
const isYear = (n: string): boolean => /^(199\d|20[0-3]\d|2040)$/.test(n);

/** Một con số trong dòng: chữ số đã bỏ dấu phân cách (để so chữ), giá trị đọc theo cách viết Việt, số chữ số thập phân đã viết. */
interface Num {
  token: string;
  value: number;
  decimals: number;
}

/** "5.509,58" là 5509,58; "2.970" là 2970; "55,1" là 55,1; "24" là 24. Không đọc được thì NaN. */
function viValue(raw: string): number {
  if (raw.includes(',')) {
    const [whole, ...rest] = raw.split(',');
    return rest.length === 1
      ? Number(`${whole.replace(/\./g, '')}.${rest[0]}`)
      : Number(raw.replace(/[.,]/g, ''));
  }
  if (/^\d{1,3}(\.\d{3})+$/.test(raw)) return Number(raw.replace(/\./g, ''));
  return Number(raw);
}

/** Số chữ số thập phân đã viết: "5.509,58" là 2, "2.970" là 0 (dấu chấm ngăn nghìn), "24,5" là 1. */
function decimalsOf(raw: string): number {
  const at = raw.lastIndexOf(',');
  if (at >= 0) return raw.length - at - 1;
  return /^\d{1,3}(\.\d{3})+$/.test(raw) ? 0 : (raw.split('.')[1]?.length ?? 0);
}

/** Các con số trong dòng, trừ năm đứng một mình và số một chữ số. */
function lineNumbers(line: string): Num[] {
  const out: Num[] = [];
  for (const m of line.matchAll(/\d[\d.,]*/g)) {
    const raw = m[0].replace(/[.,]+$/, '');
    const token = raw.replace(/[.,]/g, '');
    const after = line.slice((m.index ?? 0) + raw.length);
    if (token.length < 2 || (isYear(token) && raw === token && !UNIT_AFTER.test(after))) continue;
    const value = viValue(raw);
    if (!Number.isFinite(value)) continue;
    out.push({ token, value, decimals: decimalsOf(raw) });
  }
  return out;
}

/** Các con số trong dòng, trừ năm. */
const figureTokens = (line: string): string[] => lineNumbers(line).map((n) => n.token);

/** Hai số coi là một khi chỉ khác nhau do làm tròn: trong nửa đơn vị của số chữ số đã viết, hoặc, với số từ 1000 trở lên, dưới 0,2%. */
const sameNumber = (n: Num, v: number): boolean =>
  Math.abs(n.value - v) <=
  Math.max(0.5 * 10 ** -n.decimals, Math.abs(v) >= 1000 ? Math.abs(v) * 0.002 : 0);

/** Các con số của một đoạn chữ, giữ cả chữ số lẫn giá trị để so cả khi viết khác cách (5.509,58 và 5509.577971). */
interface Pool {
  tokens: Set<string>;
  values: number[];
}
function poolOf(text: string, values: readonly number[] = []): Pool {
  const nums = lineNumbers(text);
  return { tokens: new Set(numberTokens(text)), values: [...nums.map((n) => n.value), ...values] };
}
const inPool = (n: Num, p: Pool): boolean =>
  p.tokens.has(n.token) || p.values.some((v) => sameNumber(n, v));

/**
 * Số ở tầm công ty: có trong một yếu tố không thuộc nhóm A (kinh tế vĩ mô) nào, tức doanh thu và cơ cấu, thị phần, quy mô thị trường của sản phẩm hay vùng, tiền.
 * Một con số chỉ có ở nhóm A (tổng vốn đầu tư công cả nước, GDP, tín dụng cả nước) nói cả nền kinh tế, không nói công ty giành được bao nhiêu.
 */
function companyScale(items: readonly aop.DossierItem[], ownOnly = false): Pool {
  // Công ty chưa niêm yết: số của riêng công ty, không lấy số của ngành (nhóm B: quy mô thị trường, cả sàn).
  const live = items.filter(
    (i) =>
      i.status !== 'missing' &&
      !i.elementId.startsWith('A') &&
      !(ownOnly && i.elementId.startsWith('B')),
  );
  const text = live
    .map(
      (i) => `${i.summary} ${JSON.stringify(i.figures ?? [])} ${JSON.stringify(i.entries ?? [])}`,
    )
    .join(' ');
  const values = live.flatMap((i) =>
    (i.figures ?? []).flatMap((f) =>
      [f.value, f.low, f.high].filter((x): x is number => typeof x === 'number'),
    ),
  );
  return poolOf(text, values);
}

/** Doanh thu cả công ty (không phải một mảng, một khách, một thị trường) và tiền. */
const TOTAL_REVENUE =
  /^(tong )?doanh thu(?!.*(theo|tung|mang|co cau|khu vuc|san pham|nganh|khach|thi truong|xuat khau|noi dia|tang|giam|bien))/;
const CASH_LABEL = /^(tong )?(tien|thanh khoan)\b/;

/**
 * Các số là tổng của cả công ty: doanh thu cả năm, tiền và tiền gửi, tổng hai khoản tiền cùng kỳ và trần E1.
 * Đứng một mình chúng không phải lợi ích của một hướng đi: hướng nào cũng chạm vào doanh thu và tiền.
 */
function companyTotals(items: readonly aop.DossierItem[]): number[] {
  const out: number[] = [];
  const cashByPeriod = new Map<string, number>();
  for (const i of items) {
    if (i.status === 'missing' || i.elementId.startsWith('A')) continue;
    for (const f of i.figures ?? []) {
      if (f.value === undefined) continue;
      const label = foldVietnamese(f.label).toLowerCase().trim();
      if (TOTAL_REVENUE.test(label)) out.push(f.value);
      else if (f.key === 'cash' || f.key === 'term_deposits' || CASH_LABEL.test(label)) {
        out.push(f.value);
        cashByPeriod.set(f.period, (cashByPeriod.get(f.period) ?? 0) + f.value);
      }
    }
  }
  const ceiling = e1Ceiling(items);
  return [...out, ...cashByPeriod.values(), ...(ceiling ? [ceiling.total] : [])];
}

interface Derived {
  num: Num;
  from: Num[];
}

/** Cách ra số: hiệu, tổng, tích, thương của hai số đã có, hay một phần trăm của một số. Dòng phải viết sẵn phép tính để người đọc kiểm được. */
function derive(n: Num, have: readonly Num[]): Num[] | undefined {
  const hit = (r: number): boolean =>
    Math.abs(n.value - r) <= Math.max(0.5 * 10 ** -n.decimals, Math.abs(r) * 0.01);
  for (const x of have) if (hit(x.value / 100)) return [x];
  for (let a = 0; a < have.length; a++) {
    for (let b = a + 1; b < have.length; b++) {
      const x = have[a].value;
      const y = have[b].value;
      if (
        [
          x - y,
          y - x,
          x + y,
          x * y,
          (x * y) / 100,
          y !== 0 ? x / y : NaN,
          x !== 0 ? y / x : NaN,
        ].some((r) => Number.isFinite(r) && hit(r))
      )
        return [have[a], have[b]];
    }
  }
  return undefined;
}

type StakeVerdict = 'ok' | 'no_stake' | 'macro_stake' | 'total_stake' | 'market_scale';

/**
 * Dòng "vì sao chọn" của một hướng giữ lại phải nói lợi ích bằng số của phần mà hướng đó chạm tới. Mỗi con số trong dòng phải có trong các dòng đã tìm,
 * hoặc là kết quả của một phép tính hai số như vậy (a - b, a x b, một phần trăm của a). Rồi:
 * chỉ có số vĩ mô (nhóm A) thì `macro_stake`; chỉ có tổng doanh thu hay tổng tiền của cả công ty, kể cả số suy ra chỉ từ chúng, thì `total_stake`.
 */
function judgeStake(
  line: string,
  known: Pool,
  scale: Pool,
  totals: readonly number[],
): StakeVerdict {
  const nums = lineNumbers(line);
  if (nums.length === 0) return 'no_stake';
  const grounded = nums.filter((n) => inPool(n, known));
  let have: Num[] = grounded;
  const derived: Derived[] = [];
  let loose = nums.filter((n) => !inPool(n, known));
  // Hai lượt: số suy ra ở lượt một có thể là đầu vào của lượt hai ("giá vốn ... thì 1% của nó là ...").
  for (let pass = 0; pass < 2 && loose.length > 0; pass++) {
    const found = loose.flatMap((n) => {
      const from = derive(n, have);
      return from ? [{ num: n, from }] : [];
    });
    if (found.length === 0) break;
    derived.push(...found);
    have = [...have, ...found.map((d) => d.num)];
    loose = loose.filter((n) => !found.some((d) => d.num === n));
  }
  if (loose.length > 0) return 'no_stake';
  const isTotal = (n: Num): boolean =>
    totals.some((v) => v !== 0 && Math.abs(n.value - v) <= Math.abs(v) * 0.005);
  const ofCompany = (n: Num): boolean => inPool(n, scale);
  const grade = new Set<Num>(grounded.filter((n) => ofCompany(n) && !isTotal(n)));
  for (const d of derived)
    if (!isTotal(d.num) && d.from.some((f) => grade.has(f))) grade.add(d.num);
  if (grade.size > 0) return 'ok';
  return grounded.some(ofCompany) || derived.length > 0 ? 'total_stake' : 'macro_stake';
}

/** Lý do bỏ một loại có thể không có số; nếu có số thì phải có trong các dòng đã tìm. */
const reasonGrounded = (line: string, digest: string): boolean =>
  numbersGrounded(figureTokens(line).join(' '), digest);

const sentencesOf = (line: string): string[] =>
  line
    .split(/(?<=[.;])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);

/** Dòng bỏ loại có con số ngoài hồ sơ: vẫn là một loại đã xét và bỏ; chỉ giữ các câu mà mọi số đều có trong hồ sơ, không còn câu nào thì nói rõ lý do. */
export const REASON_UNGROUNDED =
  'Đã xét nhưng chưa chọn lần này: số mô hình nêu cho loại này chưa có trong hồ sơ nên không ghi lại.';
function scrubReason(line: string, digest: string): string {
  const kept = sentencesOf(line).filter((x) => reasonGrounded(x, digest));
  return kept.length ? kept.join(' ') : REASON_UNGROUNDED;
}

/** Dòng "vì sao chọn" khi có câu mang số ngoài hồ sơ: bỏ các câu đó, giữ phần còn lại để xét lại; không đổi gì thì trả `undefined`. */
function scrubStake(
  line: string,
  known: Pool,
  scale: Pool,
  totals: readonly number[],
): string | undefined {
  const all = sentencesOf(line);
  const kept = all.filter(
    (x) => judgeStake(x, known, scale, totals) !== 'no_stake' || lineNumbers(x).length === 0,
  );
  return kept.length > 0 && kept.length < all.length ? kept.join(' ') : undefined;
}

const SUMMARY_MAX = 1200;

/** Phương án cam kết một khoản lớn (thiết bị, nhà máy mới, kho mới, mua lại): kiểm vốn phải đo cả khoản đó. */
const COMMIT =
  /thiet bi|day chuyen|may moc|nha may moi|xay (them )?(nha may|kho)|mo (them )?(nha may|kho)|kho moi|mua lai|mua (cong ty|nha may|co phan|doanh nghiep)|sap nhap|chi nhanh moi|cua hang moi|dau tu (them )?(nha|day|thiet|kho|von)/;
function committed(o: aop.OptionEntry): boolean {
  if (o.directionKind === 'acquire') return true;
  const text = [
    o.direction,
    o.summary,
    ...o.gains,
    ...o.giveUps,
    ...o.constraintChecks.map((c) => c.note),
  ].join(' ');
  return COMMIT.test(foldVietnamese(text).toLowerCase());
}

/** Các con số trong `note` có trong các dòng đã tìm, mỗi số một lần. */
const groundedFigures = (note: string, digest: string): string[] => [
  ...new Set(figureTokens(note).filter((n) => numbersGrounded(n, digest))),
];

/** Giá của phương án có nguồn khi ghi chú nêu ít nhất hai số có thật: giá phải trả và trần của E1. */
const costSourced = (note: string, digest: string): boolean =>
  groundedFigures(note, digest).length >= 2;

/** Ý của ghi chú mô hình viết mà không có số và không nêu trần: lý do chưa có giá. */
function priceReason(note: string): string {
  const kept = note
    .split(/(?<=\.)\s+/)
    .map((x) => x.trim())
    .filter(
      (x) => x.length > 20 && !/\d/.test(x) && !/trần/i.test(x) && /giá|mua|nợ|vốn|góp/i.test(x),
    );
  return kept.length ? kept.join(' ') : 'Chưa có giá nguồn cho phương án này.';
}

/** Số hiện có của một yếu tố E để ghi vào dòng kiểm: tối đa hai số, mỗi số kèm nhãn, đơn vị và kỳ. Không có số thì rỗng. */
function figureText(items: readonly aop.DossierItem[], id: aop.ElementId): string {
  return (items.find((i) => i.elementId === id)?.figures ?? [])
    .filter((f) => f.value !== undefined || f.low !== undefined)
    .slice(0, 2)
    .map(
      (f) =>
        `${f.label} ${f.value !== undefined ? viNumber(f.value) : `${viNumber(f.low as number)} đến ${viNumber(f.high as number)}`} ${f.unit} (${f.period})`,
    )
    .join('; ');
}

/** Các ràng buộc E1, E2 có số trong hồ sơ: ở đó kiểm tra không được để "chưa rõ". */
function constrainedByFigures(items: readonly aop.DossierItem[]): aop.ElementId[] {
  return (['E1', 'E2'] as const).filter((id) =>
    (items.find((i) => i.elementId === id)?.figures ?? []).some(
      (f) => f.value !== undefined || f.low !== undefined,
    ),
  );
}

/** Cắt ở ranh giới từ, thêm dấu ba chấm; dòng đầy đủ vẫn nằm ở `kindsConsidered`. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2))}…`;
}

const OPTIONS = ['0', 'A', 'B'] as const;
const hasAll = (list: readonly aop.OptionEntry[]): boolean =>
  OPTIONS.every((o) => list.some((x) => x.option === o));

/**
 * Sửa ở code chỗ thiếu phương án mà không cần hỏi lại. Với mỗi loại hướng đi: nếu đã có một hướng đủ 0, A, B thì các mảnh còn lại của loại đó là thừa;
 * nếu chưa có, gộp các mảnh (mô hình viết tên hướng lệch nhau giữa các phương án) dưới tên đầu tiên; còn thiếu đúng phương án 0 thì thêm dòng "giữ nguyên",
 * vì giữ nguyên không có nội dung riêng. Thiếu A hay B thì để nguyên cho lần hỏi lại: đó là việc của mô hình.
 */
function mendOptions(
  groups: ReadonlyMap<string, aop.OptionEntry[]>,
): Map<string, aop.OptionEntry[]> {
  const byKind = new Map<string, [string, aop.OptionEntry[]][]>();
  for (const g of groups)
    byKind.set(g[1][0].directionKind as string, [
      ...(byKind.get(g[1][0].directionKind as string) ?? []),
      g,
    ]);
  const out = new Map<string, aop.OptionEntry[]>();
  for (const parts of byKind.values()) {
    const whole = parts.filter(([, list]) => hasAll(list));
    if (whole.length > 0) {
      for (const [name, list] of whole) out.set(name, list);
      continue;
    }
    const name = parts[0][0];
    const all = parts.flatMap(([, list]) => list);
    const merged = OPTIONS.flatMap((o) => {
      const one = all.find((x) => x.option === o);
      return one ? [{ ...one, direction: name }] : [];
    });
    const second = merged.find((x) => x.option === 'A') ?? merged[0];
    const needsBaseline =
      !merged.some((x) => x.option === '0') &&
      merged.some((x) => x.option === 'A') &&
      merged.some((x) => x.option === 'B');
    const baseline: aop.OptionEntry = {
      kind: 'option',
      direction: name,
      directionKind: second.directionKind,
      basis: second.basis,
      option: '0',
      summary: 'Giữ nguyên như hiện nay, chưa làm gì thêm.',
      gains: [],
      giveUps: [],
      constraintChecks: [],
    };
    out.set(name, needsBaseline ? [baseline, ...merged] : merged);
  }
  return out;
}

type Goal = 'cash' | 'margin' | 'revenue' | 'law' | 'customer';
const GOALS: readonly [RegExp, Goal][] = [
  [/giu tien mat/, 'cash'],
  [/giu bien lai/, 'margin'],
  [/tang doanh thu/, 'revenue'],
  [/dung luat/, 'law'],
  [/khach hai long/, 'customer'],
];

/** Mục tiêu số 1 (D1) nói bằng một trong năm mục tiêu của khung; D1 chưa có hay không đọc ra thì undefined. */
function goalOf(items: readonly aop.DossierItem[]): Goal | undefined {
  const d1 = items.find((i) => i.elementId === 'D1');
  if (!d1 || d1.status === 'missing') return undefined;
  const head = foldVietnamese(d1.summary)
    .toLowerCase()
    .replace(/^goi y:\s*/, '')
    .slice(0, 60);
  return GOALS.find(([re]) => re.test(head))?.[1];
}

const PROFIT_LABEL = /(loi nhuan|lai) (sau thue|rong|truoc thue)|\blnst\b|\blo (sau thue|rong)\b/;
const foldedLabel = (f: aop.DossierFigure): string => foldVietnamese(f.label).toLowerCase().trim();

/**
 * Công ty đang lỗ: kế hoạch (C12) có lợi nhuận âm, hay năm hay quý mới nhất của C6 âm.
 * Số lỗ là một dòng có nguồn trong hồ sơ, không phải nhận định của mô hình.
 */
function lossOf(items: readonly aop.DossierItem[]): aop.DossierFigure | undefined {
  const profit = (id: aop.ElementId): aop.DossierFigure[] =>
    (items.find((i) => i.elementId === id)?.figures ?? []).filter(
      (f) => f.value !== undefined && PROFIT_LABEL.test(foldedLabel(f)),
    );
  const plan = profit('C12').find((f) => (f.value as number) < 0);
  if (plan) return plan;
  const actual = profit('C6');
  const newest = Math.max(0, ...actual.map((f) => periodRank(f.period)));
  return newest > 0
    ? actual.find((f) => periodRank(f.period) === newest && (f.value as number) < 0)
    : undefined;
}

/** Hồ sơ báo công ty đang chịu áp lực tiền: mục tiêu số 1 là giữ tiền mặt, hay công ty đang lỗ. */
const underCashPressure = (items: readonly aop.DossierItem[]): boolean =>
  goalOf(items) === 'cash' || lossOf(items) !== undefined;

/** Phương án vừa trần tiền: E1 kiểm "ok", và nếu là khoản cam kết lớn thì có giá nguồn để so. */
const fitsCeiling = (o: aop.OptionEntry, digest: string): boolean => {
  const e1 = o.constraintChecks.find((c) => c.elementId === 'E1');
  return e1?.verdict === 'ok' && (!committed(o) || costSourced(e1.note, digest));
};

/**
 * Một hướng cần vốn mới mà không có phương án nào chứng minh được vừa trần tiền của E1 (không có trần thì không chứng minh được).
 * "Tinh gọn" và "Xử lý rủi ro lớn nhất" không phải khoản cam kết lớn (đổi điều khoản, giảm tồn kho) thì không cần vốn mới.
 */
const needsCapital = (
  kind: aop.DirectionKind,
  options: readonly aop.OptionEntry[],
  digest: string,
): boolean =>
  !options
    .filter((o) => o.option !== '0')
    .some(
      (o) =>
        fitsCeiling(o, digest) || ((kind === 'streamline' || kind === 'defend') && !committed(o)),
    );

const fold = (text: string): string => foldVietnamese(text).toLowerCase();
const D1_LINK = /muc tieu so (1|mot)/;
/** Câu trong dòng "vì sao chọn" nói hướng này phục vụ mục tiêu số 1 thế nào (có chữ "mục tiêu số 1" và đủ dài để có lý do). */
const d1Sentence = (line: string): string | undefined =>
  line.split(/(?<=[.;!?])\s+/).find((x) => D1_LINK.test(fold(x)) && x.length >= 30);

interface YearFigures {
  year: number;
  revenue: number;
  gross: number;
  unit: string;
}

/** Doanh thu và lãi gộp hợp nhất cả năm mới nhất mà C6 có đủ cả hai. */
function latestYear(items: readonly aop.DossierItem[]): { have?: YearFigures } {
  const figs = (items.find((i) => i.elementId === 'C6')?.figures ?? []).filter(
    (f) => f.value !== undefined && /^\d{4}$/.test(f.period),
  );
  const years = [...new Set(figs.map((f) => Number(f.period)))].sort((a, b) => b - a);
  const pick = (year: number, re: RegExp): aop.DossierFigure | undefined =>
    figs.find((f) => Number(f.period) === year && re.test(foldedLabel(f)));
  const gross = /^(loi nhuan gop|lai gop)/;
  const year = years.find((y) =>
    figs.some(
      (f) =>
        Number(f.period) === y &&
        TOTAL_REVENUE.test(foldedLabel(f)) &&
        revenueScope(f.label) !== 'gross',
    ),
  );
  if (year === undefined) return {};
  // Lãi gộp = doanh thu thuần - giá vốn: chỉ ghép với doanh thu thuần; doanh thu gộp (trước giảm trừ) thì không tính giá vốn.
  const revs = figs.filter(
    (f) =>
      Number(f.period) === year &&
      TOTAL_REVENUE.test(foldedLabel(f)) &&
      revenueScope(f.label) !== 'gross',
  );
  const rev = revs.find((f) => revenueScope(f.label) === 'net') ?? revs[0];
  const gp = pick(year, gross);
  return rev && gp && rev.unit === gp.unit
    ? { have: { year, revenue: rev.value as number, gross: gp.value as number, unit: rev.unit } }
    : {};
}

/** Số ngày tồn kho bình quân (C8): từ số có khóa hay từ câu "… ngày giá vốn". */
function inventoryDays(items: readonly aop.DossierItem[]): number | undefined {
  const c8 = items.find((i) => i.elementId === 'C8');
  if (!c8 || c8.status === 'missing') return undefined;
  const fig = (c8.figures ?? []).find(
    (f) => f.value !== undefined && /ton kho/.test(foldedLabel(f)) && /ngay/.test(fold(f.unit)),
  );
  if (fig) return fig.value;
  const m = /(\d[\d.,]*)\s*ngày\s+(giá vốn|hàng bán)/i.exec(c8.summary);
  const n = m ? viValue(m[1]) : NaN;
  if (Number.isFinite(n) && n > 0) return n;
  // "số ngày tồn kho tăng từ 140,4 ngày năm 2024 lên 192,9 ngày năm 2025": trong mệnh đề nói về tồn kho, lấy số của năm mới nhất.
  const clause = c8.summary.split(/[;.](?=\s)/).find((x) => /tồn kho/i.test(x)) ?? '';
  const byYear = [
    ...clause.matchAll(/(\d[\d.,]*)\s*ngày\s+(?:tồn kho\s+)?(?:của năm|năm|cuối năm)\s+(\d{4})/gi),
  ]
    .map((x) => ({ days: viValue(x[1]), year: Number(x[2]) }))
    .filter((x) => Number.isFinite(x.days) && x.days > 0)
    .sort((a, b) => b.year - a.year)[0];
  return byYear?.days;
}

/**
 * Phép tính của "Tinh gọn" do code viết, không để mô hình viết số: giá vốn = doanh thu - lãi gộp của năm đầy đủ mới nhất ở C6.
 * Khi công ty chịu áp lực tiền thì thêm phần tiền nằm trong hàng tồn kho (giá vốn x số ngày tồn kho / 365), vì giảm giá vốn thôi chưa đưa tiền về.
 */
function streamlineStake(items: readonly aop.DossierItem[], pressure: boolean): string | undefined {
  const { have } = latestYear(items);
  if (!have) return undefined;
  const cogs = have.revenue - have.gross;
  if (!(cogs > 0)) return undefined;
  const base = `Giá vốn ${have.year} = ${viTidy(have.revenue)} − ${viTidy(have.gross)} ≈ ${viApprox(cogs)} ${have.unit} (C6, hợp nhất); mỗi 1% giảm được ≈ ${viApprox(cogs / 100)} ${have.unit}.`;
  const days = pressure ? inventoryDays(items) : undefined;
  if (!days) return base;
  return `${base} Hàng tồn kho bình quân ${viTidy(days)} ngày giá vốn, tức khoảng ${viApprox((cogs * days) / 365)} ${have.unit} tiền nằm trong hàng; mỗi 10 ngày giảm được ≈ ${viApprox((cogs * 10) / 365)} ${have.unit} tiền mặt.`;
}

/** Số ở C8 (ngày tồn kho) và các số lỗ, để "Tinh gọn" khi thiếu tiền được xét trên khoản gây lỗ và hàng tồn, không chỉ giá vốn. */
function cashDrivers(items: readonly aop.DossierItem[]): Pool {
  const c8 = items.find((i) => i.elementId === 'C8');
  const loss = lossOf(items);
  return poolOf(
    c8 && c8.status !== 'missing' ? c8.summary : '',
    loss?.value !== undefined ? [Math.abs(loss.value)] : [],
  );
}

/**
 * Dòng có con số lấy từ C6 của một năm cũ trong khi C6 có năm mới hơn cho cùng chỉ tiêu và dòng không nêu số của năm mới: dòng dựa vào năm cũ.
 */
function onOlderYear(line: string, items: readonly aop.DossierItem[]): boolean {
  const figs = (items.find((i) => i.elementId === 'C6')?.figures ?? []).filter(
    (f) => f.value !== undefined && /^\d{4}$/.test(f.period),
  );
  const newest = new Map<string, number>();
  for (const f of figs)
    newest.set(foldedLabel(f), Math.max(newest.get(foldedLabel(f)) ?? 0, Number(f.period)));
  const nums = lineNumbers(line);
  const cites = (f: aop.DossierFigure): boolean =>
    nums.some((n) => sameNumber(n, f.value as number));
  return figs.some(
    (f) =>
      Number(f.period) < (newest.get(foldedLabel(f)) ?? 0) &&
      cites(f) &&
      !figs.some(
        (g) =>
          foldedLabel(g) === foldedLabel(f) &&
          Number(g.period) === newest.get(foldedLabel(f)) &&
          cites(g),
      ),
  );
}

/** Chữ của một phương án viết lại cho người đọc: số theo cách Việt, không quá hai chữ số thập phân. */
const tidyReview = (r: aop.KindReview): aop.KindReview => ({ ...r, line: tidyNumbers(r.line) });
const tidyOption = (o: aop.OptionEntry): aop.OptionEntry => ({
  ...o,
  summary: tidyNumbers(o.summary),
  ...(o.scoreAgainstD1 ? { scoreAgainstD1: tidyNumbers(o.scoreAgainstD1) } : {}),
  gains: o.gains.map(tidyNumbers),
  giveUps: o.giveUps.map(tidyNumbers),
  constraintChecks: o.constraintChecks.map((c) => ({ ...c, note: tidyNumbers(c.note) })),
});

/** Vì sao một loại mô hình đã giữ lại không được giữ: câu cho người đọc, ghi ở `kindsConsidered` thay cho dòng đã bị loại. */
/** Dòng của loại mà lần chạy này mô hình không nêu: chưa xét, chưa phải bỏ. */
export const UNEXAMINED =
  'Chưa xét lần này: mô hình không nêu loại này; bấm chạy lại phần này để xét.';

/** Dòng trần tiền của phương án khi công ty chưa niêm yết và chưa có số tiền dùng được. */
export const AWAIT_CASH = 'Trần tiền dùng được: chờ số từ anh/chị (câu hỏi ở phần câu hỏi còn mở).';

const REFUSED: Readonly<Record<string, string>> = {
  tactic:
    'Tên hướng là việc vận hành của xưởng hay bán hàng (vào mục G5), không phải một hướng đi của khung.',
  unknown_basis: 'Hướng này dựa vào mục không có trong hồ sơ.',
  missing_option: 'Chưa đủ ba phương án 0, A, B cho hướng này.',
  no_stake: 'Chưa có con số của riêng hướng này trong hồ sơ để nêu lợi ích.',
  macro_stake: 'Lợi ích chỉ có số của cả nền kinh tế, chưa có số của công ty.',
  total_stake:
    'Lợi ích chỉ có tổng doanh thu hay tổng tiền của cả công ty, chưa có số của phần hướng này chạm tới.',
  market_scale:
    'Lợi ích mới có số của thị trường hay của cả sàn, chưa có số của riêng công ty: cần số từ anh/chị.',
  old_year: 'Dòng dựa vào số của năm cũ trong khi hồ sơ có năm đầy đủ mới hơn.',
  no_d1_link: 'Chưa nói được hướng này phục vụ mục tiêu số 1 thế nào.',
  needs_capital:
    'Cần vốn mới mà chưa chứng minh vừa trần tiền dùng được (E1), trong khi công ty đang lỗ hay mục tiêu số 1 là giữ tiền.',
  streamline_cost_only: 'Mới xét giá vốn, chưa xét khoản gây lỗ và số ngày tồn kho.',
  small: 'Lợi ích nhỏ hơn các hướng đã giữ.',
};

/**
 * Một hướng đi chỉ nhận khi: thuộc một loại của khung, không phải chiến thuật, có đủ 3 phương án 0, A, B, dựa vào ít nhất một mục có thật,
 * và có dòng "vì sao chọn" nói quy mô lợi ích bằng số có trong hồ sơ. Giữ tối đa ba, theo thứ tự quy mô mà mô hình xếp.
 * Cả chín loại được ghi lại ở `kindsConsidered`: loại giữ kèm dòng chọn, loại bỏ kèm lý do.
 */
function groundDirections(
  result: NormalizedSection,
  known: ReadonlySet<aop.ElementId>,
  digest: string,
  items: readonly aop.DossierItem[],
  ownerText = '',
  unlisted = false,
): void {
  const item = result.items.find((i) => i.elementId === 'F4');
  if (!item || item.status === 'missing') return;
  const reviews = item.kindsConsidered ?? [];
  const byDirection = new Map<string, aop.OptionEntry[]>();
  const why = new Set<RejectRule>();
  const refused = new Map<aop.DirectionKind, string>();
  for (const e of item.entries ?? []) {
    if (e.kind !== 'option') continue;
    if (!e.directionKind || !aop.DIRECTION_KINDS.includes(e.directionKind)) {
      why.add('no_direction_kind');
      continue;
    }
    // "Tinh gọn" và "Xử lý rủi ro lớn nhất" nói về hàng tồn và công nợ là chính hướng đi, không phải việc vận hành.
    const named = e.direction.split(':').slice(1).join(':') || e.direction;
    const working =
      e.directionKind === 'streamline' || e.directionKind === 'defend'
        ? named.replace(/t[ồo]n kho|c[ôo]ng n[ợo]|h[ạa]n m[ứu]c/gi, '')
        : named;
    if (isTactic(working)) {
      why.add('tactic');
      if (!refused.has(e.directionKind)) refused.set(e.directionKind, 'tactic');
      continue;
    }
    const grounded = (e.basis ?? []).filter((id) => known.has(id));
    if (grounded.length === 0) {
      why.add('unknown_basis');
      if (!refused.has(e.directionKind)) refused.set(e.directionKind, 'unknown_basis');
      continue;
    }
    const list = byDirection.get(e.direction) ?? [];
    list.push({ ...e, basis: grounded });
    byDirection.set(e.direction, list);
  }
  const mended = mendOptions(byDirection);
  const rank = (kind: string): number => {
    const at = reviews.findIndex((r) => r.directionKind === kind);
    return at < 0 ? reviews.length : at;
  };
  const pool = poolOf(digest);
  // Số chủ trả lời là số của công ty, và là số có nguồn (chủ nói).
  const own = poolOf(ownerText);
  const scaleBase = companyScale(items);
  const scale: Pool = {
    tokens: new Set([...scaleBase.tokens, ...own.tokens]),
    values: [...scaleBase.values, ...own.values],
  };
  const ownBase = unlisted ? companyScale(items, true) : undefined;
  const ownScale: Pool | undefined = ownBase && {
    tokens: new Set([...ownBase.tokens, ...own.tokens]),
    values: [...ownBase.values, ...own.values],
  };
  const totals = companyTotals(items);
  const pressure = underCashPressure(items);
  const hasD1 = goalOf(items) !== undefined;
  const drivers = cashDrivers(items);
  const lines = new Map<aop.DirectionKind, string>();
  const candidates: { kind: aop.DirectionKind; options: aop.OptionEntry[] }[] = [];
  for (const options of mended.values()) {
    const kind = options[0].directionKind as aop.DirectionKind;
    if (!hasAll(options)) {
      why.add('missing_option');
      refused.set(kind, 'missing_option');
      continue;
    }
    let line = reviews.find((r) => r.directionKind === kind && r.kept);
    let verdict = line ? judgeStake(line.line, pool, scale, totals) : 'no_stake';
    // Số ngoài hồ sơ nằm ở vài câu: bỏ các câu đó rồi xét lại phần còn lại (số trong hồ sơ vẫn phải đủ nói lợi ích), thay vì loại cả hướng.
    if (verdict === 'no_stake' && line) {
      const cut = scrubStake(line.line, pool, scale, totals);
      if (cut && judgeStake(cut, pool, scale, totals) === 'ok') {
        line = { ...line, line: cut };
        verdict = 'ok';
      }
    }
    // Công ty chưa niêm yết: lợi ích phải có số của riêng công ty; chỉ có số của ngành hay của cả sàn thì chưa đủ.
    if (
      verdict === 'ok' &&
      line &&
      ownScale &&
      judgeStake(line.line, pool, ownScale, totals) !== 'ok'
    )
      verdict = 'market_scale';
    if (verdict !== 'ok') {
      why.add(verdict);
      // Mã kiểm của phương pháp là `own_scale`; hai mã cũ vẫn ghi để nhật ký cũ đọc được.
      if (verdict === 'macro_stake' || verdict === 'total_stake' || verdict === 'market_scale')
        why.add('own_scale');
      refused.set(kind, verdict);
      continue;
    }
    // Từ đây `line` có thật. Phép tính "Tinh gọn" do code viết (năm đầy đủ mới nhất, số viết gọn); dòng khác mà dựa vào năm cũ khi có năm mới thì bị loại.
    const said = (line as aop.KindReview).line;
    const code = kind === 'streamline' ? streamlineStake(items, pressure) : undefined;
    const covered = !pressure || inventoryDays(items) !== undefined;
    const rendered = code && covered ? code : undefined;
    if (!rendered && onOlderYear(said, items)) {
      why.add('old_year');
      refused.set(kind, 'old_year');
      continue;
    }
    const link = d1Sentence(said);
    if (hasD1 && !link) {
      why.add('no_d1_link');
      refused.set(kind, 'no_d1_link');
      continue;
    }
    if (pressure) {
      if (needsCapital(kind, options, digest)) {
        why.add('needs_capital');
        refused.set(kind, 'needs_capital');
        continue;
      }
      if (
        kind === 'streamline' &&
        !rendered &&
        !lineNumbers(said).some((n) => inPool(n, drivers))
      ) {
        why.add('streamline_cost_only');
        refused.set(kind, 'streamline_cost_only');
        continue;
      }
    }
    lines.set(kind, rendered ? clip([rendered, link].filter(Boolean).join(' '), 700) : said);
    candidates.push({ kind, options });
  }
  // Công ty đang lỗ hay giữ tiền: "Tinh gọn" và "Xử lý rủi ro lớn nhất" đã qua kiểm thì được giữ trước, đẩy loại xếp thấp nhất ra ngoài khi đã đủ ba.
  const forced = (kind: aop.DirectionKind): number =>
    pressure && (kind === 'streamline' || kind === 'defend') ? 0 : 1;
  candidates.sort((a, b) => forced(a.kind) - forced(b.kind) || rank(a.kind) - rank(b.kind));
  const kept: aop.OptionEntry[] = [];
  const keptKinds: aop.DirectionKind[] = [];
  for (const { kind, options } of candidates) {
    if (keptKinds.length >= MAX_DIRECTIONS) {
      refused.set(kind, 'small');
      continue;
    }
    // Một loại hướng đi chỉ một lần: hai hướng "xuất khẩu" là một hướng viết hai lần.
    if (keptKinds.includes(kind)) {
      why.add('duplicate_kind');
      continue;
    }
    keptKinds.push(kind);
    for (const o of ['0', 'A', 'B'] as const) {
      const one = options.find((x) => x.option === o);
      if (one) kept.push(one);
    }
  }
  if (kept.length === 0) {
    // Mục không có một hướng nào dùng được: ghi quy tắc đầu tiên đã gặp (hoặc `shape` khi mô hình không đưa phương án nào).
    const rule: RejectRule = [...why][0] ?? 'shape';
    why.forEach((r) => r !== rule && result.rejected.push({ elementId: 'F4', rule: r }));
    replaceItem(result, 'F4', null, rule);
    return;
  }
  // Còn một hướng thì giữ, nhưng ghi lại vì sao các hướng khác rơi để lần hỏi lại xin đủ 2 hướng. Từ hai hướng trở lên thì hướng rơi không đáng một lượt gọi.
  if (keptKinds.length < 2) {
    why.forEach((r) => result.rejected.push({ elementId: 'F4', rule: r }));
    result.rejected.push({ elementId: 'F4', rule: 'too_few_directions' });
  }
  const checked = constrainedByFigures(items);
  const ceiling = e1Ceiling(items);
  const have = new Map<aop.ElementId, string>(checked.map((id) => [id, figureText(items, id)]));
  const tailed = (note: string, tail: string): string =>
    `${note.slice(0, Math.max(0, 300 - tail.length - 1)).trim()} ${tail}`.trim();
  /** Câu trần tiền cho dòng kiểm: số ra sao, phần chưa trừ, và vay ngắn hạn đứng cạnh; thiếu chỗ thì bỏ phần chưa trừ trước, không bỏ nợ. */
  const ceilingTail = (c: Ceiling, close: string): string => {
    const full = `Trần tiền dùng được khoảng ${c.text}${c.restricted ? `; ${c.restricted}` : ''}${c.debt ? `; ${c.debt}` : ''}${close}`;
    return full.length <= 250
      ? full
      : `Trần tiền dùng được khoảng ${c.text}${c.debt ? `; ${c.debt}` : ''}${close}`.slice(0, 250);
  };
  const unpriced = (reason: string): { verdict: 'unknown'; note: string } | undefined =>
    ceiling && {
      verdict: 'unknown',
      note: tailed(reason, ceilingTail(ceiling, ', chưa trừ vốn vận hành.')),
    };
  /** Dòng kiểm cho phương án 0 (giữ nguyên): không thêm cam kết nào, nên không vượt giới hạn nào; con số hiện có do code ghi. */
  const keepAsIs = (id: aop.ElementId): { verdict: 'ok'; note: string } => ({
    verdict: 'ok',
    note:
      id === 'E1' && ceiling
        ? tailed(
            'Giữ nguyên, không cần vốn thêm;',
            ceilingTail(ceiling, '.').replace('Trần tiền dùng được khoảng', 'tiền dùng được'),
          )
        : `Giữ nguyên, không thêm cam kết mới; ${have.get(id) ?? ''}.`.slice(0, 300),
  });
  let flat = false;
  let firstStep = false;
  const judged = kept.map((o) => {
    const heavy = o.option !== '0' && committed(o);
    const constraintChecks = o.constraintChecks.map((c) => {
      if (!checked.includes(c.elementId)) return c;
      if (c.elementId === 'E1' && ceiling) {
        // Phương án phải được đo ở mức cam kết đầy đủ (thiết bị, nhà máy, giá mua), không phải bước đầu rẻ.
        // Số trần là của code (tiền cộng tiền gửi, cùng kỳ), không phải số mô hình chọn. Code sửa chứ không hỏi lại: đỡ một lượt gọi.
        if (o.option === '0' && c.verdict === 'ok') return { ...c, ...keepAsIs('E1') };
        if (heavy && c.verdict === 'ok' && !costSourced(c.note, digest)) {
          firstStep = true;
          return { ...c, ...unpriced('Chưa có giá nguồn cho phương án này.') };
        }
        // Phương án A/B mà E1 là "chưa rõ" vẫn là một khoản cam kết chưa có giá: code ghi trần, không để mô hình tự chọn một con số làm trần.
        if (o.option !== '0' && c.verdict === 'unknown')
          return { ...c, ...unpriced(priceReason(c.note)) };
      }
      if (c.verdict !== 'unknown') return c;
      // "Chưa rõ" trong khi hồ sơ có số: phương án 0 không đòi thêm gì nên là "ok"; A và B vẫn "chưa rõ" nhưng ghi số hiện có do code lấy.
      const now = have.get(c.elementId);
      if (!now) {
        flat = true;
        return c;
      }
      if (o.option === '0') return { ...c, ...keepAsIs(c.elementId) };
      return groundedFigures(c.note, digest).length > 0
        ? c
        : { ...c, note: tailed(c.note, `Số hiện có: ${now}.`) };
    });
    // Mô hình bỏ sót một ràng buộc có số: code ghi dòng kiểm thay vì hỏi lại.
    for (const id of checked) {
      if (constraintChecks.some((c) => c.elementId === id)) continue;
      const now = have.get(id) ?? '';
      if (o.option === '0') constraintChecks.push({ elementId: id, ...keepAsIs(id) });
      else
        constraintChecks.push({
          elementId: id,
          ...((id === 'E1' && unpriced('Chưa có giá nguồn cho phương án này.')) || {
            verdict: 'unknown',
            note: `Chưa rõ phương án cần bao nhiêu; số hiện có: ${now}.`.slice(0, 300),
          }),
        });
    }
    // Chưa có số tiền dùng được (công ty chưa niêm yết, hay báo cáo chưa đọc ra tiền): mọi phương án vẫn có dòng trần tiền, ở dạng chờ số từ chủ (câu hỏi E1 nằm ở phần câu hỏi còn mở).
    if (!ceiling && !checked.includes('E1')) {
      const at = constraintChecks.findIndex((c) => c.elementId === 'E1');
      const prior = at >= 0 ? constraintChecks[at] : undefined;
      const waiting: aop.OptionEntry['constraintChecks'][number] =
        o.option === '0'
          ? {
              elementId: 'E1',
              verdict: 'ok',
              note: tailed('Giữ nguyên, không cần vốn thêm;', AWAIT_CASH),
            }
          : {
              elementId: 'E1',
              verdict: 'unknown',
              note: tailed(
                prior ? priceReason(prior.note) : 'Chưa có giá nguồn cho phương án này.',
                AWAIT_CASH,
              ),
            };
      if (at >= 0) constraintChecks[at] = waiting;
      else constraintChecks.push(waiting);
    }
    return { ...o, constraintChecks };
  });
  if (flat) result.rejected.push({ elementId: 'F4', rule: 'unknown_with_figure' });
  if (firstStep) result.rejected.push({ elementId: 'F4', rule: 'ok_on_first_step' });
  const keptLines = keptKinds.map((k) => {
    const review = reviews.find((r) => r.directionKind === k && r.kept) as aop.KindReview;
    const { awaiting: _unused, ...plain } = review;
    return { ...plain, line: tidyNumbers(lines.get(k) ?? review.line) };
  });
  const rest = reviews.filter((r) => !r.kept && !keptKinds.includes(r.directionKind));
  // Loại chỉ thiếu một con số mà chủ biết: chưa giữ cũng chưa bỏ, tối đa ba loại, mỗi loại một câu hỏi.
  const waiting = rest.filter((r) => r.awaiting).slice(0, 3);
  const dropped = rest
    .filter((r) => !waiting.includes(r))
    .map((r) => (reasonGrounded(r.line, digest) ? r : { ...r, line: scrubReason(r.line, digest) }));
  // Loại mô hình giữ mà code không giữ: hiện như loại bỏ, kèm lý do bằng lời (không để loại biến mất khỏi danh sách).
  const shown = new Set<aop.DirectionKind>([
    ...keptKinds,
    ...dropped.map((r) => r.directionKind),
    ...waiting.map((r) => r.directionKind),
  ]);
  const turned: aop.KindReview[] = [...refused]
    .filter(([k]) => !shown.has(k))
    .map(([k, rule]) => ({
      directionKind: k,
      kept: false,
      line: REFUSED[rule] ?? REFUSED.small,
      ...(reviews.find((r) => r.directionKind === k)?.basis
        ? { basis: reviews.find((r) => r.directionKind === k)?.basis }
        : {}),
    }));
  dropped.push(...turned);
  // Loại mô hình không nêu lần này: ghi rõ là chưa xét, không để biến mất khỏi danh sách chín loại.
  const accounted = new Set<aop.DirectionKind>([
    ...keptKinds,
    ...dropped.map((r) => r.directionKind),
    ...waiting.map((r) => r.directionKind),
  ]);
  const unexamined: aop.KindReview[] = aop.DIRECTION_KINDS.filter((k) => !accounted.has(k)).map(
    (k) => ({ directionKind: k, kept: false, line: UNEXAMINED }),
  );
  if (unexamined.length) result.rejected.push({ elementId: 'F4', rule: 'kinds_skipped' });
  const label = (k: aop.DirectionKind): string => aop.DIRECTION_KIND_LABELS[k];
  const head = `Giữ ${keptKinds.length} hướng đi: ${keptKinds.map(label).join(', ')}.`;
  // Tên các loại bỏ không bao giờ bị cắt; nếu chật thì rút dòng "vì sao chọn", lý do đầy đủ nằm ở kindsConsidered.
  const wait = waiting.length
    ? ` Chờ số từ anh/chị: ${waiting.map((r) => label(r.directionKind)).join(', ')} (câu hỏi ở phần câu hỏi còn mở).`
    : '';
  const unseen = unexamined.length
    ? ` Chưa xét lần này: ${unexamined.map((r) => label(r.directionKind)).join(', ')}.`
    : '';
  const tail =
    (dropped.length
      ? ` Đã xét và bỏ: ${dropped.map((r) => label(r.directionKind)).join(', ')} (lý do ở từng dòng).`
      : '') +
    wait +
    unseen;
  const room = Math.floor((SUMMARY_MAX - head.length - tail.length) / keptKinds.length) - 1;
  const summary =
    head +
    keptKinds
      .map((k, at) => {
        const lead = `${label(k)}, vì sao chọn: `;
        return ` ${lead}${clip(keptLines[at].line, Math.max(room - lead.length, 40))}`;
      })
      .join('') +
    tail;
  const basis = [...new Set(kept.flatMap((e) => e.basis ?? []))];
  replaceItem(result, 'F4', {
    ...item,
    summary,
    entries: judged.map(tidyOption),
    kindsConsidered: [
      ...keptLines,
      ...waiting.map(tidyReview),
      ...dropped.map(tidyReview),
      ...unexamined,
    ].slice(0, aop.DIRECTION_KINDS.length),
    basis: [...new Set([...(item.basis ?? []), ...basis])].slice(0, 20),
  });
}

/** Nguồn của các dòng đã có mang chính con số này (cùng giá trị ở `figures`, hoặc cùng chữ số trong chữ của dòng). */
function holdersOf(
  value: number,
  items: readonly aop.DossierItem[],
  basis: readonly string[],
): aop.DossierSource[] {
  const token = numberTokens(String(value))[0];
  const holds = (i: aop.DossierItem): boolean =>
    (i.figures ?? []).some((f) => f.value === value) ||
    (token !== undefined && token.length >= 2 && numberTokens(i.summary).includes(token));
  const live = items.filter(
    (i) => i.status !== 'missing' && i.elementId !== 'G7' && (i.sources?.length ?? 0) > 0,
  );
  const found = live.filter(holds);
  const pool = found.length ? found : live.filter((i) => basis.includes(i.elementId) && holds(i));
  return pool.flatMap((i) => (i.sources ?? []).slice(0, 2));
}

/**
 * G7 là danh sách số cần theo dõi: mỗi số mang giá trị hiện tại có mặt trong các dòng đã có và nguồn của nó.
 * Mức lệch chịu được là của chủ nên ở đây không có; chữ của mục do code ghép, mỗi số ghi "chưa đặt mức",
 * không bao giờ "vượt mức hôm nay". Số nào không có trong các dòng đã có thì bỏ.
 * Mô hình hay để `sources` rỗng dù số chép đúng từ FINDINGS: khi đó nguồn lấy từ chính các dòng đã có đang mang con số ấy, và số nào không dòng nào mang thì bỏ.
 */
function groundWatch(
  result: NormalizedSection,
  digest: string,
  items: readonly aop.DossierItem[],
): void {
  const item = result.items.find((i) => i.elementId === 'G7');
  if (!item || item.status === 'missing') return;
  const given = item.sources ?? [];
  const grounded = (item.figures ?? []).filter(
    (f) => f.value !== undefined && numbersGrounded(String(f.value), digest),
  );
  const derived = given.length
    ? []
    : grounded.map((f) => holdersOf(f.value as number, items, item.basis ?? []));
  const figures = given.length ? grounded : grounded.filter((_, at) => derived[at].length > 0);
  const own = given.length
    ? given
    : [...new Map(derived.flat().map((s) => [s.url, s])).values()].slice(0, 8);
  if (figures.length === 0 || own.length === 0) {
    replaceItem(
      result,
      'G7',
      { elementId: 'G7', status: 'missing', summary: MISSING_G7 },
      'no_watch_figure',
    );
    result.stats.downgraded += 1;
    return;
  }
  const lines = figures
    .slice(0, 8)
    .map(
      (f) =>
        `• ${f.label}: hiện ${viNumber(f.value as number)} ${f.unit} (${f.period}); chưa đặt mức.`,
    );
  replaceItem(result, 'G7', {
    ...item,
    figures: figures.slice(0, 8),
    sources: own,
    summary:
      `Các số cần theo dõi, mỗi số kèm giá trị hiện tại có nguồn:\n${lines.join('\n')}\n${WATCH_NOTE}`.slice(
        0,
        1200,
      ),
  });
}

/** Ids có dòng thật trong hồ sơ (không `missing`). */
export function knownIds(items: readonly aop.DossierItem[]): Set<aop.ElementId> {
  return new Set(items.filter((i) => i.status !== 'missing').map((i) => i.elementId));
}

/** Kiểm lượt tổng hợp: hướng đi, nguyên tắc, điểm xem lại. Chỉ thay đổi kết quả, không gọi gì ra ngoài. `ownerText`: câu trả lời của chủ cho loại hướng đi đang chờ số. */
export function groundSynthesis(
  result: NormalizedSection,
  digest: string,
  items: readonly aop.DossierItem[],
  ownerText = '',
  unlisted = false,
): void {
  groundDirections(result, knownIds(items), digest, items, ownerText, unlisted);
  groundRules(result);
  groundWatch(result, digest, items);
  for (const id of ['F1', 'D1', 'B11'] as const) {
    const at = result.items.findIndex((i) => i.elementId === id);
    if (at >= 0)
      result.items[at] = { ...result.items[at], summary: tidyNumbers(result.items[at].summary) };
  }
}

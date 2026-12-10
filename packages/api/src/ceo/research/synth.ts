import { aop, foldVietnamese } from 'librechat-data-provider';
import type { NormalizedSection, RejectRule } from './normalize';
import { numberTokens, numbersGrounded } from './normalize';

export const MIN_RULES = 5;
export const MAX_RULES = 10;
export const MAX_DIRECTIONS = 3;
export const WATCH_NOTE = 'Mức lệch chịu được do anh/chị chọn; chưa đặt mức thì chưa có điểm xem lại nào được kích hoạt.';

const MISSING_G7 = 'Chưa soạn được điểm xem lại có căn cứ từ số liệu đã tìm.';

/** Số dòng đánh số "1." hay "2)" ở đầu dòng của một danh sách. */
export function numberedRules(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^\d{1,2}\s*[.)]\s*\S/.test(l));
}

function replaceItem(result: NormalizedSection, id: aop.ElementId, next: aop.DossierItem | null, rule?: RejectRule): void {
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
  replaceItem(result, 'G5', { ...item, summary: [...head.slice(0, 1), ...kept].join('\n').slice(0, 1200) });
}

/**
 * Một việc làm trong xưởng hay bán hàng (giảm hao hụt, báo giá, giao hàng, tồn kho, lịch sản xuất...) là chiến thuật, không phải hướng đi:
 * nó vào luật của G5. Kiểm trên tên hướng đi, bỏ dấu.
 */
const TACTIC = /hao hut|giam hao|bao gia|chiet khau|khuyen mai|giao hang|ton kho|lich san xuat|lich giao|tang ca|cong no|han muc|dat hang|thuong nhan vien|chi phi van chuyen|tiet kiem dien|bao tri/;
export const isTactic = (name: string): boolean => TACTIC.test(foldVietnamese(name).toLowerCase());

/** Năm (1990 đến 2040) đứng một mình không phải số liệu; "2057 tỷ" hay "2030 tấn" có đơn vị theo sau thì vẫn là số. */
const UNIT_AFTER = /^\s*(tỷ|ty|triệu|trieu|nghìn|nghin|tấn|tan|người|nguoi|%|đồng|dong|USD|VND|m3|m2|km|ha|kg)/i;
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
    return rest.length === 1 ? Number(`${whole.replace(/\./g, '')}.${rest[0]}`) : Number(raw.replace(/[.,]/g, ''));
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
const sameNumber = (n: Num, v: number): boolean => Math.abs(n.value - v) <= Math.max(0.5 * 10 ** -n.decimals, Math.abs(v) >= 1000 ? Math.abs(v) * 0.002 : 0);

/** Các con số của một đoạn chữ, giữ cả chữ số lẫn giá trị để so cả khi viết khác cách (5.509,58 và 5509.577971). */
interface Pool {
  tokens: Set<string>;
  values: number[];
}
function poolOf(text: string, values: readonly number[] = []): Pool {
  const nums = lineNumbers(text);
  return { tokens: new Set(numberTokens(text)), values: [...nums.map((n) => n.value), ...values] };
}
const inPool = (n: Num, p: Pool): boolean => p.tokens.has(n.token) || p.values.some((v) => sameNumber(n, v));

/**
 * Số ở tầm công ty: có trong một yếu tố không thuộc nhóm A (kinh tế vĩ mô) nào, tức doanh thu và cơ cấu, thị phần, quy mô thị trường của sản phẩm hay vùng, tiền.
 * Một con số chỉ có ở nhóm A (tổng vốn đầu tư công cả nước, GDP, tín dụng cả nước) nói cả nền kinh tế, không nói công ty giành được bao nhiêu.
 */
function companyScale(items: readonly aop.DossierItem[]): Pool {
  const live = items.filter((i) => i.status !== 'missing' && !i.elementId.startsWith('A'));
  const text = live.map((i) => `${i.summary} ${JSON.stringify(i.figures ?? [])} ${JSON.stringify(i.entries ?? [])}`).join(' ');
  const values = live.flatMap((i) => (i.figures ?? []).flatMap((f) => [f.value, f.low, f.high].filter((x): x is number => typeof x === 'number')));
  return poolOf(text, values);
}

/** Doanh thu cả công ty (không phải một mảng, một khách, một thị trường) và tiền. */
const TOTAL_REVENUE = /^(tong )?doanh thu(?!.*(theo|tung|mang|co cau|khu vuc|san pham|nganh|khach|thi truong|xuat khau|noi dia|tang|giam|bien))/;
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
  const hit = (r: number): boolean => Math.abs(n.value - r) <= Math.max(0.5 * 10 ** -n.decimals, Math.abs(r) * 0.01);
  for (const x of have) if (hit(x.value / 100)) return [x];
  for (let a = 0; a < have.length; a++) {
    for (let b = a + 1; b < have.length; b++) {
      const x = have[a].value;
      const y = have[b].value;
      if ([x - y, y - x, x + y, x * y, (x * y) / 100, y !== 0 ? x / y : NaN, x !== 0 ? y / x : NaN].some((r) => Number.isFinite(r) && hit(r))) return [have[a], have[b]];
    }
  }
  return undefined;
}

type StakeVerdict = 'ok' | 'no_stake' | 'macro_stake' | 'total_stake';

/**
 * Dòng "vì sao chọn" của một hướng giữ lại phải nói lợi ích bằng số của phần mà hướng đó chạm tới. Mỗi con số trong dòng phải có trong các dòng đã tìm,
 * hoặc là kết quả của một phép tính hai số như vậy (a - b, a x b, một phần trăm của a). Rồi:
 * chỉ có số vĩ mô (nhóm A) thì `macro_stake`; chỉ có tổng doanh thu hay tổng tiền của cả công ty, kể cả số suy ra chỉ từ chúng, thì `total_stake`.
 */
function judgeStake(line: string, known: Pool, scale: Pool, totals: readonly number[]): StakeVerdict {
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
  const isTotal = (n: Num): boolean => totals.some((v) => v !== 0 && Math.abs(n.value - v) <= Math.abs(v) * 0.005);
  const ofCompany = (n: Num): boolean => inPool(n, scale);
  const grade = new Set<Num>(grounded.filter((n) => ofCompany(n) && !isTotal(n)));
  for (const d of derived) if (!isTotal(d.num) && d.from.some((f) => grade.has(f))) grade.add(d.num);
  if (grade.size > 0) return 'ok';
  return grounded.some(ofCompany) || derived.length > 0 ? 'total_stake' : 'macro_stake';
}

/** Lý do bỏ một loại có thể không có số; nếu có số thì phải có trong các dòng đã tìm. */
const reasonGrounded = (line: string, digest: string): boolean => numbersGrounded(figureTokens(line).join(' '), digest);

const SUMMARY_MAX = 1200;

/** Phương án cam kết một khoản lớn (thiết bị, nhà máy mới, kho mới, mua lại): kiểm vốn phải đo cả khoản đó. */
const COMMIT = /thiet bi|day chuyen|may moc|nha may moi|xay (them )?(nha may|kho)|mo (them )?(nha may|kho)|kho moi|mua lai|mua (cong ty|nha may|co phan|doanh nghiep)|sap nhap|chi nhanh moi|cua hang moi|dau tu (them )?(nha|day|thiet|kho|von)/;
function committed(o: aop.OptionEntry): boolean {
  if (o.directionKind === 'acquire') return true;
  const text = [o.direction, o.summary, ...o.gains, ...o.giveUps, ...o.constraintChecks.map((c) => c.note)].join(' ');
  return COMMIT.test(foldVietnamese(text).toLowerCase());
}

/** Các con số trong `note` có trong các dòng đã tìm, mỗi số một lần. */
const groundedFigures = (note: string, digest: string): string[] => [...new Set(figureTokens(note).filter((n) => numbersGrounded(n, digest)))];

/** Giá của phương án có nguồn khi ghi chú nêu ít nhất hai số có thật: giá phải trả và trần của E1. */
const costSourced = (note: string, digest: string): boolean => groundedFigures(note, digest).length >= 2;

/** Kỳ của một số: 'Q3/2026', '09/2026', '2025' thành một số để so cũ mới; không đọc được thì 0. */
function periodRank(period: string): number {
  const q = /^Q([1-4])\/(\d{4})$/i.exec(period.trim());
  if (q) return Number(q[2]) * 100 + Number(q[1]) * 3;
  const m = /^(\d{1,2})\/(\d{4})$/.exec(period.trim());
  if (m) return Number(m[2]) * 100 + Number(m[1]);
  const y = /^(\d{4})$/.exec(period.trim());
  return y ? Number(y[1]) * 100 + 12 : 0;
}

const RESTRICTED = /hạn chế|phong tỏa|ký quỹ|ký cược|cầm cố|thế chấp/i;

export interface Ceiling {
  total: number;
  /** Chữ nêu số và cách ra số, ví dụ "2.148,8 tỷ đồng (E1: tiền 713,16 + tiền gửi có kỳ hạn 1.435,65, Q3/2026)". */
  text: string;
  /** Câu nói phần bị hạn chế đã trừ hay chưa. */
  restricted: string;
}

const fmt = (n: number): string => viNumber(n);

/**
 * Trần tiền dùng được do code tính, không để mô hình chọn: tiền cộng tiền gửi có kỳ hạn của kỳ mới nhất ở E1, ghép theo `key`.
 * Trừ khoản bị hạn chế chỉ khi có số đó cùng kỳ; số ở kỳ cũ hơn thì nói bằng lời là chưa trừ. Không có `key` thì lấy số "dùng được" của E1.
 */
export function e1Ceiling(items: readonly aop.DossierItem[]): Ceiling | undefined {
  const figures = (items.find((i) => i.elementId === 'E1')?.figures ?? []).filter((f) => f.value !== undefined);
  const keyed = figures.filter((f) => f.key === 'cash' || f.key === 'term_deposits');
  if (keyed.length === 0) {
    const pick = figures.find((f) => /dùng được/i.test(f.label)) ?? figures.find((f) => /tỷ/.test(f.unit)) ?? figures[0];
    return pick ? { total: pick.value as number, text: `${fmt(pick.value as number)} ${pick.unit} (E1, ${pick.period})`, restricted: '' } : undefined;
  }
  const latest = Math.max(...keyed.map((f) => periodRank(f.period)));
  const at = (key: 'cash' | 'term_deposits') => keyed.find((f) => f.key === key && periodRank(f.period) === latest);
  const cash = at('cash');
  const deposits = at('term_deposits');
  const parts = [cash, deposits].filter((f): f is aop.DossierFigure => !!f);
  const unit = parts[0].unit;
  if (parts.some((f) => f.unit !== unit)) return undefined;
  const period = parts[0].period;
  const restricted = [...(items.find((i) => i.elementId === 'E1')?.figures ?? []), ...(items.find((i) => i.elementId === 'C6')?.figures ?? [])].filter(
    (f) => f.value !== undefined && RESTRICTED.test(f.label) && f.unit === unit,
  );
  const sameRank = restricted.filter((f) => periodRank(f.period) === latest);
  const older = restricted.filter((f) => periodRank(f.period) < latest).sort((x, y) => periodRank(y.period) - periodRank(x.period))[0];
  const minus = sameRank.reduce((sum, f) => sum + (f.value as number), 0);
  const gross = parts.reduce((sum, f) => sum + (f.value as number), 0);
  const total = gross - minus;
  const how = [cash && `tiền ${fmt(cash.value as number)}`, deposits && `tiền gửi có kỳ hạn ${fmt(deposits.value as number)}`].filter(Boolean).join(' + ');
  const sub = sameRank.length ? ` - khoản bị hạn chế ${fmt(minus)}` : '';
  const restrictedNote = sameRank.length ? '' : older ? `chưa trừ khoản bị hạn chế (${older.period}: ${fmt(older.value as number)} ${older.unit})` : '';
  return { total, text: `${fmt(total)} ${unit} (E1: ${how}${sub}, ${period})`, restricted: restrictedNote };
}

/** Ý của ghi chú mô hình viết mà không có số và không nêu trần: lý do chưa có giá. */
function priceReason(note: string): string {
  const kept = note
    .split(/(?<=\.)\s+/)
    .map((x) => x.trim())
    .filter((x) => x.length > 20 && !/\d/.test(x) && !/trần/i.test(x) && /giá|mua|nợ|vốn|góp/i.test(x));
  return kept.length ? kept.join(' ') : 'Chưa có giá nguồn cho phương án này.';
}

/** Số hiện có của một yếu tố E để ghi vào dòng kiểm: tối đa hai số, mỗi số kèm nhãn, đơn vị và kỳ. Không có số thì rỗng. */
function figureText(items: readonly aop.DossierItem[], id: aop.ElementId): string {
  return (items.find((i) => i.elementId === id)?.figures ?? [])
    .filter((f) => f.value !== undefined || f.low !== undefined)
    .slice(0, 2)
    .map((f) => `${f.label} ${f.value !== undefined ? viNumber(f.value) : `${viNumber(f.low as number)} đến ${viNumber(f.high as number)}`} ${f.unit} (${f.period})`)
    .join('; ');
}

/** Các ràng buộc E1, E2 có số trong hồ sơ: ở đó kiểm tra không được để "chưa rõ". */
function constrainedByFigures(items: readonly aop.DossierItem[]): aop.ElementId[] {
  return (['E1', 'E2'] as const).filter((id) => (items.find((i) => i.elementId === id)?.figures ?? []).some((f) => f.value !== undefined || f.low !== undefined));
}

/** Cắt ở ranh giới từ, thêm dấu ba chấm; dòng đầy đủ vẫn nằm ở `kindsConsidered`. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2))}…`;
}

const OPTIONS = ['0', 'A', 'B'] as const;
const hasAll = (list: readonly aop.OptionEntry[]): boolean => OPTIONS.every((o) => list.some((x) => x.option === o));

/**
 * Sửa ở code chỗ thiếu phương án mà không cần hỏi lại. Với mỗi loại hướng đi: nếu đã có một hướng đủ 0, A, B thì các mảnh còn lại của loại đó là thừa;
 * nếu chưa có, gộp các mảnh (mô hình viết tên hướng lệch nhau giữa các phương án) dưới tên đầu tiên; còn thiếu đúng phương án 0 thì thêm dòng "giữ nguyên",
 * vì giữ nguyên không có nội dung riêng. Thiếu A hay B thì để nguyên cho lần hỏi lại: đó là việc của mô hình.
 */
function mendOptions(groups: ReadonlyMap<string, aop.OptionEntry[]>): Map<string, aop.OptionEntry[]> {
  const byKind = new Map<string, [string, aop.OptionEntry[]][]>();
  for (const g of groups) byKind.set(g[1][0].directionKind as string, [...(byKind.get(g[1][0].directionKind as string) ?? []), g]);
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
    const needsBaseline = !merged.some((x) => x.option === '0') && merged.some((x) => x.option === 'A') && merged.some((x) => x.option === 'B');
    const baseline: aop.OptionEntry = { kind: 'option', direction: name, directionKind: second.directionKind, basis: second.basis, option: '0', summary: 'Giữ nguyên như hiện nay, chưa làm gì thêm.', gains: [], giveUps: [], constraintChecks: [] };
    out.set(name, needsBaseline ? [baseline, ...merged] : merged);
  }
  return out;
}

/**
 * Một hướng đi chỉ nhận khi: thuộc một loại của khung, không phải chiến thuật, có đủ 3 phương án 0, A, B, dựa vào ít nhất một mục có thật,
 * và có dòng "vì sao chọn" nói quy mô lợi ích bằng số có trong hồ sơ. Giữ tối đa ba, theo thứ tự quy mô mà mô hình xếp.
 * Cả tám loại được ghi lại ở `kindsConsidered`: loại giữ kèm dòng chọn, loại bỏ kèm lý do.
 */
function groundDirections(result: NormalizedSection, known: ReadonlySet<aop.ElementId>, digest: string, items: readonly aop.DossierItem[]): void {
  const item = result.items.find((i) => i.elementId === 'F4');
  if (!item || item.status === 'missing') return;
  const reviews = item.kindsConsidered ?? [];
  const byDirection = new Map<string, aop.OptionEntry[]>();
  const why = new Set<RejectRule>();
  for (const e of item.entries ?? []) {
    if (e.kind !== 'option') continue;
    if (!e.directionKind || !aop.DIRECTION_KINDS.includes(e.directionKind)) {
      why.add('no_direction_kind');
      continue;
    }
    if (isTactic(e.direction.split(':').slice(1).join(':') || e.direction)) {
      why.add('tactic');
      continue;
    }
    const grounded = (e.basis ?? []).filter((id) => known.has(id));
    if (grounded.length === 0) {
      why.add('unknown_basis');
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
  const scale = companyScale(items);
  const totals = companyTotals(items);
  const candidates: { kind: aop.DirectionKind; options: aop.OptionEntry[] }[] = [];
  for (const options of mended.values()) {
    const kind = options[0].directionKind as aop.DirectionKind;
    if (!hasAll(options)) {
      why.add('missing_option');
      continue;
    }
    const line = reviews.find((r) => r.directionKind === kind && r.kept);
    const verdict = line ? judgeStake(line.line, pool, scale, totals) : 'no_stake';
    if (verdict !== 'ok') {
      why.add(verdict);
      continue;
    }
    candidates.push({ kind, options });
  }
  candidates.sort((a, b) => rank(a.kind) - rank(b.kind));
  const kept: aop.OptionEntry[] = [];
  const keptKinds: aop.DirectionKind[] = [];
  for (const { kind, options } of candidates) {
    if (keptKinds.length >= MAX_DIRECTIONS) break;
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
  const tailed = (note: string, tail: string): string => `${note.slice(0, Math.max(0, 300 - tail.length - 1)).trim()} ${tail}`.trim();
  const unpriced = (reason: string): { verdict: 'unknown'; note: string } | undefined =>
    ceiling && { verdict: 'unknown', note: `${reason} Trần tiền dùng được khoảng ${ceiling.text}, ${ceiling.restricted ? `${ceiling.restricted}, chưa trừ vốn vận hành` : 'chưa trừ vốn vận hành'}.`.slice(0, 300) };
  /** Dòng kiểm cho phương án 0 (giữ nguyên): không thêm cam kết nào, nên không vượt giới hạn nào; con số hiện có do code ghi. */
  const keepAsIs = (id: aop.ElementId): { verdict: 'ok'; note: string } => ({
    verdict: 'ok',
    note: id === 'E1' && ceiling ? `Giữ nguyên, không cần vốn thêm; tiền dùng được ${ceiling.text}.`.slice(0, 300) : `Giữ nguyên, không thêm cam kết mới; ${have.get(id) ?? ''}.`.slice(0, 300),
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
        if (o.option !== '0' && c.verdict === 'unknown') return { ...c, ...unpriced(priceReason(c.note)) };
      }
      if (c.verdict !== 'unknown') return c;
      // "Chưa rõ" trong khi hồ sơ có số: phương án 0 không đòi thêm gì nên là "ok"; A và B vẫn "chưa rõ" nhưng ghi số hiện có do code lấy.
      const now = have.get(c.elementId);
      if (!now) {
        flat = true;
        return c;
      }
      if (o.option === '0') return { ...c, ...keepAsIs(c.elementId) };
      return groundedFigures(c.note, digest).length > 0 ? c : { ...c, note: tailed(c.note, `Số hiện có: ${now}.`) };
    });
    // Mô hình bỏ sót một ràng buộc có số: code ghi dòng kiểm thay vì hỏi lại.
    for (const id of checked) {
      if (constraintChecks.some((c) => c.elementId === id)) continue;
      const now = have.get(id) ?? '';
      if (o.option === '0') constraintChecks.push({ elementId: id, ...keepAsIs(id) });
      else constraintChecks.push({ elementId: id, ...((id === 'E1' && unpriced('Chưa có giá nguồn cho phương án này.')) || { verdict: 'unknown', note: `Chưa rõ phương án cần bao nhiêu; số hiện có: ${now}.`.slice(0, 300) }) });
    }
    return { ...o, constraintChecks };
  });
  if (flat) result.rejected.push({ elementId: 'F4', rule: 'unknown_with_figure' });
  if (firstStep) result.rejected.push({ elementId: 'F4', rule: 'ok_on_first_step' });
  const keptLines = keptKinds.map((k) => reviews.find((r) => r.directionKind === k && r.kept) as aop.KindReview);
  const dropped = reviews.filter((r) => !r.kept && !keptKinds.includes(r.directionKind) && reasonGrounded(r.line, digest));
  if (keptKinds.length + dropped.length < aop.DIRECTION_KINDS.length) result.rejected.push({ elementId: 'F4', rule: 'kinds_skipped' });
  const label = (k: aop.DirectionKind): string => aop.DIRECTION_KIND_LABELS[k];
  const head = `Giữ ${keptKinds.length} hướng đi: ${keptKinds.map(label).join(', ')}.`;
  // Tên các loại bỏ không bao giờ bị cắt; nếu chật thì rút dòng "vì sao chọn", lý do đầy đủ nằm ở kindsConsidered.
  const tail = dropped.length ? ` Đã xét và bỏ: ${dropped.map((r) => label(r.directionKind)).join(', ')} (lý do ở từng dòng).` : '';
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
    entries: judged,
    kindsConsidered: [...keptLines, ...dropped].slice(0, aop.DIRECTION_KINDS.length),
    basis: [...new Set([...(item.basis ?? []), ...basis])].slice(0, 20),
  });
}

const viNumber = (n: number): string => {
  const rounded = Math.round(n * 100) / 100;
  const [int, frac] = String(Math.abs(rounded)).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${rounded < 0 ? '-' : ''}${grouped}${frac ? `,${frac}` : ''}`;
};

/**
 * G7 là danh sách số cần theo dõi: mỗi số mang giá trị hiện tại có mặt trong các dòng đã có và nguồn của nó.
 * Mức lệch chịu được là của chủ nên ở đây không có; chữ của mục do code ghép, mỗi số ghi "chưa đặt mức",
 * không bao giờ "vượt mức hôm nay". Số nào không có trong các dòng đã có thì bỏ.
 */
function groundWatch(result: NormalizedSection, digest: string): void {
  const item = result.items.find((i) => i.elementId === 'G7');
  if (!item || item.status === 'missing') return;
  const figures = (item.figures ?? []).filter((f) => f.value !== undefined && numbersGrounded(String(f.value), digest));
  if (figures.length === 0 || !item.sources?.length) {
    replaceItem(result, 'G7', { elementId: 'G7', status: 'missing', summary: MISSING_G7 }, 'no_watch_figure');
    result.stats.downgraded += 1;
    return;
  }
  const lines = figures.slice(0, 8).map((f) => `• ${f.label}: hiện ${viNumber(f.value as number)} ${f.unit} (${f.period}); chưa đặt mức.`);
  replaceItem(result, 'G7', {
    ...item,
    figures: figures.slice(0, 8),
    summary: `Các số cần theo dõi, mỗi số kèm giá trị hiện tại có nguồn:\n${lines.join('\n')}\n${WATCH_NOTE}`.slice(0, 1200),
  });
}

/** Ids có dòng thật trong hồ sơ (không `missing`). */
export function knownIds(items: readonly aop.DossierItem[]): Set<aop.ElementId> {
  return new Set(items.filter((i) => i.status !== 'missing').map((i) => i.elementId));
}

/** Kiểm lượt tổng hợp: hướng đi, nguyên tắc, điểm xem lại. Chỉ thay đổi kết quả, không gọi gì ra ngoài. */
export function groundSynthesis(result: NormalizedSection, digest: string, items: readonly aop.DossierItem[]): void {
  groundDirections(result, knownIds(items), digest, items);
  groundRules(result);
  groundWatch(result, digest);
}

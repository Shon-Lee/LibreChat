import { aop } from 'librechat-data-provider';
import { guessedMoneyFacts, joinFactNames } from '../aop/evidence';
import { thresholdWords } from '../aop/companyBridge';

type CompanyT = aop.CompanyT;
type CompanyResult = aop.CompanyResult;
type ThresholdT = aop.ThresholdT;

/**
 * Quân sư theo từng tài liệu: mỗi tài liệu mở đầu bằng mục đích, hỏi một câu, rồi nhận xét từ chính
 * số của công ty và gợi ý tài liệu nên xem tiếp. Không tài liệu nào bắt phải làm theo thứ tự.
 */
export type DocTone = 'good' | 'watch' | 'neutral';

export type DocAction =
  | { kind: 'assume'; label: string; nodeId: string; value: number }
  | { kind: 'expand'; label: string; optionId: string; month: number }
  | { kind: 'scenario'; label: string; scenarioId: aop.ScenarioId }
  | { kind: 'risk'; label: string; riskId: string }
  | { kind: 'open'; label: string; artifactId: aop.ArtifactId }
  | { kind: 'ask'; label: string; text: string };

export interface DocNext {
  id: aop.ArtifactId;
  reason: string;
}

export interface DocAdvice {
  tone: DocTone;
  notes: string[];
  actions: DocAction[];
  next: DocNext | null;
}

export interface DocContext {
  company: CompanyT;
  result: CompanyResult;
  adapter: aop.ArchetypeAdapterT;
  scenarioId: aop.ScenarioId;
  impacts: aop.RiskImpact[];
  facts: Record<aop.FactKey, aop.FactEntry>;
  /** Thresholds whose limit the owner set; every other limit is the industry suggestion. */
  ownerThresholdIds?: readonly string[];
}

type Evidence = Pick<DocContext, 'facts' | 'ownerThresholdIds'>;

/** "anh/chị đặt" only for a limit the owner set; otherwise the app's suggestion says so. */
const cashLimitOwner = (ev: Evidence): string =>
  ev.ownerThresholdIds?.includes('t1') ? 'anh/chị đặt' : 'gợi ý theo ngành';

const ESTIMATE_SOURCE = /Ước|Mô phỏng|mẫu/i;
export const ESTIMATE_CHIP_LABEL = 'Không rõ, ước theo ngành giúp';

export const isEstimateSource = (source: string): boolean => ESTIMATE_SOURCE.test(source);

/** Thông tin gốc đang là số ước (theo ngành, mô phỏng từ website hoặc dữ liệu mẫu). */
export function countEstimatedFacts(facts: Record<aop.FactKey, aop.FactEntry>): number {
  return aop.QUESTION_ORDER.filter((k) => {
    const f = facts[k];
    return f != null && f.value !== null && f.value !== '' && isEstimateSource(f.source);
  }).length;
}

/** Tên ngắn không kèm số thứ tự bảng, dùng trong câu gợi ý. */
export const plainTitle = (id: aop.ArtifactId): string =>
  aop.getArtifactMeta(id).shortTitle.replace(/^\d+\.\s*/, '');

/** What moves revenue, in each trade's own words, for sheet 2's purpose line. */
const BRIDGE_DRIVERS: Record<aop.ArchetypeId, string> = {
  manufacturing_b2b: 'do giá bán, do sản lượng và do mặt hàng mới',
  trade_retail: 'do giá bán, do số đơn và do mặt hàng hoặc cửa hàng mới',
  service_education:
    'do học phí, do số học viên, do khóa học mới và do học phí thu trước chỉ ghi nhận dần theo tháng học',
  project_agency: 'do hợp đồng ký mới, hợp đồng mất, thay đổi phạm vi và dời đợt nghiệm thu',
  saas: 'do khách mới, khách nâng gói, khách hạ gói và khách rời bỏ',
};

export function docPurpose(id: aop.ArtifactId, adapter: aop.ArchetypeAdapterT): string {
  const { capacityName, outputUnit } = adapter.vocabulary;
  switch (id) {
    case 'today':
      return 'Màn này cho anh/chị biết công ty đang an toàn hay có chỗ sắp vượt ngưỡng, để biết việc nào cần xử lý ngay trong tuần.';
    case 'growth':
      return 'Tài liệu này cho biết doanh thu năm tới đến từ đâu, khách cũ mua thêm hay mảng mới, để anh/chị dồn sức bán hàng vào đúng chỗ.';
    case 'leaks':
      return 'Tài liệu này chỉ ra chỗ tiền và lãi đang thất thoát: thu tiền chậm, hàng bán lỗ, hao hụt. Anh/chị bịt chỗ lớn nhất trước.';
    case 'data-chat':
      return 'Đây là chỗ anh/chị hỏi thẳng con số, ví dụ khách trả chậm tối đa bao nhiêu ngày thì vẫn đủ tiền, và xem số nào đang là số ước.';
    case 'sheet-1':
      return `Bảng này cho biết mỗi mặt hàng hay dịch vụ lãi bao nhiêu trên từng ${outputUnit}, để anh/chị quyết giữ, tăng giá hay bớt dòng nào.`;
    case 'sheet-2':
      return `Bảng này tách phần doanh thu tăng giảm ${BRIDGE_DRIVERS[adapter.archetype]}, để anh/chị biết con số năm tới dựa vào điều gì.`;
    case 'sheet-3':
      return `Bảng này cho biết ${capacityName} có đủ cho kế hoạch bán không và tháng nào chạm trần, để anh/chị quyết có cần mở thêm công suất.`;
    case 'sheet-4':
      return 'Bảng này xếp việc của từng bộ phận theo tháng, để mọi người biết ai làm gì, khi nào và con số nào phải đạt.';
    case 'sheet-5':
      return 'Bảng này gom chi phí vận hành, quỹ lương và các khoản mua sắm lớn theo tháng, để anh/chị thấy khoản nào nặng nhất và tháng nào chi dồn.';
    case 'sheet-6':
      return 'Bảng này cho anh/chị biết tháng nào có thể thiếu tiền, để tính vay hay giãn chi trước khi kẹt.';
    case 'sheet-7':
      return 'Bảng này liệt kê những chuyện có thể xảy ra và đo xem nếu xảy ra thì lãi và tiền sụt bao nhiêu, để anh/chị chuẩn bị phương án trước.';
  }
}

const get = (r: CompanyResult, id: string, fallback = 0): number =>
  r.has(id) ? r.get(id) : fallback;

/** Tiền làm tròn: dưới 1 tỷ thì không lấy số lẻ, vì đây là số để xem hướng. */
const money = (dong: number, signed = false): string =>
  Math.abs(dong) >= 1e9
    ? aop.fmtMoney(dong, { signed })
    : aop.fmtMoney(dong, { digits: 0, signed });

const pct = (ratio: number): string => {
  const whole = Math.abs(ratio * 100 - Math.round(ratio * 100)) < 0.05;
  return aop.fmtPct(ratio, whole ? 0 : 1);
};

const fmtLimit = (value: number, unit: string): string =>
  unit === '%' || unit === 'ratio' ? pct(value) : aop.fmtByUnit(value, unit as aop.ValueUnit);

function clampedAction(
  company: CompanyT,
  nodeId: string,
  target: (current: number) => number,
  label: (next: number) => string,
): DocAction | null {
  const a = company.assumptions.find((x) => x.id === nodeId);
  if (!a) {
    return null;
  }
  const next = Math.min(a.max, Math.max(a.min, target(a.value)));
  if (Math.abs(next - a.value) < 1e-9) {
    return null;
  }
  return { kind: 'assume', label: label(next), nodeId, value: next };
}

interface CashView {
  runway: number;
  limit: number | null;
  lowMonth: number;
  monthsBelow: number;
  end: number;
  /** First month the balance goes under zero; 0 when it never does. */
  firstShort: number;
}

function cashView(company: CompanyT, r: CompanyResult): CashView {
  const t1 = company.thresholds.find((t) => t.id === 't1');
  const inMonths =
    t1 != null && (t1.unit === 'months' || t1.unit === 'month' || t1.unit === 'tháng');
  const limit = inMonths && Number.isFinite(t1.limit) ? t1.limit : null;
  const burn = get(r, 'cash.monthlyBurn');
  let lowMonth = 1;
  let low = Number.POSITIVE_INFINITY;
  let monthsBelow = 0;
  for (const k of aop.MONTHS) {
    const bal = get(r, aop.monthId('cash.balance', k));
    if (bal < low) {
      low = bal;
      lowMonth = k;
    }
    if (limit != null && burn > 0 && bal / burn < limit) {
      monthsBelow += 1;
    }
  }
  return {
    runway: get(r, 'cash.minRunwayMonths'),
    limit,
    lowMonth,
    monthsBelow,
    end: get(r, 'cash.end'),
    firstShort: get(r, 'cash.firstShortMonth'),
  };
}

/**
 * The one verdict on cash, read by the note and by the "what next" line so they never disagree.
 * `short`: a balance goes under zero (plain arithmetic). `unsure`: the money facts are guesses, so
 * no verdict, the same rule `thresholdVerdict` applies to the thresholds.
 */
type CashState = 'short' | 'unsure' | 'open' | 'below' | 'tight' | 'ok';

function cashState(c: CashView, ev: Evidence): CashState {
  if (c.runway < 0) {
    return 'short';
  }
  if (guessedMoneyFacts(ev.facts).length > 0) {
    return 'unsure';
  }
  if (c.limit == null) {
    return 'open';
  }
  if (c.runway < c.limit) {
    return 'below';
  }
  /** Còn dư dưới nửa tháng so với ngưỡng thì coi là sát. */
  return c.runway < c.limit + 0.5 ? 'tight' : 'ok';
}

/** A state that calls for action on cash; an estimate gives no such verdict. */
const needsCash = (s: CashState): boolean => s === 'short' || s === 'below' || s === 'tight';

/** Why to open the 12-month cash sheet, in the same words the cash note uses for the same state. */
function cashNextReason(c: CashView, state: CashState): string {
  if (state === 'short') {
    return `${aop.capFirst(aop.describeCashShort(c.firstShort))}, nên xem Tiền mặt 12 tháng để biết cần vay hay giãn chi.`;
  }
  const where = state === 'below' ? 'đang dưới ngưỡng' : 'đang sát ngưỡng';
  return `Tiền tháng ${c.lowMonth} ${where}, nên xem Tiền mặt 12 tháng để biết cần vay hay giãn chi.`;
}

/** "còn 120 triệu" or "thiếu 403,9 triệu": a negative balance is a shortfall, not a figure to show signed. */
const cashLeft = (end: number, approx = false): string =>
  `${end < 0 ? 'thiếu' : 'còn'}${approx ? ' khoảng' : ''} ${money(Math.abs(end))}`;

function breachedThresholds(company: CompanyT, r: CompanyResult): ThresholdT[] {
  return company.thresholds.filter((t) => r.has(`thr.${t.id}.ok`) && r.get(`thr.${t.id}.ok`) !== 1);
}

interface ThresholdRead {
  t: ThresholdT;
  value: number;
  ok: boolean;
  near: boolean;
}

/** Ngưỡng vận hành (bỏ ngưỡng tiền mặt và dòng tiền, đã có ghi chú riêng), kèm cờ sát ngưỡng 10%. */
function operatingThresholds(company: CompanyT, r: CompanyResult): ThresholdRead[] {
  return company.thresholds
    .filter((t) => t.id !== 't1' && t.unit !== 'đồng' && t.unit !== 'dong')
    .filter((t) => r.has(`thr.${t.id}.value`) && r.has(`thr.${t.id}.ok`))
    .map((t) => {
      const value = r.get(`thr.${t.id}.value`);
      const ok = r.get(`thr.${t.id}.ok`) === 1;
      const near = ok && (t.op === '<=' ? value >= t.limit * 0.9 : value <= t.limit * 1.1);
      return { t, value, ok, near };
    });
}

function thresholdNote(x: ThresholdRead): string {
  const label = aop.capFirst(x.t.label);
  const shown = fmtLimit(x.value, x.t.unit);
  const limit = fmtLimit(x.t.limit, x.t.unit);
  if (shown === limit) {
    return x.ok
      ? `${label} đang ngang ngưỡng ${limit}.`
      : `${label} vượt ngưỡng ${limit} một chút.`;
  }
  return `${label} đang ${shown}, ${x.ok ? 'sát' : 'vượt'} ngưỡng ${limit}.`;
}

/** Nút thử đưa chỉ số về phía an toàn, chỉ khi chỉ số đó là một giả định sửa được. */
function thresholdFix(company: CompanyT, x: ThresholdRead): DocAction | null {
  const lower = x.t.op === '<=';
  const target = !x.ok ? x.t.limit : lower ? x.t.limit * 0.8 : x.t.limit * 1.15;
  const rounded = Math.round(target * 100) / 100;
  const label = x.t.label.toLowerCase();
  return clampedAction(
    company,
    x.t.nodeId,
    () => rounded,
    (next) => (lower ? `Thử hạ ${label} về ${pct(next)}` : `Thử đưa ${label} lên ${pct(next)}`),
  );
}

function losingItems(company: CompanyT, r: CompanyResult) {
  return company.items
    .map((it) => ({ name: it.name, margin: get(r, `item.${aop.itemKey(it.id)}.unitMargin`) }))
    .filter((x) => x.margin < 0)
    .sort((a, b) => a.margin - b.margin);
}

function collectionDays(company: CompanyT) {
  const plan = company.assumptions.find((a) => a.id === 'dso_days');
  if (!plan) {
    return null;
  }
  const current = company.assumptions.find((a) => a.id === 'dso_days_current');
  return { plan: Math.round(plan.value), current: Math.round(current?.value ?? plan.value) };
}

const GOAL_SEEK_QUESTION = 'Khách trả tiền trong bao nhiêu ngày thì vẫn giữ được ngưỡng tiền mặt?';
const ASK_GOAL_SEEK: DocAction = {
  kind: 'ask',
  label: 'Hỏi: khách trả chậm tối đa bao lâu?',
  text: GOAL_SEEK_QUESTION,
};

function cashNote(c: CashView, ev: Evidence): string {
  const note = cashRunwayNote(c, ev, cashState(c, ev));
  return guessedMoneyFacts(ev.facts).length > 0 ? `${note.slice(0, -1)} (tính từ số ước).` : note;
}

function cashRunwayNote(c: CashView, ev: Evidence, state: CashState): string {
  if (state === 'short') {
    return `${aop.capFirst(aop.describeCashShort(c.firstShort))}, thấp nhất vào tháng ${c.lowMonth}.`;
  }
  if (state === 'unsure' || c.limit == null) {
    return `Tháng ${c.lowMonth} tiền xuống thấp nhất, đủ chi ${aop.fmtMonths(c.runway)}.`;
  }
  const limit = aop.fmtMonths(c.limit);
  const rounded = aop.fmtMonths(c.runway) === limit;
  const owner = cashLimitOwner(ev);
  if (c.runway < c.limit) {
    return rounded
      ? `Tháng ${c.lowMonth} tiền đủ chi gần ${limit}, hụt ngưỡng ${owner} một chút.`
      : `Tháng ${c.lowMonth} tiền chỉ còn đủ chi ${aop.fmtMonths(c.runway)}, dưới ngưỡng ${limit} ${owner}.`;
  }
  if (state === 'tight') {
    return rounded
      ? `Tháng ${c.lowMonth} tiền xuống thấp nhất, đủ chi vừa đúng ngưỡng ${limit}.`
      : `Tháng ${c.lowMonth} tiền xuống thấp nhất, đủ chi ${aop.fmtMonths(c.runway)}, chỉ dư ${aop.fmtMonths(c.runway - c.limit)} so với ngưỡng.`;
  }
  return `Tháng thấp nhất (tháng ${c.lowMonth}) tiền vẫn đủ chi ${aop.fmtMonths(c.runway)}, trên ngưỡng ${aop.fmtMonths(c.limit)}.`;
}

/** Rút kỳ thu tiền khoảng 1/5, tối đa 7 ngày, để gợi ý vừa sức với ngành. */
function shortenCollection(company: CompanyT): DocAction | null {
  return clampedAction(
    company,
    'dso_days',
    (v) => Math.round(v - Math.min(7, Math.max(1, Math.round(v * 0.2)))),
    (next) => `Thử khách trả sau ${aop.fmtNumber(next, 0)} ngày`,
  );
}

function adviseToday(ctx: DocContext): DocAdvice {
  const { company, result } = ctx;
  const cash = cashView(company, result);
  const breached = breachedThresholds(company, result);
  const total = company.thresholds.length;
  const guessed = guessedMoneyFacts(ctx.facts);
  const notes: string[] = [];
  if (guessed.length > 0) {
    notes.push(
      `Chưa đủ số để kết luận ${total} ngưỡng an toàn hay không: ${joinFactNames(guessed)} đang là số ước.`,
    );
  } else if (breached.length > 0) {
    notes.push(
      `Đang vượt ${breached.length}/${total} ngưỡng: ${breached.map((t) => t.label.toLowerCase()).join(', ')}.`,
    );
  } else {
    notes.push(`Cả ${total}/${total} ngưỡng an toàn đang đạt.`);
  }
  notes.push(cashNote(cash, ctx));
  const state = cashState(cash, ctx);
  const tightCash = needsCash(state);
  const actions: DocAction[] = [];
  const fixable = operatingThresholds(company, result)
    .filter((x) => !x.ok)
    .map((x) => thresholdFix(company, x))
    .find((a): a is DocAction => a != null);
  if (fixable) {
    actions.push(fixable);
  }
  if (tightCash) {
    const faster = shortenCollection(company);
    if (faster) {
      actions.push(faster);
    }
  }
  actions.push({ kind: 'open', label: 'Xem tháng nào kẹt tiền', artifactId: 'sheet-6' });
  actions.push({ kind: 'open', label: 'Xem rủi ro nào làm vượt ngưỡng', artifactId: 'sheet-7' });
  let tone: DocTone = breached.length > 0 || tightCash ? 'watch' : 'good';
  if (guessed.length > 0) {
    tone = 'neutral';
  }
  const next: DocNext = tightCash
    ? { id: 'sheet-6', reason: cashNextReason(cash, state) }
    : state === 'unsure'
      ? {
          id: 'sheet-6',
          reason: 'Nên xem Tiền mặt 12 tháng để biết tháng nào tiền xuống thấp nhất.',
        }
      : breached.length > 0 && guessed.length === 0
        ? {
            id: 'leaks',
            reason: `Đang vượt ngưỡng ${breached[0].label.toLowerCase()}, nên xem Rò rỉ lợi nhuận.`,
          }
        : {
            id: 'growth',
            reason:
              guessed.length > 0
                ? 'Nên xem doanh thu năm tới đến từ đâu.'
                : 'Các ngưỡng đang ổn, nên xem doanh thu năm tới đến từ đâu.',
          };
  return { tone, notes, actions, next };
}

function adviseGrowth(ctx: DocContext): DocAdvice {
  const { company, result, adapter, scenarioId } = ctx;
  const base = get(result, 'bridge.base');
  const revenue = get(result, 'pl.revenue');
  const change = revenue - base;
  const notes: string[] = [];
  if (base > 0) {
    notes.push(
      `Doanh thu kế hoạch ${money(revenue)}, ${change >= 0 ? 'tăng' : 'giảm'} ${pct(Math.round((Math.abs(change) / base) * 100) / 100)} so với năm trước (${money(base)}).`,
    );
  } else {
    notes.push(`Doanh thu kế hoạch ${money(revenue)}.`);
  }
  const peak = get(result, 'capacity.peakUtil');
  const capName = adapter.vocabulary.capacityName;
  const crowded = peak >= 0.9;
  if (crowded) {
    notes.push(
      `Tháng cao điểm đã dùng tới ${aop.fmtPct(peak, 0)} ${capName}, bán thêm sẽ sớm chạm trần.`,
    );
  } else if (peak > 0) {
    notes.push(`Tháng cao điểm mới dùng ${aop.fmtPct(peak, 0)} ${capName}, còn chỗ để bán thêm.`);
  }
  const actions: DocAction[] = [];
  const more = clampedAction(
    company,
    'existing_growth_delta',
    (v) => v + 0.05,
    (next) =>
      `Thử khách cũ ${next >= 0 ? 'tăng' : 'giảm'} ${aop.fmtPct(Math.abs(next), 0)} sản lượng`,
  );
  if (more) {
    actions.push(more);
  }
  actions.push(
    scenarioId !== 'stretch'
      ? { kind: 'scenario', label: 'Xem kịch bản Bứt phá', scenarioId: 'stretch' }
      : { kind: 'scenario', label: 'Về kịch bản Chuẩn', scenarioId: 'base' },
  );
  actions.push({ kind: 'open', label: `Xem ${capName} có đủ không`, artifactId: 'sheet-3' });
  return {
    tone: crowded || change < 0 ? 'watch' : 'good',
    notes,
    actions,
    next: crowded
      ? {
          id: 'sheet-3',
          reason: `${aop.capFirst(capName)} đã dùng ${aop.fmtPct(peak, 0)} lúc cao điểm, nên xem Công suất trước khi đẩy bán.`,
        }
      : { id: 'sheet-2', reason: 'Nên xem phần tăng đến từ giá hay từ số lượng.' },
  };
}

function adviseLeaks(ctx: DocContext): DocAdvice {
  const { company, result, adapter } = ctx;
  const unit = adapter.vocabulary.outputUnit;
  const found: Array<{ text: string; thr?: ThresholdRead }> = [];
  const actions: DocAction[] = [];
  let tone: DocTone = 'good';

  const ops = operatingThresholds(company, result);
  for (const thr of ops.filter((x) => !x.ok)) {
    found.push({ text: thresholdNote(thr), thr });
    tone = 'watch';
  }

  const days = collectionDays(company);
  if (days) {
    const perDay = get(result, 'pl.revenue') / 365;
    if (days.current > days.plan) {
      found.push({
        text: `Khách đang trả sau ${days.current} ngày, kế hoạch rút về ${days.plan} ngày. Mỗi ngày rút được giữ lại khoảng ${money(perDay)} trong tài khoản.`,
      });
      tone = 'watch';
    } else {
      found.push({
        text: `Khách trả sau ${days.plan} ngày. Mỗi ngày rút thêm giữ lại khoảng ${money(perDay)} trong tài khoản.`,
      });
    }
  }

  const losing = losingItems(company, result);
  if (losing.length > 0) {
    const worst = losing[0];
    found.push({
      text: `${losing.length} mặt hàng đang lỗ trên từng ${unit}, nặng nhất là "${worst.name}" (lỗ ${money(Math.abs(worst.margin))} mỗi ${unit}).`,
    });
    tone = 'watch';
  }
  for (const thr of ops.filter((x) => x.near)) {
    found.push({ text: thresholdNote(thr), thr });
    tone = 'watch';
  }
  const shown = found.slice(0, 3);
  const notes =
    shown.length > 0
      ? shown.map((n) => n.text)
      : [
          `Chưa thấy chỗ rò lớn: không mặt hàng nào lỗ trên từng ${unit}, các ngưỡng vận hành còn xa.`,
        ];

  // Chỉ gợi ý sửa chỉ số đang hiện trong nhận xét, để nút bấm luôn khớp với điều vừa đọc.
  const fix = shown
    .map((n) => (n.thr ? thresholdFix(company, n.thr) : null))
    .find((a): a is DocAction => a != null);
  if (fix) {
    actions.push(fix);
  }
  const faster = days ? shortenCollection(company) : null;
  if (faster) {
    actions.push(faster);
  }
  if (losing.length > 0) {
    actions.push({ kind: 'open', label: 'Xem mặt hàng đang lỗ', artifactId: 'sheet-1' });
  }
  if (days) {
    actions.push(ASK_GOAL_SEEK);
  }
  return {
    tone,
    notes: notes.slice(0, 3),
    actions,
    next:
      losing.length > 0
        ? {
            id: 'sheet-1',
            reason: `"${losing[0].name}" đang lỗ trên từng ${unit}, nên xem Danh mục hàng bán.`,
          }
        : days
          ? {
              id: 'sheet-6',
              reason: 'Kỳ thu tiền quyết định tháng nào kẹt tiền, nên xem Tiền mặt 12 tháng.',
            }
          : { id: 'sheet-5', reason: 'Nên xem chi phí và nhân sự để tìm khoản chi có thể giảm.' },
  };
}

function adviseDataChat(ctx: DocContext): DocAdvice {
  const { company, result, facts } = ctx;
  const estimated = countEstimatedFacts(facts);
  const total = aop.QUESTION_ORDER.length;
  const notes: string[] = [];
  if (estimated > 0) {
    notes.push(
      `${estimated}/${total} thông tin gốc đang là số ước theo ngành. Thay bằng số thật thì mọi tài liệu sát hơn.`,
    );
  } else {
    notes.push(`Cả ${total}/${total} thông tin gốc là số anh/chị cung cấp.`);
  }
  notes.push(cashNote(cashView(company, result), ctx));
  const actions: DocAction[] = [];
  if (collectionDays(company)) {
    actions.push(ASK_GOAL_SEEK);
  }
  actions.push({ kind: 'open', label: 'Xem Tiền mặt 12 tháng', artifactId: 'sheet-6' });
  actions.push({
    kind: 'open',
    label: `Xem ${thresholdWords(company)} hôm nay`,
    artifactId: 'today',
  });
  return {
    tone: estimated > 0 ? 'neutral' : 'good',
    notes,
    actions,
    next: { id: 'today', reason: `Nên xem ${thresholdWords(company)} với bộ số hiện tại.` },
  };
}

function adviseItems(ctx: DocContext): DocAdvice {
  const { company, result, adapter } = ctx;
  const unit = adapter.vocabulary.outputUnit;
  const ranked = company.items
    .map((it) => ({ name: it.name, margin: get(result, `item.${aop.itemKey(it.id)}.unitMargin`) }))
    .sort((a, b) => b.margin - a.margin);
  const losing = ranked.filter((x) => x.margin < 0);
  const notes: string[] = [];
  if (ranked.length > 0 && ranked[0].margin > 0) {
    notes.push(`Lãi nhất là "${ranked[0].name}", khoảng ${money(ranked[0].margin)} mỗi ${unit}.`);
  }
  if (losing.length > 0) {
    const worst = losing[losing.length - 1];
    notes.push(
      `${losing.length} dòng đang lỗ: "${worst.name}" lỗ ${money(Math.abs(worst.margin))} mỗi ${unit}.`,
    );
  } else {
    notes.push(`Không dòng nào lỗ trên từng ${unit}.`);
  }
  const actions: DocAction[] = [];
  const raise = clampedAction(
    company,
    'price_delta',
    (v) => v + 0.03,
    (next) => `Thử giá bán ${next >= 0 ? 'tăng' : 'giảm'} ${aop.fmtPct(Math.abs(next), 0)}`,
  );
  if (raise) {
    actions.push(raise);
  }
  actions.push({ kind: 'open', label: 'Xem chỗ rò lợi nhuận', artifactId: 'leaks' });
  actions.push({ kind: 'open', label: 'Xem vì sao doanh thu đổi', artifactId: 'sheet-2' });
  return {
    tone: losing.length > 0 ? 'watch' : 'good',
    notes,
    actions,
    next:
      losing.length > 0
        ? {
            id: 'leaks',
            reason: 'Có dòng đang lỗ, nên xem Rò rỉ lợi nhuận để biết bịt chỗ nào trước.',
          }
        : { id: 'sheet-2', reason: 'Nên xem doanh thu năm tới tăng nhờ giá hay nhờ số lượng.' },
  };
}

function adviseBridge(ctx: DocContext): DocAdvice {
  const { company, result, adapter, scenarioId } = ctx;
  const base = get(result, 'bridge.base');
  const total = get(result, 'bridge.total');
  const parts = aop.BRIDGE_COMPONENTS[adapter.bridgeKind]
    .map((c) => ({ c, v: get(result, `bridge.${c}`) }))
    .filter((p) => Math.abs(p.v) > 0)
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const notes: string[] = [];
  const share = base > 0 ? ` (${pct(Math.round((Math.abs(total) / base) * 100) / 100)})` : '';
  notes.push(
    `Doanh thu ${total >= 0 ? 'tăng' : 'giảm'} ${money(Math.abs(total))} so với năm trước${share}.`,
  );
  if (parts.length > 0) {
    const top = parts[0];
    const part = total !== 0 ? Math.abs(top.v / total) : 0;
    const partText = part > 0 && part <= 1 ? `, khoảng ${aop.fmtPct(part, 0)} phần thay đổi` : '';
    notes.push(
      `Phần lớn nhất ${aop.bridgeLabel(top.c, adapter.archetype, company.sector).toLowerCase()}: ${money(top.v, true)}${partText}.`,
    );
  }
  const actions: DocAction[] = [];
  if (scenarioId !== 'conservative') {
    actions.push({
      kind: 'scenario',
      label: 'Xem kịch bản Thận trọng',
      scenarioId: 'conservative',
    });
  }
  if (scenarioId !== 'stretch') {
    actions.push({ kind: 'scenario', label: 'Xem kịch bản Bứt phá', scenarioId: 'stretch' });
  }
  if (scenarioId !== 'base') {
    actions.push({ kind: 'scenario', label: 'Về kịch bản Chuẩn', scenarioId: 'base' });
  }
  actions.push({ kind: 'open', label: 'Xem thị trường và tăng trưởng', artifactId: 'growth' });
  return {
    tone: total >= 0 ? 'good' : 'watch',
    notes,
    actions,
    next: { id: 'sheet-3', reason: 'Bán thêm cần đủ công suất, nên xem Công suất 3 kịch bản.' },
  };
}

function adviseCapacity(ctx: DocContext): DocAdvice {
  const { company, result, adapter } = ctx;
  const { capacityName: capName, order, outputUnit } = adapter.vocabulary;
  const peak = get(result, 'capacity.peakUtil');
  const breachMonths = get(result, 'capacity.breachMonths');
  const firstBreach = Math.round(get(result, 'capacity.firstBreachMonth'));
  const opt = company.capacity.expandOptions[0];
  const optMonth = opt ? Math.round(get(result, aop.expandId(opt.id))) : 0;
  const scheduled = optMonth >= 1 && optMonth <= 12;
  const notes: string[] = [];
  const actions: DocAction[] = [];
  let tone: DocTone = 'good';
  if (breachMonths > 0) {
    tone = 'watch';
    notes.push(
      `${aop.capFirst(capName)} vượt trần ${aop.fmtNumber(breachMonths, 0)} tháng, bắt đầu từ tháng ${firstBreach}; lỡ ${aop.fmtNumber(get(result, 'capacity.blockedUnits'), 0)} ${outputUnit}.`,
    );
  } else if (peak >= 0.9) {
    tone = 'watch';
    notes.push(
      `Tháng cao điểm dùng tới ${aop.fmtPct(peak, 0)} ${capName}, gần như không còn chỗ cho ${order} tăng thêm.`,
    );
  } else {
    notes.push(`Tháng cao điểm dùng ${aop.fmtPct(peak, 0)} ${capName}, còn dư cho kế hoạch bán.`);
  }
  if (opt) {
    if (scheduled) {
      notes.push(`Đã đặt "${opt.name}" giải ngân tháng ${optMonth}, chi ${money(opt.capex)}.`);
      actions.push({
        kind: 'expand',
        label: 'Thử chưa mở rộng năm nay',
        optionId: opt.id,
        month: 0,
      });
    } else if (tone === 'watch') {
      const target = breachMonths > 0 ? firstBreach - opt.leadMonths : 4;
      const month = Math.min(12, Math.max(1, target));
      actions.push({
        kind: 'expand',
        label: `Thử mở "${opt.name}" tháng ${month}`,
        optionId: opt.id,
        month,
      });
    }
  }
  actions.push({ kind: 'scenario', label: 'Xem khi bán vượt kế hoạch', scenarioId: 'stretch' });
  actions.push({ kind: 'open', label: 'Xem tiền mặt nếu đầu tư', artifactId: 'sheet-6' });
  return {
    tone,
    notes,
    actions,
    next:
      scheduled && opt
        ? {
            id: 'sheet-6',
            reason: `Khoản mở công suất ${money(opt.capex)} chi vào tháng ${optMonth}, nên xem tiền mặt tháng đó.`,
          }
        : { id: 'sheet-5', reason: 'Nên xem chi phí và nhân sự cần để chạy kế hoạch này.' },
  };
}

function adviseCalendar(ctx: DocContext): DocAdvice {
  const { company } = ctx;
  const q1 = company.calendar.filter((c) => c.startMonth <= 3);
  const priority = company.calendar.find((c) => c.id === 'c_q1_priority');
  const depts = new Set(company.calendar.map((c) => c.dept));
  const notes: string[] = [
    `Cả năm có ${company.calendar.length} việc phối hợp của ${depts.size} bộ phận, ${q1.length} việc bắt đầu trong quý 1.`,
  ];
  if (priority) {
    notes.push(`Ưu tiên số 1 quý 1: "${priority.label}" (${priority.dept}).`);
  } else if (q1.length === 0) {
    notes.push('Quý 1 chưa có việc nào, nên đặt một ưu tiên để các bộ phận khởi động cùng nhau.');
  }
  return {
    tone: q1.length === 0 ? 'watch' : 'neutral',
    notes,
    actions: [
      { kind: 'open', label: `Xem ${thresholdWords(company)} hôm nay`, artifactId: 'today' },
      { kind: 'open', label: 'Xem chi phí và nhân sự', artifactId: 'sheet-5' },
    ],
    next: { id: 'sheet-5', reason: 'Mỗi việc cần người và tiền, nên xem Chi phí và nhân sự.' },
  };
}

function adviseCosts(ctx: DocContext): DocAdvice {
  const { company, result } = ctx;
  const headcount = get(result, 'staff.headcount');
  const payroll = get(result, 'staff.payroll');
  const opex = get(result, 'pl.opex');
  const capex = get(result, 'capex.total');
  const share = opex > 0 ? `, chiếm ${aop.fmtPct(payroll / opex, 0)} chi phí vận hành` : '';
  const notes: string[] = [
    `Cuối năm ${aop.fmtNumber(headcount, 0)} người, quỹ lương ${money(payroll)}${share}.`,
    capex > 0
      ? `Mua sắm tài sản lớn trong năm ${money(capex)}.`
      : 'Chưa có khoản mua sắm tài sản lớn nào trong năm.',
  ];
  const input = company.assumptions.find((a) => a.id === 'input_cost_delta');
  if (input && input.value > 0) {
    notes.push(`Đang dự phòng giá đầu vào tăng ${aop.fmtPct(input.value, 0)}.`);
  }
  const actions: DocAction[] = [];
  const shock = clampedAction(
    company,
    'input_cost_delta',
    (v) => v + 0.06,
    (next) => `Thử giá đầu vào tăng ${aop.fmtPct(next, 0)}`,
  );
  if (shock) {
    actions.push(shock);
  }
  const raise = clampedAction(
    company,
    'payroll_delta',
    (v) => v + 0.05,
    (next) => `Thử tăng lương ${aop.fmtPct(next, 0)}`,
  );
  if (raise) {
    actions.push(raise);
  }
  actions.push({ kind: 'open', label: 'Xem tiền mặt 12 tháng', artifactId: 'sheet-6' });
  return {
    tone: 'neutral',
    notes,
    actions,
    next: {
      id: 'sheet-6',
      reason: 'Chi phí và lương quyết định tiền mỗi tháng, nên xem Tiền mặt 12 tháng.',
    },
  };
}

function adviseCash(ctx: DocContext): DocAdvice {
  const { company, result } = ctx;
  const cash = cashView(company, result);
  const state = cashState(cash, ctx);
  const notes: string[] = [cashNote(cash, ctx)];
  if (cash.limit != null && cash.monthsBelow > 0 && (state === 'below' || state === 'tight')) {
    notes.push(`${cash.monthsBelow}/12 tháng tiền xuống dưới ngưỡng ${aop.fmtMonths(cash.limit)}.`);
  }
  const guessed = guessedMoneyFacts(ctx.facts);
  notes.push(
    guessed.length > 0
      ? `Cuối năm ${cashLeft(cash.end, true)}, lãi ròng cả năm ước ${money(get(result, 'pl.net'))}, vì ${joinFactNames(guessed)} đang là số ước.`
      : `Cuối năm ${cashLeft(cash.end)}, lãi ròng cả năm ${money(get(result, 'pl.net'))}.`,
  );
  const tight = needsCash(state) || (state !== 'unsure' && cash.monthsBelow > 0);
  const days = collectionDays(company);
  const actions: DocAction[] = [];
  const faster = tight ? shortenCollection(company) : null;
  if (faster) {
    actions.push(faster);
  }
  if (days) {
    actions.push(ASK_GOAL_SEEK);
  }
  actions.push({ kind: 'open', label: 'Thử rủi ro nặng nhất', artifactId: 'sheet-7' });
  actions.push({ kind: 'open', label: 'Xem chi phí có thể giãn', artifactId: 'sheet-5' });
  return {
    tone: tight ? 'watch' : state === 'unsure' ? 'neutral' : 'good',
    notes,
    actions,
    next: tight
      ? days
        ? {
            id: 'leaks',
            reason: `Thu tiền sớm hơn là cách nhanh nhất để đỡ tháng ${cash.lowMonth}, nên xem Rò rỉ lợi nhuận.`,
          }
        : {
            id: 'sheet-5',
            reason: `Giãn chi là cách đỡ tháng ${cash.lowMonth}, nên xem Chi phí và nhân sự.`,
          }
      : {
          id: 'sheet-7',
          reason:
            state === 'unsure'
              ? 'Nên thử xem rủi ro nào có thể làm kẹt tiền.'
              : 'Tiền đang đủ, nên thử xem rủi ro nào có thể làm kẹt.',
        },
  };
}

function adviseRisks(ctx: DocContext): DocAdvice {
  const { company, impacts } = ctx;
  const risks = impacts.filter((x) => x.kind === 'risk').sort((a, b) => a.netImpact - b.netImpact);
  const on = company.riskOpps.filter((r) => r.on);
  const notes: string[] = [];
  const actions: DocAction[] = [];
  const worst = risks[0];
  if (worst && worst.netImpact < 0) {
    const runway =
      worst.runwayImpact < 0
        ? `, tiền đủ chi giảm ${aop.fmtMonths(Math.abs(worst.runwayImpact))}`
        : '';
    notes.push(
      `Nặng nhất là "${worst.title}": nếu xảy ra, lãi ròng giảm ${money(Math.abs(worst.netImpact))}${runway}.`,
    );
    actions.push({
      kind: 'risk',
      label: worst.on ? 'Tắt rủi ro nặng nhất' : 'Bật thử rủi ro nặng nhất',
      riskId: worst.id,
    });
  } else {
    notes.push(`Có ${risks.length} rủi ro trong danh sách, chưa cái nào làm giảm lãi.`);
  }
  notes.push(
    on.length > 0
      ? `Đang bật ${on.length} mục, số trên các tài liệu đã tính cả các mục này.`
      : 'Chưa bật mục nào, số trên các tài liệu là khi mọi việc diễn ra như kế hoạch.',
  );
  actions.push({ kind: 'open', label: 'Xem ngưỡng nào bị vượt', artifactId: 'today' });
  actions.push({ kind: 'open', label: 'Xem tiền mặt 12 tháng', artifactId: 'sheet-6' });
  return {
    tone: on.some((r) => r.kind === 'risk') ? 'watch' : 'neutral',
    notes,
    actions,
    next: {
      id: 'today',
      reason: `Nên xem ${thresholdWords(company)} để biết rủi ro nào làm vượt ngưỡng.`,
    },
  };
}

const ADVISORS: Record<aop.ArtifactId, (ctx: DocContext) => DocAdvice> = {
  today: adviseToday,
  growth: adviseGrowth,
  leaks: adviseLeaks,
  'data-chat': adviseDataChat,
  'sheet-1': adviseItems,
  'sheet-2': adviseBridge,
  'sheet-3': adviseCapacity,
  'sheet-4': adviseCalendar,
  'sheet-5': adviseCosts,
  'sheet-6': adviseCash,
  'sheet-7': adviseRisks,
};

const FALLBACK_OPEN: readonly aop.ArtifactId[] = ['sheet-6', 'today', 'sheet-7', 'sheet-1'];

/** Nhận xét 1 đến 3 dòng, 2 đến 3 lựa chọn bấm được, và một tài liệu nên xem tiếp. */
export function adviseDoc(id: aop.ArtifactId, ctx: DocContext): DocAdvice {
  const advice = ADVISORS[id](ctx);
  const actions = advice.actions.filter((a) => a.kind !== 'open' || a.artifactId !== id);
  for (const target of [advice.next?.id, ...FALLBACK_OPEN]) {
    if (actions.length >= 2) {
      break;
    }
    if (
      !target ||
      target === id ||
      actions.some((a) => a.kind === 'open' && a.artifactId === target)
    ) {
      continue;
    }
    actions.push({ kind: 'open', label: `Xem ${plainTitle(target)}`, artifactId: target });
  }
  return { ...advice, notes: advice.notes.slice(0, 3), actions: actions.slice(0, 3) };
}

const BUILD_ANSWER = /^Tôi đã mở ".*" ngay bên phải \(doanh thu/;
const OPENED_PREFIX = /^Tôi đã mở ".*" bên phải và tính trực tiếp câu hỏi của anh\/chị: /;
const FLOW_PREFIXES = ['Đang dựng "', 'Đã xác nhận', 'Đã đủ 8/8 thông tin đầu vào'];

/**
 * Lượt trò chuyện do luồng dựng sinh ra (mở tài liệu, trả lời câu hỏi, chốt). Màn quân sư vẽ lại các
 * bước này từ trạng thái tài liệu, nên ẩn chúng khỏi phần trò chuyện tự do.
 */
export function isFlowTurn(turns: readonly aop.StudioChatTurn[], idx: number): boolean {
  const turn = turns[idx];
  if (turn.role === 'advisor') {
    return BUILD_ANSWER.test(turn.text) || FLOW_PREFIXES.some((p) => turn.text.startsWith(p));
  }
  const after = turns[idx + 1];
  return after != null && after.role === 'advisor' && BUILD_ANSWER.test(after.text);
}

/** Bỏ câu dẫn "Tôi đã mở ... bên phải" khỏi câu trả lời dò ngược, giữ phần số. */
export function cleanAdvisorText(text: string): string {
  return OPENED_PREFIX.test(text) ? aop.capFirst(text.replace(OPENED_PREFIX, '')) : text;
}

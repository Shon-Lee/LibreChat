import { useEffect, useRef, useState } from 'react';
import { aop } from 'librechat-data-provider';
import { Download, FileCheck2 } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import type { AopSheetIndex } from './GraphProvider';
import type { CompanyT } from './companyBridge';
import type { MoneyScale } from './rounding';
import { apportion, formatPctSteps, formatSteps, pickScale, stepOf, toSteps } from './rounding';
import { buildSheetDelimited, CASH_ROW_LABELS, capexRows, sixPLabel } from './companyBridge';
import { formatNodeValue, useAopGraph } from './GraphProvider';
import { triggerTextDownload } from './ChallengeBox';
import ThresholdState from './ThresholdState';
import NodeNumber from './NodeNumber';

type CalendarItem = CompanyT['calendar'][number];
type ThresholdItem = CompanyT['thresholds'][number];

export const SHEET_TABS: Array<{ index: AopSheetIndex; short: string; title: string }> = [
  {
    index: 1,
    short: '1. Danh mục',
    title: 'Bảng 1: Danh mục hàng bán, dịch vụ và lãi trên từng đơn vị',
  },
  {
    index: 2,
    short: '2. Vì sao doanh thu thay đổi',
    title: 'Bảng 2: Vì sao doanh thu tăng hay giảm so với năm trước',
  },
  {
    index: 3,
    short: '3. Công suất',
    title: 'Bảng 3: So sánh 3 kịch bản và giới hạn công suất thực tế',
  },
  {
    index: 4,
    short: '4. Lịch 12 tháng',
    title: 'Bảng 4: Rút kinh nghiệm năm cũ và lịch phối hợp 12 tháng',
  },
  {
    index: 5,
    short: '5. Chi phí và nhân sự',
    title: 'Bảng 5: Chi vận hành hằng năm, mua sắm tài sản và nhân sự',
  },
  {
    index: 6,
    short: '6. Lãi lỗ và tiền',
    title: 'Bảng 6: Đối chiếu bản chốt đầu năm với dự báo lãi lỗ và tiền mặt 12 tháng',
  },
  { index: 7, short: '7. Rủi ro và ngưỡng', title: 'Bảng 7: Các rủi ro, cơ hội và ngưỡng an toàn' },
];

/** Sheet 7's title names however many thresholds the company actually has. */
const sheetTitle = (index: AopSheetIndex, title: string, thresholdCount: number): string =>
  index === 7 ? `Bảng 7: Các rủi ro, cơ hội và ${thresholdCount} ngưỡng an toàn` : title;

/** Matches the quarter-1 priority whether it came from the chat answer, a file or a template. */
const Q1_PRIORITY_LABEL = /^(trọng tâm|ưu tiên)( phối hợp)? quý 1\b/i;

export function findQ1Priority(
  calendar: CalendarItem[],
): { activity: CalendarItem; chosen: boolean } | null {
  const chosen = calendar.find(
    (c) => c.id === 'c_q1_priority' || Q1_PRIORITY_LABEL.test(c.label.trim()),
  );
  if (chosen) {
    return { activity: chosen, chosen: true };
  }
  const earliest = calendar
    .filter((c) => clampMonth(c.startMonth) <= 3)
    .sort((a, b) => clampMonth(a.startMonth) - clampMonth(b.startMonth))[0];
  return earliest ? { activity: earliest, chosen: false } : null;
}

export const clampMonth = (m: number): number =>
  Number.isFinite(m) ? Math.min(12, Math.max(1, Math.round(m))) : 1;

/**
 * Grid segments for a calendar bar. An activity that ends before it starts runs over the
 * year end (for example month 11 to month 2), so it is drawn as two pieces.
 */
export function calendarSegments(startMonth: number, endMonth: number): Array<[number, number]> {
  const start = clampMonth(startMonth);
  const end = clampMonth(endMonth);
  return end >= start
    ? [[start, end]]
    : [
        [start, 12],
        [1, end],
      ];
}

/** "tháng 3 đến tháng 5"; an activity that crosses the year end says so. */
export function monthSpanText(act: Pick<CalendarItem, 'startMonth' | 'endMonth'>): string {
  const start = clampMonth(act.startMonth);
  const end = clampMonth(act.endMonth);
  if (start === end) {
    return `tháng ${start}`;
  }
  return end > start
    ? `tháng ${start} đến tháng ${end}`
    : `tháng ${start} đến tháng ${end} năm sau`;
}

/** Rounds an industry estimate to two significant digits so it does not look measured. */
export function roundEstimate(n: number): number {
  const abs = Math.abs(n);
  if (abs < 100) {
    return Math.round(n);
  }
  const step = 10 ** (Math.floor(Math.log10(abs)) - 1);
  return Math.round(n / step) * step;
}

/** Reads a Vietnamese-typed threshold ("2,5", "12,55", "1.000"); null when empty or invalid. */
export function parseThresholdInput(raw: string): number | null {
  if (!raw.trim()) {
    return null;
  }
  return aop.parseVietnameseNumber(raw);
}

const formatThresholdDraft = (value: number): string =>
  String(Math.round(value * 100) / 100).replace('.', ',');

const isPercentUnit = (unit: string): boolean => unit === '%' || unit === 'ratio';

/**
 * Threshold limit typed the Vietnamese way. The draft stays local while typing and is applied
 * only on blur or Enter (never mid-composition), so clearing the box never writes 0.
 */
export function ThresholdInput({
  thr,
  onCommit,
}: {
  thr: ThresholdItem;
  onCommit: (thresholdId: string, nextLimit: number) => void;
}) {
  const isPct = isPercentUnit(thr.unit);
  const shown = isPct ? Math.round(thr.limit * 10000) / 100 : thr.limit;
  const [draft, setDraft] = useState(() => formatThresholdDraft(shown));
  const [kept, setKept] = useState(false);
  const editing = useRef(false);

  useEffect(() => {
    if (!editing.current) {
      setDraft(formatThresholdDraft(shown));
    }
  }, [shown]);

  const revert = (showNote: boolean) => {
    editing.current = false;
    setDraft(formatThresholdDraft(shown));
    setKept(showNote);
  };

  const commit = () => {
    if (!editing.current) {
      return;
    }
    const parsed = parseThresholdInput(draft);
    if (parsed == null) {
      revert(true);
      return;
    }
    editing.current = false;
    setKept(false);
    setDraft(formatThresholdDraft(parsed));
    if (parsed !== shown) {
      onCommit(thr.id, isPct ? parsed / 100 : parsed);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) {
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Escape' && editing.current) {
      e.stopPropagation();
      revert(false);
    }
  };

  const noteId = `thr-note-${thr.id}`;
  return (
    <span className="aop-thr-field">
      <span>{thr.op}</span>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className="aop-input"
        style={{ width: 78, textAlign: 'right', padding: '3px 6px' }}
        aria-label={`Ngưỡng ${thr.label}`}
        aria-describedby={kept ? noteId : undefined}
        value={draft}
        onChange={(e) => {
          editing.current = true;
          setKept(false);
          setDraft(e.target.value);
        }}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
      <small>{isPct ? '%' : thr.unit}</small>
      {kept && (
        <small id={noteId} role="status" className="aop-thr-note">
          Giữ mức cũ vì ô cần một con số, ví dụ 2,5
        </small>
      )}
    </span>
  );
}

type ArchetypeId = CompanyT['archetype'];

/** A first-quarter priority that fits the trade, used as the example in sheet 4. */
const Q1_EXAMPLE: Record<ArchetypeId, string> = {
  manufacturing_b2b: 'thu hồi công nợ',
  trade_retail: 'dọn hàng tồn chậm bán',
  service_education: 'tuyển sinh khóa hè',
  project_agency: 'nghiệm thu dứt điểm các dự án cũ',
  saas: 'giữ chân khách sắp hết hạn gói',
};

export const q1Example = (archetype: ArchetypeId): string =>
  Q1_EXAMPLE[archetype] ?? Q1_EXAMPLE.manufacturing_b2b;

/** Sheet 2's heading names the drivers in the trade's own words. */
export function bridgeTitleFor(archetype: ArchetypeId, bridgeKind: string): string {
  if (bridgeKind === 'mrr') {
    return 'Các khoản làm doanh thu gói định kỳ thay đổi (khách mới, nâng gói, hạ gói, rời bỏ)';
  }
  if (bridgeKind === 'milestone') {
    return 'Các khoản làm doanh thu hợp đồng và đợt nghiệm thu thay đổi';
  }
  if (archetype === 'service_education') {
    return 'Các khoản làm doanh thu thay đổi: học phí, số học viên, cơ cấu khóa học, khóa mới và học phí thu trước chỉ ghi nhận dần';
  }
  if (archetype === 'trade_retail') {
    return 'Các khoản làm doanh thu thay đổi: giá bán, số đơn, cơ cấu mặt hàng, mặt hàng hoặc cửa hàng mới';
  }
  return 'Các khoản làm doanh thu thay đổi: giá bán, sản lượng, cơ cấu hàng và mặt hàng mới';
}

type Reader = { get: (id: string) => number; has: (id: string) => boolean };

const PL_LEAVES = [
  'pl.revenue',
  'pl.cogs',
  'pl.opex',
  'pl.depreciation',
  'pl.otherIncome',
  'pl.interest',
  'pl.tax',
  'cash.netAnnual',
] as const;

/**
 * Printed cells of sheet 6's yearly table, in one unit, as whole steps indexed [year, q1..q4].
 * The year column is rounded from the true totals first (revenue, gross profit, operating profit,
 * net profit), so it prints the same figure the advice quotes. The lines between them absorb the
 * rounding, and each line's quarters are spread to its year, so every printed column adds up.
 */
export function buildPlCells(result: Reader): {
  scale: MoneyScale;
  steps: Record<string, number[]>;
} {
  const read = (id: string, q: number) => result.get(q === 0 ? id : aop.quarterId(id, q)) || 0;
  const scale = pickScale([...PL_LEAVES, 'pl.gross', 'pl.ebit', 'pl.net'].map((id) => read(id, 0)));
  const size = stepOf(scale);
  const revenue = toSteps(read('pl.revenue', 0), scale);
  const gross = toSteps(read('pl.gross', 0), scale);
  const ebit = toSteps(read('pl.ebit', 0), scale);
  const net = toSteps(read('pl.net', 0), scale);
  const [opex, depreciation, negOther] = apportion(
    [read('pl.opex', 0), read('pl.depreciation', 0), -read('pl.otherIncome', 0)],
    gross - ebit,
    size,
  );
  const [interest, tax] = apportion([read('pl.interest', 0), read('pl.tax', 0)], ebit - net, size);
  const years: Record<string, number> = {
    'pl.revenue': revenue,
    'pl.cogs': revenue - gross,
    'pl.opex': opex,
    'pl.depreciation': depreciation,
    'pl.otherIncome': -negOther,
    'pl.interest': interest,
    'pl.tax': tax,
    'cash.netAnnual': toSteps(read('cash.netAnnual', 0), scale),
  };
  const steps: Record<string, number[]> = {};
  for (const id of PL_LEAVES) {
    steps[id] = [
      years[id],
      ...apportion(
        [1, 2, 3, 4].map((q) => read(id, q)),
        years[id],
        size,
      ),
    ];
  }
  const col = (fn: (i: number) => number) => [0, 1, 2, 3, 4].map(fn);
  steps['pl.gross'] = col((i) => steps['pl.revenue'][i] - steps['pl.cogs'][i]);
  steps['pl.ebit'] = col(
    (i) =>
      steps['pl.gross'][i] -
      steps['pl.opex'][i] -
      steps['pl.depreciation'][i] +
      steps['pl.otherIncome'][i],
  );
  steps['pl.net'] = col((i) => steps['pl.ebit'][i] - steps['pl.interest'][i] - steps['pl.tax'][i]);
  return { scale, steps };
}

/**
 * Printed cells of sheet 6's monthly cash table, all in one unit. Month-end balances are rounded
 * on their own, the month's net is the change between printed balances, and each stream is
 * spread so the column adds up to that net.
 */
export function buildCashCells(
  result: Reader,
  streamKeys: string[],
): { scale: MoneyScale; streams: number[][]; net: number[]; balance: number[] } {
  const months = aop.MONTHS;
  const balances = months.map((m) => result.get(aop.monthId('cash.balance', m)));
  const nets = months.map((m) => result.get(aop.monthId('cash.net', m)));
  const flows = streamKeys.map((key) =>
    months.map((m) => result.get(aop.monthId(`cash.${key}`, m))),
  );
  const opening = result.has('cash.opening')
    ? result.get('cash.opening')
    : (balances[0] ?? 0) - (nets[0] ?? 0);
  const picked = pickScale([opening, ...balances, ...nets, ...flows.flat()]);
  const scale: MoneyScale = { unit: picked.unit, digits: picked.unit === 'ty' ? 2 : picked.digits };
  const balance = balances.map((b) => toSteps(b, scale));
  const net = balance.map((b, i) => b - (i === 0 ? toSteps(opening, scale) : balance[i - 1]));
  const byMonth = months.map((_, i) =>
    apportion(
      flows.map((row) => row[i]),
      net[i],
      stepOf(scale),
    ),
  );
  const streams = streamKeys.map((_, r) => byMonth.map((col) => col[r]));
  return { scale, streams, net, balance };
}

export default function SheetView({ standaloneSheet }: { standaloneSheet?: AopSheetIndex } = {}) {
  const {
    company,
    adapter,
    result,
    scenarioResults,
    explanations,
    impacts,
    activeSheet,
    setActiveSheet,
    toggleRiskOpp,
    signAopBaseline,
    undoAopBaseline,
    setExpandMonth,
    updateThresholdLimit,
    inspectNode,
    intakeV2,
  } = useAopGraph();

  const viewSheet = standaloneSheet ?? activeSheet;
  const currentTab = SHEET_TABS.find((t) => t.index === viewSheet) ?? SHEET_TABS[0];
  const currentTitle = sheetTitle(currentTab.index, currentTab.title, company.thresholds.length);
  const [confirmResign, setConfirmResign] = useState(false);
  const keepBaselineRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirmResign) {
      keepBaselineRef.current?.focus();
    }
  }, [confirmResign]);

  const handleExport = (ext: 'tsv' | 'csv') => {
    const sep = ext === 'tsv' ? '\t' : ',';
    const content = buildSheetDelimited(viewSheet, company, result, sep, intakeV2);
    const mime =
      ext === 'tsv' ? 'text/tab-separated-values;charset=utf-8' : 'text/csv;charset=utf-8';
    triggerTextDownload(
      `ke-hoach-nam-${company.fiscalYear}-bang-${viewSheet}.${ext}`,
      content,
      mime,
    );
  };

  const renderSheet1 = () => {
    const extraRevenue = aop.MONTHS.reduce(
      (sum, m) => sum + (result.get(aop.monthId('pl.revenue.extra', m)) || 0),
      0,
    );
    const hasEstimates = company.items.some((i) => i.source !== 'import' && i.source !== 'ceo');
    const lineGross = company.items.reduce((sum, item) => {
      const k = aop.itemKey(item.id);
      return sum + result.get(`item.${k}.volume`) * result.get(`item.${k}.unitMargin`);
    }, 0);
    const gross = result.get('pl.gross');
    const grossScale = pickScale([gross, lineGross]);
    const grossSteps = toSteps(gross, grossScale);
    const [lineSteps, gapSteps] = apportion(
      [lineGross, gross - lineGross],
      grossSteps,
      stepOf(grossScale),
    );
    const showGrossGap = gapSteps !== 0;
    const hasUpfront = company.items.some((i) => i.billing.mode === 'upfront');
    const gapLabel = hasUpfront
      ? company.archetype === 'service_education'
        ? 'Phần học phí thu trước chưa tính vào năm nay vì chỉ ghi nhận dần theo tháng học'
        : 'Phần tiền khách trả trước chưa tính vào năm nay vì chỉ ghi nhận dần theo tháng phục vụ'
      : 'Phần chênh giữa lãi gộp từng dòng và bảng lãi lỗ (doanh thu thêm, chi phí chung)';
    return (
      <div className="aop-table-wrap">
        <table className="aop-table" aria-label="Bảng 1 danh mục sản phẩm và dịch vụ">
          <thead>
            <tr>
              <th className="al-l">Mã</th>
              <th className="al-l">Nhóm</th>
              <th className="al-l">Mặt hàng hoặc gói</th>
              <th>Năm trước ({adapter.vocabulary.outputUnit})</th>
              <th>Nhu cầu dự kiến</th>
              <th>Thực bán</th>
              <th>Vượt công suất</th>
              <th>Giá thực thu</th>
              <th>{aop.capFirst(adapter.vocabulary.costOfSales)} / đơn vị</th>
              <th>Lãi gộp / đơn vị</th>
              <th>Doanh thu ghi nhận</th>
            </tr>
          </thead>
          <tbody>
            {company.items.map((item) => {
              const k = aop.itemKey(item.id);
              const blocked = result.get(`item.${k}.blocked`);
              const estimated = item.source !== 'import' && item.source !== 'ceo';
              return (
                <tr key={item.id}>
                  <td className="al-l">
                    <strong>{item.id}</strong>
                  </td>
                  <td className="al-l">{item.group}</td>
                  <td className="al-l">
                    {item.name}{' '}
                    {item.isNew && (
                      <span className="aop-badge" data-tone="brand">
                        Mới
                      </span>
                    )}
                    {item.billing.mode === 'upfront' && (
                      <span className="aop-badge" data-tone="warn">
                        Thu trước {item.billing.serviceMonths}T
                      </span>
                    )}
                  </td>
                  <td>
                    {estimated ? (
                      <span title="Ước theo ngành, chưa phải số từ sổ sách">
                        khoảng {aop.fmtNumber(roundEstimate(item.base.volume))}{' '}
                        <span className="aop-badge" data-tone="warn">
                          ước theo ngành
                        </span>
                      </span>
                    ) : (
                      aop.fmtNumber(item.base.volume)
                    )}
                  </td>
                  <td>
                    <NodeNumber nodeId={`item.${k}.demand`} />
                  </td>
                  <td>
                    <NodeNumber nodeId={`item.${k}.volume`} />
                  </td>
                  <td className={blocked > 0 ? 'aop-neg' : ''}>
                    <NodeNumber nodeId={`item.${k}.blocked`} />
                  </td>
                  <td>
                    <NodeNumber nodeId={`item.${k}.price`} />
                  </td>
                  <td>
                    <NodeNumber nodeId={`item.${k}.unitCost`} />
                  </td>
                  <td>
                    <NodeNumber nodeId={`item.${k}.unitMargin`} />
                  </td>
                  <td>
                    <NodeNumber nodeId={`item.${k}.revenue`} />
                  </td>
                </tr>
              );
            })}
            {extraRevenue !== 0 && (
              <tr>
                <td className="al-l" colSpan={10}>
                  Doanh thu thêm ngoài danh mục (theo phạm vi kế hoạch)
                </td>
                <td>{aop.fmtMoney(extraRevenue)}</td>
              </tr>
            )}
            {showGrossGap && (
              <>
                <tr className="row-sub">
                  <td className="al-l" colSpan={7}>
                    Lãi gộp cộng theo từng dòng (thực bán nhân lãi gộp mỗi đơn vị)
                  </td>
                  <td colSpan={3}>{formatSteps(lineSteps, grossScale)}</td>
                  <td />
                </tr>
                <tr>
                  <td className="al-l" colSpan={7}>
                    {gapLabel}
                  </td>
                  <td colSpan={3} className={gapSteps < 0 ? 'aop-neg' : 'aop-pos'}>
                    {formatSteps(gapSteps, grossScale, true)}
                  </td>
                  <td />
                </tr>
              </>
            )}
            <tr className="row-tot">
              <td className="al-l" colSpan={6}>
                Tổng cộng toàn danh mục (khớp bảng lãi lỗ)
              </td>
              <td>
                <NodeNumber nodeId="capacity.blockedUnits" />
              </td>
              <td colSpan={3}>
                Lãi gộp:{' '}
                <NodeNumber
                  nodeId="pl.gross"
                  text={showGrossGap ? formatSteps(grossSteps, grossScale) : undefined}
                />
              </td>
              <td>
                <NodeNumber nodeId="pl.revenue" />
              </td>
            </tr>
          </tbody>
        </table>
        {hasEstimates && (
          <p className="aop-note">
            Mục có nhãn &ldquo;ước theo ngành&rdquo; là số ước theo mức phổ biến của ngành, đã làm
            tròn. Tải sổ sách hoặc bảng doanh thu lên, hoặc gõ vào ô trò chuyện, để thay bằng số
            thật.
          </p>
        )}
      </div>
    );
  };

  const renderSheet2 = () => {
    const comps = aop.BRIDGE_COMPONENTS[adapter.bridgeKind].filter((c) =>
      result.has(`bridge.${c}`),
    );
    const bridgeTitle = bridgeTitleFor(company.archetype, adapter.bridgeKind);
    const base = result.get('bridge.base');
    const total = result.get('bridge.total');
    const revenue = result.get('pl.revenue');
    const values = comps.map((c) => result.get(`bridge.${c}`));
    // One unit for the whole table; rounded parts are spread so they add up to the rounded total.
    const scale = pickScale([base, revenue, total, ...values]);
    const baseSteps = toSteps(base, scale);
    const totalSteps = toSteps(base + total, scale) - baseSteps;
    const compSteps = apportion(values, totalSteps, stepOf(scale));
    const totalPct = base > 0 ? Math.round((total / base) * 1000) : 0;
    const compPct = apportion(
      values.map((v) => (base > 0 ? v / base : 0)),
      totalPct,
      0.001,
    );
    const revenuePct =
      base <= 0
        ? 1000
        : result.get('bridge.gap') === 0
          ? 1000 + totalPct
          : Math.round((revenue / base) * 1000);

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <strong style={{ fontSize: 12.5 }}>{bridgeTitle}</strong>
          <span className="aop-badge" data-tone={result.get('bridge.gap') === 0 ? 'good' : 'bad'}>
            Chênh lệch kiểm tra cộng khớp:{' '}
            {aop.fmtMoney(result.get('bridge.gap'), { unit: 'dong' })}
          </span>
        </div>

        <p style={{ fontSize: 12.5, margin: 0, color: 'var(--aop-ink-2)' }}>
          {explanations[1] ?? explanations[0]}
        </p>

        <div className="aop-table-wrap">
          <table className="aop-table" aria-label="Bảng 2 vì sao doanh thu thay đổi">
            <thead>
              <tr>
                <th className="al-l">Khoản làm doanh thu thay đổi</th>
                <th>Giá trị đóng góp</th>
                <th>Tỷ trọng trên doanh thu gốc</th>
                <th className="al-l">Ý nghĩa điều hành</th>
              </tr>
            </thead>
            <tbody>
              <tr className="row-sub">
                <td className="al-l">Doanh thu năm gốc</td>
                <td>
                  <NodeNumber nodeId="bridge.base" text={formatSteps(baseSteps, scale)} />
                </td>
                <td>100,0%</td>
                <td className="al-l">Mốc xuất phát thực thu của kỳ trước</td>
              </tr>
              {comps.map((comp, i) => {
                const val = values[i];
                return (
                  <tr key={comp}>
                    <td className="al-l">
                      {aop.bridgeLabel(comp, company.archetype, company.sector)}
                    </td>
                    <td className={val > 0 ? 'aop-pos' : val < 0 ? 'aop-neg' : ''}>
                      <NodeNumber
                        nodeId={`bridge.${comp}`}
                        signed
                        text={formatSteps(compSteps[i], scale, true)}
                      />
                    </td>
                    <td>{formatPctSteps(compPct[i], true)}</td>
                    <td className="al-l">
                      {val > 0
                        ? 'Đóng góp kéo doanh thu đi lên'
                        : val < 0
                          ? 'Làm giảm doanh thu, cần xem lại giả định'
                          : 'Không phát sinh chênh lệch ở kịch bản hiện tại'}
                    </td>
                  </tr>
                );
              })}
              <tr className="row-sub">
                <td className="al-l">Tổng chênh lệch tăng trưởng</td>
                <td>
                  <NodeNumber
                    nodeId="bridge.total"
                    signed
                    text={formatSteps(totalSteps, scale, true)}
                  />
                </td>
                <td>{formatPctSteps(totalPct, true)}</td>
                <td className="al-l">Cộng gộp các khoản tăng giảm ở trên</td>
              </tr>
              <tr className="row-tot">
                <td className="al-l">
                  Doanh thu dự kiến cả năm (khớp bảng danh mục và bảng lãi lỗ)
                </td>
                <td>
                  <NodeNumber
                    nodeId="pl.revenue"
                    text={formatSteps(toSteps(revenue, scale), scale)}
                  />
                </td>
                <td>{formatPctSteps(revenuePct)}</td>
                <td className="al-l">Một con số doanh thu thống nhất trên toàn bộ các bảng</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderSheet3 = () => {
    const rows: Array<{ label: string; id: string }> = [
      { label: 'Doanh thu năm', id: 'pl.revenue' },
      { label: 'Lãi ròng sau thuế', id: 'pl.net' },
      { label: 'Dòng tiền ròng năm', id: 'cash.netAnnual' },
      { label: 'Tiền đủ chi thấp nhất', id: 'cash.minRunwayMonths' },
      { label: aop.peakCapacityLabel(company.capacity.resourceName), id: 'capacity.peakUtil' },
      { label: 'Số tháng vượt công suất', id: 'capacity.breachMonths' },
      {
        label: `Sản lượng vượt công suất (${adapter.vocabulary.outputUnit})`,
        id: 'capacity.blockedUnits',
      },
      { label: 'Vốn cần để mở thêm công suất', id: 'capacity.capexNeeded' },
      { label: 'Số ngưỡng vi phạm', id: 'thr.violations' },
    ];

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="aop-table-wrap">
          <table className="aop-table" aria-label="So sánh 3 kịch bản">
            <thead>
              <tr>
                <th className="al-l">Chỉ tiêu so sánh</th>
                <th>Thận trọng</th>
                <th>Chuẩn</th>
                <th>Bứt phá</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const unit = result.specs[r.id]?.unit ?? '';
                return (
                  <tr key={r.id}>
                    <td className="al-l">
                      <button
                        type="button"
                        className="aop-num-link"
                        onClick={() => inspectNode(r.id)}
                      >
                        {r.label}
                      </button>
                    </td>
                    <td>{formatNodeValue(scenarioResults.conservative.get(r.id), unit)}</td>
                    <td>
                      <strong>{formatNodeValue(scenarioResults.base.get(r.id), unit)}</strong>
                    </td>
                    <td>{formatNodeValue(scenarioResults.stretch.get(r.id), unit)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {company.capacity.expandOptions.length > 0 && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <strong style={{ fontSize: 12 }}>Quyết định đầu tư mở thêm công suất:</strong>
            {company.capacity.expandOptions.map((opt) => {
              const expId = aop.expandId(opt.id);
              const curMonth = result.has(expId) ? Math.round(result.get(expId)) : 0;
              return (
                <label
                  key={opt.id}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}
                >
                  <span>
                    {opt.name} (+{aop.fmtNumber(opt.addCeiling)} {company.capacity.unitLabel}, vốn{' '}
                    {aop.fmtMoney(opt.capex)}, chờ {opt.leadMonths} tháng):
                  </span>
                  <select
                    className="aop-input"
                    aria-label={`Chọn tháng đầu tư ${opt.name}`}
                    value={curMonth}
                    onChange={(e) => setExpandMonth(opt.id, Number(e.target.value))}
                  >
                    <option value={0}>Chưa mở rộng</option>
                    {aop.MONTHS.map((m) => (
                      <option key={m} value={m}>
                        Giải ngân tháng {m}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>
        )}

        <div className="aop-table-wrap">
          <table className="aop-table" aria-label="Tải năng lực 12 tháng">
            <thead>
              <tr>
                <th className="al-l">
                  Năng lực {company.capacity.resourceName} ({company.capacity.unitLabel})
                </th>
                {aop.MONTHS.map((m) => (
                  <th key={m}>T{m}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="al-l">Nhu cầu cần đáp ứng</td>
                {aop.MONTHS.map((m) => (
                  <td key={m}>
                    <NodeNumber nodeId={aop.monthId('capacity.used', m)} />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="al-l">Mức đáp ứng tối đa</td>
                {aop.MONTHS.map((m) => (
                  <td key={m}>
                    <NodeNumber nodeId={aop.monthId('capacity.ceiling', m)} />
                  </td>
                ))}
              </tr>
              <tr className="row-sub">
                <td className="al-l">Phần vượt quá công suất</td>
                {aop.MONTHS.map((m) => {
                  const overId = aop.monthId('capacity.over', m);
                  const over = result.get(overId);
                  return (
                    <td key={m} className={over > 0 ? 'aop-neg' : ''}>
                      <NodeNumber nodeId={overId} />
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderSheet4 = () => {
    const q1 = findQ1Priority(company.calendar);
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="aop-q1" role="status" data-chosen={q1?.chosen ? 'true' : 'false'}>
          {q1 ? (
            <>
              <strong>
                {q1.chosen
                  ? q1.activity.label
                  : `Việc bắt đầu sớm nhất Quý 1: ${q1.activity.label}`}
              </strong>
              <span>
                Bộ phận chủ trì: <strong>{q1.activity.dept}</strong> · {monthSpanText(q1.activity)}
              </span>
              {!q1.chosen && (
                <small>
                  Chưa chốt trọng tâm Quý 1. Gõ vào ô trò chuyện, ví dụ: &ldquo;ưu tiên quý 1 là{' '}
                  {q1Example(company.archetype)}&rdquo;.
                </small>
              )}
            </>
          ) : (
            <span>
              Chưa có việc nào trong Quý 1. Gõ vào ô trò chuyện, ví dụ: &ldquo;ưu tiên quý 1 là{' '}
              {q1Example(company.archetype)}&rdquo; để chốt trọng tâm.
            </span>
          )}
        </div>
        <div className="aop-table-wrap">
          <table className="aop-table" aria-label="Kinh nghiệm rút ra từ năm trước">
            <thead>
              <tr>
                <th className="al-l">Mảng việc</th>
                <th className="al-l">Kinh nghiệm thực tế từ năm trước</th>
                <th className="al-l">Việc cụ thể sẽ làm năm nay</th>
                <th>Chỉ tiêu gắn kèm</th>
              </tr>
            </thead>
            <tbody>
              {company.sixP.map((row) => (
                <tr key={row.id}>
                  <td className="al-l">
                    <strong>{sixPLabel(row.p, company.archetype)}</strong>
                  </td>
                  <td className="al-l">{row.lesson}</td>
                  <td className="al-l">{row.action}</td>
                  <td>
                    {row.nodeId && result.has(row.nodeId) ? (
                      <NodeNumber nodeId={row.nodeId} />
                    ) : (
                      <span>Toàn danh mục</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="aop-card">
          <div className="aop-card-hd">
            <span className="aop-card-title">Lịch phối hợp các bộ phận trong 12 tháng</span>
          </div>
          <div>
            <div
              className="aop-gantt-row"
              style={{ background: 'var(--aop-subtle)', fontWeight: 700 }}
            >
              <div className="aop-gantt-dept">Bộ phận và người phụ trách</div>
              <div className="aop-gantt-track">
                {aop.MONTHS.map((m) => (
                  <div key={m} style={{ textAlign: 'center' }}>
                    T{m}
                  </div>
                ))}
              </div>
            </div>
            {company.calendar.map((act) => {
              const span = monthSpanText(act);
              return (
                <div key={act.id} className="aop-gantt-row" data-calendar-id={act.id}>
                  <div className="aop-gantt-dept">
                    <span>{act.dept}</span>
                    <small style={{ fontWeight: 500, color: 'var(--aop-muted)' }}>
                      {act.owner}
                    </small>
                  </div>
                  <div className="aop-gantt-track">
                    {calendarSegments(act.startMonth, act.endMonth).map(([from, to], idx) => (
                      <div
                        key={`${from}-${to}`}
                        className="aop-gantt-bar"
                        style={{ gridColumn: `${from} / ${to + 1}`, gridRow: 1 }}
                        title={`${act.label} (${span})`}
                        aria-hidden={idx > 0 ? 'true' : undefined}
                      >
                        {idx === 0 ? act.label : 'tiếp'}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderSheet5 = () => {
    const opexLines = company.budget.filter((b) => !b.isCapex);
    const capexLines = capexRows(company, result);
    const plRevenue = result.get('pl.revenue');
    const totalPlOpex = result.get('pl.opex');
    const totalBudgetOpex = result.get('budget.opex');
    const headEnd = result.get('staff.headcount');
    const revPerHead = headEnd > 0 ? Math.round(plRevenue / headEnd) : 0;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="aop-bar-group">
          <span className="aop-badge" data-tone="brand">
            Tổng chi vận hành kịch bản (gồm lương): <NodeNumber nodeId="pl.opex" /> (
            {aop.fmtPct(plRevenue > 0 ? totalPlOpex / plRevenue : 0, 1)} doanh thu)
          </span>
          <span className="aop-badge" data-tone="good">
            Chi hoạt động thường xuyên: <NodeNumber nodeId="budget.opex" /> (
            {aop.fmtPct(plRevenue > 0 ? totalBudgetOpex / plRevenue : 0, 1)} doanh thu)
          </span>
          <span className="aop-badge" data-tone="warn">
            Mua sắm tài sản lớn (chi một lần, tách khỏi chi vận hành):{' '}
            <NodeNumber nodeId="capex.total" />
          </span>
          <span className="aop-badge">Doanh thu bình quân: {aop.fmtMoney(revPerHead)} / người</span>
        </div>

        <div className="aop-grid-2">
          <div className="aop-table-wrap">
            <table className="aop-table" aria-label="Chi phí vận hành hằng năm">
              <thead>
                <tr>
                  <th className="al-l">Khoản chi vận hành hằng năm</th>
                  <th className="al-l">Bộ phận</th>
                  <th>Kỳ chi</th>
                  <th>Số tiền</th>
                  <th>% doanh thu</th>
                </tr>
              </thead>
              <tbody>
                {opexLines.map((line) => (
                  <tr key={line.id}>
                    <td className="al-l">{line.label}</td>
                    <td className="al-l">{line.dept}</td>
                    <td>
                      T{line.startMonth}-T{line.endMonth}
                    </td>
                    <td>{aop.fmtMoney(line.amount)}</td>
                    <td>{aop.fmtPct(plRevenue > 0 ? line.amount / plRevenue : 0, 1)}</td>
                  </tr>
                ))}
                <tr className="row-tot">
                  <td className="al-l" colSpan={3}>
                    Tổng chi hoạt động thường xuyên (không gồm mua sắm tài sản lớn)
                  </td>
                  <td>
                    <NodeNumber nodeId="budget.opex" />
                  </td>
                  <td>{aop.fmtPct(plRevenue > 0 ? totalBudgetOpex / plRevenue : 0, 1)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="aop-table-wrap">
            <table className="aop-table" aria-label="Chi mua sắm tài sản lớn một lần">
              <thead>
                <tr>
                  <th className="al-l">Khoản mua sắm tài sản lớn (chi một lần)</th>
                  <th className="al-l">Bộ phận</th>
                  <th>Tháng chi</th>
                  <th>Số vốn</th>
                </tr>
              </thead>
              <tbody>
                {capexLines.length === 0 ? (
                  <tr>
                    <td className="al-l" colSpan={4}>
                      Chưa có khoản mua sắm tài sản lớn nào trong năm.
                    </td>
                  </tr>
                ) : (
                  capexLines.map((line) => (
                    <tr key={line.id} data-capex-row={line.id}>
                      <td className="al-l">{line.label}</td>
                      <td className="al-l">{line.dept}</td>
                      <td>
                        {line.month == null ? (
                          (line.span ?? 'Chưa lên lịch')
                        ) : line.monthNode ? (
                          <button
                            type="button"
                            className="aop-num-link"
                            onClick={() => inspectNode(line.monthNode as string)}
                          >
                            T{line.month}
                          </button>
                        ) : (
                          `T${line.month}`
                        )}
                      </td>
                      <td>
                        {line.counted > 0 ? (
                          aop.fmtMoney(line.counted)
                        ) : (
                          <span className="aop-unspent">
                            Chưa chi
                            <small>dự kiến {aop.fmtMoney(line.planned)}</small>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
                <tr className="row-tot">
                  <td className="al-l" colSpan={3}>
                    Tổng vốn mua sắm tài sản cả năm (gồm mở thêm công suất, không cộng vào chi vận
                    hành)
                  </td>
                  <td>
                    <NodeNumber nodeId="capex.total" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="aop-table-wrap">
          <table className="aop-table" aria-label="Nhân sự và quỹ lương">
            <thead>
              <tr>
                <th className="al-l">Bộ phận</th>
                <th className="al-l">Tính vào khoản nào</th>
                <th>Nhân sự đầu năm</th>
                <th>Dự kiến cuối năm</th>
                <th>Tháng tuyển</th>
                <th>Chi phí / người / tháng</th>
              </tr>
            </thead>
            <tbody>
              {company.staff.map((dept) => (
                <tr key={dept.id}>
                  <td className="al-l">
                    <strong>{dept.name}</strong>
                  </td>
                  <td className="al-l">
                    {dept.costBucket === 'opex'
                      ? 'Quỹ lương vận hành hằng năm'
                      : 'Đã tính trong giá vốn sản phẩm'}
                  </td>
                  <td>{aop.fmtNumber(dept.headcountBase)}</td>
                  <td>{aop.fmtNumber(dept.headcountPlan)}</td>
                  <td>Tháng {dept.hireMonth}</td>
                  <td>{aop.fmtMoney(dept.monthlyCostPerHead)}</td>
                </tr>
              ))}
              <tr className="row-tot">
                <td className="al-l" colSpan={3}>
                  Tổng nhân sự cuối năm: <NodeNumber nodeId="staff.headcount" /> người
                </td>
                <td colSpan={3}>
                  Tổng quỹ lương vận hành năm: <NodeNumber nodeId="staff.payroll" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderSheet6 = () => {
    const signed = company.signedAopSnapshot;
    const history = company.signedAopHistory ?? [];
    const previous = history[history.length - 1];
    const signedDate = signed ? aop.fmtDateVN(signed.signedAt) : '';
    const cashRows = aop.CASH_STREAMS.filter((stream) =>
      aop.MONTHS.some((m) => result.get(aop.monthId(`cash.${stream.key}`, m)) !== 0),
    );
    const actualMonths = new Set(company.actuals.map((a) => a.month));
    const hasOtherIncome = [0, 1, 2, 3, 4].some(
      (q) => result.get(q === 0 ? 'pl.otherIncome' : aop.quarterId('pl.otherIncome', q)) !== 0,
    );
    const plCells = buildPlCells(result);
    const cashCells = buildCashCells(
      result,
      cashRows.map((stream) => stream.key),
    );
    const plRows: Array<{ id: string; label: string; highlight?: 'sub' | 'tot' }> = [
      { id: 'pl.revenue', label: 'Doanh thu ghi nhận', highlight: 'sub' },
      { id: 'pl.cogs', label: aop.capFirst(adapter.vocabulary.costOfSales) },
      { id: 'pl.gross', label: 'Lãi gộp', highlight: 'sub' },
      { id: 'pl.opex', label: 'Chi phí vận hành (gồm lương)' },
      { id: 'pl.depreciation', label: 'Khấu hao tài sản' },
      ...(hasOtherIncome ? [{ id: 'pl.otherIncome', label: 'Thu nhập khác' }] : []),
      { id: 'pl.ebit', label: 'Lợi nhuận hoạt động' },
      { id: 'pl.interest', label: 'Chi phí lãi vay' },
      { id: 'pl.tax', label: 'Thuế thu nhập doanh nghiệp' },
      { id: 'pl.net', label: 'Lãi ròng sau thuế', highlight: 'tot' },
      { id: 'cash.netAnnual', label: 'Dòng tiền ròng cả năm', highlight: 'tot' },
    ];

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            padding: '10px 12px',
            borderRadius: 10,
            background: 'var(--aop-subtle)',
            border: '1px solid var(--aop-border)',
          }}
        >
          <div style={{ fontSize: 12 }}>
            {signed ? (
              <span>
                <strong>Bản kế hoạch đầu năm đã chốt</strong> (bởi {signed.signedBy}, ngày{' '}
                {signedDate}): Doanh thu gốc {aop.fmtMoney(signed.revenue)} · Lãi ròng gốc{' '}
                {aop.fmtMoney(signed.net)} · Chênh lệch dự báo hiện tại so với bản đầu năm:{' '}
                <strong className={result.get('pl.net') - signed.net >= 0 ? 'aop-pos' : 'aop-neg'}>
                  {aop.fmtMoney(result.get('pl.net') - signed.net, { signed: true })}
                </strong>
              </span>
            ) : (
              <span>
                <strong>Chưa chốt bản kế hoạch đầu năm.</strong> Bấm &ldquo;Chốt bản kế hoạch đầu
                năm&rdquo; để lưu mốc gốc, sau đó bảng dự báo bên dưới sẽ tự tính chênh lệch khi số
                liệu thay đổi.
              </span>
            )}
          </div>
          <div className="aop-bar-group">
            {previous && !confirmResign && (
              <button type="button" className="aop-btn" onClick={() => undoAopBaseline()}>
                <span>Quay về mốc ngày {aop.fmtDateVN(previous.signedAt)}</span>
              </button>
            )}
            <button
              type="button"
              className="aop-btn"
              data-variant="ceo"
              aria-expanded={signed ? confirmResign : undefined}
              onClick={() => (signed ? setConfirmResign(true) : signAopBaseline('CEO'))}
            >
              <FileCheck2 size={13} aria-hidden="true" />
              <span>{signed ? 'Chốt lại bản kế hoạch đầu năm' : 'Chốt bản kế hoạch đầu năm'}</span>
            </button>
          </div>
        </div>

        {signed && confirmResign && (
          <div
            className="aop-confirm"
            role="alertdialog"
            aria-labelledby="aop-resign-title"
            aria-describedby="aop-resign-desc"
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
                e.stopPropagation();
                setConfirmResign(false);
              }
            }}
          >
            <strong id="aop-resign-title">Thay mốc đầu năm đã chốt ngày {signedDate}?</strong>
            <p id="aop-resign-desc">
              Mốc hiện tại do {signed.signedBy} chốt ngày {signedDate}: doanh thu{' '}
              {aop.fmtMoney(signed.revenue)}, lãi ròng {aop.fmtMoney(signed.net)}. Chốt lại sẽ lấy
              số dự báo lúc này làm mốc mới và mọi cột chênh lệch tính lại từ mốc mới. Mốc ngày{' '}
              {signedDate} vẫn được cất lại để quay về khi cần.
            </p>
            <div className="aop-bar-group">
              <button
                type="button"
                className="aop-btn"
                data-variant="ceo"
                onClick={() => {
                  signAopBaseline('CEO');
                  setConfirmResign(false);
                }}
              >
                Chốt lại mốc mới
              </button>
              <button
                ref={keepBaselineRef}
                type="button"
                className="aop-btn"
                data-variant="primary"
                onClick={() => setConfirmResign(false)}
              >
                Giữ mốc ngày {signedDate}
              </button>
            </div>
          </div>
        )}

        <div className="aop-bar-group">
          <span className="aop-badge" data-tone="good">
            Dòng tiền lặp lại hằng năm: <NodeNumber nodeId="cash.recurring" signed />
          </span>
          <span className="aop-badge" data-tone="warn">
            Tiền thu, chi một lần do mua tài sản hoặc thay đổi thời hạn thanh toán:{' '}
            <NodeNumber nodeId="cash.oneOff" signed />
          </span>
          <span className="aop-badge" data-tone="brand">
            Tiền cuối năm: <NodeNumber nodeId="cash.end" /> · Đủ chi thấp nhất:{' '}
            <NodeNumber nodeId="cash.minRunwayMonths" />
          </span>
        </div>

        <div
          className="aop-table-wrap"
          role="region"
          tabIndex={0}
          aria-label="Báo cáo lãi lỗ và dòng tiền theo quý"
        >
          <table className="aop-table" aria-label="Báo cáo lãi lỗ và dòng tiền theo quý">
            <thead>
              <tr>
                <th scope="col" className="al-l">
                  Chỉ tiêu lãi lỗ và tiền mặt
                </th>
                <th scope="col">Cả năm {company.fiscalYear}</th>
                <th scope="col">Quý 1</th>
                <th scope="col">Quý 2</th>
                <th scope="col">Quý 3</th>
                <th scope="col">Quý 4</th>
                {signed && <th scope="col">Chênh so với bản đầu năm</th>}
              </tr>
            </thead>
            <tbody>
              {plRows.map((row) => {
                const signedRef =
                  signed && row.id === 'pl.revenue'
                    ? signed.revenue
                    : signed && row.id === 'pl.gross'
                      ? signed.gross
                      : signed && row.id === 'pl.net'
                        ? signed.net
                        : signed && row.id === 'cash.netAnnual'
                          ? signed.netAnnual
                          : null;
                return (
                  <tr
                    key={row.id}
                    className={
                      row.highlight === 'tot'
                        ? 'row-tot'
                        : row.highlight === 'sub'
                          ? 'row-sub'
                          : undefined
                    }
                  >
                    <td className="al-l">{row.label}</td>
                    <td>
                      <NodeNumber
                        nodeId={row.id}
                        text={formatSteps(plCells.steps[row.id][0], plCells.scale)}
                      />
                    </td>
                    {[1, 2, 3, 4].map((q) => (
                      <td key={q}>
                        <NodeNumber
                          nodeId={aop.quarterId(row.id, q)}
                          text={formatSteps(plCells.steps[row.id][q], plCells.scale)}
                        />
                      </td>
                    ))}
                    {signed && (
                      <td>
                        {signedRef != null
                          ? formatSteps(
                              toSteps(result.get(row.id) - signedRef, plCells.scale),
                              plCells.scale,
                              true,
                            )
                          : '-'}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div
          className="aop-table-wrap"
          role="region"
          tabIndex={0}
          aria-label="Đường tiền mặt cuốn chiếu 12 tháng"
        >
          <table className="aop-table" aria-label="Đường tiền mặt cuốn chiếu 12 tháng">
            <thead>
              <tr>
                <th scope="col" className="al-l">
                  Dòng tiền 12 tháng (số liệu đến {aop.fmtDateVN(company.asOf)})
                </th>
                {aop.MONTHS.map((m) => (
                  <th scope="col" key={m}>
                    T{m} ({actualMonths.has(m) ? 'Đã chốt' : 'Dự báo'})
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cashRows.map((stream, row) => (
                <tr key={stream.key}>
                  <td className="al-l">{CASH_ROW_LABELS[stream.key] ?? stream.label}</td>
                  {aop.MONTHS.map((m, i) => (
                    <td key={m}>
                      <NodeNumber
                        nodeId={aop.monthId(`cash.${stream.key}`, m)}
                        signed
                        text={formatSteps(cashCells.streams[row][i], cashCells.scale, true)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="row-sub">
                <td className="al-l">Dòng tiền ròng trong tháng</td>
                {aop.MONTHS.map((m, i) => (
                  <td key={m}>
                    <NodeNumber
                      nodeId={aop.monthId('cash.net', m)}
                      signed
                      text={formatSteps(cashCells.net[i], cashCells.scale, true)}
                    />
                  </td>
                ))}
              </tr>
              <tr className="row-tot">
                <td className="al-l">Số dư tiền cuối tháng</td>
                {aop.MONTHS.map((m, i) => (
                  <td key={m}>
                    <NodeNumber
                      nodeId={aop.monthId('cash.balance', m)}
                      text={formatSteps(cashCells.balance[i], cashCells.scale)}
                    />
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderSheet7 = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="aop-bar-group">
        <span className="aop-badge" data-tone="brand">
          Tổng cộng {company.riskOpps.length} tình huống (
          {company.riskOpps.filter((r) => r.on).length} đang bật thử)
        </span>
        <span className="aop-badge" data-tone={result.get('risk.net') >= 0 ? 'good' : 'bad'}>
          Ảnh hưởng chung lên lãi ròng khi các tình huống đang bật cùng xảy ra:{' '}
          <NodeNumber nodeId="risk.net" signed />
        </span>
      </div>
      {company.riskOpps.length > 1 && (
        <p className="aop-note" style={{ margin: 0 }}>
          Khi bật nhiều tình huống cùng lúc, con số chung này không bằng cộng từng dòng bên dưới, vì
          các tình huống ảnh hưởng lẫn nhau: một rủi ro đã làm giảm doanh thu thì tình huống khác
          chỉ còn tác động lên phần doanh thu nhỏ hơn đó.
        </p>
      )}

      <div className="aop-table-wrap">
        <table className="aop-table" aria-label="Bảng 7 rủi ro và cơ hội">
          <thead>
            <tr>
              <th className="al-c">Bật</th>
              <th className="al-l">Loại</th>
              <th className="al-l">Tình huống rủi ro hoặc cơ hội</th>
              <th className="al-l">Người phụ trách</th>
              <th>Khả năng xảy ra</th>
              <th>Ảnh hưởng lãi ròng</th>
              <th>Ảnh hưởng dòng tiền</th>
              <th>Đổi số tháng đủ chi</th>
              <th>Mức ảnh hưởng bình quân</th>
            </tr>
          </thead>
          <tbody>
            {company.riskOpps.map((item) => {
              const imp = impacts.find((i) => i.id === item.id);
              return (
                <tr key={item.id}>
                  <td className="al-c">
                    <input
                      type="checkbox"
                      checked={item.on}
                      aria-label={`Bật tắt ${item.title}`}
                      onChange={() => toggleRiskOpp(item.id)}
                    />
                  </td>
                  <td className="al-l">
                    <span
                      className="aop-badge"
                      data-tone={item.kind === 'opportunity' ? 'good' : 'bad'}
                    >
                      {item.kind === 'opportunity' ? 'Cơ hội' : 'Rủi ro'}
                    </span>
                  </td>
                  <td className="al-l">
                    <strong>{item.title}</strong>
                  </td>
                  <td className="al-l">{item.owner ?? adapter.departments[0]}</td>
                  <td>{aop.fmtPct(item.probability, 0)}</td>
                  <td className={(imp?.netImpact ?? 0) >= 0 ? 'aop-pos' : 'aop-neg'}>
                    {aop.fmtMoney(imp?.netImpact ?? 0, { signed: true })}
                  </td>
                  <td className={(imp?.cashImpact ?? 0) >= 0 ? 'aop-pos' : 'aop-neg'}>
                    {aop.fmtMoney(imp?.cashImpact ?? 0, { signed: true })}
                  </td>
                  <td>{formatNodeValue(imp?.runwayImpact ?? 0, 'months', true)}</td>
                  <td>{aop.fmtMoney(imp?.expectedNet ?? 0, { signed: true })}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="aop-table-wrap">
        <table
          className="aop-table"
          aria-label={`Bảng ${company.thresholds.length} ngưỡng an toàn bắt buộc`}
        >
          <thead>
            <tr>
              <th className="al-l">{company.thresholds.length} ngưỡng an toàn của doanh nghiệp</th>
              <th>Điều kiện</th>
              <th>Giá trị hiện tại</th>
              <th className="al-l">Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {company.thresholds.map((thr) => {
              const ok = result.get(`thr.${thr.id}.ok`) === 1;
              return (
                <tr key={thr.id} data-threshold-id={thr.id} title={thr.reason}>
                  <td className="al-l">
                    <div>
                      <strong>{thr.label}</strong>
                    </div>
                    {thr.reason && (
                      <small style={{ color: 'var(--aop-muted)', display: 'block' }}>
                        {thr.reason}
                      </small>
                    )}
                  </td>
                  <td>
                    <ThresholdInput thr={thr} onCommit={updateThresholdLimit} />
                  </td>
                  <td>
                    <NodeNumber nodeId={`thr.${thr.id}.value`} />
                  </td>
                  <td className="al-l">
                    <ThresholdState id={thr.id} passes={ok} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <section
      className="aop-card"
      aria-label={standaloneSheet ? currentTitle : 'Bảng số liệu kế hoạch năm 7 trang liên kết'}
    >
      <div className="aop-card-hd">
        {standaloneSheet ? (
          <div>
            <span className="aop-card-title">{currentTitle}</span>
            <div style={{ fontSize: 11.8, color: 'var(--aop-muted)', marginTop: 2 }}>
              Bảng số liệu độc lập · Liên kết trực tiếp với toàn bộ các tài liệu còn lại
            </div>
          </div>
        ) : (
          <div className="aop-seg" role="tablist" aria-label="Chọn bảng số liệu">
            {SHEET_TABS.map((t) => (
              <button
                key={t.index}
                type="button"
                role="tab"
                aria-selected={viewSheet === t.index}
                className="aop-seg-btn"
                data-active={viewSheet === t.index ? 'true' : undefined}
                onClick={() => setActiveSheet(t.index)}
              >
                {t.short}
              </button>
            ))}
          </div>
        )}

        <div className="aop-bar-group">
          <button type="button" className="aop-btn" onClick={() => handleExport('tsv')}>
            <Download size={13} aria-hidden="true" />
            <span>Tải bảng dán Excel</span>
          </button>
          <button type="button" className="aop-btn" onClick={() => handleExport('csv')}>
            <Download size={13} aria-hidden="true" />
            <span>Tải file CSV</span>
          </button>
        </div>
      </div>

      <div className="aop-card-body">
        {!standaloneSheet && <div style={{ fontSize: 13.5, fontWeight: 800 }}>{currentTitle}</div>}
        {viewSheet === 1 && renderSheet1()}
        {viewSheet === 2 && renderSheet2()}
        {viewSheet === 3 && renderSheet3()}
        {viewSheet === 4 && renderSheet4()}
        {viewSheet === 5 && renderSheet5()}
        {viewSheet === 6 && renderSheet6()}
        {viewSheet === 7 && renderSheet7()}
      </div>
    </section>
  );
}

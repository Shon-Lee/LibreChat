import { useMemo } from 'react';
import { aop } from 'librechat-data-provider';
import { guessedMoneyFacts } from '../aop/evidence';

type Props = {
  artifactId: aop.ArtifactId;
  company: aop.CompanyT;
  result: aop.CompanyResult;
  scenarioId: aop.ScenarioId;
  facts: Record<aop.FactKey, aop.FactEntry>;
  onSelectScenario: (id: aop.ScenarioId) => void;
};

const SCENARIO_LIST: Array<{ id: aop.ScenarioId; label: string }> = [
  { id: 'conservative', label: 'Thận trọng' },
  { id: 'base', label: 'Chuẩn' },
  { id: 'stretch', label: 'Bứt phá' },
];

const get = (r: aop.CompanyResult, id: string, fallback = 0): number =>
  r.has(id) ? r.get(id) : fallback;

const fmtCompactMoney = (dong: number): string =>
  Math.abs(dong) >= 1e9 ? aop.fmtMoney(dong) : aop.fmtMoney(dong, { digits: 0 });

const shortThresholdName = (label: string): string => {
  const clean = label.trim();
  if (clean.length <= 24) {
    return clean;
  }
  const cut = clean.slice(0, 24);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 10 ? cut.slice(0, lastSpace) : cut).trim()}…`;
};

/** 12-month cash trajectory sparkline + 5-threshold status strip (for Hôm nay & Bảng 7). */
function CashAndThresholdsVisual({
  company,
  result,
  isEstimated,
}: {
  company: aop.CompanyT;
  result: aop.CompanyResult;
  isEstimated: boolean;
}) {
  const balances = aop.MONTHS.map((m) => get(result, aop.monthId('cash.balance', m)));
  const burn = get(result, 'cash.monthlyBurn');
  const runway = get(result, 'cash.minRunwayMonths');
  const t1 = company.thresholds.find((t) => t.id === 't1');
  const limitMonths =
    t1 && (t1.unit === 'months' || t1.unit === 'month' || t1.unit === 'tháng') ? t1.limit : 2;
  const limitDong = burn > 0 ? limitMonths * burn : 0;

  let lowIdx = 0;
  for (let i = 1; i < balances.length; i += 1) {
    if (balances[i] < balances[lowIdx]) {
      lowIdx = i;
    }
  }

  const allVals = [...balances, limitDong, 0];
  const minV = Math.min(...allVals);
  const maxV = Math.max(...allVals, 1);
  const span = Math.max(maxV - minV, 1);

  const W = 560;
  const H = 64;
  const padX = 8;
  const padY = 8;
  const plotW = W - padX * 2;
  const plotH = H - padY * 2;

  const toX = (i: number) => padX + (i / Math.max(balances.length - 1, 1)) * plotW;
  const toY = (v: number) => padY + (1 - (v - minV) / span) * plotH;

  const pts = balances.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`);
  const linePath = `M ${pts.join(' L ')}`;
  const areaPath = `${linePath} L ${toX(balances.length - 1).toFixed(1)},${(H - padY).toFixed(1)} L ${toX(0).toFixed(1)},${(H - padY).toFixed(1)} Z`;
  const limitY = toY(limitDong);
  const lowX = toX(lowIdx);
  const lowY = toY(balances[lowIdx]);
  const belowLimit = !isEstimated && (runway < limitMonths || balances[lowIdx] < 0);

  const thresholds = company.thresholds.map((t) => {
    const ok = result.has(`thr.${t.id}.ok`) ? result.get(`thr.${t.id}.ok`) === 1 : true;
    const tone: 'muted' | 'good' | 'bad' = isEstimated ? 'muted' : ok ? 'good' : 'bad';
    return { id: t.id, label: t.label, tone };
  });
  const okCount = thresholds.filter((t) => t.tone === 'good').length;

  return (
    <figure className="ci-viz" aria-label="Biểu đồ tiền mặt 12 tháng và 5 ngưỡng an toàn">
      <div className="ci-viz-hd">
        <span className="ci-viz-title">Dòng tiền 12 tháng</span>
        <span className="ci-viz-meta ci-num" data-tone={belowLimit ? 'warn' : undefined}>
          Đáy T{lowIdx + 1}: {aop.fmtMonths(runway)}
          {isEstimated ? ' (ước)' : ''}
        </span>
      </div>
      <svg
        className="ci-viz-svg"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Tiền thấp nhất vào tháng ${lowIdx + 1}, đủ chi ${aop.fmtMonths(runway)}`}
      >
        <defs>
          <linearGradient id="ci-viz-cash-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.14" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.01" />
          </linearGradient>
        </defs>
        {burn > 0 && (
          <line
            x1={padX}
            y1={limitY}
            x2={W - padX}
            y2={limitY}
            className="ci-viz-limit"
            strokeDasharray="3 3"
          />
        )}
        <path d={areaPath} className="ci-viz-area" />
        <path d={linePath} className="ci-viz-line" />
        <circle
          cx={lowX}
          cy={lowY}
          r="3.5"
          className={belowLimit ? 'ci-viz-dot-warn' : 'ci-viz-dot'}
        />
      </svg>
      <div className="ci-viz-axis ci-num">
        <span>T1</span>
        <span>Ngưỡng {aop.fmtMonths(limitMonths)}</span>
        <span>T12: {fmtCompactMoney(balances[balances.length - 1] ?? 0)}</span>
      </div>
      <div className="ci-viz-thr">
        <div className="ci-viz-thr-hd">
          <span>5 ngưỡng kiểm soát</span>
          <span className="ci-num">
            {isEstimated ? 'Chờ số thật' : `${okCount}/${thresholds.length} đạt`}
          </span>
        </div>
        <div className="ci-viz-thr-dots" role="list">
          {thresholds.map((t) => (
            <span
              key={t.id}
              role="listitem"
              className="ci-viz-thr-item"
              data-tone={t.tone}
              title={t.label}
            >
              <i className="ci-viz-thr-dot" aria-hidden="true" />
              <span>{shortThresholdName(t.label)}</span>
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}

/** Proportional horizontal structure bars (for Sheet 5 & Sheet 6). */
function ProfitStructureVisual({
  result,
  isEstimated,
}: {
  result: aop.CompanyResult;
  isEstimated: boolean;
}) {
  const revenue = Math.max(0, get(result, 'pl.revenue'));
  const gross = get(result, 'pl.gross');
  const opex = Math.abs(get(result, 'pl.opex'));
  const net = get(result, 'pl.net');
  const base = Math.max(revenue, Math.abs(gross), opex, Math.abs(net), 1);

  const rows: Array<{
    label: string;
    value: number;
    pct: string;
    tone: 'ink' | 'brand' | 'muted' | 'good' | 'bad';
  }> = [
    { label: 'Doanh thu', value: revenue, pct: '100%', tone: 'ink' },
    {
      label: 'Lãi gộp',
      value: gross,
      pct: revenue > 0 ? aop.fmtPct(gross / revenue, 1) : '0%',
      tone: 'brand',
    },
    {
      label: 'Chi vận hành',
      value: opex,
      pct: revenue > 0 ? aop.fmtPct(opex / revenue, 1) : '0%',
      tone: 'muted',
    },
    {
      label: 'Lãi ròng',
      value: net,
      pct: revenue > 0 ? aop.fmtPct(net / revenue, 1) : '0%',
      tone: net >= 0 ? 'good' : 'bad',
    },
  ];

  return (
    <figure className="ci-viz" aria-label="Cơ cấu doanh thu, chi phí và lãi ròng">
      <div className="ci-viz-hd">
        <span className="ci-viz-title">Cơ cấu lãi lỗ cả năm</span>
        {isEstimated && <span className="ci-viz-meta">Đang dùng số ước</span>}
      </div>
      <div className="ci-viz-bars">
        {rows.map((row) => {
          const widthPct = Math.max(3, Math.min(100, (Math.abs(row.value) / base) * 100));
          return (
            <div key={row.label} className="ci-viz-bar-row">
              <div className="ci-viz-bar-top">
                <span className="ci-viz-bar-lbl">{row.label}</span>
                <span className="ci-viz-bar-val ci-num">
                  {fmtCompactMoney(row.value)}
                  <span className="ci-viz-bar-pct"> · {row.pct}</span>
                </span>
              </div>
              <div className="ci-viz-track" aria-hidden="true">
                <span
                  className="ci-viz-fill"
                  data-tone={row.tone}
                  style={{ width: `${widthPct.toFixed(1)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

/** Interactive 3-scenario mini bar comparison — click any bar to switch scenario live. */
function ScenarioCompareVisual({
  company,
  scenarioId,
  isEstimated,
  onSelectScenario,
}: {
  company: aop.CompanyT;
  scenarioId: aop.ScenarioId;
  isEstimated: boolean;
  onSelectScenario: (id: aop.ScenarioId) => void;
}) {
  const rows = useMemo(
    () =>
      SCENARIO_LIST.map((sc) => {
        const evaluated = aop.evaluateCompany(company, { scenarioId: sc.id });
        return {
          id: sc.id,
          label: sc.label,
          revenue: Math.max(0, get(evaluated, 'pl.revenue')),
          net: get(evaluated, 'pl.net'),
        };
      }),
    [company],
  );
  const maxRev = Math.max(...rows.map((r) => r.revenue), 1);

  return (
    <figure className="ci-viz" aria-label="So sánh doanh thu và lãi ròng 3 kịch bản">
      <div className="ci-viz-hd">
        <span className="ci-viz-title">So sánh 3 kịch bản</span>
        <span className="ci-viz-meta">
          {isEstimated ? 'Số ước · bấm để thử' : 'Bấm một dòng để chuyển'}
        </span>
      </div>
      <div className="ci-viz-bars">
        {rows.map((row) => {
          const active = row.id === scenarioId;
          const widthPct = Math.max(8, Math.min(100, (row.revenue / maxRev) * 100));
          return (
            <button
              key={row.id}
              type="button"
              className="ci-viz-sc-btn"
              data-active={active ? 'true' : undefined}
              aria-pressed={active}
              onClick={() => onSelectScenario(row.id)}
            >
              <div className="ci-viz-bar-top">
                <span className="ci-viz-bar-lbl">{row.label}</span>
                <span className="ci-viz-bar-val ci-num">
                  {fmtCompactMoney(row.revenue)}
                  <span className="ci-viz-bar-pct"> · lãi {fmtCompactMoney(row.net)}</span>
                </span>
              </div>
              <div className="ci-viz-track" aria-hidden="true">
                <span
                  className="ci-viz-fill"
                  data-tone={active ? 'brand' : 'muted'}
                  style={{ width: `${widthPct.toFixed(1)}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </figure>
  );
}

/**
 * Compact Claude/Antigravity-style inline SVG visual embedded inside Quân sư's advice turn.
 * Driven 100% by the live evaluateCompany() graph at zero AI token cost.
 */
export default function AdvisorVisual({
  artifactId,
  company,
  result,
  scenarioId,
  facts,
  onSelectScenario,
}: Props) {
  const isEstimated = guessedMoneyFacts(facts).length > 0;

  if (artifactId === 'today' || artifactId === 'sheet-7') {
    return <CashAndThresholdsVisual company={company} result={result} isEstimated={isEstimated} />;
  }
  if (artifactId === 'sheet-6' || artifactId === 'sheet-5') {
    return <ProfitStructureVisual result={result} isEstimated={isEstimated} />;
  }
  return (
    <ScenarioCompareVisual
      company={company}
      scenarioId={scenarioId}
      isEstimated={isEstimated}
      onSelectScenario={onSelectScenario}
    />
  );
}

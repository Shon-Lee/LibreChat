import { aop } from 'librechat-data-provider';
import { MONTHS, cx, fmt } from './labels';
import { lowMonth } from './model';
import { Table } from './parts';

/** A chart figure: one decimal at most, none for a whole number, two when one would show zero. */
const figure = (v: number): string => {
  const r = Math.round(v * 10) / 10;
  if (r === 0 && v !== 0) {
    return fmt(v, 2);
  }
  return fmt(r, Number.isInteger(r) ? 0 : 1);
};

/** Splits a category name at the space nearest its middle when it is wider than its slot. */
const lines = (label: string, width: number): string[] => {
  if (label.length * 6 <= width || !label.includes(' ')) {
    return [label];
  }
  const mid = label.length / 2;
  let at = -1;
  for (let i = 0; i < label.length; i++) {
    if (label[i] === ' ' && (at < 0 || Math.abs(i - mid) < Math.abs(at - mid))) {
      at = i;
    }
  }
  return [label.slice(0, at), label.slice(at + 1)];
};

/** From this year's revenue to the target: totals in grey, gains in green, losses in red. */
export function Waterfall({ fall }: { fall: aop.plan2.Fall }) {
  const W = 720;
  const L = 44;
  const R = 12;
  const T = 24;
  const n = fall.steps.length;
  const slot = (W - L - R) / n;
  const names = fall.steps.map((s) => lines(s.label, slot - 4));
  /** A second line under any category pushes the axis note down instead of onto it. */
  const extra = names.some((name) => name.length > 1) ? 14 : 0;
  const H = 256 + extra;
  const B = 40 + extra;
  const bw = slot * 0.62;
  const y = (v: number) => T + (H - T - B) * (1 - (v - fall.min) / (fall.max - fall.min));
  const ty = fall.target === null ? null : y(fall.target);
  const span = fall.max - fall.min;
  const stepT = span > 20 ? 10 : 2;
  const ticks: number[] = [];
  for (let v = Math.ceil(fall.min / stepT) * stepT; v <= fall.max; v += stepT) {
    ticks.push(v);
  }
  let run = 0;
  const tops: Array<{ x: number; y: number }> = [];
  const bars = fall.steps.map((s, i) => {
    let a: number;
    let b: number;
    let fill: string;
    if (s.total) {
      run = s.value;
      a = fall.min;
      b = s.value;
      fill = 'bar-total';
    } else {
      a = run;
      b = run + s.value;
      run = b;
      fill = s.value < 0 ? 'bar-down' : 'bar-up';
    }
    const top = y(Math.max(a, b));
    const h = Math.max(1.5, Math.abs(y(a) - y(b)));
    const x = L + slot * i + (slot - bw) / 2;
    const label = s.total
      ? figure(s.value)
      : `${s.value > 0 ? '+' : '−'}${figure(Math.abs(s.value))}`;
    const name = names[i];
    // Lift the bar figure clear of the dashed target line whenever the target sits just above the bar.
    let labelY = top - 5;
    if (ty !== null && ty >= labelY - 12 && ty <= labelY + 3) {
      labelY = Math.max(12, Math.min(labelY, ty - 6));
    }
    tops.push({ x: x + bw / 2, y: labelY });
    return (
      <g key={i}>
        <rect x={x} y={top} width={bw} height={h} rx={2} className={fill} />
        <text
          className={cx(s.total ? 'ax-ink' : 'ax', 'wf-val')}
          x={x + bw / 2}
          y={labelY}
          textAnchor="middle"
        >
          {label}
        </text>
        <text className="ax" x={x + bw / 2} y={H - B + 16} textAnchor="middle">
          {name.length === 1
            ? s.label
            : name.map((part, k) => (
                <tspan key={k} x={x + bw / 2} dy={k === 0 ? 0 : 13}>
                  {k === 0 ? `${part} ` : part}
                </tspan>
              ))}
        </text>
      </g>
    );
  });
  const targetText = fall.target === null ? '' : `Đích anh/chị đặt: ${figure(fall.target)}`;
  /** The target's name goes under its line when a bar's figure already sits where it would go. */
  const below =
    ty !== null &&
    tops.some((t) => t.x - 30 < L + 6 + targetText.length * 6 && Math.abs(t.y - (ty - 6)) < 13);
  return (
    <>
      <div className="p2-chart">
        <svg
          className="p2-ch"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Cầu từ năm nay tới đích"
          style={{ minWidth: 560 }}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line className="gridln" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
              <text className="ax" x={L - 6} y={y(v) + 4} textAnchor="end">
                {figure(v)}
              </text>
            </g>
          ))}
          {ty !== null && (
            <line x1={L} x2={W - R} y1={ty} y2={ty} className="ln-target" strokeDasharray="5 4" />
          )}
          {bars}
          {ty !== null && (
            <text
              x={L + 6}
              y={below ? ty + 14 : ty - 6}
              textAnchor="start"
              className="ax ax-warn wf-val"
            >
              {targetText}
            </text>
          )}
          <text className="ax" x={L} y={H - 6}>
            Trục bắt đầu từ {figure(fall.min)} {fall.unit} để thấy rõ phần đổi
          </text>
        </svg>
      </div>
      <div className="p2-chart-hint">Vuốt ngang để xem hết biểu đồ</div>
    </>
  );
}

/** Output or hours per period against the limit; a band marks the good range when there is one. */
export function CapRows({ cap }: { cap: aop.plan2.Capacity }) {
  const pos = (v: number) => Math.min(100, (v / cap.max) * 100);
  const band = cap.band;
  return (
    <div className="p2-cap">
      {cap.rows.map((r, i) => {
        const over = cap.kind === 'q' ? r.value > cap.limit : !!band && r.value > band[1];
        let cls = 'f-ok';
        if (r.value > cap.limit) {
          cls = 'f-over';
        } else if (cap.kind === 'm' && band && r.value > band[1]) {
          cls = 'f-hi';
        }
        return (
          <div className="p2-cap-r" key={i}>
            <span>{r.label}</span>
            <span className="p2-trk">
              {band && (
                <span
                  className="band"
                  style={{ left: `${pos(band[0])}%`, width: `${pos(band[1]) - pos(band[0])}%` }}
                />
              )}
              <span className={`fil ${cls}`} style={{ width: `${pos(r.value)}%` }} />
              <span className="lim" style={{ left: `${pos(cap.limit)}%` }} title={cap.limitLabel} />
            </span>
            <span className={cx('num p2-cap-v', over && 'over')}>
              {r.value}
              {cap.unit ?? (cap.kind === 'q' ? ' t' : '%')}
            </span>
          </div>
        );
      })}
      <div className="p2-legend">
        {band && (
          <span>
            <i className="lg-band" />
            vùng tốt {band[0]} đến {band[1]}%
          </span>
        )}
        <span>
          <i className="lg-ink" />
          {cap.limitLabel}
        </span>
        {band && (
          <span>
            <i className="lg-warn" />
            trên vùng tốt
          </span>
        )}
        <span>
          <i className="lg-bad" />
          vượt giới hạn
        </span>
      </div>
    </div>
  );
}

/** A round gridline step giving about four lines over `span`: 1, 2 or 5 times a power of ten. */
export function niceStep(span: number): number {
  if (!(span > 0)) {
    return 1;
  }
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const unit = [1, 2, 5, 10].find((m) => m * mag >= raw) ?? 10;
  return unit * mag;
}

/** Month-end cash with the floor; customers' prepaid money shows as a band above free cash. */
export function CashChart({ cash }: { cash: aop.plan2.CashSeries }) {
  const W = 720;
  const H = 240;
  const L = 44;
  const R = 14;
  const T = 16;
  const B = 30;
  const n = cash.free.length;
  const all = [...cash.free, ...(cash.acct ?? []), cash.threshold];
  const step = niceStep(Math.max(cash.max, ...all) - Math.min(0, ...all));
  const lo = Math.floor(Math.min(0, ...all) / step) * step;
  const hi = Math.max(Math.ceil(Math.max(cash.max, ...all) / step) * step, lo + step);
  const x = (i: number) => L + ((W - L - R) / (n - 1)) * i;
  const y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const grid: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) {
    grid.push(Math.round(v * 1e6) / 1e6);
  }
  const pts = (arr: number[]) => arr.map((v, i) => `${x(i)},${y(v)}`);
  const mi = lowMonth(cash.free);
  return (
    <>
      <div className="p2-chart">
        <svg
          className="p2-ch"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Tiền cuối từng tháng, thấp nhất ${fmt(cash.free[mi])} tỷ ở tháng ${mi}`}
          style={{ minWidth: 520 }}
        >
          {grid.map((v) => (
            <g key={v}>
              <line className="gridln" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
              <text className="ax" x={L - 6} y={y(v) + 4} textAnchor="end">
                {fmt(v, Number.isInteger(v) ? 0 : 1)}
              </text>
            </g>
          ))}
          {MONTHS.slice(0, n).map((t, i) => (
            <text key={t} className="ax" x={x(i)} y={H - 10} textAnchor="middle">
              {t}
            </text>
          ))}
          {cash.acct && (
            <>
              <polygon
                points={`${pts(cash.acct).join(' ')} ${pts(cash.free).reverse().join(' ')}`}
                className="ar-prepaid"
              />
              <polyline points={pts(cash.acct).join(' ')} className="ln-acct" />
            </>
          )}
          <line
            x1={L}
            x2={W - R}
            y1={y(cash.threshold)}
            y2={y(cash.threshold)}
            className="ln-th"
            strokeDasharray="5 4"
          />
          <text x={W - R} y={y(cash.threshold) + 14} textAnchor="end" className="ax ax-bad">
            {cash.thLabel}
          </text>
          <polyline points={pts(cash.free).join(' ')} className="ln-free" />
          {cash.free.map((v, i) => (
            <circle
              key={i}
              cx={x(i)}
              cy={y(v)}
              r={i === mi ? 4.5 : 2.5}
              className={i === mi ? 'dot-low' : 'dot'}
            />
          ))}
        </svg>
      </div>
      <div className="p2-chart-hint">Vuốt ngang để xem hết biểu đồ</div>
    </>
  );
}

export function CashTable({ cash }: { cash: aop.plan2.CashSeries }) {
  const f = (v: number) => v.toFixed(1).replace('.', ',');
  const head = ['', 'Đầu năm', ...MONTHS.slice(1)];
  const rows = cash.acct
    ? [
        ['Tiền trong tài khoản', ...cash.acct.map(f)],
        ['Phần khách trả trước', ...cash.acct.map((a, i) => f(a - cash.free[i]))],
        ['Tiền rảnh', ...cash.free.map(f)],
      ]
    : [['Tiền cuối tháng', ...cash.free.map(f)]];
  return <Table head={head} rows={rows} />;
}

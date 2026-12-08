import type { VizDivergingBlock } from './types';
import { clampPct, formatVnd, VizHeader } from './primitives';
import { COPY } from './copy';

export default function DivergingRankingCard({ block }: { block: VizDivergingBlock }) {
  const rows = [...block.rows].sort((a, b) => b.valueVnd - a.valueVnd);
  const peak = Math.max(1, ...rows.map((r) => Math.abs(r.valueVnd)));
  const gain = rows.filter((r) => r.valueVnd > 0).reduce((s, r) => s + r.valueVnd, 0);
  const drain = rows.filter((r) => r.valueVnd < 0).reduce((s, r) => s + r.valueVnd, 0);

  return (
    <section className="cos-viz cos-viz-card cos-viz-diverging">
      <VizHeader
        title={block.title}
        sub={
          <span className="num">{`Đẻ tiền ${formatVnd(gain)} · Ăn mòn ${formatVnd(drain)} · Còn lại ${formatVnd(gain + drain)}`}</span>
        }
      />
      <div className="cos-viz-dv-axis" aria-hidden="true">
        <span>{COPY.anMonLai}</span>
        <span>{block.axisLabel ?? 'Lãi thật sau mọi chi phí'}</span>
        <span>{COPY.deRaLai}</span>
      </div>
      <ul className="cos-viz-dv">
        {rows.map((r, i) => {
          const w = clampPct((Math.abs(r.valueVnd) / peak) * 50);
          const negative = r.valueVnd < 0;
          return (
            <li key={`${r.label}-${i}`} data-negative={negative || undefined}>
              <span className="cos-viz-dv-label" title={r.note}>
                {r.label}
                {r.note && <small>{r.note}</small>}
              </span>
              <span className="cos-viz-dv-track">
                <i className="cos-viz-dv-zero" aria-hidden="true" />
                <span
                  className="cos-viz-dv-bar"
                  style={
                    negative ? { right: '50%', width: `${w}%` } : { left: '50%', width: `${w}%` }
                  }
                />
              </span>
              <b className="num">
                {r.valueVnd > 0 ? `+${formatVnd(r.valueVnd)}` : formatVnd(r.valueVnd)}
              </b>
            </li>
          );
        })}
      </ul>
      {block.takeaway && <p className="cos-viz-takeaway">{block.takeaway}</p>}
    </section>
  );
}

import type { VizPaceMonth, VizTone } from './types';
import { clampPct, DotBadge, formatNum, VizHeader } from './primitives';
import { COPY } from './copy';

/** Miss beyond tolerance is amber; beyond twice the tolerance is red. Over-delivery stays ink. */
export function paceTone(
  planned: number | null,
  actual: number | null,
  tolerancePct: number,
): VizTone {
  if (planned == null || actual == null || planned === 0) {
    return 'neutral';
  }
  const gap = (planned - actual) / Math.abs(planned);
  if (gap > (tolerancePct * 2) / 100) {
    return 'bad';
  }
  return gap > tolerancePct / 100 ? 'warn' : 'ok';
}

const PACE_LABEL: Record<VizTone, string> = {
  ok: 'Đúng nhịp',
  warn: 'Chậm nhịp',
  bad: 'Hụt nặng',
  neutral: 'Chưa đủ số',
};

export default function PaceSparkbars12M({
  title,
  unit,
  months,
  tolerancePct = 10,
  formatValue,
  onSelectMonth,
}: {
  title: string;
  unit?: string;
  months: VizPaceMonth[];
  tolerancePct?: number;
  formatValue?: (value: number) => string;
  onSelectMonth?: (month: number) => void;
}) {
  const fmt = formatValue ?? ((v: number) => formatNum(v, unit));
  const byMonth = new Map(months.map((m) => [m.month, m]));
  const all = Array.from(
    { length: 12 },
    (_, i) => byMonth.get(i + 1) ?? { month: i + 1, planned: null, actual: null },
  );
  const peak = Math.max(1, ...all.flatMap((m) => [m.planned ?? 0, m.actual ?? 0]));
  const done = all.filter((m) => m.actual != null);
  const ytdActual = done.reduce((s, m) => s + (m.actual ?? 0), 0);
  const ytdPlanned = done.reduce((s, m) => s + (m.planned ?? 0), 0);
  const ytdTone = paceTone(ytdPlanned || null, done.length ? ytdActual : null, tolerancePct);

  return (
    <section className="cos-viz cos-viz-card cos-viz-pace">
      <VizHeader
        title={title}
        sub={
          done.length > 0
            ? `Lũy kế ${done.length} tháng: ${fmt(ytdActual)} / kế hoạch ${fmt(ytdPlanned)}`
            : 'Chưa có số thực đạt tháng nào.'
        }
        aside={
          done.length > 0 ? <DotBadge tone={ytdTone}>{PACE_LABEL[ytdTone]}</DotBadge> : undefined
        }
      />
      <div className="cos-viz-bars">
        {all.map((m) => {
          const tone = paceTone(m.planned, m.actual, tolerancePct);
          const label = `T${m.month}: ${m.actual != null ? `thực đạt ${fmt(m.actual)}` : 'chưa nhập'}${m.planned != null ? ` / kế hoạch ${fmt(m.planned)}` : ''}`;
          const body = (
            <>
              <span className="cos-viz-bar-track">
                {m.planned != null && (
                  <span
                    className="cos-viz-bar-plan"
                    style={{ bottom: `${clampPct((m.planned / peak) * 100)}%` }}
                  />
                )}
                {m.actual != null && (
                  <span
                    className="cos-viz-bar-fill"
                    data-tone={tone}
                    style={{ height: `${clampPct((m.actual / peak) * 100)}%` }}
                  />
                )}
              </span>
              <span className="cos-viz-bar-m num">{`T${m.month}`}</span>
            </>
          );
          return onSelectMonth ? (
            <button
              key={m.month}
              type="button"
              className="cos-viz-bar"
              aria-label={`${label}. Bấm để sửa`}
              title={m.note ?? label}
              onClick={() => onSelectMonth(m.month)}
            >
              {body}
            </button>
          ) : (
            <span
              key={m.month}
              className="cos-viz-bar"
              role="img"
              aria-label={label}
              title={m.note ?? label}
            >
              {body}
            </span>
          );
        })}
      </div>
      <div className="cos-viz-legend">
        <span>
          <i data-kind="plan" aria-hidden="true" />
          {COPY.keHoach}
        </span>
        <span>
          <i data-kind="actual" aria-hidden="true" />
          {COPY.thucDat}
        </span>
        <span className="num">{`Lệch quá ${tolerancePct}% tô vàng, quá ${tolerancePct * 2}% tô đỏ`}</span>
      </div>
    </section>
  );
}

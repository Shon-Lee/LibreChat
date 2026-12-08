import { Siren } from 'lucide-react';
import type { VizEarlyWarning, VizRedLine, VizTone } from './types';
import { clampPct, DotBadge, formatNum } from './primitives';
import { COPY } from './copy';

type Zone = 'safe' | 'watch' | 'breached';

/** Where the current value sits relative to the yellow threshold and the hard red limit. */
export function redLineZone(
  line: Pick<VizRedLine, 'current' | 'yellowThreshold' | 'redLimit' | 'direction'>,
): Zone {
  const { current, yellowThreshold, redLimit, direction } = line;
  if (direction === 'max') {
    if (current >= redLimit) {
      return 'breached';
    }
    return current >= yellowThreshold ? 'watch' : 'safe';
  }
  if (current <= redLimit) {
    return 'breached';
  }
  return current <= yellowThreshold ? 'watch' : 'safe';
}

const ZONE_TONE: Record<Zone, VizTone> = { safe: 'ok', watch: 'warn', breached: 'bad' };
const ZONE_LABEL: Record<Zone, string> = {
  safe: 'An toàn',
  watch: 'Sát ngưỡng',
  breached: 'Vượt ranh giới',
};
const WARN_TONE: Record<VizEarlyWarning['status'], VizTone> = {
  ok: 'ok',
  watch: 'warn',
  alert: 'bad',
};
const WARN_LABEL: Record<VizEarlyWarning['status'], string> = {
  ok: 'Đèn xanh',
  watch: 'Đèn vàng',
  alert: 'Đèn đỏ',
};

export default function BulletToleranceGauge({
  line,
  target,
  earlyWarning,
  formatValue,
  onTriggerAction,
}: {
  line: VizRedLine;
  /** Optional plan target drawn as a thin ink tick. */
  target?: number;
  earlyWarning?: VizEarlyWarning;
  formatValue?: (value: number) => string;
  onTriggerAction?: (lineId: string) => void;
}) {
  const fmt = formatValue ?? ((v: number) => formatNum(v, line.unit));
  const zone = redLineZone(line);
  const values = [line.current, line.yellowThreshold, line.redLimit, target ?? 0, 0];
  const lo = Math.min(...values, 0);
  const hi = Math.max(...values) * 1.2 || 1;
  const pos = (v: number) => clampPct(((v - lo) / (hi - lo)) * 100);
  const yellow = pos(line.yellowThreshold);
  const red = pos(line.redLimit);
  const warnZone =
    line.direction === 'max'
      ? { left: yellow, width: red - yellow }
      : { left: red, width: yellow - red };
  const breachZone =
    line.direction === 'max' ? { left: red, width: 100 - red } : { left: 0, width: red };

  return (
    <section className="cos-viz cos-viz-card cos-viz-gauge" data-zone={zone}>
      <header className="cos-viz-gauge-hd">
        <div className="cos-viz-hd-copy">
          <h3 className="cos-viz-title">{line.label}</h3>
          <p className="cos-viz-sub">{line.metric}</p>
        </div>
        <div className="cos-viz-gauge-val">
          <strong className="num">{fmt(line.current)}</strong>
          <DotBadge tone={ZONE_TONE[zone]}>{ZONE_LABEL[zone]}</DotBadge>
        </div>
      </header>

      <div
        className="cos-viz-track"
        role="meter"
        aria-label={line.label}
        aria-valuemin={lo}
        aria-valuemax={hi}
        aria-valuenow={line.current}
        aria-valuetext={`${fmt(line.current)} · ranh giới đỏ ${fmt(line.redLimit)}`}
      >
        <span
          className="cos-viz-zone"
          data-kind="warn"
          style={{ left: `${warnZone.left}%`, width: `${Math.max(0, warnZone.width)}%` }}
        />
        <span
          className="cos-viz-zone"
          data-kind="breach"
          style={{ left: `${breachZone.left}%`, width: `${Math.max(0, breachZone.width)}%` }}
        />
        <span
          className="cos-viz-fill"
          data-zone={zone}
          style={{ width: `${pos(line.current)}%` }}
        />
        {target != null && (
          <span className="cos-viz-tick" data-kind="target" style={{ left: `${pos(target)}%` }} />
        )}
        <span className="cos-viz-tick" data-kind="limit" style={{ left: `${red}%` }} />
      </div>
      <div className="cos-viz-scale num">
        <span>{`Ngưỡng vàng ${fmt(line.yellowThreshold)}`}</span>
        {target != null && <span>{`Mục tiêu ${fmt(target)}`}</span>}
        <span className="cos-viz-scale-limit">{`Ranh giới đỏ ${fmt(line.redLimit)}`}</span>
      </div>
      <p className="cos-viz-rule">{line.autoRule}</p>

      {earlyWarning && (
        <div className="cos-viz-warnstrip" data-status={earlyWarning.status}>
          <div className="cos-viz-warnstrip-copy">
            <span className="cos-viz-kicker">
              <Siren size={13} strokeWidth={1.5} aria-hidden="true" />
              {COPY.denBaoSom}
            </span>
            <strong>{earlyWarning.indicator}</strong>
            <span className="cos-viz-sub num">
              {`${earlyWarning.currentReading ? `Đang: ${earlyWarning.currentReading} · ` : ''}Vàng: ${earlyWarning.yellowThreshold} · Đỏ: ${earlyWarning.redThreshold}`}
            </span>
            <span className="cos-viz-sub">{`Hứa trước: ${earlyWarning.precommittedAction}`}</span>
          </div>
          <div className="cos-viz-warnstrip-act">
            <DotBadge tone={WARN_TONE[earlyWarning.status]}>
              {WARN_LABEL[earlyWarning.status]}
            </DotBadge>
            {onTriggerAction && earlyWarning.status !== 'ok' && (
              <button
                type="button"
                className="cos-viz-btn"
                data-variant="primary"
                onClick={() => onTriggerAction(line.id)}
              >
                {COPY.lamNgayViecDaHua}
              </button>
            )}
          </div>
        </div>
      )}
      <span className="cos-viz-source">{`Nguồn: ${line.source}`}</span>
    </section>
  );
}

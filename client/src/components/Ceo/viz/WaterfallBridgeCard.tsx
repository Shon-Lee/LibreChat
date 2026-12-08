import { useMemo } from 'react';
import type { VizWaterfallBlock } from './types';
import { compileMoneyBridge } from '../archify/compileCeoEaGraphs';
import { clampPct, formatVnd, VizHeader } from './primitives';
import ArchifyEmbed from '../archify/ArchifyEmbed';
import { bridgeBars } from './bridge';

export { bridgeBars };

/** Money bridge drawn by the Archify waterfall; the bar list stays as the readable fallback. */
export default function WaterfallBridgeCard({ block }: { block: VizWaterfallBlock }) {
  const bars = bridgeBars(block.steps);
  const compiled = useMemo(() => compileMoneyBridge(block), [block]);
  const values = bars.flatMap((b) => [b.from, b.to]);
  const lo = Math.min(0, ...values);
  const hi = Math.max(1, ...values);
  const pos = (v: number) => clampPct(((v - lo) / (hi - lo)) * 100);

  return (
    <section className="cos-viz cos-viz-card cos-viz-waterfall">
      <VizHeader title={block.title} />
      {compiled.ok && <ArchifyEmbed svg={compiled.svg} testId="viz-waterfall-svg" />}
      <ul className="cos-viz-wf" data-compact={compiled.ok || undefined}>
        {bars.map((b, i) => {
          const left = pos(Math.min(b.from, b.to));
          const width = Math.max(0.6, pos(Math.max(b.from, b.to)) - left);
          const amount = b.kind === 'start' || b.kind === 'total' ? b.to : b.to - b.from;
          return (
            <li
              key={`${b.label}-${i}`}
              data-kind={b.kind}
              data-negative={(b.kind === 'total' && b.to < 0) || undefined}
            >
              <span className="cos-viz-wf-label">{b.label}</span>
              <span className="cos-viz-wf-track">
                <span className="cos-viz-wf-bar" style={{ left: `${left}%`, width: `${width}%` }} />
              </span>
              <b className="cos-viz-wf-val num">
                {b.kind === 'plus' ? `+${formatVnd(amount)}` : formatVnd(amount)}
              </b>
            </li>
          );
        })}
      </ul>
      {block.takeaway && <p className="cos-viz-takeaway">{block.takeaway}</p>}
    </section>
  );
}

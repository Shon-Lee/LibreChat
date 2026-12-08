import type { VizWaterfallBlock } from './types';

export type BridgeBar = {
  label: string;
  from: number;
  to: number;
  kind: VizWaterfallBlock['steps'][number]['kind'];
};

/** Running bridge: start/total bars rise from 0, minus/plus bars float between running totals. */
export function bridgeBars(steps: VizWaterfallBlock['steps']): BridgeBar[] {
  let running = 0;
  return steps.map((s) => {
    if (s.kind === 'start') {
      running = s.valueVnd;
      return { label: s.label, from: 0, to: running, kind: s.kind };
    }
    if (s.kind === 'total') {
      // Totals show the computed running figure so the bridge always reconciles.
      return { label: s.label, from: 0, to: running, kind: s.kind };
    }
    const delta = s.kind === 'minus' ? -Math.abs(s.valueVnd) : Math.abs(s.valueVnd);
    const from = running;
    running += delta;
    return { label: s.label, from, to: running, kind: s.kind };
  });
}

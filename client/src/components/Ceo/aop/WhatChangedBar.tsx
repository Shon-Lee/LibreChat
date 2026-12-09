import { X, Sparkles } from 'lucide-react';
import { formatNodeValue, useAopGraph } from './GraphProvider';

export default function WhatChangedBar() {
  const { lastDelta, dismissDelta, inspectNode } = useAopGraph();

  if (!lastDelta || (lastDelta.changed.length === 0 && lastDelta.flips.length === 0)) {
    return null;
  }

  const movedHeadline = lastDelta.headline.filter((d) => Math.abs(d.delta) > 1e-9);
  const candidates = movedHeadline.length > 0 ? movedHeadline : lastDelta.changed;
  const seenLabels = new Set<string>();
  const topThree = candidates
    .filter((item) => {
      const sig = `${item.label}|${formatNodeValue(item.before, item.unit)}|${formatNodeValue(item.after, item.unit)}`;
      if (seenLabels.has(sig)) {
        return false;
      }
      seenLabels.add(sig);
      return true;
    })
    .slice(0, 3);

  return (
    <div className="aop-delta-bar" role="status" aria-label="Điều gì vừa đổi">
      <div className="aop-bar-group">
        <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Sparkles size={14} aria-hidden="true" />
          Điều gì vừa đổi:
        </strong>
        {topThree.map((item) => (
          <button
            key={item.id}
            type="button"
            className="aop-badge"
            data-tone={item.delta >= 0 ? 'good' : 'warn'}
            style={{ cursor: 'pointer' }}
            onClick={() => inspectNode(item.id)}
          >
            <span>{item.label}:</span>
            <span>{formatNodeValue(item.before, item.unit)}</span>
            <span>-&gt;</span>
            <span>{formatNodeValue(item.after, item.unit)}</span>
            <span>({formatNodeValue(item.delta, item.unit, true)})</span>
          </button>
        ))}
        {lastDelta.flips.map((flip) => (
          <span
            key={flip.id}
            className="aop-badge"
            data-tone={flip.after ? 'good' : 'bad'}
          >
            Ngưỡng {flip.label}: {flip.after ? 'đạt trở lại' : 'chuyển sang vi phạm'}
          </span>
        ))}
      </div>
      <button
        type="button"
        className="aop-btn"
        onClick={dismissDelta}
        aria-label="Đóng thông báo thay đổi"
      >
        <X size={13} aria-hidden="true" />
        <span>Đóng</span>
      </button>
    </div>
  );
}

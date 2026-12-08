import { useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import type { VizBeforeAfterBlock } from './types';
import { DotBadge, HabitDots } from './primitives';
import { COPY } from './copy';

export default function BeforeAfterPatchCard({
  block,
  habitWeeksCompleted = 0,
  onApply,
}: {
  block: VizBeforeAfterBlock;
  habitWeeksCompleted?: number;
  onApply?: (patchId?: string, flowSlug?: string) => void;
}) {
  const [applied, setApplied] = useState(false);
  const weeks = block.habitWeeksRequired || 4;

  return (
    <section className="cos-viz cos-viz-card cos-viz-gatecard">
      <header className="cos-viz-hd">
        <div className="cos-viz-hd-copy">
          <span className="cos-viz-kicker cos-viz-ai">
            <Sparkles size={13} strokeWidth={1.5} aria-hidden="true" />
            {COPY.quanSuDeXuat}
          </span>
          <h3 className="cos-viz-title">{block.title}</h3>
        </div>
      </header>
      <div className="cos-viz-patch" data-layout="split">
        <div className="cos-viz-diff" data-side="before">
          <span className="cos-viz-diff-label">{COPY.dangChayRoTien}</span>
          <strong>{block.before.title}</strong>
          <p>{block.before.detail}</p>
          {block.before.leak && <DotBadge tone="bad">{block.before.leak}</DotBadge>}
        </div>
        <div className="cos-viz-diff-arrow" aria-hidden="true">
          <ArrowRight size={14} strokeWidth={1.5} />
        </div>
        <div className="cos-viz-diff" data-side="after">
          <span className="cos-viz-diff-label">{COPY.banVaDeXuat}</span>
          <strong>{block.after.title}</strong>
          <p>{block.after.detail}</p>
        </div>
      </div>
      <div className="cos-viz-habit-row">
        <span className="num">{`Giữ ${weeks} tuần liền mới tính là vào nếp`}</span>
        <HabitDots done={habitWeeksCompleted} required={weeks} />
      </div>
      {onApply &&
        (applied ? (
          <DotBadge tone="ok">{COPY.daDuaVaoViecTuan}</DotBadge>
        ) : (
          <button
            type="button"
            className="cos-viz-btn"
            data-variant="primary"
            onClick={() => {
              setApplied(true);
              onApply(block.patchId, block.flowSlug);
            }}
          >
            {COPY.duyetVaTuanNay}
          </button>
        ))}
    </section>
  );
}

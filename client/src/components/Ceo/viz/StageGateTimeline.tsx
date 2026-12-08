import { ChevronRight } from 'lucide-react';
import type { VizStageBet, VizTone } from './types';
import { DotBadge, formatVnd, VizHeader } from './primitives';
import { COPY } from './copy';

const STATUS_LABEL: Record<VizStageBet['status'], string> = {
  testing: 'Đang thử chặng 1',
  scaled: 'Đã đạp ga',
  killed: 'Đã cắt lỗ',
};

const STATUS_TONE: Record<VizStageBet['status'], VizTone> = {
  testing: 'warn',
  scaled: 'ok',
  killed: 'neutral',
};

export default function StageGateTimeline({
  bet,
  onDecide,
}: {
  bet: VizStageBet;
  onDecide?: (betId: string, decision: 'scaled' | 'killed') => void;
}) {
  const decided = bet.status !== 'testing';
  return (
    <section className="cos-viz cos-viz-card cos-viz-stage" data-status={bet.status}>
      <VizHeader
        title={bet.title}
        sub={`Giả định cần kiểm: ${bet.assumption}`}
        aside={<DotBadge tone={STATUS_TONE[bet.status]}>{STATUS_LABEL[bet.status]}</DotBadge>}
      />
      <ol className="cos-viz-stage-flow">
        <li
          className="cos-viz-stage-card"
          data-kind="stage1"
          data-current={bet.status === 'testing' || undefined}
        >
          <span className="cos-viz-kicker">{COPY.chang1ThuNhoTran}</span>
          <strong>{bet.stage1Title}</strong>
          <span className="cos-viz-cap num">{`Trần chi ${formatVnd(bet.stage1CapVnd)}`}</span>
        </li>
        <li className="cos-viz-stage-sep" aria-hidden="true">
          <ChevronRight size={14} strokeWidth={1.5} />
        </li>
        <li className="cos-viz-stage-card" data-kind="gate">
          <span className="cos-viz-kicker">{COPY.congKiemChung}</span>
          <strong>{bet.gateQuestion}</strong>
        </li>
        <li className="cos-viz-stage-sep" aria-hidden="true">
          <ChevronRight size={14} strokeWidth={1.5} />
        </li>
        <li className="cos-viz-stage-fork">
          <div
            className="cos-viz-stage-card"
            data-kind="go"
            data-chosen={bet.status === 'scaled' || undefined}
            data-dimmed={bet.status === 'killed' || undefined}
          >
            <span className="cos-viz-kicker">{COPY.dapGaChang2}</span>
            <strong>{bet.stage2Title}</strong>
            <span className="cos-viz-sub">{`Khi: ${bet.scaleTrigger}`}</span>
            {onDecide && !decided && (
              <button
                type="button"
                className="cos-viz-btn"
                data-variant="primary"
                onClick={() => onDecide(bet.id, 'scaled')}
              >
                {COPY.dapGa}
              </button>
            )}
          </div>
          <div
            className="cos-viz-stage-card"
            data-kind="kill"
            data-chosen={bet.status === 'killed' || undefined}
            data-dimmed={bet.status === 'scaled' || undefined}
          >
            <span className="cos-viz-kicker">{COPY.catLoDungNgay}</span>
            <strong>{bet.killTrigger}</strong>
            <span className="cos-viz-sub">{COPY.tienDaChiLaTien}</span>
            {onDecide && !decided && (
              <button
                type="button"
                className="cos-viz-btn"
                data-variant="danger"
                onClick={() => onDecide(bet.id, 'killed')}
              >
                {COPY.catLo}
              </button>
            )}
          </div>
        </li>
      </ol>
    </section>
  );
}

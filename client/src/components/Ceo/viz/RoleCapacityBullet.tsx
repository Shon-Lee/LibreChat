import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { VizDutyConflict, VizIncentiveHazard, VizRoleCapacity, VizTone } from './types';
import { clampPct, DotBadge } from './primitives';
import { COPY } from './copy';

export function loadTone(loadPct: number, ceilingPct: number): VizTone {
  if (loadPct > 100) {
    return 'bad';
  }
  return loadPct > ceilingPct ? 'warn' : 'ok';
}

const LOAD_LABEL: Record<VizTone, string> = {
  ok: 'Vừa sức',
  warn: 'Gần đầy',
  bad: 'Quá tải',
  neutral: 'Bình thường',
};

type Drawer = 'conflict' | 'hazard' | null;

export default function RoleCapacityBullet({
  role,
  conflicts = [],
  hazards = [],
  ceilingPct = 80,
  onResolveConflict,
  onApplyHazard,
}: {
  role: VizRoleCapacity;
  conflicts?: VizDutyConflict[];
  hazards?: VizIncentiveHazard[];
  ceilingPct?: number;
  onResolveConflict?: (conflictId: string) => void;
  onApplyHazard?: (hazardId: string) => void;
}) {
  const [drawer, setDrawer] = useState<Drawer>(null);
  const cap = Math.max(1, role.capacityHours);
  const total = role.coreHours + role.routineHours;
  const loadPct = Math.round((total / cap) * 100);
  const scale = Math.max(cap * 1.2, total);
  const tone = loadTone(loadPct, ceilingPct);
  const openConflicts = conflicts.filter((c) => !c.resolved);
  const openHazards = hazards.filter((h) => !h.applied);
  const toggle = (key: Drawer) => setDrawer(drawer === key ? null : key);

  return (
    <section className="cos-viz cos-viz-card cos-viz-capacity" data-tone={tone}>
      <header className="cos-viz-cap-hd">
        <div className="cos-viz-hd-copy">
          <h3 className="cos-viz-title">{role.label}</h3>
          {role.person && <p className="cos-viz-sub">{role.person}</p>}
        </div>
        <div className="cos-viz-gauge-val">
          <strong className="num">{`${loadPct}%`}</strong>
          <DotBadge tone={tone}>{LOAD_LABEL[tone]}</DotBadge>
        </div>
      </header>
      <div
        className="cos-viz-cap-track"
        role="meter"
        aria-label={`${role.label}: tải công việc`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={loadPct}
        aria-valuetext={`${loadPct}% · ${total} trên ${cap} giờ mỗi tuần`}
      >
        <span
          className="cos-viz-cap-seg"
          data-kind="core"
          style={{ width: `${clampPct((role.coreHours / scale) * 100)}%` }}
        />
        <span
          className="cos-viz-cap-seg"
          data-kind="routine"
          style={{ width: `${clampPct((role.routineHours / scale) * 100)}%` }}
        />
        <span
          className="cos-viz-tick"
          data-kind="ceiling"
          style={{ left: `${clampPct(((cap * ceilingPct) / 100 / scale) * 100)}%` }}
        />
        <span
          className="cos-viz-tick"
          data-kind="full"
          style={{ left: `${clampPct((cap / scale) * 100)}%` }}
        />
      </div>
      <div className="cos-viz-legend num">
        <span>
          <i data-kind="actual" aria-hidden="true" />
          {`Việc chính ${role.coreHours} giờ`}
        </span>
        <span>
          <i data-kind="routine" aria-hidden="true" />
          {`Việc tay lặp lại ${role.routineHours} giờ`}
        </span>
        <span>{`Trần thực tế ${ceilingPct}% · ${cap} giờ/tuần`}</span>
      </div>

      {(openConflicts.length > 0 || openHazards.length > 0) && (
        <div className="cos-viz-row">
          {openConflicts.length > 0 && (
            <button
              type="button"
              className="cos-viz-flag"
              data-tone="warn"
              aria-expanded={drawer === 'conflict'}
              onClick={() => toggle('conflict')}
            >
              {`Kiêm nhiệm nhạy cảm · ${openConflicts.length}`}
              <ChevronDown size={13} strokeWidth={1.5} aria-hidden="true" />
            </button>
          )}
          {openHazards.length > 0 && (
            <button
              type="button"
              className="cos-viz-flag"
              data-tone="exc"
              aria-expanded={drawer === 'hazard'}
              onClick={() => toggle('hazard')}
            >
              {`Bẫy thưởng · ${openHazards.length}`}
              <ChevronDown size={13} strokeWidth={1.5} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {drawer === 'conflict' &&
        openConflicts.map((c) => (
          <div key={c.id} className="cos-viz-drawer">
            <strong>{`Một người vừa “${c.stepA}” vừa “${c.stepB}”`}</strong>
            <p>{c.riskNote}</p>
            <p>
              <b>{COPY.kiemTraBu} </b>
              {c.compensatingRule}
            </p>
            {onResolveConflict && (
              <button
                type="button"
                className="cos-viz-btn"
                data-variant="primary"
                onClick={() => onResolveConflict(c.id)}
              >
                {COPY.daApDungKiemTra}
              </button>
            )}
          </div>
        ))}
      {drawer === 'hazard' &&
        openHazards.map((h) => (
          <div key={h.id} className="cos-viz-drawer">
            <strong>{`Đang thưởng: ${h.currentRule}`}</strong>
            <p>{h.hazardNote}</p>
            <p>
              <b>{COPY.congThucAnToan} </b>
              {h.safeFormula}
            </p>
            {onApplyHazard && (
              <button
                type="button"
                className="cos-viz-btn"
                data-variant="primary"
                onClick={() => onApplyHazard(h.id)}
              >
                {COPY.apDungCongThucAn}
              </button>
            )}
          </div>
        ))}
    </section>
  );
}

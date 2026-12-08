import { useState } from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import type { FormEvent } from 'react';
import type {
  VizFlowGap,
  VizFlowStep,
  VizFlowPatch,
  VizPatchSpeed,
  VizIncidentDraft,
  VizOperationalFlow,
} from '../viz/types';
import { DotBadge, formatVnd, HabitDots } from '../viz/primitives';
import { COPY } from '../viz/copy';

const SPEED_LABEL: Record<VizPatchSpeed, string> = {
  this_week: 'Vá ngay tuần này (0đ)',
  this_year: 'Chuẩn hóa trong năm',
};

const ROLE_SLUG_LABEL: Record<string, string> = {
  kinh_doanh: 'Kinh doanh',
  ban_hang: 'Kinh doanh',
  ke_toan: 'Kế toán',
  kho: 'Kho',
  san_xuat: 'Kế hoạch xưởng',
  ke_hoach_xuong: 'Kế hoạch xưởng',
  mua_hang: 'Mua hàng',
  giao_van: 'Giao vận',
  van_hanh: 'Vận hành',
  nhan_su: 'Nhân sự',
  chu_doanh_nghiep: 'Chủ doanh nghiệp',
};

export function humanizeOwnerRole(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return fallback;
  }
  const mapped = ROLE_SLUG_LABEL[trimmed.toLowerCase()];
  if (mapped) {
    return mapped;
  }
  if (trimmed.includes('_')) {
    return fallback || trimmed.replace(/_/g, ' ');
  }
  return trimmed;
}

/**
 * What the patch buys. Hours saved when they were measured; otherwise the leak it stops, so the
 * card never claims "0 giờ/tuần" for a control that exists to stop money walking out.
 */
export function patchEffect(patch: VizFlowPatch, gaps: VizFlowGap[]): string {
  if (patch.hoursSavedPerWeek > 0) {
    return `${patch.hoursSavedPerWeek} giờ/tuần`;
  }
  const gap = gaps.find((g) => g.id === patch.gapId) ?? gaps[0];
  return `Chặn rò: ${gap?.moneyOrHoursLeak?.trim() || 'chưa đo được'}`;
}

function IncidentForm({
  flowSlug,
  stepOrder,
  onSubmit,
}: {
  flowSlug: string;
  stepOrder: number;
  onSubmit: (draft: VizIncidentDraft) => void;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  const [unexpected, setUnexpected] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = note.trim();
    if (!text) {
      return;
    }
    const value = Number(amount.replace(/[^\d]/g, ''));
    onSubmit({
      flowSlug,
      stepOrder,
      note: text,
      amountVnd: Number.isFinite(value) && value > 0 ? value : undefined,
      unexpected,
    });
    setNote('');
    setAmount('');
    setUnexpected(false);
    setOpen(false);
  };

  if (!open) {
    return (
      <button type="button" className="cos-viz-btn" onClick={() => setOpen(true)}>
        <Plus size={14} strokeWidth={1.5} aria-hidden="true" />
        {COPY.ghiSuCoPhaSuyt}
      </button>
    );
  }

  return (
    <form className="cos-viz-incident" onSubmit={submit}>
      <label>
        <span>{`Chuyện gì xảy ra ở bước ${stepOrder}?`}</span>
        <textarea
          value={note}
          rows={2}
          onChange={(e) => setNote(e.target.value)}
          placeholder="VD: Giao nhầm 40 thùng, khách trả lại"
        />
      </label>
      <label>
        <span>{COPY.matBaoNhieuTienDe}</span>
        <input
          inputMode="numeric"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="VD: 12000000"
        />
      </label>
      <label className="cos-viz-check">
        <input
          type="checkbox"
          checked={unexpected}
          onChange={(e) => setUnexpected(e.target.checked)}
        />
        <span>{COPY.chuaTungTinhTruocChuyen}</span>
      </label>
      <div className="cos-viz-row">
        <button
          type="submit"
          className="cos-viz-btn"
          data-variant="primary"
          disabled={!note.trim()}
        >
          {COPY.luuSuCo}
        </button>
        <button
          type="button"
          className="cos-viz-btn"
          data-variant="ghost"
          onClick={() => setOpen(false)}
        >
          {COPY.huy}
        </button>
      </div>
    </form>
  );
}

/** Speed tabs, before/after diff, habit tracker, approve and incident controls for one step. */
export default function PatchPanel({
  flow,
  step,
  onApprovePatch,
  onAdvanceHabit,
  onAddIncident,
}: {
  flow: VizOperationalFlow;
  step: VizFlowStep;
  onApprovePatch?: (patchId: string) => void;
  onAdvanceHabit?: (patchId: string) => void;
  onAddIncident?: (draft: VizIncidentDraft) => void;
}) {
  const [speed, setSpeed] = useState<VizPatchSpeed>('this_week');
  const gaps = flow.gaps.filter((g) => g.stepOrder === step.order);
  const patch = flow.patches.find((p) => p.stepOrder === step.order && p.speed === speed);
  const incidents = flow.incidents.filter((i) => i.stepOrder === step.order);
  const lost = incidents.reduce((sum, i) => sum + i.amountVnd, 0);
  const required = patch?.habitWeeksRequired || 4;

  return (
    <div className="cos-ax-patch" aria-label={`Bản vá cho bước ${step.order}`} role="group">
      <div className="cos-viz-seg" role="tablist" aria-label="Tốc độ vá">
        {(['this_week', 'this_year'] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={speed === key}
            onClick={() => setSpeed(key)}
          >
            {SPEED_LABEL[key]}
          </button>
        ))}
      </div>

      {patch ? (
        <div className="cos-viz-patch">
          <div className="cos-viz-diff" data-side="before">
            <span className="cos-viz-diff-label">{COPY.dangChay}</span>
            <p>{patch.before}</p>
          </div>
          <div className="cos-viz-diff-arrow" aria-hidden="true">
            <ArrowRight size={14} strokeWidth={1.5} />
          </div>
          <div className="cos-viz-diff" data-side="after">
            <span className="cos-viz-diff-label">{COPY.sauKhiVa}</span>
            <p>{patch.after}</p>
          </div>
          <dl className="cos-viz-meta">
            <div>
              <dt>{COPY.aiGiu}</dt>
              <dd>{humanizeOwnerRole(patch.ownerRole, step.actorRole)}</dd>
            </div>
            <div>
              <dt>{COPY.doDuoc}</dt>
              <dd className="num">{patchEffect(patch, gaps)}</dd>
            </div>
          </dl>
          <div className="cos-viz-habit-row">
            <span>{COPY.giuDuTuanMoiTinh}</span>
            <HabitDots done={patch.habitWeeksCompleted} required={required} />
          </div>
          {patch.status === 'proposed' && (
            <button
              type="button"
              className="cos-viz-btn"
              data-variant="primary"
              onClick={() => onApprovePatch?.(patch.id)}
            >
              {speed === 'this_week' ? 'Duyệt vá tuần này' : 'Duyệt đưa vào kế hoạch năm'}
            </button>
          )}
          {patch.status === 'approved' && (
            <div className="cos-viz-row">
              <DotBadge tone="warn">{COPY.daDuyetDangTap}</DotBadge>
              {onAdvanceHabit && patch.habitWeeksCompleted < required && (
                <button
                  type="button"
                  className="cos-viz-btn"
                  onClick={() => onAdvanceHabit(patch.id)}
                >
                  {COPY.ghiThem1TuanDa}
                </button>
              )}
            </div>
          )}
          {patch.status === 'in_habit' && <DotBadge tone="ok">{COPY.daVaoNep}</DotBadge>}
        </div>
      ) : (
        <p className="cos-viz-empty">{COPY.chuaCoBanVaCho}</p>
      )}

      <div className="cos-viz-incidents">
        {incidents.length > 0 && (
          <span className="cos-viz-sub num">
            {`${incidents.length} sự cố đã ghi ở bước này${lost > 0 ? ` · mất ${formatVnd(lost)}` : ''}`}
          </span>
        )}
        {onAddIncident && (
          <IncidentForm flowSlug={flow.slug} stepOrder={step.order} onSubmit={onAddIncident} />
        )}
      </div>
    </div>
  );
}

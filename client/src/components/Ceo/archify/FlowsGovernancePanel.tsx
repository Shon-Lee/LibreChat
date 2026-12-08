import { useId, useMemo, useState } from 'react';
import { ChevronDown, Plus, X } from 'lucide-react';
import type { CeoCompany, CeoPlanDoc, CeoEaException } from 'librechat-data-provider';
import type { FormEvent } from 'react';
import type { VizFlowGap, VizFlowPatch, VizOperationalFlow } from '../viz/types';
import { exceptionStatus, useEaSystem } from './eaState';
import { formatVnd } from '../viz/primitives';
import { useCeo } from '../context';
import './ea-console.css';

export type GovernanceLane = 'fast' | 'standard' | 'deep';

/** Visible copy for the governance panel (Vietnamese defaults). */
export const GOV = {
  title: 'Làn duyệt thay đổi',
  sub: 'Mỗi bản vá đi đúng làn: việc theo mẫu đi nhanh, việc đụng tiền đi chậm và kỹ.',
  lanes: {
    fast: 'Làn Nhanh (24 giờ · Theo mẫu chuẩn)',
    standard: 'Làn Chuẩn (3 ngày · Rà soát ngắn)',
    deep: 'Làn Sâu (7 ngày · Đụng dòng tiền / dữ liệu nhạy cảm)',
  } as Record<GovernanceLane, string>,
  laneEmpty: 'Chưa có bản vá ở làn này.',
  before: 'Trước',
  after: 'Sau',
  owner: 'Người làm',
  patchStatus: {
    proposed: 'Đang đề xuất',
    approved: 'Đã duyệt',
    in_habit: 'Đang thành thói quen',
  } as Record<VizFlowPatch['status'], string>,
  rulesTitle: 'Nguyên tắc Đường ray',
  rulesCount: (n: number) => `${n} nguyên tắc`,
  rule: 'Quy tắc 1 câu',
  why: 'Vì sao',
  start: 'Bắt đầu làm ngay',
  stop: 'Dừng ngay',
  registerTitle: 'Sổ Ngoại lệ có thời hạn',
  registerSub: 'Ngoại lệ nào cũng có chốt bù, người chịu trách nhiệm và ngày hết hạn.',
  registerEmpty: 'Luồng này chưa có ngoại lệ nào.',
  reason: 'Lý do kinh doanh',
  exposure: 'Mức phơi nhiễm',
  control: 'Chốt kiểm soát bù',
  ownerRole: 'Người chịu trách nhiệm',
  expires: (date: string) => `Hết hạn ngày ${date}`,
  repeat: (n: number) => `Lặp lại ${n} lần → Tín hiệu cần xét lại chuẩn cũ`,
  status: {
    active: 'Đang hiệu lực',
    expired: 'Đã quá hạn',
    promoted: 'Đã nâng thành chuẩn',
    closed: 'Đã đóng',
  } as Record<CeoEaException['status'], string>,
  close: 'Đóng ngoại lệ',
  promote: 'Nâng thành chuẩn mới',
  grant: '+ Cấp ngoại lệ tạm (có chốt bù & ngày hết hạn)',
  cancel: 'Hủy',
  submit: 'Cấp ngoại lệ',
  fieldRule: 'Quy tắc được miễn',
  fieldDays: 'Số ngày hiệu lực',
  fieldExposure: 'Mức phơi nhiễm (đồng)',
  granted: 'Đã cấp ngoại lệ tạm',
  closedToast: 'Đã đóng ngoại lệ',
  promotedToast: 'Đã nâng thành chuẩn mới',
  saveFailed: 'Chưa lưu được, vui lòng thử lại.',
  draftSaved: 'Đã ghi trên bản nháp của màn hình này.',
} as const;

const MONEY_GAPS: VizFlowGap['type'][] = ['mispriced_risk', 'sod_conflict'];
const SENSITIVE = /tien|quy|cong no|chi |thanh toan|luong|hoa don|ngan hang|sao ke|gia /;

function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
}

/** Deep when the patch touches cash or sensitive data, fast when a standard weekly template fits. */
export function triagePatch(patch: VizFlowPatch, gaps: VizFlowGap[]): GovernanceLane {
  const gap = gaps.find((g) => g.id === patch.gapId);
  const text = fold(`${gap?.title ?? ''} ${patch.before} ${patch.after}`);
  if ((gap && MONEY_GAPS.includes(gap.type)) || SENSITIVE.test(` ${text} `)) {
    return 'deep';
  }
  if (patch.speed === 'this_week' && gap?.severity !== 'high') {
    return 'fast';
  }
  return 'standard';
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return iso;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

interface Draft {
  ruleName: string;
  businessReason: string;
  exposure: string;
  compensatingControl: string;
  ownerRole: string;
  days: string;
}

const EMPTY_DRAFT: Draft = {
  ruleName: '',
  businessReason: '',
  exposure: '',
  compensatingControl: '',
  ownerRole: '',
  days: '14',
};

/** Change lanes, rail principles and the time-boxed exception register for one flow. */
export default function FlowsGovernancePanel({
  doc,
  flow,
}: {
  doc: CeoPlanDoc;
  flow: VizOperationalFlow;
}) {
  const host = useCeo();
  const company = host.company as CeoCompany;
  const { ea, synthesized, send } = useEaSystem(company, doc);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const formId = useId();
  const rulesId = useId();

  const lanes = useMemo(() => {
    const out: Record<GovernanceLane, VizFlowPatch[]> = { fast: [], standard: [], deep: [] };
    for (const patch of flow.patches) {
      out[triagePatch(patch, flow.gaps)].push(patch);
    }
    return out;
  }, [flow.patches, flow.gaps]);

  const exceptions = ea.exceptions.filter((e) => e.flowSlug === flow.slug);
  const roles = Array.from(new Set(flow.steps.map((s) => s.actorRole)));
  const toast = (message: string) => host.toast?.(message);
  const failed = () => toast(synthesized ? GOV.draftSaved : GOV.saveFailed);

  const set = (key: keyof Draft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const days = Math.round(Number(draft.days));
  const ready =
    draft.ruleName.trim() &&
    draft.businessReason.trim() &&
    draft.compensatingControl.trim() &&
    draft.ownerRole.trim() &&
    days >= 1 &&
    days <= 365;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) {
      return;
    }
    const exposure = Number(draft.exposure);
    send(
      {
        addException: {
          flowSlug: flow.slug,
          ruleName: draft.ruleName.trim(),
          businessReason: draft.businessReason.trim(),
          compensatingControl: draft.compensatingControl.trim(),
          ownerRole: draft.ownerRole.trim(),
          expiresDays: days,
          ...(exposure > 0 ? { exposureVnd: Math.round(exposure) } : {}),
        },
      },
      { onSuccess: () => toast(GOV.granted), onError: failed },
    );
    setDraft(EMPTY_DRAFT);
    setFormOpen(false);
  };

  const resolve = (exceptionId: string, status: 'closed' | 'promoted') =>
    send(
      { resolveException: { exceptionId, status } },
      {
        onSuccess: () => toast(status === 'promoted' ? GOV.promotedToast : GOV.closedToast),
        onError: failed,
      },
    );

  return (
    <section
      className="cos-gov"
      aria-labelledby={`${rulesId}-title`}
      data-testid="flows-governance"
    >
      <header className="cos-gov-hd">
        <h3 id={`${rulesId}-title`}>{GOV.title}</h3>
        <p>{GOV.sub}</p>
      </header>

      <div className="cos-gov-lanes">
        {(Object.keys(GOV.lanes) as GovernanceLane[]).map((lane) => (
          <div
            key={lane}
            className="cos-gov-lane"
            data-lane={lane}
            data-testid={`gov-lane-${lane}`}
          >
            <h4>
              <span className="cos-gov-badge" data-lane={lane}>
                {GOV.lanes[lane]}
              </span>
              <b className="num">{lanes[lane].length}</b>
            </h4>
            {lanes[lane].length === 0 ? (
              <p className="cos-gov-muted">{GOV.laneEmpty}</p>
            ) : (
              <ul>
                {lanes[lane].map((patch) => (
                  <li key={patch.id} data-testid={`gov-patch-${patch.id}`} data-lane={lane}>
                    <p>
                      <b>{GOV.before}:</b> {patch.before}
                    </p>
                    <p>
                      <b>{GOV.after}:</b> {patch.after}
                    </p>
                    <p className="cos-gov-meta">
                      {GOV.owner}: {patch.ownerRole} · {GOV.patchStatus[patch.status]}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>

      <div className="cos-gov-rules">
        <button
          type="button"
          className="cos-gov-toggle"
          aria-expanded={rulesOpen}
          aria-controls={`${rulesId}-rules`}
          onClick={() => setRulesOpen((v) => !v)}
        >
          <ChevronDown size={15} aria-hidden="true" data-open={rulesOpen || undefined} />
          {GOV.rulesTitle}
          <span className="cos-gov-muted">{GOV.rulesCount(ea.principles.length)}</span>
        </button>
        {rulesOpen && (
          <ul id={`${rulesId}-rules`} className="cos-gov-rule-grid">
            {ea.principles.map((p) => (
              <li key={p.id} className="cos-gov-rule" data-testid={`gov-rule-${p.id}`}>
                <h5>{p.name}</h5>
                <dl>
                  <dt>{GOV.rule}</dt>
                  <dd>{p.rule}</dd>
                  <dt>{GOV.why}</dt>
                  <dd>{p.rationale}</dd>
                  <dt>{GOV.start}</dt>
                  <dd>{p.startDoing}</dd>
                  <dt>{GOV.stop}</dt>
                  <dd>{p.stopDoing}</dd>
                </dl>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="cos-gov-register" data-testid="gov-register">
        <header className="cos-gov-register-hd">
          <div>
            <h4>{GOV.registerTitle}</h4>
            <p className="cos-gov-muted">{GOV.registerSub}</p>
          </div>
          {!formOpen && (
            <button
              type="button"
              className="cos-gov-btn"
              data-variant="primary"
              onClick={() => setFormOpen(true)}
              aria-controls={formId}
            >
              <Plus size={14} aria-hidden="true" />
              {GOV.grant.replace(/^\+ /, '')}
            </button>
          )}
        </header>

        {formOpen && (
          <form id={formId} className="cos-gov-form" onSubmit={submit} data-testid="gov-form">
            <label>
              <span>{GOV.fieldRule}</span>
              <input
                list={`${formId}-rules`}
                value={draft.ruleName}
                onChange={(e) => set('ruleName')(e.target.value)}
                required
                maxLength={200}
              />
              <datalist id={`${formId}-rules`}>
                {ea.principles.map((p) => (
                  <option key={p.id} value={p.name} />
                ))}
              </datalist>
            </label>
            <label>
              <span>{GOV.reason}</span>
              <textarea
                value={draft.businessReason}
                onChange={(e) => set('businessReason')(e.target.value)}
                required
                maxLength={400}
                rows={2}
              />
            </label>
            <label>
              <span>{GOV.control}</span>
              <textarea
                value={draft.compensatingControl}
                onChange={(e) => set('compensatingControl')(e.target.value)}
                required
                maxLength={400}
                rows={2}
              />
            </label>
            <div className="cos-gov-form-row">
              <label>
                <span>{GOV.ownerRole}</span>
                <input
                  list={`${formId}-roles`}
                  value={draft.ownerRole}
                  onChange={(e) => set('ownerRole')(e.target.value)}
                  required
                  maxLength={80}
                />
                <datalist id={`${formId}-roles`}>
                  {roles.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
              </label>
              <label>
                <span>{GOV.fieldExposure}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={draft.exposure}
                  onChange={(e) => set('exposure')(e.target.value)}
                />
              </label>
              <label>
                <span>{GOV.fieldDays}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={365}
                  value={draft.days}
                  onChange={(e) => set('days')(e.target.value)}
                  required
                />
              </label>
            </div>
            <div className="cos-gov-form-actions">
              <button
                type="submit"
                className="cos-gov-btn"
                data-variant="primary"
                disabled={!ready}
              >
                {GOV.submit}
              </button>
              <button
                type="button"
                className="cos-gov-btn"
                onClick={() => {
                  setFormOpen(false);
                  setDraft(EMPTY_DRAFT);
                }}
              >
                <X size={14} aria-hidden="true" />
                {GOV.cancel}
              </button>
            </div>
          </form>
        )}

        {exceptions.length === 0 ? (
          <p className="cos-gov-muted">{GOV.registerEmpty}</p>
        ) : (
          <ul className="cos-gov-exceptions">
            {exceptions.map((item) => {
              const status = exceptionStatus(item);
              const open = status === 'active' || status === 'expired';
              return (
                <li
                  key={item.id}
                  className="cos-gov-exception"
                  data-status={status}
                  data-testid={`gov-exception-${item.id}`}
                >
                  <div className="cos-gov-exception-hd">
                    <h5>{item.ruleName}</h5>
                    <span className="cos-gov-status" data-status={status}>
                      {GOV.status[status]}
                    </span>
                  </div>
                  <dl>
                    <dt>{GOV.reason}</dt>
                    <dd>{item.businessReason}</dd>
                    <dt>{GOV.exposure}</dt>
                    <dd className="num">{formatVnd(item.exposureVnd)}</dd>
                    <dt>{GOV.control}</dt>
                    <dd>{item.compensatingControl}</dd>
                    <dt>{GOV.ownerRole}</dt>
                    <dd>{item.ownerRole}</dd>
                  </dl>
                  <p className="cos-gov-expiry num">{GOV.expires(formatDate(item.expiresAt))}</p>
                  {item.repeatCount > 1 && (
                    <p className="cos-gov-repeat" data-testid={`gov-repeat-${item.id}`}>
                      {GOV.repeat(item.repeatCount)}
                    </p>
                  )}
                  {open && (
                    <div className="cos-gov-exception-actions">
                      <button
                        type="button"
                        className="cos-gov-btn"
                        onClick={() => resolve(item.id, 'closed')}
                      >
                        {GOV.close}
                      </button>
                      <button
                        type="button"
                        className="cos-gov-btn"
                        data-variant="primary"
                        onClick={() => resolve(item.id, 'promoted')}
                      >
                        {GOV.promote}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

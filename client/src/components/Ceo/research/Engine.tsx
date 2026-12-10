import { useMemo, useState } from 'react';
import { aop } from 'librechat-data-provider';
import type { ResearchView } from './hooks';
import { ProvTag, SuggestTag } from './Status';
import { updateResearch } from './store';
import { useAopGraph } from '../aop';
import AnswerBox from './AnswerBox';

/** Which document carries each hard cap (E): capital on cash, capacity on operations, people on cost. */
export const CAP_SHEET: Record<aop.CapId, aop.ArtifactId> = {
  E1: 'sheet-6',
  E2: 'sheet-3',
  E3: 'sheet-5',
  E5: 'sheet-4',
  E9: 'sheet-4',
};

/** Where an input row is read, from its kind and the plan line it feeds. */
export function inputPlaces(row: Pick<aop.InputRow, 'id' | 'kind' | 'affects'>): aop.ArtifactId[] {
  if (row.kind === 'threshold') {
    return ['sheet-7'];
  }
  if (row.kind === 'fact') {
    return ['sheet-1', 'data-chat'];
  }
  const head = (row.affects ?? row.id).split('.')[0];
  switch (head) {
    case 'revenue':
      return ['sheet-2', 'data-chat'];
    case 'cost':
      return ['sheet-5', 'data-chat'];
    case 'finance':
    case 'cash':
      return ['sheet-6', 'data-chat'];
    case 'capacity':
      return ['sheet-3', 'data-chat'];
    case 'calendar':
      return ['sheet-4', 'data-chat'];
    case 'risk':
      return ['sheet-7', 'data-chat'];
    default:
      return ['data-chat'];
  }
}

export const POSTURE_UNIT: Record<string, string> = {
  D2: 'tỷ đồng',
  D3: 'tháng',
  D4: 'lần',
  D5: '%',
};

const POSTURE_LABEL: Record<string, string> = {
  D2: 'Mức lỗ tối đa',
  D3: 'Số tháng tiền mặt tối thiểu',
  D4: 'Nợ vay tối đa (lần lãi trước lãi vay)',
  D5: 'Một khách tối đa (% doanh thu)',
};

const STATUS_WORD: Record<aop.PostureRow['status'], string> = {
  ok: 'đang đạt',
  breach: 'đang vượt',
  unmeasured: 'chưa đo được',
  note: 'ghi nhận',
};

const plainLabel = (label: string): string => label.replace(aop.SUGGEST_TAG, '');

/** A range the owner gave for a posture line, shown as a range beside the engine's single limit. */
function ownerRangeText(view: ResearchView | null, id: string): string | null {
  const answer = view?.rec.answers[`posture:${id}`];
  if (!answer || answer.low === null || answer.high === null || answer.low === answer.high) {
    return null;
  }
  return answer.text;
}

/** Bảng 7: each risk-posture line against the plan's own numbers; a suggested limit can be set by the owner. */
export function PosturePanel({ view }: { view: ResearchView | null }) {
  const { result } = useAopGraph();
  const rows = useMemo(() => aop.evaluatePosture(result), [result]);
  const [editing, setEditing] = useState<string | null>(null);
  if (rows.length === 0) {
    return null;
  }
  return (
    <section className="rs-panel" aria-label="Khẩu vị rủi ro" data-research-panel="posture">
      <h3>Khẩu vị rủi ro so với kế hoạch</h3>
      <ul className="rs-rows">
        {rows.map((row) => {
          const editable = view != null && row.id in POSTURE_UNIT;
          const range = ownerRangeText(view, row.id);
          return (
            <li key={row.id} data-posture={row.id} data-state={row.status}>
              <div className="rs-row-main">
                <span className="rs-line-id">{row.id}</span>
                <span className="rs-row-label">{plainLabel(row.label)}</span>
                <span className="rs-line-tags">
                  {row.suggested && <SuggestTag />}
                  <ProvTag prov={row.prov} />
                </span>
              </div>
              <div className="rs-row-detail">
                <span>
                  Giới hạn: {range ?? row.limitText}
                  {range ? (
                    <span className="rs-muted"> (đang tính tạm {row.limitText})</span>
                  ) : null}
                </span>
                <span>
                  Kế hoạch: {row.currentText ? `${row.currentText} · ` : ''}
                  <strong className="rs-state">{STATUS_WORD[row.status]}</strong>
                  {row.mappedTo ? <span className="rs-muted"> · {row.mappedTo}</span> : null}
                </span>
                {editable && editing !== row.id && (
                  <button
                    type="button"
                    className="ci-link-btn"
                    onClick={() => setEditing(row.id)}
                    aria-label={`Sửa ${POSTURE_LABEL[row.id]}`}
                  >
                    Sửa
                  </button>
                )}
              </div>
              {editable && editing === row.id && view && (
                <AnswerBox
                  label={POSTURE_LABEL[row.id]}
                  unit={POSTURE_UNIT[row.id]}
                  numeric
                  onCancel={() => setEditing(null)}
                  onSave={({ low, high, text }) => {
                    updateResearch(view.companyId, (rec) => ({
                      ...rec,
                      answers: {
                        ...rec.answers,
                        [`posture:${row.id}`]: {
                          elementId: row.id as aop.ElementId,
                          label: POSTURE_LABEL[row.id],
                          unit: POSTURE_UNIT[row.id],
                          low,
                          high,
                          text,
                        },
                      },
                    }));
                    setEditing(null);
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Thresholds the plan cannot measure yet: the line says so instead of showing a made-up figure. */
export function UnmeasuredThresholds() {
  const { company } = useAopGraph();
  const rows = company.thresholds.filter((t) => t.unmeasured);
  if (rows.length === 0) {
    return null;
  }
  return (
    <section className="rs-panel" aria-label="Ngưỡng chưa đo được" data-research-panel="unmeasured">
      <h3>Ngưỡng chưa đo được</h3>
      <ul className="rs-rows">
        {rows.map((t) => (
          <li key={t.id} data-threshold={t.id} data-state="unmeasured">
            <div className="rs-row-main">
              <span className="rs-row-label">{t.label}</span>
              <span className="rs-line-tags">
                {t.suggested && <SuggestTag />}
                <span className="rs-tag" data-status="missing">
                  chưa đo
                </span>
              </span>
            </div>
            <p className="rs-muted">
              {t.reason ?? 'Kế hoạch chưa có số để đo ngưỡng này. Khi có số, ngưỡng tự được kiểm.'}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Hard caps the plan crosses, each naming its cap, on the document that owns that cap. */
export function CapFlags({ docId }: { docId: aop.ArtifactId }) {
  const { result } = useAopGraph();
  const flags = useMemo(
    () => aop.checkCaps(result).filter((f) => CAP_SHEET[f.cap] === docId),
    [result, docId],
  );
  if (flags.length === 0) {
    return null;
  }
  return (
    <ul className="rs-caps" aria-label="Trần bị vượt" data-research-panel="caps">
      {flags.map((f) => (
        <li key={`${f.cap}-${f.message}`} role="alert" data-cap={f.cap}>
          <strong>
            {f.cap} {f.name}
          </strong>
          <span>{f.message}</span>
        </li>
      ))}
    </ul>
  );
}

/** Hôm nay: "Xem lại kế hoạch khi…", each point with the number it watches and where that number came from. */
export function ReviewPoints() {
  const { result } = useAopGraph();
  const points = useMemo(() => aop.reviewTriggers(result), [result]);
  if (points.length === 0) {
    return null;
  }
  return (
    <section className="rs-panel" aria-label="Điểm xem lại kế hoạch" data-research-panel="triggers">
      <h3>Xem lại kế hoạch khi…</h3>
      <ul className="rs-rows">
        {points.map((p) => (
          <li key={p.id} data-trigger={p.id} data-state={p.at === null ? 'unmeasured' : 'ok'}>
            <div className="rs-row-main">
              <span className="rs-row-label">{p.text}</span>
              <span className="rs-line-tags">
                <ProvTag prov={p.prov} />
              </span>
            </div>
            {p.at === null && (
              <p className="rs-muted">
                Chưa đặt mức: anh/chị chưa cho biết lệch bao nhiêu thì xem lại, nên điểm này chưa
                bật.
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Every base number this document uses, with its value (ranges stay ranges) and its source label. */
export function InputRows({ docId, title }: { docId: aop.ArtifactId; title?: string }) {
  const { company } = useAopGraph();
  const rows = useMemo(
    () => aop.listInputs(company).filter((row) => inputPlaces(row).includes(docId)),
    [company, docId],
  );
  if (rows.length === 0) {
    return null;
  }
  return (
    <section className="rs-panel" aria-label="Số gốc và nguồn" data-research-panel="inputs">
      <h3>{title ?? 'Số gốc của tài liệu này và nguồn'}</h3>
      <ul className="rs-rows">
        {rows.map((row) => (
          <li key={row.id} data-input={row.id} data-status={row.prov.status}>
            <div className="rs-row-main">
              <span className="rs-row-label">{plainLabel(row.label)}</span>
              <strong className="rs-row-value">{aop.describeInput(row)}</strong>
              <span className="rs-line-tags">
                {row.label.includes(aop.SUGGEST_TAG) && <SuggestTag />}
                <ProvTag prov={row.prov} />
              </span>
            </div>
            <p className="rs-muted">
              {aop.describeProv(row.prov).replace(/^anh\/chị nói/, 'chủ nói')}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

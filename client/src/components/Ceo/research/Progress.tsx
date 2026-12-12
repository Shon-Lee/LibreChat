import { useEffect, useState } from 'react';
import { aop } from 'librechat-data-provider';
import { Circle, CircleAlert, CircleCheck, CircleDot, CircleSlash, RotateCcw } from 'lucide-react';
import type { ChecklistRow } from './checklist';
import type { ResearchView } from './hooks';
import { isPauseFailure, isPaused } from './state';
import { useLocalize } from '~/hooks';
import { checklist } from './checklist';
import { Lines } from './Line';

const GROUPS = Object.keys(aop.ELEMENT_GROUP_SIZES) as aop.ElementGroupLetter[];

function useSeconds(from: number, running: boolean, until: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) {
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return Math.max(0, Math.floor(((running ? now : (until ?? now)) - from) / 1000));
}

const duration = (s: number): string =>
  s < 60 ? `${s} giây` : `${Math.floor(s / 60)} phút ${String(s % 60).padStart(2, '0')} giây`;

function titleOf(rec: ResearchView['rec']): string {
  if (rec.status === 'running') {
    return rec.retrying.length > 0
      ? `Đang đọc lại phần lỗi của ${rec.host}`
      : `Đang tìm hiểu ${rec.host} trên website và trên mạng`;
  }
  return rec.status === 'done' && !isPaused(rec)
    ? `Đã tìm xong hồ sơ ${rec.host}`
    : `Chưa tìm xong hồ sơ ${rec.host}`;
}

/** Lines found out of 87, the same words while running and after. */
function overallLine(rec: ResearchView['rec'], found: number): string {
  const of = `${found} trên ${aop.ELEMENT_IDS.length} mục`;
  if (isPaused(rec)) {
    return `Đã có ${of}, mỗi mục đã nằm ở đúng tài liệu, kèm nhãn nguồn`;
  }
  if (rec.status === 'done') {
    return `Có ${of}, mỗi mục đã nằm ở đúng tài liệu, kèm nhãn nguồn`;
  }
  return rec.status === 'running' ? `Đã có ${of}` : `Dừng ở ${of}`;
}

/**
 * Failure lines: what is missing, in plain words, each with its own "Thử lại". A group the paused AI
 * service left unrun has no retry of its own; the card offers one rerun for all of them.
 */
export function FailureLines({ view }: { view: ResearchView }) {
  const { rec } = view;
  if (rec.failures.length === 0) {
    return null;
  }
  return (
    <ul className="rs-failures" aria-label="Phần chưa đọc được">
      {rec.failures.map((failure) => (
        <li key={`${failure.group}-${failure.message}`} data-group={failure.group}>
          <span>{failure.message}</span>
          {!isPauseFailure(failure) && (
            <button
              type="button"
              className="ci-btn ci-btn-sm"
              onClick={() => view.retry(failure.group)}
              disabled={rec.status === 'running'}
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>Thử lại</span>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

const STATE_ICON = {
  wait: Circle,
  now: CircleDot,
  done: CircleCheck,
  failed: CircleAlert,
  stopped: CircleSlash,
} as const;

/** A step the paused AI service left unrun: the reason is said once at the top of the card. */
const pausedRow = (row: ChecklistRow): boolean =>
  row.state === 'failed' && row.failure != null && isPauseFailure(row.failure);

function stateText(row: ChecklistRow): string {
  if (pausedRow(row)) {
    return 'chưa chạy';
  }
  switch (row.state) {
    case 'wait':
      return 'chờ';
    case 'now':
      return row.total > 0 ? `đang làm · ${row.found}/${row.total}` : 'đang làm';
    case 'done':
      return row.total > 0 ? `xong · ${row.found} mục` : 'xong';
    case 'failed':
      return 'lỗi';
    default:
      return 'dừng giữa chừng';
  }
}

/** The steps in order, each waiting, working (with what it reads right now), done with its count, or failed. */
export function Checklist({ view }: { view: ResearchView }) {
  const { rec } = view;
  const rows = checklist(rec);
  return (
    <ol className="rs-checklist" aria-label="Các bước tìm hiểu">
      {rows.map((row) => {
        const paused = pausedRow(row);
        const Icon = paused ? CircleSlash : STATE_ICON[row.state];
        return (
          <li
            key={row.step}
            data-step={row.step}
            data-state={row.state}
            data-paused={paused || undefined}
          >
            <Icon size={15} className="rs-check-icon" aria-hidden="true" />
            <span className="rs-check-name">{row.name}</span>
            <span className="rs-check-state">{stateText(row)}</span>
            {row.live && <p className="rs-check-live">{row.live}</p>}
            {row.state === 'failed' && !paused && (
              <div className="rs-check-fail">
                <span>{row.failure?.message ?? 'Phần này chưa đọc được lần này.'}</span>
                {row.step !== 'site' && (
                  <button
                    type="button"
                    className="ci-btn ci-btn-sm"
                    onClick={() => view.retry(row.step)}
                    disabled={rec.status === 'running'}
                    aria-label={`Thử lại bước ${row.name}`}
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                    <span>Thử lại</span>
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const shown = (s: string): boolean => s === 'sourced' || s === 'inferred' || s === 'owner';

/** Groups A to G; each opens to the lines already found, readable while the rest is still coming. */
function GroupLines({ view }: { view: ResearchView }) {
  const { statusOf } = view;
  return (
    <div className="rs-groups" aria-label="Các mục đã có, theo nhóm">
      {GROUPS.map((letter) => {
        const ids = aop.elementsOfGroup(letter);
        const have = ids.filter((id) => shown(statusOf(id)));
        return (
          <details key={letter} className="rs-group-row" data-group={letter}>
            <summary>
              <span className="rs-group-name">
                {letter}. {aop.ELEMENT_GROUP_NAMES[letter]}
              </span>
              <span className="rs-group-count">
                {have.length}/{ids.length}
              </span>
              <span className="rs-bar" aria-hidden="true">
                <span style={{ width: `${Math.round((have.length / ids.length) * 100)}%` }} />
              </span>
            </summary>
            {have.length > 0 ? (
              <Lines view={view} ids={have} withSource />
            ) : (
              <p className="rs-muted">Chưa có mục nào trong nhóm này.</p>
            )}
          </details>
        );
      })}
    </div>
  );
}

/**
 * The research while it runs and after: a checklist of the steps with what the active ones are reading,
 * lines found out of 87 and the time waited, the groups A to G open to read as lines land, and every
 * failed step with its own retry. No countdown and no promised time; never a bare spinner.
 */
export default function ResearchProgress({ view }: { view: ResearchView }) {
  const localize = useLocalize();
  const { rec } = view;
  const errorLine = rec.messageKey ? localize(rec.messageKey) : rec.message;
  const running = rec.status === 'running';
  const seconds = useSeconds(rec.startedAt, running, rec.finishedAt);
  const found = rec.items.filter((i) => i.status !== 'missing').length;
  // The time waited only when it is known: while running, or for a run this tab saw end.
  const timed = running || (rec.finishedAt != null && seconds > 0);
  const paused = isPaused(rec);

  return (
    <section
      className="rs-progress"
      data-research-status={rec.status}
      aria-label="Tiến độ tìm hiểu công ty"
    >
      <div className="rs-progress-head">
        <strong>{titleOf(rec)}</strong>
      </div>
      {paused && (
        <div className="rs-paused" data-research-paused="">
          <p>{aop.AI_QUOTA_REASON}</p>
          <button type="button" className="ci-btn ci-btn-sm" onClick={view.retryAll}>
            <RotateCcw size={12} aria-hidden="true" />
            <span>Chạy lại phần chưa chạy</span>
          </button>
        </div>
      )}
      <p className="rs-progress-now" role="status" aria-live="polite">
        {overallLine(rec, found)}
        {timed && ` · ${duration(seconds)}`}
      </p>
      <Checklist view={view} />
      {running && (
        <p className="rs-muted">
          Thường mất khoảng 5 phút; anh/chị có thể đọc phần đã xong trong lúc chờ.
        </p>
      )}
      <GroupLines view={view} />
      {rec.status === 'error' && !paused && (
        <>
          {errorLine && <p className="rs-error">{errorLine}</p>}
          <button type="button" className="ci-btn ci-btn-sm" onClick={view.retryAll}>
            <RotateCcw size={12} aria-hidden="true" />
            <span>Thử lại</span>
          </button>
        </>
      )}
    </section>
  );
}

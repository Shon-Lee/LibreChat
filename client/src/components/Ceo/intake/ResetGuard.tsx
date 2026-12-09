import { useCallback, useEffect, useRef, useState } from 'react';
import { aop } from 'librechat-data-provider';
import type { KeyboardEvent, ReactNode } from 'react';
import type { AopGraphContextValue } from '../aop';

type PreviousVersionInfo = NonNullable<AopGraphContextValue['previousVersion']>;

export interface ResetSubject {
  companyName: string;
  intakeV2: aop.IntakeV2SessionState;
  previousVersion: PreviousVersionInfo | null;
}

/** Same rule the provider uses before it archives: anything the owner typed, answered or confirmed. */
export function hasWorkToLose(intake: aop.IntakeV2SessionState): boolean {
  return (
    intake.isUserSaved ||
    intake.stage === 'studio' ||
    intake.stage === 'returning' ||
    aop.countConfirmedArtifacts(intake.artifacts) > 0 ||
    intake.answersLog.length > 0
  );
}

export function resetLossText(subject: ResetSubject): string {
  const confirmed = aop.countConfirmedArtifacts(subject.intakeV2.artifacts);
  const what =
    confirmed > 0
      ? `${confirmed}/${aop.TOTAL_ARTIFACTS} tài liệu đã chốt`
      : 'Các câu trả lời đã nhập';
  return `${what} của ${subject.companyName} sẽ rời khỏi màn này. Bản này được cất làm bản trước trên máy này, lấy lại được trong Sổ sách.`;
}

export function previousLossText(prev: PreviousVersionInfo): string {
  const docs = prev.confirmedDocs > 0 ? ` cùng ${prev.confirmedDocs} tài liệu đã chốt` : '';
  return `Máy chỉ giữ một bản trước, nên bản ${prev.companyName} cất ngày ${aop.fmtDateVN(prev.archivedAt)}${docs} sẽ mất hẳn.`;
}

function ResetConfirm({
  subject,
  onKeep,
  onReset,
}: {
  subject: ResetSubject;
  onKeep: () => void;
  onReset: () => void;
}) {
  const keepRef = useRef<HTMLButtonElement>(null);
  const resetRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    keepRef.current?.focus();
    return () => opener?.focus();
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onKeep();
      return;
    }
    if (e.key !== 'Tab') {
      return;
    }
    const first = resetRef.current;
    const last = keepRef.current;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
  };

  return (
    <div
      className="ci-dialog-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onKeep();
        }
      }}
    >
      <section
        className="ci-dialog"
        data-size="sm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="ci-reset-title"
        aria-describedby="ci-reset-desc"
        onKeyDown={onKeyDown}
      >
        <div className="ci-dialog-head">
          <div>
            <h2 id="ci-reset-title">Bắt đầu bộ tài liệu mới?</h2>
            <p id="ci-reset-desc">{resetLossText(subject)}</p>
          </div>
        </div>
        <div className="ci-dialog-body">
          {subject.previousVersion && (
            <div className="ci-alert" data-tone="warn">
              {previousLossText(subject.previousVersion)}
            </div>
          )}
          <div className="ci-dialog-foot">
            <button ref={resetRef} type="button" className="ci-btn" onClick={onReset}>
              Bắt đầu bộ mới
            </button>
            <button ref={keepRef} type="button" className="ci-btn ci-btn-primary" onClick={onKeep}>
              Giữ {subject.companyName}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

/**
 * Wraps any action that replaces the current company ("+ Mới", the brand button, a new front-door
 * input). Asks first when there is work on screen; runs straight away when there is nothing to lose.
 */
export function useResetGuard(subject: ResetSubject): {
  guard: (run: () => void) => void;
  dialog: ReactNode;
} {
  const [pending, setPending] = useState<{ run: () => void } | null>(null);
  const hasWork = hasWorkToLose(subject.intakeV2);

  const guard = useCallback(
    (run: () => void) => {
      if (!hasWork) {
        run();
        return;
      }
      setPending({ run });
    },
    [hasWork],
  );

  const dialog = pending ? (
    <ResetConfirm
      subject={subject}
      onKeep={() => setPending(null)}
      onReset={() => {
        setPending(null);
        pending.run();
      }}
    />
  ) : null;

  return { guard, dialog };
}

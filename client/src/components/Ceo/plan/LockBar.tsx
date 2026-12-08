import { ArrowRight, MessageCircleQuestion, Unlock } from 'lucide-react';
import type { CeoStrategyBlockKey } from 'librechat-data-provider';
import { BLOCK_META } from './strategy';
import { useLocalize } from '~/hooks';

/** Animated seal: the check path draws in (stroke-dashoffset) when the block locks. */
function SealCheck() {
  return (
    <svg className="cos-seal-check" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d="M3 7.4 5.8 10 11 4.2" />
    </svg>
  );
}

/**
 * Soft-lock ceremony header shared by all 5 strategy blocks: status seal, pressure-test with the
 * advisor, lock (or unlock to edit) and the hand-off to the next block once locked.
 */
export default function LockBar({
  blockKey,
  locked,
  busy,
  canLock = true,
  onToggle,
  onChallenge,
  onNext,
}: {
  blockKey: CeoStrategyBlockKey;
  locked: boolean;
  busy?: boolean;
  canLock?: boolean;
  onToggle: (locked: boolean) => void;
  onChallenge?: () => void;
  onNext?: () => void;
}) {
  const localize = useLocalize();
  const meta = BLOCK_META[blockKey];
  return (
    <header className="cos-blk-hd" data-locked={locked || undefined}>
      <div className="cos-blk-hd-copy">
        <span className="cos-blk-kicker">{localize(meta.kicker)}</span>
        <h3 className="cos-blk-title">{localize(meta.title)}</h3>
      </div>
      <span className="cos-blk-seal" data-locked={locked ? 'true' : 'false'} role="status">
        {locked && <SealCheck />}
        {localize(locked ? 'com_cos_blk_locked' : 'com_cos_blk_draft')}
      </span>
      <div className="cos-blk-acts">
        {onChallenge && (
          <button type="button" className="cos-btn cos-btn-sm" onClick={onChallenge}>
            <MessageCircleQuestion size={14} aria-hidden="true" />
            {localize('com_cos_blk_challenge')}
          </button>
        )}
        {locked ? (
          <>
            <button
              type="button"
              className="cos-btn cos-btn-sm cos-btn-ghost"
              disabled={busy}
              onClick={() => onToggle(false)}
            >
              <Unlock size={14} aria-hidden="true" />
              {localize('com_cos_blk_unlock')}
            </button>
            {onNext && (
              <button type="button" className="cos-btn cos-btn-sm cos-btn-pri" onClick={onNext}>
                {localize('com_cos_blk_next')}
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            )}
          </>
        ) : (
          <button
            type="button"
            className="cos-btn cos-btn-sm cos-btn-pri cos-blk-lock"
            disabled={busy || !canLock}
            onClick={() => onToggle(true)}
          >
            {busy ? (
              <span className="cos-spinner" aria-hidden="true" />
            ) : (
              <span aria-hidden="true">{'✓'}</span>
            )}
            {localize('com_cos_blk_lock')}
          </button>
        )}
      </div>
    </header>
  );
}

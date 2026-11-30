import { useRef } from 'react';
import { Loader2, Mic as MicIcon, MicOff, Square, X } from 'lucide-react';
import type { PointerEvent } from 'react';
import type { VoiceState } from '../voice/hook';
import { useLocalize } from '~/hooks';

/** Holding the button at least this long means "talk while held": release stops listening. */
export const HOLD_MS = 450;

const NOTICE_KEY = {
  denied: 'com_cos_voice_denied',
  no_mic: 'com_cos_voice_no_mic',
  no_speech: 'com_cos_voice_no_speech',
  error: 'com_cos_voice_error',
} as const;

/**
 * Tap to start and tap "Dừng" to stop, or hold to talk and release to stop. Keyboard: Enter or
 * Space toggles.
 */
export function MicButton({
  listening,
  disabled,
  onStart,
  onStop,
}: {
  listening: boolean;
  disabled: boolean;
  onStart: () => void;
  onStop: () => void;
}) {
  const localize = useLocalize();
  const press = useRef<{ at: number; started: boolean } | null>(null);

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || disabled) {
      return;
    }
    // keep focus in the input box so the owner can edit right after speaking
    event.preventDefault();
    press.current = { at: Date.now(), started: !listening };
    if (listening) {
      onStop();
    } else {
      onStart();
    }
  };

  const onPointerUp = () => {
    const held = press.current;
    press.current = null;
    if (held?.started && Date.now() - held.at >= HOLD_MS) {
      onStop();
    }
  };

  return (
    <button
      type="button"
      className="cos-btn cos-btn-sm cos-btn-ghost cos-mic"
      data-state={listening ? 'listening' : 'idle'}
      data-testid="cos-mic"
      disabled={disabled}
      aria-pressed={listening}
      aria-label={localize(listening ? 'com_cos_voice_stop_sr' : 'com_cos_voice_start_sr')}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && listening) {
          event.preventDefault();
          onStop();
        }
      }}
      onClick={(event) => {
        // pointer presses are handled above; detail 0 is Enter/Space
        if (event.detail !== 0) {
          return;
        }
        if (listening) {
          onStop();
        } else {
          onStart();
        }
      }}
    >
      {listening ? (
        <>
          <span className="cos-mic-dot" aria-hidden="true" />
          <Square size={13} aria-hidden="true" />
          {localize('com_cos_voice_stop')}
        </>
      ) : (
        <>
          <MicIcon size={16} aria-hidden="true" />
          {localize('com_cos_voice_start')}
        </>
      )}
    </button>
  );
}

/** Live line while listening or converting, or a plain-language problem with a retry. */
export function VoiceNotice({
  state,
  warming,
  onRetry,
  onDismiss,
}: {
  state: VoiceState;
  warming: boolean;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  const localize = useLocalize();
  if (state === 'idle') {
    return null;
  }
  if (state === 'listening') {
    return (
      <p className="cos-voice-live" role="status">
        <span className="cos-mic-dot" aria-hidden="true" />
        {localize('com_cos_voice_listening')}
      </p>
    );
  }
  if (state === 'transcribing') {
    return (
      <p className="cos-voice-live" role="status" data-state="transcribing">
        <Loader2 size={14} className="cos-spin" aria-hidden="true" />
        {localize(warming ? 'com_cos_voice_warming' : 'com_cos_voice_transcribing')}
      </p>
    );
  }
  return (
    <div className="cos-upload-banner cos-voice-banner" data-kind={state} role="alert">
      <MicOff size={16} aria-hidden="true" />
      <p>{localize(NOTICE_KEY[state])}</p>
      <div className="cos-upload-banner-act">
        <button type="button" className="cos-btn cos-btn-xs" onClick={onRetry}>
          {localize('com_cos_voice_retry')}
        </button>
        <button
          type="button"
          className="cos-icon-btn cos-icon-btn-sm"
          onClick={onDismiss}
          aria-label={localize('com_cos_close')}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

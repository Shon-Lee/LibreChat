import { useCallback, useEffect, useRef, useState } from 'react';
import type { Recorder, StartRecorder } from './recorder';
import type { Availability, SttEngine } from './engine';
import { hasSpeech, micProblem, startMicRecorder } from './recorder';
import { browserCanListen, checkModel, getEngine } from './engine';

/**
 * Voice input for the composer. Speech is turned into text on this machine (Whisper in a Web
 * Worker); heard words land in the input box for the owner to edit. Nothing is sent and no
 * recording is kept.
 */

export type VoiceState =
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'denied'
  | 'no_mic'
  | 'no_speech'
  | 'error';

/** Listening stops on its own after this long. */
export const VOICE_MAX_SECONDS = 60;
/** How often the live preview re-reads what was heard. */
export const PREVIEW_MS = 2500;

/** Phrases Whisper is known to invent from noise (trained on video subtitles). */
const INVENTED = [
  /subscribe/i,
  /ghiền mì gõ/i,
  /đăng ký kênh/i,
  /cảm ơn các bạn đã (theo dõi|xem)/i,
];

/** Tidies what the model heard; returns '' when it is only noise-invented filler. */
export function cleanTranscript(text: string): string {
  const words = text.replace(/\s+/g, ' ').trim();
  if (!words || INVENTED.some((pattern) => pattern.test(words))) {
    return '';
  }
  return words;
}

/** Appends heard words to what was already typed, with one space between. */
export function joinTranscript(base: string, heard: string, max: number): string {
  if (!heard) {
    return base;
  }
  const gap = base.length > 0 && !/\s$/.test(base) ? ' ' : '';
  return `${base}${gap}${heard}`.slice(0, max);
}

/** Whether voice input can run here: browser support plus the model installed by setup. */
export function useVoiceAvailability(): Availability {
  const [availability, setAvailability] = useState<Availability>(() =>
    browserCanListen() ? 'checking' : 'unsupported',
  );
  useEffect(() => {
    if (availability !== 'checking') {
      return;
    }
    let live = true;
    checkModel().then((ok) => {
      if (live) {
        setAvailability(ok ? 'ready' : 'missing');
      }
    });
    return () => {
      live = false;
    };
  }, [availability]);
  return availability;
}

interface Options {
  /** Current text of the input when listening starts; heard words are appended to it. */
  getText: () => string;
  setText: (text: string) => void;
  maxChars: number;
  engine?: SttEngine;
  startRecorder?: StartRecorder;
}

export function useVoice({
  getText,
  setText,
  maxChars,
  engine = getEngine(),
  startRecorder = startMicRecorder,
}: Options) {
  const [state, setState] = useState<VoiceState>('idle');
  const [warming, setWarming] = useState(false);
  const session = useRef(0);
  const recorder = useRef<Recorder | null>(null);
  const timers = useRef<{
    preview?: ReturnType<typeof setInterval>;
    limit?: ReturnType<typeof setTimeout>;
  }>({});
  const base = useRef('');
  const previewing = useRef(false);
  /** Waiting for the browser to open the microphone (the permission prompt may be showing). */
  const opening = useRef(false);

  const clearTimers = () => {
    clearInterval(timers.current.preview);
    clearTimeout(timers.current.limit);
    timers.current = {};
  };

  const apply = useCallback(
    (heard: string) => setText(joinTranscript(base.current, heard, maxChars)),
    [maxChars, setText],
  );

  const stop = useCallback(async () => {
    const rec = recorder.current;
    if (!rec) {
      if (opening.current) {
        opening.current = false;
        session.current++;
        setState('idle');
      }
      return;
    }
    const id = session.current;
    recorder.current = null;
    clearTimers();
    setState('transcribing');
    setWarming(!engine.ready);
    const audio = await rec.stop();
    if (id !== session.current) {
      return;
    }
    if (!hasSpeech(audio)) {
      setText(base.current);
      setState('no_speech');
      return;
    }
    try {
      const heard = cleanTranscript(await engine.transcribe(audio));
      if (id !== session.current) {
        return;
      }
      if (!heard) {
        setText(base.current);
        setState('no_speech');
        return;
      }
      apply(heard);
      setState('idle');
    } catch {
      if (id === session.current) {
        setState('error');
      }
    }
  }, [apply, engine, setText]);

  const preview = useCallback(
    async (id: number) => {
      const rec = recorder.current;
      if (!rec || previewing.current || !engine.ready) {
        return;
      }
      previewing.current = true;
      try {
        const audio = await rec.snapshot();
        if (id !== session.current || recorder.current !== rec || !hasSpeech(audio)) {
          return;
        }
        const heard = cleanTranscript(await engine.transcribe(audio));
        if (heard && id === session.current && recorder.current === rec) {
          apply(heard);
        }
      } catch {
        // a missed preview is harmless; the final pass on stop decides
      } finally {
        previewing.current = false;
      }
    },
    [apply, engine],
  );

  const start = useCallback(async () => {
    if (recorder.current || state === 'listening' || state === 'transcribing') {
      return;
    }
    const id = ++session.current;
    base.current = getText();
    setState('listening');
    engine.warm();
    opening.current = true;
    let rec: Recorder;
    try {
      rec = await startRecorder();
    } catch (error) {
      if (id === session.current) {
        opening.current = false;
        setState(micProblem(error));
      }
      return;
    }
    if (id !== session.current) {
      rec.cancel();
      return;
    }
    opening.current = false;
    recorder.current = rec;
    timers.current.preview = setInterval(() => preview(id), PREVIEW_MS);
    timers.current.limit = setTimeout(() => stop(), VOICE_MAX_SECONDS * 1000);
  }, [engine, getText, preview, startRecorder, state, stop]);

  const dismiss = useCallback(() => setState('idle'), []);

  useEffect(
    () => () => {
      session.current++;
      clearTimers();
      recorder.current?.cancel();
      recorder.current = null;
    },
    [],
  );

  return {
    state,
    /** First use: the model is still loading while the clip is turned into text. */
    warming: state === 'transcribing' && warming,
    busy: state === 'listening' || state === 'transcribing',
    listening: state === 'listening',
    start,
    stop,
    dismiss,
  };
}

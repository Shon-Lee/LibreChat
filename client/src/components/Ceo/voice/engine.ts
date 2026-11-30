/**
 * Local speech-to-text engine: a Web Worker running Whisper on this machine. One worker per page,
 * kept for the session so the model loads once.
 */

export type EngineRequest =
  | { type: 'warm' }
  | { type: 'transcribe'; id: number; audio: Float32Array };

export type EngineReply =
  | { type: 'ready' }
  | { type: 'text'; id: number; text: string }
  | { type: 'failed'; id?: number };

export interface SttEngine {
  /** True once the model has loaded; the first load takes a few seconds. */
  readonly ready: boolean;
  /** Starts loading the model without waiting for it. */
  warm: () => void;
  transcribe: (audio: Float32Array) => Promise<string>;
}

/** Where the app serves the model; written by scripts/ceo/stt-setup.mjs. */
export const MODEL_CHECK_URL = '/ceo-stt/models/vi/config.json';

export type Availability = 'checking' | 'ready' | 'missing' | 'unsupported';

/** The browser features voice input needs: microphone capture, workers and WebAssembly. */
export function browserCanListen(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return (
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof window.MediaRecorder === 'function' &&
    typeof window.AudioContext === 'function' &&
    typeof window.Worker === 'function' &&
    typeof WebAssembly === 'object'
  );
}

let modelCheck: Promise<boolean> | null = null;

/** Whether this install has the speech model (the dev server answers unknown paths with HTML). */
export function checkModel(fetcher: typeof fetch = fetch): Promise<boolean> {
  if (!modelCheck) {
    modelCheck = fetcher(MODEL_CHECK_URL, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) {
          return false;
        }
        const body = (await res.json()) as { model_type?: string };
        return body.model_type === 'whisper';
      })
      .catch(() => false);
  }
  return modelCheck;
}

export function resetModelCheck() {
  modelCheck = null;
}

function createWorkerEngine(): SttEngine {
  let worker: Worker | null = null;
  let ready = false;
  let nextId = 1;
  const waiting = new Map<number, { resolve: (text: string) => void; reject: () => void }>();

  const failAll = () => {
    for (const entry of waiting.values()) {
      entry.reject();
    }
    waiting.clear();
  };

  const ensure = () => {
    if (worker) {
      return worker;
    }
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<EngineReply>) => {
      const message = event.data;
      if (message.type === 'ready') {
        ready = true;
        return;
      }
      const entry = message.id != null ? waiting.get(message.id) : undefined;
      if (message.type === 'failed' && message.id == null) {
        failAll();
        return;
      }
      if (!entry || message.id == null) {
        return;
      }
      waiting.delete(message.id);
      if (message.type === 'text') {
        entry.resolve(message.text);
      } else {
        entry.reject();
      }
    };
    worker.onerror = () => {
      failAll();
      worker?.terminate();
      worker = null;
      ready = false;
    };
    return worker;
  };

  return {
    get ready() {
      return ready;
    },
    warm: () => {
      ensure().postMessage({ type: 'warm' } satisfies EngineRequest);
    },
    transcribe: (audio) =>
      new Promise<string>((resolve, reject) => {
        const id = nextId++;
        waiting.set(id, { resolve, reject: () => reject(new Error('stt_failed')) });
        ensure().postMessage({ type: 'transcribe', id, audio } satisfies EngineRequest, [
          audio.buffer,
        ]);
      }),
  };
}

let shared: SttEngine | null = null;

export function getEngine(): SttEngine {
  if (!shared) {
    shared = createWorkerEngine();
  }
  return shared;
}

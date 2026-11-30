import { env, pipeline } from '@huggingface/transformers';
import type { AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import type { EngineReply, EngineRequest } from './engine';

/**
 * Speech-to-text worker. Runs Whisper (PhoWhisper, Vietnamese) with ONNX Runtime on the CPU.
 * The model and runtime files are served by CEO OS itself from /ceo-stt/ (see
 * scripts/ceo/stt-setup.mjs); remote model hosts are switched off, so no audio or text ever
 * leaves the machine. Audio arrives as a Float32Array and is dropped after each request.
 */

/** The parts of the dedicated worker scope used here (the app's TS lib is DOM, not webworker). */
interface WorkerScope {
  location: Location;
  navigator: Navigator;
  crossOriginIsolated: boolean;
  postMessage: (message: EngineReply) => void;
  onmessage: ((event: MessageEvent<EngineRequest>) => void) | null;
}

const scope = self as unknown as WorkerScope;
const BASE = new URL('/ceo-stt/', scope.location.origin).href;

env.allowRemoteModels = false;
env.allowLocalModels = true;
// a path, not a full URL: transformers.js only probes optional local files for path values
env.localModelPath = '/ceo-stt/models/';

/** Optional model files are probed by name; an app server's SPA fallback answers a missing one
 *  with index.html, which must read as "not there" rather than as a broken config. */
const serverFetch = env.fetch;
env.fetch = async (input, init) => {
  const res: Response = await serverFetch(input, init);
  if (res.ok && (res.headers.get('content-type') ?? '').includes('text/html')) {
    return new Response(null, { status: 404, statusText: 'Not Found' });
  }
  return res;
};

const wasm = env.backends.onnx.wasm;
if (wasm) {
  wasm.wasmPaths = {
    mjs: `${BASE}ort/ort-wasm-simd-threaded.mjs`,
    wasm: `${BASE}ort/ort-wasm-simd-threaded.wasm`,
  };
  // threads need a cross-origin isolated page; otherwise one thread (slower, still works)
  wasm.numThreads = scope.crossOriginIsolated
    ? Math.min(4, scope.navigator.hardwareConcurrency || 4)
    : 1;
}

let loading: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

function load() {
  if (!loading) {
    loading = pipeline('automatic-speech-recognition', 'vi', { dtype: 'q8', device: 'wasm' });
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

function reply(message: EngineReply) {
  scope.postMessage(message);
}

scope.onmessage = async (event: MessageEvent<EngineRequest>) => {
  const request = event.data;
  try {
    const asr = await load();
    if (request.type === 'warm') {
      reply({ type: 'ready' });
      return;
    }
    const output = await asr(request.audio, {
      language: 'vietnamese',
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    const text = Array.isArray(output) ? output.map((part) => part.text).join(' ') : output.text;
    reply({ type: 'ready' });
    reply({ type: 'text', id: request.id, text });
  } catch {
    reply({ type: 'failed', id: request.type === 'transcribe' ? request.id : undefined });
  }
};

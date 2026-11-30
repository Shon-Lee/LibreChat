/**
 * Microphone capture for voice input. Audio stays in memory only: it is decoded to 16 kHz mono
 * for the local speech-to-text worker and dropped afterwards. Nothing is saved or uploaded.
 */

export const SAMPLE_RATE = 16000;

export interface Recorder {
  /** Everything heard so far, for a live preview. */
  snapshot: () => Promise<Float32Array>;
  /** Stops the microphone and returns everything heard. */
  stop: () => Promise<Float32Array>;
  /** Stops the microphone and drops the audio. */
  cancel: () => void;
}

export type StartRecorder = () => Promise<Recorder>;

/** Problems the owner is told about; anything else is a generic failure. */
export type MicProblem = 'denied' | 'no_mic' | 'error';

export function micProblem(error: unknown): MicProblem {
  const name = error instanceof Error || error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return 'denied';
  }
  if (name === 'NotFoundError' || name === 'NotReadableError' || name === 'OverconstrainedError') {
    return 'no_mic';
  }
  return 'error';
}

/**
 * True when the clip has enough voice energy to be speech. Whisper invents text for silence, so
 * quiet clips are reported as "no speech heard" without running the model.
 */
export function hasSpeech(audio: Float32Array, threshold = 0.012, minSeconds = 0.25): boolean {
  const frame = Math.round(SAMPLE_RATE * 0.03);
  const needed = Math.ceil((minSeconds * SAMPLE_RATE) / frame);
  let loud = 0;
  for (let start = 0; start + frame <= audio.length; start += frame) {
    let sum = 0;
    for (let i = start; i < start + frame; i++) {
      sum += audio[i] * audio[i];
    }
    if (Math.sqrt(sum / frame) >= threshold) {
      loud++;
      if (loud >= needed) {
        return true;
      }
    }
  }
  return false;
}

let context: AudioContext | null = null;

async function decode(chunks: Blob[], type: string): Promise<Float32Array> {
  if (chunks.length === 0) {
    return new Float32Array(0);
  }
  if (!context) {
    context = new AudioContext({ sampleRate: SAMPLE_RATE });
  }
  const data = await new Blob(chunks, { type }).arrayBuffer();
  try {
    const buffer = await context.decodeAudioData(data);
    return new Float32Array(buffer.getChannelData(0));
  } catch {
    // a slice taken mid-frame can fail to decode; the next preview or the final clip will work
    return new Float32Array(0);
  }
}

export const startMicRecorder: StartRecorder = async () => {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  const media = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  media.ondataavailable = (event) => {
    if (event.data.size > 0) {
      chunks.push(event.data);
    }
  };
  media.start(500);

  const release = () => {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  };

  return {
    snapshot: () => decode([...chunks], media.mimeType),
    stop: () =>
      new Promise<Float32Array>((resolve) => {
        if (media.state === 'inactive') {
          release();
          resolve(decode(chunks.splice(0), media.mimeType));
          return;
        }
        media.onstop = () => {
          release();
          resolve(decode(chunks.splice(0), media.mimeType));
        };
        media.stop();
      }),
    cancel: () => {
      media.onstop = null;
      if (media.state !== 'inactive') {
        media.stop();
      }
      release();
      chunks.length = 0;
    },
  };
};

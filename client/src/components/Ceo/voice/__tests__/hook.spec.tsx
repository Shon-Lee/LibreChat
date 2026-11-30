import { act, renderHook } from '@testing-library/react';
import type { Recorder } from '../recorder';
import type { SttEngine } from '../engine';
import { useVoice, PREVIEW_MS, joinTranscript, cleanTranscript, VOICE_MAX_SECONDS } from '../hook';
import { hasSpeech, micProblem, SAMPLE_RATE } from '../recorder';
import { checkModel, resetModelCheck } from '../engine';

const speech = () => {
  const audio = new Float32Array(SAMPLE_RATE);
  for (let i = 0; i < audio.length; i++) {
    audio[i] = 0.2 * Math.sin((2 * Math.PI * 220 * i) / SAMPLE_RATE);
  }
  return audio;
};
const silence = () => new Float32Array(SAMPLE_RATE);

function fakeEngine(result: string | Error = 'doanh thu quý một tăng') {
  let ready = false;
  const engine: SttEngine & { transcribe: jest.Mock; warm: jest.Mock } = {
    get ready() {
      return ready;
    },
    warm: jest.fn(() => {
      ready = true;
    }),
    transcribe: jest.fn(async () => {
      if (result instanceof Error) {
        throw result;
      }
      return result;
    }),
  };
  return engine;
}

function fakeRecorder(audio: () => Float32Array = speech) {
  const recorder: Recorder & { stop: jest.Mock; snapshot: jest.Mock; cancel: jest.Mock } = {
    snapshot: jest.fn(async () => audio()),
    stop: jest.fn(async () => audio()),
    cancel: jest.fn(),
  };
  return recorder;
}

function setup({
  engine = fakeEngine(),
  recorder = fakeRecorder(),
  startRecorder,
  text = '',
}: {
  engine?: ReturnType<typeof fakeEngine>;
  recorder?: ReturnType<typeof fakeRecorder>;
  startRecorder?: () => Promise<Recorder>;
  text?: string;
} = {}) {
  let value = text;
  const setText = jest.fn((next: string) => {
    value = next;
  });
  const start = startRecorder ?? jest.fn(async () => recorder);
  const hook = renderHook(() =>
    useVoice({
      getText: () => value,
      setText,
      maxChars: 4000,
      engine,
      startRecorder: start,
    }),
  );
  return { hook, setText, engine, recorder, start, text: () => value };
}

describe('voice helpers', () => {
  it('joins heard words after typed text with one space', () => {
    expect(joinTranscript('', 'xin chào', 100)).toBe('xin chào');
    expect(joinTranscript('Báo cáo:', 'doanh thu', 100)).toBe('Báo cáo: doanh thu');
    expect(joinTranscript('Báo cáo: ', 'doanh thu', 100)).toBe('Báo cáo: doanh thu');
    expect(joinTranscript('abc', '', 100)).toBe('abc');
    expect(joinTranscript('abc', 'defgh', 6)).toBe('abc de');
  });

  it('drops filler that Whisper invents from noise', () => {
    expect(cleanTranscript('  doanh   thu tăng ')).toBe('doanh thu tăng');
    expect(cleanTranscript('Hãy subscribe cho kênh Ghiền Mì Gõ')).toBe('');
    expect(cleanTranscript('   ')).toBe('');
  });

  it('tells speech from silence by energy', () => {
    expect(hasSpeech(speech())).toBe(true);
    expect(hasSpeech(silence())).toBe(false);
  });

  it('maps microphone errors to plain problems', () => {
    expect(micProblem(new DOMException('x', 'NotAllowedError'))).toBe('denied');
    expect(micProblem(new DOMException('x', 'SecurityError'))).toBe('denied');
    expect(micProblem(new DOMException('x', 'NotFoundError'))).toBe('no_mic');
    expect(micProblem(new DOMException('x', 'NotReadableError'))).toBe('no_mic');
    expect(micProblem(new Error('boom'))).toBe('error');
  });

  it('treats an HTML answer (SPA fallback) as a missing model', async () => {
    resetModelCheck();
    const html = jest.fn(async () => ({
      ok: true,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    })) as unknown as typeof fetch;
    await expect(checkModel(html)).resolves.toBe(false);
    resetModelCheck();
    const json = jest.fn(async () => ({
      ok: true,
      json: async () => ({ model_type: 'whisper' }),
    })) as unknown as typeof fetch;
    await expect(checkModel(json)).resolves.toBe(true);
    resetModelCheck();
  });
});

describe('useVoice', () => {
  it('listens, then puts the heard words after the typed text without sending', async () => {
    const { hook, setText, engine, recorder, text } = setup({ text: 'Ghi chú:' });
    await act(async () => {
      await hook.result.current.start();
    });
    expect(hook.result.current.state).toBe('listening');
    expect(engine.warm).toHaveBeenCalled();

    await act(async () => {
      await hook.result.current.stop();
    });
    expect(recorder.stop).toHaveBeenCalled();
    expect(engine.transcribe).toHaveBeenCalledTimes(1);
    expect(text()).toBe('Ghi chú: doanh thu quý một tăng');
    expect(setText).toHaveBeenLastCalledWith('Ghi chú: doanh thu quý một tăng');
    expect(hook.result.current.state).toBe('idle');
  });

  it('shows a live preview while listening', async () => {
    jest.useFakeTimers();
    try {
      const { hook, text } = setup();
      await act(async () => {
        await hook.result.current.start();
      });
      await act(async () => {
        jest.advanceTimersByTime(PREVIEW_MS);
      });
      expect(hook.result.current.state).toBe('listening');
      expect(text()).toBe('doanh thu quý một tăng');
    } finally {
      jest.useRealTimers();
    }
  });

  it('stops by itself after the time limit', async () => {
    jest.useFakeTimers();
    try {
      const { hook, recorder } = setup();
      await act(async () => {
        await hook.result.current.start();
      });
      await act(async () => {
        jest.advanceTimersByTime(VOICE_MAX_SECONDS * 1000);
      });
      expect(recorder.stop).toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('reports a blocked microphone', async () => {
    const { hook } = setup({
      startRecorder: () => Promise.reject(new DOMException('denied', 'NotAllowedError')),
    });
    await act(async () => {
      await hook.result.current.start();
    });
    expect(hook.result.current.state).toBe('denied');
  });

  it('reports a missing microphone', async () => {
    const { hook } = setup({
      startRecorder: () => Promise.reject(new DOMException('none', 'NotFoundError')),
    });
    await act(async () => {
      await hook.result.current.start();
    });
    expect(hook.result.current.state).toBe('no_mic');
  });

  it('says no speech was heard for silence, without running the model', async () => {
    const { hook, engine, text } = setup({ recorder: fakeRecorder(silence), text: 'giữ nguyên' });
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      await hook.result.current.stop();
    });
    expect(hook.result.current.state).toBe('no_speech');
    expect(engine.transcribe).not.toHaveBeenCalled();
    expect(text()).toBe('giữ nguyên');
  });

  it('says no speech was heard when the model only invents filler', async () => {
    const { hook } = setup({ engine: fakeEngine('Hãy subscribe cho kênh') });
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      await hook.result.current.stop();
    });
    expect(hook.result.current.state).toBe('no_speech');
  });

  it('shows an error when speech cannot be turned into text', async () => {
    const { hook, text } = setup({ engine: fakeEngine(new Error('stt_failed')), text: 'cũ' });
    await act(async () => {
      await hook.result.current.start();
    });
    await act(async () => {
      await hook.result.current.stop();
    });
    expect(hook.result.current.state).toBe('error');
    expect(text()).toBe('cũ');
  });

  it('Dừng while the browser is still asking for the mic cancels cleanly', async () => {
    const recorder = fakeRecorder();
    let open: (value: Recorder) => void = () => undefined;
    const startRecorder = jest.fn(
      () =>
        new Promise<Recorder>((resolve) => {
          open = resolve;
        }),
    );
    const { hook } = setup({ startRecorder });
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = hook.result.current.start();
    });
    await act(async () => {
      await hook.result.current.stop();
    });
    expect(hook.result.current.state).toBe('idle');
    await act(async () => {
      open(recorder);
      await pending;
    });
    expect(recorder.cancel).toHaveBeenCalled();
    expect(hook.result.current.state).toBe('idle');
  });

  it('releases the microphone when the composer goes away', async () => {
    const { hook, recorder } = setup();
    await act(async () => {
      await hook.result.current.start();
    });
    hook.unmount();
    expect(recorder.cancel).toHaveBeenCalled();
  });
});

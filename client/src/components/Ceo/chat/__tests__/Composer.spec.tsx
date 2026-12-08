import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Recorder } from '../../voice/recorder';
import Composer from '../Composer';

const mockEngine = {
  ready: true,
  warm: jest.fn(),
  transcribe: jest.fn(async () => 'doanh thu tháng mười'),
};
const mockCanListen = jest.fn(() => true);
const mockModelReady = jest.fn(async () => true);
const mockStartMic = jest.fn<Promise<Recorder>, []>();

jest.mock('~/hooks', () => ({ useLocalize: () => (key: string) => key }));
jest.mock('~/data-provider', () => ({
  useCeoUploadFileMutation: () => ({ mutate: jest.fn() }),
}));
jest.mock('../../context', () => ({
  useCeo: () => ({ company: { id: 'c1' }, toast: jest.fn() }),
}));
jest.mock('../../voice/engine', () => ({
  browserCanListen: () => mockCanListen(),
  checkModel: () => mockModelReady(),
  getEngine: () => mockEngine,
}));
jest.mock('../../voice/recorder', () => ({
  ...jest.requireActual('../../voice/recorder'),
  startMicRecorder: () => mockStartMic(),
}));

const speech = () => {
  const audio = new Float32Array(16000);
  for (let i = 0; i < audio.length; i++) {
    audio[i] = 0.2 * Math.sin((2 * Math.PI * 220 * i) / 16000);
  }
  return audio;
};

const recorder = (): Recorder => ({
  snapshot: async () => speech(),
  stop: async () => speech(),
  cancel: jest.fn(),
});

const input = () => screen.getByRole('textbox') as HTMLTextAreaElement;

describe('Composer voice input', () => {
  beforeEach(() => {
    localStorage.clear();
    mockCanListen.mockReturnValue(true);
    mockModelReady.mockResolvedValue(true);
    mockStartMic.mockImplementation(async () => recorder());
    mockEngine.transcribe.mockClear();
  });

  it('puts what was said into the box for editing and never sends it', async () => {
    const onSend = jest.fn();
    render(<Composer busy={false} onSend={onSend} />);
    const mic = await screen.findByTestId('cos-mic');
    expect(mic).toHaveTextContent('com_cos_voice_start');

    await act(async () => {
      fireEvent.click(mic);
    });
    expect(screen.getByRole('status')).toHaveTextContent('com_cos_voice_listening');
    expect(mic).toHaveAttribute('aria-pressed', 'true');
    expect(mic).toHaveTextContent('com_cos_voice_stop');
    expect(input()).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'com_cos_send' })).toBeDisabled();

    await act(async () => {
      fireEvent.click(mic);
    });
    await waitFor(() => expect(input().value).toBe('doanh thu tháng mười'));
    expect(input()).not.toHaveAttribute('readonly');
    expect(onSend).not.toHaveBeenCalled();

    fireEvent.change(input(), { target: { value: 'doanh thu tháng mười đạt 2 tỷ' } });
    fireEvent.click(screen.getByRole('button', { name: 'com_cos_send' }));
    expect(onSend).toHaveBeenCalledWith('doanh thu tháng mười đạt 2 tỷ', []);
  });

  it('Escape stops listening', async () => {
    render(<Composer busy={false} onSend={jest.fn()} />);
    const mic = await screen.findByTestId('cos-mic');
    await act(async () => {
      fireEvent.click(mic);
    });
    await act(async () => {
      fireEvent.keyDown(input(), { key: 'Escape' });
    });
    await waitFor(() => expect(input().value).toBe('doanh thu tháng mười'));
  });

  it('explains how to allow the microphone when it is blocked', async () => {
    mockStartMic.mockRejectedValue(new DOMException('blocked', 'NotAllowedError'));
    render(<Composer busy={false} onSend={jest.fn()} />);
    const mic = await screen.findByTestId('cos-mic');
    await act(async () => {
      fireEvent.click(mic);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('com_cos_voice_denied');
    fireEvent.click(screen.getByRole('button', { name: 'com_cos_close' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('hides the mic when voice is turned off in Cài đặt', async () => {
    localStorage.setItem('ceoOs:voiceEnabled', 'false');
    render(<Composer busy={false} onSend={jest.fn()} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByTestId('cos-mic')).not.toBeInTheDocument();
  });

  it('hides the mic when the browser cannot listen', async () => {
    mockCanListen.mockReturnValue(false);
    render(<Composer busy={false} onSend={jest.fn()} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByTestId('cos-mic')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'com_cos_attach' })).toBeInTheDocument();
  });

  it('hides the mic when the speech model is not installed', async () => {
    mockModelReady.mockResolvedValue(false);
    render(<Composer busy={false} onSend={jest.fn()} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByTestId('cos-mic')).not.toBeInTheDocument();
  });

  it('groups strategic/SBSC skills and operational skills cleanly in the mode popover', async () => {
    const onSkillModeChange = jest.fn();
    const { container } = render(
      <Composer
        busy={false}
        skillMode="auto"
        onSkillModeChange={onSkillModeChange}
        onSend={jest.fn()}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(
      screen.getByRole('button', {
        name: /com_cos_skill_menu_label|com_cos_skill_auto|com_cos_mode_btn/i,
      }),
    );
    expect(screen.getByText('com_cos_skill_group_strategy')).toBeInTheDocument();
    expect(screen.getByText('com_cos_skill_group_ops')).toBeInTheDocument();
    expect(container.querySelectorAll('.cos-mode-group')).toHaveLength(2);
    expect(container.querySelectorAll('.cos-mode-option')).toHaveLength(13);

    fireEvent.click(screen.getByText('com_cos_skill_swot'));
    expect(onSkillModeChange).toHaveBeenCalledWith('swot-tows');
  });

  it('keeps the chosen skill mode after sending a message', async () => {
    const onSkillModeChange = jest.fn();
    const onSend = jest.fn();
    render(
      <Composer
        busy={false}
        skillMode="swot-tows"
        onSkillModeChange={onSkillModeChange}
        onSend={onSend}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.change(input(), { target: { value: 'Phân tích điểm mạnh điểm yếu' } });
    fireEvent.click(screen.getByRole('button', { name: 'com_cos_send' }));
    expect(onSend).toHaveBeenCalledWith('Phân tích điểm mạnh điểm yếu', [], 'swot-tows');
    expect(onSkillModeChange).not.toHaveBeenCalled();
  });
});

import { act, fireEvent, render, screen } from '@testing-library/react';
import VoiceSetting from '../Setting';

const mockCanListen = jest.fn(() => true);
const mockModelReady = jest.fn(async () => true);

jest.mock('~/hooks', () => ({ useLocalize: () => (key: string) => key }));
jest.mock('../engine', () => ({
  browserCanListen: () => mockCanListen(),
  checkModel: () => mockModelReady(),
  getEngine: () => ({ ready: false, warm: jest.fn(), transcribe: jest.fn() }),
}));

describe('Cài đặt › Giọng nói', () => {
  beforeEach(() => {
    localStorage.clear();
    mockCanListen.mockReturnValue(true);
    mockModelReady.mockResolvedValue(true);
  });

  it('states the privacy rule and turns voice off and on', async () => {
    render(<VoiceSetting />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText('com_cos_voice_privacy')).toBeInTheDocument();
    const toggle = screen.getByRole('checkbox', { name: 'com_cos_voice_setting_toggle' });
    expect(toggle).toBeChecked();
    expect(toggle).toHaveAccessibleDescription('com_cos_voice_privacy');

    fireEvent.click(toggle);
    expect(toggle).not.toBeChecked();
    expect(localStorage.getItem('ceoOs:voiceEnabled')).toBe('false');
    fireEvent.click(toggle);
    expect(localStorage.getItem('ceoOs:voiceEnabled')).toBe('true');
  });

  it('says when the browser cannot listen', () => {
    mockCanListen.mockReturnValue(false);
    render(<VoiceSetting />);
    expect(screen.getByText('com_cos_voice_unsupported')).toBeInTheDocument();
  });

  it('says when the speech model is not installed', async () => {
    mockModelReady.mockResolvedValue(false);
    render(<VoiceSetting />);
    expect(await screen.findByText('com_cos_voice_missing')).toBeInTheDocument();
  });
});

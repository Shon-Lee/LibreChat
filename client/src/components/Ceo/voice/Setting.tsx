import { useAtom } from 'jotai';
import { useVoiceAvailability } from './hook';
import { voiceEnabledAtom } from '../store';
import { useLocalize } from '~/hooks';

/** Cài đặt › Giọng nói: turn voice input on or off, and say where speech goes (nowhere). */
export default function VoiceSetting() {
  const localize = useLocalize();
  const [enabled, setEnabled] = useAtom(voiceEnabledAtom);
  const availability = useVoiceAvailability();

  return (
    <section className="cos-voice-setting" aria-labelledby="cos-voice-setting-title">
      <h3 id="cos-voice-setting-title" className="cos-onboard-h">
        {localize('com_cos_voice_setting_title')}
      </h3>
      <label>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
          aria-describedby="cos-voice-privacy"
        />
        {localize('com_cos_voice_setting_toggle')}
      </label>
      <p id="cos-voice-privacy">{localize('com_cos_voice_privacy')}</p>
      {availability === 'unsupported' && <p>{localize('com_cos_voice_unsupported')}</p>}
      {availability === 'missing' && <p>{localize('com_cos_voice_missing')}</p>}
    </section>
  );
}

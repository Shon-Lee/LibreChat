import { createStorageAtom } from '~/store/jotai-utils';

/** Owner preference: show the mic button in the Trò chuyện composer (Cài đặt › Giọng nói). */
export const voiceEnabledAtom = createStorageAtom<boolean>('ceoOs:voiceEnabled', true);

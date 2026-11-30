# CEO OS v1 — fix pass 3: voice input (C1-06)

The owner decided voice input ships in v1. The rule from 2026-11-30 is that no personal data (names, phone numbers, photos, voice) may go to foreign services, so speech is turned into text **on the CEO's own machine**. No audio or text leaves the machine, and no recording is kept.

## What the CEO sees

| State | Composer (Trò chuyện, desktop and 390) | Evidence |
| ----- | -------------------------------------- | -------- |
| Ready | A **Nói** button next to **Gửi tệp**. | `14-chat-voice-text-*` |
| Listening | The button turns red with a pulsing dot and reads **Dừng**. The line above says "Đang nghe… nói tiếng Việt, bấm Dừng khi xong". Words appear in the input box as they are heard (live preview every 2.5 s). | `13-chat-voice-listening-1440/390` |
| Converting | "Đang chuyển giọng nói thành chữ…". The first use says "Đang chuẩn bị bộ nhận giọng nói trên máy này (lần đầu mất vài giây)…". | — |
| Done | The text sits in the box for editing. **Nothing is sent** until the CEO presses Gửi. | `14-chat-voice-text-1440/390` |
| Mic blocked | "Trình duyệt chưa cho dùng micro. Bấm biểu tượng ổ khóa cạnh địa chỉ trang, chọn Cho phép micro, rồi bấm Nói lại." with **Nói lại** and close buttons. | `15-chat-voice-denied-1440/390` |
| No mic | "Không tìm thấy micro. Cắm micro hoặc tai nghe có micro, rồi bấm Nói lại." | unit test |
| No speech heard | "Chưa nghe thấy tiếng nói. Nói gần micro hơn rồi bấm Nói lại." Quiet clips are caught by an energy check before the model runs (Whisper would otherwise invent text). | unit test |
| Error | "Chưa chuyển được giọng nói thành chữ. Thử lại, hoặc gõ phím." | unit test |
| Unsupported browser or model not installed | The button is hidden and nothing looks broken. Cài đặt says why. | unit tests |

How the button works:

- **Tap:** tap Nói to start and Dừng to stop.
- **Hold:** hold for at least 0.45 s, talk, and release to stop.
- **Keyboard:** Enter or Space toggles, and Escape stops.

While listening, the input box is read-only and Gửi is disabled, so a half-heard sentence can't be sent. Listening stops on its own after 60 s.

**Cài đặt › Giọng nói:**

- A switch, "Nhập bằng giọng nói khi trò chuyện" (on by default, remembered per browser).
- The privacy line: "Giọng nói được chuyển thành chữ ngay trên máy này; không gửi đi đâu, không lưu file ghi âm."

Evidence: `16-settings-voice-1440/390`.

## How it works

```mermaid
sequenceDiagram
  participant CEO
  participant Composer
  participant Mic as MediaRecorder (memory only)
  participant Worker as Web Worker: Whisper (ONNX, WASM)
  participant App as CEO OS server /ceo-stt/
  CEO->>Composer: Nói
  Composer->>Worker: warm (first time)
  Worker->>App: model + runtime files (same origin)
  Composer->>Mic: getUserMedia, record
  loop every 2.5 s while listening
    Composer->>Worker: audio so far (Float32, 16 kHz)
    Worker-->>Composer: preview text → input box
  end
  CEO->>Composer: Dừng
  Composer->>Worker: whole clip
  Worker-->>Composer: final text → input box (editable, not sent)
  Note over Mic,Worker: audio is dropped after each pass; nothing is stored or uploaded
```

```
client/src/components/Ceo/
  voice/engine.ts     worker client, browser support + model check
  voice/worker.ts     transformers.js pipeline; remote hosts off, files from /ceo-stt/
  voice/recorder.ts   mic capture, 16 kHz decode, speech energy check, mic error mapping
  voice/hook.ts       useVoice state machine (listening → transcribing → idle | problem)
  voice/Setting.tsx   Cài đặt › Giọng nói
  chat/Mic.tsx        Nói/Dừng button (tap or hold) and the status/problem line
  store.ts            voiceEnabledAtom (Jotai, persisted)
scripts/ceo/stt-setup.mjs   one-time download of the model into client/public/ceo-stt/ (gitignored)
```

- **Engine:** Whisper running in the browser through `@huggingface/transformers` 4.3.2 and ONNX Runtime Web, on the CPU.
- **Model:** **PhoWhisper-base** (VinAI's Vietnamese fine-tune, ONNX q8 conversion `huuquyet/PhoWhisper-base`, 77 MB).
- **No third-party hosts at runtime:**
  - `npm run ceo:stt-setup` downloads the model once into `client/public/ceo-stt/` and copies the runtime `.wasm` there. The folder is gitignored.
  - The worker sets `allowRemoteModels = false` and points the runtime at `/ceo-stt/ort/`, overriding transformers.js's default jsDelivr CDN.
  - The e2e fails if any request leaves the app's origin during the voice steps.
- **Audio:** kept in memory only, decoded to 16 kHz mono, passed to the worker by transfer, and dropped after each pass. There is no upload endpoint and no file.

## Measured on this machine (Ryzen 5 5600H, 12 threads, 14 GB RAM)

Test speech: 8 FLEURS Vietnamese validation clips (8–15 s, 83 s in total). WER is word error rate, lowercased, without punctuation.

| Model | Runtime | Real-time factor | Clip of 9–15 s | WER |
| ----- | ------- | ---------------- | -------------- | --- |
| PhoWhisper-base q8 | Node, native | 0.21 | — | **12.3%** |
| PhoWhisper-small q8 | Node, native | 0.40 | — | 10.5% |
| PhoWhisper-base q8 | Chrome WASM, 1 thread | 0.68 | 5.8–8.3 s | same model |
| PhoWhisper-base q8 | Chrome WASM, 4 threads | **0.33** | **2.3–4.3 s** | same model |
| PhoWhisper-small q8 | Chrome WASM, 4 threads | 0.79 | 6.1–10.4 s | same model |

- **In the real app** (e2e probe, 4 threads, 7 s of speech), the final text arrived **2.8 s** after Dừng, and the live preview had already shown the first words.
- **Model load** takes about 1.9 s from the local server.
- **Errors** are mostly foreign names ("Lakkha Singh" → "la khai sinh") and numbers written as words ("21 - 20" → "hai mươi mốt hai mươi"). Everyday Vietnamese sentences come out at 2–4% WER.
- **Decision:** PhoWhisper-base is the default. Small is about 2.4× slower in the browser for 2 points of WER (`npm run ceo:stt-setup -- --model small` switches).

**Threads need a cross-origin isolated page.**

- In dev, start Vite with `CROSS_ORIGIN_ISOLATION=true`. That makes it send `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless`; the default is off, so LibreChat is unchanged.
- Without the flag, voice still works on one thread, at about 2× the wait.
- A production deployment needs the same two headers on the app's HTML. It also needs `client/public/ceo-stt/` copied next to the built client, because `vite build` has `publicDir: false` in this repo.

## Not done, by design

- **Chrome Web Speech API:** not used. Chrome sends that audio to Google, and on-device mode can't be guaranteed or forced without cloud fallback.
- **Server STT path:** not built. It would need a local whisper.cpp/faster-whisper process behind the API. The in-browser path already meets the rule and measured fast enough, so this is noted for later only if old or low-end machines can't run WASM well.

## Checks run

- **Client jest:** `npx jest src/components/Ceo`, 24 pass.
  - `voice/__tests__/hook.spec.tsx` covers transcript join, filler drop, energy gate, mic error mapping, the SPA-fallback model check, listen → text without sending, live preview, the 60 s limit, blocked or missing mic, silence, model failure, cancel during the permission prompt, and mic release on unmount.
  - `chat/__tests__/Composer.spec.tsx` covers that text goes into the box, the box is read-only and Gửi disabled while listening, nothing is sent, the text is editable afterwards, Escape stops listening, the blocked-mic message appears, and the button is hidden when voice is off, unsupported, or has no model.
  - `voice/__tests__/Setting.spec.tsx` covers the privacy line, the switch persisting, and the unsupported and missing notes.
- **Client typecheck:** `tsc --noEmit` clean.
- **e2e:** `npm run ceo:e2e` is green at 1440 and 390, plus the F5/overflow sweep at 1366 and 1024: 0 console errors (page and worker) and 0 horizontal overflow on all 10 route checks.
  - Chrome runs with a fake microphone that plays `scripts/ceo/fixtures/voice-vi.wav` (FLEURS, CC BY 4.0) through the real model, at both widths. The steps are: Nói, live preview, Dừng after the 10.6 s sentence, transcript in the box, no message sent, edited by hand, blocked mic (getUserMedia rejected) explained and closed, the Cài đặt switch hides and restores the mic.
  - The run fails if any request leaves the app's origin.
  - Heard: "tôi không biết bạn có nhận ra hay không nhưng hầu hết hàng tháng từ trung mỹ nhập khẩu vào nước này đều được miễn thuế". One word is wrong ("hàng hóa" → "hàng tháng"), 1 of 26 words.

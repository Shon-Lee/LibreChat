# CEO OS e2e fixtures

`voice-vi.wav` plays as the fake microphone in `scripts/ceo/e2e-flow.mjs`, so the voice-input steps run the real local speech-to-text model on real Vietnamese speech.

- Source: FLEURS (Google), `vi_vn` validation split, row 5. Converted to 16 kHz mono 16-bit PCM.
- License: CC BY 4.0, <https://huggingface.co/datasets/google/fleurs>.
- Transcript: "tôi không biết bạn có nhận ra hay không nhưng hầu hết hàng hóa từ trung mỹ nhập khẩu vào nước này đều được miễn thuế"

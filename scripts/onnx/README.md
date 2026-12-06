# Stage 2: Offline ONNX Chord Model Export Contract

This directory documents the exact interface expected by `src/engines/onnxEngine.ts` when upgrading from Phase 1 (`EssentiaChordEngine`) to Stage 2 (`OnnxChordEngine`).

## 1. Model Input & Preprocessing Contract
Pre-trained MIR chord models (such as **BTC** or a causal **CRNN** trained on McGill Billboard / Isophonics) depend on exact feature parity between Python training and browser inference:

- **Target Sample Rate:** `22050 Hz` mono (`src/engines/onnxEngine.ts` provides `resampleLinear`)
- **Recommended Input Features:**
  - **Preferred:** Export the STFT / CQT magnitude + log compression directly inside the ONNX graph (e.g., via `nnAudio` or `torchaudio`) so the browser passes raw `22050 Hz` PCM `[batch, samples]`, eliminating Python vs. JS CQT mismatch.
  - **Alternative:** `84`-bin log-magnitude CQT (`fmin = 32.7 Hz`, `bins_per_octave = 12`, `hop_length = 2048`), shape `[batch, frames, 84]`, matching exact training mean/std normalization.

## 2. ONNX Export Requirements
- **Format:** `.onnx`, `opset_version >= 14`
- **Dynamic Axes:** `{ "input": { 0: "batch", 1: "frames" }, "output": { 0: "batch", 1: "frames" } }`
- **Quantization:** `INT8` or `FP16` (`onnxruntime.quantization`), target size **< 15 MB** for fast phone/laptop browser caching via `src/engines/onnxModelCache.ts`.

## 3. Target Browser Assets
Place the exported assets under `public/models/`:
1. `public/models/chord_model.onnx` — quantized model weights
2. `public/models/labels.json` — ordered array of output chord labels (e.g., `["N", "C", "Cm", "C7", "Cmaj7", ...]`)

## 4. Browser Runtime Wiring (Stage 2)
1. Install `onnxruntime-web`: `npm install onnxruntime-web`
2. Complete `OnnxChordEngine.init()` and `pushFrame()` in `src/engines/onnxEngine.ts` using `executionProviders: ['webgpu', 'webgl', 'wasm']` and `loadOrCacheModelBuffer()`.
3. `src/engines/engineRegistry.ts` and `src/components/ControlsDrawer.tsx` will automatically detect `/models/chord_model.onnx` and enable the **AI Model (Stage 2)** toggle.

# Project Plan: Real-Time Mobile Browser Chord & Scale Detector

## 1. Project Overview
Build a progressive, client-side web application optimized for mobile browsers (specifically Android Chrome) that listens to live music via the device microphone and detects the musical **scale/key** and **chords** in real time.

### Core Design Principles
* **100% Client-Side:** Zero backend audio processing. All DSP and ML inference run locally in the browser using Web Audio API, WebAssembly (WASM), and WebGPU/WebGL.
* **Mobile-First & Low Latency:** Audio processing must run on a dedicated thread (`AudioWorklet`) so the mobile UI remains responsive at 60fps without overheating or draining the battery rapidly.
* **Modular Architecture:** Decouple audio capture/feature extraction from chord/scale inference so Phase 1's DSP matching can be cleanly swapped for Phase 2's ONNX deep learning model.

---

## 2. Tech Stack
* **Frontend Framework:** Vite + Vanilla TypeScript (or React/Preact with minimal bundle overhead)
* **Styling:** Tailwind CSS (mobile-first, high-contrast dark mode for stage/room visibility)
* **Audio Capture:** Web Audio API (`navigator.mediaDevices.getUserMedia`, `BiquadFilterNode`, `AudioWorkletNode`)
* **Phase 1 DSP Engine:** `essentia.js` (WASM build)
* **Phase 2 ML Inference Engine:** `onnxruntime-web` (for running converted chord recognition models like BTC or CRNNs)

---

## 3. System Architecture & Data Pipeline

```text
[Android Mic (Raw Audio)] 
       ?  (echoCancellation: false, noiseSuppression: false, autoGainControl: false)
       ?
[Web Audio BiquadFilterNode] ??? High-Pass Filter @ 65Hz (removes room/HVAC rumble)
       ?
       ?
[AudioWorklet Thread] ?????????? Buffers audio frames (e.g., 4096 samples) & checks RMS Energy Gate
       ?
       ?
[Essentia.js WASM Engine]
  ???? TuningFrequency ????????? Dynamically calibrates A4 reference (e.g., 438Hz - 442Hz)
  ???? SpectralWhitening ??????? Flattens drum transients & room resonance
  ???? HPCP (Chromagram) ??????? 12-bin pitch class vector (or 36-bin for ML)
  ?
  ???? [Branch A: Scale] ??????? Circular Buffer (15s) ??? Essentia KeyExtractor ??? Current Scale
  ?
  ???? [Branch B: Chords] ?????? Phase 1: Essentia ChordsDetection + Majority Vote Smoother
                            ???? Phase 2: ONNX Runtime Web (CQT/HPCP -> Neural Net -> Chord)
```

---

## 4. Phased Implementation Roadmap

### Phase 1: MVP ? Essentia.js DSP Pipeline
**Goal:** Get a working mobile web app with raw mic capture, room-noise filtering, pitch calibration, and instant chord/scale detection using pure signal processing.

#### Step 1.1: Project Scaffolding & Audio Capture
* Initialize a Vite + TypeScript project with HTTPS enabled locally (required for `getUserMedia` on mobile devices over local network).
* Implement microphone initialization with explicit constraints to bypass Android's voice-call filters:
  * `echoCancellation: false`
  * `noiseSuppression: false`
  * `autoGainControl: false`
* Route the `MediaStreamSource` through a `BiquadFilterNode` (`highpass`, `65 Hz`) to strip low-end room rumble.

#### Step 1.2: AudioWorklet & RMS Silence Gate
* Create an `AudioWorkletProcessor` to collect audio chunks (e.g., `4096` samples at `44.1kHz`) without blocking the main UI thread.
* Calculate frame Root Mean Square (RMS) energy. If below a configurable dB threshold (e.g., `-45 dB`), emit a `"SILENCE"` state to avoid false chord guesses from background chatter.

#### Step 1.3: Essentia.js Integration & Calibration
* Load `essentia.js` WASM inside the worker/worklet context.
* **Pitch Calibration:** Run `TuningFrequency` on incoming spectral peaks to estimate the room's reference `A4` pitch, feeding it into `HPCP`.
* **Chord Detection:** Compute `SpectralWhitening` -> `HPCP` -> `ChordsDetection` on each active frame.
* **Temporal Smoothing:** Implement a sliding window buffer (last 4?5 frames) using majority voting to prevent rapid chord flickering caused by room reverb or passing notes.
* **Scale Detection:** Maintain a rolling 12-to-15-second ring buffer of HPCP vectors and pass them to `KeyExtractor` every ~2 seconds to update the song's key/scale and confidence score.

#### Step 1.4: Mobile-First UI
* **Primary Display:** Large, high-contrast current chord readout (e.g., `Am`, `G`, `F`) and detected scale badge (e.g., `C Major / A Minor`).
* **Chord History Tape:** Horizontal scrolling list of the last 8 detected chords.
* **Live Chromagram Visualizer:** Simple 12-bar pitch energy meter (`C` through `B`) for visual feedback.
* **Calibration Controls:** Slider for Noise Gate threshold (`-60dB` to `-20dB`), manual `A4` tuning override, and a "Reset Scale Buffer" button for when a new song starts.

---

### Phase 2: Upgrade ? ONNX Deep Learning Chord Model
**Goal:** Replace the template-matching `ChordsDetection` step with a neural network (`onnxruntime-web`) to recognize complex chords (maj7, min7, dom7, sus2, sus4, dim) and improve accuracy in noisy live rooms.

#### Step 2.1: Define the `ChordPredictor` Interface
* Refactor Phase 1's chord step behind a clean TypeScript interface so engines can be toggled in the UI:
  ```typescript
  export interface ChordPrediction {
    chord: string;       // e.g., "Cmaj7"
    confidence: number;  // 0.0 to 1.0
  }

  export interface ChordEngine {
    init(): Promise<void>;
    predict(audioFrame: Float32Array, hpcp: Float32Array): Promise<ChordPrediction>;
  }
  ```

#### Step 2.2: Model Preparation (Offline Python Task)
* Select a lightweight pre-trained MIR model (e.g., **BTC - Bi-directional Transformer for Chord Recognition** or a lightweight **CRNN** trained on McGill Billboard / Isophonics datasets).
* Export the model to `.onnx` format (`opset_version=14+`) with dynamic batch axes.
* Quantize weights to `INT8` or `FP16` to keep model download size under **15 MB** for fast mobile caching.

#### Step 2.3: Browser Feature Extraction & Inference
* Install `onnxruntime-web`. Configure execution providers to prefer `webgpu` -> `webgl` -> `wasm` fallback.
* Match the exact input tensor shape required by the ONNX model (typically a stack of consecutive CQT or 36-bin HPCP frames representing ~1?2 seconds of context).
* Compute the required CQT/HPCP features via `essentia.js`, construct an `ort.Tensor`, and run `session.run()`.

#### Step 2.4: UI & Performance Benchmarking
* Add an **Engine Toggle** in the settings drawer (`Fast DSP (Triads)` vs. `AI Model (7ths & Extended)`).
* Display inference latency (in `ms`) on screen to verify real-time performance on Android hardware.
* Cache the `.onnx` model file using the browser **Cache API / IndexedDB** so it only downloads once.

---

## 5. Directory Structure

```text
/
??? public/
?   ??? models/                 # Phase 2: Quantized .onnx chord models
?   ??? worklets/
?       ??? audio-processor.js  # Web Audio AudioWorkletProcessor
??? src/
?   ??? audio/
?   ?   ??? micStream.ts        # getUserMedia constraints & BiquadFilter setup
?   ?   ??? calibration.ts      # RMS gate & A4 tuning frequency tracking
?   ??? engines/
?   ?   ??? types.ts            # Shared ChordEngine & ScaleResult interfaces
?   ?   ??? essentiaEngine.ts   # Phase 1: Essentia.js HPCP + ChordsDetection + KeyExtractor
?   ?   ??? onnxEngine.ts       # Phase 2: ONNX Runtime Web inference
?   ?   ??? smoother.ts         # Sliding-window majority vote / transition smoother
?   ??? components/
?   ?   ??? ChordDisplay.tsx    # Main hero chord & scale readout
?   ?   ??? ChromaBars.tsx      # 12-note real-time pitch visualizer
?   ?   ??? ControlsDrawer.tsx  # Noise gate slider, engine toggle, reset scale button
?   ??? App.tsx
?   ??? main.tsx
??? package.json
??? vite.config.ts              # Configured with basicSsl() for mobile HTTPS testing
```

---

## 6. Key Edge Cases & Testing Checklist (Android)
* [ ] **HTTPS Requirement:** Verify local dev server runs over HTTPS (`@vitejs/plugin-basic-ssl`) so Android Chrome allows microphone access over LAN IP.
* [ ] **Screen Wake Lock:** Implement `navigator.wakeLock.request('screen')` while listening so the phone screen does not turn off mid-song.
* [ ] **AudioContext Resume:** Ensure `audioContext.resume()` is triggered inside a user tap/click handler to satisfy mobile browser autoplay policies.
* [ ] **Sample Rate Mismatch:** Handle Android devices whose hardware sample rate defaults to `48000 Hz` instead of `44100 Hz` when configuring Essentia's `sampleRate` parameter.


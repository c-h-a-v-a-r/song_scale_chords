export interface MicSessionOptions {
  frameSize?: number;
  hopSize?: number;
  noiseGateDb?: number;
  highPassHz?: number;
  workerPort: MessagePort;
}

export interface MicSession {
  readonly sampleRate: number;
  readonly wakeLockActive: boolean;
  setNoiseGate(db: number): void;
  stop(): Promise<void>;
}

/**
 * Request microphone access with music-friendly constraints (avoiding `exact`
 * so laptop/iOS drivers that lock specific flags fall back instead of failing).
 */
async function requestRawMicStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      'Microphone API unavailable. Ensure you are using HTTPS (or localhost) in a modern browser.',
    );
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
      video: false,
    });
  } catch (err) {
    // Fallback if a browser/hardware driver rejects one of the boolean constraints
    if (err instanceof DOMException && err.name === 'OverconstrainedError') {
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    }
    throw err;
  }
}

/**
 * Starts live microphone capture routed through a 65 Hz high-pass filter and
 * an AudioWorkletNode that forwards active frames straight to the analysis worker.
 * Must be called inside a direct user gesture (tap/click) for iOS Safari & Chrome.
 */
export async function startMicSession(options: MicSessionOptions): Promise<MicSession> {
  const frameSize = options.frameSize ?? 4096;
  const hopSize = options.hopSize ?? 2048;
  const noiseGateDb = options.noiseGateDb ?? -45;
  const highPassHz = options.highPassHz ?? 65;

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API is not supported in this browser.');
  }

  // Create and resume synchronously within user gesture before async getUserMedia where possible
  const audioContext = new AudioCtx({ latencyHint: 'interactive' });
  if (audioContext.state === 'suspended') {
    await audioContext.resume();
  }

  let stream: MediaStream;
  try {
    stream = await requestRawMicStream();
  } catch (err) {
    await audioContext.close().catch(() => {});
    throw err;
  }

  if (!audioContext.audioWorklet) {
    stream.getTracks().forEach((t) => t.stop());
    await audioContext.close().catch(() => {});
    throw new Error('AudioWorklet is not supported in this browser.');
  }

  const baseUrl = import.meta.env.BASE_URL ?? '/';
  await audioContext.audioWorklet.addModule(`${baseUrl}worklets/frame-collector-processor.js`);

  const source = audioContext.createMediaStreamSource(stream);
  const highPassFilter = audioContext.createBiquadFilter();
  highPassFilter.type = 'highpass';
  highPassFilter.frequency.value = highPassHz;
  highPassFilter.Q.value = 0.707;

  const workletNode = new AudioWorkletNode(audioContext, 'frame-collector-processor', {
    numberOfInputs: 1,
    numberOfOutputs: 0,
    channelCount: 1,
    processorOptions: {
      frameSize,
      hopSize,
      noiseGateDb,
    },
  });

  // Transfer worker MessagePort directly to the worklet for zero-UI-thread audio routing
  workletNode.port.postMessage(
    { type: 'attachWorkerPort', port: options.workerPort },
    [options.workerPort],
  );

  source.connect(highPassFilter);
  highPassFilter.connect(workletNode);

  // Best-effort Screen Wake Lock (unsupported on some desktop/Firefox/older Safari browsers)
  let wakeLock: WakeLockSentinel | null = null;
  let wakeLockActive = false;

  const acquireWakeLock = async () => {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLockActive = true;
      wakeLock.addEventListener('release', () => {
        wakeLockActive = false;
      });
    } catch {
      wakeLockActive = false;
    }
  };

  await acquireWakeLock();

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible' && !wakeLockActive) {
      void acquireWakeLock();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  return {
    sampleRate: audioContext.sampleRate,
    get wakeLockActive() {
      return wakeLockActive;
    },
    setNoiseGate(db: number) {
      workletNode.port.postMessage({ type: 'setNoiseGate', value: db });
    },
    async stop() {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (wakeLock) {
        await wakeLock.release().catch(() => {});
        wakeLock = null;
        wakeLockActive = false;
      }
      source.disconnect();
      highPassFilter.disconnect();
      workletNode.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      await audioContext.close().catch(() => {});
    },
  };
}

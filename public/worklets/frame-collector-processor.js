/**
 * Lightweight AudioWorkletProcessor for sliding frame accumulation + RMS silence gating.
 * Runs no WASM on the real-time audio render thread; transfers active frames directly
 * to the analysis Web Worker over an attached MessageChannel port.
 */
class FrameCollectorProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = options?.processorOptions || {};
    this.frameSize = opts.frameSize || 4096;
    this.hopSize = opts.hopSize || 2048;
    this.noiseGateDb = typeof opts.noiseGateDb === 'number' ? opts.noiseGateDb : -45;

    this.ring = new Float32Array(this.frameSize);
    this.writePos = 0;
    this.totalSamples = 0;
    this.samplesSinceHop = 0;
    this.lastSilencePostTime = 0;
    this.workerPort = null;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'setNoiseGate' && typeof msg.value === 'number') {
        this.noiseGateDb = msg.value;
      } else if (msg.type === 'attachWorkerPort' && msg.port) {
        this.workerPort = msg.port;
      }
    };
  }

  _extractOrderedFrame() {
    const out = new Float32Array(this.frameSize);
    const tailLen = this.frameSize - this.writePos;
    out.set(this.ring.subarray(this.writePos), 0);
    if (this.writePos > 0) {
      out.set(this.ring.subarray(0, this.writePos), tailLen);
    }
    return out;
  }

  _computeRmsDb(frame) {
    let sumSq = 0;
    for (let i = 0; i < frame.length; i++) {
      const s = frame[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / frame.length);
    return 20 * Math.log10(rms + 1e-12);
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;

    // Mix down to mono if multi-channel mic input is provided
    const channelCount = input.length;
    const ch0 = input[0];
    if (!ch0 || ch0.length === 0) return true;

    for (let i = 0; i < ch0.length; i++) {
      let sample = ch0[i];
      if (channelCount > 1) {
        for (let c = 1; c < channelCount; c++) {
          sample += input[c][i] || 0;
        }
        sample /= channelCount;
      }

      this.ring[this.writePos] = sample;
      this.writePos = (this.writePos + 1) % this.frameSize;
      this.totalSamples++;
      this.samplesSinceHop++;

      if (this.totalSamples >= this.frameSize && this.samplesSinceHop >= this.hopSize) {
        this.samplesSinceHop = 0;
        const frame = this._extractOrderedFrame();
        const rmsDb = this._computeRmsDb(frame);
        const target = this.workerPort || this.port;

        if (rmsDb < this.noiseGateDb) {
          // Throttle silence updates (~120ms) to minimize idle battery & wakeups
          if (currentTime - this.lastSilencePostTime >= 0.12) {
            this.lastSilencePostTime = currentTime;
            target.postMessage({
              type: 'silence',
              rmsDb,
              timestamp: currentTime,
            });
          }
        } else {
          target.postMessage(
            {
              type: 'frame',
              samples: frame,
              rmsDb,
              timestamp: currentTime,
            },
            [frame.buffer],
          );
        }
      }
    }

    return true;
  }
}

registerProcessor('frame-collector-processor', FrameCollectorProcessor);

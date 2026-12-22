import { Mp3Encoder } from '@breezystack/lamejs';
import type { ReverbMode } from '../types';

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

export function gainToDb(gain: number): number {
  if (gain <= 0.00001) return -60;
  return Math.max(-60, Math.min(12, 20 * Math.log10(gain)));
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Inline AudioWorkletProcessor implementing a smooth RMS soft-knee downward expander / noise gate.
 * Runs live on the audio rendering thread so sliders stay responsive and glitch-free.
 */
export const NOISE_GATE_WORKLET_CODE = `
class SaafNoiseGateProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'strength', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }
    ];
  }

  constructor() {
    super();
    this.env = 0;
    this.gain = 1;
    this.attackCoeff = Math.exp(-1 / (sampleRate * 0.006));
    this.releaseCoeff = Math.exp(-1 / (sampleRate * 0.085));
    this.gainAttackCoeff = Math.exp(-1 / (sampleRate * 0.004));
    this.gainReleaseCoeff = Math.exp(-1 / (sampleRate * 0.095));
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || input.length === 0 || !output || output.length === 0) return true;

    const strength = parameters.strength[0];
    const chCount = Math.min(input.length, output.length);
    const frameCount = output[0].length;

    if (strength <= 0.005) {
      for (let ch = 0; ch < chCount; ch++) {
        output[ch].set(input[ch]);
      }
      this.gain = 1;
      return true;
    }

    // Threshold scales from -52 dB (gentle) up to -26 dB (strong fan/AC cleanup)
    const thresholdDb = -52 + strength * 26;
    const threshold = Math.pow(10, thresholdDb / 20);
    // Max floor reduction scales up to -28 dB (natural, avoids harsh robotic cutoffs)
    const floorGain = Math.pow(10, (-6 - strength * 22) / 20);
    const kneeRatio = 0.55; // soft knee factor

    for (let i = 0; i < frameCount; i++) {
      let sumSq = 0;
      for (let ch = 0; ch < chCount; ch++) {
        const s = input[ch][i];
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / chCount);

      if (rms > this.env) {
        this.env = this.attackCoeff * this.env + (1 - this.attackCoeff) * rms;
      } else {
        this.env = this.releaseCoeff * this.env + (1 - this.releaseCoeff) * rms;
      }

      let targetGain = 1;
      const lowerKnee = threshold * kneeRatio;
      if (this.env < threshold) {
        if (this.env <= lowerKnee) {
          targetGain = floorGain;
        } else {
          const t = (this.env - lowerKnee) / (threshold - lowerKnee);
          // Smoothstep interpolation across knee
          const smooth = t * t * (3 - 2 * t);
          targetGain = floorGain + (1 - floorGain) * smooth;
        }
      }

      if (targetGain > this.gain) {
        this.gain = this.gainAttackCoeff * this.gain + (1 - this.gainAttackCoeff) * targetGain;
      } else {
        this.gain = this.gainReleaseCoeff * this.gain + (1 - this.gainReleaseCoeff) * targetGain;
      }

      for (let ch = 0; ch < chCount; ch++) {
        output[ch][i] = input[ch][i] * this.gain;
      }
    }

    return true;
  }
}

registerProcessor('saaf-noise-gate', SaafNoiseGateProcessor);
`;

/**
 * Applies the exact same soft-knee RMS noise gate curve offline on a cloned AudioBuffer.
 * Guarantees deterministic OfflineAudioContext export even when worklets aren't loaded.
 */
export function applyNoiseGateToBuffer(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  strengthPct: number,
): AudioBuffer {
  const strength = Math.max(0, Math.min(1, strengthPct / 100));
  if (strength <= 0.005) return source;

  const sampleRate = source.sampleRate;
  const chCount = source.numberOfChannels;
  const length = source.length;
  const out = ctx.createBuffer(chCount, length, sampleRate);

  const inData: Float32Array[] = [];
  const outData: Float32Array[] = [];
  for (let ch = 0; ch < chCount; ch++) {
    inData.push(source.getChannelData(ch));
    outData.push(out.getChannelData(ch));
  }

  const attackCoeff = Math.exp(-1 / (sampleRate * 0.006));
  const releaseCoeff = Math.exp(-1 / (sampleRate * 0.085));
  const gainAttackCoeff = Math.exp(-1 / (sampleRate * 0.004));
  const gainReleaseCoeff = Math.exp(-1 / (sampleRate * 0.095));

  const thresholdDb = -52 + strength * 26;
  const threshold = Math.pow(10, thresholdDb / 20);
  const floorGain = Math.pow(10, (-6 - strength * 22) / 20);
  const kneeRatio = 0.55;
  const lowerKnee = threshold * kneeRatio;

  let env = 0;
  let gain = 1;

  for (let i = 0; i < length; i++) {
    let sumSq = 0;
    for (let ch = 0; ch < chCount; ch++) {
      const s = inData[ch][i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / chCount);

    env = rms > env
      ? attackCoeff * env + (1 - attackCoeff) * rms
      : releaseCoeff * env + (1 - releaseCoeff) * rms;

    let targetGain = 1;
    if (env < threshold) {
      if (env <= lowerKnee) {
        targetGain = floorGain;
      } else {
        const t = (env - lowerKnee) / (threshold - lowerKnee);
        const smooth = t * t * (3 - 2 * t);
        targetGain = floorGain + (1 - floorGain) * smooth;
      }
    }

    gain = targetGain > gain
      ? gainAttackCoeff * gain + (1 - gainAttackCoeff) * targetGain
      : gainReleaseCoeff * gain + (1 - gainReleaseCoeff) * targetGain;

    for (let ch = 0; ch < chCount; ch++) {
      outData[ch][i] = inData[ch][i] * gain;
    }
  }

  return out;
}

/**
 * Generates a realistic stereo impulse response for Room, Hall, or Naat (warm dome/masjid reverb).
 */
export function createImpulseResponse(
  ctx: BaseAudioContext,
  mode: ReverbMode,
  decaySeconds: number,
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const safeDecay = Math.max(0.25, Math.min(5.0, decaySeconds));
  const length = Math.max(1, Math.floor(sampleRate * safeDecay));
  const ir = ctx.createBuffer(2, length, sampleRate);

  const preDelayMs = mode === 'naat' ? 28 : mode === 'hall' ? 20 : 7;
  const preDelaySamples = Math.floor((preDelayMs / 1000) * sampleRate);

  // Damping keeps high frequencies warm so Urdu speech consonants stay clear
  const damp = mode === 'naat' ? 0.52 : mode === 'hall' ? 0.42 : 0.34;
  const exponent = mode === 'room' ? 3.2 : mode === 'hall' ? 2.5 : 2.15;

  // Seeded pseudo-random so IR character stays repeatable & predictable
  let seed = mode === 'naat' ? 7919 : mode === 'hall' ? 4099 : 2027;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 1073741823.5 - 1;
  };

  for (let ch = 0; ch < 2; ch++) {
    const channelData = ir.getChannelData(ch);
    let lp = 0;
    const earlySpread = ch === 0 ? 1 : 1.18;

    // Early reflections
    const earlyTaps = mode === 'room'
      ? [
          { ms: 9, amp: 0.45 },
          { ms: 16, amp: 0.32 },
          { ms: 24, amp: 0.22 },
          { ms: 38, amp: 0.14 },
        ]
      : mode === 'hall'
      ? [
          { ms: 22, amp: 0.42 },
          { ms: 39, amp: 0.34 },
          { ms: 61, amp: 0.25 },
          { ms: 88, amp: 0.18 },
        ]
      : [
          { ms: 31, amp: 0.48 },
          { ms: 58, amp: 0.38 },
          { ms: 92, amp: 0.28 },
          { ms: 134, amp: 0.21 },
          { ms: 185, amp: 0.14 },
        ];

    for (const tap of earlyTaps) {
      const idx = Math.floor((tap.ms * earlySpread * sampleRate) / 1000);
      if (idx >= 0 && idx < length) {
        channelData[idx] += tap.amp * (ch === 0 ? 1 : -0.92);
      }
    }

    for (let i = preDelaySamples; i < length; i++) {
      const t = (i - preDelaySamples) / Math.max(1, length - preDelaySamples);
      // Gentle build-up envelope on Naat/Hall prevents metallic smack
      const attackEnv = mode === 'room' ? 1 : Math.min(1, (i - preDelaySamples) / (sampleRate * 0.035));
      const decayEnv = Math.pow(1 - t, exponent) * attackEnv;
      const white = rand();
      // Progressive low-pass damping increases over the tail
      const dynamicDamp = Math.min(0.88, damp + t * 0.38);
      lp = lp * dynamicDamp + white * (1 - dynamicDamp);
      channelData[i] += lp * decayEnv * (mode === 'naat' ? 0.55 : 0.48);
    }

    // Peak normalize channel gently
    let maxVal = 0.0001;
    for (let i = 0; i < length; i++) {
      const a = Math.abs(channelData[i]);
      if (a > maxVal) maxVal = a;
    }
    const norm = 0.72 / maxVal;
    for (let i = 0; i < length; i++) {
      channelData[i] *= norm;
    }
  }

  return ir;
}

/**
 * Generates an ~8.5s synthetic Urdu-cadence voice demo with resonant formants,
 * sibilant "s/sh" bursts (to test the de-esser), breath pauses, and background fan/AC noise.
 */
export function generateSampleVoiceBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const duration = 8.4;
  const length = Math.floor(sampleRate * duration);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  // Melodic Urdu-style phrase contour: (startSec, endSec, f0Start, f0End, vowelType, hasSibilant)
  const syllables: Array<[number, number, number, number, number, boolean]> = [
    // Phrase 1: "Assalam-o-Alaikum, yeh Saaf Awaz demo hai"
    [0.55, 0.78, 148, 165, 0, true],
    [0.80, 1.04, 168, 152, 0, false],
    [1.06, 1.24, 154, 174, 1, false],
    [1.26, 1.56, 172, 138, 2, false],
    [1.82, 2.02, 142, 158, 1, true],
    [2.04, 2.34, 162, 150, 0, false],
    [2.37, 2.66, 152, 166, 0, false],
    [2.68, 2.94, 160, 134, 1, true],
    // Pause for fan noise demonstration (2.94s - 3.65s)
    // Phrase 2: "Pankhay ka shor kam karein, saaf suthri awaz sunein"
    [3.65, 3.88, 150, 170, 0, false],
    [3.90, 4.18, 168, 156, 1, true],
    [4.20, 4.52, 158, 176, 2, false],
    [4.55, 4.82, 170, 142, 0, false],
    [5.08, 5.34, 146, 162, 0, true],
    [5.36, 5.64, 164, 152, 1, true],
    [5.66, 5.96, 155, 168, 2, false],
    [5.99, 6.28, 162, 132, 0, true],
    // Short contemplative melodic phrase for Naat / Reverb testing
    [6.65, 7.12, 156, 184, 0, false],
    [7.15, 7.62, 180, 166, 2, false],
    [7.65, 8.05, 162, 138, 1, false],
  ];

  // Formant frequencies [F1, F2, F3] for natural vowel diversity
  const vowelFormants = [
    [680, 1180, 2550], // "aa"
    [480, 1820, 2620], // "ee / eh"
    [420, 920, 2400],  // "oo / o"
  ];

  // Simple resonator state for 3 formants
  let y1a = 0, y2a = 0;
  let y1b = 0, y2b = 0;
  let y1c = 0, y2c = 0;

  const makeCoeffs = (freq: number, bw: number) => {
    const r = Math.exp((-Math.PI * bw) / sampleRate);
    const cos = Math.cos((2 * Math.PI * freq) / sampleRate);
    return { a1: -2 * r * cos, a2: r * r, b0: 1 - r };
  };

  let phase = 0;
  let noiseSeed = 1337;
  const rand = () => {
    noiseSeed = (noiseSeed * 16807) % 2147483647;
    return (noiseSeed - 1) / 1073741823.5 - 1;
  };

  let fanLp1 = 0;
  let fanLp2 = 0;
  let sibLp = 0;
  let sibHpPrev = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;

    // 1. Audible fan / AC background noise (50Hz/100Hz hum + broadband airflow hiss)
    const rawNoise = rand();
    fanLp1 = fanLp1 * 0.86 + rawNoise * 0.14;
    fanLp2 = fanLp2 * 0.96 + fanLp1 * 0.04;
    const acHum =
      Math.sin(2 * Math.PI * 52 * t) * 0.036 +
      Math.sin(2 * Math.PI * 104 * t) * 0.018 +
      Math.sin(2 * Math.PI * 156 * t) * 0.008;
    const fanAir = rawNoise * 0.026 + fanLp1 * 0.042 + fanLp2 * 0.055;
    let sample = acHum + fanAir;

    // 2. Find active syllable
    for (let s = 0; s < syllables.length; s++) {
      const [start, end, f0Start, f0End, vowelIdx, hasSib] = syllables[s];
      if (t >= start && t <= end) {
        const u = (t - start) / (end - start);
        // Smooth syllable amplitude envelope
        const attack = Math.min(1, u / 0.14);
        const release = Math.min(1, (1 - u) / 0.22);
        const env = Math.sin(attack * Math.PI * 0.5) * Math.sin(release * Math.PI * 0.5);

        const vibrato = Math.sin(2 * Math.PI * 5.2 * t) * (end - start > 0.35 ? 2.8 : 0.8);
        const f0 = f0Start + (f0End - f0Start) * u + vibrato;

        phase += f0 / sampleRate;
        if (phase >= 1) phase -= 1;

        // Glottal-like pulse wave (rich warm harmonics)
        const glottal =
          Math.sin(2 * Math.PI * phase) * 0.5 +
          Math.sin(4 * Math.PI * phase) * 0.32 +
          Math.sin(6 * Math.PI * phase) * 0.2 +
          Math.sin(8 * Math.PI * phase) * 0.12 +
          (phase < 0.12 ? -0.35 : 0.08);

        const [f1, f2, f3] = vowelFormants[vowelIdx];
        const c1 = makeCoeffs(f1, 95);
        const c2 = makeCoeffs(f2, 130);
        const c3 = makeCoeffs(f3, 180);

        const r1 = c1.b0 * glottal - c1.a1 * y1a - c1.a2 * y2a;
        y2a = y1a;
        y1a = r1;

        const r2 = c2.b0 * glottal - c2.a1 * y1b - c2.a2 * y2b;
        y2b = y1b;
        y1b = r2;

        const r3 = c3.b0 * glottal - c3.a1 * y1c - c3.a2 * y2c;
        y2c = y1c;
        y1c = r3;

        const voiced = (r1 * 0.55 + r2 * 0.32 + r3 * 0.18) * 1.45;
        sample += voiced * env;

        // Crisp sibilant burst at start/end of marked syllables to showcase De-Esser
        if (hasSib && (u < 0.18 || u > 0.82)) {
          const sibEnv = u < 0.18 ? Math.sin((u / 0.18) * Math.PI) : Math.sin(((u - 0.82) / 0.18) * Math.PI);
          const n = rand();
          const hp = n - sibHpPrev;
          sibHpPrev = n;
          sibLp = sibLp * 0.32 + hp * 0.68;
          sample += sibLp * sibEnv * 0.24;
        }
        break;
      }
    }

    // Soft clamp
    data[i] = Math.max(-0.92, Math.min(0.92, sample));
  }

  return buffer;
}

/**
 * Simple K-weighted loudness estimator (ITU-R BS.1770 approximation).
 * Uses high-shelf + high-pass biquad filters and absolute/relative gating.
 */
export function computeApproximateLUFS(buffer: AudioBuffer): number {
  const sr = buffer.sampleRate;
  const chCount = buffer.numberOfChannels;
  const length = buffer.length;
  if (length === 0) return -60;

  // Stage 1: High-shelf (+4 dB around 1681 Hz) approximation coefficients (48kHz tuned, scaled smoothly)
  const shelfGain = Math.pow(10, 4 / 20);
  const f1 = 1681;
  const w1 = (2 * Math.PI * f1) / sr;
  const A1 = Math.sqrt(shelfGain);
  const alpha1 = (Math.sin(w1) / 2) * Math.sqrt((A1 + 1 / A1) * (1 / 0.707 - 1) + 2);
  const cos1 = Math.cos(w1);
  const b0s = A1 * ((A1 + 1) + (A1 - 1) * cos1 + 2 * Math.sqrt(A1) * alpha1);
  const b1s = -2 * A1 * ((A1 - 1) + (A1 + 1) * cos1);
  const b2s = A1 * ((A1 + 1) + (A1 - 1) * cos1 - 2 * Math.sqrt(A1) * alpha1);
  const a0s = (A1 + 1) - (A1 - 1) * cos1 + 2 * Math.sqrt(A1) * alpha1;
  const a1s = 2 * ((A1 - 1) - (A1 + 1) * cos1);
  const a2s = (A1 + 1) - (A1 - 1) * cos1 - 2 * Math.sqrt(A1) * alpha1;

  // Stage 2: High-pass (38 Hz)
  const w2 = (2 * Math.PI * 38) / sr;
  const alpha2 = Math.sin(w2) / (2 * 0.5);
  const cos2 = Math.cos(w2);
  const b0h = (1 + cos2) / 2;
  const b1h = -(1 + cos2);
  const b2h = (1 + cos2) / 2;
  const a0h = 1 + alpha2;
  const a1h = -2 * cos2;
  const a2h = 1 - alpha2;

  const blockSize = Math.max(1, Math.floor(sr * 0.4));
  const stepSize = Math.max(1, Math.floor(sr * 0.1));
  const blockPowers: number[] = [];

  // Process weighted mono power sum
  const weightedSq = new Float32Array(length);
  for (let ch = 0; ch < chCount; ch++) {
    const x = buffer.getChannelData(ch);
    let sx1 = 0, sx2 = 0, sy1 = 0, sy2 = 0;
    let hx1 = 0, hx2 = 0, hy1 = 0, hy2 = 0;
    for (let i = 0; i < length; i++) {
      const sample = x[i];
      const sOut = (b0s * sample + b1s * sx1 + b2s * sx2 - a1s * sy1 - a2s * sy2) / a0s;
      sx2 = sx1; sx1 = sample; sy2 = sy1; sy1 = sOut;
      const hOut = (b0h * sOut + b1h * hx1 + b2h * hx2 - a1h * hy1 - a2h * hy2) / a0h;
      hx2 = hx1; hx1 = sOut; hy2 = hy1; hy1 = hOut;
      weightedSq[i] += hOut * hOut;
    }
  }

  for (let start = 0; start + blockSize <= length; start += stepSize) {
    let sum = 0;
    for (let i = start; i < start + blockSize; i++) {
      sum += weightedSq[i];
    }
    const mean = sum / blockSize;
    if (mean > 0) {
      const loudness = -0.691 + 10 * Math.log10(mean);
      if (loudness > -70) {
        blockPowers.push(mean);
      }
    }
  }

  if (blockPowers.length === 0) {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += weightedSq[i];
    const mean = sum / Math.max(1, length);
    return mean > 0 ? Math.max(-60, -0.691 + 10 * Math.log10(mean)) : -60;
  }

  const avgAbs = blockPowers.reduce((a, b) => a + b, 0) / blockPowers.length;
  const relThreshold = avgAbs * Math.pow(10, -10 / 10);
  const gated = blockPowers.filter((p) => p >= relThreshold);
  const finalMean = (gated.length > 0 ? gated : blockPowers).reduce((a, b) => a + b, 0) /
    (gated.length > 0 ? gated.length : blockPowers.length);

  return Math.max(-60, -0.691 + 10 * Math.log10(finalMean));
}

/**
 * Normalizes buffer loudness toward target LUFS (-14 or -16) and applies a -1 dB true-peak style soft limiter.
 */
export function normalizeBufferToLUFS(
  buffer: AudioBuffer,
  targetLufs: number,
  ceilingDb = -1.0,
): AudioBuffer {
  const currentLufs = computeApproximateLUFS(buffer);
  const diffDb = currentLufs > -55 ? targetLufs - currentLufs : 0;
  // Clamp boost/cut safely so silence never gets artificially amplified
  const safeDb = Math.max(-18, Math.min(18, diffDb));
  const makeupGain = dbToGain(safeDb);
  const ceiling = dbToGain(ceilingDb);
  const kneeStart = ceiling * 0.86;

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      let s = data[i] * makeupGain;
      const abs = Math.abs(s);
      if (abs > kneeStart) {
        const sign = s < 0 ? -1 : 1;
        const over = abs - kneeStart;
        const headroom = ceiling - kneeStart;
        // Soft tanh compression curve smoothly approaches -1 dB ceiling
        s = sign * (kneeStart + headroom * Math.tanh(over / headroom));
      }
      data[i] = Math.max(-ceiling, Math.min(ceiling, s));
    }
  }

  return buffer;
}

/**
 * Encodes an AudioBuffer into a 16-bit PCM WAV Blob.
 */
export function encodeWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function floatToInt16(floatData: Float32Array): Int16Array {
  const out = new Int16Array(floatData.length);
  for (let i = 0; i < floatData.length; i++) {
    const s = Math.max(-1, Math.min(1, floatData[i]));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

/**
 * Encodes an AudioBuffer into an MP3 Blob using @breezystack/lamejs in non-blocking chunks.
 */
export async function encodeMp3(
  buffer: AudioBuffer,
  onProgress?: (pct: number) => void,
): Promise<Blob> {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const kbps = numChannels === 1 ? 128 : 192;
  const encoder = new Mp3Encoder(numChannels, sampleRate, kbps);

  const left = floatToInt16(buffer.getChannelData(0));
  const right = numChannels > 1 ? floatToInt16(buffer.getChannelData(1)) : undefined;

  const chunks: ArrayBuffer[] = [];
  const blockSize = 1152;
  const total = left.length;
  const yieldInterval = 1152 * 96; // Yield every ~2.5s of audio so UI stays responsive and encode finishes fast

  for (let i = 0; i < total; i += blockSize) {
    const lChunk = left.subarray(i, Math.min(total, i + blockSize));
    const rChunk = right ? right.subarray(i, Math.min(total, i + blockSize)) : undefined;
    const encoded = rChunk ? encoder.encodeBuffer(lChunk, rChunk) : encoder.encodeBuffer(lChunk);
    if (encoded.length > 0) {
      chunks.push(new Uint8Array(encoded).buffer);
    }

    if (i % yieldInterval === 0) {
      onProgress?.(Math.min(96, Math.round((i / total) * 96)));
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const tail = encoder.flush();
  if (tail.length > 0) {
    chunks.push(new Uint8Array(tail).buffer);
  }

  onProgress?.(100);
  return new Blob(chunks, { type: 'audio/mpeg' });
}

/**
 * Extracts normalized waveform peak data for fast crisp canvas rendering.
 */
export function extractWaveformPeaks(buffer: AudioBuffer, bars = 180): Float32Array {
  const peaks = new Float32Array(bars);
  const chCount = buffer.numberOfChannels;
  const length = buffer.length;
  const step = Math.max(1, Math.floor(length / bars));

  let maxPeak = 0.0001;
  for (let i = 0; i < bars; i++) {
    const start = i * step;
    const end = Math.min(length, start + step);
    let localMax = 0;
    // Stride slightly on very long files to stay instant
    const stride = Math.max(1, Math.floor((end - start) / 128));
    for (let j = start; j < end; j += stride) {
      let sum = 0;
      for (let ch = 0; ch < chCount; ch++) {
        sum += Math.abs(buffer.getChannelData(ch)[j]);
      }
      const avg = sum / chCount;
      if (avg > localMax) localMax = avg;
    }
    peaks[i] = localMax;
    if (localMax > maxPeak) maxPeak = localMax;
  }

  for (let i = 0; i < bars; i++) {
    peaks[i] = Math.min(1, peaks[i] / maxPeak);
  }
  return peaks;
}

/**
 * Detects quiet/silent regions inside [trimStart, trimEnd] for visual highlight and removal.
 */
export function detectSilenceRegions(
  buffer: AudioBuffer,
  trimStart: number,
  trimEnd: number,
  sensitivityPct: number,
): Array<{ start: number; end: number }> {
  const duration = buffer.duration;
  const startSec = Math.max(0, Math.min(duration, trimStart));
  const endSec = trimEnd > startSec + 0.05 ? Math.min(duration, trimEnd) : duration;
  if (endSec - startSec < 0.5) return [];

  const sr = buffer.sampleRate;
  const chCount = buffer.numberOfChannels;
  const winSize = Math.max(1, Math.floor(sr * 0.04)); // 40ms window
  const startSample = Math.floor(startSec * sr);
  const endSample = Math.min(buffer.length, Math.floor(endSec * sr));

  // Sensitivity 0 -> -50 dB (very conservative), 100 -> -26 dB (aggressive)
  const sens = Math.max(0, Math.min(1, sensitivityPct / 100));
  const threshold = Math.pow(10, (-50 + sens * 24) / 20);
  const minSilenceSec = 0.36;

  const chData: Float32Array[] = [];
  for (let ch = 0; ch < chCount; ch++) {
    chData.push(buffer.getChannelData(ch));
  }

  const regions: Array<{ start: number; end: number }> = [];
  let inSilence = false;
  let silenceStartSample = startSample;

  for (let i = startSample; i < endSample; i += winSize) {
    const winEnd = Math.min(endSample, i + winSize);
    let sumSq = 0;
    const stride = Math.max(1, Math.floor((winEnd - i) / 64));
    let count = 0;
    for (let j = i; j < winEnd; j += stride) {
      let s = 0;
      for (let ch = 0; ch < chCount; ch++) s += chData[ch][j];
      s /= chCount;
      sumSq += s * s;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;

    if (rms < threshold) {
      if (!inSilence) {
        inSilence = true;
        silenceStartSample = i;
      }
    } else if (inSilence) {
      const sSec = silenceStartSample / sr;
      const eSec = i / sr;
      if (eSec - sSec >= minSilenceSec) {
        regions.push({ start: sSec, end: eSec });
      }
      inSilence = false;
    }
  }

  if (inSilence) {
    const sSec = silenceStartSample / sr;
    const eSec = endSample / sr;
    if (eSec - sSec >= minSilenceSec) {
      regions.push({ start: sSec, end: eSec });
    }
  }

  return regions;
}

/**
 * Computes resulting duration after Trim + optional Silence Removal + Speed.
 */
export function computeEditedDuration(
  duration: number,
  trimStart: number,
  trimEnd: number,
  silenceRemove: boolean,
  silenceRegions: Array<{ start: number; end: number }>,
  speed: number,
): { rawEdited: number; removedSilence: number; finalDuration: number } {
  const safeStart = Math.max(0, Math.min(duration, trimStart));
  const safeEnd = trimEnd > safeStart + 0.05 ? Math.min(duration, trimEnd) : duration;
  const trimmed = Math.max(0.05, safeEnd - safeStart);
  const keepPause = 0.12;
  let removedSilence = 0;

  if (silenceRemove && silenceRegions.length > 0) {
    for (const r of silenceRegions) {
      const s = Math.max(safeStart, r.start);
      const e = Math.min(safeEnd, r.end);
      if (e - s > keepPause) {
        removedSilence += e - s - keepPause;
      }
    }
  }

  const rawEdited = Math.max(0.1, trimmed - removedSilence);
  const safeSpeed = Math.max(0.8, Math.min(1.5, speed || 1));
  return {
    rawEdited,
    removedSilence,
    finalDuration: rawEdited / safeSpeed,
  };
}

/**
 * Builds a trimmed and silence-shortened AudioBuffer with smooth crossfades (zero clicks).
 */
export function applyTrimAndSilenceRemoval(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  trimStart: number,
  trimEnd: number,
  silenceRemove: boolean,
  sensitivityPct: number,
): AudioBuffer {
  const sr = source.sampleRate;
  const chCount = source.numberOfChannels;
  const startSample = Math.max(0, Math.min(source.length - 1, Math.floor(trimStart * sr)));
  const endSample =
    trimEnd > trimStart + 0.05
      ? Math.max(startSample + 1, Math.min(source.length, Math.floor(trimEnd * sr)))
      : source.length;

  const isTrimmed = startSample > 0 || endSample < source.length;
  if (!silenceRemove && !isTrimmed) return source;

  const keepRanges: Array<[number, number]> = [];
  if (silenceRemove) {
    const regions = detectSilenceRegions(source, trimStart, trimEnd, sensitivityPct);
    const keepPauseSamples = Math.floor(sr * 0.06); // 60ms on each side = 120ms natural pause
    let cursor = startSample;
    for (const r of regions) {
      const rStart = Math.max(startSample, Math.floor(r.start * sr));
      const rEnd = Math.min(endSample, Math.floor(r.end * sr));
      if (rEnd - rStart <= keepPauseSamples * 2) continue;
      if (rStart + keepPauseSamples > cursor) {
        keepRanges.push([cursor, Math.min(endSample, rStart + keepPauseSamples)]);
      }
      cursor = Math.max(cursor, rEnd - keepPauseSamples);
    }
    if (cursor < endSample) {
      keepRanges.push([cursor, endSample]);
    }
  } else {
    keepRanges.push([startSample, endSample]);
  }

  if (keepRanges.length === 0) {
    keepRanges.push([startSample, endSample]);
  }

  const totalLength = keepRanges.reduce((sum, [s, e]) => sum + Math.max(0, e - s), 0);
  if (totalLength <= 0) return source;

  const out = ctx.createBuffer(chCount, totalLength, sr);
  const fadeSamples = Math.floor(sr * 0.01); // 10ms fade prevents clicks

  for (let ch = 0; ch < chCount; ch++) {
    const srcData = source.getChannelData(ch);
    const dstData = out.getChannelData(ch);
    let writePos = 0;

    for (let rIdx = 0; rIdx < keepRanges.length; rIdx++) {
      const [s, e] = keepRanges[rIdx];
      const len = e - s;
      if (len <= 0) continue;
      const actualFade = Math.min(fadeSamples, Math.floor(len / 4));
      for (let i = 0; i < len; i++) {
        let sample = srcData[s + i];
        if (rIdx > 0 && i < actualFade) {
          sample *= i / actualFade;
        } else if (rIdx < keepRanges.length - 1 && i >= len - actualFade) {
          sample *= (len - i) / actualFade;
        }
        dstData[writePos + i] = sample;
      }
      writePos += len;
    }
  }

  return out;
}

/**
 * Deterministic de-reverb tail suppressor (fast downward expander focusing on echo decay tails).
 */
export function applyDeReverbToBuffer(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  strengthPct: number,
): AudioBuffer {
  const strength = Math.max(0, Math.min(1, strengthPct / 100));
  if (strength <= 0.01) return source;

  const sr = source.sampleRate;
  const chCount = source.numberOfChannels;
  const length = source.length;
  const out = ctx.createBuffer(chCount, length, sr);

  const fastAtk = Math.exp(-1 / (sr * 0.005));
  const fastRel = Math.exp(-1 / (sr * 0.045));
  const slowAtk = Math.exp(-1 / (sr * 0.025));
  const slowRel = Math.exp(-1 / (sr * 0.28));
  const gainSmooth = Math.exp(-1 / (sr * 0.018));

  const minFloor = Math.pow(10, (-4 - strength * 14) / 20);
  const inData: Float32Array[] = [];
  const outData: Float32Array[] = [];
  for (let ch = 0; ch < chCount; ch++) {
    inData.push(source.getChannelData(ch));
    outData.push(out.getChannelData(ch));
  }

  let fastEnv = 0;
  let slowEnv = 0;
  let gain = 1;

  for (let i = 0; i < length; i++) {
    let sumSq = 0;
    for (let ch = 0; ch < chCount; ch++) {
      const s = inData[ch][i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / chCount);

    fastEnv = rms > fastEnv ? fastAtk * fastEnv + (1 - fastAtk) * rms : fastRel * fastEnv + (1 - fastRel) * rms;
    slowEnv = rms > slowEnv ? slowAtk * slowEnv + (1 - slowAtk) * rms : slowRel * slowEnv + (1 - slowRel) * rms;

    // When fast direct energy drops well below the trailing slow room envelope, attenuate the tail
    let targetGain = 1;
    if (slowEnv > 0.003 && fastEnv < slowEnv * 0.92) {
      const ratio = fastEnv / Math.max(0.0001, slowEnv);
      const shaped = Math.pow(Math.max(0, Math.min(1, ratio)), 1 + strength * 2.2);
      targetGain = minFloor + (1 - minFloor) * shaped;
    }

    gain = gainSmooth * gain + (1 - gainSmooth) * targetGain;

    for (let ch = 0; ch < chCount; ch++) {
      outData[ch][i] = inData[ch][i] * gain;
    }
  }

  return out;
}

/**
 * Pure-JS WSOLA-lite time-stretch: changes tempo/speed (0.8x–1.5x) while keeping vocal pitch natural.
 */
export function timeStretchBuffer(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  speed: number,
): AudioBuffer {
  const safeSpeed = Math.max(0.5, Math.min(2.0, speed));
  if (Math.abs(safeSpeed - 1.0) < 0.015) return source;

  const sr = source.sampleRate;
  const chCount = source.numberOfChannels;
  const inLen = source.length;
  const outLen = Math.max(1, Math.floor(inLen / safeSpeed));
  const out = ctx.createBuffer(chCount, outLen, sr);

  const winSize = Math.floor(sr * 0.044); // 44ms Hann grain
  const hopOut = Math.floor(winSize * 0.5);
  const searchRadius = Math.floor(sr * 0.009); // ±9ms correlation alignment

  const hann = new Float32Array(winSize);
  for (let i = 0; i < winSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (winSize - 1)));
  }

  const normArr = new Float32Array(outLen);
  const inChannels: Float32Array[] = [];
  const outChannels: Float32Array[] = [];
  for (let ch = 0; ch < chCount; ch++) {
    inChannels.push(source.getChannelData(ch));
    outChannels.push(out.getChannelData(ch));
  }

  let outPos = 0;
  let lastOffset = 0;
  const refIn = inChannels[0];
  const refOut = outChannels[0];

  while (outPos < outLen) {
    const expectedIn = Math.floor(outPos * safeSpeed);
    let bestIn = Math.max(0, Math.min(inLen - 1, expectedIn));

    // Align grain phase against already-written overlap region to avoid robotic doubling
    if (outPos > 0 && expectedIn > searchRadius && expectedIn + winSize + searchRadius < inLen) {
      let bestCorr = -Infinity;
      const step = 4; // stride for fast correlation
      const overlapLen = Math.min(hopOut, outLen - outPos);
      for (let d = -searchRadius; d <= searchRadius; d += step) {
        const cand = expectedIn + d;
        if (cand < 0 || cand + overlapLen >= inLen) continue;
        let corr = 0;
        for (let k = 0; k < overlapLen; k += 4) {
          corr += refOut[outPos + k] * refIn[cand + k];
        }
        if (corr > bestCorr) {
          bestCorr = corr;
          bestIn = cand;
        }
      }
      lastOffset = bestIn;
    } else if (lastOffset > 0 && expectedIn < inLen) {
      bestIn = expectedIn;
    }

    const grainLen = Math.min(winSize, outLen - outPos, inLen - bestIn);
    if (grainLen <= 0) break;

    for (let i = 0; i < grainLen; i++) {
      const w = hann[i];
      normArr[outPos + i] += w;
      for (let ch = 0; ch < chCount; ch++) {
        outChannels[ch][outPos + i] += inChannels[ch][bestIn + i] * w;
      }
    }

    outPos += hopOut;
  }

  for (let i = 0; i < outLen; i++) {
    const n = normArr[i];
    if (n > 0.001) {
      const inv = 1 / n;
      for (let ch = 0; ch < chCount; ch++) {
        outChannels[ch][i] *= inv;
      }
    }
  }

  return out;
}

/**
 * Resamples buffer for pitch shift (-6 to +6 semitones), paired with time-stretch to preserve duration.
 */
export function applyPitchAndSpeed(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  speed: number,
  pitchSemitones: number,
): AudioBuffer {
  const safeSpeed = Math.max(0.8, Math.min(1.5, speed));
  const safePitch = Math.max(-6, Math.min(6, pitchSemitones));

  if (Math.abs(safeSpeed - 1.0) < 0.015 && Math.abs(safePitch) < 0.05) {
    return source;
  }

  if (Math.abs(safePitch) < 0.05) {
    return timeStretchBuffer(ctx, source, safeSpeed);
  }

  // First resample by pitch ratio (shifts pitch + temporarily changes duration)
  const pitchRatio = Math.pow(2, safePitch / 12);
  const resampledLen = Math.max(1, Math.floor(source.length / pitchRatio));
  const sr = source.sampleRate;
  const chCount = source.numberOfChannels;
  const pitched = ctx.createBuffer(chCount, resampledLen, sr);

  for (let ch = 0; ch < chCount; ch++) {
    const src = source.getChannelData(ch);
    const dst = pitched.getChannelData(ch);
    for (let i = 0; i < resampledLen; i++) {
      const pos = i * pitchRatio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = src[Math.min(source.length - 1, idx)];
      const s1 = src[Math.min(source.length - 1, idx + 1)];
      dst[i] = s0 + (s1 - s0) * frac;
    }
  }

  // Compensate duration so final tempo equals `safeSpeed` while keeping shifted pitch
  const compensateStretch = safeSpeed / pitchRatio;
  return timeStretchBuffer(ctx, pitched, compensateStretch);
}

/**
 * Mixes a looped background music track beneath the processed voice with smooth RMS auto-ducking.
 */
export function mixBackgroundMusicWithDucking(
  ctx: BaseAudioContext,
  voiceBuffer: AudioBuffer,
  musicBuffer: AudioBuffer,
  musicVolumePct: number,
  duckingEnabled: boolean,
  duckAmountPct: number,
): AudioBuffer {
  const vol = Math.max(0, Math.min(1, musicVolumePct / 100));
  if (vol <= 0.005 || musicBuffer.length === 0) return voiceBuffer;

  const sr = voiceBuffer.sampleRate;
  const outChannels = Math.max(voiceBuffer.numberOfChannels, 2);
  const length = voiceBuffer.length;
  const out = ctx.createBuffer(outChannels, length, sr);

  const duckFactor = duckingEnabled ? 1 - Math.max(0, Math.min(0.92, (duckAmountPct / 100) * 0.9)) : 1;
  const atkCoeff = Math.exp(-1 / (sr * 0.02));
  const relCoeff = Math.exp(-1 / (sr * 0.28));
  const fadeOutSamples = Math.min(Math.floor(sr * 1.2), Math.floor(length * 0.25));

  const voiceMono = voiceBuffer.getChannelData(0);
  const mLen = musicBuffer.length;
  const mRatio = musicBuffer.sampleRate / sr;

  let env = 0;
  let duckGain = 1;

  for (let ch = 0; ch < outChannels; ch++) {
    const vData = voiceBuffer.getChannelData(Math.min(ch, voiceBuffer.numberOfChannels - 1));
    out.getChannelData(ch).set(vData);
  }

  const outData: Float32Array[] = [];
  for (let ch = 0; ch < outChannels; ch++) {
    outData.push(out.getChannelData(ch));
  }

  for (let i = 0; i < length; i++) {
    const absV = Math.abs(voiceMono[i]);
    env = absV > env ? atkCoeff * env + (1 - atkCoeff) * absV : relCoeff * env + (1 - relCoeff) * absV;

    let targetDuck = 1;
    if (duckingEnabled && env > 0.025) {
      const voicePresence = Math.min(1, (env - 0.025) / 0.12);
      targetDuck = 1 - voicePresence * (1 - duckFactor);
    }
    duckGain = duckGain * 0.996 + targetDuck * 0.004;

    const endFade = i >= length - fadeOutSamples ? (length - i) / Math.max(1, fadeOutSamples) : 1;
    const finalMusicGain = vol * duckGain * endFade;

    const mIdx = Math.floor((i * mRatio) % mLen);
    for (let ch = 0; ch < outChannels; ch++) {
      const mSample = musicBuffer.getChannelData(Math.min(ch, musicBuffer.numberOfChannels - 1))[mIdx];
      outData[ch][i] += mSample * finalMusicGain;
    }
  }

  return out;
}

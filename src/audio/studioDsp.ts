import type { FillerWordRegion, NoiseStats, SilenceRegion } from '../types';
import { computeApproximateLUFS, dbToGain } from './dsp';

const FILLER_REGEX = /\b(um+|uh+|uhm+|erm+|er+|ah+|hmm+|umm+)\b/gi;

/**
 * In-place radix-2 Cooley-Tukey FFT.
 * `real` and `imag` must have length equal to a power of 2.
 */
function fft(real: Float32Array, imag: Float32Array, inverse = false): void {
  const n = real.length;
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const angle = (inverse ? 2 : -2) * (Math.PI / size);
    const wStepR = Math.cos(angle);
    const wStepI = Math.sin(angle);
    for (let start = 0; start < n; start += size) {
      let wr = 1;
      let wi = 0;
      for (let k = 0; k < half; k++) {
        const even = start + k;
        const odd = even + half;
        const tr = wr * real[odd] - wi * imag[odd];
        const ti = wr * imag[odd] + wi * real[odd];
        real[odd] = real[even] - tr;
        imag[odd] = imag[even] - ti;
        real[even] += tr;
        imag[even] += ti;
        const nextWr = wr * wStepR - wi * wStepI;
        wi = wr * wStepI + wi * wStepR;
        wr = nextWr;
      }
    }
  }

  if (inverse) {
    const inv = 1 / n;
    for (let i = 0; i < n; i++) {
      real[i] *= inv;
      imag[i] *= inv;
    }
  }
}

function makeHannWindow(size: number): Float32Array {
  const w = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  return w;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1))));
  return sorted[idx];
}

/**
 * Removes DC offset and applies a clean 2-pole Butterworth high-pass filter.
 */
function applyDcAndHighPassInPlace(data: Float32Array, sr: number, cutoffHz: number): void {
  const len = data.length;
  if (len === 0) return;

  // Remove mean DC offset
  let sum = 0;
  for (let i = 0; i < len; i++) sum += data[i];
  const mean = sum / len;
  for (let i = 0; i < len; i++) data[i] -= mean;

  if (cutoffHz <= 15) return;

  const w0 = (2 * Math.PI * cutoffHz) / sr;
  const cosw0 = Math.cos(w0);
  const alpha = Math.sin(w0) / Math.SQRT2;
  const b0 = (1 + cosw0) / 2;
  const b1 = -(1 + cosw0);
  const b2 = (1 + cosw0) / 2;
  const a0 = 1 + alpha;
  const a1 = -2 * cosw0;
  const a2 = 1 - alpha;

  const nb0 = b0 / a0;
  const nb1 = b1 / a0;
  const nb2 = b2 / a0;
  const na1 = a1 / a0;
  const na2 = a2 / a0;

  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < len; i++) {
    const x = data[i];
    const y = nb0 * x + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    data[i] = y;
  }
}

/**
 * Applies a narrow biquad notch filter in place to remove electrical mains hum.
 */
function applyNotchInPlace(data: Float32Array, sr: number, freqHz: number, q = 22): void {
  if (freqHz <= 10 || freqHz >= sr * 0.48) return;
  const w0 = (2 * Math.PI * freqHz) / sr;
  const cosw0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const b0 = 1;
  const b1 = -2 * cosw0;
  const b2 = 1;
  const a0 = 1 + alpha;
  const a1 = -2 * cosw0;
  const a2 = 1 - alpha;

  const nb0 = b0 / a0;
  const nb1 = b1 / a0;
  const nb2 = b2 / a0;
  const na1 = a1 / a0;
  const na2 = a2 / a0;

  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = nb0 * x + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    data[i] = y;
  }
}

/**
 * Measures narrow-band energy at target frequency via Goertzel algorithm (normalized by total energy).
 */
function measureToneRatio(data: Float32Array, sr: number, targetFreq: number): number {
  const step = Math.max(1, Math.floor(data.length / Math.min(data.length, sr * 6)));
  const effLen = Math.floor(data.length / step);
  if (effLen < 128) return 0;
  const effSr = sr / step;
  const omega = (2 * Math.PI * targetFreq) / effSr;
  const coeff = 2 * Math.cos(omega);

  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let totalPow = 0;
  for (let i = 0; i < data.length; i += step) {
    const x = data[i];
    totalPow += x * x;
    s0 = x + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  const tonePow = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  return totalPow > 1e-8 ? Math.sqrt(Math.max(0, tonePow)) / (effLen * Math.sqrt(totalPow / effLen) + 1e-8) : 0;
}

/**
 * Detects and repairs sharp mouth clicks, lip smacks, and mic pops via second-derivative MAD thresholding
 * and linear interpolation across the transient spike.
 */
export function repairMouthClicksInPlace(data: Float32Array, sr: number, strength = 0.8): number {
  const len = data.length;
  if (len < 64) return 0;

  const blockLen = Math.max(64, Math.floor(sr * 0.025)); // 25ms local window
  const maxSpikeSamples = Math.max(4, Math.floor(sr * 0.0035)); // up to 3.5ms impulsive click
  const mult = 9.5 - Math.max(0, Math.min(1, strength)) * 3.8; // higher strength catches softer clicks
  let repairedCount = 0;

  for (let start = 2; start < len - 2; start += blockLen) {
    const end = Math.min(len - 2, start + blockLen);
    const absD2: number[] = [];
    for (let i = start; i < end; i += 2) {
      absD2.push(Math.abs(data[i] - 0.5 * (data[i - 1] + data[i + 1])));
    }
    const med = percentile(absD2, 0.5);
    const floor = Math.max(0.0035, med);
    const threshold = floor * mult;

    let i = start;
    while (i < end) {
      const d2 = Math.abs(data[i] - 0.5 * (data[i - 1] + data[i + 1]));
      if (d2 > threshold) {
        let burstEnd = i + 1;
        while (
          burstEnd < Math.min(len - 2, i + maxSpikeSamples) &&
          Math.abs(data[burstEnd] - 0.5 * (data[burstEnd - 1] + data[burstEnd + 1])) > threshold * 0.45
        ) {
          burstEnd++;
        }
        const burstLen = burstEnd - i;
        // Only repair short isolated impulses so normal consonant plosives stay crisp
        if (burstLen <= maxSpikeSamples) {
          const leftIdx = Math.max(0, i - 2);
          const rightIdx = Math.min(len - 1, burstEnd + 2);
          const leftVal = data[leftIdx];
          const rightVal = data[rightIdx];
          const span = Math.max(1, rightIdx - leftIdx);
          for (let k = i - 1; k <= burstEnd + 1; k++) {
            if (k >= 0 && k < len) {
              const alpha = Math.max(0, Math.min(1, (k - leftIdx) / span));
              data[k] = leftVal + (rightVal - leftVal) * alpha;
            }
          }
          repairedCount++;
          i = burstEnd + 2;
          continue;
        }
      }
      i++;
    }
  }
  return repairedCount;
}

/**
 * Convenience wrapper returning a new AudioBuffer with mouth clicks & pops repaired.
 */
export function applyMouthClickRepair(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  strength = 0.85,
): AudioBuffer {
  const out = ctx.createBuffer(source.numberOfChannels, source.length, source.sampleRate);
  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const copy = new Float32Array(source.getChannelData(ch));
    repairMouthClicksInPlace(copy, source.sampleRate, strength);
    out.getChannelData(ch).set(copy);
  }
  return out;
}

/**
 * True-peak style soft limiter using 4x linear inter-sample peak detection so exported
 * audio stays strictly below `ceilingDb` (-1.0 dBTP or -3.0 dBTP).
 */
export function applyTruePeakLimiterInPlace(
  channels: Float32Array[],
  ceilingDb: number,
  sr: number,
): void {
  const ceiling = dbToGain(ceilingDb);
  const knee = ceiling * 0.88;
  const len = channels[0]?.length ?? 0;
  if (len === 0) return;

  const relCoeff = Math.exp(-1 / (sr * 0.065));
  let gain = 1;

  for (let i = 0; i < len; i++) {
    let peak = 0;
    for (let ch = 0; ch < channels.length; ch++) {
      const s0 = channels[ch][i];
      const abs0 = Math.abs(s0);
      if (abs0 > peak) peak = abs0;
      if (i + 1 < len) {
        const s1 = channels[ch][i + 1];
        // 4x linear oversampled inter-sample approximation
        const p25 = Math.abs(s0 * 0.75 + s1 * 0.25);
        const p50 = Math.abs(s0 * 0.5 + s1 * 0.5);
        const p75 = Math.abs(s0 * 0.25 + s1 * 0.75);
        if (p25 > peak) peak = p25;
        if (p50 > peak) peak = p50;
        if (p75 > peak) peak = p75;
      }
    }

    const neededGain = peak > ceiling ? ceiling / peak : 1;
    if (neededGain < gain) {
      gain = neededGain; // instant attack catches true-peak overs
    } else {
      gain = Math.min(1, relCoeff * gain + (1 - relCoeff) * neededGain);
    }

    for (let ch = 0; ch < channels.length; ch++) {
      let s = channels[ch][i] * gain;
      const abs = Math.abs(s);
      if (abs > knee) {
        const sign = s < 0 ? -1 : 1;
        const headroom = Math.max(0.0001, ceiling - knee);
        s = sign * (knee + headroom * Math.tanh((abs - knee) / headroom));
      }
      channels[ch][i] = Math.max(-ceiling, Math.min(ceiling, s));
    }
  }
}

/**
 * Normalizes integrated loudness toward target LUFS (or bypasses when target is null)
 * and applies exact true-peak ceiling limiting.
 */
export function normalizeToLoudnessSpec(
  buffer: AudioBuffer,
  targetLufs: number | null,
  ceilingDb: number,
): { beforeLufs: number; afterLufs: number } {
  const beforeLufs = computeApproximateLUFS(buffer);
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  if (targetLufs !== null && beforeLufs > -55) {
    const diffDb = Math.max(-18, Math.min(22, targetLufs - beforeLufs));
    const makeup = dbToGain(diffDb);
    for (let ch = 0; ch < channels.length; ch++) {
      const data = channels[ch];
      for (let i = 0; i < data.length; i++) {
        data[i] *= makeup;
      }
    }
  }

  applyTruePeakLimiterInPlace(channels, ceilingDb, buffer.sampleRate);
  const afterLufs = computeApproximateLUFS(buffer);
  return { beforeLufs, afterLufs };
}

/**
 * Gentle broadcast voice-leveling soft-knee compressor (in-place).
 * Keeps quiet syllables & consonants forward while smoothing loud peaks —
 * prevents cleaned voice from sounding thin or quieter than the original.
 */
function applyVoiceCompressorInPlace(
  channels: Float32Array[],
  sr: number,
  thresholdDb = -20,
  ratio = 3.0,
  kneeDb = 6,
  attackMs = 6,
  releaseMs = 120,
): void {
  const len = channels[0]?.length ?? 0;
  if (len === 0) return;

  const atk = Math.exp(-1 / (sr * (attackMs / 1000)));
  const rel = Math.exp(-1 / (sr * (releaseMs / 1000)));
  let env = 0;
  const slope = 1 - 1 / ratio;

  for (let i = 0; i < len; i++) {
    let peak = 0;
    for (let ch = 0; ch < channels.length; ch++) {
      const a = Math.abs(channels[ch][i]);
      if (a > peak) peak = a;
    }

    env = peak > env ? atk * env + (1 - atk) * peak : rel * env + (1 - rel) * peak;
    const envDb = 20 * Math.log10(Math.max(1e-6, env));
    let gainReductionDb = 0;
    const delta = envDb - thresholdDb;
    if (delta > kneeDb / 2) {
      gainReductionDb = delta * slope;
    } else if (delta > -kneeDb / 2) {
      const x = delta + kneeDb / 2;
      gainReductionDb = (slope * x * x) / (2 * kneeDb);
    }

    if (gainReductionDb > 0) {
      const g = dbToGain(-gainReductionDb);
      for (let ch = 0; ch < channels.length; ch++) {
        channels[ch][i] *= g;
      }
    }
  }
}

/**
 * Strong spectral late-reverb suppression (STFT decay-envelope subtraction).
 * At 0% returns source unchanged; at 100% aggressively suppresses room echo tails.
 */
export async function applySpectralDeReverb(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  strengthPct: number,
  onProgress?: (pct: number) => void,
): Promise<AudioBuffer> {
  const strength = Math.max(0, Math.min(1, strengthPct / 100));
  if (strength <= 0.01) return source;

  const sr = source.sampleRate;
  const chCount = source.numberOfChannels;
  const len = source.length;
  const out = ctx.createBuffer(chCount, len, sr);

  const fftSize = 1024;
  const hop = 256;
  const halfBins = fftSize / 2 + 1;
  const window = makeHannWindow(fftSize);

  // Decay coefficient tuned for room echo (~120–550ms RT60)
  const decay = 0.80 + strength * 0.14;
  const overSub = 0.45 + strength * 1.15;
  const minFloor = Math.pow(10, (-4 - strength * 24) / 20); // down to -28 dB suppression at 100%

  const numFrames = Math.max(1, Math.ceil(Math.max(0, len - fftSize) / hop) + 1);
  const real = new Float32Array(fftSize);
  const imag = new Float32Array(fftSize);

  for (let ch = 0; ch < chCount; ch++) {
    const srcData = source.getChannelData(ch);
    const dstData = out.getChannelData(ch);
    const norm = new Float32Array(len);
    const latePower = new Float32Array(halfBins);
    const prevGain = new Float32Array(halfBins).fill(1);

    for (let f = 0; f < numFrames; f++) {
      const start = f * hop;
      for (let i = 0; i < fftSize; i++) {
        const idx = start + i;
        real[i] = idx < len ? srcData[idx] * window[i] : 0;
        imag[i] = 0;
      }
      fft(real, imag, false);

      // Build late-reverb spectral estimate and attenuate tail energy below the envelope
      for (let k = 0; k < halfBins; k++) {
        const r = real[k];
        const im = imag[k];
        const mag2 = r * r + im * im;
        const binFreq = (k * sr) / fftSize;

        // Protect lowest vowel fundamental slightly so voice doesn't thin out
        const weight = binFreq < 150 ? 0.65 : binFreq > 5500 ? 0.85 : 1.0;

        // Delayed tail estimate tracks lingering reverberant floor without eating sharp speech onsets
        const delayedEst = latePower[k];
        const sup = Math.max(0, mag2 - overSub * weight * delayedEst);
        const rawGain = mag2 > 1e-10 ? Math.sqrt(sup / mag2) : 1;
        const clamped = Math.max(minFloor, Math.min(1, rawGain));
        const smoothGain = clamped > prevGain[k]
          ? prevGain[k] * 0.35 + clamped * 0.65
          : prevGain[k] * 0.72 + clamped * 0.28;
        prevGain[k] = smoothGain;

        real[k] *= smoothGain;
        imag[k] *= smoothGain;
        if (k > 0 && k < fftSize / 2) {
          real[fftSize - k] *= smoothGain;
          imag[fftSize - k] *= smoothGain;
        }

        // Update trailing late-reverb envelope using current energy scaled by decay
        latePower[k] = Math.max(decay * latePower[k], mag2 * (0.26 + strength * 0.14));
      }

      fft(real, imag, true);
      for (let i = 0; i < fftSize; i++) {
        const idx = start + i;
        if (idx < len) {
          const w = window[i];
          dstData[idx] += real[i] * w;
          norm[idx] += w * w;
        }
      }

      if (f % 64 === 0) {
        onProgress?.(Math.round(((ch * numFrames + f) / (chCount * numFrames)) * 100));
        await new Promise((res) => setTimeout(res, 0));
      }
    }

    for (let i = 0; i < len; i++) {
      if (norm[i] > 1e-4) dstData[i] /= norm[i];
    }
  }

  onProgress?.(100);
  return out;
}

interface SpectralPassOptions {
  sr: number;
  fftSize: number;
  hop: number;
  overSub: number;
  speechFloorDb: number;
  nonSpeechFloorDb: number;
  alphaDD: number; // decision-directed smoothing (eliminates musical noise)
  voiceProtection: boolean;
  /** Optional external speech activity mask resampled to match numFrames */
  guideSpeechMask?: Float32Array;
  /** Optional genuine pause mask derived from the un-crushed original signal (1 = pause) */
  refQuietFrames?: Uint8Array;
  onProgress?: (pct: number) => void;
}

/**
 * Builds a fast speech probability mask and genuine-pause frame indicator from the
 * un-crushed original signal so running Studio Clean after RNNoise still accurately
 * identifies residual noise inside real background pauses (never fooled by zeroed gaps).
 */
function buildOriginalNoiseGuide(
  refData: Float32Array,
  sr: number,
  hop: number,
  numFrames: number,
): { refSpeechMask: Float32Array; refQuietFrames: Uint8Array } {
  const len = refData.length;
  const frameRms = new Float32Array(numFrames);
  const voiceRms = new Float32Array(numFrames);

  // Lightweight 1-pole HP (~280 Hz) + LP (~3400 Hz) band proxy for voice energy
  const hpAlpha = Math.exp((-2 * Math.PI * 280) / sr);
  const lpAlpha = 1 - Math.exp((-2 * Math.PI * 3400) / sr);
  let hp = 0;
  let lp = 0;
  let prevX = 0;

  for (let f = 0; f < numFrames; f++) {
    const start = f * hop;
    const end = Math.min(len, start + hop);
    let sq = 0;
    let vSq = 0;
    const count = Math.max(1, end - start);
    for (let i = start; i < end; i++) {
      const x = refData[i];
      hp = hpAlpha * (hp + x - prevX);
      prevX = x;
      lp += lpAlpha * (hp - lp);
      sq += x * x;
      vSq += lp * lp;
    }
    frameRms[f] = Math.sqrt(sq / count);
    voiceRms[f] = Math.sqrt(vSq / count);
  }

  const allRms = Array.from(frameRms).filter((v) => v > 1e-6);
  const allVoice = Array.from(voiceRms).filter((v) => v > 1e-6);
  const q20 = allRms.length > 0 ? percentile(allRms, 0.2) : 0;
  const q85 = allRms.length > 0 ? Math.max(q20 * 1.5, percentile(allRms, 0.85)) : 1;
  const vq20 = allVoice.length > 0 ? percentile(allVoice, 0.2) : 0;
  const vq85 = allVoice.length > 0 ? Math.max(vq20 * 1.5, percentile(allVoice, 0.85)) : 1;

  const refQuietFrames = new Uint8Array(numFrames);
  const rawSpeech = new Float32Array(numFrames);
  const quietLimit = Math.max(q20 * 1.45, q85 * 0.16);
  const voiceQuietLimit = vq20 * 1.55;

  for (let f = 0; f < numFrames; f++) {
    if (frameRms[f] <= quietLimit && voiceRms[f] <= voiceQuietLimit) {
      refQuietFrames[f] = 1;
    }
    rawSpeech[f] = Math.max(
      0,
      Math.min(1, (voiceRms[f] - vq20 * 1.35) / Math.max(1e-6, vq85 * 0.45 - vq20 * 1.35)),
    );
  }

  // Smooth mask with fast attack / gentle release
  const refSpeechMask = new Float32Array(numFrames);
  let state = 0;
  for (let f = 0; f < numFrames; f++) {
    const v = rawSpeech[f];
    state = v > state ? state * 0.25 + v * 0.75 : state * 0.76 + v * 0.24;
    refSpeechMask[f] = state;
  }
  return { refSpeechMask, refQuietFrames };
}

/**
 * Per-band over-subtraction multiplier tuned for street/traffic/fan noise:
 * - Strong on low rumble (<260 Hz) and broadband hiss (>5 kHz)
 * - Gentle on core speech formants (320-2600 Hz) so voice stays warm & natural
 * - Balanced on presence/consonants (2600-5000 Hz) during active speech
 */
function getBandOverSubFactor(freqHz: number, pSpeech: number): number {
  const isPause = 1 - pSpeech;
  if (freqHz < 160) return 1.45 + 0.45 * isPause;
  if (freqHz < 280) return 1.15 + 0.45 * isPause;
  if (freqHz <= 2600) return 0.85 + 0.55 * isPause;
  if (freqHz <= 5000) return 0.96 + 0.48 * isPause;
  return 1.15 + 0.55 * isPause;
}

/**
 * Single STFT Wiener / Ephraim-Malah spectral isolation pass with:
 * - Minimum-statistics per-bin noise profile estimation from quietest/non-speech frames
 * - Rumble-aware soft VAD (distinguishes speech formants from loud traffic/engine drones)
 * - Per-band over-subtraction (targets rumble & hiss while protecting voice harmonics)
 * - Deep suppression floor during non-speech gaps (near-silence between words)
 * - 2D frequency/time gain smoothing to suppress musical-noise artifacts
 */
async function runSpectralWienerPass(
  data: Float32Array,
  opts: SpectralPassOptions,
): Promise<{ output: Float32Array; speechMask: Float32Array }> {
  const {
    sr,
    fftSize,
    hop,
    overSub,
    speechFloorDb,
    nonSpeechFloorDb,
    alphaDD,
    voiceProtection,
    guideSpeechMask,
    refQuietFrames,
    onProgress,
  } = opts;
  const len = data.length;
  const halfBins = fftSize / 2 + 1;
  const window = makeHannWindow(fftSize);
  const numFrames = Math.max(1, Math.ceil(Math.max(0, len - fftSize) / hop) + 1);

  const voiceLowBin = Math.max(1, Math.floor((300 * fftSize) / sr));
  const voiceHighBin = Math.min(halfBins - 1, Math.ceil((3400 * fftSize) / sr));
  const lowBandMin = Math.max(1, Math.floor((80 * fftSize) / sr));
  const lowBandMax = Math.max(lowBandMin + 1, Math.floor((260 * fftSize) / sr));

  // First analyze frame energies, rumble ratios & voice-band ratios for noise profile estimation
  const frameEnergies = new Float32Array(numFrames);
  const frameVoiceEnergies = new Float32Array(numFrames);
  const frameRumbleRatio = new Float32Array(numFrames);
  const frameFlatness = new Float32Array(numFrames);

  const real = new Float32Array(fftSize);
  const imag = new Float32Array(fftSize);

  // Sample up to 640 evenly spaced frames for fast robust noise-floor statistics on long files
  const statStride = Math.max(1, Math.floor(numFrames / 640));
  const binSamples: Float32Array[] = [];
  for (let k = 0; k < halfBins; k++) {
    binSamples.push(new Float32Array(Math.ceil(numFrames / statStride)));
  }
  const frameRmsList: number[] = [];

  for (let f = 0; f < numFrames; f++) {
    const start = f * hop;
    let sumSq = 0;
    for (let i = 0; i < fftSize; i++) {
      const idx = start + i;
      const s = idx < len ? data[idx] * window[i] : 0;
      real[i] = s;
      imag[i] = 0;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / fftSize);
    frameEnergies[f] = rms;
    frameRmsList.push(rms);

    fft(real, imag, false);

    let voicePow = 0;
    let rumblePow = 0;
    let logSum = 0;
    let linSum = 0;
    const isStatFrame = f % statStride === 0;
    const statIdx = Math.floor(f / statStride);

    for (let k = 0; k < halfBins; k++) {
      const p = real[k] * real[k] + imag[k] * imag[k];
      if (isStatFrame && statIdx < binSamples[k].length) {
        binSamples[k][statIdx] = p;
      }
      if (k >= lowBandMin && k <= lowBandMax) {
        rumblePow += p;
      }
      if (k >= voiceLowBin && k <= voiceHighBin) {
        voicePow += p;
        logSum += Math.log(p + 1e-12);
        linSum += p;
      }
    }

    const vCount = Math.max(1, voiceHighBin - voiceLowBin + 1);
    const rCount = Math.max(1, lowBandMax - lowBandMin + 1);
    frameVoiceEnergies[f] = Math.sqrt(voicePow / vCount);
    const rumbleAvg = rumblePow / rCount;
    const voiceAvg = voicePow / vCount + 1e-12;
    frameRumbleRatio[f] = rumbleAvg / (rumbleAvg + voiceAvg * 3.5 + 1e-12);

    const geoMean = Math.exp(logSum / vCount);
    const arithMean = linSum / vCount + 1e-12;
    frameFlatness[f] = geoMean / arithMean;

    if (f % 160 === 0) {
      onProgress?.(Math.round((f / numFrames) * 30));
      await new Promise((res) => setTimeout(res, 0));
    }
  }

  // Estimate per-bin noise spectrum from non-speech/quiet frames
  // When RNNoise ran beforehand, some pauses may be near-zero while others keep residual noise;
  // using genuine original pauses (`refQuietFrames`) prevents the noise PSD from collapsing to zero.
  const noisePsd = new Float32Array(halfBins);
  const nonZeroFrames = frameRmsList.filter((v) => v > 1e-7);
  const rmsQ75 = percentile(nonZeroFrames.length > 0 ? nonZeroFrames : [0], 0.75);
  const activeNoiseFloorFloor = Math.max(1e-7, rmsQ75 * 0.012);
  const meaningfulFrames = nonZeroFrames.filter((v) => v >= activeNoiseFloorFloor);
  const rmsStatList = meaningfulFrames.length >= 8 ? meaningfulFrames : nonZeroFrames;
  const rmsQ18 = percentile(rmsStatList.length > 0 ? rmsStatList : [0], 0.18);

  const voiceValsAll = Array.from(frameVoiceEnergies).filter((v) => v > 1e-7);
  const voiceQ88 = Math.max(1e-6, percentile(voiceValsAll.length > 0 ? voiceValsAll : [0], 0.88));
  const voiceFloorFloor = Math.max(1e-7, voiceQ88 * 0.012);
  const voiceMeaningful = voiceValsAll.filter((v) => v >= voiceFloorFloor);
  const voiceQ22 = Math.max(1e-7, percentile((voiceMeaningful.length >= 8 ? voiceMeaningful : voiceValsAll).length > 0 ? (voiceMeaningful.length >= 8 ? voiceMeaningful : voiceValsAll) : [0], 0.22));
  const dynRange = rmsQ75 / Math.max(1e-7, rmsQ18);

  const quietFrames: number[] = [];
  if (refQuietFrames && refQuietFrames.length > 0) {
    // Use genuine background pauses from the original un-crushed recording
    for (let f = 0; f < numFrames; f += statStride) {
      const rIdx = Math.min(refQuietFrames.length - 1, Math.round((f / Math.max(1, numFrames - 1)) * (refQuietFrames.length - 1)));
      if (refQuietFrames[rIdx] === 1 && frameEnergies[f] > activeNoiseFloorFloor) {
        quietFrames.push(Math.floor(f / statStride));
      }
    }
  }
  // Supplement with energy-based quiet detection when no ref mask was provided or too few non-zero ref pauses remain
  if (quietFrames.length < 6) {
    const quietThreshold = Math.max(rmsQ18 * 1.75, rmsQ75 * 0.22);
    const voiceQuietLimit = voiceQ22 * 1.55;
    for (let f = 0; f < numFrames; f += statStride) {
      const isLowEnergy = frameEnergies[f] <= quietThreshold && frameEnergies[f] >= activeNoiseFloorFloor;
      const isNoiseLike = frameVoiceEnergies[f] <= voiceQuietLimit && frameFlatness[f] > 0.52;
      const isHeavyRumble = frameRumbleRatio[f] > 0.72 && frameVoiceEnergies[f] <= voiceQ22 * 1.85;
      if (isLowEnergy || isNoiseLike || isHeavyRumble) {
        quietFrames.push(Math.floor(f / statStride));
      }
    }
  }

  for (let k = 0; k < halfBins; k++) {
    const arr = binSamples[k];
    if (quietFrames.length >= 6) {
      const vals = quietFrames.map((idx) => arr[Math.min(arr.length - 1, idx)]).sort((a, b) => a - b);
      // 72nd percentile of quiet frames accurately captures surging road/street noise
      const qVal = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.72))];
      noisePsd[k] = qVal * 1.28;
    } else {
      const sorted = Array.from(arr).sort((a, b) => a - b);
      const qIdx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.2));
      noisePsd[k] = sorted[qIdx] * 1.45;
    }
  }

  // Smooth noise PSD gently across frequency bins
  const smoothedNoisePsd = new Float32Array(halfBins);
  for (let k = 0; k < halfBins; k++) {
    const prev = noisePsd[Math.max(0, k - 1)];
    const curr = noisePsd[k];
    const next = noisePsd[Math.min(halfBins - 1, k + 1)];
    smoothedNoisePsd[k] = 0.2 * prev + 0.6 * curr + 0.2 * next;
  }

  // Compute rumble-resistant soft VAD probability per frame
  const rawVad = new Float32Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    const vEnergy = frameVoiceEnergies[f];
    const snr = vEnergy / voiceQ22;
    const normVoice = (vEnergy - voiceQ22 * 1.38) /
      Math.max(1e-6, voiceQ88 * 0.48 - voiceQ22 * 1.38);

    // Only apply harmonic tonal bonus when voice band is genuinely above the noise floor AND not pure traffic rumble
    const notRumble = frameRumbleRatio[f] < 0.62;
    const tonalBonus = snr > 1.4 && notRumble && frameFlatness[f] < 0.42
      ? 0.22
      : frameFlatness[f] > 0.65 || frameRumbleRatio[f] > 0.76
      ? -0.28
      : 0;

    const snrScore = (snr - (dynRange < 2.1 ? 1.42 : 1.85)) / 2.1;
    let combined = Math.max(0, Math.min(1, Math.max(normVoice, snrScore) + tonalBonus));

    if (guideSpeechMask && guideSpeechMask.length > 0) {
      const gIdx = Math.min(
        guideSpeechMask.length - 1,
        Math.round((f / Math.max(1, numFrames - 1)) * (guideSpeechMask.length - 1)),
      );
      combined = combined * 0.55 + guideSpeechMask[gIdx] * 0.45;
    }
    rawVad[f] = combined;
  }

  // Asymmetric attack/release hangover on VAD (opens quickly on speech, releases promptly on short pauses)
  const speechMask = new Float32Array(numFrames);
  let vadState = 0;
  for (let f = 0; f < numFrames; f++) {
    const v = rawVad[f];
    if (v > vadState) {
      vadState = vadState * 0.18 + v * 0.82;
    } else {
      vadState = vadState * 0.65 + v * 0.35;
    }
    speechMask[f] = vadState;
  }
  // Short lookahead preserves initial consonants ("t", "k", "p", "s") without filling 60–120ms pauses
  for (let f = numFrames - 2; f >= 0; f--) {
    speechMask[f] = Math.max(speechMask[f], speechMask[f + 1] * 0.58);
  }

  // Synthesis pass: Ephraim-Malah decision-directed Wiener filter + per-band over-subtraction
  const output = new Float32Array(len);
  const norm = new Float32Array(len);
  const prevPostSnr = new Float32Array(halfBins).fill(1);
  const prevGain = new Float32Array(halfBins).fill(0.5);
  const curGain = new Float32Array(halfBins);
  const smoothedGain = new Float32Array(halfBins);

  const speechFloor = dbToGain(speechFloorDb);
  const nonSpeechFloor = dbToGain(nonSpeechFloorDb);

  for (let f = 0; f < numFrames; f++) {
    const start = f * hop;
    for (let i = 0; i < fftSize; i++) {
      const idx = start + i;
      real[i] = idx < len ? data[idx] * window[i] : 0;
      imag[i] = 0;
    }
    fft(real, imag, false);

    const pSpeech = speechMask[f];
    // Floor drops drastically in non-speech frames so road/fan noise between words nearly vanishes
    const frameFloor = nonSpeechFloor + (speechFloor - nonSpeechFloor) * Math.pow(pSpeech, 0.75);
    const frameOverSub = overSub * (1.35 - 0.55 * pSpeech);

    // Slowly track residual stationary noise during clear non-speech frames
    if (pSpeech < 0.18) {
      for (let k = 0; k < halfBins; k++) {
        const p = real[k] * real[k] + imag[k] * imag[k];
        if (p < smoothedNoisePsd[k] * 3.0) {
          smoothedNoisePsd[k] = smoothedNoisePsd[k] * 0.94 + p * 0.06;
        }
      }
    }

    for (let k = 0; k < halfBins; k++) {
      const p = real[k] * real[k] + imag[k] * imag[k];
      const nPsd = Math.max(1e-12, smoothedNoisePsd[k]);
      const postSnr = Math.min(240, p / nPsd);

      const freqHz = (k * sr) / fftSize;
      const bandSub = overSub * getBandOverSubFactor(freqHz, pSpeech);

      // Decision-directed a-priori SNR estimate (greatly reduces musical noise)
      const prevTerm = alphaDD * prevGain[k] * prevGain[k] * prevPostSnr[k];
      const curTerm = (1 - alphaDD) * Math.max(0, postSnr - Math.max(frameOverSub * 0.65, bandSub));
      const prioriSnr = prevTerm + curTerm;

      let wienerGain = prioriSnr / (prioriSnr + 1.0);

      // Voice-band harmonic protection keeps natural warmth & consonant clarity
      if (voiceProtection && pSpeech > 0.42 && k >= voiceLowBin && k <= voiceHighBin && postSnr > 2.2) {
        const protect = 0.72 + 0.28 * Math.min(1, postSnr / 7.5);
        wienerGain = Math.max(wienerGain, protect * pSpeech);
      }

      // Extra attenuation below 260 Hz where traffic/engine rumble lives
      if (k < lowBandMax && pSpeech < 0.6) {
        wienerGain *= 0.28 + 0.72 * pSpeech;
      }

      curGain[k] = Math.max(frameFloor, Math.min(1, wienerGain));
      prevPostSnr[k] = postSnr;
    }

    // Frequency-axis smoothing (3-tap weighted average) kills isolated whistling tones
    for (let k = 0; k < halfBins; k++) {
      const gL = curGain[Math.max(0, k - 1)];
      const gC = curGain[k];
      const gR = curGain[Math.min(halfBins - 1, k + 1)];
      const freqSmooth = 0.2 * gL + 0.6 * gC + 0.2 * gR;
      // Temporal gain smoothing (faster attack on speech onset, smooth release)
      const gPrev = prevGain[k];
      const gFinal = freqSmooth > gPrev
        ? gPrev * 0.28 + freqSmooth * 0.72
        : gPrev * 0.62 + freqSmooth * 0.38;
      smoothedGain[k] = gFinal;
      prevGain[k] = gFinal;

      real[k] *= gFinal;
      imag[k] *= gFinal;
      if (k > 0 && k < fftSize / 2) {
        real[fftSize - k] *= gFinal;
        imag[fftSize - k] *= gFinal;
      }
    }

    fft(real, imag, true);
    for (let i = 0; i < fftSize; i++) {
      const idx = start + i;
      if (idx < len) {
        const w = window[i];
        output[idx] += real[i] * w;
        norm[idx] += w * w;
      }
    }

    if (f % 100 === 0) {
      onProgress?.(32 + Math.round((f / numFrames) * 68));
      await new Promise((res) => setTimeout(res, 0));
    }
  }

  for (let i = 0; i < len; i++) {
    if (norm[i] > 1e-4) output[i] /= norm[i];
  }

  // Smooth frame-rate VAD mask up to sample-level non-speech attenuation envelope
  const sampleEnv = new Float32Array(len);
  const nonSpeechCut = dbToGain(nonSpeechFloorDb);
  for (let i = 0; i < len; i++) {
    const fIdx = Math.min(numFrames - 1, Math.floor(i / hop));
    const p = speechMask[fIdx];
    const shaped = Math.min(1, Math.pow(Math.max(0, p) / 0.55, 1.35));
    sampleEnv[i] = nonSpeechCut + (1 - nonSpeechCut) * shaped;
  }
  const envCoeff = Math.exp(-1 / (sr * 0.012));
  let envState = sampleEnv[0] ?? 1;
  for (let i = 0; i < len; i++) {
    envState = envCoeff * envState + (1 - envCoeff) * sampleEnv[i];
    output[i] *= envState;
  }

  onProgress?.(100);
  return { output, speechMask };
}

/**
 * Smooth VAD-gated downward expander applied between words after spectral cleaning.
 * Active speech passes untouched at 0 dB; pauses smoothly drop toward `floorDb`
 * with short lookahead so initial consonants ("t", "k", "p", "s") never clip.
 */
function applySmoothVadExpanderInPlace(
  data: Float32Array,
  sr: number,
  speechMask: Float32Array,
  hop: number,
  floorDb = -36,
): void {
  const len = data.length;
  const numFrames = speechMask.length;
  if (len === 0 || numFrames === 0) return;

  const floorGain = dbToGain(floorDb);
  const frameGate = new Float32Array(numFrames);

  // Also check cleaned signal RMS per frame to avoid leaving loud bursts in non-speech gaps
  const frameRms = new Float32Array(numFrames);
  const rmsList: number[] = [];
  for (let f = 0; f < numFrames; f++) {
    const s = f * hop;
    const e = Math.min(len, s + hop);
    let sq = 0;
    for (let i = s; i < e; i++) sq += data[i] * data[i];
    const rms = e > s ? Math.sqrt(sq / (e - s)) : 0;
    frameRms[f] = rms;
    if (rms > 1e-6) rmsList.push(rms);
  }
  const q85 = rmsList.length > 0 ? Math.max(1e-5, percentile(rmsList, 0.85)) : 1;
  const meaningfulRms = rmsList.filter((v) => v >= q85 * 0.015);
  const q20 = meaningfulRms.length >= 6
    ? percentile(meaningfulRms, 0.2)
    : rmsList.length > 0
    ? percentile(rmsList, 0.2)
    : 0;
  // If RNNoise already hard-muted some gaps, rely more strongly on VAD mask so residual noise isn't misread as speech
  const hasMutedGaps = q20 < q85 * 0.02;

  for (let f = 0; f < numFrames; f++) {
    const vad = speechMask[f];
    const rmsScore = Math.max(0, Math.min(1, (frameRms[f] - q20 * 1.35) / Math.max(1e-6, q85 * 0.30 - q20 * 1.35)));
    const p = hasMutedGaps
      ? vad * 0.82 + rmsScore * 0.18
      : rmsScore > 0.72
      ? 0.96
      : vad * 0.62 + rmsScore * 0.38;

    if (p >= 0.46) {
      frameGate[f] = 1.0;
    } else if (p <= 0.18) {
      frameGate[f] = floorGain;
    } else {
      const t = (p - 0.18) / 0.28;
      frameGate[f] = floorGain + (1 - floorGain) * Math.pow(t, 2.2);
    }
  }

  // ~12ms lookahead protects soft word onsets without eating short pauses
  const lookAheadFrames = Math.max(1, Math.round((sr * 0.012) / hop));
  for (let f = numFrames - 1 - lookAheadFrames; f >= 0; f--) {
    let maxAhead = frameGate[f];
    for (let k = 1; k <= lookAheadFrames; k++) {
      if (frameGate[f + k] > maxAhead) maxAhead = frameGate[f + k];
    }
    frameGate[f] = maxAhead;
  }

  const atkCoeff = Math.exp(-1 / (sr * 0.006));
  const relCoeff = Math.exp(-1 / (sr * 0.028));
  let gState = frameGate[0] ?? 1;
  for (let i = 0; i < len; i++) {
    const fIdx = Math.min(numFrames - 1, Math.floor(i / hop));
    const target = frameGate[fIdx];
    gState = target > gState
      ? atkCoeff * gState + (1 - atkCoeff) * target
      : relCoeff * gState + (1 - relCoeff) * target;
    data[i] *= gState;
  }
}

/**
 * Confident non-speech pause-frame downward gate/expander driven by the ORIGINAL signal's
 * low-energy percentile AND (when available) RNNoise per-frame neural VAD probabilities.
 * Protects speech onsets with 14ms lookahead, 6ms attack, and 26ms release ramps so words
 * are never chopped while background pauses drop cleanly by `attenuationDb` (-18 to -30 dB).
 */
export function applyConfidentPauseGateInPlace(
  buffer: AudioBuffer,
  original: AudioBuffer,
  options?: {
    attenuationDb?: number; // negative dB floor e.g. -24
    rnnoiseVad?: Float32Array;
    pauseFraction?: number; // default 0.14 (confident quietest/lowest-VAD regions)
  },
): { gatedFramePct: number } {
  const sr = buffer.sampleRate;
  const len = Math.min(buffer.length, original.length);
  const frameMs = 0.02; // 20ms gate analysis frames catch short 60–120ms breaths/pauses cleanly
  const hop = Math.max(1, Math.floor(sr * frameMs));
  const numFrames = Math.ceil(len / hop);
  if (numFrames < 4) return { gatedFramePct: 0 };

  const origCh = original.getChannelData(0);
  const frameRms = new Float32Array(numFrames);
  const frameVad = new Float32Array(numFrames);
  const vadArr = options?.rnnoiseVad;
  const hasVad = !!vadArr && vadArr.length >= 4;

  const rmsList: number[] = [];
  let lowVadCount = 0;
  for (let f = 0; f < numFrames; f++) {
    const s = f * hop;
    const e = Math.min(len, s + hop);
    let sq = 0;
    for (let i = s; i < e; i++) {
      const x = origCh[i];
      sq += x * x;
    }
    const rms = e > s ? Math.sqrt(sq / (e - s)) : 0;
    frameRms[f] = rms;
    if (rms > 1e-6) rmsList.push(rms);

    if (hasVad && vadArr) {
      const vIdx = Math.min(vadArr.length - 1, Math.round((f / Math.max(1, numFrames - 1)) * (vadArr.length - 1)));
      const v = vadArr[vIdx];
      frameVad[f] = v;
      if (v < 0.35) lowVadCount += 1;
    } else {
      frameVad[f] = 1;
    }
  }
  if (rmsList.length < 4) return { gatedFramePct: 0 };

  rmsList.sort((a, b) => a - b);
  const q10 = rmsList[Math.min(rmsList.length - 1, Math.floor(rmsList.length * 0.1))];
  const q22 = rmsList[Math.min(rmsList.length - 1, Math.floor(rmsList.length * 0.22))];
  const q75 = rmsList[Math.min(rmsList.length - 1, Math.floor(rmsList.length * 0.75))];
  const pFrac = Math.max(0.08, Math.min(0.28, options?.pauseFraction ?? 0.18));
  const qPause = rmsList[Math.min(rmsList.length - 1, Math.floor(rmsList.length * pFrac))];
  // Avoid opening threshold on ultra-high-energy speech frames
  const energyPauseLimit = Math.min(q75 * 0.55, Math.max(qPause, q10 * 1.15));
  const useVad = hasVad && lowVadCount >= Math.max(3, Math.floor(numFrames * 0.06));
  const attenuationDb = Math.max(-36, Math.min(-10, options?.attenuationDb ?? -24));
  const floorGain = dbToGain(attenuationDb);

  const frameGate = new Float32Array(numFrames);
  let gatedCount = 0;
  for (let f = 0; f < numFrames; f++) {
    const rms = frameRms[f];
    const v = frameVad[f];
    let isPause = false;
    let openScore = 1;

    if (useVad) {
      // Confident pause if neural VAD is very low OR (energy is in lowest band AND VAD isn't confident speech)
      if ((v < 0.22 && rms <= q75 * 0.72) || (rms <= energyPauseLimit && v < 0.55)) {
        isPause = true;
        openScore = 0;
      } else if (v < 0.45 && rms <= q22 * 1.35) {
        const t = Math.max(0, Math.min(1, (v - 0.22) / 0.23));
        openScore = Math.pow(t, 1.5);
      }
    } else {
      if (rms <= energyPauseLimit) {
        isPause = true;
        openScore = 0;
      } else if (rms < q22 * 1.4) {
        const t = (rms - energyPauseLimit) / Math.max(1e-6, q22 * 1.4 - energyPauseLimit);
        openScore = Math.pow(Math.max(0, Math.min(1, t)), 1.6);
      }
    }

    if (isPause) gatedCount += 1;
    frameGate[f] = floorGain + (1 - floorGain) * openScore;
  }

  // Protect speech onsets with 14ms lookahead (1 frame @ 20ms) and gentle 1-frame hangover
  const rawGate = new Float32Array(frameGate);
  for (let f = 0; f < numFrames; f++) {
    const next = f + 1 < numFrames ? rawGate[f + 1] : 0;
    frameGate[f] = Math.max(rawGate[f], next * 0.92);
  }

  const atkCoeff = Math.exp(-1 / (sr * 0.006));
  const relCoeff = Math.exp(-1 / (sr * 0.026));
  let gState = frameGate[0] ?? 1;
  const chCount = buffer.numberOfChannels;
  const chData: Float32Array[] = [];
  for (let ch = 0; ch < chCount; ch++) chData.push(buffer.getChannelData(ch));

  for (let i = 0; i < len; i++) {
    const fIdx = Math.min(numFrames - 1, Math.floor(i / hop));
    const target = frameGate[fIdx];
    gState = target > gState
      ? atkCoeff * gState + (1 - atkCoeff) * target
      : relCoeff * gState + (1 - relCoeff) * target;
    for (let ch = 0; ch < chCount; ch++) {
      chData[ch][i] *= gState;
    }
  }

  return { gatedFramePct: (gatedCount / numFrames) * 100 };
}

export function masterVoiceBufferInPlace(
  buffer: AudioBuffer,
  options: {
    beforeLufs: number;
    targetLufs?: number | null;
    ceilingDb?: number;
    gentleComp?: boolean;
  },
): void {
  const sr = buffer.sampleRate;
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }
  if (options.gentleComp !== false) {
    applyVoiceCompressorInPlace(channels, sr, -20, 2.8, 6, 6, 120);
  }
  const desiredLufs = options.targetLufs !== null && options.targetLufs !== undefined
    ? options.targetLufs
    : Math.max(-15.5, Math.min(-14.0, options.beforeLufs));
  const ceilingDb = options.ceilingDb ?? -1.0;
  normalizeToLoudnessSpec(buffer, desiredLufs, ceilingDb);
}

/**
 * Full Studio Clean multi-stage voice isolation pipeline (3-pass per-band STFT Wiener
 * + adaptive hum notch + mouth click repair + smooth VAD-gated expansion + de-reverb
 * + gentle voice compression + broadcast loudness restoration with 4x true-peak limiter).
 * When `polishStrength === 'gentle'` (after RNNoise neural denoising), runs a lighter
 * single-pass polish to avoid double-processing artifacts while protecting voice naturalness.
 * 100% browser-local pure JS DSP — zero runtime CDN/WASM dependencies.
 */
export async function runStudioCleanPipeline(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  options: {
    deReverbStrength: number; // 0 to 100
    humRemoval: boolean;
    mouthClickRepair: boolean;
    targetLufs?: number | null;
    ceilingDb?: number;
    polishStrength?: 'full' | 'gentle';
    heavyNoise?: boolean;
    rnnoiseVad?: Float32Array;
    measureAgainst?: AudioBuffer;
    abortSignal?: AbortSignal;
    onProgress?: (pct: number, stage: string) => void;
  },
): Promise<{ cleaned: AudioBuffer; stats: NoiseStats }> {
  const sr = source.sampleRate;
  const chCount = source.numberOfChannels;
  const len = source.length;
  const out = ctx.createBuffer(chCount, len, sr);
  const isGentle = options.polishStrength === 'gentle';
  const isHeavy = options.heavyNoise === true;
  const refOriginal = options.measureAgainst ?? source;
  const hasSeparateRef = refOriginal !== source;

  const checkAbort = () => {
    if (options.abortSignal?.aborted) {
      throw new DOMException('Cancelled', 'AbortError');
    }
  };

  const stage = (pct: number, label: string) => options.onProgress?.(pct, label);
  stage(3, isGentle ? 'Polishing tone & removing rumble...' : 'Measuring noise profile & removing rumble...');
  checkAbort();

  // Detect dominant mains hum (50 Hz or 60 Hz) once from channel 0 of original
  const refCh0 = refOriginal.getChannelData(0);
  const ch0Copy = new Float32Array(refCh0);
  const hum50 = measureToneRatio(ch0Copy, sr, 50);
  const hum60 = measureToneRatio(ch0Copy, sr, 60);
  const notch50 = options.humRemoval || hum50 > 0.08;
  const notch60 = options.humRemoval || hum60 > 0.08;

  // Build original-reference pause & speech guides when RNNoise ran ahead of Studio Clean
  const numFrames256 = Math.max(1, Math.ceil(Math.max(0, len - 1024) / 256) + 1);
  const refGuide = hasSeparateRef
    ? buildOriginalNoiseGuide(refCh0, sr, 256, numFrames256)
    : null;

  for (let ch = 0; ch < chCount; ch++) {
    checkAbort();
    const work = new Float32Array(source.getChannelData(ch));

    // Stage 1: DC offset + high-pass (cuts heavy traffic/street rumble & wind)
    applyDcAndHighPassInPlace(work, sr, isGentle ? 75 : isHeavy ? 95 : 90);

    // Stage 2: Adaptive harmonic hum notches (50/100/150 or 60/120/180 Hz)
    if (notch50) {
      applyNotchInPlace(work, sr, 50, 20);
      applyNotchInPlace(work, sr, 100, 22);
      applyNotchInPlace(work, sr, 150, 24);
    }
    if (notch60) {
      applyNotchInPlace(work, sr, 60, 20);
      applyNotchInPlace(work, sr, 120, 22);
      applyNotchInPlace(work, sr, 180, 24);
    }

    // Stage 3: Mouth-click / pop transient repair
    if (options.mouthClickRepair) {
      repairMouthClicksInPlace(work, sr, isGentle ? 0.65 : 0.85);
    }

    const chBase = (ch / chCount) * 82;
    const chSpan = 82 / chCount;

    if (isGentle) {
      // Single lighter polish pass (manual option)
      stage(Math.round(10 + chBase), 'Applying gentle Studio polish...');
      const polish = await runSpectralWienerPass(work, {
        sr,
        fftSize: 1024,
        hop: 256,
        overSub: 0.95,
        speechFloorDb: -12,
        nonSpeechFloorDb: -24,
        alphaDD: 0.94,
        voiceProtection: true,
        guideSpeechMask: refGuide?.refSpeechMask,
        refQuietFrames: refGuide?.refQuietFrames,
        onProgress: (p) => stage(Math.round(10 + chBase + (p / 100) * (chSpan * 0.88)), 'Applying gentle Studio polish...'),
      });
      checkAbort();
      applySmoothVadExpanderInPlace(polish.output, sr, polish.speechMask, 256, -24);
      out.getChannelData(ch).set(polish.output);
    } else {
      // Full 3-pass Studio Clean DSP isolation (diagnosis-tuned for heavy noise vs normal)
      stage(Math.round(6 + chBase), 'Pass 1/3: Broad noise suppression...');
      const pass1 = await runSpectralWienerPass(work, {
        sr,
        fftSize: 1024,
        hop: 256,
        overSub: isHeavy ? 2.15 : 1.9,
        speechFloorDb: -16,
        nonSpeechFloorDb: isHeavy ? -38 : -34,
        alphaDD: 0.9,
        voiceProtection: true,
        guideSpeechMask: refGuide?.refSpeechMask,
        refQuietFrames: refGuide?.refQuietFrames,
        onProgress: (p) => stage(Math.round(6 + chBase + (p / 100) * (chSpan * 0.34)), 'Pass 1/3: Broad noise suppression...'),
      });
      checkAbort();

      stage(Math.round(6 + chBase + chSpan * 0.35), 'Pass 2/3: Traffic & hiss isolation...');
      const pass2 = await runSpectralWienerPass(pass1.output, {
        sr,
        fftSize: 1024,
        hop: 256,
        overSub: isHeavy ? 1.95 : 1.7,
        speechFloorDb: isHeavy ? -19 : -20,
        nonSpeechFloorDb: isHeavy ? -52 : -48,
        alphaDD: 0.94,
        voiceProtection: true,
        guideSpeechMask: refGuide?.refSpeechMask ?? pass1.speechMask,
        refQuietFrames: refGuide?.refQuietFrames,
        onProgress: (p) => stage(Math.round(6 + chBase + chSpan * 0.35 + (p / 100) * (chSpan * 0.32)), 'Pass 2/3: Traffic & hiss isolation...'),
      });
      checkAbort();

      stage(Math.round(6 + chBase + chSpan * 0.68), 'Pass 3/3: Deep harmonic polish...');
      const pass3 = await runSpectralWienerPass(pass2.output, {
        sr,
        fftSize: 2048,
        hop: 512,
        overSub: isHeavy ? 1.7 : 1.5,
        speechFloorDb: isHeavy ? -22 : -24,
        nonSpeechFloorDb: isHeavy ? -58 : -56,
        alphaDD: 0.95,
        voiceProtection: true,
        guideSpeechMask: refGuide?.refSpeechMask ?? pass1.speechMask,
        refQuietFrames: refGuide?.refQuietFrames,
        onProgress: (p) => stage(Math.round(6 + chBase + chSpan * 0.68 + (p / 100) * (chSpan * 0.3)), 'Pass 3/3: Deep harmonic polish...'),
      });
      checkAbort();

      // Build consensus speech mask from Pass 1, Pass 3, and (when available) original-reference VAD
      const consensusLen = pass1.speechMask.length;
      const consensusMask = new Float32Array(consensusLen);
      const p3Len = pass3.speechMask.length;
      const refMask = refGuide?.refSpeechMask;
      for (let f = 0; f < consensusLen; f++) {
        const m1 = pass1.speechMask[f];
        const idx3 = Math.min(p3Len - 1, Math.round((f / Math.max(1, consensusLen - 1)) * (p3Len - 1)));
        const m3 = pass3.speechMask[idx3];
        let cm = Math.min(1, Math.sqrt(Math.max(0, m1) * Math.max(0, m3)));
        if (refMask) {
          const rIdx = Math.min(refMask.length - 1, f);
          // Require genuine original speech presence during pauses so RNNoise leaks drop cleanly
          cm = Math.min(1, cm * 0.6 + Math.sqrt(Math.max(0, cm) * Math.max(0, refMask[rIdx])) * 0.4);
        }
        consensusMask[f] = cm;
      }

      // Smooth VAD-gated downward expansion between words (near-silent pauses even after loudness boost!)
      applySmoothVadExpanderInPlace(pass3.output, sr, consensusMask, 256, isHeavy ? -46 : -44);

      out.getChannelData(ch).set(pass3.output);
    }
  }

  checkAbort();
  const effectiveDeReverb = isGentle
    ? Math.max(14, Math.round(options.deReverbStrength * 0.7))
    : Math.max(24, options.deReverbStrength);
  stage(90, 'Tightening room echo & restoring loudness...');
  const finalBuffer = await applySpectralDeReverb(ctx, out, effectiveDeReverb);

  const beforeLufs = computeApproximateLUFS(refOriginal);
  // Apply gentle voice compression FIRST, then attenuate confident non-speech pauses
  // so compression never drags background noise in pauses back up!
  const compChannels: Float32Array[] = [];
  for (let ch = 0; ch < finalBuffer.numberOfChannels; ch++) {
    compChannels.push(finalBuffer.getChannelData(ch));
  }
  applyVoiceCompressorInPlace(compChannels, finalBuffer.sampleRate, -20, 2.6, 6, 6, 120);

  if (!isGentle) {
    applyConfidentPauseGateInPlace(finalBuffer, refOriginal, {
      attenuationDb: isHeavy ? -20 : -16,
      rnnoiseVad: options.rnnoiseVad,
      pauseFraction: isHeavy ? 0.16 : 0.12,
    });
  }

  const desiredLufs = options.targetLufs !== null && options.targetLufs !== undefined
    ? options.targetLufs
    : Math.max(-15.5, Math.min(-14.0, beforeLufs));
  const ceilingDb = options.ceilingDb ?? -1.0;
  normalizeToLoudnessSpec(finalBuffer, desiredLufs, ceilingDb);

  const stats = measureNoiseStats(refOriginal, finalBuffer, options.rnnoiseVad);
  stage(100, isGentle ? 'Smart clean ready' : 'Studio Clean ready');

  return { cleaned: finalBuffer, stats };
}

/**
 * Measures real LOUDNESS-MATCHED noise reduction using PAIRED PAUSE FRAMES (80ms windows):
 * - Splits original & cleaned into 80ms aligned frames.
 * - Selects the lowest-energy 8% (5–10%) frames of ORIGINAL — when RNNoise VAD probabilities
 *   are available, prefers confident non-speech frames (`vad < 0.35`) so continuous speech
 *   recordings never accidentally measure speech frames as "noise".
 * - Computes RMS of EXACTLY those same timestamps in both buffers, loudness-matched:
 *     beforeRelFloorDb = beforeFloorDb - beforeLufs
 *     afterRelFloorDb  = afterFloorDb  - afterLufs
 *     reductionDb      = max(0, beforeRelFloorDb - afterRelFloorDb)
 * - Also computes the secondary whole-file 20%-frame floor for transparency.
 */
export function measureNoiseStats(
  original: AudioBuffer,
  cleaned: AudioBuffer,
  rnnoiseVad?: Float32Array,
): NoiseStats {
  const sr = original.sampleRate;
  const winSize = Math.max(1, Math.floor(sr * 0.08)); // 80ms paired pause frames
  const origCh = original.getChannelData(0);
  const cleanCh = cleaned.getChannelData(0);
  const maxLen = Math.min(origCh.length, cleanCh.length);
  const beforeLufs = computeApproximateLUFS(original);
  const afterLufs = computeApproximateLUFS(cleaned);

  if (maxLen < winSize * 2) {
    const rel = -60 - beforeLufs;
    return {
      beforeFloorDb: -60,
      afterFloorDb: -60,
      beforeRelFloorDb: rel,
      afterRelFloorDb: -60 - afterLufs,
      afterFloorMatchedDb: -60,
      rawReductionDb: 0,
      reductionDb: 0,
      wholeFileBeforeFloorDb: -60,
      wholeFileAfterFloorDb: -60,
      pauseFrameCount: 0,
      usedVadForMeasurement: false,
      beforeLufs,
      afterLufs,
    };
  }

  const frames: Array<{ idx: number; origRms: number; cleanRms: number; vad: number }> = [];
  const hasVad = !!rnnoiseVad && rnnoiseVad.length >= 4;
  for (let start = 0; start + winSize <= maxLen; start += winSize) {
    let oSq = 0;
    let cSq = 0;
    for (let i = start; i < start + winSize; i++) {
      oSq += origCh[i] * origCh[i];
      cSq += cleanCh[i] * cleanCh[i];
    }
    const oRms = Math.sqrt(oSq / winSize);
    const cRms = Math.sqrt(cSq / winSize);
    if (oRms > 1e-6) {
      let avgVad = 1;
      if (hasVad && rnnoiseVad) {
        const fStart = Math.floor((start / maxLen) * rnnoiseVad.length);
        const fEnd = Math.min(rnnoiseVad.length, Math.max(fStart + 1, Math.ceil(((start + winSize) / maxLen) * rnnoiseVad.length)));
        let vSum = 0;
        let vCnt = 0;
        for (let vi = fStart; vi < fEnd; vi++) {
          vSum += rnnoiseVad[vi];
          vCnt += 1;
        }
        avgVad = vCnt > 0 ? vSum / vCnt : 1;
      }
      frames.push({ idx: start, origRms: oRms, cleanRms: cRms, vad: avgVad });
    }
  }

  if (frames.length === 0) {
    return {
      beforeFloorDb: -70,
      afterFloorDb: -70,
      beforeRelFloorDb: -70 - beforeLufs,
      afterRelFloorDb: -70 - afterLufs,
      afterFloorMatchedDb: -70,
      rawReductionDb: 0,
      reductionDb: 0,
      wholeFileBeforeFloorDb: -70,
      wholeFileAfterFloorDb: -70,
      pauseFrameCount: 0,
      usedVadForMeasurement: false,
      beforeLufs,
      afterLufs,
    };
  }

  // Secondary whole-file quietest 20% floor (for reference)
  const sortedByOrig = [...frames].sort((a, b) => a.origRms - b.origRms);
  const wholeCount = Math.max(1, Math.floor(sortedByOrig.length * 0.2));
  let woSq = 0;
  let wcSq = 0;
  for (let i = 0; i < wholeCount; i++) {
    woSq += sortedByOrig[i].origRms * sortedByOrig[i].origRms;
    wcSq += sortedByOrig[i].cleanRms * sortedByOrig[i].cleanRms;
  }
  const wholeFileBeforeFloorDb = Math.max(-90, 20 * Math.log10(Math.max(1e-5, Math.sqrt(woSq / wholeCount))));
  const wholeFileAfterFloorDb = Math.max(-90, 20 * Math.log10(Math.max(1e-5, Math.sqrt(wcSq / wholeCount))));

  // Primary headline pause-frame set: lowest 8% (5–10%) of original frames,
  // preferring confident non-speech frames (`vad < 0.35`) when RNNoise VAD is available
  const targetPauseCount = Math.max(2, Math.round(frames.length * 0.08));
  const lowVadPool = hasVad
    ? sortedByOrig.filter((f) => f.vad < 0.35)
    : [];
  const usedVadForMeasurement = lowVadPool.length >= Math.max(2, Math.floor(frames.length * 0.05));
  const pool = usedVadForMeasurement ? lowVadPool : sortedByOrig;
  const pauseCount = Math.min(pool.length, Math.max(2, targetPauseCount));

  let oSumSq = 0;
  let cSumSq = 0;
  for (let i = 0; i < pauseCount; i++) {
    oSumSq += pool[i].origRms * pool[i].origRms;
    cSumSq += pool[i].cleanRms * pool[i].cleanRms;
  }

  const origFloorRms = Math.sqrt(oSumSq / pauseCount);
  const cleanFloorRms = Math.sqrt(cSumSq / pauseCount);
  const beforeFloorDb = Math.max(-90, 20 * Math.log10(Math.max(1e-5, origFloorRms)));
  const afterFloorDb = Math.max(-90, 20 * Math.log10(Math.max(1e-5, cleanFloorRms)));

  const loudnessShiftDb = (beforeLufs > -55 && afterLufs > -55) ? (afterLufs - beforeLufs) : 0;
  const beforeRelFloorDb = beforeFloorDb - beforeLufs;
  const afterRelFloorDb = afterFloorDb - afterLufs;
  const afterFloorMatchedDb = Math.max(-90, Math.min(0, afterFloorDb - loudnessShiftDb));
  const rawReductionDb = beforeFloorDb - afterFloorDb;
  const reductionDb = Math.max(0, beforeRelFloorDb - afterRelFloorDb);

  return {
    beforeFloorDb,
    afterFloorDb,
    beforeRelFloorDb,
    afterRelFloorDb,
    afterFloorMatchedDb,
    rawReductionDb,
    reductionDb,
    wholeFileBeforeFloorDb,
    wholeFileAfterFloorDb,
    pauseFrameCount: pauseCount,
    usedVadForMeasurement,
    beforeLufs,
    afterLufs,
  };
}

/**
 * Finds filler word segments ("um", "uh", "erm", "ah") inside timed transcript cues.
 */
export function findFillerWordRegions(
  cues: Array<{ startSec: number; endSec: number; text: string }>,
): FillerWordRegion[] {
  const regions: FillerWordRegion[] = [];
  for (const cue of cues) {
    const words = cue.text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    const dur = Math.max(0.2, cue.endSec - cue.startSec);
    const totalChars = Math.max(1, words.reduce((acc, w) => acc + w.length, 0));
    let cursorSec = cue.startSec;

    for (const rawWord of words) {
      const cleanWord = rawWord.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, '');
      const wordDur = Math.max(0.14, (rawWord.length / totalChars) * dur);
      const wordStart = cursorSec;
      const wordEnd = Math.min(cue.endSec, cursorSec + wordDur);
      FILLER_REGEX.lastIndex = 0;
      if (cleanWord && FILLER_REGEX.test(cleanWord)) {
        regions.push({
          word: cleanWord,
          startSec: wordStart,
          endSec: wordEnd,
        });
      }
      cursorSec = wordEnd;
    }
  }
  return regions;
}

/**
 * Cuts specified filler-word regions out of an AudioBuffer with smooth 12ms crossfades.
 */
export function cutRegionsWithCrossfade(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  regionsToCut: SilenceRegion[],
): AudioBuffer {
  if (regionsToCut.length === 0) return source;
  const sr = source.sampleRate;
  const chCount = source.numberOfChannels;
  const sorted = [...regionsToCut]
    .filter((r) => r.end > r.start + 0.04)
    .sort((a, b) => a.start - b.start);

  if (sorted.length === 0) return source;

  const keepRanges: Array<[number, number]> = [];
  let cursor = 0;
  for (const r of sorted) {
    const s = Math.max(0, Math.min(source.length, Math.floor(r.start * sr)));
    const e = Math.max(s, Math.min(source.length, Math.floor(r.end * sr)));
    if (s > cursor) keepRanges.push([cursor, s]);
    cursor = Math.max(cursor, e);
  }
  if (cursor < source.length) keepRanges.push([cursor, source.length]);

  const totalLen = keepRanges.reduce((sum, [s, e]) => sum + Math.max(0, e - s), 0);
  if (totalLen <= 0) return source;

  const out = ctx.createBuffer(chCount, totalLen, sr);
  const fadeSamples = Math.floor(sr * 0.012);

  for (let ch = 0; ch < chCount; ch++) {
    const src = source.getChannelData(ch);
    const dst = out.getChannelData(ch);
    let writePos = 0;
    for (let rIdx = 0; rIdx < keepRanges.length; rIdx++) {
      const [s, e] = keepRanges[rIdx];
      const len = e - s;
      const actualFade = Math.min(fadeSamples, Math.floor(len / 4));
      for (let i = 0; i < len; i++) {
        let sample = src[s + i];
        if (rIdx > 0 && i < actualFade) {
          sample *= i / actualFade;
        } else if (rIdx < keepRanges.length - 1 && i >= len - actualFade) {
          sample *= (len - i) / actualFade;
        }
        dst[writePos + i] = sample;
      }
      writePos += len;
    }
  }
  return out;
}

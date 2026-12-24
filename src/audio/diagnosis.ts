import { PRESET_CONFIGS } from '../presets';
import type {
  AudioSettings,
  DiagnosisIssueKey,
  DiagnosisLevel,
  MagicEngineKind,
  MagicReport,
  NoiseStats,
  PresetId,
  VoiceDiagnosis,
} from '../types';
import { computeApproximateLUFS } from './dsp';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function goertzelPower(samples: Float32Array, sr: number, freqHz: number, start: number, count: number): number {
  if (count <= 16) return 0;
  const k = Math.round((count * freqHz) / sr);
  const w = (2 * Math.PI * k) / count;
  const coeff = 2 * Math.cos(w);
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < count; i++) {
    s0 = samples[start + i] + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  const real = s1 - s2 * Math.cos(w);
  const imag = s2 * Math.sin(w);
  return (real * real + imag * imag) / (count * count);
}

/**
 * Computes sample peak (dBFS) and percentage of samples near/at digital clipping (|s| >= 0.99).
 */
export function measurePeakAndClipping(buffer: AudioBuffer): { peakDb: number; clippingPct: number } {
  let maxAbs = 0;
  let clippedCount = 0;
  let totalCount = 0;

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    // Stride slightly on very long files so diagnosis stays instant (<15ms)
    const stride = data.length > 48000 * 120 ? 4 : 1;
    for (let i = 0; i < data.length; i += stride) {
      const a = Math.abs(data[i]);
      if (a > maxAbs) maxAbs = a;
      if (a >= 0.985) clippedCount += 1;
      totalCount += 1;
    }
  }

  const peakDb = maxAbs > 1e-6 ? 20 * Math.log10(maxAbs) : -90;
  const clippingPct = totalCount > 0 ? (clippedCount / totalCount) * 100 : 0;
  return {
    peakDb: clamp(peakDb, -90, 0),
    clippingPct: Math.min(100, clippingPct),
  };
}

/**
 * Lightweight zero-crossing / high-freq difference energy ratio to estimate sibilance/harshness.
 */
function estimateRumbleAndHarshness(data: Float32Array, sr: number): {
  rumbleRatio: number;
  harshnessRatio: number;
  hum50Ratio: number;
  hum60Ratio: number;
} {
  const len = data.length;
  if (len < 1024) {
    return { rumbleRatio: 0, harshnessRatio: 0, hum50Ratio: 0, hum60Ratio: 0 };
  }

  // One-pole low-pass (~180 Hz) for rumble energy vs fullband
  const lpAlpha = 1 - Math.exp((-2 * Math.PI * 180) / sr);
  // One-pole high-pass (~3800 Hz) proxy for harshness/hiss
  const hpAlpha = Math.exp((-2 * Math.PI * 3800) / sr);

  const stride = len > sr * 60 ? 2 : 1;
  let lp = 0;
  let hp = 0;
  let prevX = 0;
  let totalPow = 1e-12;
  let rumblePow = 0;
  let harshPow = 0;

  for (let i = 0; i < len; i += stride) {
    const x = data[i];
    lp += lpAlpha * (x - lp);
    hp = hpAlpha * (hp + x - prevX);
    prevX = x;
    totalPow += x * x;
    rumblePow += lp * lp;
    harshPow += hp * hp;
  }

  const rumbleRatio = clamp(rumblePow / totalPow, 0, 1);
  const harshnessRatio = clamp(harshPow / totalPow, 0, 1);

  // Measure 50 Hz / 60 Hz hum using Goertzel across up to 4 windows of 0.5s
  const winLen = Math.min(len, Math.floor(sr * 0.5));
  let h50Sum = 0;
  let h60Sum = 0;
  let winCount = 0;
  const maxWins = 4;
  const step = Math.max(winLen, Math.floor((len - winLen) / Math.max(1, maxWins - 1)));
  for (let start = 0; start + winLen <= len && winCount < maxWins; start += step) {
    let winPow = 1e-12;
    for (let i = start; i < start + winLen; i += 4) {
      winPow += data[i] * data[i];
    }
    const meanPow = winPow / Math.max(1, Math.floor(winLen / 4));
    const p50 = goertzelPower(data, sr, 50, start, winLen) + 0.5 * goertzelPower(data, sr, 100, start, winLen);
    const p60 = goertzelPower(data, sr, 60, start, winLen) + 0.5 * goertzelPower(data, sr, 120, start, winLen);
    h50Sum += p50 / (meanPow + 1e-10);
    h60Sum += p60 / (meanPow + 1e-10);
    winCount += 1;
  }

  return {
    rumbleRatio,
    harshnessRatio,
    hum50Ratio: winCount > 0 ? h50Sum / winCount : 0,
    hum60Ratio: winCount > 0 ? h60Sum / winCount : 0,
  };
}

/**
 * Computes an honest 0–100 acoustic quality score using LOUDNESS-MATCHED metrics:
 * - SNR (`speechDb - noiseFloorDb`, 32 pts): 8 dB -> 0, 44 dB -> 32
 * - Relative noise floor (`noiseFloorDb - lufs`, 20 pts): -10 dB -> 0, -42 dB -> 20
 * - Loudness proximity to -14..-18 LUFS (18 pts)
 * - Clipping & peak headroom (15 pts)
 * - Hum/rumble cleanliness (10 pts)
 * - Harshness balance (5 pts)
 * Caps prevent a noisy recording boosted to -14 LUFS from ever hitting 100.
 */
export function computeHonestVoiceScore(m: {
  snrDb: number;
  relFloorDb: number;
  lufs: number;
  peakDb: number;
  clippingPct: number;
  humDetected: boolean;
  rumbleRatio: number;
  harshnessRatio: number;
}): number {
  const snrPts = clamp(((m.snrDb - 8) / 36) * 32, 0, 32);
  // Relative floor: -10 dB (very noisy) -> 0 pts; -42 dB (studio quiet relative to loudness) -> 20 pts
  const floorPts = clamp(((-m.relFloorDb - 10) / 32) * 20, 0, 20);

  let loudnessPts = 18;
  if (m.lufs < -19.5) {
    loudnessPts = clamp(18 - (-19.5 - m.lufs) * 1.0, 2, 18);
  } else if (m.lufs > -11.5) {
    loudnessPts = clamp(18 - (m.lufs + 11.5) * 2.4, 3, 18);
  }

  let clipPts = 15;
  if (m.clippingPct > 0.05) {
    clipPts = clamp(15 - m.clippingPct * 6, 0, 14);
  } else if (m.peakDb > -0.3) {
    clipPts = 11;
  }

  const humPenalty = m.humDetected ? 6 : 0;
  const rumblePenalty = m.rumbleRatio > 0.35 ? 4 : m.rumbleRatio > 0.22 ? 2 : 0;
  const cleanLowPts = clamp(10 - humPenalty - rumblePenalty, 0, 10);

  const harshPts = m.harshnessRatio > 0.34 ? 1 : m.harshnessRatio > 0.24 ? 3 : 5;

  let raw = snrPts + floorPts + loudnessPts + clipPts + cleanLowPts + harshPts;

  // Hard honesty caps tied directly to loudness-matched noise floor & SNR
  if (m.relFloorDb > -16 || m.snrDb < 14) {
    raw = Math.min(raw, 62);
  } else if (m.relFloorDb > -22 || m.snrDb < 20) {
    raw = Math.min(raw, 74);
  } else if (m.relFloorDb > -29 || m.snrDb < 26) {
    raw = Math.min(raw, 84);
  } else if (m.relFloorDb > -36 || m.snrDb < 34) {
    raw = Math.min(raw, 93);
  } else if (
    m.relFloorDb > -40 ||
    m.snrDb < 40 ||
    m.clippingPct > 0.05 ||
    m.humDetected ||
    m.rumbleRatio > 0.22 ||
    m.harshnessRatio > 0.24 ||
    m.lufs < -19.5 ||
    m.lufs > -11.5
  ) {
    raw = Math.min(raw, 97);
  }

  return Math.round(clamp(raw, 4, 100));
}

/**
 * Analyzes any decoded AudioBuffer 100% locally and returns a Traffic Light Voice Score (0–100)
 * along with measured noise floor, SNR, LUFS, clipping %, hum/rumble detection, and recommended preset.
 */
export function analyzeVoiceBuffer(buffer: AudioBuffer): VoiceDiagnosis {
  const sr = buffer.sampleRate;
  const data = buffer.getChannelData(0);
  const winSize = Math.max(1, Math.floor(sr * 0.04)); // 40ms frames

  const frameRmsList: number[] = [];
  for (let start = 0; start + winSize <= data.length; start += winSize) {
    let sq = 0;
    for (let i = start; i < start + winSize; i++) {
      const s = data[i];
      sq += s * s;
    }
    const rms = Math.sqrt(sq / winSize);
    if (rms > 1e-6) {
      frameRmsList.push(rms);
    }
  }

  frameRmsList.sort((a, b) => a - b);

  let noiseFloorDb = -70;
  let speechDb = -20;

  if (frameRmsList.length >= 3) {
    // Quietest 20% = noise floor estimate
    const floorCount = Math.max(1, Math.floor(frameRmsList.length * 0.2));
    let floorSq = 0;
    for (let i = 0; i < floorCount; i++) {
      floorSq += frameRmsList[i] * frameRmsList[i];
    }
    const floorRms = Math.sqrt(floorSq / floorCount);
    noiseFloorDb = clamp(20 * Math.log10(Math.max(1e-5, floorRms)), -90, 0);

    // Top 25% = active speech energy estimate
    const speechStart = Math.floor(frameRmsList.length * 0.75);
    const speechCount = Math.max(1, frameRmsList.length - speechStart);
    let speechSq = 0;
    for (let i = speechStart; i < frameRmsList.length; i++) {
      speechSq += frameRmsList[i] * frameRmsList[i];
    }
    const speechRms = Math.sqrt(speechSq / speechCount);
    speechDb = clamp(20 * Math.log10(Math.max(1e-5, speechRms)), -90, 0);
  }

  const snrDb = clamp(speechDb - noiseFloorDb, 0, 75);
  const lufs = computeApproximateLUFS(buffer);
  const { peakDb, clippingPct } = measurePeakAndClipping(buffer);
  const { rumbleRatio, harshnessRatio, hum50Ratio, hum60Ratio } = estimateRumbleAndHarshness(data, sr);

  const humThreshold = 0.045;
  const hum50 = hum50Ratio > humThreshold;
  const hum60 = hum60Ratio > humThreshold;
  const humDetected = hum50 || hum60;
  const humFreqHz: 50 | 60 | null = humDetected ? (hum50Ratio >= hum60Ratio ? 50 : 60) : null;

  const relFloorDb = noiseFloorDb - lufs;
  const score = computeHonestVoiceScore({
    snrDb,
    relFloorDb,
    lufs,
    peakDb,
    clippingPct,
    humDetected,
    rumbleRatio,
    harshnessRatio,
  });
  const level: DiagnosisLevel = score >= 75 ? 'green' : score >= 45 ? 'yellow' : 'red';
  const summaryKey = level === 'red' ? 'veryNoisy' : level === 'yellow' ? 'needsPolish' : 'soundsGood';

  const issues: DiagnosisIssueKey[] = [];
  if (noiseFloorDb > -38 || snrDb < 18) {
    issues.push('heavyNoise');
  } else if (noiseFloorDb > -48 || snrDb < 26) {
    issues.push('moderateNoise');
  }
  if (humDetected) issues.push('humDetected');
  if (rumbleRatio > 0.24) issues.push('lowRumble');
  if (lufs < -21.5) issues.push('tooQuiet');
  if (clippingPct > 0.08 || peakDb > -0.2) issues.push('clipping');
  if (harshnessRatio > 0.28) issues.push('harshness');
  if (issues.length === 0) issues.push('cleanGood');

  // Auto-select best starter preset from diagnosis
  let recommendedPreset: Exclude<PresetId, 'custom'> = 'youtube';
  if (humDetected || noiseFloorDb > -38 || snrDb < 17) {
    recommendedPreset = 'fan';
  } else if (lufs < -22 || (noiseFloorDb > -46 && rumbleRatio > 0.2)) {
    recommendedPreset = 'voicenote';
  } else if (rumbleRatio < 0.14 && noiseFloorDb < -50 && lufs >= -20) {
    recommendedPreset = 'podcast';
  }

  return {
    score,
    level,
    noiseFloorDb,
    speechDb,
    snrDb,
    lufs,
    peakDb,
    clippingPct,
    humDetected,
    humFreqHz,
    rumbleDb: rumbleRatio * 100,
    harshnessRatio,
    recommendedPreset,
    issues,
    summaryKey,
    analyzedAt: Date.now(),
  };
}

/**
 * Builds tuned AudioSettings for Magic Clean based on the auto-diagnosis,
 * preserving user's unrelated preferences (trim, BG music, speed/pitch, engine mode).
 */
export function pickSettingsFromDiagnosis(
  diagnosis: VoiceDiagnosis,
  current: AudioSettings,
): { preset: Exclude<PresetId, 'custom'>; settings: AudioSettings } {
  const preset = diagnosis.recommendedPreset;
  const base = PRESET_CONFIGS[preset];

  const settings: AudioSettings = {
    ...base,
    eqBands: [...base.eqBands],
    humRemoval50: diagnosis.humDetected || base.humRemoval50,
    lowCutHz: diagnosis.rumbleDb > 24 ? Math.max(base.lowCutHz, 120) : base.lowCutHz,
    deEsser: diagnosis.harshnessRatio > 0.26 ? Math.max(base.deEsser, 52) : base.deEsser,
    deReverb: diagnosis.noiseFloorDb > -42 ? Math.max(base.deReverb, 28) : base.deReverb,
    plosiveReduce: Math.max(base.plosiveReduce, 28),
    mouthClickRepair: true,
    // Keep user's explicit settings intact
    trimStart: current.trimStart,
    trimEnd: current.trimEnd,
    silenceRemove: current.silenceRemove,
    silenceSensitivity: current.silenceSensitivity,
    bgMusicVolume: current.bgMusicVolume,
    bgDucking: current.bgDucking,
    bgDuckAmount: current.bgDuckAmount,
    speed: current.speed,
    pitchSemitones: current.pitchSemitones,
    cleanEngineMode: current.cleanEngineMode,
    loudnessProfile: current.loudnessProfile,
    loudnessTarget: current.loudnessTarget,
  };

  return { preset, settings };
}

/**
 * Honest linear noise-power reduction formula capped at 99% (never fake 100%):
 * cleanerPct = clamp(0, 99, round((1 - 10^(-reductionDb / 10)) * 100))
 */
export function computeCleanerPercent(reductionDb: number): number {
  const safeDb = Math.max(0, reductionDb);
  const raw = (1 - Math.pow(10, -safeDb / 10)) * 100;
  return Math.min(99, Math.max(0, Math.round(raw)));
}

export function buildMagicReport(params: {
  beforeDiag: VoiceDiagnosis;
  afterDiag: VoiceDiagnosis;
  stats: NoiseStats;
  engineKind: MagicEngineKind;
  engineUsedLabel: string;
  usedFallback: boolean;
  fallbackReason?: string;
  rnnoisePasses?: number;
  rnnoiseFloorDeltaDb?: number;
  selfCorrectedPass?: boolean;
  durationSec: number;
  presetUsed: Exclude<PresetId, 'custom'>;
}): MagicReport {
  const { beforeDiag, afterDiag, stats } = params;
  const reductionDb = Math.max(0, stats.reductionDb);
  const cleanerPct = computeCleanerPercent(reductionDb);
  const clippingFixed = beforeDiag.clippingPct > 0.08 && afterDiag.clippingPct <= 0.05;

  // Derive BOTH beforeScore and afterScore from the EXACT same paired pause-frame
  // loudness-matched floor & SNR so score, dB, and % cleaner are strictly apples-to-apples
  // and afterScore never drops when cleaning genuinely reduced pause-frame noise.
  const pauseBeforeSnrDb = clamp(beforeDiag.speechDb - stats.beforeFloorDb, 0, 75);
  const pauseAfterSnrDb = clamp(afterDiag.speechDb - stats.afterFloorDb, 0, 75);

  const consistentBeforeScore = computeHonestVoiceScore({
    snrDb: pauseBeforeSnrDb,
    relFloorDb: stats.beforeRelFloorDb,
    lufs: stats.beforeLufs,
    peakDb: beforeDiag.peakDb,
    clippingPct: beforeDiag.clippingPct,
    humDetected: beforeDiag.humDetected,
    rumbleRatio: beforeDiag.rumbleDb / 100,
    harshnessRatio: beforeDiag.harshnessRatio,
  });

  let honestAfterScore = computeHonestVoiceScore({
    snrDb: pauseAfterSnrDb,
    relFloorDb: stats.afterRelFloorDb,
    lufs: stats.afterLufs,
    peakDb: afterDiag.peakDb,
    clippingPct: afterDiag.clippingPct,
    humDetected: afterDiag.humDetected,
    rumbleRatio: afterDiag.rumbleDb / 100,
    harshnessRatio: afterDiag.harshnessRatio,
  });

  // Never allow a weak cleanup (< 4 dB loudness-matched) on a noisy file to jump to 90–100
  if (consistentBeforeScore < 75) {
    if (reductionDb < 1.0) {
      honestAfterScore = Math.min(honestAfterScore, consistentBeforeScore + 6, 70);
    } else if (reductionDb < 4.0) {
      honestAfterScore = Math.min(honestAfterScore, consistentBeforeScore + 14, 76);
    } else if (reductionDb < 8.0) {
      honestAfterScore = Math.min(honestAfterScore, Math.max(consistentBeforeScore + 22, 74), 84);
    }
  }

  // If pause-frame cleaning genuinely improved (>= 2 dB) and clipping didn't worsen,
  // score must never paradoxically drop below beforeScore
  if (reductionDb >= 2.0 && afterDiag.clippingPct <= beforeDiag.clippingPct + 0.05) {
    honestAfterScore = Math.max(honestAfterScore, consistentBeforeScore);
  }

  const beforeLevel: DiagnosisLevel =
    consistentBeforeScore >= 75 ? 'green' : consistentBeforeScore >= 45 ? 'yellow' : 'red';
  const honestAfterLevel: DiagnosisLevel =
    honestAfterScore >= 75 ? 'green' : honestAfterScore >= 45 ? 'yellow' : 'red';

  return {
    beforeScore: consistentBeforeScore,
    afterScore: honestAfterScore,
    beforeLevel,
    afterLevel: honestAfterLevel,
    beforeFloorDb: stats.beforeFloorDb,
    afterFloorDb: stats.afterFloorDb,
    beforeRelFloorDb: stats.beforeRelFloorDb,
    afterRelFloorDb: stats.afterRelFloorDb,
    afterFloorMatchedDb: stats.afterFloorMatchedDb,
    rawReductionDb: stats.rawReductionDb,
    wholeFileBeforeFloorDb: stats.wholeFileBeforeFloorDb,
    wholeFileAfterFloorDb: stats.wholeFileAfterFloorDb,
    pauseFrameCount: stats.pauseFrameCount,
    usedVadForMeasurement: stats.usedVadForMeasurement,
    selfCorrectedPass: params.selfCorrectedPass,
    reductionDb,
    cleanerPct,
    beforeLufs: stats.beforeLufs,
    afterLufs: stats.afterLufs,
    beforePeakDb: beforeDiag.peakDb,
    afterPeakDb: afterDiag.peakDb,
    beforeClippingPct: beforeDiag.clippingPct,
    afterClippingPct: afterDiag.clippingPct,
    clippingFixed,
    engineKind: params.engineKind,
    engineUsedLabel: params.engineUsedLabel,
    usedFallback: params.usedFallback,
    fallbackReason: params.fallbackReason,
    rnnoisePasses: params.rnnoisePasses,
    rnnoiseFloorDeltaDb: params.rnnoiseFloorDeltaDb,
    durationSec: params.durationSec,
    presetUsed: params.presetUsed,
    createdAt: Date.now(),
  };
}

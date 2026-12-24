import { EQ_FREQUENCIES, LOUDNESS_PROFILES } from '../presets';
import type {
  AudioFileMeta,
  AudioSettings,
  MagicEngineKind,
  MagicReport,
  MeterData,
  NoiseStats,
  PresetId,
  ReverbMode,
  SilenceRegion,
  VoiceDiagnosis,
} from '../types';
import {
  analyzeVoiceBuffer,
  buildMagicReport,
} from './diagnosis';
import {
  NOISE_GATE_WORKLET_CODE,
  applyNoiseGateToBuffer,
  applyPitchAndSpeed,
  applyTrimAndSilenceRemoval,
  computeApproximateLUFS,
  createImpulseResponse,
  dbToGain,
  extractWaveformPeaks,
  gainToDb,
  generateSampleVoiceBuffer,
  mixBackgroundMusicWithDucking,
} from './dsp';
import { runRnnoiseDenoise } from './rnnoiseClient';
import {
  applyConfidentPauseGateInPlace,
  applyMouthClickRepair,
  applySpectralDeReverb,
  cutRegionsWithCrossfade,
  masterVoiceBufferInPlace,
  measureNoiseStats,
  normalizeToLoudnessSpec,
  runStudioCleanPipeline,
} from './studioDsp';

interface LiveChain {
  input: GainNode;
  dryBypassGain: GainNode;
  wetProcessGain: GainNode;
  preHpf: BiquadFilterNode;
  deHissShelf: BiquadFilterNode;
  noiseGateNode: AudioWorkletNode | GainNode;
  isWorkletGate: boolean;
  lowCut: BiquadFilterNode;
  humNotches: BiquadFilterNode[];
  plosiveShelf: BiquadFilterNode;
  deReverbDip: BiquadFilterNode;
  deReverbMudDip: BiquadFilterNode;
  deReverbGainNode: GainNode;
  deEsserDip: BiquadFilterNode;
  deEsserShelf: BiquadFilterNode;
  eqFilters: BiquadFilterNode[];
  compressor: DynamicsCompressorNode;
  makeupGain: GainNode;
  reverbDry: GainNode;
  reverbWet: GainNode;
  convolver: ConvolverNode;
  delayDry: GainNode;
  delayWet: GainNode;
  delayNode: DelayNode;
  delayFeedback: GainNode;
  delayDamp: BiquadFilterNode;
  outputGain: GainNode;
  safetyLimiter: DynamicsCompressorNode;
  bgMusicGain: GainNode;
  analyser: AnalyserNode;
  preAnalyser: AnalyserNode;
  cleanInput: GainNode;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private workletReady = false;
  private buffer: AudioBuffer | null = null;
  private cleanedBuffer: AudioBuffer | null = null;
  private cleanedPeaks: Float32Array = new Float32Array(0);
  private studioCleanActive = false;
  private lastNoiseStats: NoiseStats | null = null;
  private bgMusicBuffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private cleanSource: AudioBufferSourceNode | null = null;
  private bgMusicSource: AudioBufferSourceNode | null = null;
  private chain: LiveChain | null = null;
  private analyserData: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(2048 * 4));
  private preAnalyserData: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(512 * 4));
  private peaks: Float32Array = new Float32Array(0);
  private meta: AudioFileMeta | null = null;

  private isPlaying = false;
  private loop = false;
  private bypass = false;
  private loudnessMatchAB = true;
  private matchGainLinear = 1;
  private startTimeCtx = 0;
  private offsetSec = 0;
  private currentPlaybackRate = 1;
  private currentSettings: AudioSettings | null = null;
  private lastReverbKey = '';
  private fallbackGateGain = 1;
  private deRevFastEnv = 0;
  private deRevSlowEnv = 0;
  private deRevGain = 1;
  private duckGain = 1;
  private peakHoldDb = -60;
  private peakHoldTime = 0;

  private async ensureContext(resume = true): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (resume && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    if (resume && !this.workletReady && this.ctx.audioWorklet) {
      try {
        const blob = new Blob([NOISE_GATE_WORKLET_CODE], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        await this.ctx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        this.workletReady = true;
      } catch {
        this.workletReady = false;
      }
    }
    if (resume && !this.chain) {
      this.chain = this.buildLiveChain(this.ctx);
    }
    return this.ctx;
  }

  private buildLiveChain(ctx: AudioContext): LiveChain {
    const input = ctx.createGain();
    const dryBypassGain = ctx.createGain();
    const wetProcessGain = ctx.createGain();
    const outputBus = ctx.createGain();

    const preAnalyser = ctx.createAnalyser();
    preAnalyser.fftSize = 512;

    // Noise Reduction Stage: AudioWorklet RMS gate (fallback GainNode) + rumble HPF + air de-hiss shelf
    let noiseGateNode: AudioWorkletNode | GainNode;
    let isWorkletGate = false;
    if (this.workletReady) {
      try {
        noiseGateNode = new AudioWorkletNode(ctx, 'saaf-noise-gate');
        isWorkletGate = true;
      } catch {
        noiseGateNode = ctx.createGain();
      }
    } else {
      noiseGateNode = ctx.createGain();
    }

    const preHpf = ctx.createBiquadFilter();
    preHpf.type = 'highpass';
    preHpf.frequency.value = 40;
    preHpf.Q.value = 0.707;

    const deHissShelf = ctx.createBiquadFilter();
    deHissShelf.type = 'highshelf';
    deHissShelf.frequency.value = 6500;
    deHissShelf.gain.value = 0;

    // Low-Cut Filter
    const lowCut = ctx.createBiquadFilter();
    lowCut.type = 'highpass';
    lowCut.frequency.value = 40;
    lowCut.Q.value = 0.72;

    // 50Hz Mains Hum Removal Notch Filters (50, 100, 150 Hz)
    const humNotches = [50, 100, 150].map((freq) => {
      const notch = ctx.createBiquadFilter();
      notch.type = 'notch';
      notch.frequency.value = freq;
      notch.Q.value = 18;
      return notch;
    });

    // Plosive (P/B) low-band reduction shelf
    const plosiveShelf = ctx.createBiquadFilter();
    plosiveShelf.type = 'lowshelf';
    plosiveShelf.frequency.value = 115;
    plosiveShelf.gain.value = 0;

    // De-reverb boxy room-resonance dip + low-mid mud dip + fast tail suppressor node
    const deReverbDip = ctx.createBiquadFilter();
    deReverbDip.type = 'peaking';
    deReverbDip.frequency.value = 460;
    deReverbDip.Q.value = 1.4;
    deReverbDip.gain.value = 0;

    const deReverbMudDip = ctx.createBiquadFilter();
    deReverbMudDip.type = 'peaking';
    deReverbMudDip.frequency.value = 240;
    deReverbMudDip.Q.value = 1.2;
    deReverbMudDip.gain.value = 0;

    const deReverbGainNode = ctx.createGain();
    deReverbGainNode.gain.value = 1;

    const cleanInput = ctx.createGain();

    // De-Esser (focused 6.5 kHz dip + gentle upper shelf control)
    const deEsserDip = ctx.createBiquadFilter();
    deEsserDip.type = 'peaking';
    deEsserDip.frequency.value = 6500;
    deEsserDip.Q.value = 2.8;
    deEsserDip.gain.value = 0;

    const deEsserShelf = ctx.createBiquadFilter();
    deEsserShelf.type = 'highshelf';
    deEsserShelf.frequency.value = 8200;
    deEsserShelf.gain.value = 0;

    // 10-Band Peaking Graphic EQ (31Hz–16kHz)
    const eqFilters = EQ_FREQUENCIES.map((freq, idx) => {
      const f = ctx.createBiquadFilter();
      f.type = 'peaking';
      f.frequency.value = freq;
      f.Q.value = idx === 0 || idx === EQ_FREQUENCIES.length - 1 ? 1.1 : 1.4;
      f.gain.value = 0;
      return f;
    });

    // Leveler / Compressor + gentle auto-makeup
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 18;
    compressor.ratio.value = 1;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.16;

    const makeupGain = ctx.createGain();
    makeupGain.gain.value = 1;

    // Reverb (parallel dry/wet convolver)
    const reverbDry = ctx.createGain();
    const reverbWet = ctx.createGain();
    reverbDry.gain.value = 1;
    reverbWet.gain.value = 0;
    const convolver = ctx.createConvolver();
    convolver.normalize = true;
    const reverbSum = ctx.createGain();

    // Delay / Echo (parallel dry/wet feedback loop with warm tone damping)
    const delayDry = ctx.createGain();
    const delayWet = ctx.createGain();
    delayDry.gain.value = 1;
    delayWet.gain.value = 0;
    const delayNode = ctx.createDelay(1.2);
    delayNode.delayTime.value = 0.28;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0;
    const delayDamp = ctx.createBiquadFilter();
    delayDamp.type = 'lowpass';
    delayDamp.frequency.value = 3800;
    const delaySum = ctx.createGain();

    // Output gain + safety brickwall-style limiter
    const outputGain = ctx.createGain();
    outputGain.gain.value = 1;

    const safetyLimiter = ctx.createDynamicsCompressor();
    safetyLimiter.threshold.value = -1.2;
    safetyLimiter.knee.value = 2;
    safetyLimiter.ratio.value = 20;
    safetyLimiter.attack.value = 0.002;
    safetyLimiter.release.value = 0.08;

    const bgMusicGain = ctx.createGain();
    bgMusicGain.gain.value = 0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.55;

    // Connect Original (Bypass) path through a transparent safety limiter so loudness-matched A/B never clips
    const drySafetyLimiter = ctx.createDynamicsCompressor();
    drySafetyLimiter.threshold.value = -0.8;
    drySafetyLimiter.knee.value = 1;
    drySafetyLimiter.ratio.value = 20;
    drySafetyLimiter.attack.value = 0.002;
    drySafetyLimiter.release.value = 0.06;
    input.connect(dryBypassGain);
    dryBypassGain.connect(drySafetyLimiter);
    drySafetyLimiter.connect(outputBus);

    // Connect Processed path (dry live voice feeds `input`; optional pre-cleaned buffer feeds `cleanInput`)
    input.connect(preAnalyser);
    input.connect(noiseGateNode);
    noiseGateNode.connect(preHpf);
    cleanInput.connect(preHpf);
    preHpf.connect(deHissShelf);
    deHissShelf.connect(lowCut);

    let cleanChainNode: AudioNode = lowCut;
    for (const notch of humNotches) {
      cleanChainNode.connect(notch);
      cleanChainNode = notch;
    }
    cleanChainNode.connect(plosiveShelf);
    plosiveShelf.connect(deReverbMudDip);
    deReverbMudDip.connect(deReverbDip);
    deReverbDip.connect(deReverbGainNode);
    deReverbGainNode.connect(deEsserDip);
    deEsserDip.connect(deEsserShelf);

    let lastNode: AudioNode = deEsserShelf;
    for (const eq of eqFilters) {
      lastNode.connect(eq);
      lastNode = eq;
    }

    lastNode.connect(compressor);
    compressor.connect(makeupGain);

    // Reverb routing
    makeupGain.connect(reverbDry);
    reverbDry.connect(reverbSum);
    makeupGain.connect(convolver);
    convolver.connect(reverbWet);
    reverbWet.connect(reverbSum);

    // Delay routing
    reverbSum.connect(delayDry);
    delayDry.connect(delaySum);
    reverbSum.connect(delayNode);
    delayNode.connect(delayDamp);
    delayDamp.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayDamp.connect(delayWet);
    delayWet.connect(delaySum);

    delaySum.connect(outputGain);
    outputGain.connect(safetyLimiter);
    safetyLimiter.connect(wetProcessGain);
    wetProcessGain.connect(outputBus);

    // Background music bus feeds directly into final analyser + speakers (not affected by voice bypass)
    bgMusicGain.connect(analyser);

    // Output to analyser + speakers
    outputBus.connect(analyser);
    analyser.connect(ctx.destination);

    // Default bypass gains
    dryBypassGain.gain.value = this.bypass ? 1 : 0;
    wetProcessGain.gain.value = this.bypass ? 0 : 1;

    return {
      input,
      dryBypassGain,
      wetProcessGain,
      preHpf,
      deHissShelf,
      noiseGateNode,
      isWorkletGate,
      lowCut,
      humNotches,
      plosiveShelf,
      deReverbDip,
      deReverbMudDip,
      deReverbGainNode,
      deEsserDip,
      deEsserShelf,
      eqFilters,
      compressor,
      makeupGain,
      reverbDry,
      reverbWet,
      convolver,
      delayDry,
      delayWet,
      delayNode,
      delayFeedback,
      delayDamp,
      outputGain,
      safetyLimiter,
      bgMusicGain,
      analyser,
      preAnalyser,
      cleanInput,
    };
  }

  public async loadFile(file: File): Promise<{ meta: AudioFileMeta; peaks: Float32Array }> {
    const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name);
    return this.loadBlob(file, file.name, {
      sizeBytes: file.size,
      isSample: false,
      isVideo,
      videoMime: isVideo ? file.type || 'video/mp4' : undefined,
      resume: true,
    });
  }

  public async loadBlob(
    blob: Blob,
    name: string,
    opts?: {
      sizeBytes?: number;
      isSample?: boolean;
      isVideo?: boolean;
      videoMime?: string;
      resume?: boolean;
    },
  ): Promise<{ meta: AudioFileMeta; peaks: Float32Array }> {
    const resume = opts?.resume ?? false;
    const ctx = await this.ensureContext(resume);
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    this.stop();
    this.buffer = decoded;
    this.cleanedBuffer = null;
    this.cleanedPeaks = new Float32Array(0);
    this.studioCleanActive = false;
    this.lastNoiseStats = null;
    this.peaks = extractWaveformPeaks(decoded, 200);
    this.meta = {
      name,
      duration: decoded.duration,
      sampleRate: decoded.sampleRate,
      channels: decoded.numberOfChannels,
      sizeBytes: opts?.sizeBytes ?? blob.size,
      isSample: opts?.isSample ?? false,
      isVideo: opts?.isVideo ?? false,
      videoMime: opts?.videoMime,
    };
    this.offsetSec = 0;
    if (this.chain && this.currentSettings) {
      this.applySettings(this.currentSettings);
    }
    return { meta: this.meta, peaks: this.peaks };
  }

  public clearBuffer(): void {
    this.stop();
    this.buffer = null;
    this.cleanedBuffer = null;
    this.cleanedPeaks = new Float32Array(0);
    this.studioCleanActive = false;
    this.lastNoiseStats = null;
    this.peaks = new Float32Array(0);
    this.meta = null;
    this.offsetSec = 0;
  }

  public async loadSampleVoice(sampleLabel: string): Promise<{ meta: AudioFileMeta; peaks: Float32Array }> {
    const ctx = await this.ensureContext();
    const sampleBuffer = generateSampleVoiceBuffer(ctx);
    this.stop();
    this.buffer = sampleBuffer;
    this.cleanedBuffer = null;
    this.cleanedPeaks = new Float32Array(0);
    this.studioCleanActive = false;
    this.lastNoiseStats = null;
    this.peaks = extractWaveformPeaks(sampleBuffer, 200);
    this.meta = {
      name: sampleLabel,
      duration: sampleBuffer.duration,
      sampleRate: sampleBuffer.sampleRate,
      channels: sampleBuffer.numberOfChannels,
      isSample: true,
    };
    this.offsetSec = 0;
    if (this.currentSettings) {
      this.applySettings(this.currentSettings);
    }
    return { meta: this.meta, peaks: this.peaks };
  }

  public async runStudioClean(
    settings: AudioSettings,
    onProgress?: (pct: number, stage: string) => void,
  ): Promise<{ peaks: Float32Array; stats: NoiseStats }> {
    if (!this.buffer) throw new Error('No audio loaded');
    const ctx = await this.ensureContext(false);
    const spec = LOUDNESS_PROFILES[settings.loudnessProfile] ?? LOUDNESS_PROFILES.youtube;
    const { cleaned, stats } = await runStudioCleanPipeline(ctx, this.buffer, {
      deReverbStrength: settings.deReverb,
      humRemoval: settings.humRemoval50,
      mouthClickRepair: settings.mouthClickRepair,
      targetLufs: spec.targetLufs ?? -14.5,
      ceilingDb: spec.ceilingDb,
      polishStrength: 'full',
      onProgress,
    });
    this.cleanedBuffer = cleaned;
    this.cleanedPeaks = extractWaveformPeaks(cleaned, 200);
    this.studioCleanActive = true;
    this.lastNoiseStats = stats;
    this.recomputeMatchGain();
    this.updateBypassGains();

    // Hot-swap active playback seamlessly if user is currently playing
    if (this.isPlaying) {
      const savedOffset = this.getCurrentTime();
      this.offsetSec = savedOffset;
      await this.play();
    }
    return { peaks: this.cleanedPeaks, stats };
  }

  public analyzeCurrentBuffer(): VoiceDiagnosis | null {
    if (!this.buffer) return null;
    return analyzeVoiceBuffer(this.buffer);
  }

  public async runMagicClean(
    settings: AudioSettings,
    presetUsed: Exclude<PresetId, 'custom'>,
    beforeDiagInput: VoiceDiagnosis | null,
    onProgress?: (pct: number, stage: string, isLoadingNeural?: boolean) => void,
    abortSignal?: AbortSignal,
  ): Promise<{
    peaks: Float32Array;
    stats: NoiseStats;
    report: MagicReport;
    afterDiag: VoiceDiagnosis;
    cleanedBuffer: AudioBuffer;
  }> {
    if (!this.buffer) throw new Error('No audio loaded');
    const ctx = await this.ensureContext(false);
    const spec = LOUDNESS_PROFILES[settings.loudnessProfile] ?? LOUDNESS_PROFILES.youtube;
    const targetLufs = spec.targetLufs ?? -14.5;
    const ceilingDb = spec.ceilingDb;
    const beforeDiag = beforeDiagInput ?? analyzeVoiceBuffer(this.buffer);
    const mode = settings.cleanEngineMode ?? 'auto';
    const isHeavyNoise =
      beforeDiag.snrDb < 18 ||
      beforeDiag.issues.includes('heavyNoise') ||
      (beforeDiag.noiseFloorDb - beforeDiag.lufs) > -20;

    const logStage = (stageName: string, buf: AudioBuffer, vad?: Float32Array) => {
      const ch0 = buf.getChannelData(0);
      let sq = 0;
      let pk = 0;
      for (let i = 0; i < ch0.length; i++) {
        const s = ch0[i];
        sq += s * s;
        const a = Math.abs(s);
        if (a > pk) pk = a;
      }
      const rmsDb = Math.max(-90, 20 * Math.log10(Math.max(1e-5, Math.sqrt(sq / Math.max(1, ch0.length)))));
      const peakDb = Math.max(-90, 20 * Math.log10(Math.max(1e-5, pk)));
      const st = measureNoiseStats(this.buffer!, buf, vad);
      console.info(`[SaafAwaz:Stage] ${stageName}`, {
        rmsDb: Number(rmsDb.toFixed(1)),
        peakDb: Number(peakDb.toFixed(1)),
        pauseBeforeDb: Number(st.beforeFloorDb.toFixed(1)),
        pauseAfterDb: Number(st.afterFloorDb.toFixed(1)),
        matchedAfterDb: Number(st.afterFloorMatchedDb.toFixed(1)),
        lufs: Number(st.afterLufs.toFixed(1)),
        matchedRedDb: Number(st.reductionDb.toFixed(1)),
        usedVad: st.usedVadForMeasurement,
      });
    };

    logStage('1. original', this.buffer);

    let finalBuffer: AudioBuffer;
    let stats: NoiseStats;
    let engineKind: MagicEngineKind = 'studio';
    let engineUsedLabel = 'Studio Clean';
    let usedFallback = false;
    let fallbackReason: string | undefined;
    let rnnoisePasses: number | undefined;
    let rnnoiseFloorDeltaDb: number | undefined;
    let rnnoiseVad: Float32Array | undefined;
    let selfCorrectedPass = false;

    const tryNeural = mode === 'auto' || mode === 'neural';

    if (tryNeural) {
      try {
        onProgress?.(4, 'loading_neural', true);
        // Run RNNoise pass 1 first and inspect real delay-compensated pause-frame floor delta
        const rn1 = await runRnnoiseDenoise(ctx, this.buffer, {
          passes: 1,
          abortSignal,
          onProgress: (info) => {
            if (info.stage === 'loading') {
              onProgress?.(Math.min(16, Math.max(4, info.progress)), 'loading_neural', true);
            } else {
              const span = mode === 'auto' ? 24 : 78;
              onProgress?.(Math.round(10 + (info.progress / 100) * span), 'neural_clean', false);
            }
          },
        });

        let neuralBuf = rn1.buffer;
        rnnoiseVad = rn1.vadProbs;
        rnnoisePasses = 1;
        rnnoiseFloorDeltaDb = rn1.metrics.floorDeltaDb;
        logStage('2. after RNNoise pass1', neuralBuf, rnnoiseVad);

        // Guard only against genuinely dead/corrupt RNNoise output (allow >22 dB real noise removal!)
        const beforeRmsLin = Math.pow(10, rn1.metrics.beforeRmsDb / 20);
        const afterRmsLin = Math.pow(10, rn1.metrics.afterRmsDb / 20);
        if (beforeRmsLin > 1e-4 && (rn1.metrics.afterRmsDb < -68 || afterRmsLin < beforeRmsLin * 0.015)) {
          throw new Error('RNNoise over-attenuated audio; switching to Studio Clean');
        }

        // On heavy street/crowd noise where pass 1 removed < 8 dB pause floor, run a 2nd RNNoise pass
        if (mode === 'auto' && isHeavyNoise && rn1.metrics.floorDeltaDb < 8.0) {
          const rn2 = await runRnnoiseDenoise(ctx, neuralBuf, {
            passes: 1,
            abortSignal,
            onProgress: (info) => {
              onProgress?.(Math.round(34 + (info.progress / 100) * 16), 'neural_clean', false);
            },
          });
          const after2Lin = Math.pow(10, rn2.metrics.afterRmsDb / 20);
          if (rn2.metrics.afterRmsDb >= -68 && after2Lin >= beforeRmsLin * 0.025) {
            neuralBuf = rn2.buffer;
            rnnoisePasses = 2;
            rnnoiseFloorDeltaDb = rn1.metrics.beforeFloorDb - rn2.metrics.afterFloorDb;
            logStage('3. after RNNoise pass2', neuralBuf, rnnoiseVad);
          }
        }

        if (abortSignal?.aborted) {
          throw new DOMException('Cancelled', 'AbortError');
        }

        if (mode === 'neural') {
          onProgress?.(94, 'mastering', false);
          masterVoiceBufferInPlace(neuralBuf, {
            beforeLufs: beforeDiag.lufs,
            targetLufs,
            ceilingDb,
            gentleComp: true,
          });
          finalBuffer = neuralBuf;
          stats = measureNoiseStats(this.buffer, finalBuffer, rnnoiseVad);
          engineKind = 'neural';
          engineUsedLabel = 'Smart Neural Clean (RNNoise)';
        } else {
          // Auto: RNNoise first (delay-compensated), then FULL 3-pass Studio Clean guided by original pauses
          const polished = await runStudioCleanPipeline(ctx, neuralBuf, {
            deReverbStrength: Math.max(isHeavyNoise ? 32 : 20, settings.deReverb),
            humRemoval: settings.humRemoval50 || beforeDiag.humDetected,
            mouthClickRepair: settings.mouthClickRepair,
            targetLufs,
            ceilingDb,
            polishStrength: 'full',
            heavyNoise: isHeavyNoise,
            rnnoiseVad,
            measureAgainst: this.buffer,
            abortSignal,
            onProgress: (pct) => {
              onProgress?.(Math.round(50 + (pct / 100) * 40), 'studio_polish', false);
            },
          });
          finalBuffer = polished.cleaned;
          stats = polished.stats;
          engineKind = 'neural+studio';
          engineUsedLabel = 'Smart Neural Clean (RNNoise) + Studio Clean (3-pass)';
          logStage('4. after Studio Clean 3-pass', finalBuffer, rnnoiseVad);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        // Graceful honest fallback to full 3-pass Studio Clean
        usedFallback = true;
        fallbackReason = err instanceof Error ? err.message : 'Smart neural cleaner unavailable';
        onProgress?.(8, 'fallback_studio', false);
        const fallback = await runStudioCleanPipeline(ctx, this.buffer, {
          deReverbStrength: Math.max(isHeavyNoise ? 32 : 20, settings.deReverb),
          humRemoval: settings.humRemoval50 || beforeDiag.humDetected,
          mouthClickRepair: settings.mouthClickRepair,
          targetLufs,
          ceilingDb,
          polishStrength: 'full',
          heavyNoise: isHeavyNoise,
          abortSignal,
          onProgress: (pct) => {
            onProgress?.(Math.round(8 + (pct / 100) * 84), 'studio_clean', false);
          },
        });
        finalBuffer = fallback.cleaned;
        stats = fallback.stats;
        engineKind = 'studio';
        engineUsedLabel = 'Studio Clean';
        logStage('4. after fallback Studio Clean 3-pass', finalBuffer);
      }
    } else {
      const studioOnly = await runStudioCleanPipeline(ctx, this.buffer, {
        deReverbStrength: Math.max(isHeavyNoise ? 32 : 20, settings.deReverb),
        humRemoval: settings.humRemoval50 || beforeDiag.humDetected,
        mouthClickRepair: settings.mouthClickRepair,
        targetLufs,
        ceilingDb,
        polishStrength: 'full',
        heavyNoise: isHeavyNoise,
        abortSignal,
        onProgress: (pct) => {
          onProgress?.(Math.round(4 + (pct / 100) * 88), 'studio_clean', false);
        },
      });
      finalBuffer = studioOnly.cleaned;
      stats = studioOnly.stats;
      engineKind = 'studio';
      engineUsedLabel = 'Studio Clean';
      logStage('4. after Studio Clean 3-pass', finalBuffer);
    }

    // SELF-CORRECTING MAGIC CLEAN:
    // If loudness-matched pause-frame reduction is still < 6 dB on a noisy/heavy-noise recording,
    // automatically apply a confident non-speech pause-frame gate (-26 dB with 14ms lookahead & smooth ramps)
    // and (when safe) an extra RNNoise pass, then re-measure on the exact same original pause frames!
    if (stats.reductionDb < 6.0 && (isHeavyNoise || stats.beforeRelFloorDb > -24)) {
      selfCorrectedPass = true;
      onProgress?.(93, 'studio_polish', false);

      // Try an extra RNNoise pass only if neural succeeded earlier and hasn't already dropped floor heavily
      if (!usedFallback && tryNeural && rnnoisePasses === 1 && mode === 'auto') {
        try {
          const extraRn = await runRnnoiseDenoise(ctx, finalBuffer, {
            passes: 1,
            abortSignal,
          });
          const beforeLin = Math.pow(10, extraRn.metrics.beforeRmsDb / 20);
          const afterLin = Math.pow(10, extraRn.metrics.afterRmsDb / 20);
          if (extraRn.metrics.afterRmsDb >= -60 && afterLin >= beforeLin * 0.15) {
            finalBuffer = extraRn.buffer;
            rnnoisePasses = (rnnoisePasses ?? 1) + 1;
            logStage('5a. after self-correct RNNoise', finalBuffer, rnnoiseVad);
          }
        } catch {
          // Proceed directly with confident pause-frame gate
        }
      }

      // Strong smooth downward gating on confident non-speech pause regions (-26 dB floor, 14ms lookahead)
      applyConfidentPauseGateInPlace(finalBuffer, this.buffer, {
        attenuationDb: -26,
        rnnoiseVad,
        pauseFraction: 0.22,
      });
      normalizeToLoudnessSpec(finalBuffer, targetLufs, ceilingDb);
      stats = measureNoiseStats(this.buffer, finalBuffer, rnnoiseVad);

      // If still < 8 dB (e.g. very short breaths), deepen confident pause floor slightly to -30 dB
      if (stats.reductionDb < 8.0) {
        applyConfidentPauseGateInPlace(finalBuffer, this.buffer, {
          attenuationDb: -18,
          rnnoiseVad,
          pauseFraction: 0.16,
        });
        normalizeToLoudnessSpec(finalBuffer, targetLufs, ceilingDb);
        stats = measureNoiseStats(this.buffer, finalBuffer, rnnoiseVad);
      }

      logStage('5. after self-correcting pause gate', finalBuffer, rnnoiseVad);
    }

    logStage('6. final buffer (sent to export)', finalBuffer, rnnoiseVad);

    const afterDiag = analyzeVoiceBuffer(finalBuffer);
    const report = buildMagicReport({
      beforeDiag,
      afterDiag,
      stats,
      engineKind,
      engineUsedLabel,
      usedFallback,
      fallbackReason,
      rnnoisePasses,
      rnnoiseFloorDeltaDb,
      selfCorrectedPass,
      durationSec: finalBuffer.duration,
      presetUsed,
    });

    this.cleanedBuffer = finalBuffer;
    this.cleanedPeaks = extractWaveformPeaks(finalBuffer, 200);
    this.studioCleanActive = true;
    this.lastNoiseStats = stats;
    this.recomputeMatchGain();
    this.updateBypassGains();

    onProgress?.(100, 'done', false);

    if (this.isPlaying) {
      const savedOffset = this.getCurrentTime();
      this.offsetSec = savedOffset;
      await this.play();
    }

    return {
      peaks: this.cleanedPeaks,
      stats,
      report,
      afterDiag,
      cleanedBuffer: finalBuffer,
    };
  }

  public async restoreCleanedBuffer(blob: Blob, stats?: NoiseStats | null): Promise<Float32Array | null> {
    if (!this.buffer) return null;
    try {
      const ctx = await this.ensureContext(false);
      const ab = await blob.arrayBuffer();
      const decoded = await ctx.decodeAudioData(ab);
      this.cleanedBuffer = decoded;
      this.cleanedPeaks = extractWaveformPeaks(decoded, 200);
      this.studioCleanActive = true;
      this.lastNoiseStats = stats ?? measureNoiseStats(this.buffer, decoded);
      this.recomputeMatchGain();
      this.updateBypassGains();
      return this.cleanedPeaks;
    } catch {
      return null;
    }
  }

  public clearStudioClean(): void {
    this.studioCleanActive = false;
    this.cleanedBuffer = null;
    this.cleanedPeaks = new Float32Array(0);
    this.lastNoiseStats = null;
    this.matchGainLinear = 1;
    this.updateBypassGains();
    if (this.isPlaying) {
      const savedOffset = this.getCurrentTime();
      this.offsetSec = savedOffset;
      void this.play();
    }
  }

  public getCleanedPeaks(): Float32Array {
    return this.cleanedPeaks;
  }

  public getCleanedBuffer(): AudioBuffer | null {
    return this.cleanedBuffer;
  }

  public isStudioCleanActive(): boolean {
    return this.studioCleanActive && this.cleanedBuffer !== null;
  }

  public getNoiseStats(): NoiseStats | null {
    return this.lastNoiseStats;
  }

  public async loadBgMusicBlob(blob: Blob, resume = false): Promise<number> {
    const ctx = await this.ensureContext(resume);
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    this.bgMusicBuffer = decoded;
    if (this.isPlaying) {
      this.startBgMusic();
    }
    return decoded.duration;
  }

  public clearBgMusic(): void {
    this.killBgMusic();
    this.bgMusicBuffer = null;
  }

  public getBuffer(): AudioBuffer | null {
    return this.buffer;
  }

  public hasBuffer(): boolean {
    return this.buffer !== null;
  }

  public getDuration(): number {
    return this.buffer?.duration ?? 0;
  }

  public getCurrentTime(): number {
    if (!this.buffer) return 0;
    if (!this.isPlaying || !this.ctx) return this.offsetSec;
    const elapsed = (this.ctx.currentTime - this.startTimeCtx) * this.currentPlaybackRate;
    const pos = this.offsetSec + elapsed;
    if (this.loop && this.buffer.duration > 0) {
      return pos % this.buffer.duration;
    }
    return Math.min(this.buffer.duration, pos);
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public setLoop(enabled: boolean): void {
    this.loop = enabled;
    if (this.source) {
      this.source.loop = enabled;
    }
  }

  private recomputeMatchGain(): void {
    if (!this.buffer || !this.cleanedBuffer) {
      this.matchGainLinear = 1;
      return;
    }
    const bLufs = this.lastNoiseStats?.beforeLufs ?? computeApproximateLUFS(this.buffer);
    const aLufs = this.lastNoiseStats?.afterLufs ?? computeApproximateLUFS(this.cleanedBuffer);
    const diffDb = Math.max(-12, Math.min(12, aLufs - bLufs));
    this.matchGainLinear = dbToGain(diffDb);
  }

  private updateBypassGains(): void {
    if (!this.ctx || !this.chain) return;
    const now = this.ctx.currentTime;
    const useMatch = this.loudnessMatchAB && this.studioCleanActive && this.cleanedBuffer !== null;
    const dryTarget = this.bypass ? (useMatch ? this.matchGainLinear : 1) : 0;
    const wetTarget = this.bypass ? 0 : 1;
    // Fast smooth crossfade eliminates clicks when toggling Loudness-matched A/B live
    this.chain.dryBypassGain.gain.setTargetAtTime(dryTarget, now, 0.015);
    this.chain.wetProcessGain.gain.setTargetAtTime(wetTarget, now, 0.015);
  }

  public setLoudnessMatchAB(enabled: boolean): void {
    this.loudnessMatchAB = enabled;
    this.recomputeMatchGain();
    this.updateBypassGains();
  }

  public setBypass(bypass: boolean): void {
    this.bypass = bypass;
    this.updateBypassGains();
  }

  public applySettings(settings: AudioSettings): void {
    this.currentSettings = settings;
    if (!this.ctx || !this.chain) return;
    const c = this.chain;
    const now = this.ctx.currentTime;
    const tc = 0.02;

    // 1. Noise Clean + De-reverb dynamic expansion (disabled when Studio Clean pre-isolated buffer is active)
    const usePreCleaned = this.studioCleanActive && this.cleanedBuffer !== null;
    const cleanNorm = usePreCleaned ? 0 : Math.max(0, Math.min(1, settings.noiseClean / 100));
    const deRevNorm = Math.max(0, Math.min(1, settings.deReverb / 100));
    const combinedGate = usePreCleaned ? 0 : Math.min(1, Math.max(cleanNorm, deRevNorm * 0.72));
    if (c.isWorkletGate) {
      const param = (c.noiseGateNode as AudioWorkletNode).parameters.get('strength');
      param?.setTargetAtTime(combinedGate, now, tc);
    }
    c.preHpf.frequency.setTargetAtTime(usePreCleaned ? 40 : 35 + cleanNorm * 85, now, tc);
    c.deHissShelf.gain.setTargetAtTime(usePreCleaned ? 0 : -cleanNorm * 6.0, now, tc);

    // 2. Low-Cut + Plosive (P/B) low-shelf + Strong De-Reverb boxy/mud EQ dips
    const plosiveNorm = Math.max(0, Math.min(1, settings.plosiveReduce / 100));
    c.lowCut.frequency.setTargetAtTime(
      Math.max(20, Math.min(300, settings.lowCutHz + plosiveNorm * 35)),
      now,
      tc,
    );
    c.plosiveShelf.gain.setTargetAtTime(-plosiveNorm * 10.5, now, tc);
    c.deReverbDip.gain.setTargetAtTime(-deRevNorm * 9.5, now, tc);
    c.deReverbMudDip.gain.setTargetAtTime(-deRevNorm * 5.2, now, tc);
    if (deRevNorm <= 0.01) {
      c.deReverbGainNode.gain.setTargetAtTime(1, now, tc);
    }

    // 2b. 50Hz / 100Hz / 150Hz Hum Notch Filters
    const notchQ = settings.humRemoval50 ? 20 : 0.0001;
    for (const notch of c.humNotches) {
      notch.type = settings.humRemoval50 ? 'notch' : 'allpass';
      notch.Q.setTargetAtTime(notchQ, now, tc);
    }

    // 3. De-Esser
    const deEssNorm = Math.max(0, Math.min(1, settings.deEsser / 100));
    c.deEsserDip.gain.setTargetAtTime(-deEssNorm * 11.5, now, tc);
    c.deEsserShelf.gain.setTargetAtTime(-deEssNorm * 3.8, now, tc);

    // 4. 10-Band EQ
    for (let i = 0; i < c.eqFilters.length; i++) {
      const g = settings.eqBands[i] ?? 0;
      c.eqFilters[i].gain.setTargetAtTime(Math.max(-12, Math.min(12, g)), now, tc);
    }

    // 5. Leveler / Compressor + gentle makeup gain
    const compNorm = Math.max(0, Math.min(1, settings.compressor / 100));
    if (compNorm <= 0.01) {
      c.compressor.ratio.setTargetAtTime(1, now, tc);
      c.compressor.threshold.setTargetAtTime(0, now, tc);
      c.makeupGain.gain.setTargetAtTime(1, now, tc);
    } else {
      c.compressor.threshold.setTargetAtTime(-10 - compNorm * 22, now, tc);
      c.compressor.ratio.setTargetAtTime(1.8 + compNorm * 5.8, now, tc);
      c.compressor.knee.setTargetAtTime(18 - compNorm * 8, now, tc);
      c.makeupGain.gain.setTargetAtTime(dbToGain(compNorm * 6.2), now, tc);
    }

    // 6. Reverb
    const revMixNorm = settings.reverbMode === 'off' ? 0 : Math.max(0, Math.min(1, settings.reverbMix / 100));
    c.reverbWet.gain.setTargetAtTime(revMixNorm * 0.85, now, tc);
    c.reverbDry.gain.setTargetAtTime(1 - revMixNorm * 0.28, now, tc);

    if (settings.reverbMode !== 'off') {
      const roundedDecay = Math.round(settings.reverbDecay * 10) / 10;
      const revKey = `${settings.reverbMode}-${roundedDecay}`;
      if (revKey !== this.lastReverbKey) {
        c.convolver.buffer = createImpulseResponse(this.ctx, settings.reverbMode, roundedDecay);
        this.lastReverbKey = revKey;
      }
    }

    // 7. Delay / Echo
    const delMixNorm = settings.delayEnabled ? Math.max(0, Math.min(1, settings.delayMix / 100)) : 0;
    c.delayNode.delayTime.setTargetAtTime(Math.max(0.05, Math.min(0.95, settings.delayTime)), now, 0.04);
    c.delayFeedback.gain.setTargetAtTime(
      settings.delayEnabled ? Math.min(0.82, settings.delayFeedback / 100) : 0,
      now,
      tc,
    );
    c.delayWet.gain.setTargetAtTime(delMixNorm * 0.8, now, tc);
    c.delayDry.gain.setTargetAtTime(1, now, tc);

    // 8. Output gain
    c.outputGain.gain.setTargetAtTime(dbToGain(settings.outputGainDb), now, tc);

    // 9. Background Music level
    const bgVol = Math.max(0, Math.min(1, settings.bgMusicVolume / 100));
    c.bgMusicGain.gain.setTargetAtTime(this.isPlaying && this.bgMusicBuffer ? bgVol * this.duckGain : 0, now, 0.04);

    // 10. Live Speed & Pitch preview on active source(s)
    const safeSpeed = Math.max(0.8, Math.min(1.5, settings.speed || 1));
    this.currentPlaybackRate = safeSpeed;
    if (this.source) {
      if (this.isPlaying && this.ctx) {
        const playedSoFar = this.offsetSec + (this.ctx.currentTime - this.startTimeCtx) * this.source.playbackRate.value;
        this.offsetSec = playedSoFar;
        this.startTimeCtx = this.ctx.currentTime;
      }
      this.source.playbackRate.setTargetAtTime(safeSpeed, now, 0.02);
      this.source.detune.setTargetAtTime(settings.pitchSemitones * 100, now, 0.02);
    }
    if (this.cleanSource) {
      this.cleanSource.playbackRate.setTargetAtTime(safeSpeed, now, 0.02);
      this.cleanSource.detune.setTargetAtTime(settings.pitchSemitones * 100, now, 0.02);
    }
  }

  public async play(onEnded?: () => void): Promise<void> {
    if (!this.buffer) return;
    const ctx = await this.ensureContext();
    if (!this.chain) return;

    if (this.currentSettings) {
      this.applySettings(this.currentSettings);
    }

    this.killSource();

    const safeSpeed = Math.max(0.8, Math.min(1.5, this.currentSettings?.speed ?? 1));
    const detuneCents = (this.currentSettings?.pitchSemitones ?? 0) * 100;
    this.currentPlaybackRate = safeSpeed;

    if (this.offsetSec >= this.buffer.duration - 0.02) {
      this.offsetSec = 0;
    }
    const startOffset = Math.max(0, Math.min(this.buffer.duration, this.offsetSec));

    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.loop = this.loop;
    src.playbackRate.value = safeSpeed;
    src.detune.value = detuneCents;

    const useDualClean = this.studioCleanActive && this.cleanedBuffer !== null;
    if (useDualClean && this.cleanedBuffer) {
      // Synchronized dual playback: original feeds bypass path, real 2-pass Studio Clean feeds processed path
      src.connect(this.chain.dryBypassGain);

      const cSrc = ctx.createBufferSource();
      cSrc.buffer = this.cleanedBuffer;
      cSrc.loop = this.loop;
      cSrc.playbackRate.value = safeSpeed;
      cSrc.detune.value = detuneCents;
      cSrc.connect(this.chain.cleanInput);
      cSrc.connect(this.chain.preAnalyser);
      this.cleanSource = cSrc;

      this.startTimeCtx = ctx.currentTime;
      this.isPlaying = true;
      this.source = src;
      this.startBgMusic();

      src.onended = () => {
        if (this.source === src && !this.loop) {
          this.isPlaying = false;
          this.offsetSec = 0;
          this.killSource();
          this.killBgMusic();
          onEnded?.();
        }
      };

      const startAt = ctx.currentTime + 0.01;
      src.start(startAt, startOffset);
      cSrc.start(startAt, Math.min(this.cleanedBuffer.duration, startOffset));
      return;
    }

    src.connect(this.chain.input);
    this.startTimeCtx = ctx.currentTime;
    this.isPlaying = true;
    this.source = src;

    this.startBgMusic();

    src.onended = () => {
      if (this.source === src && !this.loop) {
        this.isPlaying = false;
        this.offsetSec = 0;
        this.source = null;
        this.killBgMusic();
        onEnded?.();
      }
    };

    src.start(0, startOffset);
  }

  private startBgMusic(): void {
    this.killBgMusic();
    if (!this.ctx || !this.chain || !this.bgMusicBuffer || !this.isPlaying) return;
    const bgSrc = this.ctx.createBufferSource();
    bgSrc.buffer = this.bgMusicBuffer;
    bgSrc.loop = true;
    bgSrc.connect(this.chain.bgMusicGain);
    const vol = Math.max(0, Math.min(1, (this.currentSettings?.bgMusicVolume ?? 20) / 100));
    this.chain.bgMusicGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.05);
    bgSrc.start(0);
    this.bgMusicSource = bgSrc;
  }

  private killBgMusic(): void {
    if (this.bgMusicSource) {
      try {
        this.bgMusicSource.stop();
        this.bgMusicSource.disconnect();
      } catch {
        // already stopped
      }
      this.bgMusicSource = null;
    }
    if (this.chain && this.ctx) {
      this.chain.bgMusicGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
  }

  public pause(): void {
    if (!this.isPlaying) return;
    this.offsetSec = this.getCurrentTime();
    this.killSource();
    this.killBgMusic();
    this.isPlaying = false;
  }

  public stop(): void {
    this.killSource();
    this.killBgMusic();
    this.isPlaying = false;
    this.offsetSec = 0;
  }

  public async seek(seconds: number, onEnded?: () => void): Promise<void> {
    if (!this.buffer) return;
    const clamped = Math.max(0, Math.min(this.buffer.duration, seconds));
    this.offsetSec = clamped;
    if (this.isPlaying) {
      await this.play(onEnded);
    }
  }

  private killSource(): void {
    if (this.source) {
      try {
        this.source.onended = null;
        this.source.stop();
        this.source.disconnect();
      } catch {
        // Source already stopped
      }
      this.source = null;
    }
    if (this.cleanSource) {
      try {
        this.cleanSource.stop();
        this.cleanSource.disconnect();
      } catch {
        // Source already stopped
      }
      this.cleanSource = null;
    }
  }

  public getMeterData(): MeterData {
    if (!this.chain || !this.isPlaying) {
      return { rmsDb: -60, peakDb: -60, lufsApprox: -60, clipping: false };
    }

    // Live pre-analyser read for fallback noise gate, strong live de-reverb expander, AND auto-ducking
    const hasLiveDeReverb = (this.currentSettings?.deReverb ?? 0) > 1;
    const needPreRead =
      hasLiveDeReverb ||
      (!this.chain.isWorkletGate && this.currentSettings && this.currentSettings.noiseClean > 0) ||
      (this.bgMusicBuffer !== null && this.currentSettings?.bgDucking);

    if (needPreRead && this.ctx) {
      this.chain.preAnalyser.getFloatTimeDomainData(this.preAnalyserData);
      let preSum = 0;
      for (let i = 0; i < this.preAnalyserData.length; i++) {
        preSum += this.preAnalyserData[i] * this.preAnalyserData[i];
      }
      const preRms = Math.sqrt(preSum / this.preAnalyserData.length);

      if (!this.chain.isWorkletGate && !this.studioCleanActive && this.currentSettings && this.currentSettings.noiseClean > 0) {
        const strength = this.currentSettings.noiseClean / 100;
        const thresh = Math.pow(10, (-52 + strength * 26) / 20);
        const floor = Math.pow(10, (-6 - strength * 22) / 20);
        const target = preRms < thresh ? floor + (1 - floor) * Math.max(0, preRms / thresh) : 1;
        this.fallbackGateGain = this.fallbackGateGain * 0.8 + target * 0.2;
        (this.chain.noiseGateNode as GainNode).gain.setTargetAtTime(
          this.fallbackGateGain,
          this.ctx.currentTime,
          0.015,
        );
      }

      // Strongly audible live de-reverb tail suppressor (fast direct vs trailing room decay envelope)
      if (hasLiveDeReverb && this.currentSettings) {
        const revStrength = Math.max(0, Math.min(1, this.currentSettings.deReverb / 100));
        this.deRevFastEnv = preRms > this.deRevFastEnv
          ? this.deRevFastEnv * 0.25 + preRms * 0.75
          : this.deRevFastEnv * 0.65 + preRms * 0.35;
        this.deRevSlowEnv = preRms > this.deRevSlowEnv
          ? this.deRevSlowEnv * 0.82 + preRms * 0.18
          : this.deRevSlowEnv * 0.96 + preRms * 0.04;

        let targetDeRev = 1;
        if (this.deRevSlowEnv > 0.004 && this.deRevFastEnv < this.deRevSlowEnv * 0.92) {
          const ratio = Math.max(0, Math.min(1, this.deRevFastEnv / (this.deRevSlowEnv + 1e-5)));
          const minFloor = Math.pow(10, (-4 - revStrength * 26) / 20); // up to -30 dB tail cut at 100%
          const shaped = Math.pow(ratio, 1.2 + revStrength * 3.2);
          targetDeRev = minFloor + (1 - minFloor) * shaped;
        }
        this.deRevGain = targetDeRev < this.deRevGain
          ? this.deRevGain * 0.58 + targetDeRev * 0.42
          : this.deRevGain * 0.72 + targetDeRev * 0.28;
        this.chain.deReverbGainNode.gain.setTargetAtTime(this.deRevGain, this.ctx.currentTime, 0.012);
      }

      // Live auto-ducking of background music when voice plays
      if (this.bgMusicBuffer && this.currentSettings) {
        const vol = Math.max(0, Math.min(1, this.currentSettings.bgMusicVolume / 100));
        let targetDuck = 1;
        if (this.currentSettings.bgDucking && preRms > 0.025) {
          const presence = Math.min(1, (preRms - 0.025) / 0.12);
          const duckDepth = Math.max(0, Math.min(0.92, (this.currentSettings.bgDuckAmount / 100) * 0.9));
          targetDuck = 1 - presence * duckDepth;
        }
        this.duckGain = targetDuck < this.duckGain
          ? this.duckGain * 0.72 + targetDuck * 0.28
          : this.duckGain * 0.94 + targetDuck * 0.06;
        this.chain.bgMusicGain.gain.setTargetAtTime(vol * this.duckGain, this.ctx.currentTime, 0.025);
      }
    }

    this.chain.analyser.getFloatTimeDomainData(this.analyserData);
    let sumSq = 0;
    let maxAbs = 0;
    for (let i = 0; i < this.analyserData.length; i++) {
      const s = this.analyserData[i];
      sumSq += s * s;
      const a = Math.abs(s);
      if (a > maxAbs) maxAbs = a;
    }
    const rms = Math.sqrt(sumSq / this.analyserData.length);
    const rmsDb = gainToDb(rms);
    const instPeakDb = gainToDb(maxAbs);

    const now = performance.now();
    if (instPeakDb >= this.peakHoldDb || now - this.peakHoldTime > 1200) {
      this.peakHoldDb = instPeakDb;
      this.peakHoldTime = now;
    } else {
      this.peakHoldDb = Math.max(instPeakDb, this.peakHoldDb - 0.35);
    }

    // Approximate short-term LUFS from RMS dBFS with subtle K-weighting offset
    const lufsApprox = rmsDb <= -58 ? -60 : Math.min(0, rmsDb + 0.6);

    return {
      rmsDb,
      peakDb: this.peakHoldDb,
      lufsApprox,
      clipping: maxAbs >= 0.98,
    };
  }

  /**
   * Renders a given AudioBuffer through the full Saaf Awaz chain offline.
   */
  public async renderBufferOffline(
    sourceBuffer: AudioBuffer,
    settings: AudioSettings,
    onProgress?: (pct: number) => void,
    applyTrim = true,
    opts?: {
      alreadyStudioCleaned?: boolean;
      fillerRegions?: SilenceRegion[];
    },
  ): Promise<{ buffer: AudioBuffer; beforeLufs: number; afterLufs: number; noiseStats: NoiseStats }> {
    onProgress?.(6);
    const sampleRate = sourceBuffer.sampleRate;
    const utilCtx = new OfflineAudioContext(1, 1, sampleRate);

    // 1. Optional Filler-Word Cut ("um", "uh") using timed transcript regions
    let stageBuf = sourceBuffer;
    if (settings.removeFillerWords && opts?.fillerRegions && opts.fillerRegions.length > 0) {
      stageBuf = cutRegionsWithCrossfade(utilCtx, stageBuf, opts.fillerRegions);
    }

    // 2. Trim + Auto Silence Removal
    const editedBuffer = applyTrim
      ? applyTrimAndSilenceRemoval(
          utilCtx,
          stageBuf,
          settings.trimStart,
          settings.trimEnd,
          settings.silenceRemove,
          settings.silenceSensitivity,
        )
      : applyTrimAndSilenceRemoval(
          utilCtx,
          stageBuf,
          0,
          0,
          settings.silenceRemove,
          settings.silenceSensitivity,
        );

    onProgress?.(16);

    // 3. Optional Mouth-Click / Pop transient repair
    let repairedBuffer = editedBuffer;
    if (settings.mouthClickRepair && !opts?.alreadyStudioCleaned) {
      repairedBuffer = applyMouthClickRepair(utilCtx, editedBuffer, 0.85);
    }

    // 4. Noise Gate (skip if Studio Clean 2-pass STFT buffer is already used)
    let cleanInputBuf = opts?.alreadyStudioCleaned
      ? repairedBuffer
      : applyNoiseGateToBuffer(utilCtx, repairedBuffer, settings.noiseClean);
    onProgress?.(28);

    // 5. Real STFT Spectral Late-Reverb Suppression (0 vs 100 produces unmistakably audible difference)
    if (settings.deReverb > 1 && !opts?.alreadyStudioCleaned) {
      cleanInputBuf = await applySpectralDeReverb(utilCtx, cleanInputBuf, settings.deReverb, (p) => {
        onProgress?.(28 + Math.round(p * 0.16));
      });
    }
    onProgress?.(44);

    const tailSeconds = settings.reverbMode !== 'off'
      ? Math.min(3.5, settings.reverbDecay * 0.7)
      : settings.delayEnabled
      ? Math.min(2.0, settings.delayTime * 3)
      : 0.12;

    const totalFrames = Math.ceil(cleanInputBuf.length + tailSeconds * sampleRate);
    const outChannels = Math.max(cleanInputBuf.numberOfChannels, settings.reverbMode !== 'off' ? 2 : 1);
    const offlineCtx = new OfflineAudioContext(outChannels, totalFrames, sampleRate);

    const src = offlineCtx.createBufferSource();
    src.buffer = cleanInputBuf;

    const cleanNorm = opts?.alreadyStudioCleaned ? 0 : Math.max(0, Math.min(1, settings.noiseClean / 100));
    const preHpf = offlineCtx.createBiquadFilter();
    preHpf.type = 'highpass';
    preHpf.frequency.value = opts?.alreadyStudioCleaned ? 40 : 35 + cleanNorm * 85;
    preHpf.Q.value = 0.707;

    const deHissShelf = offlineCtx.createBiquadFilter();
    deHissShelf.type = 'highshelf';
    deHissShelf.frequency.value = 6500;
    deHissShelf.gain.value = opts?.alreadyStudioCleaned ? 0 : -cleanNorm * 6.0;

    const plosiveNorm = Math.max(0, Math.min(1, settings.plosiveReduce / 100));
    const lowCut = offlineCtx.createBiquadFilter();
    lowCut.type = 'highpass';
    lowCut.frequency.value = Math.max(20, Math.min(300, settings.lowCutHz + plosiveNorm * 35));
    lowCut.Q.value = 0.72;

    const humNotches = [50, 100, 150].map((freq) => {
      const f = offlineCtx.createBiquadFilter();
      f.type = settings.humRemoval50 ? 'notch' : 'allpass';
      f.frequency.value = freq;
      f.Q.value = settings.humRemoval50 ? 20 : 0.0001;
      return f;
    });

    const plosiveShelf = offlineCtx.createBiquadFilter();
    plosiveShelf.type = 'lowshelf';
    plosiveShelf.frequency.value = 115;
    plosiveShelf.gain.value = -plosiveNorm * 10.5;

    const deRevNorm = Math.max(0, Math.min(1, settings.deReverb / 100));
    const deReverbMudDip = offlineCtx.createBiquadFilter();
    deReverbMudDip.type = 'peaking';
    deReverbMudDip.frequency.value = 240;
    deReverbMudDip.Q.value = 1.2;
    deReverbMudDip.gain.value = -deRevNorm * 5.2;

    const deReverbDip = offlineCtx.createBiquadFilter();
    deReverbDip.type = 'peaking';
    deReverbDip.frequency.value = 460;
    deReverbDip.Q.value = 1.4;
    deReverbDip.gain.value = -deRevNorm * 9.5;

    const deEssNorm = Math.max(0, Math.min(1, settings.deEsser / 100));
    const deEsserDip = offlineCtx.createBiquadFilter();
    deEsserDip.type = 'peaking';
    deEsserDip.frequency.value = 6500;
    deEsserDip.Q.value = 2.8;
    deEsserDip.gain.value = -deEssNorm * 11.5;

    const deEsserShelf = offlineCtx.createBiquadFilter();
    deEsserShelf.type = 'highshelf';
    deEsserShelf.frequency.value = 8200;
    deEsserShelf.gain.value = -deEssNorm * 3.8;

    const eqFilters = EQ_FREQUENCIES.map((freq, idx) => {
      const f = offlineCtx.createBiquadFilter();
      f.type = 'peaking';
      f.frequency.value = freq;
      f.Q.value = idx === 0 || idx === EQ_FREQUENCIES.length - 1 ? 1.1 : 1.4;
      f.gain.value = Math.max(-12, Math.min(12, settings.eqBands[idx] ?? 0));
      return f;
    });

    const compNorm = Math.max(0, Math.min(1, settings.compressor / 100));
    const compressor = offlineCtx.createDynamicsCompressor();
    if (compNorm <= 0.01) {
      compressor.ratio.value = 1;
      compressor.threshold.value = 0;
    } else {
      compressor.threshold.value = -10 - compNorm * 22;
      compressor.ratio.value = 1.8 + compNorm * 5.8;
      compressor.knee.value = 18 - compNorm * 8;
    }
    compressor.attack.value = 0.008;
    compressor.release.value = 0.16;

    const makeupGain = offlineCtx.createGain();
    makeupGain.gain.value = compNorm <= 0.01 ? 1 : dbToGain(compNorm * 6.2);

    const reverbDry = offlineCtx.createGain();
    const reverbWet = offlineCtx.createGain();
    const revMixNorm = settings.reverbMode === 'off' ? 0 : Math.max(0, Math.min(1, settings.reverbMix / 100));
    reverbDry.gain.value = 1 - revMixNorm * 0.28;
    reverbWet.gain.value = revMixNorm * 0.85;
    const reverbSum = offlineCtx.createGain();

    const delayDry = offlineCtx.createGain();
    const delayWet = offlineCtx.createGain();
    const delMixNorm = settings.delayEnabled ? Math.max(0, Math.min(1, settings.delayMix / 100)) : 0;
    delayDry.gain.value = 1;
    delayWet.gain.value = delMixNorm * 0.8;
    const delaySum = offlineCtx.createGain();

    const outputGain = offlineCtx.createGain();
    outputGain.gain.value = dbToGain(settings.outputGainDb);

    // Wire graph
    src.connect(preHpf);
    preHpf.connect(deHissShelf);
    deHissShelf.connect(lowCut);

    let chainNode: AudioNode = lowCut;
    for (const notch of humNotches) {
      chainNode.connect(notch);
      chainNode = notch;
    }
    chainNode.connect(plosiveShelf);
    plosiveShelf.connect(deReverbMudDip);
    deReverbMudDip.connect(deReverbDip);
    deReverbDip.connect(deEsserDip);
    deEsserDip.connect(deEsserShelf);

    let last: AudioNode = deEsserShelf;
    for (const eq of eqFilters) {
      last.connect(eq);
      last = eq;
    }
    last.connect(compressor);
    compressor.connect(makeupGain);

    makeupGain.connect(reverbDry);
    reverbDry.connect(reverbSum);
    if (revMixNorm > 0 && settings.reverbMode !== 'off') {
      const convolver = offlineCtx.createConvolver();
      convolver.normalize = true;
      convolver.buffer = createImpulseResponse(offlineCtx, settings.reverbMode as ReverbMode, settings.reverbDecay);
      makeupGain.connect(convolver);
      convolver.connect(reverbWet);
      reverbWet.connect(reverbSum);
    }

    reverbSum.connect(delayDry);
    delayDry.connect(delaySum);
    if (delMixNorm > 0 && settings.delayEnabled) {
      const delayNode = offlineCtx.createDelay(1.2);
      delayNode.delayTime.value = Math.max(0.05, Math.min(0.95, settings.delayTime));
      const delayDamp = offlineCtx.createBiquadFilter();
      delayDamp.type = 'lowpass';
      delayDamp.frequency.value = 3800;
      const delayFeedback = offlineCtx.createGain();
      delayFeedback.gain.value = Math.min(0.82, settings.delayFeedback / 100);
      reverbSum.connect(delayNode);
      delayNode.connect(delayDamp);
      delayDamp.connect(delayFeedback);
      delayFeedback.connect(delayNode);
      delayDamp.connect(delayWet);
      delayWet.connect(delaySum);
    }

    delaySum.connect(outputGain);
    outputGain.connect(offlineCtx.destination);

    src.start(0);
    onProgress?.(54);
    let rendered = await offlineCtx.startRendering();
    onProgress?.(72);

    // 6. Speed & Pitch (WSOLA-lite time-stretch + resampling)
    if (Math.abs(settings.speed - 1.0) >= 0.015 || Math.abs(settings.pitchSemitones) >= 0.05) {
      rendered = applyPitchAndSpeed(offlineCtx, rendered, settings.speed, settings.pitchSemitones);
    }
    onProgress?.(84);

    // 7. Mix looped Background Music with Auto-Ducking
    if (this.bgMusicBuffer && settings.bgMusicVolume > 0) {
      rendered = mixBackgroundMusicWithDucking(
        offlineCtx,
        rendered,
        this.bgMusicBuffer,
        settings.bgMusicVolume,
        settings.bgDucking,
        settings.bgDuckAmount,
      );
    }
    onProgress?.(91);

    // 8. Platform Loudness Normalization (YouTube/Spotify -14, Podcast -16, Audible -18, Off) + 4x True-Peak Limiter
    const spec = LOUDNESS_PROFILES[settings.loudnessProfile] ?? LOUDNESS_PROFILES.youtube;
    const { beforeLufs, afterLufs } = normalizeToLoudnessSpec(
      rendered,
      spec.targetLufs,
      spec.ceilingDb,
    );

    const noiseStats = this.lastNoiseStats && opts?.alreadyStudioCleaned
      ? { ...this.lastNoiseStats, beforeLufs, afterLufs }
      : measureNoiseStats(editedBuffer, rendered);
    onProgress?.(100);

    return { buffer: rendered, beforeLufs, afterLufs, noiseStats };
  }

  public async renderOffline(
    settings: AudioSettings,
    onProgress?: (pct: number) => void,
    fillerRegions?: SilenceRegion[],
  ): Promise<{ buffer: AudioBuffer; beforeLufs: number; afterLufs: number; noiseStats: NoiseStats }> {
    if (!this.buffer) {
      throw new Error('No audio loaded');
    }
    const useCleaned = this.studioCleanActive && this.cleanedBuffer !== null;
    const input = useCleaned && this.cleanedBuffer ? this.cleanedBuffer : this.buffer;
    return this.renderBufferOffline(input, settings, onProgress, true, {
      alreadyStudioCleaned: useCleaned,
      fillerRegions,
    });
  }

  /**
   * Decodes and renders a single batch file independently without disturbing the main loaded file.
   */
  public async renderBatchFile(
    file: File,
    settings: AudioSettings,
    onProgress?: (pct: number) => void,
  ): Promise<AudioBuffer> {
    const ctx = await this.ensureContext(false);
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    const res = await this.renderBufferOffline(decoded, settings, onProgress, false);
    return res.buffer;
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.chain = null;
    }
  }
}

/**
 * Client wrapper that lazily spawns the RNNoise Web Worker, resamples audio cleanly
 * to/from 48 kHz using the browser's native anti-aliased OfflineAudioContext resampler,
 * enforces timeout/abort safety, and returns clean errors so callers can gracefully
 * fall back to pure-JS Studio Clean DSP.
 */

const RNNOISE_SAMPLE_RATE = 48000;
const INIT_TIMEOUT_MS = 25000;

interface WorkerStageMsg {
  type: 'stage';
  requestId: number;
  stage: 'loading' | 'processing';
  progress: number;
}

interface WorkerDoneMsg {
  type: 'done';
  requestId: number;
  channels: Float32Array[];
  avgVad: number;
  vadProbs: Float32Array;
  passes: number;
}

interface WorkerErrorMsg {
  type: 'error';
  requestId: number;
  message: string;
}

interface WorkerCancelledMsg {
  type: 'cancelled';
  requestId: number;
}

type WorkerMsg = WorkerStageMsg | WorkerDoneMsg | WorkerErrorMsg | WorkerCancelledMsg;

let workerInstance: Worker | null = null;
let nextRequestId = 1;

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(new URL('./rnnoiseWorker.ts', import.meta.url), {
      type: 'module',
    });
  }
  return workerInstance;
}

function disposeWorker(): void {
  if (workerInstance) {
    try {
      workerInstance.terminate();
    } catch {
      // ignore
    }
    workerInstance = null;
  }
}

async function resampleBuffer(
  source: AudioBuffer,
  targetRate: number,
): Promise<AudioBuffer> {
  if (source.sampleRate === targetRate) return source;
  const targetLen = Math.max(1, Math.ceil(source.duration * targetRate));
  const OfflineCtx = window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const offline = new OfflineCtx(source.numberOfChannels, targetLen, targetRate);
  const srcNode = offline.createBufferSource();
  srcNode.buffer = source;
  srcNode.connect(offline.destination);
  srcNode.start(0);
  return offline.startRendering();
}

export interface RnnoiseProgressInfo {
  stage: 'loading' | 'processing';
  progress: number;
}

export interface RnnoiseStageMetrics {
  beforeRmsDb: number;
  afterRmsDb: number;
  beforePeakDb: number;
  afterPeakDb: number;
  beforeFloorDb: number;
  afterFloorDb: number;
  floorDeltaDb: number;
  avgVad: number;
  passes: number;
}

function measureRnnoiseStageMetrics(
  original: AudioBuffer,
  denoised: AudioBuffer,
  avgVad: number,
  passes: number,
): RnnoiseStageMetrics {
  const sr = original.sampleRate;
  const oCh = original.getChannelData(0);
  const dCh = denoised.getChannelData(0);
  const maxLen = Math.min(oCh.length, dCh.length);
  const winSize = Math.max(1, Math.floor(sr * 0.08)); // 80ms paired pause frames

  let oAllSq = 0;
  let dAllSq = 0;
  let oPeak = 0;
  let dPeak = 0;
  const frames: Array<{ oRms: number; dRms: number }> = [];

  for (let start = 0; start + winSize <= maxLen; start += winSize) {
    let oSq = 0;
    let dSq = 0;
    for (let i = start; i < start + winSize; i++) {
      const ov = oCh[i];
      const dv = dCh[i];
      oSq += ov * ov;
      dSq += dv * dv;
      const ao = Math.abs(ov);
      const ad = Math.abs(dv);
      if (ao > oPeak) oPeak = ao;
      if (ad > dPeak) dPeak = ad;
    }
    oAllSq += oSq;
    dAllSq += dSq;
    const oRms = Math.sqrt(oSq / winSize);
    const dRms = Math.sqrt(dSq / winSize);
    if (oRms > 1e-6) {
      frames.push({ oRms, dRms });
    }
  }

  const totalCount = Math.max(1, Math.floor(maxLen / winSize) * winSize);
  const beforeRmsDb = Math.max(-90, 20 * Math.log10(Math.max(1e-5, Math.sqrt(oAllSq / totalCount))));
  const afterRmsDb = Math.max(-90, 20 * Math.log10(Math.max(1e-5, Math.sqrt(dAllSq / totalCount))));
  const beforePeakDb = Math.max(-90, 20 * Math.log10(Math.max(1e-5, oPeak)));
  const afterPeakDb = Math.max(-90, 20 * Math.log10(Math.max(1e-5, dPeak)));

  let beforeFloorDb = beforeRmsDb;
  let afterFloorDb = afterRmsDb;
  if (frames.length > 0) {
    frames.sort((a, b) => a.oRms - b.oRms);
    const qCount = Math.max(1, Math.floor(frames.length * 0.08)); // lowest 8% pause frames
    let oFloorSq = 0;
    let dFloorSq = 0;
    for (let i = 0; i < qCount; i++) {
      oFloorSq += frames[i].oRms * frames[i].oRms;
      dFloorSq += frames[i].dRms * frames[i].dRms;
    }
    beforeFloorDb = Math.max(-90, 20 * Math.log10(Math.max(1e-5, Math.sqrt(oFloorSq / qCount))));
    afterFloorDb = Math.max(-90, 20 * Math.log10(Math.max(1e-5, Math.sqrt(dFloorSq / qCount))));
  }

  return {
    beforeRmsDb,
    afterRmsDb,
    beforePeakDb,
    afterPeakDb,
    beforeFloorDb,
    afterFloorDb,
    floorDeltaDb: beforeFloorDb - afterFloorDb,
    avgVad,
    passes,
  };
}

export async function runRnnoiseDenoise(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  options?: {
    passes?: 1 | 2;
    onProgress?: (info: RnnoiseProgressInfo) => void;
    abortSignal?: AbortSignal;
  },
): Promise<{ buffer: AudioBuffer; metrics: RnnoiseStageMetrics; vadProbs: Float32Array }> {
  if (typeof Worker === 'undefined') {
    throw new Error('Web Workers are unavailable in this browser');
  }
  if (typeof WebAssembly === 'undefined') {
    throw new Error('WebAssembly is unavailable in this browser');
  }
  if (options?.abortSignal?.aborted) {
    throw new DOMException('Cancelled', 'AbortError');
  }

  const passes: 1 | 2 = options?.passes === 2 ? 2 : 1;
  options?.onProgress?.({ stage: 'loading', progress: 2 });

  // Resample to RNNoise's native 48 kHz using high-quality OfflineAudioContext resampler
  const work48k = await resampleBuffer(source, RNNOISE_SAMPLE_RATE);
  if (options?.abortSignal?.aborted) {
    throw new DOMException('Cancelled', 'AbortError');
  }

  const chCount = work48k.numberOfChannels;
  const chCopies: Float32Array[] = [];
  for (let ch = 0; ch < chCount; ch++) {
    chCopies.push(new Float32Array(work48k.getChannelData(ch)));
  }

  const requestId = nextRequestId++;
  const worker = getWorker();

  const workerResult = await new Promise<{
    channels: Float32Array[];
    avgVad: number;
    vadProbs: Float32Array;
    passes: number;
  }>((resolve, reject) => {
    let settled = false;
    let initTimer: number | null = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        disposeWorker();
        reject(new Error('Smart neural cleaner timed out while loading'));
      }
    }, INIT_TIMEOUT_MS);

    const onAbort = () => {
      if (settled) return;
      settled = true;
      try {
        worker.postMessage({ type: 'cancel', requestId });
      } catch {
        // ignore
      }
      cleanup();
      reject(new DOMException('Cancelled', 'AbortError'));
    };

    const onMessage = (event: MessageEvent<WorkerMsg>) => {
      const msg = event.data;
      if (!msg || msg.requestId !== requestId) return;

      if (msg.type === 'stage') {
        if (msg.stage === 'processing' && initTimer !== null) {
          window.clearTimeout(initTimer);
          initTimer = null;
        }
        options?.onProgress?.({ stage: msg.stage, progress: msg.progress });
      } else if (msg.type === 'done') {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({
          channels: msg.channels,
          avgVad: msg.avgVad,
          vadProbs: msg.vadProbs,
          passes: msg.passes,
        });
      } else if (msg.type === 'cancelled') {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new DOMException('Cancelled', 'AbortError'));
      } else if (msg.type === 'error') {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(msg.message || 'RNNoise worker error'));
      }
    };

    const onError = (err: ErrorEvent) => {
      if (settled) return;
      settled = true;
      cleanup();
      disposeWorker();
      reject(new Error(err.message || 'Failed to start neural cleaner worker'));
    };

    const cleanup = () => {
      if (initTimer !== null) {
        window.clearTimeout(initTimer);
        initTimer = null;
      }
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      options?.abortSignal?.removeEventListener('abort', onAbort);
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    options?.abortSignal?.addEventListener('abort', onAbort, { once: true });

    const transfers = chCopies.map((c) => c.buffer);
    worker.postMessage({ type: 'process', requestId, channels: chCopies, passes }, transfers);
  });

  // Pack denoised 48 kHz channels back into an AudioBuffer and resample to source rate if needed
  const denoised48k = ctx.createBuffer(chCount, workerResult.channels[0].length, RNNOISE_SAMPLE_RATE);
  for (let ch = 0; ch < chCount; ch++) {
    denoised48k.getChannelData(ch).set(workerResult.channels[ch]);
  }

  // RNNoise adds tiny ~10ms lookahead delay; keep exact sample length aligned with original
  const resampled = await resampleBuffer(denoised48k, source.sampleRate);
  let outputBuffer = resampled;
  if (resampled.length !== source.length) {
    const aligned = ctx.createBuffer(chCount, source.length, source.sampleRate);
    for (let ch = 0; ch < chCount; ch++) {
      const srcArr = resampled.getChannelData(ch);
      const dstArr = aligned.getChannelData(ch);
      const copyLen = Math.min(srcArr.length, dstArr.length);
      dstArr.set(srcArr.subarray(0, copyLen));
    }
    outputBuffer = aligned;
  }

  const metrics = measureRnnoiseStageMetrics(source, outputBuffer, workerResult.avgVad, workerResult.passes);
  console.info('[SaafAwaz:RNNoise]', {
    channels: chCount,
    sampleRate: source.sampleRate,
    passes: metrics.passes,
    avgVad: Number(metrics.avgVad.toFixed(3)),
    beforeRmsDb: Number(metrics.beforeRmsDb.toFixed(1)),
    afterRmsDb: Number(metrics.afterRmsDb.toFixed(1)),
    beforePeakDb: Number(metrics.beforePeakDb.toFixed(1)),
    afterPeakDb: Number(metrics.afterPeakDb.toFixed(1)),
    beforePauseFloorDb: Number(metrics.beforeFloorDb.toFixed(1)),
    afterPauseFloorDb: Number(metrics.afterFloorDb.toFixed(1)),
    pauseFloorDeltaDb: Number(metrics.floorDeltaDb.toFixed(1)),
    delayCompensatedMs: 20 * metrics.passes,
  });

  return { buffer: outputBuffer, metrics, vadProbs: workerResult.vadProbs };
}

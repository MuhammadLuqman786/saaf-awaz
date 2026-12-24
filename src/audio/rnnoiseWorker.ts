/// <reference lib="webworker" />
/**
 * Dedicated ES Web Worker that lazily loads @shiguredo/rnnoise-wasm (RNNoise neural network)
 * and runs 48 kHz, 480-sample frame denoising per channel without freezing the UI thread.
 * RNNoise expects 16-bit PCM range floats (-32768..+32767); scaling happens explicitly here.
 */

import type { Rnnoise, DenoiseState } from '@shiguredo/rnnoise-wasm';

interface ProcessRequest {
  type: 'process';
  requestId: number;
  channels: Float32Array[];
  passes?: 1 | 2;
}

interface CancelRequest {
  type: 'cancel';
  requestId: number;
}

type WorkerRequest = ProcessRequest | CancelRequest;

type WorkerResponse =
  | { type: 'stage'; requestId: number; stage: 'loading' | 'processing'; progress: number }
  | {
      type: 'done';
      requestId: number;
      channels: Float32Array[];
      avgVad: number;
      vadProbs: Float32Array;
      passes: number;
    }
  | { type: 'cancelled'; requestId: number }
  | { type: 'error'; requestId: number; message: string };

const PCM_SCALE = 32767;
const INV_PCM_SCALE = 1 / 32767;

let rnnoisePromise: Promise<Rnnoise> | null = null;
const cancelledIds = new Set<number>();

async function ensureRnnoise(): Promise<Rnnoise> {
  if (!rnnoisePromise) {
    rnnoisePromise = (async () => {
      const mod = await import('@shiguredo/rnnoise-wasm');
      return mod.Rnnoise.load();
    })();
  }
  try {
    return await rnnoisePromise;
  } catch (err) {
    rnnoisePromise = null;
    throw err;
  }
}

function send(msg: WorkerResponse, transfer?: Transferable[]): void {
  if (transfer && transfer.length > 0) {
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg, transfer);
  } else {
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg);
  }
}

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const data = event.data;
  if (!data) return;

  if (data.type === 'cancel') {
    cancelledIds.add(data.requestId);
    return;
  }

  if (data.type === 'process') {
    void handleProcess(data);
  }
});

async function handleProcess(req: ProcessRequest): Promise<void> {
  const { requestId, channels } = req;
  if (cancelledIds.has(requestId)) {
    cancelledIds.delete(requestId);
    send({ type: 'cancelled', requestId });
    return;
  }

  try {
    send({ type: 'stage', requestId, stage: 'loading', progress: 5 });
    const rnnoise = await ensureRnnoise();

    if (cancelledIds.has(requestId)) {
      cancelledIds.delete(requestId);
      send({ type: 'cancelled', requestId });
      return;
    }

    const frameSize = rnnoise.frameSize || 480;
    // RNNoise has ~2 frames (960 samples = 20ms at 48kHz) of internal group delay per pass.
    // Compensating this delay keeps cleaned audio sample-aligned with original pause timestamps!
    const delaySamples = frameSize * 2;
    const chCount = channels.length;
    const passes: 1 | 2 = req.passes === 2 ? 2 : 1;
    const outputs: Float32Array[] = [];
    const totalSamples = channels.reduce((sum, ch) => sum + ch.length, 0) * passes;
    let processedSamples = 0;
    let lastReportedPct = -1;
    let vadSum = 0;
    let vadCount = 0;
    const ch0Len = channels[0]?.length ?? 0;
    const ch0Frames = Math.ceil(ch0Len / frameSize);
    const vadProbs = new Float32Array(ch0Frames);

    for (let ch = 0; ch < chCount; ch++) {
      let current = channels[ch];
      const len = current.length;

      for (let pass = 0; pass < passes; pass++) {
        const paddedLen = len + delaySamples;
        const totalFrames = Math.ceil(paddedLen / frameSize);
        const dst = new Float32Array(len);
        const frame = new Float32Array(frameSize);
        const denoiseState: DenoiseState = rnnoise.createDenoiseState();

        try {
          // Process 240 frames (~2.4s audio) per tick so cancel messages can interrupt promptly
          const chunkFrames = 240;

          for (let f = 0; f < totalFrames; f++) {
            if (f > 0 && f % chunkFrames === 0) {
              // Yield to event loop so cancel requests are handled immediately
              await new Promise((r) => setTimeout(r, 0));
              if (cancelledIds.has(requestId)) {
                cancelledIds.delete(requestId);
                send({ type: 'cancelled', requestId });
                return;
              }
            }

            const start = f * frameSize;
            for (let i = 0; i < frameSize; i++) {
              const idx = start + i;
              if (idx < len) {
                const s = current[idx];
                frame[i] = Math.max(-1, Math.min(1, s)) * PCM_SCALE;
              } else {
                frame[i] = 0;
              }
            }

            const vad = denoiseState.processFrame(frame);
            if (ch === 0 && pass === 0 && f < vadProbs.length && Number.isFinite(vad)) {
              vadProbs[f] = vad;
              vadSum += vad;
              vadCount += 1;
            }

            // Write back shifted left by delaySamples so output aligns with original timestamps
            for (let i = 0; i < frameSize; i++) {
              const outIdx = start + i - delaySamples;
              if (outIdx >= 0 && outIdx < len) {
                const y = frame[i] * INV_PCM_SCALE;
                dst[outIdx] = Number.isFinite(y) ? Math.max(-1, Math.min(1, y)) : 0;
              }
            }

            processedSamples += Math.min(frameSize, Math.max(0, len - start));
            if (f % 64 === 0 || f === totalFrames - 1) {
              const pct = totalSamples > 0
                ? Math.min(99, Math.round(10 + (processedSamples / totalSamples) * 89))
                : 99;
              if (pct !== lastReportedPct) {
                lastReportedPct = pct;
                send({ type: 'stage', requestId, stage: 'processing', progress: pct });
              }
            }
          }
        } finally {
          denoiseState.destroy();
        }

        current = dst;
      }

      outputs.push(current);
    }

    const avgVad = vadCount > 0 ? vadSum / vadCount : 0;
    send({ type: 'stage', requestId, stage: 'processing', progress: 100 });
    const transfers: Transferable[] = outputs.map((arr) => arr.buffer);
    transfers.push(vadProbs.buffer);
    send({ type: 'done', requestId, channels: outputs, avgVad, vadProbs, passes }, transfers);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'RNNoise neural processing failed';
    send({ type: 'error', requestId, message });
  }
}

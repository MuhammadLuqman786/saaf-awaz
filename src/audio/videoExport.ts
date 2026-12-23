export interface VideoExportResult {
  blob: Blob;
  mimeType: string;
  extension: 'mp4' | 'webm';
  codecLabel: string;
}

/**
 * Picks the best genuinely supported MediaRecorder video+audio MIME type.
 * Prefers MP4 when the browser supports recording it; otherwise honestly returns WebM.
 */
export function pickSupportedVideoMime(): {
  mimeType: string;
  extension: 'mp4' | 'webm';
  codecLabel: string;
} | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm'; codecLabel: string }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4', codecLabel: 'MP4 (H.264/AAC)' },
    { mimeType: 'video/mp4', extension: 'mp4', codecLabel: 'MP4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm', codecLabel: 'WebM (VP9/Opus)' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm', codecLabel: 'WebM (VP8/Opus)' },
    { mimeType: 'video/webm', extension: 'webm', codecLabel: 'WebM' },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    } catch {
      // continue checking
    }
  }
  return null;
}

/**
 * Exports a video Blob paired with a cleaned AudioBuffer in real time via Canvas + Web Audio + MediaRecorder.
 * Honestly reports actual recorded format (MP4 if supported, otherwise WebM).
 */
export async function exportCleanedVideo(params: {
  videoUrl: string;
  cleanedAudio: AudioBuffer;
  onProgress: (pct: number) => void;
  abortSignal?: AbortSignal;
}): Promise<VideoExportResult> {
  const format = pickSupportedVideoMime();
  if (!format) {
    throw new Error('This browser does not support video recording via MediaRecorder. Please export the cleaned audio (WAV/MP3) instead.');
  }

  const videoEl = document.createElement('video');
  videoEl.src = params.videoUrl;
  videoEl.muted = true;
  videoEl.playsInline = true;
  videoEl.crossOrigin = 'anonymous';

  await new Promise<void>((resolve, reject) => {
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      cleanup();
      reject(new Error('Could not read the source video for export.'));
    };
    const cleanup = () => {
      videoEl.removeEventListener('loadedmetadata', onLoaded);
      videoEl.removeEventListener('error', onErr);
    };
    videoEl.addEventListener('loadedmetadata', onLoaded);
    videoEl.addEventListener('error', onErr);
    videoEl.load();
  });

  const width = Math.max(320, Math.min(1920, videoEl.videoWidth || 1280));
  const height = Math.max(180, Math.min(1080, videoEl.videoHeight || 720));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx2d = canvas.getContext('2d');
  if (!ctx2d) {
    throw new Error('Canvas 2D context is unavailable in this browser.');
  }

  const canvasStream = canvas.captureStream(30);
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx({ sampleRate: params.cleanedAudio.sampleRate });
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }

  const dest = audioCtx.createMediaStreamDestination();
  const src = audioCtx.createBufferSource();
  src.buffer = params.cleanedAudio;
  src.connect(dest);

  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(combinedStream, {
    mimeType: format.mimeType,
    videoBitsPerSecond: width >= 1280 ? 3_500_000 : 2_000_000,
    audioBitsPerSecond: 192_000,
  });

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const duration = Math.max(0.2, Math.min(videoEl.duration || params.cleanedAudio.duration, params.cleanedAudio.duration));
  let rafId = 0;
  let stopped = false;

  const stopAll = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(rafId);
    try {
      videoEl.pause();
    } catch {
      // ignore
    }
    try {
      src.stop();
    } catch {
      // ignore
    }
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
  };

  const donePromise = new Promise<VideoExportResult>((resolve, reject) => {
    recorder.onstop = () => {
      audioCtx.close().catch(() => {});
      videoEl.src = '';
      if (params.abortSignal?.aborted) {
        reject(new Error('Video export cancelled.'));
        return;
      }
      const blob = new Blob(chunks, { type: format.mimeType });
      params.onProgress(100);
      resolve({
        blob,
        mimeType: format.mimeType,
        extension: format.extension,
        codecLabel: format.codecLabel,
      });
    };
    recorder.onerror = () => {
      audioCtx.close().catch(() => {});
      reject(new Error('Video recording failed in this browser. Try exporting cleaned audio (WAV/MP3) instead.'));
    };
  });

  if (params.abortSignal) {
    params.abortSignal.addEventListener('abort', stopAll, { once: true });
  }

  videoEl.currentTime = 0;
  await new Promise<void>((resolve) => {
    videoEl.addEventListener('seeked', () => resolve(), { once: true });
    setTimeout(resolve, 150);
  });

  recorder.start(250);
  const startWall = performance.now();
  src.start(0);
  await videoEl.play().catch(() => {});

  const drawLoop = () => {
    if (stopped) return;
    ctx2d.drawImage(videoEl, 0, 0, width, height);
    const elapsed = (performance.now() - startWall) / 1000;
    const pct = Math.min(98, Math.round((elapsed / duration) * 100));
    params.onProgress(pct);
    if (elapsed >= duration || videoEl.ended) {
      stopAll();
      return;
    }
    rafId = requestAnimationFrame(drawLoop);
  };
  rafId = requestAnimationFrame(drawLoop);

  return donePromise;
}

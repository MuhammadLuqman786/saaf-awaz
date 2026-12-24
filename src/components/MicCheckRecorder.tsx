import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import type { Translations } from '../i18n';
import { formatTime } from '../audio/dsp';

interface MicCheckRecorderProps {
  open: boolean;
  t: Translations;
  onClose: () => void;
  onUseRecording: (file: File) => void;
}

type MicTipKind = 'idle' | 'quiet' | 'loud' | 'noise' | 'good';
type RecStatus = 'checking' | 'recording' | 'paused' | 'preview' | 'error';

interface ForcedConstraints {
  echoCancellation: boolean | null;
  noiseSuppression: boolean | null;
  autoGainControl: boolean | null;
}

function pickRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore
    }
  }
  return '';
}

export const MicCheckRecorder = memo(function MicCheckRecorder({
  open,
  t,
  onClose,
  onUseRecording,
}: MicCheckRecorderProps) {
  const [status, setStatus] = useState<RecStatus>('checking');
  const [tip, setTip] = useState<MicTipKind>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [forced, setForced] = useState<ForcedConstraints>({
    echoCancellation: null,
    noiseSuppression: null,
    autoGainControl: null,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const meterBarRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const recStartRef = useRef<number>(0);
  const accumulatedRef = useRef<number>(0);
  const previewUrlRef = useRef<string | null>(null);
  const tipRef = useRef<MicTipKind>('idle');
  const noiseFramesRef = useRef<number>(0);
  const quietFramesRef = useRef<number>(0);
  const loudHoldRef = useRef<number>(0);
  const lastTipUpdateRef = useRef<number>(0);
  const statusRef = useRef<RecStatus>('checking');
  statusRef.current = status;

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopMicHardware = useCallback(() => {
    stopTimer();
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      for (const tr of streamRef.current.getTracks()) {
        tr.stop();
      }
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
  }, [stopTimer]);

  const clearPreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
    setRecordedBlob(null);
  }, []);

  const startLiveVisualizer = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const data = new Float32Array(analyser.fftSize);
    const freq = new Uint8Array(analyser.frequencyBinCount);

    const draw = () => {
      const canvas = canvasRef.current;
      const bar = meterBarRef.current;
      if (!analyserRef.current) return;

      analyser.getFloatTimeDomainData(data);
      analyser.getByteFrequencyData(freq);

      let sumSq = 0;
      let peak = 0;
      for (let i = 0; i < data.length; i++) {
        const s = data[i];
        const a = Math.abs(s);
        if (a > peak) peak = a;
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / data.length);
      const db = rms > 1e-6 ? 20 * Math.log10(rms) : -60;
      const levelNorm = Math.max(0, Math.min(1, (db + 55) / 52));

      if (bar) {
        bar.style.transform = `scaleX(${Math.max(0.02, levelNorm)})`;
        if (peak >= 0.96) {
          bar.style.background = 'linear-gradient(90deg, #F5A524 0%, #EF4444 100%)';
        } else if (levelNorm > 0.25 && levelNorm < 0.85) {
          bar.style.background = 'linear-gradient(90deg, #16A34A 0%, #4ADE80 100%)';
        } else {
          bar.style.background = 'linear-gradient(90deg, #D97706 0%, #FBBF24 100%)';
        }
      }

      // Compute plain-language live tip (throttled ~4x/sec so UI stays calm)
      const now = performance.now();
      let lowEnergy = 0;
      let voiceEnergy = 0;
      const lowBins = Math.min(18, freq.length);
      const voiceEnd = Math.min(freq.length, 110);
      for (let i = 1; i < lowBins; i++) lowEnergy += freq[i];
      for (let i = lowBins; i < voiceEnd; i++) voiceEnergy += freq[i];
      const lowAvg = lowBins > 1 ? lowEnergy / (lowBins - 1) : 0;
      const voiceAvg = voiceEnd > lowBins ? voiceEnergy / (voiceEnd - lowBins) : 0;

      if (peak >= 0.94 || db > -4.5) {
        loudHoldRef.current = now + 1100;
        quietFramesRef.current = 0;
        noiseFramesRef.current = 0;
      } else if (db < -42) {
        quietFramesRef.current += 1;
        noiseFramesRef.current = Math.max(0, noiseFramesRef.current - 1);
      } else if (lowAvg > 92 && voiceAvg < lowAvg * 0.72 && db > -40 && db < -18) {
        noiseFramesRef.current += 1;
        quietFramesRef.current = 0;
      } else {
        quietFramesRef.current = 0;
        noiseFramesRef.current = Math.max(0, noiseFramesRef.current - 2);
      }

      if (now - lastTipUpdateRef.current > 240 && statusRef.current !== 'paused') {
        lastTipUpdateRef.current = now;
        let nextTip: MicTipKind = 'good';
        if (now < loudHoldRef.current) {
          nextTip = 'loud';
        } else if (noiseFramesRef.current >= 14) {
          nextTip = 'noise';
        } else if (quietFramesRef.current >= 22) {
          nextTip = 'quiet';
        } else {
          nextTip = 'good';
        }
        if (nextTip !== tipRef.current) {
          tipRef.current = nextTip;
          setTip(nextTip);
        }
      }

      // Draw crisp live waveform
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(200, Math.round(rect.width * dpr));
        const h = Math.max(72, Math.round(rect.height * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx2d = canvas.getContext('2d');
        if (ctx2d) {
          ctx2d.clearRect(0, 0, w, h);
          const midY = h / 2;
          ctx2d.strokeStyle = 'rgba(255,255,255,0.08)';
          ctx2d.lineWidth = Math.max(1, dpr);
          ctx2d.beginPath();
          ctx2d.moveTo(0, midY);
          ctx2d.lineTo(w, midY);
          ctx2d.stroke();

          const stroke = peak >= 0.94
            ? '#F87171'
            : levelNorm > 0.25
            ? '#4ADE80'
            : '#FBBF24';
          ctx2d.strokeStyle = stroke;
          ctx2d.lineWidth = Math.max(1.8, 2 * dpr);
          ctx2d.beginPath();
          const step = w / data.length;
          for (let i = 0; i < data.length; i += 2) {
            const x = i * step;
            const y = midY + data[i] * (h * 0.44);
            if (i === 0) ctx2d.moveTo(x, y);
            else ctx2d.lineTo(x, y);
          }
          ctx2d.stroke();
        }
      }

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
  }, []);

  const initMic = useCallback(async () => {
    stopMicHardware();
    clearPreview();
    setErrorMsg(null);
    setElapsedSec(0);
    accumulatedRef.current = 0;
    quietFramesRef.current = 0;
    noiseFramesRef.current = 0;
    loudHoldRef.current = 0;
    tipRef.current = 'idle';
    setTip('idle');
    setStatus('checking');

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('error');
      setErrorMsg(t.micUnsupported);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;

      const track = stream.getAudioTracks()[0];
      if (track && typeof track.getSettings === 'function') {
        const applied = track.getSettings() as MediaTrackSettings & {
          echoCancellation?: boolean;
          noiseSuppression?: boolean;
          autoGainControl?: boolean;
        };
        setForced({
          echoCancellation: typeof applied.echoCancellation === 'boolean' ? applied.echoCancellation : null,
          noiseSuppression: typeof applied.noiseSuppression === 'boolean' ? applied.noiseSuppression : null,
          autoGainControl: typeof applied.autoGainControl === 'boolean' ? applied.autoGainControl : null,
        });
      }

      const AudioCtx = window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.65;
      src.connect(analyser);
      analyserRef.current = analyser;

      startLiveVisualizer();
    } catch {
      setStatus('error');
      setErrorMsg(t.micDeniedBody);
    }
  }, [stopMicHardware, clearPreview, startLiveVisualizer, t.micDeniedBody, t.micUnsupported]);

  useEffect(() => {
    if (open) {
      void initMic();
    } else {
      stopMicHardware();
      clearPreview();
    }
    return () => {
      stopMicHardware();
    };
  }, [open, initMic, stopMicHardware, clearPreview]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleStartRecording = () => {
    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') {
      setStatus('error');
      setErrorMsg(t.micUnsupported);
      return;
    }

    chunksRef.current = [];
    const mimeType = pickRecorderMime();
    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
      }
    };
    recorder.onstop = () => {
      const actualMime = recorder.mimeType || mimeType || 'audio/webm';
      const blob = new Blob(chunksRef.current, { type: actualMime });
      if (blob.size > 0) {
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        const url = URL.createObjectURL(blob);
        previewUrlRef.current = url;
        setPreviewUrl(url);
        setRecordedBlob(blob);
        setStatus('preview');
      }
      stopTimer();
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        for (const tr of streamRef.current.getTracks()) tr.stop();
        streamRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      analyserRef.current = null;
    };

    recorderRef.current = recorder;
    recorder.start(200);
    accumulatedRef.current = 0;
    recStartRef.current = performance.now();
    setElapsedSec(0);
    setStatus('recording');

    stopTimer();
    timerRef.current = window.setInterval(() => {
      const sec = accumulatedRef.current + (performance.now() - recStartRef.current) / 1000;
      setElapsedSec(sec);
    }, 100);
  };

  const handlePauseResume = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      accumulatedRef.current += (performance.now() - recStartRef.current) / 1000;
      stopTimer();
      setStatus('paused');
    } else if (rec.state === 'paused') {
      rec.resume();
      recStartRef.current = performance.now();
      setStatus('recording');
      timerRef.current = window.setInterval(() => {
        const sec = accumulatedRef.current + (performance.now() - recStartRef.current) / 1000;
        setElapsedSec(sec);
      }, 100);
    }
  };

  const handleStopRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      if (rec.state === 'recording') {
        accumulatedRef.current += (performance.now() - recStartRef.current) / 1000;
      }
      setElapsedSec(accumulatedRef.current);
      rec.stop();
    }
  };

  const handleUseRecording = () => {
    if (!recordedBlob) return;
    const mime = recordedBlob.type || 'audio/webm';
    const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
    const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '-');
    const file = new File([recordedBlob], `mic_recording_${stamp}.${ext}`, { type: mime });
    onUseRecording(file);
    onClose();
  };

  if (!open) return null;

  const forcedList: string[] = [];
  if (forced.echoCancellation === true) forcedList.push('Echo Cancellation');
  if (forced.noiseSuppression === true) forcedList.push('Noise Suppression');
  if (forced.autoGainControl === true) forcedList.push('Auto Gain');

  const tipConfig: Record<MicTipKind, { text: string; cls: string }> = {
    idle: {
      text: t.micTipIdle,
      cls: 'bg-white/[0.04] border-white/[0.1] text-[#CBD5E1]',
    },
    quiet: {
      text: t.micTipQuiet,
      cls: 'bg-[#271E10]/85 border-[#F5A524]/45 text-[#FDE68A]',
    },
    loud: {
      text: t.micTipLoud,
      cls: 'bg-[#2A1215]/90 border-[#EF4444]/55 text-[#FCA5A5]',
    },
    noise: {
      text: t.micTipNoise,
      cls: 'bg-[#271E10]/85 border-[#F5A524]/55 text-[#FCD34D]',
    },
    good: {
      text: t.micTipGood,
      cls: 'bg-[#0F2118]/90 border-[#22C55E]/55 text-[#86EFAC]',
    },
  };

  const activeTip = tipConfig[tip];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mic-check-title"
    >
      <div className="w-full max-w-xl rounded-2xl bg-[#0E121A] border border-white/[0.12] shadow-[0_24px_80px_rgba(0,0,0,0.7)] overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#F5A524]/15 border border-[#F5A524]/35 flex items-center justify-center text-[#F5A524] shrink-0">
              <Mic className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 id="mic-check-title" className="text-base font-display font-bold text-[#F2F4F7] truncate">
                {t.micModalTitle}
              </h2>
              <p className="text-xs text-[#98A2B3] truncate">{t.micModalSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.micCloseBtn}
            className="w-9 h-9 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] text-[#CBD5E1] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex flex-col gap-4 overflow-y-auto">
          {status === 'error' ? (
            <div className="rounded-xl bg-[#241317]/90 border border-[#6E2A35] p-4 flex flex-col gap-3">
              <div className="flex items-start gap-2.5 text-[#FCA5A5]">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold">{t.micDeniedTitle}</div>
                  <p className="text-xs text-[#E5B8BF] mt-1 leading-relaxed">
                    {errorMsg || t.micDeniedBody}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void initMic()}
                className="studio-btn self-start min-h-[44px] px-4 rounded-xl text-xs font-semibold bg-white/[0.08] hover:bg-white/[0.14] text-[#F2F4F7] border border-white/[0.12] cursor-pointer"
              >
                {t.micTryAgainBtn}
              </button>
            </div>
          ) : status === 'preview' && previewUrl ? (
            <div className="flex flex-col gap-4">
              <div className="rounded-xl bg-[#090C12] border border-[#2F7A53]/50 p-4 flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#86EFAC] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    {t.micReadyTitle}
                  </span>
                  <span className="font-mono tabular-nums text-[#CBD5E1]">
                    {formatTime(elapsedSec)}
                  </span>
                </div>
                <audio controls src={previewUrl} className="w-full h-10" />
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={handleUseRecording}
                  className="studio-btn flex-1 min-h-[52px] px-5 rounded-xl font-bold text-sm bg-gradient-to-r from-[#22C55E] to-[#16A34A] hover:from-[#4ADE80] hover:to-[#22C55E] text-[#052E16] shadow-[0_10px_26px_-10px_rgba(34,197,94,0.7)] flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4.5 h-4.5" />
                  <span>{t.micUseRecordingBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void initMic()}
                  className="studio-btn min-h-[52px] px-4 rounded-xl text-sm font-semibold bg-white/[0.06] hover:bg-white/[0.12] text-[#E4E7EC] border border-white/[0.12] flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{t.micRerecordBtn}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Live tip banner */}
              <div className={`rounded-xl border px-4 py-3 text-sm font-semibold flex items-center gap-2.5 transition-colors ${activeTip.cls}`}>
                {tip === 'good' ? (
                  <CheckCircle2 className="w-4.5 h-4.5 shrink-0" />
                ) : tip === 'loud' || tip === 'noise' ? (
                  <AlertTriangle className="w-4.5 h-4.5 shrink-0" />
                ) : (
                  <Mic className="w-4.5 h-4.5 shrink-0" />
                )}
                <span>{status === 'paused' ? t.micPausedNote : activeTip.text}</span>
              </div>

              {/* Live Canvas Waveform */}
              <div className="rounded-xl bg-[#07090D] border border-white/[0.08] p-3 flex flex-col gap-2">
                <canvas ref={canvasRef} className="w-full h-24 block" />
                <div className="h-2.5 w-full rounded-full bg-[#1A202C] overflow-hidden">
                  <div
                    ref={meterBarRef}
                    className="h-full w-full origin-left rounded-full transition-transform duration-75"
                    style={{ transform: 'scaleX(0.02)', background: '#FBBF24' }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#8592A6]">
                  <span>-55 dB</span>
                  <span className="text-[#E2E8F0] font-semibold">
                    {status === 'recording' ? `● ${t.micRecordingTag}` : status === 'paused' ? t.micPausedTag : t.micCheckTag} · {formatTime(elapsedSec)}
                  </span>
                  <span>0 dB</span>
                </div>
              </div>

              {/* Honest browser constraint status */}
              <div className="rounded-lg bg-white/[0.025] border border-white/[0.06] px-3 py-2 text-[11px] text-[#98A2B3] flex items-start gap-2">
                <Info className="w-3.5 h-3.5 text-[#F5A524] shrink-0 mt-0.5" />
                <span>
                  {forcedList.length > 0
                    ? `${t.micBrowserForcedPrefix} ${forcedList.join(', ')}.`
                    : t.micRawCaptureNote}
                </span>
              </div>

              {/* Recorder Controls */}
              <div className="flex flex-wrap items-center gap-2.5">
                {status === 'checking' ? (
                  <button
                    type="button"
                    onClick={handleStartRecording}
                    className="studio-btn flex-1 min-h-[54px] px-6 rounded-xl font-bold text-sm sm:text-base bg-gradient-to-r from-[#EF4444] to-[#DC2626] hover:from-[#F87171] hover:to-[#EF4444] text-white shadow-[0_10px_26px_-10px_rgba(239,68,68,0.75)] flex items-center justify-center gap-2.5 cursor-pointer"
                  >
                    <Mic className="w-5 h-5" />
                    <span>{t.micStartBtn}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handlePauseResume}
                      className="studio-btn flex-1 min-h-[52px] px-4 rounded-xl font-semibold text-sm bg-white/[0.08] hover:bg-white/[0.14] text-[#F2F4F7] border border-white/[0.14] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {status === 'paused' ? (
                        <>
                          <Play className="w-4.5 h-4.5 fill-current" />
                          <span>{t.micResumeBtn}</span>
                        </>
                      ) : (
                        <>
                          <Pause className="w-4.5 h-4.5 fill-current" />
                          <span>{t.micPauseBtn}</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleStopRecording}
                      className="studio-btn flex-1 min-h-[52px] px-5 rounded-xl font-bold text-sm bg-gradient-to-r from-[#F5A524] to-[#FBBF24] hover:from-[#FBBF24] hover:to-[#FCD34D] text-[#090B10] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Square className="w-4 h-4 fill-current" />
                      <span>{t.micStopBtn}</span>
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
});

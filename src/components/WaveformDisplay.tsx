import { memo, useCallback, useEffect, useRef } from 'react';
import { formatTime } from '../audio/dsp';
import type { SilenceRegion } from '../types';

interface WaveformDisplayProps {
  peaks: Float32Array;
  cleanedPeaks?: Float32Array;
  compareMode?: 'toggle' | 'sideBySide';
  originalWaveLabel?: string;
  cleanedWaveLabel?: string;
  duration: number;
  staticTime: number;
  isPlaying: boolean;
  bypass: boolean;
  hasAudio: boolean;
  isLoading?: boolean;
  seekHint: string;
  trimStart?: number;
  trimEnd?: number;
  silenceRegions?: SilenceRegion[];
  silenceRemove?: boolean;
  getCurrentTime: () => number;
  onSeek: (seconds: number) => void;
}

function downsamplePeaks(peaks: Float32Array, targetCount: number): Float32Array {
  if (peaks.length === 0 || targetCount <= 0) return new Float32Array(0);
  if (peaks.length <= targetCount) return peaks;
  const out = new Float32Array(targetCount);
  const ratio = peaks.length / targetCount;
  for (let i = 0; i < targetCount; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(peaks.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let maxVal = 0;
    for (let j = start; j < end; j++) {
      if (peaks[j] > maxVal) maxVal = peaks[j];
    }
    out[i] = maxVal;
  }
  return out;
}

function drawBarsTrack(
  ctx: CanvasRenderingContext2D,
  bars: Float32Array,
  width: number,
  topY: number,
  trackHeight: number,
  playheadX: number,
  isOriginalStyle: boolean,
) {
  const barCount = bars.length;
  if (barCount === 0 || trackHeight <= 0) return;

  const midY = topY + trackHeight / 2;
  const step = width / barCount;
  const barW = Math.max(1.8, step * 0.62);

  // Subtle horizontal grid centerline
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, midY);
  ctx.lineTo(width, midY);
  ctx.stroke();

  const playedGrad = ctx.createLinearGradient(0, midY - trackHeight * 0.44, 0, midY + trackHeight * 0.44);
  if (isOriginalStyle) {
    playedGrad.addColorStop(0, '#E2E8F0');
    playedGrad.addColorStop(0.5, '#94A3B8');
    playedGrad.addColorStop(1, '#CBD5E1');
  } else {
    playedGrad.addColorStop(0, '#FDE68A');
    playedGrad.addColorStop(0.45, '#F5A524');
    playedGrad.addColorStop(1, '#D97706');
  }

  const unplayedGrad = ctx.createLinearGradient(0, midY - trackHeight * 0.44, 0, midY + trackHeight * 0.44);
  unplayedGrad.addColorStop(0, isOriginalStyle ? 'rgba(148, 163, 184, 0.34)' : 'rgba(226, 232, 240, 0.30)');
  unplayedGrad.addColorStop(0.5, isOriginalStyle ? 'rgba(100, 116, 139, 0.22)' : 'rgba(148, 163, 184, 0.18)');
  unplayedGrad.addColorStop(1, isOriginalStyle ? 'rgba(148, 163, 184, 0.28)' : 'rgba(203, 213, 225, 0.25)');

  // Draw unplayed bars
  ctx.fillStyle = unplayedGrad;
  for (let i = 0; i < barCount; i++) {
    const x = i * step + (step - barW) * 0.5;
    if (x + barW * 0.5 <= playheadX) continue;
    const amp = Math.max(0.045, bars[i]);
    const barH = amp * (trackHeight * 0.84);
    ctx.beginPath();
    ctx.roundRect(x, midY - barH / 2, barW, barH, Math.min(2.5, barW / 2));
    ctx.fill();
  }

  // Draw played bars
  ctx.fillStyle = playedGrad;
  for (let i = 0; i < barCount; i++) {
    const x = i * step + (step - barW) * 0.5;
    if (x + barW * 0.5 > playheadX) break;
    const amp = Math.max(0.045, bars[i]);
    const barH = amp * (trackHeight * 0.84);
    ctx.beginPath();
    ctx.roundRect(x, midY - barH / 2, barW, barH, Math.min(2.5, barW / 2));
    ctx.fill();
  }
}

export const WaveformDisplay = memo(function WaveformDisplay({
  peaks,
  cleanedPeaks,
  compareMode = 'toggle',
  originalWaveLabel = 'Original',
  cleanedWaveLabel = 'Cleaned',
  duration,
  staticTime,
  isPlaying,
  bypass,
  hasAudio,
  isLoading = false,
  seekHint,
  trimStart = 0,
  trimEnd = 0,
  silenceRegions = [],
  silenceRemove = false,
  getCurrentTime,
  onSeek,
}: WaveformDisplayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hoverLineRef = useRef<HTMLDivElement>(null);
  const hoverLabelRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);
  const sizeRef = useRef({ width: 0, height: 0, dpr: 1 });
  const downsampledRef = useRef<Float32Array>(new Float32Array(0));
  const downsampledCleanRef = useRef<Float32Array>(new Float32Array(0));
  const rafRef = useRef<number | null>(null);

  const hasCleaned = Boolean(cleanedPeaks && cleanedPeaks.length > 0);
  const showSideBySide = compareMode === 'sideBySide' && hasCleaned && hasAudio;

  const drawFrame = useCallback((timeSec: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { width, height, dpr } = sizeRef.current;
    if (width <= 0 || height <= 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    if (!hasAudio || peaks.length === 0) {
      const midY = height / 2;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();

      const bars = Math.max(36, Math.floor(width / 6.5));
      const gap = width / bars;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
      for (let i = 0; i < bars; i++) {
        const x = i * gap + gap * 0.25;
        const barW = Math.max(2, gap * 0.48);
        const wave = Math.abs(Math.sin(i * 0.21) * Math.cos(i * 0.085)) * 0.4 + 0.07;
        const barH = wave * (height * 0.68);
        ctx.beginPath();
        ctx.roundRect(x, midY - barH / 2, barW, barH, 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    const origBars = downsampledRef.current;
    const cleanBars = downsampledCleanRef.current;
    if (origBars.length === 0) {
      ctx.restore();
      return;
    }

    const progress = duration > 0 ? Math.max(0, Math.min(1, timeSec / duration)) : 0;
    const playheadX = progress * width;

    if (showSideBySide && cleanBars.length > 0) {
      const halfH = height / 2;
      drawBarsTrack(ctx, origBars, width, 0, halfH, playheadX, true);
      drawBarsTrack(ctx, cleanBars, width, halfH, halfH, playheadX, false);

      // Subtle divider between Original and Cleaned tracks
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, halfH + 0.5);
      ctx.lineTo(width, halfH + 0.5);
      ctx.stroke();

      // Track labels
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
      ctx.fillText(originalWaveLabel.toUpperCase(), 10, 14);
      ctx.fillStyle = 'rgba(252, 211, 77, 0.92)';
      ctx.fillText(cleanedWaveLabel.toUpperCase(), 10, halfH + 14);
    } else {
      const activeBars = !bypass && hasCleaned && cleanBars.length > 0 ? cleanBars : origBars;
      drawBarsTrack(ctx, activeBars, width, 0, height, playheadX, bypass);
    }

    // Draw detected silence bands when auto silence removal is enabled
    if (silenceRemove && silenceRegions.length > 0 && duration > 0) {
      ctx.fillStyle = 'rgba(244, 63, 94, 0.16)';
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.34)';
      ctx.lineWidth = 1;
      for (const region of silenceRegions) {
        const sX = Math.max(0, Math.min(width, (region.start / duration) * width));
        const eX = Math.max(sX, Math.min(width, (region.end / duration) * width));
        if (eX - sX >= 1.5) {
          ctx.fillRect(sX, 0, eX - sX, height);
          ctx.strokeRect(sX + 0.5, 0.5, Math.max(0, eX - sX - 1), height - 1);
        }
      }
    }

    // Draw dimmed overlays and crisp amber boundaries for manual Trim Start / End
    if (duration > 0) {
      const safeStart = Math.max(0, Math.min(duration, trimStart));
      const safeEnd = trimEnd > safeStart + 0.05 && trimEnd < duration - 0.02 ? trimEnd : duration;
      const startX = (safeStart / duration) * width;
      const endX = (safeEnd / duration) * width;

      if (safeStart > 0.02) {
        ctx.fillStyle = 'rgba(5, 7, 11, 0.68)';
        ctx.fillRect(0, 0, startX, height);
        ctx.strokeStyle = '#F5A524';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(startX, 0);
        ctx.lineTo(startX, height);
        ctx.stroke();
        ctx.fillStyle = '#F5A524';
        ctx.beginPath();
        ctx.moveTo(startX, 0);
        ctx.lineTo(startX + 8, 0);
        ctx.lineTo(startX, 10);
        ctx.closePath();
        ctx.fill();
      }

      if (safeEnd < duration - 0.02) {
        ctx.fillStyle = 'rgba(5, 7, 11, 0.68)';
        ctx.fillRect(endX, 0, width - endX, height);
        ctx.strokeStyle = '#F5A524';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(endX, 0);
        ctx.lineTo(endX, height);
        ctx.stroke();
        ctx.fillStyle = '#F5A524';
        ctx.beginPath();
        ctx.moveTo(endX, 0);
        ctx.lineTo(endX - 8, 0);
        ctx.lineTo(endX, 10);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Soft playhead glow
    const glowGrad = ctx.createLinearGradient(Math.max(0, playheadX - 24), 0, playheadX + 2, 0);
    glowGrad.addColorStop(0, 'rgba(245, 165, 36, 0)');
    glowGrad.addColorStop(1, bypass && !showSideBySide ? 'rgba(203, 213, 225, 0.16)' : 'rgba(245, 165, 36, 0.22)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(Math.max(0, playheadX - 24), 0, Math.min(26, playheadX + 2), height);

    // Playhead cursor line + top cap
    ctx.save();
    ctx.shadowColor = bypass && !showSideBySide ? 'rgba(226, 232, 240, 0.4)' : 'rgba(245, 165, 36, 0.75)';
    ctx.shadowBlur = 8;
    ctx.strokeStyle = bypass && !showSideBySide ? '#F1F5F9' : '#FCD34D';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(playheadX, 5);
    ctx.lineTo(playheadX, height - 5);
    ctx.stroke();

    ctx.fillStyle = bypass && !showSideBySide ? '#F1F5F9' : '#FCD34D';
    ctx.beginPath();
    ctx.arc(playheadX, 6, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }, [
    peaks,
    hasCleaned,
    showSideBySide,
    originalWaveLabel,
    cleanedWaveLabel,
    duration,
    bypass,
    hasAudio,
    trimStart,
    trimEnd,
    silenceRegions,
    silenceRemove,
  ]);

  // Resize observer & peak downsampling
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(120, Math.floor(rect.width));
      const height = Math.max(96, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (
        canvas.width !== width * dpr ||
        canvas.height !== height * dpr
      ) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
      }
      sizeRef.current = { width, height, dpr };

      const targetBars = Math.max(48, Math.min(peaks.length || 200, Math.floor(width / 4.8)));
      downsampledRef.current = downsamplePeaks(peaks, targetBars);
      downsampledCleanRef.current = cleanedPeaks && cleanedPeaks.length > 0
        ? downsamplePeaks(cleanedPeaks, targetBars)
        : new Float32Array(0);
      drawFrame(isPlaying ? getCurrentTime() : staticTime);
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);
    return () => ro.disconnect();
  }, [peaks, cleanedPeaks, drawFrame, isPlaying, staticTime, getCurrentTime]);

  // Imperative 60fps RAF playhead animation (zero React re-renders per frame!)
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      drawFrame(staticTime);
      return;
    }

    const tick = () => {
      drawFrame(getCurrentTime());
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying, drawFrame, getCurrentTime, staticTime]);

  const seekFromClientX = (clientX: number) => {
    if (!hasAudio || duration <= 0 || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const targetSec = ratio * duration;
    drawFrame(targetSec);
    onSeek(targetSec);
  };

  const updateHover = (clientX: number | null) => {
    const line = hoverLineRef.current;
    const label = hoverLabelRef.current;
    const container = containerRef.current;
    if (!line || !label || !container || clientX === null || !hasAudio || duration <= 0) {
      if (line) line.style.opacity = '0';
      if (label) label.style.opacity = '0';
      return;
    }
    const rect = container.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const ratio = x / rect.width;
    const hoverSec = ratio * duration;
    line.style.opacity = '1';
    line.style.transform = `translate3d(${x}px, 0, 0)`;
    label.style.opacity = '1';
    const clampedX = Math.max(28, Math.min(rect.width - 28, x));
    label.style.transform = `translate3d(${clampedX}px, 0, 0) translateX(-50%)`;
    label.textContent = formatTime(hoverSec);
  };

  if (isLoading && !hasAudio) {
    return (
      <div className="h-28 sm:h-32 w-full rounded-xl studio-shimmer border border-white/[0.06] flex items-center justify-center px-6">
        <div className="w-full h-14 flex items-center justify-between gap-1.5 opacity-40">
          {Array.from({ length: 36 }).map((_, i) => (
            <div
              key={i}
              className="flex-1 rounded-full bg-white/15"
              style={{ height: `${22 + ((i * 29) % 72)}%` }}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full relative">
      <div
        ref={containerRef}
        role="slider"
        aria-label={seekHint}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(staticTime)}
        tabIndex={hasAudio ? 0 : -1}
        onKeyDown={(e) => {
          if (!hasAudio) return;
          const now = getCurrentTime();
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            onSeek(Math.min(duration, now + 2));
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onSeek(Math.max(0, now - 2));
          }
        }}
        onPointerDown={(e) => {
          if (!hasAudio) return;
          isDraggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          seekFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse') {
            updateHover(e.clientX);
          }
          if (!isDraggingRef.current) return;
          seekFromClientX(e.clientX);
        }}
        onPointerLeave={() => {
          updateHover(null);
        }}
        onPointerUp={(e) => {
          isDraggingRef.current = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        className={`relative ${showSideBySide ? 'h-48 sm:h-52' : 'h-28 sm:h-32'} w-full rounded-xl bg-[#080A0F]/90 border border-white/[0.06] select-none touch-none overflow-hidden transition-[height,border-color] duration-200 ${
          hasAudio ? 'cursor-pointer hover:border-[#F5A524]/30' : 'cursor-default'
        } focus-visible:outline-2 focus-visible:outline-[#F5A524] focus-visible:outline-offset-2`}
      >
        <canvas ref={canvasRef} className="block w-full h-full rounded-xl" />

        {/* Hover scrub preview line + time tooltip (updated imperatively, zero re-render) */}
        <div
          ref={hoverLineRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0 left-0 w-px bg-white/40 opacity-0 transition-opacity duration-100"
        />
        <div
          ref={hoverLabelRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-2 left-0 px-1.5 py-0.5 rounded bg-[#090B10]/95 border border-white/15 text-[10px] font-mono tabular-nums text-[#F2F4F7] opacity-0 transition-opacity duration-100"
        />
      </div>
    </div>
  );
});

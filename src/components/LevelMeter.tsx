import { memo, useEffect, useRef } from 'react';
import type { MeterData } from '../types';

interface LevelMeterProps {
  isPlaying: boolean;
  getMeterData: () => MeterData;
  title: string;
  peakLabel: string;
  lufsLabel: string;
  clipLabel: string;
  compact?: boolean;
}

function dbToNorm(db: number): number {
  const clamped = Math.max(-60, Math.min(0, db));
  return (clamped + 60) / 60;
}

export const LevelMeter = memo(function LevelMeter({
  isPlaying,
  getMeterData,
  title,
  peakLabel,
  lufsLabel,
  clipLabel,
  compact = false,
}: LevelMeterProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const peakTextRef = useRef<HTMLElement>(null);
  const lufsTextRef = useRef<HTMLElement>(null);
  const clipBadgeRef = useRef<HTMLSpanElement>(null);
  const smoothedRmsRef = useRef(0);
  const smoothedPeakRef = useRef(0);
  const lastTextUpdateRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId: number | null = null;
    let width = 0;
    let height = 0;
    let dpr = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(40, Math.floor(rect.width));
      height = Math.max(6, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    };

    const draw = (rmsNorm: number, peakNorm: number, clipping: boolean) => {
      const ctx = canvas.getContext('2d');
      if (!ctx || width <= 0 || height <= 0) return;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Track
      ctx.fillStyle = 'rgba(28, 34, 45, 0.92)';
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, height / 2);
      ctx.fill();

      // Gradient fill
      const fillW = Math.max(0, Math.min(width, rmsNorm * width));
      if (fillW > 1) {
        const grad = ctx.createLinearGradient(0, 0, width, 0);
        if (clipping) {
          grad.addColorStop(0, '#4ADE80');
          grad.addColorStop(0.62, '#F5A524');
          grad.addColorStop(0.9, '#F97316');
          grad.addColorStop(1, '#EF4444');
        } else {
          grad.addColorStop(0, '#22C55E');
          grad.addColorStop(0.55, '#84CC16');
          grad.addColorStop(0.76, '#F5A524');
          grad.addColorStop(0.95, '#EF4444');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(0, 0, fillW, height, height / 2);
        ctx.fill();
      }

      if (!compact) {
        // Subtle segment ticks
        ctx.fillStyle = 'rgba(9, 11, 16, 0.55)';
        for (const mark of [0.5, 0.7, 0.85, 0.95]) {
          ctx.fillRect(Math.floor(mark * width), 0, 1.5, height);
        }

        // Crisp peak hold line
        if (peakNorm > 0.02) {
          const px = Math.min(width - 2, Math.max(1, peakNorm * width));
          ctx.fillStyle = clipping ? '#FCA5A5' : '#F8FAFC';
          ctx.fillRect(px, 0, 2, height);
        }
      }

      ctx.restore();
    };

    const setTextIdle = () => {
      if (peakTextRef.current) peakTextRef.current.textContent = '—';
      if (lufsTextRef.current) lufsTextRef.current.textContent = '—';
      if (clipBadgeRef.current) clipBadgeRef.current.style.display = 'none';
    };

    resize();
    const ro = new ResizeObserver(() => {
      resize();
      draw(smoothedRmsRef.current, smoothedPeakRef.current, false);
    });
    ro.observe(canvas);

    const tick = (now: number) => {
      const m = isPlaying
        ? getMeterData()
        : { rmsDb: -60, peakDb: -60, lufsApprox: -60, clipping: false };

      const targetRms = dbToNorm(m.rmsDb);
      const targetPeak = dbToNorm(m.peakDb);

      // Fast attack, smooth analog decay
      const rPrev = smoothedRmsRef.current;
      smoothedRmsRef.current = targetRms > rPrev ? rPrev + (targetRms - rPrev) * 0.62 : rPrev * 0.86;

      const pPrev = smoothedPeakRef.current;
      smoothedPeakRef.current = targetPeak >= pPrev ? targetPeak : Math.max(targetPeak, pPrev - 0.008);

      draw(smoothedRmsRef.current, smoothedPeakRef.current, m.clipping);

      // Update numeric text directly in DOM throttled to ~10 Hz (zero React re-renders)
      if (!compact && now - lastTextUpdateRef.current > 95) {
        lastTextUpdateRef.current = now;
        if (peakTextRef.current) {
          peakTextRef.current.textContent = m.peakDb <= -59 ? '—' : `${m.peakDb.toFixed(1)} dB`;
        }
        if (lufsTextRef.current) {
          lufsTextRef.current.textContent = m.lufsApprox <= -58 ? '—' : m.lufsApprox.toFixed(1);
        }
        if (clipBadgeRef.current) {
          clipBadgeRef.current.style.display = m.clipping ? 'inline' : 'none';
        }
      }

      if (isPlaying || smoothedRmsRef.current > 0.004 || smoothedPeakRef.current > 0.004) {
        rafId = requestAnimationFrame(tick);
      } else {
        smoothedRmsRef.current = 0;
        smoothedPeakRef.current = 0;
        draw(0, 0, false);
        setTextIdle();
        rafId = null;
      }
    };

    if (isPlaying) {
      rafId = requestAnimationFrame(tick);
    } else {
      setTextIdle();
      draw(0, 0, false);
    }

    return () => {
      ro.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, getMeterData, compact]);

  if (compact) {
    return (
      <canvas
        ref={canvasRef}
        className="w-full h-1.5 block rounded-full"
        aria-hidden="true"
      />
    );
  }

  return (
    <div className="rounded-xl bg-[#080A0F]/85 px-4 py-3 border border-white/[0.06]">
      <div className="flex items-center justify-between gap-3 mb-2">
        <span className="text-xs font-medium text-[#98A2B3]">{title}</span>
        <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[#D0D5DD]">
          <span
            ref={clipBadgeRef}
            style={{ display: 'none' }}
            className="text-[#F87171] font-semibold"
          >
            {clipLabel}
          </span>
          <span className="text-[#98A2B3]">
            {peakLabel}{' '}
            <strong ref={peakTextRef} className="text-[#F2F4F7] font-medium">
              —
            </strong>
          </span>
          <span aria-hidden="true" className="text-[#475467]">·</span>
          <span className="text-[#98A2B3]">
            {lufsLabel}{' '}
            <strong ref={lufsTextRef} className="text-[#F5A524] font-medium">
              —
            </strong>
          </span>
        </div>
      </div>

      <canvas ref={canvasRef} className="w-full h-3 block rounded-full" />

      <div className="flex justify-between mt-1.5 text-[10px] font-mono tabular-nums text-[#667085]">
        <span>-60</span>
        <span>-30</span>
        <span>-18</span>
        <span>-9</span>
        <span>-3</span>
        <span>0 dB</span>
      </div>
    </div>
  );
});

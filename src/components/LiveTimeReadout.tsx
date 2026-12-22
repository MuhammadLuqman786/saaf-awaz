import { memo, useEffect, useRef } from 'react';
import { formatTime } from '../audio/dsp';

interface LiveTimeReadoutProps {
  isPlaying: boolean;
  staticTime: number;
  duration: number;
  getCurrentTime: () => number;
  className?: string;
}

/**
 * Updates elapsed playback time directly in the DOM via requestAnimationFrame,
 * preventing 60fps React re-renders across the entire app while audio plays.
 */
export const LiveTimeReadout = memo(function LiveTimeReadout({
  isPlaying,
  staticTime,
  duration,
  getCurrentTime,
  className = '',
}: LiveTimeReadoutProps) {
  const spanRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (spanRef.current) {
      spanRef.current.textContent = formatTime(isPlaying ? getCurrentTime() : staticTime);
    }
    if (!isPlaying) return;

    let rafId: number | null = null;
    let lastSec = -1;

    const tick = () => {
      const sec = Math.floor(getCurrentTime());
      if (sec !== lastSec) {
        lastSec = sec;
        if (spanRef.current) {
          spanRef.current.textContent = formatTime(sec);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, staticTime, getCurrentTime]);

  return (
    <span className={`font-mono tabular-nums whitespace-nowrap ${className}`}>
      <span ref={spanRef}>{formatTime(staticTime)}</span>
      <span className="text-[#667085] mx-1">/</span>
      <span className="text-[#98A2B3]">{formatTime(duration)}</span>
    </span>
  );
});

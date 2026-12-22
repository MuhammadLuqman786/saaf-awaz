import { memo } from 'react';
import { Pause, Play } from 'lucide-react';
import type { Translations } from '../i18n';
import type { MeterData } from '../types';
import { LevelMeter } from './LevelMeter';
import { LiveTimeReadout } from './LiveTimeReadout';

interface MobilePlayerBarProps {
  hasAudio: boolean;
  isPlaying: boolean;
  bypass: boolean;
  staticTime: number;
  duration: number;
  getCurrentTime: () => number;
  getMeterData: () => MeterData;
  t: Translations;
  onTogglePlay: () => void;
  onToggleBypass: () => void;
}

export const MobilePlayerBar = memo(function MobilePlayerBar({
  hasAudio,
  isPlaying,
  bypass,
  staticTime,
  duration,
  getCurrentTime,
  getMeterData,
  t,
  onTogglePlay,
  onToggleBypass,
}: MobilePlayerBarProps) {
  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-[#0D1118]/88 backdrop-blur-xl border-t border-white/[0.1] shadow-[0_-10px_30px_-10px_rgba(0,0,0,0.85)] px-3.5 h-[68px] flex items-center gap-3">
      <button
        type="button"
        disabled={!hasAudio}
        onClick={onTogglePlay}
        aria-label={isPlaying ? t.pause : t.play}
        className="studio-btn w-12 h-12 rounded-full bg-gradient-to-br from-[#F5A524] to-[#FBBF24] text-[#090B10] shadow-[0_6px_18px_-4px_rgba(245,165,36,0.65)] flex items-center justify-center shrink-0 disabled:opacity-35 cursor-pointer"
      >
        {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
      </button>

      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2 text-xs text-[#D0D5DD]">
          <LiveTimeReadout
            isPlaying={isPlaying}
            staticTime={staticTime}
            duration={duration}
            getCurrentTime={getCurrentTime}
          />
          <span className={`font-medium transition-colors ${bypass ? 'text-[#98A2B3]' : 'text-[#F5A524]'}`}>
            {bypass ? t.originalLabel : t.processedLabel}
          </span>
        </div>
        <LevelMeter
          isPlaying={isPlaying}
          getMeterData={getMeterData}
          title={t.meterTitle}
          peakLabel={t.meterPeak}
          lufsLabel={t.meterLufs}
          clipLabel={t.meterClip}
          compact
        />
      </div>

      <button
        type="button"
        disabled={!hasAudio}
        aria-pressed={!bypass}
        onClick={onToggleBypass}
        className={`studio-btn min-h-[44px] px-3.5 rounded-xl text-xs font-semibold shrink-0 whitespace-nowrap border cursor-pointer disabled:opacity-35 ${
          bypass
            ? 'bg-white/[0.06] text-[#D0D5DD] border-white/[0.12]'
            : 'bg-[#261E11] text-[#F5A524] border-[#F5A524]/80 shadow-[0_0_16px_-6px_rgba(245,165,36,0.7)]'
        }`}
      >
        {bypass ? t.shortBefore : t.shortAfter}
      </button>
    </div>
  );
});

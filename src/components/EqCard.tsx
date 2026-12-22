import { memo } from 'react';
import type { Translations } from '../i18n';
import { EQ_LABELS, EQ_PRESET_ORDER } from '../presets';
import type { EqPresetId } from '../types';

interface EqCardProps {
  eqBands: number[];
  eqPreset: EqPresetId;
  t: Translations;
  onSelectEqPreset: (preset: Exclude<EqPresetId, 'custom'>) => void;
  onBandChange: (index: number, value: number) => void;
}

export const EqCard = memo(function EqCard({
  eqBands,
  eqPreset,
  t,
  onSelectEqPreset,
  onBandChange,
}: EqCardProps) {
  return (
    <section
      id="eq"
      className="scroll-mt-6 studio-card studio-enter studio-delay-3 rounded-2xl p-5 sm:p-6 flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold tracking-tight text-[#F2F4F7]">
            {t.eqTitle}
          </h2>
          <p className="text-sm text-[#98A2B3] mt-0.5">{t.eqSubtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => onSelectEqPreset('flat')}
          className="studio-btn text-xs font-medium text-[#D0D5DD] hover:text-[#F5A524] px-3.5 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
        >
          {t.eqFlatReset}
        </button>
      </div>

      {/* EQ Preset selector buttons */}
      <div className="flex flex-wrap gap-2">
        {EQ_PRESET_ORDER.map((preset) => {
          const active = eqPreset === preset;
          return (
            <button
              key={preset}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectEqPreset(preset)}
              className={`studio-btn px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer min-h-[42px] border ${
                active
                  ? 'bg-[#F5A524] text-[#090B10] border-[#F5A524] shadow-[0_6px_18px_-6px_rgba(245,165,36,0.6)]'
                  : 'bg-white/[0.04] text-[#D0D5DD] border-white/[0.08] hover:bg-white/[0.09] hover:text-[#F2F4F7]'
              }`}
            >
              {t.eqPresets[preset]}
            </button>
          );
        })}
      </div>

      {/* 10-band graphic EQ console with animated vertical fill bars */}
      <div className="rounded-xl bg-[#080A0F]/90 border border-white/[0.06] px-3 py-4 sm:px-4">
        <div className="studio-scroll overflow-x-auto pb-1">
          <div className="min-w-[460px] flex items-stretch gap-1">
            {/* dB scale column */}
            <div className="flex flex-col justify-between text-[10px] font-mono tabular-nums text-[#667085] pr-2 pt-6 pb-6 select-none shrink-0 text-right w-9">
              <span>+12</span>
              <span>0</span>
              <span>-12</span>
            </div>

            {/* Band columns */}
            <div className="grid grid-cols-10 flex-1 gap-1 relative">
              {/* Zero-line horizontal guide */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-white/[0.14]"
                style={{ top: 'calc(50% - 1px)' }}
              />

              {eqBands.map((gain, idx) => {
                const label = EQ_LABELS[idx];
                const isModified = Math.abs(gain) >= 0.2;
                const pctAbs = Math.min(50, (Math.abs(gain) / 12) * 50);
                const isBoost = gain >= 0;

                return (
                  <div
                    key={label}
                    className="flex flex-col items-center relative z-10"
                  >
                    <span
                      className={`text-[10px] font-mono tabular-nums mb-1.5 h-4 leading-4 transition-colors duration-150 ${
                        isModified ? 'text-[#F5A524] font-semibold' : 'text-[#667085]'
                      }`}
                    >
                      {gain > 0 ? `+${gain}` : gain}
                    </span>

                    <div className="relative flex items-center justify-center py-0.5 h-[160px] w-[34px]">
                      {/* Subtle dark track + animated center-zero amber fill */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute top-[2px] bottom-[2px] w-[5px] rounded-full bg-[#1F2633] overflow-hidden"
                      >
                        <div
                          className="w-full absolute left-0 rounded-full transition-all duration-200 ease-out"
                          style={{
                            top: isBoost ? `${50 - pctAbs}%` : '50%',
                            height: `${pctAbs}%`,
                            background: isBoost
                              ? 'linear-gradient(180deg, #FDE68A 0%, #F5A524 100%)'
                              : 'linear-gradient(180deg, #D97706 0%, #F59E0B 100%)',
                          }}
                        />
                      </div>

                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={0.5}
                        value={gain}
                        aria-label={`${label} Hz EQ`}
                        onChange={(e) => onBandChange(idx, Number(e.target.value))}
                        className="eq-slider relative z-10"
                      />
                    </div>

                    <span className="text-[11px] font-mono tabular-nums text-[#98A2B3] mt-1.5 whitespace-nowrap">
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});

import { memo, type CSSProperties } from 'react';
import type { Translations } from '../i18n';
import type { AudioSettings, ReverbMode } from '../types';

interface SpaceCardProps {
  reverbMode: ReverbMode;
  reverbMix: number;
  reverbDecay: number;
  delayEnabled: boolean;
  delayTime: number;
  delayFeedback: number;
  delayMix: number;
  t: Translations;
  onChange: <K extends keyof AudioSettings>(key: K, value: AudioSettings[K]) => void;
}

const REVERB_MODES: ReverbMode[] = ['off', 'room', 'hall', 'naat'];

function trackBackground(value: number, min: number, max: number): CSSProperties {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return {
    '--slider-track': `linear-gradient(to right, #F5A524 ${pct}%, #232A36 ${pct}%)`,
  } as CSSProperties;
}

export const SpaceCard = memo(function SpaceCard({
  reverbMode,
  reverbMix,
  reverbDecay,
  delayEnabled,
  delayTime,
  delayFeedback,
  delayMix,
  t,
  onChange,
}: SpaceCardProps) {
  const reverbActive = reverbMode !== 'off';

  return (
    <section
      id="space"
      className="scroll-mt-6 studio-card studio-enter studio-delay-4 rounded-2xl p-5 sm:p-6 flex flex-col gap-6"
    >
      <div>
        <h2 className="text-xl font-display font-bold tracking-tight text-[#F2F4F7]">
          {t.spaceTitle}
        </h2>
        <p className="text-sm text-[#98A2B3] mt-0.5">{t.spaceSubtitle}</p>
      </div>

      {/* Reverb */}
      <div className="flex flex-col gap-4">
        <div className="text-sm font-medium text-[#E4E7EC]">{t.reverbLabel}</div>
        <div className="grid grid-cols-4 gap-2">
          {REVERB_MODES.map((mode) => {
            const active = reverbMode === mode;
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onChange('reverbMode', mode);
                  if (mode !== 'off' && reverbMix === 0) {
                    onChange('reverbMix', mode === 'naat' ? 32 : mode === 'hall' ? 22 : 12);
                  }
                  if (mode === 'naat' && reverbDecay < 2.2) {
                    onChange('reverbDecay', 2.8);
                  } else if (mode === 'hall' && reverbDecay < 1.5) {
                    onChange('reverbDecay', 2.0);
                  } else if (mode === 'room' && reverbDecay > 1.2) {
                    onChange('reverbDecay', 0.8);
                  }
                }}
                className={`studio-btn min-h-[48px] px-1.5 sm:px-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer whitespace-nowrap border ${
                  active
                    ? 'bg-[#F5A524] text-[#090B10] border-[#F5A524] shadow-[0_6px_18px_-6px_rgba(245,165,36,0.6)]'
                    : 'bg-white/[0.04] text-[#D0D5DD] border-white/[0.08] hover:bg-white/[0.09] hover:text-[#F2F4F7]'
                }`}
              >
                {t.reverbModes[mode]}
              </button>
            );
          })}
        </div>

        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-4 transition-opacity duration-200 ${reverbActive ? 'opacity-100' : 'opacity-45'}`}>
          <div>
            <div className="flex justify-between text-sm mb-1">
              <label htmlFor="reverbMix" className="text-[#D0D5DD]">{t.reverbMixLabel}</label>
              <span className="font-mono tabular-nums text-[#F5A524] font-semibold">
                {reverbMix}%
              </span>
            </div>
            <input
              id="reverbMix"
              type="range"
              min={0}
              max={100}
              step={1}
              disabled={!reverbActive}
              value={reverbMix}
              onChange={(e) => onChange('reverbMix', Number(e.target.value))}
              className="studio-slider disabled:cursor-not-allowed"
              style={trackBackground(reverbMix, 0, 100)}
            />
          </div>

          <div>
            <div className="flex justify-between text-sm mb-1">
              <label htmlFor="reverbDecay" className="text-[#D0D5DD]">{t.reverbDecayLabel}</label>
              <span className="font-mono tabular-nums text-[#F5A524] font-semibold">
                {reverbDecay.toFixed(1)} s
              </span>
            </div>
            <input
              id="reverbDecay"
              type="range"
              min={0.3}
              max={4.5}
              step={0.1}
              disabled={!reverbActive}
              value={reverbDecay}
              onChange={(e) => onChange('reverbDecay', Number(e.target.value))}
              className="studio-slider disabled:cursor-not-allowed"
              style={trackBackground(reverbDecay, 0.3, 4.5)}
            />
          </div>
        </div>
      </div>

      {/* Subtle hairline divider */}
      <div className="border-t border-white/[0.06]" />

      {/* Delay / Echo with smooth sliding toggle switch */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm font-medium text-[#E4E7EC]">{t.delayLabel}</span>
          <button
            type="button"
            role="switch"
            aria-checked={delayEnabled}
            onClick={() => {
              const next = !delayEnabled;
              onChange('delayEnabled', next);
              if (next && delayMix === 0) {
                onChange('delayMix', 18);
              }
            }}
            className="flex items-center gap-2.5 min-h-[44px] px-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F5A524] focus-visible:outline-offset-2 rounded-xl"
          >
            <span className={`text-xs font-semibold transition-colors ${delayEnabled ? 'text-[#F5A524]' : 'text-[#98A2B3]'}`}>
              {delayEnabled ? t.delayOn : t.delayOff}
            </span>
            <span
              className={`relative w-12 h-7 rounded-full border transition-colors duration-200 ${
                delayEnabled
                  ? 'bg-[#F5A524] border-[#F5A524] shadow-[0_0_16px_-2px_rgba(245,165,36,0.6)]'
                  : 'bg-[#1D2430] border-white/10'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5.5 h-5.5 rounded-full bg-white shadow transition-transform duration-200 ease-out ${
                  delayEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        </div>

        <div className={`grid grid-cols-1 sm:grid-cols-3 gap-4 transition-opacity duration-200 ${delayEnabled ? 'opacity-100' : 'opacity-45'}`}>
          <div>
            <div className="flex justify-between text-sm mb-1">
              <label htmlFor="delayTime" className="text-[#D0D5DD]">{t.delayTimeLabel}</label>
              <span className="font-mono tabular-nums text-[#F5A524] font-semibold">
                {Math.round(delayTime * 1000)} ms
              </span>
            </div>
            <input
              id="delayTime"
              type="range"
              min={0.05}
              max={0.75}
              step={0.01}
              disabled={!delayEnabled}
              value={delayTime}
              onChange={(e) => onChange('delayTime', Number(e.target.value))}
              className="studio-slider disabled:cursor-not-allowed"
              style={trackBackground(delayTime, 0.05, 0.75)}
            />
          </div>

          <div>
            <div className="flex justify-between text-sm mb-1">
              <label htmlFor="delayFeedback" className="text-[#D0D5DD]">{t.delayFeedbackLabel}</label>
              <span className="font-mono tabular-nums text-[#F5A524] font-semibold">
                {delayFeedback}%
              </span>
            </div>
            <input
              id="delayFeedback"
              type="range"
              min={0}
              max={80}
              step={1}
              disabled={!delayEnabled}
              value={delayFeedback}
              onChange={(e) => onChange('delayFeedback', Number(e.target.value))}
              className="studio-slider disabled:cursor-not-allowed"
              style={trackBackground(delayFeedback, 0, 80)}
            />
          </div>

          <div>
            <div className="flex justify-between text-sm mb-1">
              <label htmlFor="delayMix" className="text-[#D0D5DD]">{t.delayMixLabel}</label>
              <span className="font-mono tabular-nums text-[#F5A524] font-semibold">
                {delayMix}%
              </span>
            </div>
            <input
              id="delayMix"
              type="range"
              min={0}
              max={100}
              step={1}
              disabled={!delayEnabled}
              value={delayMix}
              onChange={(e) => onChange('delayMix', Number(e.target.value))}
              className="studio-slider disabled:cursor-not-allowed"
              style={trackBackground(delayMix, 0, 100)}
            />
          </div>
        </div>
      </div>
    </section>
  );
});

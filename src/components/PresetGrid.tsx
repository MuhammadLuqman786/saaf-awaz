import { memo, type ReactNode } from 'react';
import {
  Check,
  GraduationCap,
  MessageSquareQuote,
  Mic,
  Radio,
  Smartphone,
  Sparkles,
  Wind,
} from 'lucide-react';
import type { Translations } from '../i18n';
import { PRESET_ORDER } from '../presets';
import type { PresetId } from '../types';

interface PresetGridProps {
  activePreset: PresetId;
  t: Translations;
  onSelectPreset: (id: Exclude<PresetId, 'custom'>) => void;
}

const PRESET_ICONS: Record<Exclude<PresetId, 'custom'>, ReactNode> = {
  youtube: <Mic className="w-5 h-5" />,
  reels: <Smartphone className="w-5 h-5" />,
  podcast: <Radio className="w-5 h-5" />,
  fan: <Wind className="w-5 h-5" />,
  lecture: <GraduationCap className="w-5 h-5" />,
  voicenote: <MessageSquareQuote className="w-5 h-5" />,
  naat: <Sparkles className="w-5 h-5" />,
};

export const PresetGrid = memo(function PresetGrid({
  activePreset,
  t,
  onSelectPreset,
}: PresetGridProps) {
  return (
    <section id="presets" className="scroll-mt-6 studio-enter studio-delay-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-[#F2F4F7]">
            {t.presetsTitle}
          </h2>
          <p className="text-sm text-[#98A2B3] mt-0.5">{t.presetsSubtitle}</p>
        </div>
        {activePreset === 'custom' && (
          <span className="text-xs font-mono text-[#F5A524]">{t.customActive}</span>
        )}
      </div>

      {/* Horizontal snap-scroll on mobile, balanced grid on tablet/desktop */}
      <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 pb-2 -mx-4 px-4 no-scrollbar sm:mx-0 sm:px-0 sm:pb-0 sm:overflow-visible sm:grid sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {PRESET_ORDER.map((id) => {
          const isActive = activePreset === id;
          const info = t.presets[id];
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectPreset(id)}
              aria-pressed={isActive}
              className={`group relative snap-start shrink-0 w-[72vw] max-w-[260px] sm:w-auto sm:max-w-none text-left rounded-2xl p-4 min-h-[108px] flex flex-col justify-between cursor-pointer border transition-all duration-200 focus-visible:outline-2 focus-visible:outline-[#F5A524] focus-visible:outline-offset-2 active:scale-[0.96] ${
                isActive
                  ? 'bg-gradient-to-br from-[#2B2112]/95 via-[#1E1912]/95 to-[#15181F]/95 border-[#F5A524]/85 text-[#F2F4F7] shadow-[0_0_0_1px_rgba(245,165,36,0.35),0_12px_28px_-12px_rgba(245,165,36,0.35)] scale-[1.01]'
                  : 'studio-card text-[#E4E7EC] hover:border-white/20 hover:-translate-y-0.5'
              }`}
            >
              <div className="flex items-start justify-between gap-2 mb-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all duration-200 ${
                    isActive
                      ? 'bg-[#F5A524] text-[#090B10] shadow-[0_4px_14px_-2px_rgba(245,165,36,0.55)]'
                      : 'bg-white/[0.06] text-[#CBD5E1] group-hover:bg-[#F5A524]/15 group-hover:text-[#F5A524]'
                  }`}
                >
                  {PRESET_ICONS[id]}
                </div>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="studio-pop w-6 h-6 rounded-full bg-[#F5A524] text-[#090B10] flex items-center justify-center shrink-0"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                )}
              </div>
              <div>
                <div className="text-[15px] font-semibold leading-snug text-[#F2F4F7]">
                  {info.title}
                </div>
                <div className="text-xs leading-relaxed text-[#98A2B3] mt-1">
                  {info.desc}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
});

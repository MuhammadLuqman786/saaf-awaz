import { memo, type CSSProperties } from 'react';
import type { Translations } from '../i18n';
import type { AudioSettings } from '../types';

interface CleanControlsProps {
  noiseClean: number;
  lowCutHz: number;
  deEsser: number;
  compressor: number;
  outputGainDb: number;
  t: Translations;
  onChange: <K extends keyof AudioSettings>(key: K, value: AudioSettings[K]) => void;
}

function trackBackground(value: number, min: number, max: number): CSSProperties {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return {
    '--slider-track': `linear-gradient(to right, #F5A524 ${pct}%, #232A36 ${pct}%)`,
  } as CSSProperties;
}

function bipolarTrackBackground(value: number, min: number, max: number): CSSProperties {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  const start = Math.min(50, pct);
  const end = Math.max(50, pct);
  return {
    '--slider-track': `linear-gradient(to right, #232A36 ${start}%, #F5A524 ${start}%, #F5A524 ${end}%, #232A36 ${end}%)`,
  } as CSSProperties;
}

export const CleanControls = memo(function CleanControls({
  noiseClean,
  lowCutHz,
  deEsser,
  compressor,
  outputGainDb,
  t,
  onChange,
}: CleanControlsProps) {
  const rows = [
    {
      id: 'noiseClean',
      label: t.noiseCleanLabel,
      desc: t.noiseCleanDesc,
      value: noiseClean,
      display: `${noiseClean}%`,
      min: 0,
      max: 100,
      step: 1,
      bipolar: false,
      onInput: (val: number) => onChange('noiseClean', val),
    },
    {
      id: 'lowCutHz',
      label: t.lowCutLabel,
      desc: t.lowCutDesc,
      value: lowCutHz,
      display: `${lowCutHz} Hz`,
      min: 20,
      max: 250,
      step: 5,
      bipolar: false,
      onInput: (val: number) => onChange('lowCutHz', val),
    },
    {
      id: 'deEsser',
      label: t.deEsserLabel,
      desc: t.deEsserDesc,
      value: deEsser,
      display: `${deEsser}%`,
      min: 0,
      max: 100,
      step: 1,
      bipolar: false,
      onInput: (val: number) => onChange('deEsser', val),
    },
    {
      id: 'compressor',
      label: t.compressorLabel,
      desc: t.compressorDesc,
      value: compressor,
      display: `${compressor}%`,
      min: 0,
      max: 100,
      step: 1,
      bipolar: false,
      onInput: (val: number) => onChange('compressor', val),
    },
    {
      id: 'outputGainDb',
      label: t.outputGainLabel,
      desc: t.outputGainDesc,
      value: outputGainDb,
      display: `${outputGainDb > 0 ? '+' : ''}${outputGainDb.toFixed(1)} dB`,
      min: -12,
      max: 12,
      step: 0.5,
      bipolar: true,
      onInput: (val: number) => onChange('outputGainDb', val),
    },
  ];

  return (
    <section
      id="clean"
      className="scroll-mt-6 studio-card studio-enter studio-delay-3 rounded-2xl p-5 sm:p-6 flex flex-col gap-5"
    >
      <div>
        <h2 className="text-xl font-display font-bold tracking-tight text-[#F2F4F7]">
          {t.cleanTitle}
        </h2>
        <p className="text-sm text-[#98A2B3] mt-0.5">{t.cleanSubtitle}</p>
      </div>

      <div className="flex flex-col divide-y divide-white/[0.06]">
        {rows.map((row, idx) => (
          <div key={row.id} className={idx === 0 ? 'pb-4' : idx === rows.length - 1 ? 'pt-4' : 'py-4'}>
            <div className="flex items-baseline justify-between gap-4 mb-1">
              <label
                htmlFor={row.id}
                className="text-[15px] font-medium text-[#F2F4F7] cursor-pointer"
              >
                {row.label}
              </label>
              <span className="text-sm font-mono tabular-nums font-semibold text-[#F5A524] whitespace-nowrap shrink-0">
                {row.display}
              </span>
            </div>
            <p className="text-xs text-[#8592A6] mb-1.5">{row.desc}</p>
            <input
              id={row.id}
              type="range"
              min={row.min}
              max={row.max}
              step={row.step}
              value={row.value}
              onChange={(e) => row.onInput(Number(e.target.value))}
              className="studio-slider"
              style={
                row.bipolar
                  ? bipolarTrackBackground(row.value, row.min, row.max)
                  : trackBackground(row.value, row.min, row.max)
              }
            />
          </div>
        ))}
      </div>
    </section>
  );
});

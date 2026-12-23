import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderPlus,
  Gauge,
  Info,
  Layers,
  Loader2,
  Mic,
  MicOff,
  Music,
  Scissors,
  Share2,
  Shield,
  Smartphone,
  Sparkles,
  Subtitles,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { computeEditedDuration, formatBytes, formatTime } from '../audio/dsp';
import type { Translations } from '../i18n';
import { buildShareSettingsUrl } from '../storage/localStore';
import type {
  AudioSettings,
  BatchItem,
  BgMusicMeta,
  CustomPreset,
  ExportFormat,
  SilenceRegion,
  TranscriptCue,
} from '../types';

export type MoreToolTab =
  | 'silence'
  | 'clean'
  | 'music'
  | 'speed'
  | 'batch'
  | 'presets'
  | 'captions'
  | 'pwa';

interface PwaState {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isOnline: boolean;
  install: () => Promise<boolean>;
}

interface MoreToolsSectionProps {
  activeTab: MoreToolTab;
  onTabChange: (tab: MoreToolTab) => void;
  settings: AudioSettings;
  duration: number;
  hasAudio: boolean;
  silenceRegions: SilenceRegion[];
  bgMusicMeta: BgMusicMeta | null;
  bgMusicError: string | null;
  customPresets: CustomPreset[];
  batchItems: BatchItem[];
  batchProcessing: boolean;
  batchFormat: ExportFormat;
  transcriptCues: TranscriptCue[];
  fillerCount: number;
  pwa: PwaState;
  t: Translations;
  onChangeSetting: <K extends keyof AudioSettings>(key: K, value: AudioSettings[K]) => void;
  onLoadBgMusic: (file: File) => void;
  onRemoveBgMusic: () => void;
  onSaveCustomPreset: (name: string) => void;
  onLoadCustomPreset: (preset: CustomPreset) => void;
  onDeleteCustomPreset: (id: string) => void;
  onAddBatchFiles: (files: FileList) => void;
  onClearBatch: () => void;
  onChangeBatchFormat: (fmt: ExportFormat) => void;
  onStartBatch: () => void;
  onTranscriptChange: (cues: TranscriptCue[]) => void;
  onNotify: (msg: string) => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function formatSrtTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.floor((safe - Math.floor(safe)) * 1000);
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)},${pad(ms, 3)}`;
}

function formatVttTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.floor((safe - Math.floor(safe)) * 1000);
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}.${pad(ms, 3)}`;
}

/**
 * Wraps cue text cleanly to max ~42 chars per line, max 2 lines.
 */
function wrapCaptionLines(rawText: string, maxCharsPerLine = 42): string {
  const words = rawText.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxCharsPerLine) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= 2) return lines.join('\n');
  return `${lines[0]}\n${lines.slice(1).join(' ')}`;
}

/**
 * Splits a long spoken utterance into readable cues (max ~84 chars / 2 lines, 1.0–6.0s each, non-overlapping).
 */
function splitIntoCaptionCues(
  text: string,
  startSec: number,
  endSec: number,
  idPrefix: string,
): TranscriptCue[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const chunks: string[] = [];
  let buf = '';
  for (const w of words) {
    if (!buf) {
      buf = w;
    } else if (buf.length + 1 + w.length <= 80) {
      buf += ` ${w}`;
    } else {
      chunks.push(buf);
      buf = w;
    }
  }
  if (buf) chunks.push(buf);

  const totalDur = Math.max(chunks.length * 1.0, Math.min(chunks.length * 6.0, endSec - startSec));
  const perChunk = totalDur / chunks.length;
  let cursor = startSec;
  return chunks.map((chunk, idx) => {
    const s = cursor;
    const rawDur = Math.max(1.0, Math.min(6.0, perChunk));
    const e = s + rawDur;
    cursor = e;
    return {
      id: `${idPrefix}-${idx}`,
      startSec: s,
      endSec: e,
      text: chunk,
    };
  });
}

function buildSrtContent(lines: TranscriptCue[]): string {
  return lines
    .map(
      (line, idx) =>
        `${idx + 1}\n${formatSrtTime(line.startSec)} --> ${formatSrtTime(line.endSec)}\n${wrapCaptionLines(line.text)}\n`,
    )
    .join('\n');
}

function buildVttContent(lines: TranscriptCue[]): string {
  const body = lines
    .map(
      (line) =>
        `${formatVttTime(line.startSec)} --> ${formatVttTime(line.endSec)}\n${wrapCaptionLines(line.text)}\n`,
    )
    .join('\n');
  return `WEBVTT\n\n${body}`;
}

function trackBackground(value: number, min: number, max: number): CSSProperties {
  const pct = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;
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

interface SwitchRowProps {
  id: string;
  label: string;
  desc: string;
  checked: boolean;
  onLabel: string;
  offLabel: string;
  disabled?: boolean;
  onToggle: () => void;
}

function SwitchRow({ id, label, desc, checked, onLabel, offLabel, disabled = false, onToggle }: SwitchRowProps) {
  return (
    <div className={`flex items-start sm:items-center justify-between gap-4 ${disabled ? 'opacity-55' : ''}`}>
      <div className="min-w-0">
        <label htmlFor={id} className={`text-[15px] font-medium text-[#F2F4F7] block ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
          {label}
        </label>
        <p className="text-xs text-[#8592A6] mt-0.5 leading-relaxed">{desc}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        disabled={disabled}
        aria-checked={checked}
        onClick={onToggle}
        className="flex items-center gap-2.5 min-h-[44px] px-2 cursor-pointer disabled:cursor-not-allowed shrink-0 focus-visible:outline-2 focus-visible:outline-[#F5A524] focus-visible:outline-offset-2 rounded-xl"
      >
        <span className={`text-xs font-semibold transition-colors ${checked ? 'text-[#F5A524]' : 'text-[#98A2B3]'}`}>
          {checked ? onLabel : offLabel}
        </span>
        <span
          className={`relative w-12 h-7 rounded-full border transition-colors duration-200 ${
            checked
              ? 'bg-[#F5A524] border-[#F5A524] shadow-[0_0_16px_-2px_rgba(245,165,36,0.6)]'
              : 'bg-[#1D2430] border-white/10'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5.5 h-5.5 rounded-full bg-white shadow transition-transform duration-200 ease-out ${
              checked ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </span>
      </button>
    </div>
  );
}

export const MoreToolsSection = memo(function MoreToolsSection({
  activeTab,
  onTabChange,
  settings,
  duration,
  hasAudio,
  silenceRegions,
  bgMusicMeta,
  bgMusicError,
  customPresets,
  batchItems,
  batchProcessing,
  batchFormat,
  transcriptCues,
  fillerCount,
  pwa,
  t,
  onChangeSetting,
  onLoadBgMusic,
  onRemoveBgMusic,
  onSaveCustomPreset,
  onLoadCustomPreset,
  onDeleteCustomPreset,
  onAddBatchFiles,
  onClearBatch,
  onChangeBatchFormat,
  onStartBatch,
  onTranscriptChange,
  onNotify,
}: MoreToolsSectionProps) {
  const musicInputRef = useRef<HTMLInputElement>(null);
  const batchInputRef = useRef<HTMLInputElement>(null);

  const [presetName, setPresetName] = useState('');
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);

  const [speechSupported] = useState<boolean>(() => getSpeechRecognitionCtor() !== null);
  const [captionsLang, setCaptionsLang] = useState<'en-US' | 'ur-PK'>('en-US');
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [captionsError, setCaptionsError] = useState<string | null>(null);
  const [srtUrl, setSrtUrl] = useState<string | null>(null);
  const [vttUrl, setVttUrl] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const listenStartMsRef = useRef<number>(0);
  const lastLineEndSecRef = useRef<number>(0);
  const srtUrlRef = useRef<string | null>(null);
  const vttUrlRef = useRef<string | null>(null);
  const cuesRef = useRef<TranscriptCue[]>(transcriptCues);
  cuesRef.current = transcriptCues;

  useEffect(() => {
    if (srtUrlRef.current) {
      URL.revokeObjectURL(srtUrlRef.current);
      srtUrlRef.current = null;
    }
    if (vttUrlRef.current) {
      URL.revokeObjectURL(vttUrlRef.current);
      vttUrlRef.current = null;
    }
    if (transcriptCues.length === 0) {
      setSrtUrl(null);
      setVttUrl(null);
      return;
    }
    const srtBlob = new Blob([buildSrtContent(transcriptCues)], { type: 'text/plain;charset=utf-8' });
    const nextSrtUrl = URL.createObjectURL(srtBlob);
    srtUrlRef.current = nextSrtUrl;
    setSrtUrl(nextSrtUrl);

    const vttBlob = new Blob([buildVttContent(transcriptCues)], { type: 'text/vtt;charset=utf-8' });
    const nextVttUrl = URL.createObjectURL(vttBlob);
    vttUrlRef.current = nextVttUrl;
    setVttUrl(nextVttUrl);
  }, [transcriptCues]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      if (srtUrlRef.current) {
        URL.revokeObjectURL(srtUrlRef.current);
        srtUrlRef.current = null;
      }
      if (vttUrlRef.current) {
        URL.revokeObjectURL(vttUrlRef.current);
        vttUrlRef.current = null;
      }
    };
  }, []);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsListening(false);
    setInterimText('');
  }, []);

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    setCaptionsError(null);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    const rec = new Ctor();
    rec.lang = captionsLang;
    rec.continuous = true;
    rec.interimResults = true;
    listenStartMsRef.current = Date.now();
    lastLineEndSecRef.current = cuesRef.current.length > 0
      ? cuesRef.current[cuesRef.current.length - 1].endSec
      : 0;

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript?.trim() ?? '';
        if (!text) continue;
        if (res.isFinal) {
          const nowSec = Math.max(
            lastLineEndSecRef.current + 1.0,
            (Date.now() - listenStartMsRef.current) / 1000,
          );
          const startSec = lastLineEndSecRef.current;
          const endSec = Math.max(startSec + 1.0, nowSec);
          const split = splitIntoCaptionCues(text, startSec, endSec, `${Date.now()}-${i}`);
          if (split.length > 0) {
            lastLineEndSecRef.current = split[split.length - 1].endSec;
            onTranscriptChange([...cuesRef.current, ...split]);
          }
        } else {
          interim += (interim ? ' ' : '') + text;
        }
      }
      setInterimText(interim);
    };

    rec.onerror = () => {
      setCaptionsError(t.captionsPermError);
      setIsListening(false);
      setInterimText('');
    };

    rec.onend = () => {
      setIsListening(false);
      setInterimText('');
    };

    try {
      rec.start();
      recognitionRef.current = rec;
      setIsListening(true);
    } catch {
      setCaptionsError(t.captionsPermError);
      setIsListening(false);
    }
  }, [captionsLang, t.captionsPermError, onTranscriptChange]);

  const effectiveTrimEnd = duration > 0
    ? settings.trimEnd > settings.trimStart + 0.05 && settings.trimEnd <= duration
      ? settings.trimEnd
      : duration
    : 0;

  const durationSummary = useMemo(
    () =>
      computeEditedDuration(
        duration,
        settings.trimStart,
        settings.trimEnd,
        settings.silenceRemove,
        silenceRegions,
        settings.speed,
      ),
    [duration, settings.trimStart, settings.trimEnd, settings.silenceRemove, silenceRegions, settings.speed],
  );

  const tabs: Array<{ id: MoreToolTab; label: string; icon: typeof Scissors }> = [
    { id: 'silence', label: t.tabSilence, icon: Scissors },
    { id: 'clean', label: t.tabClean, icon: Sparkles },
    { id: 'music', label: t.tabMusic, icon: Music },
    { id: 'speed', label: t.tabSpeedPitch, icon: Gauge },
    { id: 'batch', label: t.tabBatch, icon: Layers },
    { id: 'presets', label: t.tabPresets, icon: Bookmark },
    { id: 'captions', label: t.tabCaptions, icon: Subtitles },
    { id: 'pwa', label: t.tabPwa, icon: Smartphone },
  ];

  const handleShare = async () => {
    const url = buildShareSettingsUrl(settings);
    setShareUrl(url);
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      onNotify(t.shareCopiedMsg);
      window.setTimeout(() => setShareCopied(false), 2600);
    } catch {
      setShareCopied(false);
    }
  };

  const handleSavePresetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = presetName.trim();
    if (!cleaned) return;
    onSaveCustomPreset(cleaned);
    setPresetName('');
  };

  return (
    <section
      id="more-tools"
      className="scroll-mt-6 studio-card studio-enter rounded-2xl p-5 sm:p-6 flex flex-col gap-5"
    >
      <div>
        <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-[#F2F4F7]">
          {t.moreToolsTitle}
        </h2>
        <p className="text-sm text-[#98A2B3] mt-1">{t.moreToolsSubtitle}</p>
      </div>

      {/* Horizontal scrollable tab strip (mobile-friendly >=44px touch targets) */}
      <div
        role="tablist"
        aria-label={t.moreToolsTitle}
        className="flex items-center gap-2 overflow-x-auto pb-1.5 -mx-1 px-1 snap-x snap-mandatory"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onTabChange(tab.id)}
              className={`studio-btn snap-start min-h-[44px] px-3.5 rounded-xl text-xs sm:text-sm font-semibold border flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                active
                  ? 'bg-[#F5A524] text-[#090B10] border-[#F5A524] shadow-[0_6px_18px_-6px_rgba(245,165,36,0.65)]'
                  : 'bg-white/[0.04] text-[#CBD5E1] border-white/[0.08] hover:bg-white/[0.09] hover:text-[#F2F4F7]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Tool Panel */}
      <div className="rounded-xl bg-[#0B0E14]/80 border border-white/[0.07] p-4 sm:p-5">
        {activeTab === 'silence' && (
          <div className="flex flex-col gap-5">
            <SwitchRow
              id="silenceRemoveToggle"
              label={t.silenceToggleLabel}
              desc={t.silenceToggleDesc}
              checked={settings.silenceRemove}
              onLabel={t.delayOn}
              offLabel={t.delayOff}
              onToggle={() => onChangeSetting('silenceRemove', !settings.silenceRemove)}
            />

            <div className={`transition-opacity ${settings.silenceRemove ? 'opacity-100' : 'opacity-45'}`}>
              <div className="flex items-baseline justify-between gap-4 mb-1">
                <label htmlFor="silenceSensitivity" className="text-sm font-medium text-[#E4E7EC]">
                  {t.silenceSensLabel}
                </label>
                <span className="font-mono tabular-nums text-sm font-semibold text-[#F5A524]">
                  {settings.silenceSensitivity}%
                </span>
              </div>
              <p className="text-xs text-[#8592A6] mb-1.5">{t.silenceSensDesc}</p>
              <input
                id="silenceSensitivity"
                type="range"
                min={0}
                max={100}
                step={1}
                disabled={!settings.silenceRemove}
                value={settings.silenceSensitivity}
                onChange={(e) => onChangeSetting('silenceSensitivity', Number(e.target.value))}
                className="studio-slider disabled:cursor-not-allowed"
                style={trackBackground(settings.silenceSensitivity, 0, 100)}
              />
            </div>

            <div className="border-t border-white/[0.06]" />

            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-[#F2F4F7]">{t.trimTitle}</h3>
                {(settings.trimStart > 0.01 || settings.trimEnd > 0.01) && (
                  <button
                    type="button"
                    onClick={() => {
                      onChangeSetting('trimStart', 0);
                      onChangeSetting('trimEnd', 0);
                    }}
                    className="min-h-[36px] px-3 rounded-lg text-xs font-semibold bg-white/[0.05] hover:bg-white/[0.1] text-[#D0D5DD] border border-white/[0.09] cursor-pointer"
                  >
                    {t.resetTrimBtn}
                  </button>
                )}
              </div>

              {!hasAudio || duration <= 0 ? (
                <p className="text-xs text-[#8592A6]">{t.needFileForTrim}</p>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <label htmlFor="trimStart" className="text-[#D0D5DD]">{t.trimStartLabel}</label>
                        <span className="font-mono tabular-nums text-[#F5A524] font-semibold">
                          {formatTime(settings.trimStart)}
                        </span>
                      </div>
                      <input
                        id="trimStart"
                        type="range"
                        min={0}
                        max={Math.max(0.1, Number((duration - 0.2).toFixed(2)))}
                        step={0.1}
                        value={Math.min(settings.trimStart, Math.max(0, duration - 0.2))}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          const limit = effectiveTrimEnd > 0 ? effectiveTrimEnd - 0.2 : duration - 0.2;
                          onChangeSetting('trimStart', Math.max(0, Math.min(limit, v)));
                        }}
                        className="studio-slider"
                        style={trackBackground(settings.trimStart, 0, Math.max(0.1, duration - 0.2))}
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <label htmlFor="trimEnd" className="text-[#D0D5DD]">{t.trimEndLabel}</label>
                        <span className="font-mono tabular-nums text-[#F5A524] font-semibold">
                          {formatTime(effectiveTrimEnd)}
                        </span>
                      </div>
                      <input
                        id="trimEnd"
                        type="range"
                        min={0.2}
                        max={Number(duration.toFixed(2))}
                        step={0.1}
                        value={Math.max(0.2, effectiveTrimEnd)}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          const clamped = Math.max(settings.trimStart + 0.2, Math.min(duration, v));
                          onChangeSetting('trimEnd', clamped >= duration - 0.05 ? 0 : clamped);
                        }}
                        className="studio-slider"
                        style={trackBackground(effectiveTrimEnd, 0.2, duration)}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    <div className="rounded-lg bg-white/[0.03] border border-white/[0.06] p-3">
                      <div className="text-[11px] text-[#8592A6]">{t.originalDurShort}</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-[#F2F4F7] mt-0.5">
                        {formatTime(duration)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] border border-white/[0.06] p-3">
                      <div className="text-[11px] text-[#8592A6]">{t.regionsFoundLabel}</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-[#F2F4F7] mt-0.5">
                        {silenceRegions.length}
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] border border-white/[0.06] p-3">
                      <div className="text-[11px] text-[#8592A6]">{t.removedSilenceLabel}</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-[#FB7185] mt-0.5">
                        -{formatTime(durationSummary.removedSilence)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#261E11]/60 border border-[#F5A524]/35 p-3">
                      <div className="text-[11px] text-[#FCD34D]">{t.resultingDurLabel}</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-[#F5A524] mt-0.5">
                        {formatTime(durationSummary.finalDuration)}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-[#8592A6]">{t.silenceExportNote}</p>
                </>
              )}
            </div>
          </div>
        )}

        {activeTab === 'clean' && (
          <div className="flex flex-col divide-y divide-white/[0.06]">
            <div className="pb-4">
              <div className="flex items-baseline justify-between gap-4 mb-1">
                <label htmlFor="deReverb" className="text-[15px] font-medium text-[#F2F4F7]">
                  {t.deReverbLabel}
                </label>
                <span className="font-mono tabular-nums text-sm font-semibold text-[#F5A524]">
                  {settings.deReverb}%
                </span>
              </div>
              <p className="text-xs text-[#8592A6] mb-1.5">{t.deReverbDesc}</p>
              <input
                id="deReverb"
                type="range"
                min={0}
                max={100}
                step={1}
                value={settings.deReverb}
                onChange={(e) => onChangeSetting('deReverb', Number(e.target.value))}
                className="studio-slider"
                style={trackBackground(settings.deReverb, 0, 100)}
              />
            </div>

            <div className="py-4">
              <SwitchRow
                id="humRemoval50"
                label={t.hum50Label}
                desc={t.hum50Desc}
                checked={settings.humRemoval50}
                onLabel={t.humOn}
                offLabel={t.humOff}
                onToggle={() => onChangeSetting('humRemoval50', !settings.humRemoval50)}
              />
            </div>

            <div className="py-4">
              <div className="flex items-baseline justify-between gap-4 mb-1">
                <label htmlFor="plosiveReduce" className="text-[15px] font-medium text-[#F2F4F7]">
                  {t.plosiveLabel}
                </label>
                <span className="font-mono tabular-nums text-sm font-semibold text-[#F5A524]">
                  {settings.plosiveReduce}%
                </span>
              </div>
              <p className="text-xs text-[#8592A6] mb-1.5">{t.plosiveDesc}</p>
              <input
                id="plosiveReduce"
                type="range"
                min={0}
                max={100}
                step={1}
                value={settings.plosiveReduce}
                onChange={(e) => onChangeSetting('plosiveReduce', Number(e.target.value))}
                className="studio-slider"
                style={trackBackground(settings.plosiveReduce, 0, 100)}
              />
            </div>

            <div className="py-4">
              <SwitchRow
                id="mouthClickRepair"
                label={t.mouthClickLabel}
                desc={t.mouthClickDesc}
                checked={settings.mouthClickRepair}
                onLabel={t.humOn}
                offLabel={t.humOff}
                onToggle={() => onChangeSetting('mouthClickRepair', !settings.mouthClickRepair)}
              />
            </div>

            <div className="pt-4 flex flex-col gap-1.5">
              <SwitchRow
                id="removeFillerWords"
                label={t.fillerWordsLabel}
                desc={t.fillerWordsDesc}
                checked={transcriptCues.length > 0 && settings.removeFillerWords}
                disabled={transcriptCues.length === 0}
                onLabel={t.humOn}
                offLabel={t.humOff}
                onToggle={() => onChangeSetting('removeFillerWords', !settings.removeFillerWords)}
              />
              {transcriptCues.length === 0 ? (
                <p className="text-xs text-[#FCD34D]/85">{t.fillerDisabledHint}</p>
              ) : (
                <p className="text-xs font-mono text-[#98A2B3]">
                  {fillerCount} {t.fillerFoundCount}
                </p>
              )}
            </div>
          </div>
        )}

        {activeTab === 'music' && (
          <div className="flex flex-col gap-5">
            <input
              ref={musicInputRef}
              type="file"
              accept=".mp3,.wav,.flac,.m4a,.ogg,audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onLoadBgMusic(file);
                e.target.value = '';
              }}
            />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold text-[#F2F4F7]">{t.bgMusicTitle}</h3>
                <p className="text-xs text-[#8592A6] mt-0.5">{t.bgMusicDesc}</p>
                {bgMusicMeta ? (
                  <p className="text-xs font-mono tabular-nums text-[#F5A524] mt-1.5 truncate">
                    {bgMusicMeta.name} · {formatTime(bgMusicMeta.duration)}
                    {bgMusicMeta.sizeBytes ? ` · ${formatBytes(bgMusicMeta.sizeBytes)}` : ''}
                  </p>
                ) : (
                  <p className="text-xs text-[#6E7A8D] mt-1.5">{t.noMusicLoaded}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => musicInputRef.current?.click()}
                  className="studio-btn min-h-[46px] px-4 rounded-xl text-sm font-semibold bg-white/[0.07] hover:bg-white/[0.12] text-[#F2F4F7] border border-white/[0.12] flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-4 h-4 text-[#F5A524]" />
                  <span>{bgMusicMeta ? t.changeMusicBtn : t.addMusicBtn}</span>
                </button>
                {bgMusicMeta && (
                  <button
                    type="button"
                    onClick={onRemoveBgMusic}
                    className="studio-btn min-h-[46px] px-3.5 rounded-xl text-sm font-medium bg-[#221417]/80 hover:bg-[#311B20] text-[#FCA5A5] border border-[#5B2932] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{t.removeMusicBtn}</span>
                  </button>
                )}
              </div>
            </div>

            {bgMusicError && (
              <div className="rounded-lg bg-[#221216] border border-[#5E2832] px-3 py-2 text-xs text-[#FCA5A5]">
                {bgMusicError}
              </div>
            )}

            <div className={`flex flex-col gap-4 transition-opacity ${bgMusicMeta ? 'opacity-100' : 'opacity-45'}`}>
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <label htmlFor="bgMusicVolume" className="text-[#D0D5DD]">{t.bgMusicVolumeLabel}</label>
                  <span className="font-mono tabular-nums text-[#F5A524] font-semibold">
                    {settings.bgMusicVolume}%
                  </span>
                </div>
                <input
                  id="bgMusicVolume"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  disabled={!bgMusicMeta}
                  value={settings.bgMusicVolume}
                  onChange={(e) => onChangeSetting('bgMusicVolume', Number(e.target.value))}
                  className="studio-slider disabled:cursor-not-allowed"
                  style={trackBackground(settings.bgMusicVolume, 0, 100)}
                />
              </div>

              <SwitchRow
                id="bgDuckingToggle"
                label={t.bgDuckingLabel}
                desc={t.bgDuckingDesc}
                checked={settings.bgDucking}
                onLabel={t.delayOn}
                offLabel={t.delayOff}
                onToggle={() => onChangeSetting('bgDucking', !settings.bgDucking)}
              />

              <div className={`transition-opacity ${settings.bgDucking && bgMusicMeta ? 'opacity-100' : 'opacity-45'}`}>
                <div className="flex justify-between text-sm mb-1">
                  <label htmlFor="bgDuckAmount" className="text-[#D0D5DD]">{t.bgDuckAmountLabel}</label>
                  <span className="font-mono tabular-nums text-[#F5A524] font-semibold">
                    {settings.bgDuckAmount}%
                  </span>
                </div>
                <input
                  id="bgDuckAmount"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  disabled={!bgMusicMeta || !settings.bgDucking}
                  value={settings.bgDuckAmount}
                  onChange={(e) => onChangeSetting('bgDuckAmount', Number(e.target.value))}
                  className="studio-slider disabled:cursor-not-allowed"
                  style={trackBackground(settings.bgDuckAmount, 0, 100)}
                />
              </div>
            </div>

            <p className="text-xs text-[#8592A6]">{t.bgMusicLoopNote}</p>
          </div>
        )}

        {activeTab === 'speed' && (
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <label htmlFor="speedSlider" className="text-[#F2F4F7] font-medium">
                    {t.speedLabel}
                  </label>
                  <span className="font-mono tabular-nums text-[#F5A524] font-semibold">
                    {settings.speed.toFixed(2)}x
                  </span>
                </div>
                <p className="text-xs text-[#8592A6] mb-1.5">{t.speedDesc}</p>
                <input
                  id="speedSlider"
                  type="range"
                  min={0.8}
                  max={1.5}
                  step={0.05}
                  value={settings.speed}
                  onChange={(e) => onChangeSetting('speed', Number(e.target.value))}
                  className="studio-slider"
                  style={trackBackground(settings.speed, 0.8, 1.5)}
                />
              </div>

              <div>
                <div className="flex justify-between text-sm mb-1">
                  <label htmlFor="pitchSlider" className="text-[#F2F4F7] font-medium">
                    {t.pitchLabel}
                  </label>
                  <span className="font-mono tabular-nums text-[#F5A524] font-semibold">
                    {settings.pitchSemitones > 0 ? '+' : ''}
                    {settings.pitchSemitones.toFixed(1)} {t.semitonesUnit}
                  </span>
                </div>
                <p className="text-xs text-[#8592A6] mb-1.5">{t.pitchDesc}</p>
                <input
                  id="pitchSlider"
                  type="range"
                  min={-6}
                  max={6}
                  step={0.5}
                  value={settings.pitchSemitones}
                  onChange={(e) => onChangeSetting('pitchSemitones', Number(e.target.value))}
                  className="studio-slider"
                  style={bipolarTrackBackground(settings.pitchSemitones, -6, 6)}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  onChangeSetting('speed', 1.0);
                  onChangeSetting('pitchSemitones', 0);
                }}
                className="min-h-[42px] px-4 rounded-xl text-xs font-semibold bg-white/[0.06] hover:bg-white/[0.11] text-[#E4E7EC] border border-white/[0.1] cursor-pointer"
              >
                {t.resetSpeedPitchBtn}
              </button>
              {hasAudio && duration > 0 && (
                <span className="text-xs font-mono tabular-nums text-[#98A2B3]">
                  {t.resultingDurLabel}: <strong className="text-[#F5A524]">{formatTime(durationSummary.finalDuration)}</strong>
                </span>
              )}
            </div>

            <div className="rounded-xl bg-[#271E10]/55 border border-[#F5A524]/30 p-3.5 flex items-start gap-2.5 text-xs text-[#FDE68A] leading-relaxed">
              <Info className="w-4 h-4 text-[#F5A524] shrink-0 mt-0.5" />
              <span>{t.speedPitchHonestNote}</span>
            </div>
          </div>
        )}

        {activeTab === 'batch' && (
          <div className="flex flex-col gap-5">
            <input
              ref={batchInputRef}
              type="file"
              multiple
              accept=".mp3,.wav,.flac,.m4a,.ogg,audio/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onAddBatchFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-[15px] font-semibold text-[#F2F4F7]">{t.batchTitle}</h3>
                <p className="text-xs text-[#8592A6] mt-0.5">{t.batchDesc}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={batchProcessing}
                  onClick={() => batchInputRef.current?.click()}
                  className="studio-btn min-h-[46px] px-4 rounded-xl text-sm font-semibold bg-white/[0.07] hover:bg-white/[0.12] text-[#F2F4F7] border border-white/[0.12] flex items-center gap-2 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                >
                  <FolderPlus className="w-4 h-4 text-[#F5A524]" />
                  <span>{t.batchSelectBtn}</span>
                </button>
                {batchItems.length > 0 && (
                  <button
                    type="button"
                    disabled={batchProcessing}
                    onClick={onClearBatch}
                    className="studio-btn min-h-[46px] px-3.5 rounded-xl text-sm font-medium bg-white/[0.04] hover:bg-white/[0.09] text-[#D0D5DD] border border-white/[0.09] disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  >
                    {t.batchClearBtn}
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#98A2B3]">{t.batchFormatLabel}:</span>
                <div className="inline-flex p-1 rounded-xl bg-white/[0.04] border border-white/[0.08]">
                  {(['mp3', 'wav'] as ExportFormat[]).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      disabled={batchProcessing}
                      onClick={() => onChangeBatchFormat(fmt)}
                      className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold uppercase transition-colors cursor-pointer disabled:opacity-50 ${
                        batchFormat === fmt
                          ? 'bg-[#F5A524] text-[#090B10]'
                          : 'text-[#CBD5E1] hover:text-[#F2F4F7]'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={batchItems.length === 0 || batchProcessing}
                onClick={onStartBatch}
                className="studio-btn min-h-[48px] px-5 rounded-xl text-sm font-semibold bg-gradient-to-r from-[#F5A524] to-[#FBBF24] hover:from-[#FBBF24] hover:to-[#FCD34D] text-[#090B10] shadow-[0_8px_22px_-10px_rgba(245,165,36,0.65)] flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
              >
                {batchProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t.batchProcessingBtn}</span>
                  </>
                ) : (
                  <span>{t.batchProcessBtn}</span>
                )}
              </button>
            </div>

            {batchItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.12] px-4 py-6 text-center text-xs text-[#8592A6]">
                {t.batchEmpty}
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {batchItems.map((item) => {
                  const statusLabel =
                    item.status === 'queued'
                      ? t.batchStatusQueued
                      : item.status === 'processing'
                      ? `${t.batchStatusProcessing} ${item.progress}%`
                      : item.status === 'done'
                      ? t.batchStatusDone
                      : t.batchStatusError;

                  return (
                    <div
                      key={item.id}
                      className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3.5 flex flex-col gap-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#F2F4F7] truncate">{item.name}</div>
                          <div className="text-xs font-mono tabular-nums text-[#8592A6] mt-0.5">
                            {formatBytes(item.sizeBytes)} ·{' '}
                            <span
                              className={
                                item.status === 'done'
                                  ? 'text-[#34D399]'
                                  : item.status === 'error'
                                  ? 'text-[#FCA5A5]'
                                  : item.status === 'processing'
                                  ? 'text-[#F5A524]'
                                  : 'text-[#98A2B3]'
                              }
                            >
                              {statusLabel}
                            </span>
                            {item.outSizeBytes ? ` · ${formatBytes(item.outSizeBytes)}` : ''}
                          </div>
                        </div>

                        {item.status === 'done' && item.downloadUrl && item.outName && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <a
                              href={item.downloadUrl}
                              download={item.outName}
                              type={item.mimeType}
                              className="studio-btn min-h-[42px] px-3.5 rounded-lg text-xs font-semibold bg-[#10B981] hover:bg-[#34D399] text-[#052E1E] flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{t.downloadFileBtn}</span>
                            </a>
                            <a
                              href={item.downloadUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[42px] px-3 rounded-lg text-xs font-medium bg-white/[0.06] hover:bg-white/[0.11] text-[#E4E7EC] border border-white/[0.1] flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>{t.openInNewTab}</span>
                            </a>
                          </div>
                        )}
                      </div>

                      {item.status === 'processing' && (
                        <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-[#F5A524] to-[#FCD34D] transition-all duration-200"
                            style={{ width: `${Math.max(4, item.progress)}%` }}
                          />
                        </div>
                      )}

                      {item.status === 'error' && item.errorMessage && (
                        <div className="text-xs text-[#FCA5A5]">{item.errorMessage}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <p className="text-xs text-[#8592A6]">{t.batchNote}</p>
          </div>
        )}

        {activeTab === 'presets' && (
          <div className="flex flex-col gap-5">
            <div>
              <h3 className="text-[15px] font-semibold text-[#F2F4F7]">{t.customPresetsTitle}</h3>
              <p className="text-xs text-[#8592A6] mt-0.5">{t.customPresetsDesc}</p>
            </div>

            <form onSubmit={handleSavePresetSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={presetName}
                maxLength={50}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder={t.presetNamePlaceholder}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#07090D] border border-white/[0.12] text-sm text-[#F2F4F7] placeholder:text-[#6E7A8D] focus:outline-none focus:border-[#F5A524]"
              />
              <button
                type="submit"
                disabled={!presetName.trim()}
                className="studio-btn min-h-[46px] px-5 rounded-xl text-sm font-semibold bg-[#F5A524] hover:bg-[#FBBF24] text-[#090B10] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                {t.savePresetBtn}
              </button>
            </form>

            {customPresets.length === 0 ? (
              <p className="text-xs text-[#8592A6]">{t.noSavedPresets}</p>
            ) : (
              <div className="flex flex-col gap-2">
                {customPresets.map((preset) => (
                  <div
                    key={preset.id}
                    className="rounded-xl bg-white/[0.03] border border-white/[0.08] px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#F2F4F7] truncate">{preset.name}</div>
                      <div className="text-[11px] font-mono tabular-nums text-[#8592A6]">
                        {preset.settings.noiseClean}% · {preset.settings.lowCutHz}Hz · {preset.settings.speed.toFixed(2)}x
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onLoadCustomPreset(preset)}
                        className="min-h-[40px] px-3.5 rounded-lg text-xs font-semibold bg-white/[0.07] hover:bg-white/[0.13] text-[#F2F4F7] border border-white/[0.1] cursor-pointer"
                      >
                        {t.loadPresetBtn}
                      </button>
                      <button
                        type="button"
                        aria-label={`${t.deletePresetBtn} ${preset.name}`}
                        onClick={() => onDeleteCustomPreset(preset.id)}
                        className="min-h-[40px] min-w-[40px] rounded-lg bg-[#221417]/80 hover:bg-[#311B20] text-[#FCA5A5] border border-[#5B2932] flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="border-t border-white/[0.06] pt-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleShare}
                  className="studio-btn min-h-[46px] px-5 rounded-xl text-sm font-semibold bg-white/[0.07] hover:bg-white/[0.12] text-[#F2F4F7] border border-white/[0.12] flex items-center gap-2 cursor-pointer"
                >
                  {shareCopied ? (
                    <Check className="w-4 h-4 text-[#34D399]" />
                  ) : (
                    <Share2 className="w-4 h-4 text-[#F5A524]" />
                  )}
                  <span>{shareCopied ? t.shareCopiedMsg : t.shareSettingsBtn}</span>
                </button>
              </div>

              {shareUrl && !shareCopied && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs text-[#98A2B3]">{t.shareFallbackLabel}</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={shareUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      className="flex-1 min-h-[42px] px-3 rounded-lg bg-[#07090D] border border-white/[0.12] text-xs font-mono text-[#CBD5E1]"
                    />
                    <Copy className="w-4 h-4 text-[#8592A6] shrink-0" />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'captions' && (
          <div className="flex flex-col gap-4">
            <div>
              <h3 className="text-[15px] font-semibold text-[#F2F4F7]">{t.captionsTitle}</h3>
            </div>

            {!speechSupported ? (
              <div className="rounded-xl bg-[#271E10]/55 border border-[#F5A524]/30 p-4 flex flex-col gap-1.5">
                <div className="text-sm font-semibold text-[#FDE68A]">{t.captionsUnsupported}</div>
                <p className="text-xs text-[#D6C29D] leading-relaxed">{t.captionsUnsupportedDetail}</p>
              </div>
            ) : (
              <>
                <div className="rounded-xl bg-[#271E10]/55 border border-[#F5A524]/30 p-3 flex items-start gap-2.5 text-xs text-[#FDE68A]">
                  <Info className="w-4 h-4 text-[#F5A524] shrink-0 mt-0.5" />
                  <span>{t.captionsMicWarning}</span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#98A2B3]">{t.captionsLangLabel}:</span>
                    <div className="inline-flex p-1 rounded-xl bg-white/[0.04] border border-white/[0.08]">
                      <button
                        type="button"
                        disabled={isListening}
                        onClick={() => setCaptionsLang('en-US')}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                          captionsLang === 'en-US' ? 'bg-[#F5A524] text-[#090B10]' : 'text-[#CBD5E1]'
                        }`}
                      >
                        {t.captionsEnglish}
                      </button>
                      <button
                        type="button"
                        disabled={isListening}
                        onClick={() => setCaptionsLang('ur-PK')}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                          captionsLang === 'ur-PK' ? 'bg-[#F5A524] text-[#090B10]' : 'text-[#CBD5E1]'
                        }`}
                      >
                        {t.captionsUrdu}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={isListening ? stopListening : startListening}
                      className={`studio-btn min-h-[46px] px-4 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer ${
                        isListening
                          ? 'bg-[#BE123C] hover:bg-[#E11D48] text-white'
                          : 'bg-[#F5A524] hover:bg-[#FBBF24] text-[#090B10]'
                      }`}
                    >
                      {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      <span>{isListening ? t.captionsStopBtn : t.captionsStartBtn}</span>
                    </button>

                    {transcriptCues.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onTranscriptChange([])}
                        className="min-h-[46px] px-3.5 rounded-xl text-xs font-medium bg-white/[0.05] hover:bg-white/[0.1] text-[#D0D5DD] border border-white/[0.09] cursor-pointer"
                      >
                        {t.captionsClearBtn}
                      </button>
                    )}

                    {srtUrl && (
                      <a
                        href={srtUrl}
                        download="saaf_awaz_captions.srt"
                        className="studio-btn min-h-[46px] px-4 rounded-xl text-sm font-semibold bg-[#10B981] hover:bg-[#34D399] text-[#052E1E] flex items-center gap-1.5"
                      >
                        <Download className="w-4 h-4" />
                        <span>{t.captionsDownloadSrt}</span>
                      </a>
                    )}

                    {vttUrl && (
                      <a
                        href={vttUrl}
                        download="saaf_awaz_captions.vtt"
                        className="studio-btn min-h-[46px] px-4 rounded-xl text-sm font-semibold bg-white/[0.08] hover:bg-white/[0.14] text-[#F2F4F7] border border-white/[0.14] flex items-center gap-1.5"
                      >
                        <Download className="w-4 h-4" />
                        <span>{t.captionsDownloadVtt}</span>
                      </a>
                    )}
                  </div>
                </div>

                {captionsError && (
                  <div className="rounded-lg bg-[#221216] border border-[#5E2832] px-3 py-2 text-xs text-[#FCA5A5]">
                    {captionsError}
                  </div>
                )}

                {isListening && (
                  <div className="text-xs font-medium text-[#FCD34D]">{t.captionsListening}</div>
                )}

                {transcriptCues.length > 0 && (
                  <p className="text-xs text-[#98A2B3]">{t.captionsEditHint}</p>
                )}

                <div className="rounded-xl bg-[#07090D] border border-white/[0.08] p-3.5 min-h-[112px] max-h-72 overflow-y-auto flex flex-col gap-2.5">
                  {transcriptCues.length === 0 && !interimText ? (
                    <span className="text-xs text-[#6E7A8D]">{t.captionsEmpty}</span>
                  ) : (
                    <>
                      {transcriptCues.map((line) => (
                        <div key={line.id} className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5">
                          <span className="font-mono tabular-nums text-[11px] text-[#F5A524] shrink-0 whitespace-nowrap">
                            {formatTime(line.startSec)} – {formatTime(line.endSec)}
                          </span>
                          <input
                            type="text"
                            dir="auto"
                            value={line.text}
                            placeholder={t.captionsCuePlaceholder}
                            onChange={(e) => {
                              const val = e.target.value;
                              onTranscriptChange(
                                transcriptCues.map((c) => (c.id === line.id ? { ...c, text: val } : c)),
                              );
                            }}
                            className="flex-1 min-h-[38px] px-3 rounded-lg bg-white/[0.04] border border-white/[0.08] text-sm text-[#E4E7EC] focus:outline-none focus:border-[#F5A524]"
                          />
                        </div>
                      ))}
                      {interimText && (
                        <div className="text-sm text-[#98A2B3] italic" dir="auto">
                          {interimText}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {activeTab === 'pwa' && (
          <div className="flex flex-col gap-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-[15px] font-semibold text-[#F2F4F7]">{t.pwaTitle}</h3>
                <p className="text-xs text-[#8592A6] mt-0.5">{t.pwaDesc}</p>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-medium shrink-0">
                {pwa.isOnline ? (
                  <Wifi className="w-4 h-4 text-[#34D399]" />
                ) : (
                  <WifiOff className="w-4 h-4 text-[#F5A524]" />
                )}
              </div>
            </div>

            <div className="text-xs font-mono text-[#98A2B3]">
              {pwa.isOnline ? t.pwaStatusOnline : t.pwaStatusOffline}
            </div>

            {pwa.isInstalled ? (
              <div className="rounded-xl bg-[#0F241C] border border-[#1E5641] p-4 flex items-start gap-3">
                <Shield className="w-5 h-5 text-[#34D399] shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold text-[#6EE7B7]">{t.pwaInstalledTitle}</div>
                  <p className="text-xs text-[#A7F3D0]/85 mt-0.5">{t.pwaInstalledDesc}</p>
                </div>
              </div>
            ) : pwa.isInstallable ? (
              <div>
                <button
                  type="button"
                  onClick={() => void pwa.install()}
                  className="studio-btn min-h-[50px] px-6 rounded-xl text-sm font-semibold bg-gradient-to-r from-[#F5A524] to-[#FBBF24] hover:from-[#FBBF24] hover:to-[#FCD34D] text-[#090B10] shadow-[0_8px_22px_-10px_rgba(245,165,36,0.65)] flex items-center gap-2 cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>{t.pwaInstallBtn}</span>
                </button>
              </div>
            ) : pwa.isIOS ? (
              <div className="rounded-xl bg-white/[0.04] border border-white/[0.1] p-4 flex flex-col gap-1">
                <div className="text-sm font-semibold text-[#F2F4F7]">{t.pwaIosTitle}</div>
                <p className="text-xs text-[#CBD5E1] leading-relaxed">{t.pwaIosSteps}</p>
              </div>
            ) : (
              <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-4 flex items-start gap-2.5 text-xs text-[#98A2B3] leading-relaxed">
                <Info className="w-4 h-4 text-[#F5A524] shrink-0 mt-0.5" />
                <span>{t.pwaUnavailableNote}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
});

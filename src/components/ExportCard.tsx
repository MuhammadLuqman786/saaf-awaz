import { memo } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Film,
  Loader2,
  RotateCcw,
  X,
} from 'lucide-react';
import { formatBytes } from '../audio/dsp';
import type { Translations } from '../i18n';
import { LOUDNESS_PROFILE_ORDER, LOUDNESS_PROFILES } from '../presets';
import type {
  ExportFormat,
  ExportState,
  LoudnessProfile,
  ReadyExport,
  ReadyVideoExport,
} from '../types';

export interface VideoExportUiState {
  status: 'idle' | 'rendering' | 'done' | 'error';
  progress: number;
  errorMessage: string | null;
}

interface ExportCardProps {
  loudnessProfile: LoudnessProfile;
  hasAudio: boolean;
  exportState: ExportState;
  readyExport: ReadyExport | null;
  isVideo?: boolean;
  detectedVideoFormat?: { label: string; extension: 'mp4' | 'webm'; supported: boolean } | null;
  videoExportState?: VideoExportUiState;
  readyVideoExport?: ReadyVideoExport | null;
  t: Translations;
  onChangeLoudnessProfile: (profile: LoudnessProfile) => void;
  onExport: (format: ExportFormat) => void;
  onExportVideo?: () => void;
  onCancelVideoExport?: () => void;
}

export const ExportCard = memo(function ExportCard({
  loudnessProfile,
  hasAudio,
  exportState,
  readyExport,
  isVideo = false,
  detectedVideoFormat = null,
  videoExportState,
  readyVideoExport = null,
  t,
  onChangeLoudnessProfile,
  onExport,
  onExportVideo,
  onCancelVideoExport,
}: ExportCardProps) {
  const isBusy = exportState.status === 'rendering' || exportState.status === 'encoding';
  const isVideoBusy = videoExportState?.status === 'rendering';
  const stageIndex =
    exportState.status === 'rendering'
      ? 0
      : exportState.status === 'encoding'
      ? 1
      : exportState.status === 'done' || readyExport
      ? 2
      : -1;

  return (
    <section
      id="export"
      className="scroll-mt-6 studio-card studio-enter studio-delay-5 rounded-2xl p-5 sm:p-6 flex flex-col gap-5"
    >
      <div>
        <h2 className="text-xl font-display font-bold tracking-tight text-[#F2F4F7]">
          {t.exportTitle}
        </h2>
        <p className="text-sm text-[#98A2B3] mt-0.5">{t.exportSubtitle}</p>
      </div>

      {/* 5-Profile Loudness Target Selector */}
      <div>
        <div className="text-sm font-medium text-[#E4E7EC] mb-2.5">
          {t.loudnessTargetLabel}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {LOUDNESS_PROFILE_ORDER.map((profileId) => {
            const spec = LOUDNESS_PROFILES[profileId];
            const copy = t.loudnessProfiles[profileId];
            const active = loudnessProfile === profileId;
            return (
              <button
                key={profileId}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeLoudnessProfile(profileId)}
                className={`studio-btn text-left rounded-xl p-3.5 min-h-[72px] cursor-pointer border flex flex-col justify-between ${
                  active
                    ? 'bg-gradient-to-br from-[#2B2112]/90 to-[#191611]/90 border-[#F5A524]/85 shadow-[0_0_0_1px_rgba(245,165,36,0.28)]'
                    : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.07]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-sm font-semibold text-[#F2F4F7] truncate">
                    {copy.label}
                  </span>
                  {active && (
                    <Check className="w-3.5 h-3.5 stroke-[2.6] text-[#F5A524] shrink-0" />
                  )}
                </div>
                <div className="font-mono text-[11px] tabular-nums text-[#98A2B3] mt-1">
                  {spec.specText || copy.desc}
                </div>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-[#8592A6] mt-2.5">{t.limiterNote}</p>
      </div>

      {/* Export Audio Trigger Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          disabled={!hasAudio || isBusy}
          onClick={() => onExport('wav')}
          className="studio-btn min-h-[54px] px-5 py-3 rounded-xl font-semibold text-sm sm:text-base flex items-center justify-center gap-2.5 bg-gradient-to-r from-[#F5A524] to-[#FBBF24] hover:from-[#FBBF24] hover:to-[#FCD34D] text-[#090B10] shadow-[0_10px_24px_-10px_rgba(245,165,36,0.6)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          {isBusy && exportState.format === 'wav' ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <Download className="w-5 h-5" />
          )}
          <span className="whitespace-nowrap">{t.exportWavBtn}</span>
        </button>

        <button
          type="button"
          disabled={!hasAudio || isBusy}
          onClick={() => onExport('mp3')}
          className="studio-btn min-h-[54px] px-5 py-3 rounded-xl font-semibold text-sm sm:text-base flex items-center justify-center gap-2.5 bg-white/[0.06] hover:bg-white/[0.11] text-[#F2F4F7] border border-white/[0.14] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          {isBusy && exportState.format === 'mp3' ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <Download className="w-5 h-5" />
          )}
          <span className="whitespace-nowrap">{t.exportMp3Btn}</span>
        </button>
      </div>

      {!hasAudio && (
        <p className="text-xs text-[#98A2B3]">{t.exportNeedAudio}</p>
      )}

      {/* Animated Stage Progress Indicator (Render -> Encode -> Ready) */}
      {isBusy && (
        <div className="studio-toast rounded-xl bg-[#080A0F]/90 border border-white/[0.08] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 text-xs font-medium">
            <div className="flex items-center gap-2">
              {[t.stageRender, t.stageEncode, t.stageReady].map((label, idx) => {
                const isDone = idx < stageIndex;
                const isCurrent = idx === stageIndex;
                return (
                  <div key={label} className="flex items-center gap-2">
                    <span
                      className={`flex items-center gap-1 transition-colors ${
                        isDone
                          ? 'text-[#4ADE80]'
                          : isCurrent
                          ? 'text-[#F5A524]'
                          : 'text-[#667085]'
                      }`}
                    >
                      {isDone ? (
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      ) : isCurrent ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : null}
                      <span>{label}</span>
                    </span>
                    {idx < 2 && <span aria-hidden="true" className="text-[#3A4352]">→</span>}
                  </div>
                );
              })}
            </div>
            <span className="font-mono tabular-nums text-[#F5A524] font-semibold">
              {exportState.progress}%
            </span>
          </div>

          <div className="flex items-center justify-between text-xs text-[#98A2B3]">
            <span>{exportState.status === 'rendering' ? t.statusRendering : t.statusEncodingMp3}</span>
          </div>

          <div className="h-2.5 w-full rounded-full bg-[#1C222D] overflow-hidden">
            <div
              className="progress-shimmer h-full bg-gradient-to-r from-[#D97706] via-[#F5A524] to-[#FCD34D] rounded-full transition-transform duration-150 ease-out origin-left"
              style={{ width: '100%', transform: `scaleX(${Math.max(0.04, exportState.progress / 100)})` }}
            />
          </div>
        </div>
      )}

      {/* Persistent User-Gesture Audio Download Panel */}
      {readyExport && (
        <div className="studio-toast rounded-2xl bg-gradient-to-br from-[#0F2118]/95 to-[#0B1711]/95 border border-[#2F7A53]/80 p-5 flex flex-col gap-4 shadow-[0_14px_32px_-16px_rgba(74,222,128,0.28)]">
          <div className="flex items-start gap-3">
            <span className="studio-pop shrink-0 mt-0.5 text-[#4ADE80]">
              <CheckCircle2 className="w-6 h-6" />
            </span>
            <div className="min-w-0">
              <div className="text-sm sm:text-[15px] font-semibold text-[#E8F9EE] leading-snug">
                {t.statusDone}
              </div>
              <div className="text-xs font-mono tabular-nums text-[#9DD3B2] mt-1 break-all">
                {readyExport.fileName}
                <span aria-hidden="true" className="mx-1.5 text-[#5D9B76]">·</span>
                {readyExport.format.toUpperCase()}
                <span aria-hidden="true" className="mx-1.5 text-[#5D9B76]">·</span>
                {t.fileSizeLabel}: {formatBytes(readyExport.fileSizeBytes)}
                {typeof readyExport.beforeLufs === 'number' && typeof readyExport.afterLufs === 'number' && (
                  <>
                    <span aria-hidden="true" className="mx-1.5 text-[#5D9B76]">·</span>
                    <span>
                      {readyExport.beforeLufs.toFixed(1)} → {readyExport.afterLufs.toFixed(1)} LUFS
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <a
              href={readyExport.url}
              download={readyExport.fileName}
              type={readyExport.mimeType}
              className="studio-btn download-ready-pulse sm:col-span-8 min-h-[56px] px-5 py-3 rounded-xl bg-gradient-to-r from-[#4ADE80] to-[#34D399] hover:from-[#5FE690] hover:to-[#4ADE80] text-[#05180B] font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 focus-visible:outline-2 focus-visible:outline-[#4ADE80] focus-visible:outline-offset-2 text-center"
            >
              <Download className="w-5 h-5 shrink-0" />
              <span>
                {t.downloadFileBtn} ({readyExport.format.toUpperCase()} · {formatBytes(readyExport.fileSizeBytes)})
              </span>
            </a>

            <a
              href={readyExport.url}
              target="_blank"
              rel="noopener noreferrer"
              className="studio-btn sm:col-span-4 min-h-[56px] px-4 py-3 rounded-xl bg-[#162C21] hover:bg-[#1E3B2D] text-[#D1F5DF] border border-[#2F6E4E] font-semibold text-sm flex items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-[#4ADE80] focus-visible:outline-offset-2 text-center"
            >
              <ExternalLink className="w-4 h-4 shrink-0" />
              <span>{t.openInNewTab}</span>
            </a>
          </div>

          <p className="text-xs text-[#91C4A6] leading-relaxed">{t.fallbackHint}</p>
        </div>
      )}

      {/* Visible Error State with Retry */}
      {exportState.status === 'error' && exportState.errorMessage && (
        <div className="studio-toast rounded-xl bg-[#221216]/95 border border-[#612B34] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-[#F87171] shrink-0 mt-0.5" />
            <p className="text-sm text-[#FCA5A5]">{exportState.errorMessage}</p>
          </div>
          {exportState.format && hasAudio && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onExport(exportState.format!)}
              className="studio-btn min-h-[42px] px-4 py-2 rounded-lg bg-[#3A1D21] hover:bg-[#4B252A] text-[#FECACA] border border-[#6B323A] text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.retryExport}</span>
            </button>
          )}
        </div>
      )}

      {/* Cleaned Video Export Panel (shown whenever a video file is loaded) */}
      {isVideo && (
        <div className="border-t border-white/[0.08] pt-5 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-display font-semibold text-[#F2F4F7] flex items-center gap-2">
                <Film className="w-4 h-4 text-[#F5A524]" />
                <span>{t.exportVideoTitle}</span>
              </h3>
              <p className="text-xs text-[#98A2B3] mt-0.5">{t.exportVideoRealtimeNote}</p>
              {detectedVideoFormat?.supported && (
                <p className="text-xs font-mono text-[#FCD34D] mt-1">
                  {t.detectedFormatLabel}: {detectedVideoFormat.label} (.{detectedVideoFormat.extension})
                </p>
              )}
            </div>

            {detectedVideoFormat?.supported && onExportVideo && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!hasAudio || isBusy || isVideoBusy}
                  onClick={onExportVideo}
                  className="studio-btn min-h-[48px] px-5 rounded-xl text-sm font-semibold bg-white/[0.08] hover:bg-white/[0.14] text-[#F2F4F7] border border-white/[0.16] flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                >
                  {isVideoBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#F5A524]" />
                  ) : (
                    <Film className="w-4 h-4 text-[#F5A524]" />
                  )}
                  <span>{t.exportVideoBtn}</span>
                </button>
                {isVideoBusy && onCancelVideoExport && (
                  <button
                    type="button"
                    onClick={onCancelVideoExport}
                    className="studio-btn min-h-[48px] px-3.5 rounded-xl text-xs font-semibold bg-[#221417] hover:bg-[#311B20] text-[#FCA5A5] border border-[#5B2932] flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{t.exportVideoCancelBtn}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {!detectedVideoFormat?.supported && (
            <div className="rounded-xl bg-[#271E10]/55 border border-[#F5A524]/30 px-4 py-3 text-xs text-[#FDE68A]">
              {t.exportVideoUnsupported}
            </div>
          )}

          {isVideoBusy && videoExportState && (
            <div className="studio-toast rounded-xl bg-[#080A0F]/90 border border-white/[0.08] p-4 flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#98A2B3]">{t.exportVideoRendering}</span>
                <span className="font-mono tabular-nums text-[#F5A524] font-semibold">
                  {videoExportState.progress}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-[#1C222D] overflow-hidden">
                <div
                  className="progress-shimmer h-full bg-gradient-to-r from-[#D97706] via-[#F5A524] to-[#FCD34D] rounded-full transition-transform duration-150 ease-out origin-left"
                  style={{ width: '100%', transform: `scaleX(${Math.max(0.04, videoExportState.progress / 100)})` }}
                />
              </div>
            </div>
          )}

          {videoExportState?.status === 'error' && videoExportState.errorMessage && (
            <div className="studio-toast rounded-xl bg-[#221216]/95 border border-[#612B34] p-3.5 flex items-center gap-2.5 text-xs text-[#FCA5A5]">
              <AlertCircle className="w-4 h-4 text-[#F87171] shrink-0" />
              <span>{videoExportState.errorMessage}</span>
            </div>
          )}

          {readyVideoExport && (
            <div className="studio-toast rounded-2xl bg-gradient-to-br from-[#0F2118]/95 to-[#0B1711]/95 border border-[#2F7A53]/80 p-5 flex flex-col gap-3.5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#4ADE80] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#E8F9EE]">{t.exportVideoReady}</div>
                  <div className="text-xs font-mono tabular-nums text-[#9DD3B2] mt-0.5 break-all">
                    {readyVideoExport.fileName} · {readyVideoExport.codecLabel} · {formatBytes(readyVideoExport.fileSizeBytes)}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <a
                  href={readyVideoExport.url}
                  download={readyVideoExport.fileName}
                  type={readyVideoExport.mimeType}
                  className="studio-btn download-ready-pulse sm:col-span-8 min-h-[52px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#4ADE80] to-[#34D399] hover:from-[#5FE690] hover:to-[#4ADE80] text-[#05180B] font-bold text-sm flex items-center justify-center gap-2 text-center"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>
                    {t.downloadFileBtn} ({readyVideoExport.extension.toUpperCase()} · {formatBytes(readyVideoExport.fileSizeBytes)})
                  </span>
                </a>
                <a
                  href={readyVideoExport.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="studio-btn sm:col-span-4 min-h-[52px] px-4 py-2.5 rounded-xl bg-[#162C21] hover:bg-[#1E3B2D] text-[#D1F5DF] border border-[#2F6E4E] font-semibold text-sm flex items-center justify-center gap-2 text-center"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>{t.openInNewTab}</span>
                </a>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
});

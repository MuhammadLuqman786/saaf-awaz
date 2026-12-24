import { memo } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Info,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { formatTime } from '../audio/dsp';
import type { Translations } from '../i18n';
import type { DiagnosisLevel, MagicReport, VoiceDiagnosis } from '../types';

function levelStyles(level: DiagnosisLevel): {
  dot: string;
  badgeBg: string;
  text: string;
  border: string;
} {
  if (level === 'green') {
    return {
      dot: 'bg-[#22C55E] shadow-[0_0_12px_rgba(34,197,94,0.85)]',
      badgeBg: 'bg-[#0F2418]/80',
      text: 'text-[#86EFAC]',
      border: 'border-[#22C55E]/40',
    };
  }
  if (level === 'yellow') {
    return {
      dot: 'bg-[#FBBF24] shadow-[0_0_12px_rgba(251,191,36,0.85)]',
      badgeBg: 'bg-[#271E10]/85',
      text: 'text-[#FDE68A]',
      border: 'border-[#F5A524]/45',
    };
  }
  return {
    dot: 'bg-[#EF4444] shadow-[0_0_12px_rgba(239,68,68,0.85)]',
    badgeBg: 'bg-[#2A1317]/85',
    text: 'text-[#FCA5A5]',
    border: 'border-[#EF4444]/45',
  };
}

interface TrafficLightCardProps {
  diagnosis: VoiceDiagnosis;
  t: Translations;
}

export const TrafficLightCard = memo(function TrafficLightCard({
  diagnosis,
  t,
}: TrafficLightCardProps) {
  const st = levelStyles(diagnosis.level);
  const summary = t.diagSummaries[diagnosis.summaryKey];
  const presetName = t.presets[diagnosis.recommendedPreset].title;

  return (
    <div className={`rounded-xl ${st.badgeBg} border ${st.border} p-4 flex flex-col gap-3`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {/* Traffic light indicator */}
          <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-black/35 border border-white/[0.08] shrink-0" aria-hidden="true">
            <span className={`w-3 h-3 rounded-full ${diagnosis.level === 'red' ? 'bg-[#EF4444] shadow-[0_0_10px_#EF4444]' : 'bg-white/15'}`} />
            <span className={`w-3 h-3 rounded-full ${diagnosis.level === 'yellow' ? 'bg-[#FBBF24] shadow-[0_0_10px_#FBBF24]' : 'bg-white/15'}`} />
            <span className={`w-3 h-3 rounded-full ${diagnosis.level === 'green' ? 'bg-[#22C55E] shadow-[0_0_10px_#22C55E]' : 'bg-white/15'}`} />
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">
                {t.diagTitle}
              </span>
              <span className={`text-sm font-display font-bold ${st.text}`}>
                {summary}
              </span>
            </div>
            <p className="text-xs text-[#CBD5E1]/85 mt-0.5">
              {t.diagAutoPickPrefix} <strong className="text-[#F2F4F7]">{presetName}</strong>
            </p>
          </div>
        </div>

        {/* Big Score */}
        <div className="flex items-baseline gap-1 shrink-0 sm:text-right bg-black/30 rounded-xl px-3.5 py-2 border border-white/[0.08]">
          <span className={`text-2xl font-display font-extrabold tabular-nums ${st.text}`}>
            {diagnosis.score}
          </span>
          <span className="text-xs font-mono text-[#94A3B8]">/ 100</span>
        </div>
      </div>

      {/* Measured quick issues */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#E2E8F0]">
        {diagnosis.issues.map((issueKey) => (
          <span key={issueKey} className="inline-flex items-center gap-1.5">
            {issueKey === 'cleanGood' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
            )}
            <span>
              {t.diagIssues[issueKey]}
              {issueKey === 'humDetected' && diagnosis.humFreqHz ? ` (${diagnosis.humFreqHz} Hz)` : ''}
            </span>
          </span>
        ))}
      </div>

      {/* Raw measured snapshot */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono tabular-nums text-[#CBD5E1]">
        <div className="rounded-lg bg-black/25 px-2.5 py-1.5">
          <span className="text-[#8592A6] block">{t.noiseBeforeLabel}</span>
          <span>{diagnosis.noiseFloorDb.toFixed(1)} dBFS</span>
        </div>
        <div className="rounded-lg bg-black/25 px-2.5 py-1.5">
          <span className="text-[#8592A6] block">{t.diagSnrLabel}</span>
          <span>{diagnosis.snrDb.toFixed(1)} dB</span>
        </div>
        <div className="rounded-lg bg-black/25 px-2.5 py-1.5">
          <span className="text-[#8592A6] block">{t.diagLoudnessLabel}</span>
          <span>{diagnosis.lufs.toFixed(1)} LUFS</span>
        </div>
        <div className="rounded-lg bg-black/25 px-2.5 py-1.5">
          <span className="text-[#8592A6] block">{t.diagPeakLabel}</span>
          <span>
            {diagnosis.peakDb.toFixed(1)} dBFS
            {diagnosis.clippingPct > 0.08 ? ` (${diagnosis.clippingPct.toFixed(2)}%!)` : ''}
          </span>
        </div>
      </div>
    </div>
  );
});

interface MagicReportCardProps {
  report: MagicReport;
  t: Translations;
}

export const MagicReportCard = memo(function MagicReportCard({
  report,
  t,
}: MagicReportCardProps) {
  const afterSt = levelStyles(report.afterLevel);
  const scoreDiff = report.afterScore - report.beforeScore;
  const engineLabel = report.engineKind === 'neural+studio'
    ? t.engineNeuralPlusStudio
    : report.engineKind === 'neural'
    ? t.engineNeuralOnly
    : t.engineStudioOnly;

  // Backward-compatible loudness-matched metrics (handles reports persisted before this update)
  const lufsShift = (report.beforeLufs > -55 && report.afterLufs > -55)
    ? report.afterLufs - report.beforeLufs
    : 0;
  const beforeRel = report.beforeRelFloorDb ?? (report.beforeFloorDb - report.beforeLufs);
  const afterRel = report.afterRelFloorDb ?? (report.afterFloorDb - report.afterLufs);
  const matchedReductionDb = Math.max(0, beforeRel - afterRel);
  const displayReductionDb = matchedReductionDb;
  const displayCleanerPct = Math.min(99, Math.max(0, Math.round((1 - Math.pow(10, -displayReductionDb / 10)) * 100)));
  const matchedAfterFloorDb = report.afterFloorMatchedDb ?? Math.max(-90, Math.min(0, report.afterFloorDb - lufsShift));
  const reductionTone = displayReductionDb >= 8
    ? 'text-[#4ADE80]'
    : displayReductionDb >= 3
    ? 'text-[#FDE68A]'
    : 'text-[#FCA5A5]';

  return (
    <div className="rounded-2xl bg-gradient-to-br from-[#0F1F18]/90 via-[#0E131B]/95 to-[#0B0F16]/95 border border-[#2F7A53]/55 p-4 sm:p-5 flex flex-col gap-4 shadow-[0_14px_40px_-20px_rgba(34,197,94,0.45)]">
      {/* Top headline row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#22C55E]/15 border border-[#22C55E]/40 flex items-center justify-center text-[#4ADE80] shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-display font-bold text-[#F2F4F7]">
              {t.reportTitle}
            </h3>
            <p className={`text-xs font-medium ${reductionTone}`}>
              {t.noiseReducedLabel} {displayReductionDb.toFixed(1)} dB · {displayCleanerPct}% {t.reportCleanerWord}
            </p>
          </div>
        </div>

        {/* Honest Engine Used Badge */}
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/35 border border-white/[0.1] text-[11px] font-semibold text-[#E2E8F0] self-start sm:self-center">
          <Cpu className="w-3.5 h-3.5 text-[#F5A524] shrink-0" />
          <span>{engineLabel}</span>
        </div>
      </div>

      {/* Honest fallback notice if RNNoise fell back to Studio Clean */}
      {report.usedFallback && (
        <div className="rounded-lg bg-[#271E10]/85 border border-[#F5A524]/40 px-3 py-2 text-xs text-[#FDE68A] flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{t.reportFallbackNote}</span>
        </div>
      )}

      {/* Subtle notice if Magic Clean automatically ran an extra recovery pass */}
      {report.selfCorrectedPass && (
        <div className="rounded-lg bg-[#0E1E2B]/85 border border-[#38BDF8]/30 px-3 py-2 text-xs text-[#BAE6FD] flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{t.reportSelfCorrectedNote}</span>
        </div>
      )}

      {/* Key metrics grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        {/* Voice Score Before -> After */}
        <div className="rounded-xl bg-black/30 border border-white/[0.08] p-3 flex flex-col gap-1">
          <span className="text-[11px] text-[#94A3B8]">{t.reportScoreLabel}</span>
          <div className="flex items-center gap-1.5 font-display font-bold text-base tabular-nums">
            <span className="text-[#CBD5E1]">{report.beforeScore}</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#64748B]" />
            <span className={afterSt.text}>{report.afterScore}</span>
          </div>
          {scoreDiff > 0 && (
            <span className="text-[11px] font-mono text-[#4ADE80]">+{scoreDiff} pts</span>
          )}
        </div>

        {/* Noise Floor (paired 80ms pause-frame, loudness-matched) Before -> After */}
        <div className="rounded-xl bg-black/30 border border-white/[0.08] p-3 flex flex-col gap-1">
          <span className="text-[11px] text-[#94A3B8]">{t.reportNoiseFloorLabel}</span>
          <div className="font-mono font-semibold text-[#F2F4F7] tabular-nums">
            {report.beforeFloorDb.toFixed(1)} → <span className={reductionTone}>{matchedAfterFloorDb.toFixed(1)}</span> dBFS
          </div>
          <span className={`text-[11px] font-mono ${reductionTone}`}>
            {t.noiseReducedLabel} {displayReductionDb.toFixed(1)} dB
          </span>
          <span className="text-[10px] font-mono text-[#7C8AA0]">
            {t.reportRawFloorLabel}: {report.beforeFloorDb.toFixed(1)} → {report.afterFloorDb.toFixed(1)} dBFS
          </span>
          {report.wholeFileBeforeFloorDb !== undefined && report.wholeFileAfterFloorDb !== undefined && (
            <span className="text-[10px] font-mono text-[#64748B]">
              {t.reportWholeFileFloorLabel}: {report.wholeFileBeforeFloorDb.toFixed(1)} → {report.wholeFileAfterFloorDb.toFixed(1)} dBFS
            </span>
          )}
        </div>

        {/* Loudness LUFS Before -> After */}
        <div className="rounded-xl bg-black/30 border border-white/[0.08] p-3 flex flex-col gap-1">
          <span className="text-[11px] text-[#94A3B8]">{t.reportLoudnessLabel}</span>
          <div className="font-mono font-semibold text-[#F2F4F7] tabular-nums">
            {report.beforeLufs.toFixed(1)} → <span className="text-[#FCD34D]">{report.afterLufs.toFixed(1)}</span> LUFS
          </div>
          <span className="text-[11px] text-[#94A3B8]">
            {t.reportDurationLabel}: {formatTime(report.durationSec)}
          </span>
        </div>

        {/* Peak & Clipping */}
        <div className="rounded-xl bg-black/30 border border-white/[0.08] p-3 flex flex-col gap-1">
          <span className="text-[11px] text-[#94A3B8]">{t.reportPeakClipLabel}</span>
          <div className="font-mono font-semibold text-[#F2F4F7] tabular-nums">
            {report.beforePeakDb.toFixed(1)} → {report.afterPeakDb.toFixed(1)} dBFS
          </div>
          <span className="text-[11px] text-[#86EFAC] inline-flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 shrink-0" />
            {report.clippingFixed
              ? t.reportClipFixedYes
              : report.afterClippingPct <= 0.05
              ? t.reportClipNone
              : t.reportClipReduced}
          </span>
        </div>
      </div>

      {/* Honest formula note for % cleaner + pause frame metadata */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8DA29A] pt-1 border-t border-white/[0.06]">
        <span className="inline-flex items-center gap-1.5" title="1 - 10^(-dB / 10), capped at 99%">
          <Activity className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
          <span>{t.reportFormulaNote}</span>
        </span>
        {report.pauseFrameCount !== undefined && report.pauseFrameCount > 0 && (
          <span className="font-mono text-[10px] text-[#7C8AA0]">
            {t.reportPauseMetaLabel}: {report.pauseFrameCount}
            {report.usedVadForMeasurement ? ` · ${t.reportVadSuffix}` : ''}
          </span>
        )}
      </div>
    </div>
  );
});

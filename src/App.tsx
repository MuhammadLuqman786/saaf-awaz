import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  Columns2,
  Cpu,
  Download,
  ExternalLink,
  FileAudio,
  Film,
  Loader2,
  Mic,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import { AudioEngine } from './audio/AudioEngine';
import { pickSettingsFromDiagnosis } from './audio/diagnosis';
import {
  detectSilenceRegions,
  encodeMp3,
  encodeWav,
  formatBytes,
  formatTime,
} from './audio/dsp';
import { findFillerWordRegions } from './audio/studioDsp';
import { exportCleanedVideo, pickSupportedVideoMime } from './audio/videoExport';
import { CleanControls } from './components/CleanControls';
import { MagicReportCard, TrafficLightCard } from './components/DiagnosisReport';
import { EqCard } from './components/EqCard';
import { ExportCard, type VideoExportUiState } from './components/ExportCard';
import { GuideSection } from './components/GuideSection';
import { LevelMeter } from './components/LevelMeter';
import { LiveTimeReadout } from './components/LiveTimeReadout';
import { MicCheckRecorder } from './components/MicCheckRecorder';
import { MobilePlayerBar } from './components/MobilePlayerBar';
import { MoreToolsSection, type MoreToolTab } from './components/MoreToolsSection';
import { PresetGrid } from './components/PresetGrid';
import { SpaceCard } from './components/SpaceCard';
import { WaveformDisplay } from './components/WaveformDisplay';
import { usePWAInstall } from './hooks/usePWAInstall';
import { TRANSLATIONS, type Translations } from './i18n';
import { DEFAULT_SETTINGS, EQ_PRESETS, LOUDNESS_PROFILES, PRESET_CONFIGS } from './presets';
import {
  clearBgMusic,
  clearCleanedAudio,
  clearDiagnosis,
  clearLastExport,
  clearMagicReport,
  clearSourceAudio,
  loadBgMusic,
  loadCleanedAudio,
  loadCustomPresets,
  loadDiagnosis,
  loadLastExport,
  loadMagicReport,
  loadPreferences,
  loadSourceAudio,
  readSettingsFromUrlHash,
  saveBgMusic,
  saveCleanedAudio,
  saveCustomPresets,
  saveDiagnosis,
  saveLastExport,
  saveMagicReport,
  savePreferences,
  saveSourceAudio,
  type StoredPreferences,
} from './storage/localStore';
import type {
  AudioFileMeta,
  AudioSettings,
  BatchItem,
  BgMusicMeta,
  CleanEngineMode,
  CustomPreset,
  EqPresetId,
  ExportFormat,
  ExportState,
  Language,
  LoudnessProfile,
  LoudnessTarget,
  MagicReport,
  MeterData,
  NoiseStats,
  PresetId,
  ReadyExport,
  ReadyVideoExport,
  SilenceRegion,
  TranscriptCue,
  VoiceDiagnosis,
} from './types';

const IDLE_METER: MeterData = {
  rmsDb: -60,
  peakDb: -60,
  lufsApprox: -60,
  clipping: false,
};

const IDLE_EXPORT: ExportState = {
  status: 'idle',
  format: null,
  progress: 0,
  fileSizeBytes: null,
  fileName: null,
  errorMessage: null,
};

const IDLE_VIDEO_EXPORT: VideoExportUiState = {
  status: 'idle',
  progress: 0,
  errorMessage: null,
};

function sanitizeBaseName(name: string): string {
  const withoutExt = name.replace(/\.[^/.]+$/, '');
  const clean = withoutExt.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return clean || 'saaf_awaz_audio';
}

export default function App() {
  const initialPrefsRef = useRef<StoredPreferences | null>(null);
  const hashLoadedRef = useRef<boolean>(false);
  if (!initialPrefsRef.current) {
    const stored = loadPreferences();
    const hashSettings = readSettingsFromUrlHash();
    if (hashSettings) {
      hashLoadedRef.current = true;
      initialPrefsRef.current = {
        ...stored,
        settings: hashSettings,
        activePreset: 'custom',
      };
    } else {
      initialPrefsRef.current = stored;
    }
  }
  const initPrefs = initialPrefsRef.current;

  const pwa = usePWAInstall();

  const [lang, setLang] = useState<Language>(initPrefs.lang);
  const [settings, setSettings] = useState<AudioSettings>(() => ({
    ...initPrefs.settings,
    eqBands: [...initPrefs.settings.eqBands],
  }));
  const [activePreset, setActivePreset] = useState<PresetId>(initPrefs.activePreset);
  const [fileMeta, setFileMeta] = useState<AudioFileMeta | null>(null);
  const [peaks, setPeaks] = useState<Float32Array>(() => new Float32Array(0));
  const [bufferVersion, setBufferVersion] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [staticTime, setStaticTime] = useState(0);
  const [loop, setLoop] = useState(initPrefs.loop);
  const [bypass, setBypass] = useState(initPrefs.bypass);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<boolean>(false);
  const [isCheckingStorage, setIsCheckingStorage] = useState<boolean>(true);
  const [isDecodingBackground, setIsDecodingBackground] = useState<boolean>(false);
  const [fileRestored, setFileRestored] = useState<boolean>(false);
  const [exportState, setExportState] = useState<ExportState>(IDLE_EXPORT);
  const [readyExport, setReadyExport] = useState<ReadyExport | null>(null);

  // Studio Clean, Noise Stats, Compare Mode, Video & Captions state
  const [cleanedPeaks, setCleanedPeaks] = useState<Float32Array>(() => new Float32Array(0));
  const [studioCleanActive, setStudioCleanActive] = useState(false);
  const [studioCleanBusy, setStudioCleanBusy] = useState(false);
  const [studioCleanProgress, setStudioCleanProgress] = useState(0);
  const [studioCleanStage, setStudioCleanStage] = useState('');
  const [studioCleanError, setStudioCleanError] = useState<string | null>(null);
  const [noiseStats, setNoiseStats] = useState<NoiseStats | null>(null);
  const [waveformCompareMode, setWaveformCompareMode] = useState<'toggle' | 'sideBySide'>('toggle');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoExportState, setVideoExportState] = useState<VideoExportUiState>(IDLE_VIDEO_EXPORT);
  const [readyVideoExport, setReadyVideoExport] = useState<ReadyVideoExport | null>(null);
  const [transcriptCues, setTranscriptCues] = useState<TranscriptCue[]>([]);

  // Magic Clean, Diagnosis, Report Card, Mic Check & Advanced Accordion
  const [diagnosis, setDiagnosis] = useState<VoiceDiagnosis | null>(null);
  const [magicReport, setMagicReport] = useState<MagicReport | null>(null);
  const [magicBusy, setMagicBusy] = useState(false);
  const [magicProgress, setMagicProgress] = useState(0);
  const [magicStageKey, setMagicStageKey] = useState<keyof Translations['magicCleanStages']>('loading_neural');
  const [magicError, setMagicError] = useState<string | null>(null);
  const [micModalOpen, setMicModalOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [loudnessMatchAB, setLoudnessMatchAB] = useState<boolean>(initPrefs.loudnessMatchAB);
  const [quickFormat, setQuickFormat] = useState<ExportFormat>('mp3');

  // More Tools state
  const [moreToolTab, setMoreToolTab] = useState<MoreToolTab>('silence');
  const [bgMusicMeta, setBgMusicMeta] = useState<BgMusicMeta | null>(null);
  const [bgMusicError, setBgMusicError] = useState<string | null>(null);
  const [customPresets, setCustomPresets] = useState<CustomPreset[]>(() => loadCustomPresets());
  const [batchItems, setBatchItems] = useState<BatchItem[]>([]);
  const [batchFormat, setBatchFormat] = useState<ExportFormat>('mp3');
  const [batchProcessing, setBatchProcessing] = useState<boolean>(false);

  const engineRef = useRef<AudioEngine | null>(null);
  const magicAbortRef = useRef<AbortController | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoUrlRef = useRef<string | null>(null);
  const videoExportUrlRef = useRef<string | null>(null);
  const videoAbortRef = useRef<AbortController | null>(null);
  const settingsRef = useRef<AudioSettings>(settings);
  const prefsRef = useRef<StoredPreferences>(initPrefs);
  const persistTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const downloadUrlRef = useRef<string | null>(null);
  const batchUrlsRef = useRef<string[]>([]);
  const fileLoadGenRef = useRef<number>(0);

  const detectedVideoFormat = useMemo(() => {
    const picked = pickSupportedVideoMime();
    if (!picked) return { label: '', extension: 'webm' as const, supported: false };
    return { label: picked.codecLabel, extension: picked.extension, supported: true };
  }, []);

  settingsRef.current = settings;
  prefsRef.current = { lang, settings, activePreset, bypass, loop, loudnessMatchAB };

  const t = TRANSLATIONS[lang];

  // Stable zero-rerender getter callbacks for canvas Waveform, LevelMeter, and LiveTimeReadout
  const getCurrentTime = useCallback(() => engineRef.current?.getCurrentTime() ?? 0, []);
  const getMeterData = useCallback(() => engineRef.current?.getMeterData() ?? IDLE_METER, []);

  // Initialize engine once and restore cached metadata/waveform immediately, then decode in background
  useEffect(() => {
    const engine = new AudioEngine();
    engine.applySettings(settingsRef.current);
    engine.setLoop(prefsRef.current.loop);
    engine.setBypass(prefsRef.current.bypass);
    engine.setLoudnessMatchAB(prefsRef.current.loudnessMatchAB);
    engineRef.current = engine;

    let cancelled = false;
    const restoreGen = fileLoadGenRef.current;

    if (hashLoadedRef.current) {
      setNotice(TRANSLATIONS[prefsRef.current.lang].hashPresetLoaded);
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = window.setTimeout(() => setNotice(null), 4000);
    }

    (async () => {
      try {
        const [savedSource, savedExport, savedBgMusic, savedDiag, savedReport, savedCleaned] = await Promise.all([
          loadSourceAudio(),
          loadLastExport(),
          loadBgMusic(),
          loadDiagnosis(),
          loadMagicReport(),
          loadCleanedAudio(),
        ]);

        if (cancelled) return;

        if (savedDiag) {
          setDiagnosis(savedDiag);
        }
        if (savedReport) {
          setMagicReport(savedReport);
          const lufsShift = (savedReport.beforeLufs > -55 && savedReport.afterLufs > -55)
            ? savedReport.afterLufs - savedReport.beforeLufs
            : 0;
          const beforeRel = savedReport.beforeRelFloorDb ?? (savedReport.beforeFloorDb - savedReport.beforeLufs);
          const afterRel = savedReport.afterRelFloorDb ?? (savedReport.afterFloorDb - savedReport.afterLufs);
          setNoiseStats({
            beforeFloorDb: savedReport.beforeFloorDb,
            afterFloorDb: savedReport.afterFloorDb,
            beforeRelFloorDb: beforeRel,
            afterRelFloorDb: afterRel,
            afterFloorMatchedDb: savedReport.afterFloorMatchedDb ?? Math.max(-90, Math.min(0, savedReport.afterFloorDb - lufsShift)),
            rawReductionDb: savedReport.rawReductionDb ?? (savedReport.beforeFloorDb - savedReport.afterFloorDb),
            reductionDb: Math.max(0, beforeRel - afterRel),
            beforeLufs: savedReport.beforeLufs,
            afterLufs: savedReport.afterLufs,
          });
        }

        // Restore persisted background music in background (never blocks UI)
        if (savedBgMusic) {
          void (async () => {
            try {
              const musicDur = await engine.loadBgMusicBlob(savedBgMusic.blob, false);
              if (!cancelled) {
                setBgMusicMeta({
                  name: savedBgMusic.name,
                  duration: musicDur,
                  sizeBytes: savedBgMusic.sizeBytes || savedBgMusic.blob.size,
                });
              }
            } catch {
              if (!cancelled) {
                await clearBgMusic();
              }
            }
          })();
        }

        // Restore last exported WAV/MP3 download link so it survives preview reloads
        if (savedExport) {
          const mimeType: 'audio/wav' | 'audio/mpeg' =
            savedExport.format === 'mp3' ? 'audio/mpeg' : 'audio/wav';
          const restoredBlob = savedExport.blob.type === mimeType
            ? savedExport.blob
            : new Blob([savedExport.blob], { type: mimeType });
          const url = URL.createObjectURL(restoredBlob);
          if (downloadUrlRef.current) {
            URL.revokeObjectURL(downloadUrlRef.current);
          }
          downloadUrlRef.current = url;
          setReadyExport({
            format: savedExport.format,
            mimeType,
            blob: restoredBlob,
            url,
            fileName: savedExport.fileName,
            fileSizeBytes: savedExport.fileSizeBytes || restoredBlob.size,
            beforeLufs: savedExport.beforeLufs,
            afterLufs: savedExport.afterLufs,
          });
          setExportState({
            status: 'done',
            format: savedExport.format,
            progress: 100,
            fileSizeBytes: savedExport.fileSizeBytes || restoredBlob.size,
            fileName: savedExport.fileName,
            errorMessage: null,
          });
        }

        // Fast cached restore: show filename/duration/peaks instantly, decode AudioBuffer in background
        if (savedSource && fileLoadGenRef.current === restoreGen) {
          const hasCachedPreview =
            Array.isArray(savedSource.peaks) &&
            savedSource.peaks.length > 0 &&
            typeof savedSource.duration === 'number';

          if (hasCachedPreview) {
            setFileMeta({
              name: savedSource.name,
              duration: savedSource.duration!,
              sampleRate: savedSource.sampleRate ?? 44100,
              channels: savedSource.channels ?? 1,
              sizeBytes: savedSource.sizeBytes || savedSource.blob.size,
              isSample: savedSource.isSample ?? false,
              isVideo: savedSource.isVideo ?? savedSource.type.startsWith('video/'),
              videoMime: savedSource.videoMime ?? (savedSource.type.startsWith('video/') ? savedSource.type : undefined),
            });
            setPeaks(new Float32Array(savedSource.peaks!));
            setFileRestored(true);
            setIsCheckingStorage(false);
          }

          if (savedSource.isVideo || savedSource.type.startsWith('video/')) {
            if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
            const vUrl = URL.createObjectURL(savedSource.blob);
            videoUrlRef.current = vUrl;
            setVideoUrl(vUrl);
          }

          setIsDecodingBackground(true);
          try {
            const result = await engine.loadBlob(savedSource.blob, savedSource.name, {
              sizeBytes: savedSource.sizeBytes || savedSource.blob.size,
              isSample: savedSource.isSample ?? false,
              resume: false,
            });
            if (!cancelled && fileLoadGenRef.current === restoreGen) {
              setFileMeta(result.meta);
              setPeaks(result.peaks);
              setBufferVersion((v) => v + 1);
              setStaticTime(0);
              setFileRestored(true);

              // Run auto-diagnosis if none was saved yet
              if (!savedDiag) {
                const freshDiag = engine.analyzeCurrentBuffer();
                if (freshDiag) {
                  setDiagnosis(freshDiag);
                  void saveDiagnosis(freshDiag);
                }
              }

              // Restore cleaned audio buffer for seamless Loudness-matched A/B after reload
              if (savedCleaned?.blob) {
                const restoredPeaks = await engine.restoreCleanedBuffer(
                  savedCleaned.blob,
                  savedReport
                    ? (() => {
                        const lufsShift = (savedReport.beforeLufs > -55 && savedReport.afterLufs > -55)
                          ? savedReport.afterLufs - savedReport.beforeLufs
                          : 0;
                        const beforeRel = savedReport.beforeRelFloorDb ?? (savedReport.beforeFloorDb - savedReport.beforeLufs);
                        const afterRel = savedReport.afterRelFloorDb ?? (savedReport.afterFloorDb - savedReport.afterLufs);
                        return {
                          beforeFloorDb: savedReport.beforeFloorDb,
                          afterFloorDb: savedReport.afterFloorDb,
                          beforeRelFloorDb: beforeRel,
                          afterRelFloorDb: afterRel,
                          afterFloorMatchedDb: savedReport.afterFloorMatchedDb ?? Math.max(-90, Math.min(0, savedReport.afterFloorDb - lufsShift)),
                          rawReductionDb: savedReport.rawReductionDb ?? (savedReport.beforeFloorDb - savedReport.afterFloorDb),
                          reductionDb: Math.max(0, beforeRel - afterRel),
                          beforeLufs: savedReport.beforeLufs,
                          afterLufs: savedReport.afterLufs,
                        };
                      })()
                    : null,
                );
                if (restoredPeaks && !cancelled && fileLoadGenRef.current === restoreGen) {
                  setCleanedPeaks(restoredPeaks);
                  setStudioCleanActive(true);
                  setWaveformCompareMode('sideBySide');
                }
              }

              // Backfill cached peaks for older saved files so subsequent reloads are instant
              if (!hasCachedPreview) {
                void saveSourceAudio({
                  ...savedSource,
                  peaks: Array.from(result.peaks),
                  duration: result.meta.duration,
                  sampleRate: result.meta.sampleRate,
                  channels: result.meta.channels,
                  isVideo: result.meta.isVideo,
                  videoMime: result.meta.videoMime,
                });
              }
            }
          } catch {
            if (!cancelled && fileLoadGenRef.current === restoreGen) {
              setFileMeta(null);
              setPeaks(new Float32Array(0));
              setFileRestored(false);
              await clearSourceAudio();
            }
          } finally {
            if (!cancelled) {
              setIsDecodingBackground(false);
              setIsCheckingStorage(false);
            }
          }
        } else {
          setIsCheckingStorage(false);
        }
      } catch {
        if (!cancelled) {
          setIsCheckingStorage(false);
          setIsDecodingBackground(false);
        }
      }
    })();

    const flushPrefs = () => {
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
      savePreferences(prefsRef.current);
    };
    window.addEventListener('pagehide', flushPrefs);

    return () => {
      cancelled = true;
      window.removeEventListener('pagehide', flushPrefs);
      flushPrefs();
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
      if (downloadUrlRef.current) {
        URL.revokeObjectURL(downloadUrlRef.current);
        downloadUrlRef.current = null;
      }
      if (videoUrlRef.current) {
        URL.revokeObjectURL(videoUrlRef.current);
        videoUrlRef.current = null;
      }
      if (videoExportUrlRef.current) {
        URL.revokeObjectURL(videoExportUrlRef.current);
        videoExportUrlRef.current = null;
      }
      videoAbortRef.current?.abort();
      magicAbortRef.current?.abort();
      for (const u of batchUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
      batchUrlsRef.current = [];
      engine.dispose();
    };
  }, []);

  // Push live audio params and debounce only localStorage writes (200ms) for silky slider drags
  useEffect(() => {
    engineRef.current?.applySettings(settings);
  }, [settings]);

  useEffect(() => {
    engineRef.current?.setLoop(loop);
  }, [loop]);

  useEffect(() => {
    engineRef.current?.setBypass(bypass);
  }, [bypass]);

  useEffect(() => {
    engineRef.current?.setLoudnessMatchAB(loudnessMatchAB);
  }, [loudnessMatchAB]);

  useEffect(() => {
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
    }
    persistTimerRef.current = window.setTimeout(() => {
      persistTimerRef.current = null;
      savePreferences(prefsRef.current);
    }, 200);
  }, [lang, settings, activePreset, bypass, loop, loudnessMatchAB]);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 2800);
  }, []);

  const handlePlaybackEnded = useCallback(() => {
    setIsPlaying(false);
    setStaticTime(0);
  }, []);

  const clearStudioState = useCallback(() => {
    magicAbortRef.current?.abort();
    magicAbortRef.current = null;
    setCleanedPeaks(new Float32Array(0));
    setStudioCleanActive(false);
    setStudioCleanBusy(false);
    setStudioCleanProgress(0);
    setStudioCleanStage('');
    setStudioCleanError(null);
    setMagicBusy(false);
    setMagicProgress(0);
    setMagicError(null);
    setMagicReport(null);
    setNoiseStats(null);
    setWaveformCompareMode('toggle');
    void clearMagicReport();
    void clearCleanedAudio();
  }, []);

  const clearReadyVideoExport = useCallback(() => {
    videoAbortRef.current?.abort();
    videoAbortRef.current = null;
    if (videoExportUrlRef.current) {
      URL.revokeObjectURL(videoExportUrlRef.current);
      videoExportUrlRef.current = null;
    }
    setReadyVideoExport(null);
    setVideoExportState(IDLE_VIDEO_EXPORT);
  }, []);

  const clearReadyExport = useCallback(() => {
    if (downloadUrlRef.current) {
      URL.revokeObjectURL(downloadUrlRef.current);
      downloadUrlRef.current = null;
    }
    setReadyExport(null);
    setExportState(IDLE_EXPORT);
    void clearLastExport();
  }, []);

  const handleLoadFile = useCallback(async (file: File) => {
    const engine = engineRef.current;
    if (!engine) return;
    fileLoadGenRef.current += 1;
    setIsCheckingStorage(false);
    setIsDecodingBackground(true);
    setLoadError(null);
    setFileRestored(false);
    clearReadyExport();
    clearReadyVideoExport();
    clearStudioState();
    try {
      const result = await engine.loadFile(file);
      if (videoUrlRef.current) {
        URL.revokeObjectURL(videoUrlRef.current);
        videoUrlRef.current = null;
      }
      if (result.meta.isVideo) {
        const nextVideoUrl = URL.createObjectURL(file);
        videoUrlRef.current = nextVideoUrl;
        setVideoUrl(nextVideoUrl);
      } else {
        setVideoUrl(null);
      }

      setFileMeta(result.meta);
      setPeaks(result.peaks);
      setBufferVersion((v) => v + 1);
      setIsPlaying(false);
      setStaticTime(0);
      setBypass(false);
      setSettings((prev) => ({ ...prev, trimStart: 0, trimEnd: 0 }));

      // Run instant local auto-diagnosis + traffic-light Voice Score
      const nextDiag = engine.analyzeCurrentBuffer();
      setDiagnosis(nextDiag);
      if (nextDiag) {
        void saveDiagnosis(nextDiag);
      } else {
        void clearDiagnosis();
      }

      // Save original file + cached peaks/metadata to IndexedDB for instant reload restore
      const saved = await saveSourceAudio({
        blob: file,
        name: file.name,
        type: file.type || (result.meta.isVideo ? 'video/mp4' : 'audio/wav'),
        sizeBytes: file.size,
        isSample: false,
        savedAt: Date.now(),
        peaks: Array.from(result.peaks),
        duration: result.meta.duration,
        sampleRate: result.meta.sampleRate,
        channels: result.meta.channels,
        isVideo: result.meta.isVideo,
        videoMime: result.meta.videoMime,
      });
      setStorageWarning(!saved);
    } catch {
      setLoadError(TRANSLATIONS[lang].decodingError);
    } finally {
      setIsDecodingBackground(false);
    }
  }, [lang, clearReadyExport, clearReadyVideoExport, clearStudioState]);

  const handleRemoveFile = useCallback(async () => {
    const engine = engineRef.current;
    fileLoadGenRef.current += 1;
    setIsCheckingStorage(false);
    setIsDecodingBackground(false);
    setLoadError(null);
    setFileRestored(false);
    setIsPlaying(false);
    setStaticTime(0);
    setFileMeta(null);
    setPeaks(new Float32Array(0));
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
      videoUrlRef.current = null;
    }
    setVideoUrl(null);
    setBufferVersion((v) => v + 1);
    setSettings((prev) => ({ ...prev, trimStart: 0, trimEnd: 0 }));
    setDiagnosis(null);
    void clearDiagnosis();
    engine?.clearBuffer();
    clearStudioState();
    clearReadyExport();
    clearReadyVideoExport();
    await clearSourceAudio();
    setStorageWarning(false);
  }, [clearReadyExport, clearReadyVideoExport, clearStudioState]);

  const handleLoadSample = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    fileLoadGenRef.current += 1;
    setIsCheckingStorage(false);
    setIsDecodingBackground(false);
    setLoadError(null);
    setFileRestored(false);
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
      videoUrlRef.current = null;
    }
    setVideoUrl(null);
    clearReadyExport();
    clearReadyVideoExport();
    clearStudioState();
    try {
      const label = TRANSLATIONS[lang].sampleVoiceLoaded;
      const result = await engine.loadSampleVoice(label);
      setFileMeta(result.meta);
      setPeaks(result.peaks);
      setBufferVersion((v) => v + 1);
      setStaticTime(0);
      setBypass(false);
      setSettings((prev) => ({ ...prev, trimStart: 0, trimEnd: 0 }));
      void clearSourceAudio();
      const nextDiag = engine.analyzeCurrentBuffer();
      setDiagnosis(nextDiag);
      if (nextDiag) {
        void saveDiagnosis(nextDiag);
      }
      if (activePreset === 'custom' && settingsRef.current.noiseClean === 0 && settingsRef.current.compressor === 0) {
        const starter = PRESET_CONFIGS.youtube;
        const cloned = { ...starter, eqBands: [...starter.eqBands], trimStart: 0, trimEnd: 0 };
        setSettings(cloned);
        setActivePreset('youtube');
        engine.applySettings(cloned);
      }
      await engine.play(handlePlaybackEnded);
      setIsPlaying(true);
    } catch {
      setLoadError(TRANSLATIONS[lang].decodingError);
    }
  }, [lang, activePreset, handlePlaybackEnded, clearReadyExport, clearReadyVideoExport, clearStudioState]);

  // Sync muted <video> preview element with AudioEngine play/pause/seek/speed/loop
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !videoUrl) return;
    v.loop = loop;
    v.playbackRate = Math.max(0.5, Math.min(2.0, settings.speed));
    if (isPlaying) {
      const engineTime = engineRef.current?.getCurrentTime() ?? 0;
      if (Math.abs(v.currentTime - engineTime) > 0.25) {
        v.currentTime = engineTime;
      }
      void v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [isPlaying, videoUrl, loop, settings.speed]);

  const handleTogglePlay = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || !engine.hasBuffer()) return;
    if (engine.getIsPlaying()) {
      engine.pause();
      videoRef.current?.pause();
      setIsPlaying(false);
      setStaticTime(engine.getCurrentTime());
    } else {
      await engine.play(handlePlaybackEnded);
      setIsPlaying(true);
      if (videoRef.current) {
        videoRef.current.currentTime = engine.getCurrentTime();
        void videoRef.current.play().catch(() => {});
      }
    }
  }, [handlePlaybackEnded]);

  const handleStop = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.stop();
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setStaticTime(0);
  }, []);

  const handleSeek = useCallback(async (seconds: number) => {
    const engine = engineRef.current;
    if (!engine || !engine.hasBuffer()) return;
    setStaticTime(seconds);
    if (videoRef.current) {
      videoRef.current.currentTime = seconds;
    }
    await engine.seek(seconds, handlePlaybackEnded);
  }, [handlePlaybackEnded]);

  const handleToggleBypass = useCallback(() => {
    setBypass((v) => !v);
  }, []);

  const handleRunStudioClean = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || !engine.hasBuffer() || studioCleanBusy) return;
    setStudioCleanBusy(true);
    setStudioCleanError(null);
    setStudioCleanProgress(4);
    setStudioCleanStage('Preparing...');
    try {
      const { peaks: nextCleanPeaks, stats } = await engine.runStudioClean(
        settingsRef.current,
        (pct, stage) => {
          setStudioCleanProgress(pct);
          setStudioCleanStage(stage);
        },
      );
      setCleanedPeaks(nextCleanPeaks);
      setNoiseStats(stats);
      setStudioCleanActive(true);
      setBypass(false);
      setWaveformCompareMode('sideBySide');
    } catch {
      setStudioCleanError(TRANSLATIONS[lang].studioCleanError);
    } finally {
      setStudioCleanBusy(false);
    }
  }, [studioCleanBusy, lang]);

  const handleRevertStudioClean = useCallback(() => {
    engineRef.current?.clearStudioClean();
    clearStudioState();
  }, [clearStudioState]);

  const handleCancelMagicClean = useCallback(() => {
    magicAbortRef.current?.abort();
    magicAbortRef.current = null;
    setMagicBusy(false);
    setMagicProgress(0);
  }, []);

  const handleRunMagicClean = useCallback(async (overrideFormat?: ExportFormat) => {
    const engine = engineRef.current;
    if (!engine || !fileMeta || !engine.hasBuffer() || magicBusy) return;

    const controller = new AbortController();
    magicAbortRef.current?.abort();
    magicAbortRef.current = controller;

    setMagicBusy(true);
    setMagicError(null);
    setMagicProgress(3);
    setMagicStageKey('loading_neural');

    try {
      const currentSettings = settingsRef.current;
      const diag = diagnosis ?? engine.analyzeCurrentBuffer();
      let tunedPreset: Exclude<PresetId, 'custom'> = activePreset === 'custom' ? 'youtube' : activePreset;
      let tunedSettings = currentSettings;

      // Auto-pick best preset/settings from diagnosis
      if (diag) {
        const picked = pickSettingsFromDiagnosis(diag, currentSettings);
        tunedPreset = picked.preset;
        tunedSettings = picked.settings;
        setSettings(tunedSettings);
        setActivePreset(tunedPreset);
        engine.applySettings(tunedSettings);
        setDiagnosis(diag);
        void saveDiagnosis(diag);
      }

      const result = await engine.runMagicClean(
        tunedSettings,
        tunedPreset,
        diag,
        (pct, stageKey) => {
          setMagicProgress(pct);
          if (
            stageKey === 'loading_neural' ||
            stageKey === 'neural_clean' ||
            stageKey === 'studio_polish' ||
            stageKey === 'fallback_studio' ||
            stageKey === 'studio_clean' ||
            stageKey === 'mastering' ||
            stageKey === 'done'
          ) {
            setMagicStageKey(stageKey);
          }
        },
        controller.signal,
      );

      if (controller.signal.aborted) return;

      setCleanedPeaks(result.peaks);
      setNoiseStats(result.stats);
      setMagicReport(result.report);
      setStudioCleanActive(true);
      setBypass(false);
      setWaveformCompareMode('sideBySide');
      void saveMagicReport(result.report);

      // Persist cleaned WAV buffer (best-effort) so reload restores Loudness-matched A/B too
      const cleanWavBlob = encodeWav(result.cleanedBuffer);
      void saveCleanedAudio(cleanWavBlob);

      // Automatically prepare the persistent green Download Clean Voice button (MP3 default)
      const fmt: ExportFormat = overrideFormat ?? quickFormat;
      const mimeType: 'audio/wav' | 'audio/mpeg' = fmt === 'wav' ? 'audio/wav' : 'audio/mpeg';
      setExportState({
        status: fmt === 'mp3' ? 'encoding' : 'rendering',
        format: fmt,
        progress: fmt === 'mp3' ? 88 : 96,
        fileSizeBytes: null,
        fileName: null,
        errorMessage: null,
      });

      const base = sanitizeBaseName(fileMeta.name);
      const outName = `${base}_saaf_awaz_clean.${fmt}`;
      let exportBlob: Blob;
      if (fmt === 'wav') {
        exportBlob = cleanWavBlob;
      } else {
        exportBlob = await encodeMp3(result.cleanedBuffer, (p) => {
          setExportState((prev) => ({
            ...prev,
            progress: Math.min(99, 85 + Math.round(p * 0.14)),
          }));
        });
      }

      const normalizedBlob = exportBlob.type === mimeType
        ? exportBlob
        : new Blob([exportBlob], { type: mimeType });

      // Dev-console trace confirming export encodes result.cleanedBuffer directly (not original/stale)
      try {
        const ch = result.cleanedBuffer.getChannelData(0);
        let sumSq = 0;
        let peak = 0;
        const step = Math.max(1, Math.floor(ch.length / 200000));
        let count = 0;
        for (let i = 0; i < ch.length; i += step) {
          const v = ch[i];
          const a = Math.abs(v);
          if (a > peak) peak = a;
          sumSq += v * v;
          count++;
        }
        const rmsDb = 20 * Math.log10(Math.max(1e-7, Math.sqrt(sumSq / Math.max(1, count))));
        const peakDb = 20 * Math.log10(Math.max(1e-7, peak));
        console.info('[SaafAwaz:Export]', {
          source: 'result.cleanedBuffer',
          fileName: outName,
          format: fmt,
          bytes: normalizedBlob.size,
          durationSec: Number(result.cleanedBuffer.duration.toFixed(2)),
          rmsDb: Number(rmsDb.toFixed(2)),
          peakDb: Number(peakDb.toFixed(2)),
          matchedReductionDb: Number(result.stats.reductionDb.toFixed(2)),
          selfCorrectedPass: Boolean(result.report.selfCorrectedPass),
          usedVadForMeasurement: Boolean(result.stats.usedVadForMeasurement),
          pauseFrameCount: result.stats.pauseFrameCount ?? null,
        });
      } catch {
        // Ignore logging issues
      }

      if (downloadUrlRef.current) {
        URL.revokeObjectURL(downloadUrlRef.current);
      }
      const url = URL.createObjectURL(normalizedBlob);
      downloadUrlRef.current = url;

      setReadyExport({
        format: fmt,
        mimeType,
        blob: normalizedBlob,
        url,
        fileName: outName,
        fileSizeBytes: normalizedBlob.size,
        beforeLufs: result.stats.beforeLufs,
        afterLufs: result.stats.afterLufs,
      });
      setExportState({
        status: 'done',
        format: fmt,
        progress: 100,
        fileSizeBytes: normalizedBlob.size,
        fileName: outName,
        errorMessage: null,
      });
      const savedExport = await saveLastExport({
        blob: normalizedBlob,
        format: fmt,
        mimeType,
        fileName: outName,
        fileSizeBytes: normalizedBlob.size,
        beforeLufs: result.stats.beforeLufs,
        afterLufs: result.stats.afterLufs,
        savedAt: Date.now(),
      });
      if (!savedExport) {
        setStorageWarning(true);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setMagicProgress(0);
        return;
      }
      setMagicError(TRANSLATIONS[lang].magicCleanError);
    } finally {
      if (magicAbortRef.current === controller) {
        magicAbortRef.current = null;
      }
      setMagicBusy(false);
    }
  }, [fileMeta, magicBusy, diagnosis, activePreset, quickFormat, lang]);

  // Spacebar toggles play/pause when not typing or focusing controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || !fileMeta || isDecodingBackground) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'BUTTON' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'A') {
        return;
      }
      e.preventDefault();
      void handleTogglePlay();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fileMeta, isDecodingBackground, handleTogglePlay]);

  const handleSelectPreset = useCallback((id: Exclude<PresetId, 'custom'>) => {
    const preset = PRESET_CONFIGS[id];
    setSettings((prev) => {
      const next: AudioSettings = {
        ...preset,
        eqBands: [...preset.eqBands],
        // Keep user's active trim, silence toggle, BG music level, and speed/pitch preferences intact
        trimStart: prev.trimStart,
        trimEnd: prev.trimEnd,
        silenceRemove: prev.silenceRemove,
        silenceSensitivity: prev.silenceSensitivity,
        bgMusicVolume: prev.bgMusicVolume,
        bgDucking: prev.bgDucking,
        bgDuckAmount: prev.bgDuckAmount,
        speed: prev.speed,
        pitchSemitones: prev.pitchSemitones,
      };
      engineRef.current?.applySettings(next);
      return next;
    });
    setActivePreset(id);
    setBypass(false);
  }, []);

  const handleSettingChange = useCallback(<K extends keyof AudioSettings>(key: K, value: AudioSettings[K]) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: value };
      engineRef.current?.applySettings(next);
      return next;
    });
    const nonPresetKeys: Array<keyof AudioSettings> = [
      'loudnessTarget',
      'loudnessProfile',
      'trimStart',
      'trimEnd',
      'silenceRemove',
      'silenceSensitivity',
      'bgMusicVolume',
      'bgDucking',
      'bgDuckAmount',
      'speed',
      'pitchSemitones',
      'mouthClickRepair',
      'removeFillerWords',
      'cleanEngineMode',
    ];
    if (!nonPresetKeys.includes(key)) {
      setActivePreset('custom');
    }
  }, []);

  const handleChangeLoudnessProfile = useCallback((profile: LoudnessProfile) => {
    const spec = LOUDNESS_PROFILES[profile];
    const target: LoudnessTarget = spec.targetLufs === -16 ? -16 : spec.targetLufs === -18 ? -18 : -14;
    setSettings((prev) => {
      const next: AudioSettings = { ...prev, loudnessProfile: profile, loudnessTarget: target };
      engineRef.current?.applySettings(next);
      return next;
    });
  }, []);

  const handleSelectEqPreset = useCallback((preset: Exclude<EqPresetId, 'custom'>) => {
    setSettings((prev) => {
      const next = {
        ...prev,
        eqPreset: preset,
        eqBands: [...EQ_PRESETS[preset]],
      };
      engineRef.current?.applySettings(next);
      return next;
    });
    setActivePreset('custom');
  }, []);

  const handleEqBandChange = useCallback((index: number, value: number) => {
    setSettings((prev) => {
      const nextBands = [...prev.eqBands];
      nextBands[index] = value;
      const next = {
        ...prev,
        eqPreset: 'custom' as EqPresetId,
        eqBands: nextBands,
      };
      engineRef.current?.applySettings(next);
      return next;
    });
    setActivePreset('custom');
  }, []);

  const handleReset = useCallback(() => {
    const next = {
      ...DEFAULT_SETTINGS,
      eqBands: [...DEFAULT_SETTINGS.eqBands],
    };
    engineRef.current?.clearStudioClean();
    clearStudioState();
    engineRef.current?.applySettings(next);
    setSettings(next);
    setActivePreset('custom');
    setBypass(false);
    showNotice(TRANSLATIONS[lang].resetConfirm);
  }, [showNotice, lang, clearStudioState]);

  const fillerRegions = useMemo(
    () => findFillerWordRegions(transcriptCues),
    [transcriptCues],
  );

  const handleExport = useCallback(async (format: ExportFormat) => {
    const engine = engineRef.current;
    if (!engine || !fileMeta || !engine.hasBuffer()) return;

    const currentSettings = settingsRef.current;
    const labels = TRANSLATIONS[lang];
    const fillerCutRegions: SilenceRegion[] = currentSettings.removeFillerWords
      ? fillerRegions.map((r) => ({ start: r.startSec, end: r.endSec }))
      : [];

    setExportState({
      status: 'rendering',
      format,
      progress: 6,
      fileSizeBytes: null,
      fileName: null,
      errorMessage: null,
    });

    try {
      const { buffer: rendered, beforeLufs, afterLufs, noiseStats: measuredStats } =
        await engine.renderOffline(
          currentSettings,
          (pct) => {
            setExportState((prev) => ({
              ...prev,
              progress: format === 'mp3' ? Math.round(pct * 0.5) : pct,
            }));
          },
          fillerCutRegions,
        );

      setNoiseStats(measuredStats);

      const base = sanitizeBaseName(fileMeta.name);
      const profileSuffix = currentSettings.loudnessProfile === 'off'
        ? 'raw'
        : currentSettings.loudnessProfile;
      const outName = `${base}_saaf_awaz_${profileSuffix}.${format}`;
      const mimeType: 'audio/wav' | 'audio/mpeg' = format === 'wav' ? 'audio/wav' : 'audio/mpeg';
      let blob: Blob;

      if (format === 'wav') {
        blob = encodeWav(rendered);
      } else {
        setExportState((prev) => ({ ...prev, status: 'encoding', progress: 52 }));
        try {
          blob = await encodeMp3(rendered, (pct) => {
            setExportState((prev) => ({
              ...prev,
              progress: 50 + Math.round(pct * 0.5),
            }));
          });
        } catch {
          setExportState({
            status: 'error',
            format: 'mp3',
            progress: 0,
            fileSizeBytes: null,
            fileName: null,
            errorMessage: labels.mp3ErrorFallback,
          });
          return;
        }
      }

      if (downloadUrlRef.current) {
        URL.revokeObjectURL(downloadUrlRef.current);
      }
      const normalizedBlob = blob.type === mimeType ? blob : new Blob([blob], { type: mimeType });
      const url = URL.createObjectURL(normalizedBlob);
      downloadUrlRef.current = url;

      setReadyExport({
        format,
        mimeType,
        blob: normalizedBlob,
        url,
        fileName: outName,
        fileSizeBytes: normalizedBlob.size,
        beforeLufs,
        afterLufs,
      });

      setExportState({
        status: 'done',
        format,
        progress: 100,
        fileSizeBytes: normalizedBlob.size,
        fileName: outName,
        errorMessage: null,
      });

      // Persist exported Blob in IndexedDB so the green download link survives preview reloads
      const savedExport = await saveLastExport({
        blob: normalizedBlob,
        format,
        mimeType,
        fileName: outName,
        fileSizeBytes: normalizedBlob.size,
        beforeLufs,
        afterLufs,
        savedAt: Date.now(),
      });
      if (!savedExport) {
        setStorageWarning(true);
      }

      // Attempt automatic download once; persistent <a> link stays visible regardless
      try {
        const a = document.createElement('a');
        a.href = url;
        a.download = outName;
        a.type = mimeType;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } catch {
        // Ignore auto-click blocks; real <a> link is shown to the user
      }
    } catch {
      setExportState({
        status: 'error',
        format,
        progress: 0,
        fileSizeBytes: null,
        fileName: null,
        errorMessage: format === 'mp3' ? labels.mp3ErrorFallback : labels.wavErrorFallback,
      });
    }
  }, [fileMeta, lang, fillerRegions]);

  const handleExportVideo = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || !fileMeta || !fileMeta.isVideo || !videoUrl || !engine.hasBuffer()) return;

    const currentSettings = settingsRef.current;
    const labels = TRANSLATIONS[lang];
    const fillerCutRegions: SilenceRegion[] = currentSettings.removeFillerWords
      ? fillerRegions.map((r) => ({ start: r.startSec, end: r.endSec }))
      : [];

    videoAbortRef.current?.abort();
    const controller = new AbortController();
    videoAbortRef.current = controller;

    setVideoExportState({ status: 'rendering', progress: 2, errorMessage: null });

    try {
      const { buffer: cleanedAudio, noiseStats: measuredStats } = await engine.renderOffline(
        currentSettings,
        (pct) => {
          setVideoExportState({ status: 'rendering', progress: Math.round(pct * 0.2), errorMessage: null });
        },
        fillerCutRegions,
      );
      setNoiseStats(measuredStats);
      if (controller.signal.aborted) return;

      const result = await exportCleanedVideo({
        videoUrl,
        cleanedAudio,
        abortSignal: controller.signal,
        onProgress: (pct) => {
          setVideoExportState({
            status: 'rendering',
            progress: Math.min(99, 20 + Math.round(pct * 0.8)),
            errorMessage: null,
          });
        },
      });

      if (videoExportUrlRef.current) {
        URL.revokeObjectURL(videoExportUrlRef.current);
      }
      const outUrl = URL.createObjectURL(result.blob);
      videoExportUrlRef.current = outUrl;

      const base = sanitizeBaseName(fileMeta.name);
      const outName = `${base}_saaf_awaz.${result.extension}`;

      setReadyVideoExport({
        blob: result.blob,
        url: outUrl,
        fileName: outName,
        fileSizeBytes: result.blob.size,
        mimeType: result.mimeType,
        extension: result.extension,
        codecLabel: result.codecLabel,
      });
      setVideoExportState({ status: 'done', progress: 100, errorMessage: null });
    } catch (err) {
      if (controller.signal.aborted) {
        setVideoExportState(IDLE_VIDEO_EXPORT);
        return;
      }
      setVideoExportState({
        status: 'error',
        progress: 0,
        errorMessage: err instanceof Error && err.message ? err.message : labels.exportVideoError,
      });
    } finally {
      if (videoAbortRef.current === controller) {
        videoAbortRef.current = null;
      }
    }
  }, [fileMeta, videoUrl, lang, fillerRegions]);

  const handleCancelVideoExport = useCallback(() => {
    videoAbortRef.current?.abort();
    videoAbortRef.current = null;
    setVideoExportState(IDLE_VIDEO_EXPORT);
  }, []);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDraggingFile(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleLoadFile(file);
    }
  };

  // Background Music handlers
  const handleLoadBgMusic = useCallback(async (file: File) => {
    const engine = engineRef.current;
    if (!engine) return;
    setBgMusicError(null);
    try {
      const musicDur = await engine.loadBgMusicBlob(file, true);
      setBgMusicMeta({ name: file.name, duration: musicDur, sizeBytes: file.size });
      if (settingsRef.current.bgMusicVolume <= 0) {
        handleSettingChange('bgMusicVolume', 20);
      }
      await saveBgMusic({
        blob: file,
        name: file.name,
        type: file.type || 'audio/mpeg',
        sizeBytes: file.size,
        duration: musicDur,
        savedAt: Date.now(),
      });
    } catch {
      setBgMusicError(TRANSLATIONS[lang].bgMusicError);
    }
  }, [lang, handleSettingChange]);

  const handleRemoveBgMusic = useCallback(async () => {
    engineRef.current?.clearBgMusic();
    setBgMusicMeta(null);
    setBgMusicError(null);
    await clearBgMusic();
  }, []);

  // Custom Presets handlers
  const handleSaveCustomPreset = useCallback((name: string) => {
    const current = settingsRef.current;
    const item: CustomPreset = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      settings: {
        ...current,
        eqBands: [...current.eqBands],
        trimStart: 0,
        trimEnd: 0,
      },
      createdAt: Date.now(),
    };
    setCustomPresets((prev) => {
      const next = [item, ...prev].slice(0, 24);
      saveCustomPresets(next);
      return next;
    });
    showNotice(TRANSLATIONS[lang].presetSavedMsg);
  }, [lang, showNotice]);

  const handleLoadCustomPreset = useCallback((preset: CustomPreset) => {
    setSettings((prev) => {
      const next: AudioSettings = {
        ...preset.settings,
        eqBands: [...preset.settings.eqBands],
        trimStart: prev.trimStart,
        trimEnd: prev.trimEnd,
      };
      engineRef.current?.applySettings(next);
      return next;
    });
    setActivePreset('custom');
    setBypass(false);
    showNotice(TRANSLATIONS[lang].presetLoadedMsg);
  }, [lang, showNotice]);

  const handleDeleteCustomPreset = useCallback((id: string) => {
    setCustomPresets((prev) => {
      const next = prev.filter((p) => p.id !== id);
      saveCustomPresets(next);
      return next;
    });
  }, []);

  // Batch Export handlers
  const handleAddBatchFiles = useCallback((fileList: FileList) => {
    const additions: BatchItem[] = Array.from(fileList).map((file, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      name: file.name,
      sizeBytes: file.size,
      status: 'queued',
      progress: 0,
    }));
    setBatchItems((prev) => [...prev, ...additions]);
  }, []);

  const handleClearBatch = useCallback(() => {
    for (const u of batchUrlsRef.current) {
      URL.revokeObjectURL(u);
    }
    batchUrlsRef.current = [];
    setBatchItems([]);
  }, []);

  const handleStartBatch = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || batchProcessing || batchItems.length === 0) return;

    const fmt = batchFormat;
    const mimeType: 'audio/wav' | 'audio/mpeg' = fmt === 'wav' ? 'audio/wav' : 'audio/mpeg';
    const currentSettings = settingsRef.current;
    const labels = TRANSLATIONS[lang];

    setBatchProcessing(true);
    try {
      for (const item of batchItems) {
        if (item.status === 'done') continue;
        setBatchItems((prev) =>
          prev.map((row) =>
            row.id === item.id ? { ...row, status: 'processing', progress: 5, errorMessage: undefined } : row,
          ),
        );
        try {
          const rendered = await engine.renderBatchFile(item.file, currentSettings, (pct) => {
            const mapped = fmt === 'mp3' ? Math.round(pct * 0.5) : pct;
            setBatchItems((prev) =>
              prev.map((row) => (row.id === item.id ? { ...row, progress: mapped } : row)),
            );
          });

          const blob = fmt === 'wav'
            ? encodeWav(rendered)
            : await encodeMp3(rendered, (pct) => {
                setBatchItems((prev) =>
                  prev.map((row) =>
                    row.id === item.id ? { ...row, progress: 50 + Math.round(pct * 0.5) } : row,
                  ),
                );
              });

          const normalizedBlob = blob.type === mimeType ? blob : new Blob([blob], { type: mimeType });
          const url = URL.createObjectURL(normalizedBlob);
          batchUrlsRef.current.push(url);
          const outName = `${sanitizeBaseName(item.name)}_saaf_awaz_${Math.abs(currentSettings.loudnessTarget)}lufs.${fmt}`;

          setBatchItems((prev) =>
            prev.map((row) =>
              row.id === item.id
                ? {
                    ...row,
                    status: 'done',
                    progress: 100,
                    downloadUrl: url,
                    outName,
                    outSizeBytes: normalizedBlob.size,
                    mimeType,
                  }
                : row,
            ),
          );
        } catch {
          setBatchItems((prev) =>
            prev.map((row) =>
              row.id === item.id
                ? { ...row, status: 'error', progress: 0, errorMessage: labels.batchErrorDecode }
                : row,
            ),
          );
        }
        // Yield briefly between files so UI stays silky responsive
        await new Promise((r) => setTimeout(r, 0));
      }
    } finally {
      setBatchProcessing(false);
    }
  }, [batchItems, batchFormat, batchProcessing, lang]);

  const hasAudio = fileMeta !== null;
  const audioReady = hasAudio && !isDecodingBackground;

  // Compute silence regions lazily only when needed so initial file load stays instant
  const silenceRegions = useMemo<SilenceRegion[]>(() => {
    if (!audioReady || (!settings.silenceRemove && moreToolTab !== 'silence')) {
      return [];
    }
    const buf = engineRef.current?.getBuffer();
    if (!buf) return [];
    return detectSilenceRegions(buf, settings.trimStart, settings.trimEnd, settings.silenceSensitivity);
    // bufferVersion triggers recompute whenever a new AudioBuffer finishes decoding
  }, [
    audioReady,
    bufferVersion,
    moreToolTab,
    settings.silenceRemove,
    settings.silenceSensitivity,
    settings.trimStart,
    settings.trimEnd,
  ]);

  return (
    <div className="min-h-screen studio-backdrop text-[#F2F4F7] flex flex-col">
      {/* Top Bar: strictly 3 zones, crisp single line */}
      <header className="w-full border-b border-white/[0.07] bg-[#0A0D13]/75 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#F2F4F7] whitespace-nowrap shrink-0 hover:text-[#FCD34D] transition-colors"
          >
            {t.brand}
          </a>

          <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-[#98A2B3]">
            <a
              href="#advanced"
              onClick={() => setAdvancedOpen(true)}
              className="hover:text-[#F2F4F7] transition-colors whitespace-nowrap shrink-0"
            >
              {t.advancedSettingsTitle}
            </a>
            <a href="#guide" className="hover:text-[#F2F4F7] transition-colors whitespace-nowrap shrink-0">
              {t.navGuide}
            </a>
          </nav>

          {/* Smooth sliding pill language toggle (English first) */}
          <div className="relative grid grid-cols-2 p-1 rounded-xl bg-white/[0.05] border border-white/[0.09] shrink-0 w-[196px] sm:w-[214px]">
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-gradient-to-r from-[#F5A524] to-[#FBBF24] shadow-[0_4px_14px_-4px_rgba(245,165,36,0.75)] transition-transform duration-200 ease-out ${
                lang === 'roman' ? 'translate-x-full' : 'translate-x-0'
              }`}
            />
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`relative z-10 px-2 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[32px] ${
                lang === 'en' ? 'text-[#090B10]' : 'text-[#A5B1C2] hover:text-[#F2F4F7]'
              }`}
            >
              {t.langEnglish}
            </button>
            <button
              type="button"
              onClick={() => setLang('roman')}
              className={`relative z-10 px-2 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[32px] ${
                lang === 'roman' ? 'text-[#090B10]' : 'text-[#A5B1C2] hover:text-[#F2F4F7]'
              }`}
            >
              {t.langRoman}
            </button>
          </div>
        </div>
      </header>

      <main
        id="top"
        className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-28 lg:pb-14 flex flex-col gap-7 sm:gap-9"
      >
        {/* Hero Intro + Privacy Note */}
        <div className="studio-enter flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-3xl">
            <p className="text-xs sm:text-sm font-medium text-[#F5A524] mb-1.5 tracking-wide">
              {t.brandSubtitle}
            </p>
            <h1 className="text-[clamp(1.85rem,3.6vw,2.75rem)] font-display font-bold leading-[1.08] tracking-tight text-transparent bg-clip-text bg-gradient-to-br from-[#FFFFFF] via-[#F2F4F7] to-[#B7C2D4] [text-wrap:balance]">
              {t.tagline}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-3 text-xs sm:text-sm text-[#A5B1C2]">
              <ShieldCheck className="w-4 h-4 text-[#F5A524] shrink-0" />
              {t.trustPoints.map((point, idx) => (
                <span key={point} className="flex items-center gap-2.5">
                  <span>{point}</span>
                  {idx < t.trustPoints.length - 1 && (
                    <span aria-hidden="true" className="text-[#4B5563]">·</span>
                  )}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleLoadSample}
              className="studio-btn min-h-[48px] px-4 py-2.5 rounded-xl text-sm font-semibold bg-white/[0.06] hover:bg-white/[0.11] text-[#F2F4F7] border border-white/[0.12] flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Volume2 className="w-4 h-4 text-[#F5A524]" />
              <span>{t.sampleVoiceBtn}</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="studio-btn min-h-[48px] px-4 py-2.5 rounded-xl text-sm font-medium bg-white/[0.03] hover:bg-white/[0.08] text-[#D0D5DD] border border-white/[0.08] flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t.reset}</span>
            </button>
          </div>
        </div>

        {!pwa.isOnline && (
          <div className="rounded-xl bg-[#271E10]/85 border border-[#6B501C] px-4 py-2.5 text-xs text-[#FCD34D] flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>{t.offlineBanner}</span>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="studio-toast rounded-xl bg-[#271E10]/90 border border-[#F5A524]/55 px-4 py-2.5 text-sm text-[#FDE68A] backdrop-blur-md"
          >
            {notice}
          </div>
        )}

        {/* Hidden file input supporting Audio (MP3/WAV/M4A/OGG) + Video (MP4/MOV/WebM) */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".mp3,.wav,.flac,.m4a,.ogg,.mp4,.mov,.webm,audio/*,video/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleLoadFile(f);
            e.target.value = '';
          }}
        />

        {/* Primary Audio Deck */}
        <section
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`studio-enter studio-delay-1 rounded-2xl p-5 sm:p-6 transition-all duration-200 flex flex-col gap-5 ${
            isDraggingFile
              ? 'bg-[#261E11]/95 border border-[#F5A524] shadow-[0_0_0_2px_rgba(245,165,36,0.35),0_16px_40px_-14px_rgba(245,165,36,0.3)]'
              : 'studio-card'
          }`}
        >
          {/* Simple 3-Step Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className={`rounded-xl border px-3.5 py-2.5 flex items-center gap-3 ${
              hasAudio
                ? 'bg-[#0F2118]/75 border-[#22C55E]/40 text-[#86EFAC]'
                : 'bg-[#261E11]/80 border-[#F5A524]/45 text-[#FDE68A]'
            }`}>
              <span className="w-7 h-7 rounded-full bg-black/35 font-display font-bold text-sm flex items-center justify-center shrink-0">
                1
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold leading-tight">{t.step1Label}</div>
                <div className="text-[11px] opacity-80 truncate">{t.step1Hint}</div>
              </div>
            </div>

            <div className={`rounded-xl border px-3.5 py-2.5 flex items-center gap-3 ${
              magicReport || studioCleanActive
                ? 'bg-[#0F2118]/75 border-[#22C55E]/40 text-[#86EFAC]'
                : hasAudio
                ? 'bg-[#261E11]/85 border-[#F5A524]/60 text-[#FDE68A]'
                : 'bg-white/[0.03] border-white/[0.08] text-[#98A2B3]'
            }`}>
              <span className="w-7 h-7 rounded-full bg-black/35 font-display font-bold text-sm flex items-center justify-center shrink-0">
                2
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold leading-tight">{t.step2Label}</div>
                <div className="text-[11px] opacity-80 truncate">{t.step2Hint}</div>
              </div>
            </div>

            <div className={`rounded-xl border px-3.5 py-2.5 flex items-center gap-3 ${
              readyExport
                ? 'bg-[#0F2118]/85 border-[#22C55E]/60 text-[#86EFAC]'
                : 'bg-white/[0.03] border-white/[0.08] text-[#98A2B3]'
            }`}>
              <span className="w-7 h-7 rounded-full bg-black/35 font-display font-bold text-sm flex items-center justify-center shrink-0">
                3
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold leading-tight">{t.step3Label}</div>
                <div className="text-[11px] opacity-80 truncate">{t.step3Hint}</div>
              </div>
            </div>
          </div>

          {/* File header / skeleton / empty upload + Record prompt */}
          {isCheckingStorage && !hasAudio ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-1">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="w-11 h-11 rounded-xl studio-shimmer shrink-0" />
                <div className="flex flex-col gap-2 flex-1 max-w-sm">
                  <div className="h-4 w-3/4 rounded studio-shimmer" />
                  <div className="h-3 w-1/2 rounded studio-shimmer" />
                </div>
              </div>
              <div className="h-11 w-36 rounded-xl studio-shimmer shrink-0" />
            </div>
          ) : !hasAudio ? (
            <div className="flex flex-col gap-5 py-2">
              <div className="max-w-2xl">
                <h2 className="text-lg sm:text-xl font-display font-semibold text-[#F2F4F7]">
                  {t.noFileTitle}
                </h2>
                <p className="text-sm text-[#98A2B3] mt-1 leading-relaxed">{t.noFileBody}</p>
                <p className="text-xs text-[#738096] mt-2">
                  {t.dropHint} · {t.formatsSupported}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="studio-btn min-h-[58px] px-5 py-3 rounded-xl font-bold text-sm sm:text-base bg-gradient-to-r from-[#F5A524] to-[#FBBF24] hover:from-[#FBBF24] hover:to-[#FCD34D] text-[#090B10] shadow-[0_12px_28px_-10px_rgba(245,165,36,0.65)] flex items-center justify-center gap-2.5 cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-5 h-5" />
                  <span>{t.uploadShortBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMicModalOpen(true)}
                  aria-label={t.recordBtn}
                  className="studio-btn min-h-[58px] px-5 py-3 rounded-xl font-bold text-sm sm:text-base bg-gradient-to-r from-[#EF4444]/90 to-[#DC2626]/90 hover:from-[#F87171] hover:to-[#EF4444] text-white shadow-[0_12px_28px_-10px_rgba(239,68,68,0.55)] flex items-center justify-center gap-2.5 cursor-pointer whitespace-nowrap"
                >
                  <Mic className="w-5 h-5" />
                  <span>{t.recordBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={handleLoadSample}
                  className="studio-btn min-h-[58px] px-5 py-3 rounded-xl font-semibold text-sm sm:text-base bg-white/[0.06] hover:bg-white/[0.12] text-[#F2F4F7] border border-white/[0.14] flex items-center justify-center gap-2.5 cursor-pointer whitespace-nowrap"
                >
                  <Volume2 className="w-5 h-5 text-[#F5A524]" />
                  <span>{t.sampleShortBtn}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#F5A524]/25 to-[#F5A524]/8 border border-[#F5A524]/35 flex items-center justify-center text-[#F5A524] shrink-0">
                  {isDecodingBackground ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : fileMeta.isVideo ? (
                    <Film className="w-5 h-5" />
                  ) : (
                    <FileAudio className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-base font-semibold text-[#F2F4F7] truncate">
                    {fileMeta.name}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-[#98A2B3] mt-0.5">
                    <span>{t.durationLabel}: {formatTime(fileMeta.duration)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t.sampleRateLabel}: {(fileMeta.sampleRate / 1000).toFixed(1)} kHz</span>
                    <span aria-hidden="true">·</span>
                    <span>{fileMeta.channels > 1 ? t.stereo : t.mono}</span>
                    {fileMeta.sizeBytes ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{formatBytes(fileMeta.sizeBytes)}</span>
                      </>
                    ) : null}
                  </div>
                  {isDecodingBackground ? (
                    <div className="text-xs text-[#FCD34D] mt-1">{t.backgroundDecoding}</div>
                  ) : fileRestored ? (
                    <div className="text-xs text-[#F5A524] mt-1">{t.restoredFileNote}</div>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="studio-btn min-h-[46px] px-4 py-2 rounded-xl text-sm font-medium bg-white/[0.06] hover:bg-white/[0.11] text-[#E4E7EC] border border-white/[0.1] flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>{t.changeAudio}</span>
                </button>
                <button
                  type="button"
                  onClick={handleRemoveFile}
                  className="studio-btn min-h-[46px] px-3.5 py-2 rounded-xl text-sm font-medium bg-[#221417]/80 hover:bg-[#311B20] text-[#FCA5A5] border border-[#5B2932] flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{t.removeFileBtn}</span>
                </button>
              </div>
            </div>
          )}

          {storageWarning && (
            <div className="studio-toast rounded-xl bg-[#271E10]/90 border border-[#6B501C] px-4 py-2.5 text-xs text-[#FCD34D]">
              {t.storageWarning}
            </div>
          )}

          {loadError && (
            <div className="studio-toast rounded-xl bg-[#221216]/95 border border-[#5E2832] px-4 py-3 text-sm text-[#FCA5A5]">
              {loadError}
            </div>
          )}

          {/* Synced <video> Preview (muted; always plays AudioEngine's live/cleaned audio!) */}
          {fileMeta?.isVideo && videoUrl && (
            <div className="rounded-xl bg-[#07090D] border border-white/[0.08] overflow-hidden">
              <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/[0.06] text-xs text-[#98A2B3]">
                <span className="flex items-center gap-1.5 font-medium text-[#E4E7EC]">
                  <Film className="w-3.5 h-3.5 text-[#F5A524]" />
                  <span>{t.videoPreviewLabel}</span>
                </span>
                <span className="text-[11px] hidden sm:inline">{t.videoAudioOnlyNote}</span>
              </div>
              <video
                ref={videoRef}
                src={videoUrl}
                muted
                playsInline
                onClick={() => void handleTogglePlay()}
                className="w-full max-h-[340px] object-contain bg-black cursor-pointer"
              />
            </div>
          )}

          {/* Waveform Compare Mode Toggle (shown once Studio Clean creates a cleaned waveform) */}
          {cleanedPeaks.length > 0 && hasAudio && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-[#98A2B3] flex items-center gap-1.5">
                <Columns2 className="w-3.5 h-3.5 text-[#F5A524]" />
                <span>{t.beforeAfterLabel}</span>
              </span>
              <div className="inline-flex p-0.5 rounded-lg bg-[#080A0F] border border-white/[0.09]">
                <button
                  type="button"
                  onClick={() => setWaveformCompareMode('toggle')}
                  className={`min-h-[32px] px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    waveformCompareMode === 'toggle'
                      ? 'bg-[#F5A524] text-[#090B10]'
                      : 'text-[#98A2B3] hover:text-[#F2F4F7]'
                  }`}
                >
                  {t.waveformSingle}
                </button>
                <button
                  type="button"
                  onClick={() => setWaveformCompareMode('sideBySide')}
                  className={`min-h-[32px] px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    waveformCompareMode === 'sideBySide'
                      ? 'bg-[#F5A524] text-[#090B10]'
                      : 'text-[#98A2B3] hover:text-[#F2F4F7]'
                  }`}
                >
                  {t.waveformSideBySide}
                </button>
              </div>
            </div>
          )}

          {/* 60fps Canvas Waveform with hover scrub preview + side-by-side compare + trim/silence overlays */}
          <WaveformDisplay
            peaks={peaks}
            cleanedPeaks={cleanedPeaks}
            compareMode={waveformCompareMode}
            originalWaveLabel={t.originalWaveLabel}
            cleanedWaveLabel={t.cleanedWaveLabel}
            duration={fileMeta?.duration ?? 0}
            staticTime={staticTime}
            isPlaying={isPlaying}
            bypass={bypass}
            hasAudio={hasAudio}
            isLoading={isCheckingStorage}
            seekHint={t.seekHint}
            trimStart={settings.trimStart}
            trimEnd={settings.trimEnd}
            silenceRegions={silenceRegions}
            silenceRemove={settings.silenceRemove}
            getCurrentTime={getCurrentTime}
            onSeek={handleSeek}
          />

          {/* Auto-Diagnosis + Traffic-Light Voice Score */}
          {diagnosis && hasAudio && (
            <TrafficLightCard diagnosis={diagnosis} t={t} />
          )}

          {/* HUGE UNMISSABLE ✨ MAGIC CLEAN BUTTON */}
          <div className="rounded-2xl bg-gradient-to-br from-[#2B1F0C]/90 via-[#181B24]/95 to-[#0D1615]/95 border border-[#F5A524]/50 p-4 sm:p-5 flex flex-col gap-3.5 shadow-[0_18px_46px_-22px_rgba(245,165,36,0.55)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-lg sm:text-xl font-display font-extrabold text-[#F2F4F7] flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#FCD34D] shrink-0" />
                  <span>{t.magicCleanBtn}</span>
                </div>
                <p className="text-xs sm:text-sm text-[#FDE68A]/90 mt-0.5">
                  {t.magicCleanSubtitle}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setMicModalOpen(true)}
                  aria-label={t.recordBtn}
                  className="studio-btn min-h-[54px] px-4 rounded-xl text-sm font-semibold bg-white/[0.06] hover:bg-white/[0.12] text-[#F2F4F7] border border-white/[0.14] flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Mic className="w-4.5 h-4.5 text-[#F87171]" />
                  <span>{t.recordShortBtn}</span>
                </button>
                <button
                  type="button"
                  disabled={!audioReady || magicBusy}
                  onClick={() => void handleRunMagicClean()}
                  className="studio-btn min-h-[58px] px-7 sm:px-9 rounded-xl font-extrabold text-base sm:text-lg bg-gradient-to-r from-[#F5A524] via-[#FBBF24] to-[#FDE047] hover:from-[#FBBF24] hover:to-[#FEF08A] text-[#090B10] shadow-[0_14px_34px_-10px_rgba(245,165,36,0.85)] flex items-center justify-center gap-2.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                >
                  {magicBusy ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Sparkles className="w-5 h-5" />
                  )}
                  <span>{magicBusy ? t.magicCleanWorking : t.magicCleanBtn}</span>
                </button>
                {magicBusy && (
                  <button
                    type="button"
                    onClick={handleCancelMagicClean}
                    className="studio-btn min-h-[54px] px-4 rounded-xl text-xs font-semibold bg-[#2B1519] hover:bg-[#3A1C21] text-[#FCA5A5] border border-[#6E2A35] flex items-center gap-1.5 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    <span>{t.magicCleanCancel}</span>
                  </button>
                )}
              </div>
            </div>

            {magicBusy && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#FDE68A] font-medium">
                    {t.magicCleanStages[magicStageKey]}
                  </span>
                  <span className="font-mono tabular-nums font-bold text-[#FCD34D]">
                    {magicProgress}%
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-[#1C222D] overflow-hidden">
                  <div
                    className="progress-shimmer h-full bg-gradient-to-r from-[#D97706] via-[#F5A524] to-[#FDE047] transition-transform duration-150 origin-left"
                    style={{ width: '100%', transform: `scaleX(${Math.max(0.04, magicProgress / 100)})` }}
                  />
                </div>
              </div>
            )}

            {magicError && (
              <div className="text-xs text-[#FCA5A5]">{magicError}</div>
            )}
          </div>

          {/* Magic Clean Honest Report Card */}
          {magicReport && (
            <MagicReportCard report={magicReport} t={t} />
          )}

          {/* Persistent HUGE GREEN Download Clean Voice Button */}
          {readyExport && (
            <div className="rounded-2xl bg-[#0D2216]/90 border border-[#22C55E]/55 p-4 sm:p-5 flex flex-col gap-3 shadow-[0_14px_38px_-18px_rgba(34,197,94,0.6)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#86EFAC] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4.5 h-4.5 shrink-0" />
                    <span className="truncate">{readyExport.fileName}</span>
                  </div>
                  <div className="text-xs font-mono text-[#9DD3B2] mt-0.5">
                    {readyExport.format.toUpperCase()} · {formatBytes(readyExport.fileSizeBytes)}
                  </div>
                </div>

                {/* Quick format switch to re-export as MP3 or WAV */}
                {audioReady && (
                  <div className="inline-flex p-0.5 rounded-lg bg-black/35 border border-white/[0.1] self-start sm:self-center">
                    {(['mp3', 'wav'] as ExportFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        disabled={exportState.status === 'rendering' || exportState.status === 'encoding'}
                        onClick={() => {
                          setQuickFormat(fmt);
                          if (readyExport.format !== fmt) {
                            void handleExport(fmt);
                          }
                        }}
                        className={`min-h-[32px] px-3 rounded-md text-xs font-bold uppercase cursor-pointer transition-colors ${
                          readyExport.format === fmt
                            ? 'bg-[#22C55E] text-[#052E16]'
                            : 'text-[#CBD5E1] hover:text-white'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <a
                  href={readyExport.url}
                  download={readyExport.fileName}
                  type={readyExport.mimeType}
                  className="studio-btn flex-1 min-h-[58px] px-6 rounded-xl font-extrabold text-base sm:text-lg bg-gradient-to-r from-[#22C55E] to-[#16A34A] hover:from-[#4ADE80] hover:to-[#22C55E] text-[#052E16] shadow-[0_12px_30px_-10px_rgba(34,197,94,0.8)] flex items-center justify-center gap-2.5 whitespace-nowrap"
                >
                  <Download className="w-5 h-5" />
                  <span>
                    {t.downloadCleanVoiceBtn} ({readyExport.format.toUpperCase()} · {formatBytes(readyExport.fileSizeBytes)})
                  </span>
                </a>
                <a
                  href={readyExport.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="studio-btn min-h-[54px] px-4 rounded-xl text-xs sm:text-sm font-semibold bg-white/[0.06] hover:bg-white/[0.12] text-[#E4E7EC] border border-white/[0.14] flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{t.openInNewTab}</span>
                </a>
              </div>
              <p className="text-[11px] text-[#9DD3B2]/85">{t.fallbackHint}</p>
            </div>
          )}

          {/* Transport Bar + Animated Sliding Before/After Switch */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={!audioReady}
                onClick={handleTogglePlay}
                className="studio-btn min-h-[50px] min-w-[132px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F5A524] to-[#FBBF24] hover:from-[#FBBF24] hover:to-[#FCD34D] text-[#090B10] shadow-[0_10px_24px_-10px_rgba(245,165,36,0.7)] font-semibold text-sm sm:text-base flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-5 h-5 fill-current" />
                    <span>{t.pause}</span>
                  </>
                ) : (
                  <>
                    <Play className="w-5 h-5 fill-current" />
                    <span>{t.play}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!audioReady}
                onClick={handleStop}
                aria-label={t.stop}
                className="studio-btn min-h-[50px] min-w-[50px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-[#E4E7EC] border border-white/[0.1] flex items-center justify-center gap-1.5 text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <Square className="w-4 h-4 fill-current" />
                <span className="hidden sm:inline">{t.stop}</span>
              </button>

              <button
                type="button"
                aria-pressed={loop}
                onClick={() => setLoop((v) => !v)}
                className={`studio-btn min-h-[50px] px-3.5 rounded-xl border flex items-center justify-center gap-1.5 text-sm font-medium cursor-pointer ${
                  loop
                    ? 'bg-[#261E11] text-[#F5A524] border-[#F5A524]/80 shadow-[0_0_16px_-6px_rgba(245,165,36,0.7)]'
                    : 'bg-white/[0.05] text-[#D0D5DD] border-white/[0.1] hover:bg-white/[0.1]'
                }`}
              >
                <Repeat className="w-4 h-4" />
                <span>{t.loop}</span>
              </button>

              <LiveTimeReadout
                isPlaying={isPlaying}
                staticTime={staticTime}
                duration={fileMeta?.duration ?? 0}
                getCurrentTime={getCurrentTime}
                className="px-2 text-sm sm:text-base text-[#E4E7EC]"
              />
            </div>

            {/* Smooth sliding Before / After switch */}
            <div className="flex flex-col sm:items-end gap-1.5">
              <div
                className="relative grid grid-cols-2 p-1 rounded-xl bg-[#080A0F]/90 border border-white/[0.09] w-full sm:w-[292px]"
                role="group"
                aria-label={t.beforeAfterLabel}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg transition-all duration-200 ease-out ${
                    bypass
                      ? 'translate-x-0 bg-[#3B4657] shadow-[0_4px_12px_-4px_rgba(0,0,0,0.65)]'
                      : 'translate-x-full bg-gradient-to-r from-[#F5A524] to-[#FBBF24] shadow-[0_6px_18px_-4px_rgba(245,165,36,0.7)]'
                  }`}
                />
                <button
                  type="button"
                  aria-pressed={bypass}
                  onClick={() => setBypass(true)}
                  className={`relative z-10 min-h-[42px] px-3 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    bypass ? 'text-[#F8FAFC]' : 'text-[#98A2B3] hover:text-[#F2F4F7]'
                  }`}
                >
                  {t.originalLabel}
                </button>
                <button
                  type="button"
                  aria-pressed={!bypass}
                  onClick={() => setBypass(false)}
                  className={`relative z-10 min-h-[42px] px-3 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    !bypass ? 'text-[#090B10]' : 'text-[#98A2B3] hover:text-[#F2F4F7]'
                  }`}
                >
                  {t.processedLabel}
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-[11px] text-[#8592A6]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-[#CBD5E1]" title={t.loudnessMatchDesc}>
                  <input
                    type="checkbox"
                    checked={loudnessMatchAB}
                    onChange={(e) => setLoudnessMatchAB(e.target.checked)}
                    className="accent-[#F5A524] w-3.5 h-3.5 rounded cursor-pointer"
                  />
                  <span className="font-semibold">{t.loudnessMatchLabel}</span>
                </label>
                <span>
                  {bypass ? t.bypassHintOriginal : t.bypassHintProcessed}
                </span>
              </div>
            </div>
          </div>

          {/* 60fps Canvas Level Meter */}
          <LevelMeter
            isPlaying={isPlaying}
            getMeterData={getMeterData}
            title={t.meterTitle}
            peakLabel={t.meterPeak}
            lufsLabel={t.meterLufs}
            clipLabel={t.meterClip}
          />
        </section>

        {/* Collapsed Advanced Settings Accordion (ALL existing power features intact inside) */}
        <section id="advanced" className="scroll-mt-6 studio-card rounded-2xl overflow-hidden">
          <button
            type="button"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen((v) => !v)}
            className="w-full px-5 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-4 text-left hover:bg-white/[0.025] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/[0.1] flex items-center justify-center text-[#F5A524] shrink-0">
                <SlidersHorizontal className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-base font-display font-bold text-[#F2F4F7]">
                  {t.advancedSettingsTitle}
                </div>
                <p className="text-xs text-[#98A2B3] truncate">
                  {t.advancedSettingsDesc}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 text-xs font-semibold text-[#F5A524]">
              <span className="hidden sm:inline">
                {advancedOpen ? t.advancedHideLabel : t.advancedShowLabel}
              </span>
              <ChevronDown
                className={`w-5 h-5 transition-transform duration-200 ${advancedOpen ? 'rotate-180' : ''}`}
              />
            </div>
          </button>

          {advancedOpen && (
            <div className="px-4 sm:px-6 pb-6 pt-2 border-t border-white/[0.07] flex flex-col gap-6">
              {/* Engine Mode Selector (Auto / Neural only / Studio only) */}
              <div className="rounded-xl bg-[#0B0E14]/85 border border-white/[0.08] p-4 flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-[#F5A524]" />
                  <h3 className="text-sm font-display font-bold text-[#F2F4F7]">
                    {t.engineModeTitle}
                  </h3>
                </div>
                <p className="text-xs text-[#98A2B3] leading-relaxed">
                  {t.engineModeDesc}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'auto', label: t.engineModeAuto },
                      { id: 'neural', label: t.engineModeNeural },
                      { id: 'studio', label: t.engineModeStudio },
                    ] as Array<{ id: CleanEngineMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={settings.cleanEngineMode === opt.id}
                      onClick={() => handleSettingChange('cleanEngineMode', opt.id)}
                      className={`studio-btn min-h-[44px] px-3 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                        settings.cleanEngineMode === opt.id
                          ? 'bg-[#261E11] text-[#FCD34D] border-[#F5A524]/70'
                          : 'bg-white/[0.04] text-[#CBD5E1] border-white/[0.08] hover:bg-white/[0.08]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Standalone 3-pass Studio Clean DSP Panel */}
              <div className="rounded-xl bg-gradient-to-br from-[#231B10]/85 via-[#131720]/90 to-[#0D1017]/95 border border-[#F5A524]/35 p-4 flex flex-col gap-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-display font-bold text-[#F2F4F7]">
                        {t.studioCleanBtn}
                      </span>
                      {studioCleanActive && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4ADE80]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {t.studioCleanActive}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#CBD5E1]/85 mt-0.5 leading-relaxed">
                      {t.studioCleanDesc}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={!audioReady || studioCleanBusy}
                      onClick={() => void handleRunStudioClean()}
                      className="studio-btn min-h-[46px] px-5 rounded-xl font-bold text-sm bg-gradient-to-r from-[#F5A524] to-[#FCD34D] hover:from-[#FBBF24] hover:to-[#FDE68A] text-[#090B10] flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                    >
                      {studioCleanBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Sparkles className="w-4 h-4" />
                      )}
                      <span>{t.studioCleanBtn}</span>
                    </button>
                    {studioCleanActive && !studioCleanBusy && (
                      <button
                        type="button"
                        onClick={handleRevertStudioClean}
                        className="studio-btn min-h-[46px] px-4 rounded-xl text-xs font-semibold bg-white/[0.06] hover:bg-white/[0.11] text-[#E4E7EC] border border-white/[0.12] cursor-pointer whitespace-nowrap"
                      >
                        {t.studioCleanRevert}
                      </button>
                    )}
                  </div>
                </div>

                {studioCleanBusy && (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#FDE68A] font-medium">
                        {t.studioCleanProgressTitle}: {studioCleanStage}
                      </span>
                      <span className="font-mono tabular-nums text-[#F5A524] font-semibold">
                        {studioCleanProgress}%
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#1C222D] overflow-hidden">
                      <div
                        className="progress-shimmer h-full bg-gradient-to-r from-[#D97706] via-[#F5A524] to-[#FCD34D] transition-transform duration-150 origin-left"
                        style={{ width: '100%', transform: `scaleX(${Math.max(0.05, studioCleanProgress / 100)})` }}
                      />
                    </div>
                  </div>
                )}

                {studioCleanError && (
                  <div className="text-xs text-[#FCA5A5]">{studioCleanError}</div>
                )}

                <p className="text-[11px] text-[#98A2B3]">{t.studioCleanHonestNote}</p>
              </div>

              {/* Raw Measured Noise-Floor Stats */}
              {noiseStats && (
                <div className="rounded-xl bg-[#090C12]/90 border border-white/[0.08] p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#E4E7EC] flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-[#4ADE80]" />
                      <span>{t.noiseStatsTitle}</span>
                    </span>
                    <span className="text-xs font-mono tabular-nums font-bold text-[#4ADE80]">
                      {t.noiseReducedLabel} {noiseStats.reductionDb.toFixed(1)} dB
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="rounded-lg bg-white/[0.03] border border-white/[0.06] px-3 py-2">
                      <div className="text-[11px] text-[#8592A6]">{t.noiseBeforeLabel}</div>
                      <div className="font-mono tabular-nums font-semibold text-[#E2E8F0] mt-0.5">
                        {noiseStats.beforeFloorDb.toFixed(1)} dBFS
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#0F2118]/70 border border-[#2F7A53]/50 px-3 py-2">
                      <div className="text-[11px] text-[#9DD3B2]">{t.reportNoiseFloorLabel}</div>
                      <div className="font-mono tabular-nums font-semibold text-[#4ADE80] mt-0.5">
                        {noiseStats.afterFloorMatchedDb.toFixed(1)} dBFS
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-[#7C8AA0] mt-0.5">
                        {t.reportRawFloorLabel}: {noiseStats.afterFloorDb.toFixed(1)} dBFS
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] border border-white/[0.06] px-3 py-2">
                      <div className="text-[11px] text-[#8592A6]">{t.lufsBeforeLabel}</div>
                      <div className="font-mono tabular-nums font-semibold text-[#E2E8F0] mt-0.5">
                        {noiseStats.beforeLufs.toFixed(1)} LUFS
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#261E11]/60 border border-[#F5A524]/35 px-3 py-2">
                      <div className="text-[11px] text-[#FCD34D]">{t.lufsAfterLabel}</div>
                      <div className="font-mono tabular-nums font-semibold text-[#F5A524] mt-0.5">
                        {noiseStats.afterLufs.toFixed(1)} LUFS
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* One-Tap Presets */}
              <PresetGrid
                activePreset={activePreset}
                t={t}
                onSelectPreset={handleSelectPreset}
              />

              {/* Studio Processing Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-5 flex flex-col gap-6">
                  <CleanControls
                    noiseClean={settings.noiseClean}
                    lowCutHz={settings.lowCutHz}
                    deEsser={settings.deEsser}
                    compressor={settings.compressor}
                    outputGainDb={settings.outputGainDb}
                    t={t}
                    onChange={handleSettingChange}
                  />
                </div>

                <div className="lg:col-span-7 flex flex-col gap-6">
                  <EqCard
                    eqBands={settings.eqBands}
                    eqPreset={settings.eqPreset}
                    t={t}
                    onSelectEqPreset={handleSelectEqPreset}
                    onBandChange={handleEqBandChange}
                  />

                  <SpaceCard
                    reverbMode={settings.reverbMode}
                    reverbMix={settings.reverbMix}
                    reverbDecay={settings.reverbDecay}
                    delayEnabled={settings.delayEnabled}
                    delayTime={settings.delayTime}
                    delayFeedback={settings.delayFeedback}
                    delayMix={settings.delayMix}
                    t={t}
                    onChange={handleSettingChange}
                  />
                </div>
              </div>

              {/* Full Offline Export Card (5 Loudness Profiles + Video Export) */}
              <ExportCard
                loudnessProfile={settings.loudnessProfile}
                hasAudio={audioReady}
                exportState={exportState}
                readyExport={readyExport}
                isVideo={Boolean(fileMeta?.isVideo)}
                detectedVideoFormat={detectedVideoFormat}
                videoExportState={videoExportState}
                readyVideoExport={readyVideoExport}
                t={t}
                onChangeLoudnessProfile={handleChangeLoudnessProfile}
                onExport={handleExport}
                onExportVideo={() => void handleExportVideo()}
                onCancelVideoExport={handleCancelVideoExport}
              />

              {/* More Tools Hub */}
              <MoreToolsSection
                activeTab={moreToolTab}
                onTabChange={setMoreToolTab}
                settings={settings}
                duration={fileMeta?.duration ?? 0}
                hasAudio={audioReady}
                silenceRegions={silenceRegions}
                bgMusicMeta={bgMusicMeta}
                bgMusicError={bgMusicError}
                customPresets={customPresets}
                batchItems={batchItems}
                batchProcessing={batchProcessing}
                batchFormat={batchFormat}
                transcriptCues={transcriptCues}
                fillerCount={fillerRegions.length}
                pwa={pwa}
                t={t}
                onChangeSetting={handleSettingChange}
                onLoadBgMusic={handleLoadBgMusic}
                onRemoveBgMusic={handleRemoveBgMusic}
                onSaveCustomPreset={handleSaveCustomPreset}
                onLoadCustomPreset={handleLoadCustomPreset}
                onDeleteCustomPreset={handleDeleteCustomPreset}
                onAddBatchFiles={handleAddBatchFiles}
                onClearBatch={handleClearBatch}
                onChangeBatchFormat={setBatchFormat}
                onStartBatch={handleStartBatch}
                onTranscriptChange={setTranscriptCues}
                onNotify={showNotice}
              />
            </div>
          )}
        </section>

        {/* Bilingual Guide Section */}
        <GuideSection t={t} />
      </main>

      <footer className="border-t border-white/[0.06] py-6 pb-24 lg:pb-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6E7A8D]">
          <span>{t.footerLine}</span>
          <span>{t.privacyNote}</span>
        </div>
      </footer>

      {/* Frosted glass sticky mobile bottom player bar */}
      <MobilePlayerBar
        hasAudio={audioReady}
        isPlaying={isPlaying}
        bypass={bypass}
        staticTime={staticTime}
        duration={fileMeta?.duration ?? 0}
        getCurrentTime={getCurrentTime}
        getMeterData={getMeterData}
        t={t}
        onTogglePlay={handleTogglePlay}
        onToggleBypass={handleToggleBypass}
      />

      {/* Accessible Record & Mic Check Modal */}
      <MicCheckRecorder
        open={micModalOpen}
        t={t}
        onClose={() => setMicModalOpen(false)}
        onUseRecording={(file) => void handleLoadFile(file)}
      />
    </div>
  );
}

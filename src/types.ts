export type Language = 'roman' | 'en';

export type PresetId =
  | 'youtube'
  | 'reels'
  | 'podcast'
  | 'fan'
  | 'lecture'
  | 'voicenote'
  | 'naat'
  | 'custom';

export type EqPresetId =
  | 'flat'
  | 'clarity'
  | 'warm'
  | 'bright'
  | 'bassCut'
  | 'telephone'
  | 'custom';

export type ReverbMode = 'off' | 'room' | 'hall' | 'naat';

export type LoudnessTarget = -14 | -16 | -18;

export type LoudnessProfile = 'youtube' | 'spotify' | 'audible' | 'podcast' | 'off';

export interface LoudnessSpec {
  id: LoudnessProfile;
  targetLufs: number | null;
  ceilingDb: number;
  label: string;
  specText: string;
}

export interface AudioSettings {
  noiseClean: number; // 0 to 100
  lowCutHz: number; // 20 to 250 Hz
  deEsser: number; // 0 to 100
  compressor: number; // 0 to 100
  outputGainDb: number; // -12 to +12 dB
  eqBands: number[]; // 10 bands, -12 to +12 dB
  eqPreset: EqPresetId;
  reverbMode: ReverbMode;
  reverbMix: number; // 0 to 100
  reverbDecay: number; // 0.3 to 4.5 s
  delayEnabled: boolean;
  delayTime: number; // 0.05 to 0.75 s
  delayFeedback: number; // 0 to 80 %
  delayMix: number; // 0 to 100 %
  loudnessTarget: LoudnessTarget;
  loudnessProfile: LoudnessProfile;

  // Silence + Trim
  silenceRemove: boolean;
  silenceSensitivity: number; // 0 to 100
  trimStart: number; // seconds
  trimEnd: number; // seconds (0 means full file duration)

  // Extra Clean
  deReverb: number; // 0 to 100
  humRemoval50: boolean;
  plosiveReduce: number; // 0 to 100
  mouthClickRepair: boolean;
  removeFillerWords: boolean;

  // Background Music
  bgMusicVolume: number; // 0 to 100
  bgDucking: boolean;
  bgDuckAmount: number; // 0 to 100

  // Speed & Pitch
  speed: number; // 0.8 to 1.5
  pitchSemitones: number; // -6 to +6
}

export interface CustomPreset {
  id: string;
  name: string;
  settings: AudioSettings;
  createdAt: number;
}

export interface SilenceRegion {
  start: number; // seconds
  end: number; // seconds
}

export interface FillerWordRegion {
  word: string;
  startSec: number;
  endSec: number;
}

export interface TranscriptCue {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

export interface NoiseStats {
  beforeFloorDb: number;
  afterFloorDb: number;
  reductionDb: number;
  beforeLufs: number;
  afterLufs: number;
}

export interface BgMusicMeta {
  name: string;
  duration: number;
  sizeBytes?: number;
}

export interface AudioFileMeta {
  name: string;
  duration: number;
  sampleRate: number;
  channels: number;
  sizeBytes?: number;
  isSample?: boolean;
  isVideo?: boolean;
  videoMime?: string;
}

export interface MeterData {
  rmsDb: number; // -60 to 0
  peakDb: number; // -60 to 0
  lufsApprox: number; // -60 to 0
  clipping: boolean;
}

export type ExportFormat = 'wav' | 'mp3';

export interface ReadyExport {
  format: ExportFormat;
  mimeType: 'audio/wav' | 'audio/mpeg';
  blob: Blob;
  url: string;
  fileName: string;
  fileSizeBytes: number;
  beforeLufs?: number;
  afterLufs?: number;
}

export interface ReadyVideoExport {
  extension: 'mp4' | 'webm';
  codecLabel: string;
  mimeType: string;
  blob: Blob;
  url: string;
  fileName: string;
  fileSizeBytes: number;
}

export interface ExportState {
  status: 'idle' | 'rendering' | 'encoding' | 'done' | 'error';
  format: ExportFormat | null;
  progress: number; // 0 to 100
  fileSizeBytes: number | null;
  fileName: string | null;
  errorMessage: string | null;
}

export interface BatchItem {
  id: string;
  file: File;
  name: string;
  sizeBytes: number;
  status: 'queued' | 'processing' | 'done' | 'error';
  progress: number;
  downloadUrl?: string;
  outName?: string;
  outSizeBytes?: number;
  mimeType?: 'audio/wav' | 'audio/mpeg';
  errorMessage?: string;
}

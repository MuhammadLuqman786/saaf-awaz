import { DEFAULT_SETTINGS } from '../presets';
import type {
  AudioSettings,
  CleanEngineMode,
  CustomPreset,
  EqPresetId,
  ExportFormat,
  Language,
  LoudnessProfile,
  LoudnessTarget,
  MagicReport,
  PresetId,
  ReverbMode,
  VoiceDiagnosis,
} from '../types';

const DB_NAME = 'saaf_awaz_db';
const DB_VERSION = 1;
const STORE_NAME = 'files';
const KEY_SOURCE_AUDIO = 'sourceAudio';
const KEY_LAST_EXPORT = 'lastExport';
const KEY_BG_MUSIC = 'bgMusic';
const KEY_DIAGNOSIS = 'voiceDiagnosis';
const KEY_MAGIC_REPORT = 'magicReport';
const KEY_CLEANED_AUDIO = 'cleanedAudio';
const PREFS_KEY = 'saaf_awaz_prefs_v1';
const CUSTOM_PRESETS_KEY = 'saaf_awaz_custom_presets_v1';
const HASH_PREFIX = '#saaf=';

export interface StoredSourceAudio {
  blob: Blob;
  name: string;
  type: string;
  sizeBytes: number;
  isSample?: boolean;
  savedAt: number;
  peaks?: number[];
  duration?: number;
  sampleRate?: number;
  channels?: number;
  isVideo?: boolean;
  videoMime?: string;
}

export interface StoredBgMusic {
  blob: Blob;
  name: string;
  type: string;
  sizeBytes: number;
  duration?: number;
  savedAt: number;
}

export interface StoredExportAudio {
  blob: Blob;
  format: ExportFormat;
  mimeType: 'audio/wav' | 'audio/mpeg';
  fileName: string;
  fileSizeBytes: number;
  beforeLufs?: number;
  afterLufs?: number;
  savedAt: number;
}

export interface StoredPreferences {
  lang: Language;
  settings: AudioSettings;
  activePreset: PresetId;
  bypass: boolean;
  loop: boolean;
  loudnessMatchAB: boolean;
}

export interface StoredCleanedAudio {
  blob: Blob;
  savedAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    req.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
}

async function idbSet<T>(key: string, value: T): Promise<boolean> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    return await new Promise<boolean>((resolve) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
  } catch {
    return false;
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

async function idbGet<T>(key: string): Promise<T | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    return await new Promise<T | null>((resolve) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

async function idbDelete(key: string): Promise<boolean> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    return await new Promise<boolean>((resolve) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
  } catch {
    return false;
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

export async function saveSourceAudio(record: StoredSourceAudio): Promise<boolean> {
  return idbSet<StoredSourceAudio>(KEY_SOURCE_AUDIO, record);
}

export async function loadSourceAudio(): Promise<StoredSourceAudio | null> {
  const data = await idbGet<StoredSourceAudio>(KEY_SOURCE_AUDIO);
  if (!data || !(data.blob instanceof Blob) || typeof data.name !== 'string') {
    return null;
  }
  return data;
}

export async function clearSourceAudio(): Promise<boolean> {
  return idbDelete(KEY_SOURCE_AUDIO);
}

export async function saveBgMusic(record: StoredBgMusic): Promise<boolean> {
  return idbSet<StoredBgMusic>(KEY_BG_MUSIC, record);
}

export async function loadBgMusic(): Promise<StoredBgMusic | null> {
  const data = await idbGet<StoredBgMusic>(KEY_BG_MUSIC);
  if (!data || !(data.blob instanceof Blob) || typeof data.name !== 'string') {
    return null;
  }
  return data;
}

export async function clearBgMusic(): Promise<boolean> {
  return idbDelete(KEY_BG_MUSIC);
}

export async function saveLastExport(record: StoredExportAudio): Promise<boolean> {
  return idbSet<StoredExportAudio>(KEY_LAST_EXPORT, record);
}

export async function loadLastExport(): Promise<StoredExportAudio | null> {
  const data = await idbGet<StoredExportAudio>(KEY_LAST_EXPORT);
  if (!data || !(data.blob instanceof Blob) || typeof data.fileName !== 'string') {
    return null;
  }
  return data;
}

export async function clearLastExport(): Promise<boolean> {
  return idbDelete(KEY_LAST_EXPORT);
}

export async function saveDiagnosis(diag: VoiceDiagnosis): Promise<boolean> {
  return idbSet<VoiceDiagnosis>(KEY_DIAGNOSIS, diag);
}

export async function loadDiagnosis(): Promise<VoiceDiagnosis | null> {
  const data = await idbGet<VoiceDiagnosis>(KEY_DIAGNOSIS);
  if (!data || typeof data.score !== 'number') return null;
  return data;
}

export async function clearDiagnosis(): Promise<boolean> {
  return idbDelete(KEY_DIAGNOSIS);
}

export async function saveMagicReport(report: MagicReport): Promise<boolean> {
  return idbSet<MagicReport>(KEY_MAGIC_REPORT, report);
}

export async function loadMagicReport(): Promise<MagicReport | null> {
  const data = await idbGet<MagicReport>(KEY_MAGIC_REPORT);
  if (!data || typeof data.beforeScore !== 'number' || typeof data.afterScore !== 'number') return null;
  return data;
}

export async function clearMagicReport(): Promise<boolean> {
  return idbDelete(KEY_MAGIC_REPORT);
}

export async function saveCleanedAudio(blob: Blob): Promise<boolean> {
  return idbSet<StoredCleanedAudio>(KEY_CLEANED_AUDIO, { blob, savedAt: Date.now() });
}

export async function loadCleanedAudio(): Promise<StoredCleanedAudio | null> {
  const data = await idbGet<StoredCleanedAudio>(KEY_CLEANED_AUDIO);
  if (!data || !(data.blob instanceof Blob)) return null;
  return data;
}

export async function clearCleanedAudio(): Promise<boolean> {
  return idbDelete(KEY_CLEANED_AUDIO);
}

const VALID_PRESETS: PresetId[] = [
  'youtube',
  'reels',
  'podcast',
  'fan',
  'lecture',
  'voicenote',
  'naat',
  'custom',
];
const VALID_EQ_PRESETS: EqPresetId[] = ['flat', 'clarity', 'warm', 'bright', 'bassCut', 'telephone', 'custom'];
const VALID_REVERB_MODES: ReverbMode[] = ['off', 'room', 'hall', 'naat'];

function clampNum(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

export function sanitizeSettings(raw: unknown): AudioSettings {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<AudioSettings>;
  const rawBands = Array.isArray(s.eqBands) && s.eqBands.length === 10
    ? s.eqBands.map((b) => clampNum(b, 0, -12, 12))
    : [...DEFAULT_SETTINGS.eqBands];

  const loudnessTarget: LoudnessTarget =
    s.loudnessTarget === -18 ? -18 : s.loudnessTarget === -16 ? -16 : -14;
  const validProfiles: LoudnessProfile[] = ['youtube', 'spotify', 'audible', 'podcast', 'off'];
  const loudnessProfile: LoudnessProfile = validProfiles.includes(s.loudnessProfile as LoudnessProfile)
    ? (s.loudnessProfile as LoudnessProfile)
    : loudnessTarget === -18
    ? 'audible'
    : loudnessTarget === -16
    ? 'podcast'
    : 'youtube';
  const reverbMode: ReverbMode = VALID_REVERB_MODES.includes(s.reverbMode as ReverbMode)
    ? (s.reverbMode as ReverbMode)
    : DEFAULT_SETTINGS.reverbMode;
  const eqPreset: EqPresetId = VALID_EQ_PRESETS.includes(s.eqPreset as EqPresetId)
    ? (s.eqPreset as EqPresetId)
    : DEFAULT_SETTINGS.eqPreset;

  return {
    noiseClean: clampNum(s.noiseClean, DEFAULT_SETTINGS.noiseClean, 0, 100),
    lowCutHz: clampNum(s.lowCutHz, DEFAULT_SETTINGS.lowCutHz, 20, 250),
    deEsser: clampNum(s.deEsser, DEFAULT_SETTINGS.deEsser, 0, 100),
    compressor: clampNum(s.compressor, DEFAULT_SETTINGS.compressor, 0, 100),
    outputGainDb: clampNum(s.outputGainDb, DEFAULT_SETTINGS.outputGainDb, -12, 12),
    eqBands: rawBands,
    eqPreset,
    reverbMode,
    reverbMix: clampNum(s.reverbMix, DEFAULT_SETTINGS.reverbMix, 0, 100),
    reverbDecay: clampNum(s.reverbDecay, DEFAULT_SETTINGS.reverbDecay, 0.3, 4.5),
    delayEnabled: typeof s.delayEnabled === 'boolean' ? s.delayEnabled : DEFAULT_SETTINGS.delayEnabled,
    delayTime: clampNum(s.delayTime, DEFAULT_SETTINGS.delayTime, 0.05, 0.75),
    delayFeedback: clampNum(s.delayFeedback, DEFAULT_SETTINGS.delayFeedback, 0, 80),
    delayMix: clampNum(s.delayMix, DEFAULT_SETTINGS.delayMix, 0, 100),
    loudnessTarget,
    loudnessProfile,
    silenceRemove: typeof s.silenceRemove === 'boolean' ? s.silenceRemove : DEFAULT_SETTINGS.silenceRemove,
    silenceSensitivity: clampNum(s.silenceSensitivity, DEFAULT_SETTINGS.silenceSensitivity, 0, 100),
    trimStart: clampNum(s.trimStart, DEFAULT_SETTINGS.trimStart, 0, 36000),
    trimEnd: clampNum(s.trimEnd, DEFAULT_SETTINGS.trimEnd, 0, 36000),
    deReverb: clampNum(s.deReverb, DEFAULT_SETTINGS.deReverb, 0, 100),
    humRemoval50: typeof s.humRemoval50 === 'boolean' ? s.humRemoval50 : DEFAULT_SETTINGS.humRemoval50,
    plosiveReduce: clampNum(s.plosiveReduce, DEFAULT_SETTINGS.plosiveReduce, 0, 100),
    mouthClickRepair: typeof s.mouthClickRepair === 'boolean' ? s.mouthClickRepair : DEFAULT_SETTINGS.mouthClickRepair,
    removeFillerWords: typeof s.removeFillerWords === 'boolean' ? s.removeFillerWords : DEFAULT_SETTINGS.removeFillerWords,
    bgMusicVolume: clampNum(s.bgMusicVolume, DEFAULT_SETTINGS.bgMusicVolume, 0, 100),
    bgDucking: typeof s.bgDucking === 'boolean' ? s.bgDucking : DEFAULT_SETTINGS.bgDucking,
    bgDuckAmount: clampNum(s.bgDuckAmount, DEFAULT_SETTINGS.bgDuckAmount, 0, 100),
    speed: clampNum(s.speed, DEFAULT_SETTINGS.speed, 0.8, 1.5),
    pitchSemitones: clampNum(s.pitchSemitones, DEFAULT_SETTINGS.pitchSemitones, -6, 6),
    cleanEngineMode: (['auto', 'neural', 'studio'].includes(s.cleanEngineMode as string)
      ? s.cleanEngineMode
      : 'auto') as CleanEngineMode,
  };
}

export function loadPreferences(): StoredPreferences {
  const defaults: StoredPreferences = {
    lang: 'en',
    settings: {
      ...DEFAULT_SETTINGS,
      eqBands: [...DEFAULT_SETTINGS.eqBands],
    },
    activePreset: 'custom',
    bypass: false,
    loop: false,
    loudnessMatchAB: true,
  };

  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<StoredPreferences>;
    if (!parsed || typeof parsed !== 'object') return defaults;

    const activePreset: PresetId = VALID_PRESETS.includes(parsed.activePreset as PresetId)
      ? (parsed.activePreset as PresetId)
      : 'custom';

    return {
      lang: parsed.lang === 'roman' ? 'roman' : 'en',
      activePreset,
      bypass: Boolean(parsed.bypass),
      loop: Boolean(parsed.loop),
      loudnessMatchAB: typeof parsed.loudnessMatchAB === 'boolean' ? parsed.loudnessMatchAB : true,
      settings: sanitizeSettings(parsed.settings),
    };
  } catch {
    return defaults;
  }
}

export function savePreferences(prefs: StoredPreferences): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

export function loadCustomPresets(): CustomPreset[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
      .map((item) => ({
        id: item.id as string,
        name: (item.name as string).slice(0, 60),
        settings: sanitizeSettings(item.settings),
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      }));
  } catch {
    return [];
  }
}

export function saveCustomPresets(presets: CustomPreset[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(presets));
    return true;
  } catch {
    return false;
  }
}

/**
 * Encodes audio settings into a compact URL-safe hash link for sharing presets without any backend.
 * Trim points are omitted so a shared preset works cleanly on any audio file.
 */
export function buildShareSettingsUrl(settings: AudioSettings): string {
  const shareable: Partial<AudioSettings> = {
    ...settings,
    trimStart: 0,
    trimEnd: 0,
  };
  const json = JSON.stringify(shareable);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const base = `${window.location.origin}${window.location.pathname}${window.location.search}`;
  return `${base}${HASH_PREFIX}${b64}`;
}

export function readSettingsFromUrlHash(): AudioSettings | null {
  try {
    const hash = window.location.hash;
    if (!hash || !hash.startsWith(HASH_PREFIX)) return null;
    const rawB64 = hash.slice(HASH_PREFIX.length);
    if (!rawB64) return null;
    const padded = rawB64.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object') return null;
    return sanitizeSettings(parsed);
  } catch {
    return null;
  }
}

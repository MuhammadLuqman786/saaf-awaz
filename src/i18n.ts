import type { EqPresetId, Language, LoudnessProfile, PresetId, ReverbMode } from './types';

export interface Translations {
  brand: string;
  brandSubtitle: string;
  tagline: string;
  trustPoints: string[];
  privacyNote: string;
  navPresets: string;
  navClean: string;
  navEq: string;
  navSpace: string;
  navExport: string;
  navMore: string;
  navGuide: string;
  langRoman: string;
  langEnglish: string;

  // Upload & sample
  openAudio: string;
  changeAudio: string;
  dropHint: string;
  formatsSupported: string;
  sampleVoiceBtn: string;
  sampleVoiceLoaded: string;
  durationLabel: string;
  sampleRateLabel: string;
  channelsLabel: string;
  mono: string;
  stereo: string;
  decodingError: string;
  restoredFileNote: string;
  restoringFile: string;
  backgroundDecoding: string;
  removeFileBtn: string;
  storageWarning: string;
  noFileTitle: string;
  noFileBody: string;

  // Transport & player
  play: string;
  pause: string;
  stop: string;
  loop: string;
  reset: string;
  resetConfirm: string;
  beforeAfterLabel: string;
  originalLabel: string;
  processedLabel: string;
  shortBefore: string;
  shortAfter: string;
  bypassHintOriginal: string;
  bypassHintProcessed: string;
  seekHint: string;
  meterTitle: string;
  meterPeak: string;
  meterLufs: string;
  meterClip: string;

  // Studio Clean & real noise stats
  studioCleanBtn: string;
  studioCleanDesc: string;
  studioCleanActive: string;
  studioCleanRevert: string;
  studioCleanProgressTitle: string;
  studioCleanHonestNote: string;
  studioCleanError: string;
  noiseStatsTitle: string;
  noiseBeforeLabel: string;
  noiseAfterLabel: string;
  noiseReducedLabel: string;
  lufsBeforeLabel: string;
  lufsAfterLabel: string;
  waveformSingle: string;
  waveformSideBySide: string;
  originalWaveLabel: string;
  cleanedWaveLabel: string;

  // Video support
  videoPreviewLabel: string;
  videoAudioOnlyNote: string;
  exportVideoTitle: string;
  exportVideoBtn: string;
  exportVideoCancelBtn: string;
  exportVideoRealtimeNote: string;
  exportVideoReady: string;
  exportVideoUnsupported: string;
  exportVideoError: string;
  exportVideoRendering: string;
  detectedFormatLabel: string;

  // Presets
  presetsTitle: string;
  presetsSubtitle: string;
  presets: Record<Exclude<PresetId, 'custom'>, { title: string; desc: string }>;
  customActive: string;

  // Clean controls
  cleanTitle: string;
  cleanSubtitle: string;
  noiseCleanLabel: string;
  noiseCleanDesc: string;
  lowCutLabel: string;
  lowCutDesc: string;
  deEsserLabel: string;
  deEsserDesc: string;
  compressorLabel: string;
  compressorDesc: string;
  outputGainLabel: string;
  outputGainDesc: string;

  // EQ
  eqTitle: string;
  eqSubtitle: string;
  eqPresets: Record<Exclude<EqPresetId, 'custom'>, string>;
  eqFlatReset: string;

  // Reverb & Delay
  spaceTitle: string;
  spaceSubtitle: string;
  reverbLabel: string;
  reverbModes: Record<ReverbMode, string>;
  reverbMixLabel: string;
  reverbDecayLabel: string;
  delayLabel: string;
  delayOn: string;
  delayOff: string;
  delayTimeLabel: string;
  delayFeedbackLabel: string;
  delayMixLabel: string;

  // Export
  exportTitle: string;
  exportSubtitle: string;
  loudnessTargetLabel: string;
  lufs14Title: string;
  lufs14Desc: string;
  lufs16Title: string;
  lufs16Desc: string;
  loudnessProfiles: Record<LoudnessProfile, { label: string; desc: string }>;
  selectedLabel: string;
  limiterNote: string;
  exportWavBtn: string;
  exportMp3Btn: string;
  exportNeedAudio: string;
  statusRendering: string;
  statusEncodingMp3: string;
  statusDone: string;
  stageRender: string;
  stageEncode: string;
  stageReady: string;
  downloadFileBtn: string;
  openInNewTab: string;
  fallbackHint: string;
  retryExport: string;
  wavErrorFallback: string;
  mp3ErrorFallback: string;
  fileSizeLabel: string;
  footerLine: string;

  // Status
  offlineBanner: string;
  hashPresetLoaded: string;

  // More Tools hub
  moreToolsTitle: string;
  moreToolsSubtitle: string;
  tabSilence: string;
  tabClean: string;
  tabMusic: string;
  tabSpeedPitch: string;
  tabBatch: string;
  tabPresets: string;
  tabCaptions: string;
  tabPwa: string;

  // 1. Silence + Trim
  silenceToggleLabel: string;
  silenceToggleDesc: string;
  silenceSensLabel: string;
  silenceSensDesc: string;
  trimTitle: string;
  trimStartLabel: string;
  trimEndLabel: string;
  resetTrimBtn: string;
  originalDurShort: string;
  removedSilenceLabel: string;
  resultingDurLabel: string;
  regionsFoundLabel: string;
  silenceExportNote: string;
  needFileForTrim: string;

  // 2. Extra Clean
  deReverbLabel: string;
  deReverbDesc: string;
  hum50Label: string;
  hum50Desc: string;
  humOn: string;
  humOff: string;
  plosiveLabel: string;
  plosiveDesc: string;
  mouthClickLabel: string;
  mouthClickDesc: string;
  fillerWordsLabel: string;
  fillerWordsDesc: string;
  fillerDisabledHint: string;
  fillerFoundCount: string;

  // 3. Background Music
  bgMusicTitle: string;
  bgMusicDesc: string;
  addMusicBtn: string;
  changeMusicBtn: string;
  removeMusicBtn: string;
  noMusicLoaded: string;
  bgMusicVolumeLabel: string;
  bgDuckingLabel: string;
  bgDuckingDesc: string;
  bgDuckAmountLabel: string;
  bgMusicError: string;
  bgMusicLoopNote: string;

  // 4. Speed & 5. Pitch
  speedLabel: string;
  speedDesc: string;
  pitchLabel: string;
  pitchDesc: string;
  semitonesUnit: string;
  resetSpeedPitchBtn: string;
  speedPitchHonestNote: string;

  // 6. Batch
  batchTitle: string;
  batchDesc: string;
  batchSelectBtn: string;
  batchClearBtn: string;
  batchFormatLabel: string;
  batchProcessBtn: string;
  batchProcessingBtn: string;
  batchEmpty: string;
  batchStatusQueued: string;
  batchStatusProcessing: string;
  batchStatusDone: string;
  batchStatusError: string;
  batchErrorDecode: string;
  batchNote: string;

  // 7. Custom Presets & Share
  customPresetsTitle: string;
  customPresetsDesc: string;
  presetNamePlaceholder: string;
  savePresetBtn: string;
  loadPresetBtn: string;
  deletePresetBtn: string;
  noSavedPresets: string;
  presetSavedMsg: string;
  presetLoadedMsg: string;
  shareSettingsBtn: string;
  shareCopiedMsg: string;
  shareFallbackLabel: string;

  // 8. Captions / Transcript
  captionsTitle: string;
  captionsMicWarning: string;
  captionsLangLabel: string;
  captionsUrdu: string;
  captionsEnglish: string;
  captionsStartBtn: string;
  captionsStopBtn: string;
  captionsClearBtn: string;
  captionsDownloadSrt: string;
  captionsDownloadVtt: string;
  captionsEditHint: string;
  captionsCuePlaceholder: string;
  captionsListening: string;
  captionsEmpty: string;
  captionsPermError: string;
  captionsUnsupported: string;
  captionsUnsupportedDetail: string;

  // 9. PWA / Offline
  pwaTitle: string;
  pwaDesc: string;
  pwaInstallBtn: string;
  pwaInstalledTitle: string;
  pwaInstalledDesc: string;
  pwaIosTitle: string;
  pwaIosSteps: string;
  pwaUnavailableNote: string;
  pwaStatusOnline: string;
  pwaStatusOffline: string;

  // 10. SEO Guide & FAQ
  guideTitle: string;
  guideSubtitle: string;
  guideStepsTitle: string;
  guideSteps: Array<{ title: string; desc: string }>;
  guideArticles: Array<{ title: string; body: string }>;
  guideTipsTitle: string;
  guideTips: Array<{ title: string; desc: string }>;
  faqTitle: string;
  faqs: Array<{ q: string; a: string }>;

  // 11. Magic Clean Easy Flow
  magicCleanBtn: string;
  magicCleanSubtitle: string;
  magicCleanWorking: string;
  magicCleanCancel: string;
  magicCleanLoadingNeural: string;
  magicCleanStages: {
    loading_neural: string;
    neural_clean: string;
    studio_polish: string;
    fallback_studio: string;
    studio_clean: string;
    mastering: string;
    done: string;
  };
  magicCleanError: string;
  step1Label: string;
  step1Hint: string;
  step2Label: string;
  step2Hint: string;
  step3Label: string;
  step3Hint: string;
  recordBtn: string;
  recordShortBtn: string;
  uploadShortBtn: string;
  sampleShortBtn: string;
  loudnessMatchLabel: string;
  loudnessMatchDesc: string;
  downloadCleanVoiceBtn: string;
  advancedSettingsTitle: string;
  advancedSettingsDesc: string;
  advancedShowLabel: string;
  advancedHideLabel: string;

  // Engine mode selector
  engineModeTitle: string;
  engineModeDesc: string;
  engineModeAuto: string;
  engineModeNeural: string;
  engineModeStudio: string;
  engineNeuralPlusStudio: string;
  engineNeuralOnly: string;
  engineStudioOnly: string;

  // Diagnosis & Traffic Light
  diagTitle: string;
  diagAutoPickPrefix: string;
  diagSnrLabel: string;
  diagLoudnessLabel: string;
  diagPeakLabel: string;
  diagSummaries: {
    veryNoisy: string;
    needsPolish: string;
    soundsGood: string;
  };
  diagIssues: {
    heavyNoise: string;
    moderateNoise: string;
    humDetected: string;
    lowRumble: string;
    tooQuiet: string;
    clipping: string;
    harshness: string;
    cleanGood: string;
  };

  // Report Card
  reportTitle: string;
  reportCleanerWord: string;
  reportScoreLabel: string;
  reportNoiseFloorLabel: string;
  reportRawFloorLabel: string;
  reportWholeFileFloorLabel: string;
  reportPauseMetaLabel: string;
  reportVadSuffix: string;
  reportSelfCorrectedNote: string;
  reportLoudnessLabel: string;
  reportDurationLabel: string;
  reportPeakClipLabel: string;
  reportClipFixedYes: string;
  reportClipNone: string;
  reportClipReduced: string;
  reportFallbackNote: string;
  reportFormulaNote: string;

  // Mic Check Recorder
  micModalTitle: string;
  micModalSubtitle: string;
  micCloseBtn: string;
  micStartBtn: string;
  micPauseBtn: string;
  micResumeBtn: string;
  micStopBtn: string;
  micRerecordBtn: string;
  micUseRecordingBtn: string;
  micTryAgainBtn: string;
  micReadyTitle: string;
  micRecordingTag: string;
  micPausedTag: string;
  micCheckTag: string;
  micPausedNote: string;
  micTipIdle: string;
  micTipQuiet: string;
  micTipLoud: string;
  micTipNoise: string;
  micTipGood: string;
  micRawCaptureNote: string;
  micBrowserForcedPrefix: string;
  micDeniedTitle: string;
  micDeniedBody: string;
  micUnsupported: string;

  // Quick 3-step banner in Guide
  quickGuideBannerTitle: string;
  quickGuideBannerLine: string;
}

export const TRANSLATIONS: Record<Language, Translations> = {
  en: {
    brand: 'Saaf Awaz',
    brandSubtitle: 'Free Online Voice Cleaner & Audio Enhancer',
    tagline: 'Clean, Enhance & Master Your Voice — Free, In Your Browser',
    trustPoints: [
      'No sign-up',
      'Files never leave your device',
      'Works on phone & desktop',
    ],
    privacyNote: '100% private — your audio stays in your browser.',
    navPresets: 'Presets',
    navClean: 'Clean',
    navEq: 'EQ',
    navSpace: 'Reverb',
    navExport: 'Export',
    navMore: 'More Tools',
    navGuide: 'Guide',
    langEnglish: 'English',
    langRoman: 'Roman Urdu',

    openAudio: 'Open Audio / MP4 File',
    changeAudio: 'Choose Another File',
    dropHint: 'Or drag and drop an audio or video file here',
    formatsSupported: 'Supports MP3, WAV, FLAC, M4A, OGG & MP4/MOV/WebM video',
    sampleVoiceBtn: 'Try Sample Voice',
    sampleVoiceLoaded: 'Sample Voice Recording (With background fan noise)',
    durationLabel: 'Duration',
    sampleRateLabel: 'Sample Rate',
    channelsLabel: 'Channels',
    mono: 'Mono',
    stereo: 'Stereo',
    decodingError: 'Could not decode this audio or video file. Please try another MP3, WAV, FLAC, M4A, OGG, MP4, MOV, or WebM file.',
    restoredFileNote: 'Previous file restored',
    restoringFile: 'Restoring previous file...',
    backgroundDecoding: 'Preparing audio...',
    removeFileBtn: 'Remove File',
    storageWarning: 'Browser storage is full or unavailable — you may need to re-select your file after a reload.',
    noFileTitle: 'Load your recording or try the sample voice',
    noFileBody: 'Remove background noise, sculpt 10-band EQ, add studio space, and export MP3 or WAV locally — free ($0 USD), zero uploads.',

    play: 'Play',
    pause: 'Pause',
    stop: 'Stop',
    loop: 'Loop',
    reset: 'Reset',
    resetConfirm: 'All settings restored to defaults.',
    beforeAfterLabel: 'Before / After',
    originalLabel: 'Original (Before)',
    processedLabel: 'Clean (After)',
    shortBefore: 'Before',
    shortAfter: 'After',
    bypassHintOriginal: 'Listening to original unprocessed audio',
    bypassHintProcessed: 'Listening to live processed audio',
    seekHint: 'Click anywhere on the waveform to seek',
    meterTitle: 'Output Level',
    meterPeak: 'Peak',
    meterLufs: 'Approx LUFS',
    meterClip: 'Hot!',

    studioCleanBtn: 'Studio Clean',
    studioCleanDesc: '3-pass per-band STFT noise isolation, traffic/hum suppression, smooth VAD-gated expansion between words, de-reverb, and broadcast loudness restoration — 100% local.',
    studioCleanActive: 'Studio Clean active',
    studioCleanRevert: 'Revert to Original',
    studioCleanProgressTitle: 'Running Studio Clean',
    studioCleanHonestNote: 'Uses pure-JS multi-stage DSP (3-pass Wiener spectral gating + per-band over-subtraction + VAD-gated expansion + voice compression/loudness recovery). No cloud upload or external AI model.',
    studioCleanError: 'Studio Clean failed to process this file. Please try again.',
    noiseStatsTitle: 'Measured Noise Floor & Loudness',
    noiseBeforeLabel: 'Before floor',
    noiseAfterLabel: 'After floor',
    noiseReducedLabel: 'Noise reduced by',
    lufsBeforeLabel: 'Before LUFS',
    lufsAfterLabel: 'After LUFS',
    waveformSingle: 'Single View',
    waveformSideBySide: 'Side by Side',
    originalWaveLabel: 'Original',
    cleanedWaveLabel: 'Cleaned',

    videoPreviewLabel: 'Synced Video Preview',
    videoAudioOnlyNote: 'Audio is cleaned live inside the preview. Export cleaned video below, or export audio only (WAV / MP3).',
    exportVideoTitle: 'Export Cleaned Video',
    exportVideoBtn: 'Export Cleaned Video',
    exportVideoCancelBtn: 'Cancel',
    exportVideoRealtimeNote: 'Real-time browser recording (1x playback speed) using Canvas + Web Audio + MediaRecorder — keep this tab visible while exporting.',
    exportVideoReady: 'Cleaned video ready! Tap the green button below to save it.',
    exportVideoUnsupported: 'This browser does not support MediaRecorder video export. You can still download the cleaned audio as WAV or MP3.',
    exportVideoError: 'Video export failed or was interrupted. Please retry or download cleaned audio (WAV / MP3).',
    exportVideoRendering: 'Recording cleaned video in real time...',
    detectedFormatLabel: 'Output container',

    presetsTitle: 'One-Tap Presets',
    presetsSubtitle: 'Pick a creator profile — every control updates instantly.',
    presets: {
      youtube: {
        title: 'YouTube Voice',
        desc: 'Clear, grounded, balanced narration',
      },
      reels: {
        title: 'Reels & TikTok',
        desc: 'Punchy presence for short-form video',
      },
      podcast: {
        title: 'Podcast',
        desc: 'Smooth, warm, easy-to-listen dialogue',
      },
      fan: {
        title: 'Fan / AC Noise Fix',
        desc: 'Strong rumble, hum, and fan hiss cleanup',
      },
      lecture: {
        title: 'Lecture',
        desc: 'Crisp classroom speech with echo reduction',
      },
      voicenote: {
        title: 'Voice Note',
        desc: 'Quick mobile mic cleanup and loudness boost',
      },
      naat: {
        title: 'Urdu / Naat',
        desc: 'Optional warm vocal with cathedral reverb',
      },
    },
    customActive: 'Custom',

    cleanTitle: 'Voice Cleaning',
    cleanSubtitle: 'Adjust any slider live during playback to dial in your sound.',
    noiseCleanLabel: 'Noise Clean',
    noiseCleanDesc: 'Gate and filter-based background noise reduction',
    lowCutLabel: 'Low-Cut Filter',
    lowCutDesc: 'Remove low rumble, AC hum, and mic bumps',
    deEsserLabel: 'De-Esser',
    deEsserDesc: 'Tame harsh "s" and "sh" sibilance',
    compressorLabel: 'Leveler / Compressor',
    compressorDesc: 'Keep quiet and loud phrases balanced',
    outputGainLabel: 'Output Gain',
    outputGainDesc: 'Adjust final playback level before export',

    eqTitle: '10-Band Graphic EQ',
    eqSubtitle: 'Pick an EQ curve or shape individual bands from 31Hz to 16kHz.',
    eqPresets: {
      flat: 'Flat',
      clarity: 'Voice Clarity',
      warm: 'Warm',
      bright: 'Bright',
      bassCut: 'Bass Cut',
      telephone: 'Telephone Fix',
    },
    eqFlatReset: 'Flatten EQ',

    spaceTitle: 'Reverb & Delay',
    spaceSubtitle: 'Add subtle room presence, concert hall depth, or cathedral space.',
    reverbLabel: 'Reverb Mode',
    reverbModes: {
      off: 'Off',
      room: 'Room',
      hall: 'Hall',
      naat: 'Cathedral',
    },
    reverbMixLabel: 'Reverb Mix',
    reverbDecayLabel: 'Decay Length',
    delayLabel: 'Delay / Echo',
    delayOn: 'On',
    delayOff: 'Off',
    delayTimeLabel: 'Delay Time',
    delayFeedbackLabel: 'Feedback',
    delayMixLabel: 'Delay Mix',

    exportTitle: 'Export & Download',
    exportSubtitle: 'Offline render with loudness normalization and -1 dB peak limiter.',
    loudnessTargetLabel: 'Loudness Target',
    lufs14Title: '-14 LUFS',
    lufs14Desc: 'YouTube, TikTok & Reels target',
    lufs16Title: '-16 LUFS',
    lufs16Desc: 'Podcast & long-form target',
    loudnessProfiles: {
      youtube: { label: 'YouTube', desc: '-14 LUFS · -1 dBTP' },
      spotify: { label: 'Spotify', desc: '-14 LUFS · -1 dBTP' },
      podcast: { label: 'Podcast', desc: '-16 LUFS · -1 dBTP' },
      audible: { label: 'Audible', desc: '-18 LUFS · -3 dBTP' },
      off: { label: 'Off', desc: 'Keep raw dynamics' },
    },
    selectedLabel: 'Selected',
    limiterNote: 'A 4x oversampled true-peak limiter is applied on export to match the selected ceiling (skipped when Off).',
    exportWavBtn: 'Export WAV',
    exportMp3Btn: 'Export MP3',
    exportNeedAudio: 'Load an audio file or try the sample voice first.',
    statusRendering: 'Rendering clean audio...',
    statusEncodingMp3: 'Encoding MP3...',
    statusDone: 'File ready! If it did not save automatically, tap the green download button below.',
    stageRender: 'Render',
    stageEncode: 'Encode',
    stageReady: 'Ready',
    downloadFileBtn: 'Download File',
    openInNewTab: 'Open in New Tab',
    fallbackHint: 'If this browser or preview blocks downloads, use "Open in New Tab" and save from there.',
    retryExport: 'Retry Export',
    wavErrorFallback: 'WAV export failed. Please retry or try another audio file.',
    mp3ErrorFallback: 'MP3 encoding failed in this browser. Please retry or export as WAV.',
    fileSizeLabel: 'File Size',
    footerLine: 'Saaf Awaz · Free online voice cleaner running 100% locally in your browser',

    offlineBanner: 'You are offline — Saaf Awaz keeps working locally inside your browser.',
    hashPresetLoaded: 'Settings loaded from shared link!',

    moreToolsTitle: 'More Tools',
    moreToolsSubtitle: 'Silence trim, de-reverb, hum removal, background music, speed/pitch, batch export, presets, and offline tools — 100% local.',
    tabSilence: 'Silence + Trim',
    tabClean: 'Extra Clean',
    tabMusic: 'BG Music',
    tabSpeedPitch: 'Speed + Pitch',
    tabBatch: 'Batch',
    tabPresets: 'Save / Share',
    tabCaptions: 'Captions',
    tabPwa: 'Offline App',

    silenceToggleLabel: 'Auto Silence Removal',
    silenceToggleDesc: 'Detect long silent pauses and shorten them automatically on export (highlighted on waveform).',
    silenceSensLabel: 'Sensitivity',
    silenceSensDesc: 'Higher sensitivity catches softer pauses',
    trimTitle: 'Manual Trim (Start / End)',
    trimStartLabel: 'Trim Start',
    trimEndLabel: 'Trim End',
    resetTrimBtn: 'Reset Trim',
    originalDurShort: 'Original',
    removedSilenceLabel: 'Silence Removed',
    resultingDurLabel: 'Final Export',
    regionsFoundLabel: 'Silent regions',
    silenceExportNote: 'Darkened edges are trimmed out and highlighted silence bands are shortened on export.',
    needFileForTrim: 'Load an audio file first to trim or detect silent regions.',

    deReverbLabel: 'De-Reverb (Room Echo)',
    deReverbDesc: 'Reduce room echo decay tails with downward expansion and a mid-boxiness EQ dip.',
    hum50Label: '50Hz / 60Hz Hum Removal',
    hum50Desc: 'Cut electrical and charger mains hum using narrow harmonic notch filters (50/100/150Hz).',
    humOn: 'On',
    humOff: 'Off',
    plosiveLabel: 'Plosive (P/B) Reduction',
    plosiveDesc: 'Soften harsh "P" and "B" mic air bursts with a tight low-shelf cut.',
    mouthClickLabel: 'Mouth-Click / Pop Repair',
    mouthClickDesc: 'Detect sharp saliva clicks and lip smacks and repair them with linear interpolation (applied on Studio Clean & export).',
    fillerWordsLabel: 'Remove filler words (um, uh)',
    fillerWordsDesc: 'Automatically cut timed "um", "uh", "erm", and "hmm" cues with short 12 ms crossfades on export.',
    fillerDisabledHint: 'Disabled until you capture or add timed lines in the Captions tab.',
    fillerFoundCount: 'filler cues detected',

    bgMusicTitle: 'Background Music (Looped)',
    bgMusicDesc: 'Load a second track to loop under your voice during preview and export mix.',
    addMusicBtn: 'Add Music File',
    changeMusicBtn: 'Change Music',
    removeMusicBtn: 'Remove Music',
    noMusicLoaded: 'No background music file loaded yet.',
    bgMusicVolumeLabel: 'Music Volume',
    bgDuckingLabel: 'Auto-Ducking',
    bgDuckingDesc: 'Automatically lowers music whenever the voice speaks.',
    bgDuckAmountLabel: 'Duck Amount',
    bgMusicError: 'Could not decode this music file. Please try another MP3, WAV, or OGG.',
    bgMusicLoopNote: 'Music file persists in IndexedDB and fades out gently at the end of exports.',

    speedLabel: 'Playback Speed',
    speedDesc: 'Adjust tempo from 0.8x to 1.5x',
    pitchLabel: 'Pitch Shift',
    pitchDesc: 'Shift vocal tone from -6 to +6 semitones',
    semitonesUnit: 'st',
    resetSpeedPitchBtn: 'Reset 1.0x / 0 st',
    speedPitchHonestNote: 'Note: Live preview uses Web Audio playbackRate/detune (changing speed shifts pitch slightly while previewing). Offline export runs pure-JS pitch-preserving time-stretch — extreme shifts (beyond ±4 st) may add slight artifacts.',

    batchTitle: 'Batch Processing',
    batchDesc: 'Select multiple recordings and export them sequentially using your current settings.',
    batchSelectBtn: 'Select Multiple Files',
    batchClearBtn: 'Clear Queue',
    batchFormatLabel: 'Output Format',
    batchProcessBtn: 'Process All Files',
    batchProcessingBtn: 'Processing...',
    batchEmpty: 'Queue is empty. Select multiple MP3, WAV, FLAC, M4A, or OGG files to start.',
    batchStatusQueued: 'Queued',
    batchStatusProcessing: 'Processing',
    batchStatusDone: 'Ready',
    batchStatusError: 'Error',
    batchErrorDecode: 'Could not decode or export this file.',
    batchNote: 'Batch applies your current cleaning, EQ, reverb, delay, speed/pitch, and background music settings (manual single-file Trim is skipped).',

    customPresetsTitle: 'Save & Share Custom Presets',
    customPresetsDesc: 'Save named presets to this browser or share settings via a URL hash link.',
    presetNamePlaceholder: 'Preset name (e.g., Studio Mic)',
    savePresetBtn: 'Save Preset',
    loadPresetBtn: 'Load',
    deletePresetBtn: 'Delete',
    noSavedPresets: 'No saved custom presets yet.',
    presetSavedMsg: 'Custom preset saved!',
    presetLoadedMsg: 'Preset loaded!',
    shareSettingsBtn: 'Share Settings Link',
    shareCopiedMsg: 'Settings link copied to clipboard!',
    shareFallbackLabel: 'Clipboard blocked — copy this link manually:',

    captionsTitle: 'Live Captions / Transcript (Mic Only)',
    captionsMicWarning: 'Works with live microphone input only — automatic transcription of uploaded audio files is not supported by the browser Web Speech API.',
    captionsLangLabel: 'Speech Language',
    captionsEnglish: 'English (en-US)',
    captionsUrdu: 'Urdu (ur-PK)',
    captionsStartBtn: 'Start Mic',
    captionsStopBtn: 'Stop Mic',
    captionsClearBtn: 'Clear',
    captionsDownloadSrt: 'Download SRT',
    captionsDownloadVtt: 'Download VTT',
    captionsEditHint: 'Edit any cue text below to fix typos or type "um"/"uh" for filler removal.',
    captionsCuePlaceholder: 'Edit caption text...',
    captionsListening: 'Listening... speak into your microphone.',
    captionsEmpty: 'Start the mic and speak — captured lines appear here with timestamps.',
    captionsPermError: 'Microphone permission denied or speech recognition stopped.',
    captionsUnsupported: 'Live captions are not supported in this browser — speech recognition is not available on every device.',
    captionsUnsupportedDetail: 'This browser does not expose the SpeechRecognition API. Live mic captions work best in Chrome or Edge over HTTPS.',

    pwaTitle: 'Offline Install (PWA)',
    pwaDesc: 'Install Saaf Awaz on your device and keep working offline.',
    pwaInstallBtn: 'Install App',
    pwaInstalledTitle: 'Already installed',
    pwaInstalledDesc: 'Saaf Awaz is running in standalone app mode on this device.',
    pwaIosTitle: 'Install on iPhone / iPad',
    pwaIosSteps: 'Tap the Share button in Safari, then choose "Add to Home Screen".',
    pwaUnavailableNote: 'This browser or preview frame does not expose an install prompt right now. Open a production HTTPS link to install via your browser menu.',
    pwaStatusOnline: 'Network: Online · Offline caching enabled in production builds',
    pwaStatusOffline: 'Network: Offline · Running locally in your browser',

    guideTitle: 'Free Voice Cleaner Online — Complete Guide',
    guideSubtitle: 'Studio-grade audio cleanup in your browser, with zero uploads and instant MP3/WAV exports.',
    guideStepsTitle: 'How It Works in 4 Steps',
    guideSteps: [
      { title: '1. Open Audio', desc: 'Load an MP3, WAV, M4A, or OGG recording, or click Try Sample Voice to test immediately.' },
      { title: '2. Pick a Preset', desc: 'Choose YouTube Voice, Reels & TikTok, Podcast, Fan / AC Noise Fix, Lecture, or Voice Note.' },
      { title: '3. Compare Before / After', desc: 'Toggle Original vs Clean during playback to hear noise reduction and EQ improvements live.' },
      { title: '4. Export & Download', desc: 'Pick -14 or -16 LUFS, render MP3 or WAV, and tap the green Download File button.' },
    ],
    guideArticles: [
      {
        title: 'Remove Background Noise from Audio Online',
        body: 'Steady room tone, air conditioners, laptop fans, and low rumble distract listeners within seconds. Combine the Noise Clean gate with a 80–120 Hz Low-Cut Filter and the 50Hz Hum Removal switch to strip unwanted noise cleanly without making your voice sound robotic or underwater. Finish with De-Reverb when recording in untreated bedrooms or echoing offices.',
      },
      {
        title: 'Podcast Voice Enhancer',
        body: 'Great podcasts feel effortless to listen to on earbuds or car speakers. Start with the Podcast preset, add subtle warmth around 125–250 Hz using the 10-band EQ, gently tame harsh "s" sounds with the De-Esser, and let the Leveler/Compressor keep quiet and loud moments even. Export at -16 LUFS with the built-in -1 dB peak limiter so every episode hits a consistent broadcast volume.',
      },
      {
        title: 'How to Clean Voice Recordings for YouTube, TikTok & Reels',
        body: 'Short-form feeds and YouTube reward crisp, upfront speech. Select YouTube Voice or Reels & TikTok, enable Auto Silence Removal in More Tools to tighten dead pauses, trim awkward intros/outros directly on the waveform, and export at -14 LUFS. If you add background music, turn on Auto-Ducking so the music dips automatically whenever you speak.',
      },
    ],
    guideTipsTitle: 'Quick Preset Settings Tips',
    guideTips: [
      { title: 'YouTube Voice', desc: 'Keep Low-Cut at 80–100 Hz and export at -14 LUFS for crisp, full narration.' },
      { title: 'Reels & TikTok', desc: 'Turn on Auto Silence Removal and try 1.05x–1.10x speed for tighter pacing.' },
      { title: 'Podcast & Interviews', desc: 'Aim for -16 LUFS, gentle compression, and subtle Room reverb (5–8%) for natural tone.' },
      { title: 'Fan / AC Noise', desc: 'Enable Hum Removal and dial Noise Clean between 55% and 80% for steady hiss cleanup.' },
    ],
    faqTitle: 'Frequently Asked Questions',
    faqs: [
      {
        q: 'Is Saaf Awaz really free?',
        a: 'Yes. Saaf Awaz is 100% free ($0 USD) with no sign-up, no subscription, no watermarks, and no daily export limits. Every tool runs locally on your own hardware.',
      },
      {
        q: 'Is my audio file uploaded to a server?',
        a: 'No. Your files never leave your device. Decoding, noise reduction, EQ, compression, silence removal, background music mixing, and MP3/WAV exports happen completely offline inside your browser using the Web Audio API.',
      },
      {
        q: 'MP3 vs WAV — which format should I choose?',
        a: 'Choose WAV (16-bit PCM) for lossless, uncompressed quality when bringing audio into video editors like Premiere Pro, DaVinci Resolve, CapCut, or Final Cut. Choose MP3 for much smaller file sizes that upload and share instantly.',
      },
      {
        q: 'What does -14 LUFS vs -16 LUFS mean?',
        a: 'LUFS measures perceived loudness over time. -14 LUFS is the modern streaming target for YouTube, TikTok, and Instagram Reels so your speech sounds loud and clear without distortion. -16 LUFS leaves slightly more breathing room and is widely used for podcasts, audiobooks, and long-form lectures.',
      },
    ],

    magicCleanBtn: 'Magic Clean',
    magicCleanSubtitle: 'One tap fixes noise, hum, volume & clarity automatically',
    magicCleanWorking: 'Cleaning your voice...',
    magicCleanCancel: 'Cancel',
    magicCleanLoadingNeural: 'Loading smart cleaner…',
    magicCleanStages: {
      loading_neural: 'Loading smart cleaner…',
      neural_clean: 'Removing background noise (RNNoise neural)…',
      studio_polish: 'Running full 3-pass Studio Clean & loudness…',
      fallback_studio: 'Smart cleaner unavailable — switching to Studio Clean…',
      studio_clean: 'Running 3-pass Studio Clean…',
      mastering: 'Matching broadcast loudness & limiter…',
      done: 'Your clean voice is ready!',
    },
    magicCleanError: 'Could not finish cleaning this recording. Please try again.',
    step1Label: '1. Add Voice',
    step1Hint: 'Upload, Record, or Try Sample',
    step2Label: '2. Magic Clean',
    step2Hint: 'One tap does it all',
    step3Label: '3. Download',
    step3Hint: 'Save MP3 or WAV',
    recordBtn: 'Record Voice',
    recordShortBtn: 'Record',
    uploadShortBtn: 'Upload File',
    sampleShortBtn: 'Try Sample',
    loudnessMatchLabel: 'Loudness-matched A/B',
    loudnessMatchDesc: 'Plays Before & After at the same volume so you hear the real quality difference.',
    downloadCleanVoiceBtn: 'Download Clean Voice',
    advancedSettingsTitle: 'Advanced Settings',
    advancedSettingsDesc: 'Engine mode, Studio Clean 3-pass, presets, EQ, reverb, video export, silence trim, music & more',
    advancedShowLabel: 'Show controls',
    advancedHideLabel: 'Hide controls',

    engineModeTitle: 'Noise Removal Engine',
    engineModeDesc: 'Auto runs RNNoise first (1–2 passes), then full 3-pass Studio Clean guided by original pauses. RNNoise loads locally only when used.',
    engineModeAuto: 'Auto (Neural + Studio 3-pass)',
    engineModeNeural: 'Neural only (RNNoise)',
    engineModeStudio: 'Studio only (3-pass DSP)',
    engineNeuralPlusStudio: 'Smart Neural Clean (RNNoise) + Studio Clean (3-pass)',
    engineNeuralOnly: 'Smart Neural Clean (RNNoise)',
    engineStudioOnly: 'Studio Clean',

    diagTitle: 'Voice Score',
    diagAutoPickPrefix: 'Magic Clean will apply:',
    diagSnrLabel: 'SNR',
    diagLoudnessLabel: 'Loudness',
    diagPeakLabel: 'Peak',
    diagSummaries: {
      veryNoisy: 'Too much noise — Magic Clean recommended',
      needsPolish: 'Audio is okay — Magic Clean will polish it',
      soundsGood: 'Clean voice — ready for studio polish',
    },
    diagIssues: {
      heavyNoise: 'Heavy background noise',
      moderateNoise: 'Light room / fan noise',
      humDetected: 'Electrical hum detected',
      lowRumble: 'Low traffic / AC rumble',
      tooQuiet: 'Voice is quiet',
      clipping: 'Peak clipping detected',
      harshness: 'Sharp "s" / harsh hiss',
      cleanGood: 'Good recording level & clarity',
    },

    reportTitle: 'Magic Clean Report Card',
    reportCleanerWord: 'cleaner',
    reportScoreLabel: 'Voice Score',
    reportNoiseFloorLabel: 'Pause floor (paired 80 ms, matched)',
    reportRawFloorLabel: 'Raw pause floor',
    reportWholeFileFloorLabel: 'Whole-file 20% floor',
    reportPauseMetaLabel: 'Paired pause frames',
    reportVadSuffix: 'VAD-guided',
    reportSelfCorrectedNote: 'An extra recovery pass ran automatically because the first pass left heavy background noise in pauses.',
    reportLoudnessLabel: 'Loudness (LUFS)',
    reportDurationLabel: 'Duration',
    reportPeakClipLabel: 'Peak & Clipping',
    reportClipFixedYes: 'Clipping fixed: Yes',
    reportClipNone: 'No clipping',
    reportClipReduced: 'Peaks tamed',
    reportFallbackNote: 'RNNoise neural cleaner could not run on this device/browser, so Studio Clean (3-pass DSP) was used instead.',
    reportFormulaNote: 'Paired 80 ms pause-frame SNR dB = (beforeFloor − beforeLUFS) − (afterFloor − afterLUFS). "% cleaner" = 1 − 10^(−dB / 10), capped at 99%.',

    micModalTitle: 'Record & Mic Check',
    micModalSubtitle: 'Check your level with live tips before recording — 100% local.',
    micCloseBtn: 'Close',
    micStartBtn: 'Start Recording',
    micPauseBtn: 'Pause',
    micResumeBtn: 'Resume',
    micStopBtn: 'Stop & Preview',
    micRerecordBtn: 'Re-record',
    micUseRecordingBtn: 'Use this recording',
    micTryAgainBtn: 'Try Again',
    micReadyTitle: 'Recording ready',
    micRecordingTag: 'REC',
    micPausedTag: 'PAUSED',
    micCheckTag: 'MIC CHECK',
    micPausedNote: 'Paused — tap Resume to continue recording.',
    micTipIdle: 'Speak normally for a second to test your mic level.',
    micTipQuiet: 'Too quiet — move closer to the mic.',
    micTipLoud: 'Too loud — move back a little.',
    micTipNoise: 'Too much background noise — turn off fan or AC if possible.',
    micTipGood: 'Perfect level — speak now!',
    micRawCaptureNote: 'Raw mic capture active (echo cancellation, noise suppression & auto gain requested off).',
    micBrowserForcedPrefix: 'Note: your browser forced on:',
    micDeniedTitle: 'Microphone permission needed',
    micDeniedBody: 'Please allow microphone access in your browser address bar settings (lock icon → Microphone → Allow), then tap Try Again. You can also upload a voice file instead.',
    micUnsupported: 'Audio recording is not supported in this browser. Please upload a file instead.',

    quickGuideBannerTitle: 'Simple 3-Step Guide',
    quickGuideBannerLine: '1. Add or record your voice  ·  2. Tap Magic Clean  ·  3. Save with the green button',
  },
  roman: {
    brand: 'Saaf Awaz',
    brandSubtitle: 'Free Online Voice Cleaner & Audio Enhancer',
    tagline: 'Apni Awaz Saaf Aur Studio-Quality Banayein — Free, Browser Mein',
    trustPoints: [
      'No sign-up',
      'File device se bahar nahi jati',
      'Phone aur desktop par chalti hai',
    ],
    privacyNote: 'File sirf aap ke browser mein rehti hai / Your file stays in your browser.',
    navPresets: 'Presets',
    navClean: 'Safai',
    navEq: 'EQ',
    navSpace: 'Reverb',
    navExport: 'Export',
    navMore: 'Mazeed Tools',
    navGuide: 'Guide',
    langEnglish: 'English',
    langRoman: 'Roman Urdu',

    openAudio: 'Audio / MP4 File Kholein',
    changeAudio: 'Doosri File Chunein',
    dropHint: 'Ya audio ya video file yahan drag kar ke chhorein',
    formatsSupported: 'MP3, WAV, FLAC, M4A, OGG aur MP4/MOV/WebM video support hai',
    sampleVoiceBtn: 'Sample Voice Test',
    sampleVoiceLoaded: 'Sample Awaz (Pankhay ke shor ke sath)',
    durationLabel: 'Muddat',
    sampleRateLabel: 'Sample Rate',
    channelsLabel: 'Channels',
    mono: 'Mono',
    stereo: 'Stereo',
    decodingError: 'Yeh audio ya video file khul nahi saki. Koi aur MP3, WAV, FLAC, M4A, OGG, MP4, MOV ya WebM try karein.',
    restoredFileNote: 'Pichli file wapas load ho gayi',
    restoringFile: 'Pichli file wapas load ho rahi hai...',
    backgroundDecoding: 'Audio tayar ho rahi hai...',
    removeFileBtn: 'File Hatayein',
    storageWarning: 'Browser storage full ya band hai — page refresh hone par file dubara chunni par sakti hai.',
    noFileTitle: 'Apni recording lagayein ya sample sunein',
    noFileBody: 'Koi upload nahi, koi login nahi. Shor kam karein, EQ set karein aur free ($0 USD) WAV ya MP3 save karein.',

    play: 'Chalayein',
    pause: 'Rokein',
    stop: 'Band',
    loop: 'Loop',
    reset: 'Reset',
    resetConfirm: 'Settings default par wapas aa gayin.',
    beforeAfterLabel: 'Before / After',
    originalLabel: 'Asli (Before)',
    processedLabel: 'Saaf (After)',
    shortBefore: 'Asli',
    shortAfter: 'Saaf',
    bypassHintOriginal: 'Abhi baghair safai wali asli awaz chal rahi hai',
    bypassHintProcessed: 'Abhi Saaf Awaz processing live chal rahi hai',
    seekHint: 'Aage peechhe jane ke liye waveform par click karein',
    meterTitle: 'Awaz Level',
    meterPeak: 'Peak',
    meterLufs: 'Approx LUFS',
    meterClip: 'Tez!',

    studioCleanBtn: 'Studio Clean',
    studioCleanDesc: '3-pass per-band STFT noise isolation, traffic/hum suppression, VAD-gated expansion (lafzon ke darmiyan gehri khamoshi), de-reverb aur broadcast loudness recovery — 100% browser mein.',
    studioCleanActive: 'Studio Clean on hai',
    studioCleanRevert: 'Asli Par Wapas Jayein',
    studioCleanProgressTitle: 'Studio Clean chal raha hai',
    studioCleanHonestNote: 'Yeh pure-JS multi-stage DSP (3-pass Wiener spectral gating + per-band over-subtraction + VAD-gated expansion + voice compression/loudness recovery) hai — koi cloud upload ya fake AI model nahi.',
    studioCleanError: 'Studio Clean is file par mukammal nahi ho saka. Dobara koshish karein.',
    noiseStatsTitle: 'Asli Noise Floor aur Loudness Measurement',
    noiseBeforeLabel: 'Pehle noise floor',
    noiseAfterLabel: 'Baad mein floor',
    noiseReducedLabel: 'Shor kam hua',
    lufsBeforeLabel: 'Before LUFS',
    lufsAfterLabel: 'After LUFS',
    waveformSingle: 'Single View',
    waveformSideBySide: 'Side by Side',
    originalWaveLabel: 'Asli (Original)',
    cleanedWaveLabel: 'Saaf (Cleaned)',

    videoPreviewLabel: 'Synced Video Preview',
    videoAudioOnlyNote: 'Preview mein saaf awaz live sunai deti hai. Neechay se cleaned video export karein ya sirf WAV/MP3 audio save karein.',
    exportVideoTitle: 'Cleaned Video Export Karein',
    exportVideoBtn: 'Cleaned Video Export',
    exportVideoCancelBtn: 'Cancel',
    exportVideoRealtimeNote: 'Real-time browser recording (1x speed) Canvas + Web Audio + MediaRecorder se — export ke dauran yeh tab khuli rakhein.',
    exportVideoReady: 'Cleaned video taiyar hai! Save karne ke liye neechay bare hare button par tap karein.',
    exportVideoUnsupported: 'Is browser mein MediaRecorder video export support nahi hai. Sirf saaf audio (WAV / MP3) phir bhi download kar sakte hain.',
    exportVideoError: 'Video export mein masla aaya ya rok diya gaya. Dobara try karein ya WAV/MP3 download karein.',
    exportVideoRendering: 'Real-time mein cleaned video record ho rahi hai...',
    detectedFormatLabel: 'Output format',

    presetsTitle: 'One-Tap Presets',
    presetsSubtitle: 'Apni recording ki qisam chunein — sab controls khud set ho jayenge.',
    presets: {
      youtube: {
        title: 'YouTube Voice',
        desc: 'Saaf, wazan daar aur wazeh narration',
      },
      reels: {
        title: 'Reels & TikTok',
        desc: 'Short video ke liye tez aur crisp awaz',
      },
      podcast: {
        title: 'Podcast',
        desc: 'Mutawazin, narm aur aaram-deh guftagu',
      },
      fan: {
        title: 'Fan / AC Noise Fix',
        desc: 'Pankhay aur AC ki bhan-bhan kam karein',
      },
      lecture: {
        title: 'Lecture',
        desc: 'Class ya bayan ke liye saaf aur wazeh awaz',
      },
      voicenote: {
        title: 'Voice Note',
        desc: 'Mobile mic ki recording tezi se saaf karein',
      },
      naat: {
        title: 'Urdu / Naat',
        desc: 'Optional garm tone aur halki goonj',
      },
    },
    customActive: 'Custom',

    cleanTitle: 'Awaz ki Safai',
    cleanSubtitle: 'Playback ke dauran live sliders hilayein aur farq foran sunein.',
    noiseCleanLabel: 'Shor Kam Karein',
    noiseCleanDesc: 'Gate aur filter se pankhay ya kamray ka shor ghatayein',
    lowCutLabel: 'Low-Cut (Bhari Hawa)',
    lowCutDesc: 'Neeche wali gungunahat aur mic thud kaatein',
    deEsserLabel: 'De-Esser (Tez "S/Sh")',
    deEsserDesc: 'Chubhne wali sibilance narm karein',
    compressorLabel: 'Leveler / Compressor',
    compressorDesc: 'Halki aur tez awaz ko barabar karein',
    outputGainLabel: 'Output Awaz (Gain)',
    outputGainDesc: 'Aakhri volume barhayein ya kam karein',

    eqTitle: '10-Band Graphic EQ',
    eqSubtitle: 'Preset chunein ya 31Hz se 16kHz tak har band alag set karein.',
    eqPresets: {
      flat: 'Flat',
      clarity: 'Voice Clarity',
      warm: 'Warm',
      bright: 'Bright',
      bassCut: 'Bass Cut',
      telephone: 'Telephone Fix',
    },
    eqFlatReset: 'EQ Flat',

    spaceTitle: 'Reverb aur Delay',
    spaceSubtitle: 'Awaz mein kudrati kamray, hall ya cathedral/naat jaisi goonj shamil karein.',
    reverbLabel: 'Reverb Mode',
    reverbModes: {
      off: 'Band',
      room: 'Room',
      hall: 'Hall',
      naat: 'Naat',
    },
    reverbMixLabel: 'Reverb Mix',
    reverbDecayLabel: 'Goonj ki Lambai (Decay)',
    delayLabel: 'Delay / Echo',
    delayOn: 'On',
    delayOff: 'Off',
    delayTimeLabel: 'Echo Waqt (Time)',
    delayFeedbackLabel: 'Dohrao (Feedback)',
    delayMixLabel: 'Echo Mix',

    exportTitle: 'Export aur Download',
    exportSubtitle: 'Offline processing, loudness normalize aur -1 dB peak safety ke sath.',
    loudnessTargetLabel: 'Loudness Target',
    lufs14Title: '-14 LUFS',
    lufs14Desc: 'YouTube, TikTok aur Reels ke liye',
    lufs16Title: '-16 LUFS',
    lufs16Desc: 'Podcast aur lambi audio ke liye',
    loudnessProfiles: {
      youtube: { label: 'YouTube', desc: '-14 LUFS · -1 dBTP' },
      spotify: { label: 'Spotify', desc: '-14 LUFS · -1 dBTP' },
      podcast: { label: 'Podcast', desc: '-16 LUFS · -1 dBTP' },
      audible: { label: 'Audible', desc: '-18 LUFS · -3 dBTP' },
      off: { label: 'Off', desc: 'Original dynamics' },
    },
    selectedLabel: 'Muntakhib',
    limiterNote: 'Export par 4x true-peak limiter selected ceiling ke mutabiq lagta hai (Off mein band rehta hai).',
    exportWavBtn: 'WAV Download',
    exportMp3Btn: 'MP3 Download',
    exportNeedAudio: 'Pehle koi audio file kholein ya Sample Voice Test chalayein.',
    statusRendering: 'Audio saaf ho rahi hai...',
    statusEncodingMp3: 'MP3 ban rahi hai...',
    statusDone: 'File taiyar hai! Agar khud save na hui to neechay bare button par tap karein.',
    stageRender: 'Render',
    stageEncode: 'Encode',
    stageReady: 'Ready',
    downloadFileBtn: 'File Download Karein',
    openInNewTab: 'Nayi Tab Mein Kholein',
    fallbackHint: 'Agar preview iframe download roke to "Nayi Tab Mein Kholein" dabakar wahan se save karein.',
    retryExport: 'Dobara Koshish Karein',
    wavErrorFallback: 'WAV export mein masla aaya. Dobara koshish karein ya koi aur audio file try karein.',
    mp3ErrorFallback: 'MP3 banane mein masla aaya. Dobara koshish karein ya WAV download karein.',
    fileSizeLabel: 'File Size',
    footerLine: 'Saaf Awaz · Mukammal taur par aap ke browser mein chalti hai',

    offlineBanner: 'Aap offline hain — Saaf Awaz browser mein locally kaam karti rahegi.',
    hashPresetLoaded: 'Share link wali settings load ho gayin!',

    moreToolsTitle: 'Mazeed Tools / More Tools',
    moreToolsSubtitle: 'Silence trim, extra safai, background music, speed/pitch, batch export aur offline tools — sab 100% browser mein.',
    tabSilence: 'Silence + Trim',
    tabClean: 'Extra Clean',
    tabMusic: 'BG Music',
    tabSpeedPitch: 'Speed + Pitch',
    tabBatch: 'Batch',
    tabPresets: 'Save / Share',
    tabCaptions: 'Captions',
    tabPwa: 'Offline App',

    silenceToggleLabel: 'Auto Silence Removal',
    silenceToggleDesc: 'Lambe khamosh hissay pehchan kar export mein chhote karein (waveform par dikhte hain).',
    silenceSensLabel: 'Sensitivity (Hasaasiyat)',
    silenceSensDesc: 'Zyada value halkay waqfon ko bhi hata degi',
    trimTitle: 'Manual Trim (Shuru / Aakhir)',
    trimStartLabel: 'Trim Start',
    trimEndLabel: 'Trim End',
    resetTrimBtn: 'Trim Reset',
    originalDurShort: 'Asli Muddat',
    removedSilenceLabel: 'Kam Hui Khamoshi',
    resultingDurLabel: 'Nayi Muddat (Export)',
    regionsFoundLabel: 'Khamosh hissay',
    silenceExportNote: 'Waveform par dark hissa trim hoga aur shaded band export mein chhote ho jayenge.',
    needFileForTrim: 'Trim aur silence detection ke liye pehle koi audio file load karein.',

    deReverbLabel: 'De-Reverb (Goonj Kam)',
    deReverbDesc: 'Kamray ka echo aur boxy goonj ghatane ke liye tail suppression + mid EQ dip.',
    hum50Label: '50Hz / 60Hz Hum Removal',
    hum50Desc: 'Bijli ya charger ki 50/100/150Hz bhan-bhan notch filters se khatam karein.',
    humOn: 'On',
    humOff: 'Off',
    plosiveLabel: 'Plosive (P/B) Kam Karein',
    plosiveDesc: 'Mic par "P" aur "B" ki phook/dhap ko low-shelf se narm karein.',
    mouthClickLabel: 'Mouth-Click / Pop Repair',
    mouthClickDesc: 'Halki lip clicks aur pop transients ko pehchan kar interpolate karta hai (Studio Clean & export par).',
    fillerWordsLabel: 'Filler words hatayein (um, uh)',
    fillerWordsDesc: 'Timed transcript mein "um", "uh", "erm", "hmm" hisson ko 12 ms crossfade ke sath kaat deta hai.',
    fillerDisabledHint: 'Yeh option tab chalega jab Captions tab mein timed lines maujood hon.',
    fillerFoundCount: 'filler cues mile',

    bgMusicTitle: 'Background Music (Loop)',
    bgMusicDesc: 'Doosri audio file lagayein jo voice ke peechhe loop ho aur export mein mix ho.',
    addMusicBtn: 'Music File Lagayein',
    changeMusicBtn: 'Music Badlein',
    removeMusicBtn: 'Music Hatayein',
    noMusicLoaded: 'Abhi koi background music file nahi lagi.',
    bgMusicVolumeLabel: 'Music Volume',
    bgDuckingLabel: 'Auto-Ducking',
    bgDuckingDesc: 'Jab voice bole to music khud dheema ho jaye.',
    bgDuckAmountLabel: 'Duck Amount',
    bgMusicError: 'Yeh music file decode nahi ho saki. Koi aur MP3/WAV/OGG try karein.',
    bgMusicLoopNote: 'Music file bhi browser IndexedDB mein mehfooz rehti hai aur export mein fade-out hoti hai.',

    speedLabel: 'Speed (Raftaar)',
    speedDesc: '0.8x se 1.5x tak raftaar set karein',
    pitchLabel: 'Pitch (Awaaz ki Oonchai)',
    pitchDesc: '-6 se +6 semitones tak awaz bhari ya bareek karein',
    semitonesUnit: 'st',
    resetSpeedPitchBtn: '1.0x / 0 st Reset',
    speedPitchHonestNote: 'Zaroori note: Live preview mein browser playbackRate/detune ki wajah se speed badalne par pitch bhi halka badalta hai. Export ke waqt pitch-preserving time-stretch chalta hai — bohat zyada shift (±4 se zyada) par halka artifact aa sakta hai.',

    batchTitle: 'Batch Processing',
    batchDesc: 'Multiple files ek sath chunein aur maujooda settings se ek ek kar ke export karein.',
    batchSelectBtn: 'Multiple Files Chunein',
    batchClearBtn: 'Queue Saaf Karein',
    batchFormatLabel: 'Output Format',
    batchProcessBtn: 'Sab Process Karein',
    batchProcessingBtn: 'Process Ho Rahi Hain...',
    batchEmpty: 'Abhi queue khali hai. Multiple MP3/WAV/FLAC/M4A/OGG files chunein.',
    batchStatusQueued: 'Qataar mein',
    batchStatusProcessing: 'Ban rahi hai',
    batchStatusDone: 'Taiyar',
    batchStatusError: 'Masla',
    batchErrorDecode: 'File decode ya export nahi ho saki.',
    batchNote: 'Batch export mein aap ki current safai, EQ, reverb, speed/pitch aur background music settings lagti hain (manual Trim skip hota hai).',

    customPresetsTitle: 'Apne Presets Save & Share Karein',
    customPresetsDesc: 'Apni settings browser mein save karein ya URL link ke zariye doosron ko bhejein.',
    presetNamePlaceholder: 'Preset ka naam likhein (maslan: Mera Mic)',
    savePresetBtn: 'Save Preset',
    loadPresetBtn: 'Lagayein',
    deletePresetBtn: 'Hatayein',
    noSavedPresets: 'Abhi koi custom preset save nahi hai.',
    presetSavedMsg: 'Custom preset save ho gaya!',
    presetLoadedMsg: 'Preset load ho gaya!',
    shareSettingsBtn: 'Share Settings Link',
    shareCopiedMsg: 'Link copy ho gaya! Kisi ko bhi bhej dein.',
    shareFallbackLabel: 'Clipboard band hai — yeh link khud copy karein:',

    captionsTitle: 'Live Captions / Transcript (Mic Only)',
    captionsMicWarning: 'Sirf microphone se live bol kar captions ban sakte hain — loaded audio file ki automatic transcription yahan nahi hoti.',
    captionsLangLabel: 'Bolne ki Zaban',
    captionsEnglish: 'English (en-US)',
    captionsUrdu: 'Urdu (ur-PK)',
    captionsStartBtn: 'Mic Shuru Karein',
    captionsStopBtn: 'Mic Rokein',
    captionsClearBtn: 'Saaf Karein',
    captionsDownloadSrt: 'SRT Download',
    captionsDownloadVtt: 'VTT Download',
    captionsEditHint: 'Kisi bhi line ka text edit karein — "um"/"uh" likhne se filler removal bhi detect kar sakta hai.',
    captionsCuePlaceholder: 'Caption text edit karein...',
    captionsListening: 'Sun raha hai... ab mic mein bolein.',
    captionsEmpty: 'Mic start karein aur bolein — har line timestamp ke sath yahan aayegi.',
    captionsPermError: 'Microphone permission nahi mili ya speech recognition ruk gaya.',
    captionsUnsupported: 'Captions/transcript next step hai — browser speech recognition har device par nahi chalta',
    captionsUnsupportedDetail: 'Aap ka maujooda browser SpeechRecognition API support nahi karta. Chrome ya Edge (HTTPS/desktop) par live mic captions try kar sakte hain.',

    pwaTitle: 'Offline Install (PWA)',
    pwaDesc: 'Saaf Awaz ko app ki tarah device par install karein aur offline istemal karein.',
    pwaInstallBtn: 'App Install Karein',
    pwaInstalledTitle: 'App already install hai',
    pwaInstalledDesc: 'Saaf Awaz aap ke device se standalone app ki tarah chal rahi hai.',
    pwaIosTitle: 'iPhone / iPad par install karne ka tariqa',
    pwaIosSteps: 'Safari mein Share button dabayein, phir "Add to Home Screen" chunein.',
    pwaUnavailableNote: 'Is browser ya preview iframe mein install prompt abhi available nahi hai. Production/HTTPS par khol kar browser menu se "Install app" kar sakte hain.',
    pwaStatusOnline: 'Network: Online · Offline assets build mein cache hotay hain',
    pwaStatusOffline: 'Network: Offline · Local audio studio chal raha hai',

    guideTitle: 'Kaise Istemal Karein / Free Voice Cleaner Guide',
    guideSubtitle: '4 aasaan qadam, audio saaf karne ka tariqa aur zaroori sawalat.',
    guideStepsTitle: 'Aasaan Tariqa',
    guideSteps: [
      { title: '1. File Kholein', desc: 'Apni MP3, WAV, M4A ya OGG recording chunein ya Sample Voice Test dabayein.' },
      { title: '2. Preset Chunein', desc: 'YouTube Voice, Reels & TikTok, Podcast, Fan / AC, Lecture ya Voice Note lagayein.' },
      { title: '3. Before / After Sunein', desc: 'Playback chalayein aur Asli vs Saaf toggle se live farq check karein.' },
      { title: '4. Export & Download', desc: 'WAV ya MP3 banayein aur neechay bare hare "File Download Karein" button par tap karein.' },
    ],
    guideArticles: [
      {
        title: 'Background Noise Kaise Hatayein',
        body: 'Pankhay, AC aur kamray ki bhan-bhan ko kam karne ke liye Noise Clean gate ke sath 80–120 Hz Low-Cut aur 50Hz Hum Removal On karein. Echo wale kamray mein De-Reverb slider istemal karein taake awaz saaf aur kudrati rahe.',
      },
      {
        title: 'Podcast Voice Enhancer',
        body: 'Podcast preset lagayein, De-Esser se tez "S/Sh" narm karein aur Leveler/Compressor se halki aur tez awaz barabar karein. -16 LUFS target aur -1 dB limiter ke sath export karein.',
      },
      {
        title: 'YouTube, TikTok aur Reels Ke Liye Safai',
        body: 'YouTube Voice ya Reels & TikTok preset chunein, More Tools mein Auto Silence Removal On karein, shuru/aakhir trim karein aur -14 LUFS par export karein.',
      },
    ],
    guideTipsTitle: 'Pro Tips',
    guideTips: [
      { title: 'YouTube Voice', desc: 'Low-Cut 80–100 Hz rakhein aur -14 LUFS select karein taake awaz wazeh aur bharpoor lage.' },
      { title: 'Reels & TikTok', desc: 'Silence Removal On karein aur 1.05x–1.10x speed try karein — engagement barhti hai.' },
      { title: 'Podcast', desc: '-16 LUFS, narm compression aur halki Room reverb (5–8%) behtareen result deti hai.' },
      { title: 'Fan / AC Shor', desc: 'Hum Removal On karein aur Noise Clean 55–80% ke darmiyan set karein.' },
    ],
    faqTitle: 'Aam Sawalat (FAQ)',
    faqs: [
      {
        q: 'Kya Saaf Awaz bilkul free hai?',
        a: 'Ji haan, 100% free ($0 USD) hai. Koi sign-up, account ya watermark nahi — sab processing aap ke browser mein hoti hai.',
      },
      {
        q: 'Kya meri file server par upload hoti hai?',
        a: 'Bilkul nahi. Aap ki audio file kabhi device se bahar nahi jati. Sab safai aur MP3/WAV export browser ke andar locally hota hai.',
      },
      {
        q: 'MP3 ya WAV — konsa format behtar hai?',
        a: 'Agar aage video editing karni hai to WAV chunein (highest quality). Agar seedha share ya upload karna hai to MP3 chunein (chhota file size).',
      },
      {
        q: '-14 LUFS aur -16 LUFS mein kya farq hai?',
        a: 'LUFS awaz ki loudness mapta hai. -14 LUFS YouTube, TikTok aur Reels ke liye behtareen hai, jabke -16 LUFS podcasts aur lambi narration ke liye zyada mutawazin hota hai.',
      },
    ],

    magicCleanBtn: 'Magic Clean',
    magicCleanSubtitle: 'Ek tap mein awaz saaf',
    magicCleanWorking: 'Awaz saaf ho rahi hai...',
    magicCleanCancel: 'Cancel',
    magicCleanLoadingNeural: 'Smart cleaner load ho raha hai…',
    magicCleanStages: {
      loading_neural: 'Smart cleaner load ho raha hai…',
      neural_clean: 'Shor hataya ja raha hai (RNNoise neural)…',
      studio_polish: 'Full 3-pass Studio Clean aur loudness chal raha hai…',
      fallback_studio: 'Smart cleaner available nahi — Studio Clean chal raha hai…',
      studio_clean: '3-pass Studio Clean chal raha hai…',
      mastering: 'Loudness aur limiter set ho raha hai…',
      done: 'Aap ki saaf awaz taiyar hai!',
    },
    magicCleanError: 'Is file par Magic Clean mukammal nahi ho saka. Dobara koshish karein.',
    step1Label: '1. Awaz Daalo',
    step1Hint: 'Upload, Record ya Sample',
    step2Label: '2. Magic Clean',
    step2Hint: 'Ek tap mein sab set',
    step3Label: '3. Download',
    step3Hint: 'MP3 ya WAV save karein',
    recordBtn: 'Awaz Record Karein',
    recordShortBtn: 'Record karo',
    uploadShortBtn: 'File Upload',
    sampleShortBtn: 'Sample Sunein',
    loudnessMatchLabel: 'Loudness-matched A/B',
    loudnessMatchDesc: 'Asli aur Saaf awaz aik hi volume par sunai deti hai taake asli farq pata chale.',
    downloadCleanVoiceBtn: 'Download Clean Voice',
    advancedSettingsTitle: 'Advanced Settings (Mazeed Controls)',
    advancedSettingsDesc: 'Engine mode, Studio Clean, presets, EQ, reverb, video export, silence trim, music waghera',
    advancedShowLabel: 'Kholein',
    advancedHideLabel: 'Band karein',

    engineModeTitle: 'Shor Hatane Ka Engine',
    engineModeDesc: 'Auto mode pehle RNNoise neural (1–2 pass) chalata hai, phir full 3-pass Studio Clean. RNNoise sirf zaroorat par load hota hai.',
    engineModeAuto: 'Auto (Neural + Studio 3-pass)',
    engineModeNeural: 'Neural only (RNNoise)',
    engineModeStudio: 'Studio only (3-pass DSP)',
    engineNeuralPlusStudio: 'Smart Neural Clean (RNNoise) + Studio Clean (3-pass)',
    engineNeuralOnly: 'Smart Neural Clean (RNNoise)',
    engineStudioOnly: 'Studio Clean',

    diagTitle: 'Voice Score',
    diagAutoPickPrefix: 'Magic Clean yeh lagayega:',
    diagSnrLabel: 'SNR',
    diagLoudnessLabel: 'Loudness',
    diagPeakLabel: 'Peak',
    diagSummaries: {
      veryNoisy: 'Bahut shor hai — Magic Clean lagayein',
      needsPolish: 'Awaz theek hai — Magic Clean aur saaf karega',
      soundsGood: 'Behtareen awaz — studio polish ke liye taiyar',
    },
    diagIssues: {
      heavyNoise: 'Background shor zyada hai',
      moderateNoise: 'Halka pankha / kamray ka shor',
      humDetected: 'Bijli / charger ki bhan-bhan',
      lowRumble: 'Neeche wali gari / AC ki goonj',
      tooQuiet: 'Awaz halki hai',
      clipping: 'Awaz phat rahi hai (clipping)',
      harshness: 'Tez "s" / chubhne wala hiss',
      cleanGood: 'Recording level aur safai achi hai',
    },

    reportTitle: 'Magic Clean Report Card',
    reportCleanerWord: 'saaf',
    reportScoreLabel: 'Voice Score',
    reportNoiseFloorLabel: 'Pause floor (80 ms paired, matched)',
    reportRawFloorLabel: 'Asli pause floor',
    reportWholeFileFloorLabel: 'Whole-file 20% floor',
    reportPauseMetaLabel: 'Paired pause frames',
    reportVadSuffix: 'VAD-guided',
    reportSelfCorrectedNote: 'Pehle pass ke baad waqfon mein shor zyada tha, is liye aik extra safai pass khud chalaya gaya.',
    reportLoudnessLabel: 'Loudness (LUFS)',
    reportDurationLabel: 'Muddat',
    reportPeakClipLabel: 'Peak & Clipping',
    reportClipFixedYes: 'Clipping theek hui: Haan',
    reportClipNone: 'Koi clipping nahi',
    reportClipReduced: 'Peaks control ho gaye',
    reportFallbackNote: 'Is device/browser par RNNoise neural cleaner nahi chal saka, is liye Studio Clean (3-pass DSP) chala hai.',
    reportFormulaNote: 'Paired 80 ms pause-frame dB = (beforeFloor − beforeLUFS) − (afterFloor − afterLUFS). "% saaf" = 1 − 10^(−dB / 10), max 99%.',

    micModalTitle: 'Record aur Mic Check',
    micModalSubtitle: 'Recording se pehle live tips ke sath mic check karein — 100% local.',
    micCloseBtn: 'Band Karein',
    micStartBtn: 'Recording Shuru Karein',
    micPauseBtn: 'Pause',
    micResumeBtn: 'Dobara Chalu',
    micStopBtn: 'Stop aur Sunein',
    micRerecordBtn: 'Dobara Record',
    micUseRecordingBtn: 'Yeh recording lagayein',
    micTryAgainBtn: 'Dobara Koshish',
    micReadyTitle: 'Recording taiyar hai',
    micRecordingTag: 'REC',
    micPausedTag: 'PAUSED',
    micCheckTag: 'MIC CHECK',
    micPausedNote: 'Recording ruki hui hai — "Dobara Chalu" dabayein.',
    micTipIdle: 'Mic test karne ke liye aik second aam awaz mein bolein.',
    micTipQuiet: 'Awaz halki hai — thoda qareeb aao.',
    micTipLoud: 'Awaz bohat tez hai — thoda door ho jao.',
    micTipNoise: 'Shor zyada hai — pankha ya AC band karo agar mumkin ho.',
    micTipGood: 'Perfect, ab bolo!',
    micRawCaptureNote: 'Raw mic recording active (echo cancellation, noise suppression aur auto gain band mangi gayi hain).',
    micBrowserForcedPrefix: 'Note: browser ne khud on rakha hai:',
    micDeniedTitle: 'Mic ki ijazat chahiye',
    micDeniedBody: 'Browser ki address bar mein lock icon dabayein → Microphone → Allow karein, phir Dobara Koshish dabayein. Chahein to file upload bhi kar sakte hain.',
    micUnsupported: 'Is browser mein mic recording support nahi hai. File upload karein.',

    quickGuideBannerTitle: 'Aasaan 3-Step Guide (Roman Urdu)',
    quickGuideBannerLine: '1. Awaz daalo ya record karo  ·  2. Magic Clean dabao  ·  3. Green button se download karo',
  },
};

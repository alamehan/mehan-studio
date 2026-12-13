export {
  alignBeatAudioWords,
  alignEpisodeBeats,
} from "./align/ViterbiAligner.js";
export {
  alignSpokenToEngineTimings,
  EDGE_ID_VOICES,
  type EdgeVoiceId,
  type EngineWordTiming,
  isEdgeVoiceId,
  selectVoiceForBeat,
  type VoiceChoice,
  type VoiceEngine,
} from "./tts/voiceCast.js";
export {
  compileSand3dBundleToBankRecord,
  type LocalAssetBankEntry,
  LocalAssetBankEntrySchema,
  type LocalAssetBankManifest,
  LocalAssetBankManifestSchema,
  LocalAssetBankOriginSchema,
  resolveAndPinSand3dToBankRecord,
  sanitizeLocalBankAssetId,
} from "./asset-bank/LocalAssetBank.js";
export {
  type CompiledFoundryBankRecord,
  compileDeclarativeFoundryPayloadToBankRecords,
  compileDeclarativeFoundrySpecToBankRecord,
  compileExternalGlbBytesToBankRecord,
  normalizeExternalGlb,
  type DeclarativeFoundryNode,
  DeclarativeFoundryNodeSchema,
  type DeclarativeFoundrySpec,
  DeclarativeFoundrySpecSchema,
  type ImportExternalGlbOptions,
  type PromotePartToJointOptions,
  promoteAssetPartToJoint,
} from "./foundry/CustomAssetFoundry.js";
export {
  type BvhImportOptions,
  type BvhImportResult,
  importBvhMocap,
  type ParsedBvh,
  parseBvh,
  retargetBvhToHumanoidClip,
} from "./foundry/BvhMocapImporter.js";
export {
  applyFoundryPatch,
  autoSnapAuthoringToGround,
  buildMigrationTableFromStrictSpec,
  compileAuthoringToStrictSpec,
  extractJsonFromAiReply,
  formatJointTableForPrompt5,
  type FoundryPatchV1,
  type HumanoidAuthoringRigSpec,
  mirrorAuthoringName,
  mirrorAuthoringNode,
  parseAuthoringColor,
} from "./foundry/AuthoringCompiler.js";
export {
  computeExactShapeTriangles,
  type FoundryValidationReport,
  validateStrictFoundrySpec,
} from "./foundry/FoundryValidator.js";
export {
  type BuildPrefilledPromptOptions,
  buildPrefilledPromptText,
  PROMPT_KIT_CARDS,
  type PromptKitCardDescriptor,
  type PromptKitCardId,
} from "./foundry/PromptKitRegistry.js";
export {
  classifyExternalAiJsonPayload,
  type MotionBankManifest,
  type MotionBankManifestEntry,
  MotionBankManifestSchema,
  parseMotionLibraryPayload,
  sanitizeMotionLibraryId,
} from "./asset-bank/MotionBank.js";
export {
  deriveEffectiveSoundPlan,
  type EffectiveSoundPlan,
  type PlannedSoundCue,
  resolveEffectiveAmbientTone,
} from "./audio/AutoSoundDirector.js";
export {
  applyBiquadFilter,
  type BiquadCoeffs,
  type EbuR128Report,
  measureEbuR128,
  measurePeaks,
  normalizeToEbuR128,
} from "./audio/EbuR128Loudness.js";
export {
  type BeatVoiceClip,
  type OfflineMixOptions,
  type OfflineMixResult,
  renderOfflineMix,
} from "./audio/OfflineMixer.js";
export {
  type StemLayerKind,
  synthesizeSfxCue,
  synthesizeStemLayer,
} from "./audio/RageAudioSynth.js";
export {
  type AmbientToneKind,
  pickSoundKitKind,
  shapedNoiseMono,
  type SoundKitCueKind,
  sweptNoiseMono,
  type SynthesizedSoundKitHit,
  synthesizeAmbientToneStereo,
  synthesizeSoundKitHit,
} from "./audio/SoundKitSynth.js";
export {
  auditVoiceClipPcm,
  trimAndCushionSpeechMono,
  type VoiceAudioAuditReport,
  type VoiceAudioIssueCode,
} from "./audio/VoiceAudioAudit.js";
export {
  decodeWavToStereo,
  encodeWavMono16,
  encodeWavStereo16,
  type StereoAudioBuffer,
} from "./audio/WavCodec.js";
export {
  type MathSafeZoneDiagnostic,
  type MathSafeZoneLintOptions,
  type MathSafeZoneLintResult,
  runMathSafeZoneLinter,
} from "./lint/MathSafeZoneLinter.js";
export {
  type RetentionDiagnostic,
  type RetentionGateResult,
  runRetentionGate,
} from "./lint/RetentionGate.js";
export {
  type CompiledSand3dAssetBundle,
  computeSand3dRuntimeAssetId,
  DEFAULT_MAX_USDA_BYTES,
  resolveAndCompileSand3dAsset,
  SAND3D_DATASETS,
  type Sand3dAttributionRecord,
  type Sand3dDatasetShortId,
  type Sand3dSearchHit,
  type SearchSand3dOptions,
  searchSand3dHub,
} from "./sand3d/Sand3dHubClient.js";
export {
  type ConvertedSand3dJointInfo,
  convertSand3dUsdaToGlb,
  type UsdaToGlbConversionResult,
  type UsdaToGlbConvertOptions,
} from "./sand3d/UsdaToGlbConverter.js";
export {
  classifySand3dVaultDomain,
  mapSand3dDomainToCatalogCategory,
  SAND3D_VAULT_DOMAINS,
  type Sand3dPackEntryMeta,
  type Sand3dPackShardSummary,
  type Sand3dPackTocV1,
  type Sand3dPackVaultStats,
  type Sand3dVaultDomainId,
  type Sand3dVaultDomainSummary,
  sanitizeSand3dShardAssetId,
} from "./sand3d/Sand3dPackTypes.js";
export {
  applyVoiceReply,
  buildContextualStagePrompt,
  SCENE_SHAPE_LINES,
  buildStageRepairPrompt,
  type ClassifiedUniversalAiReply,
  classifyUniversalAiReply,
  extractScultaScriptFromReply,
  type PipelineStagePromptContext,
  type UniversalAiReplyKind,
  validateSceneDocumentPayload,
  validateStoryBriefPayload,
  validateWorldKitPayload,
} from "./pipeline/PipelineStageKit.js";
export {
  buildFlagshipShowcaseTemplates,
  type ShowcaseEpisodeTemplate,
} from "./showcase/flagshipEpisodes.js";
export { synthesizeDeterministicDraftSpeech } from "./tts/DraftSpeechSynth.js";
export { synthesizeKokoroNeuralInBrowser } from "./tts/KokoroBrowserTts.js";
export {
  KOKORO_VOICES,
  type KokoroVoiceId,
  selectKokoroVoiceForBeat,
} from "./tts/kokoroVoices.js";
export {
  expandRawScriptToSpokenText,
  KOKORO_VOCAB,
  type KokoroPhonemizedChunk,
  phonemesToKokoroTokenIds,
  phonemizeScriptForKokoro,
} from "./tts/KokoroG2p.js";

export * from "./intent/index.js";

export {
  type DirectedFilm,
  type DirectFilmOptions,
  type MainCharacterRef,
  directFilm,
  FilmDirectionError,
  fitNarrationToDuration,
  type NarrationFit,
} from "./director/DirectorBrain.js";
export { buildPacedWordMap, evaluateFraming, type FramingReport } from "./qa/FramingGate.js";

export { isLightSourceName, mixHex, resolveLightPlan } from "./director/LookResolver.js";
export { evaluateLighting, type FrameLightStats, type LightingReport, lightingBandForIntent, measureFrameLight } from "./qa/LightingGate.js";
export {
  type CompiledFilm,
  type CompileFilmOptions,
  buildFilmIr,
  compileFilm,
  type FilmCompileReport,
  hashFilmIr,
} from "./compiler/FilmCompiler.js";
export { createFilmSkeleton, environmentForIntent } from "./compiler/FilmSkeleton.js";
export { MUSIC_BY_MOOD, musicForMood } from "./registries/music.js";
export {
  buildFilm,
  draftIntentFromIdea,
  filmOptionsFromBody,
  intakeReportOf,
  slugFromTitle,
  type FilmRefusal,
  type FilmRequest,
  type FilmRequestSource,
  type FilmResult,
  inferWorldFromIdea,
} from "./compiler/FilmService.js";
export { buildFlagshipFilmIntent } from "./showcase/flagshipIntent.js";

export {
  buildFilmWithSculpts,
  hydrateScultaProps,
  type ScultaCompiler,
  type ScultaEngineLike,
  type ScultaFailure,
  type ScultaHydration,
  scultaCompilerFor,
} from "./compiler/ScultaPrepare.js";
export { estimateWordTimings, syllables, voicedSpan } from "./tts/wordTimingEstimate.js";
export { type LooseSceneConversion, normalizeLooseSceneReply } from "./pipeline/LooseSceneReply.js";
export { assessReadiness, buildRoundPrompt, mergeRoundReply, ROUND_BATCH, storedIntentOf, type AreaReadiness, type FilmReadiness, type RoundMerge, type ThingReadiness, type ThingStatus } from "./intent/BuildRounds.js";

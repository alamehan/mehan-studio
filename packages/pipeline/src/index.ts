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
export { cleanEngineTimings, readBeatTimingsFromDir } from "./tts/beatTimingsDisk.js";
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
  buildHeroAssetWithScultaSync,
  resolveExternalScultaCli,
  type ScultaBuildOptions,
  type ScultaBuildResult,
} from "./foundry/ScultaCliBridge.js";
export {
  classifyExternalAiJsonPayload,
  type MotionBankManifest,
  type MotionBankManifestEntry,
  MotionBankManifestSchema,
  parseMotionLibraryPayload,
  sanitizeMotionLibraryId,
} from "./asset-bank/MotionBank.js";
export {
  type LoadedWorkspaceMotionBank,
  loadWorkspaceMotionBankSync,
  removeLibraryFromWorkspaceMotionBankSync,
  resolveWorkspaceMotionBankDir,
  saveLibraryToWorkspaceMotionBankSync,
} from "./asset-bank/MotionBankFs.js";
export {
  type LoadedWorkspaceAssetBank,
  loadWorkspaceAssetBankSync,
  removeEntryFromWorkspaceAssetBankSync,
  resolveWorkspaceAssetBankDir,
  saveEntryToWorkspaceAssetBankSync,
} from "./asset-bank/LocalAssetBankFs.js";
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
  type AstDiagnostic,
  type AstGateResult,
  type CustomModuleKind,
  detectCustomModuleKind,
  runAstGate,
} from "./lint/AstGate.js";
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
export { bakeJoltPhysicsSpec } from "./physics/JoltBaker.js";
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
  byteShuffle4,
  byteUnshuffle4,
  compileSand3dBundleToPackItem,
  encodeSand3dPackBuffer,
  extractSand3dPackGlbFromFileSync,
  type LoadedSand3dPackHeader,
  readSand3dPackTocFromFileSync,
  SAND3D_PACK_HEADER_BYTES,
  SAND3D_PACK_MAGIC,
  type Sand3dPackCompressionCodec,
  trimGlbFloat32Mantissas,
  type UnpackedSand3dShardItem,
  writeSand3dPackFileAtomicSync,
} from "./sand3d/Sand3dPackCodec.js";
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
  buildCatalogEntryFromCompiledMeta,
  compileSand3dProgramOffline,
  type DnaSourcePayload,
  isLocalSand3dCompilerAvailableSync,
  persistBakedItemToDomainPackSync,
  readSand3dDnaBlockSync,
  resolveLocalBpyPythonExe,
  shutdownWarmSand3dCompilerDaemon,
  type WarmCompiledSand3dResult,
} from "./sand3d/Sand3dLocalCompilerBridge.js";
export {
  ensureSand3dVaultAssetBakedAsync,
  extractSand3dPackAssetGlbSync,
  extractSand3dPackAssetProxyOnlySync,
  extractSand3dPackRecordGlbSync,
  findSand3dPackEntryByOriginSync,
  getSand3dPackEntryByIdSync,
  getSand3dPackVaultStatsSync,
  getSand3dVaultCatalogEntryByIdSync,
  invalidateSand3dPackVaultCache,
  materializeDnaCatalogEntry,
  resolveSceneReferencedSand3dPackEntriesSync,
  resolveWorkspaceSand3dPacksDir,
  resolveWorkspaceSand3dVaultRoot,
  type Sand3dDnaCatalogItem,
  type Sand3dPackIndexedRecord,
  type SearchSand3dPackOptions,
  pickRelevantSand3dVaultMatch,
  searchSand3dPackVaultSync,
  writeSand3dGlobalIndexFileSync,
} from "./sand3d/Sand3dPackVault.js";
export {
  buildFlagshipShowcaseTemplates,
  type ShowcaseEpisodeTemplate,
} from "./showcase/flagshipEpisodes.js";
export {
  expandRawScriptToSpokenText,
  KOKORO_VOCAB,
  KOKORO_VOICES,
  type KokoroPhonemizedChunk,
  type KokoroVoiceId,
  phonemesToKokoroTokenIds,
  phonemizeScriptForKokoro,
  selectKokoroVoiceForBeat,
} from "./tts/KokoroG2p.js";
export {
  type SynthesizeKokoroNodeOptions,
  synthesizeKokoroNeuralNode,
} from "./tts/KokoroNodeTts.js";
export {
  COMMERCIAL_SAFE_VOICES,
  type LocalVoiceProfile,
  resolveCommercialVoiceProfile,
} from "./tts/KokoroPiperNode.js";
export {
  synthesizeDeterministicDraftSpeech,
  synthesizeOsDraftTts,
} from "./tts/OsDraftTts.js";
export {
  assertVoiceboxModelCommercialSafe,
  COMMERCIAL_VOICEBOX_MODELS,
  type VoiceboxModelSpec,
} from "./tts/VoiceboxBridge.js";

export * from "./intent/index.js";

export {
  buildPacedWordMap,
  evaluateFraming,
  type FramingGateOptions,
  type FramingIssue,
  type FramingReport,
  type FramingSample,
} from "./qa/FramingGate.js";
export { type CinematicPoint, type CinematicScore, scoreCinematic } from "./qa/CinematicScore.js";
export { autoHudForBeat, recipeById, resolveFilmLook, SHOT_RECIPES, type ShotRecipe } from "./director/Cinematography.js";

export { findBestCatalogMatch, resolveIntentProp, scoreCatalogMatch } from "./director/PropResolver.js";
export { installNounKit } from "./registries/nounKit/index.js";
export {
  type DirectedFilm,
  type DirectFilmOptions,
  type MainCharacterRef,
  directFilm,
  FilmDirectionError,
  fitNarrationToDuration,
  type NarrationFit,
  narrationPhraseStarts,
  vfxForBeat,
} from "./director/DirectorBrain.js";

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
export { loadScultaCompilerNode } from "./compiler/ScultaNode.js";
export { estimateWordTimings, syllables, voicedSpan } from "./tts/wordTimingEstimate.js";
export { type LooseSceneConversion, normalizeLooseSceneReply } from "./pipeline/LooseSceneReply.js";
export { assessReadiness, buildRoundPrompt, mergeRoundReply, ROUND_BATCH, storedIntentOf, type AreaReadiness, type FilmReadiness, type RoundMerge, type ThingReadiness, type ThingStatus } from "./intent/BuildRounds.js";

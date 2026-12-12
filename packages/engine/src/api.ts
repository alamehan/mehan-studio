export {
  clearCustomMotionClips,
  registerCustomCatalogProps,
  registerCustomMotionLibraries,
} from "@mehan-studio/assets-core";
export { CUT_TRANSITION_WINDOW, evaluateCameraAt, type SolvedCameraPose } from "./camera/CameraSolver.js";
export {
  type LoadEpisodeOptions,
  type StageInitOptions,
  type StageMemoryStats,
  StageRuntime,
} from "./core/StageRuntime.js";
export {
  type ActivePropVfxCue,
  evaluateMechanicalVibrationOffset,
  PropMicroVfxSystem,
} from "./fx/PropMicroVfx.js";
export { StageAtmosphereFx } from "./fx/StageAtmosphereFx.js";
export {
  type CanvasSafeZoneSpec,
  type CaptionLayoutOptions,
  type CaptionPillChunk,
  computeCaptionChunks,
  estimateTextWidthPx,
  getCanvasSafeZoneSpec,
  type RectPx,
  type ResolvedHudOverlayItem,
  type ResolvedInfographicHudItem,
  rectsIntersectPx,
  renderHudCanvasAt,
} from "./hud/CaptionHudLayer.js";
export {
  type BrandOverlaySpec,
  CAPTION_PRESET_IDS,
  CAPTION_PRESETS,
  type CaptionPosition,
  type CaptionPresetId,
  type CaptionPresetSpec,
  type CaptionRenderMode,
  isWatermarkVisible,
  presetAnchorY,
  presetDisplayText,
  presetFontPx,
  type WatermarkPosition,
  type WatermarkSpec,
  watermarkRect,
} from "./hud/BrandOverlay.js";
export {
  clamp01,
  type DirectorEaseName,
  easeDirector,
  evaluateAction3Phase,
  evaluateBlink01,
  evaluateVisemeShape,
  type KeyframeStop,
  keyDirector,
  settleDirector,
  squashStretchScale,
  type VisemeMouthShape,
} from "./math/AnimationDirectorKinematics.js";
export {
  deterministicWave,
  DisposablePool,
  type GpuDisposable,
  statelessRand01,
} from "./math/DeterministicRng.js";
export {
  type EvaluatedMotionClipState,
  evaluateMotionClipsAt,
  evaluateMotionEase,
  mapNormalizedRoleValue,
  type ScheduledMotionClipAction,
  sampleMotionTrackAt,
} from "./math/MotionClipEvaluator.js";
export {
  evaluateObjectMotionsAt,
  type ObjectMotionTransformDelta,
  type ScheduledObjectActionMotion,
} from "./math/ObjectMotionEvaluator.js";
export {
  evaluateActorSpringImpulse,
  evaluateHudSpringPop,
  evaluateVehicleChugBounce,
  type SpringScaleOffset,
} from "./math/SpringBounceKinematics.js";
export {
  type NamedSocketSpec,
  type SolvedEntityPlacement,
  type SolvedSceneLayout,
  solveActPlacements,
  solveScenePlacements,
} from "./placement/SocketSolver.js";
export {
  InfiniteHorizonDome,
  type InfiniteHorizonDomeOptions,
} from "./world/InfiniteHorizonDome.js";
export {
  buildDiegeticSignboard3D,
  buildSurfaceDecal3D,
  buildVolumetricGodRays,
  createPainterlyFoliageGeometry,
  getPainterlyFoliageTexture,
} from "./world/StorybookPrimitives.js";
export {
  type CompiledWorldKitResult,
  compileWorldKitToGroup,
} from "./world/WorldKitCompiler.js";
export {
  applyStylizedPbrToMaterial,
  getStylizedPbrTextures,
  type StylizedPbrTextureSet,
  type StylizedSurfaceKind,
} from "./materials/StylizedPbrTextures.js";
export { StylePostProcessor } from "./post/StylePostProcessor.js";
export {
  type BuildCustomGlbActorOptions,
  CustomGlbActorRig,
  type StageCastActor,
} from "./rig/CustomGlbActorRig.js";
export {
  ExpressiveFaceOverlay,
  type ExpressiveFaceUpdateInput,
  inferExpressionFromClip,
} from "./rig/ExpressiveFaceOverlay.js";
export {
  applyRetargetedCharacterPresetToGlb,
  applySpeechAndLookAtToGlb,
  computeAxisAlignmentSign,
  resolveActualHumanoidJointId,
  retargetMehanRigPoseToHumanoidJoints,
} from "./rig/HumanoidRigRetargeter.js";
export {
  type BuildRigOptions,
  evaluateMehanRigPoseStatic,
  MehanRig,
  type PoseEvalInput,
  type RigJointPose,
} from "./rig/MehanRig.js";
export {
  createSandboxContext,
  type MountedCustomBeat,
  type MountedCustomProp,
} from "./sandbox/CustomHost.js";
export { type LoadedTakeTrack, TakePlayer } from "./takes/TakePlayer.js";
export { type ClayDropSample, evaluateClayDropAt } from "./transitions/ClayDrop.js";
export {
  type ArticulatedGlbInstance,
  type ArticulatedJointSpec,
  applyObjectCutawayPlane,
  getOrParseCatalogGlbTemplate,
  getRawGlbBytesForAssetSync,
  hasRegisteredGlbAsset,
  instantiateArticulatedGlb,
  type ParsedGlbTemplate,
  type ParsedPracticalLightSpec,
  type PartTransformOverride,
  type PropCutawayConfig,
  type PropXrayConfig,
  parseGlbToTemplateSync,
  registerExternalGlbBytes,
  registerGlbProvider,
  registerExternalGlbProxyBytes,
  resolveSand3dRuntimeAssetId,
  resolveScultaRuntimeAssetId,
  externalPropAsset,
  type ExternalPropAsset,
} from "./world/ArticulatedGlb.js";
export {
  type BuiltCatalogProp,
  type BuiltEnvironment,
  buildCatalogPropObject,
  buildEnvironmentWorld,
  type EnvironmentStageBounds,
  type EnvironmentStageZone,
  type EnvironmentZoneKind,
  getActWallBoxes,
  getEnvironmentStageZones,
  getEnvironmentWallBoxes,
} from "./world/KitbashCore.js";
export {
  type EvaluatedSplineSample,
  evaluateWorldSplineAt,
} from "./world/WorldSplineEvaluator.js";

export { addMotivatedPracticals, applyGroundTint, applyLightPlanToRig, applyWetGround } from "./lighting/LightPlanApplier.js";
export { roomInteriorBounds } from "./camera/FitCameraSolver.js";
export {
  DEFAULT_VIDEO_CODECS,
  type FinalRenderAudio,
  type FinalRenderFormat,
  type FinalRenderOptions,
  type FinalRenderProgress,
  type FinalRenderResult,
  GOP_SECONDS,
  deserializeDecoderConfig,
  runFinalRender,
  serializeDecoderConfig,
} from "./export/FinalRenderSession.js";
export {
  IndexedDbRenderPacketStore,
  MemoryRenderPacketStore,
  type RenderMeta,
  type RenderPacketStore,
  type StoredDecoderConfig,
  type StoredPacket,
  decodePacketBlob,
  encodePacketBlob,
} from "./export/RenderPacketStore.js";
export { crc32, encodeWav16, StoreZipWriter } from "./export/StoreZipWriter.js";

export {
  buildInteriorDressing,
  dressingPieceBox,
  type InteriorDressingPlan,
  type InteriorRoomType,
  interiorDressingObstacleBoxes,
  planInteriorDressing,
} from "./world/InteriorDresser.js";
export { foliageAvoidZones, getActSceneryBoxes, getEnvironmentSceneryBoxes, getEnvironmentStructureBoxes } from "./world/KitbashCore.js";
export { interiorFinishWallBoxes, planWorldKitFoliage, worldKitFoliageObstacleBoxes } from "./world/WorldKitCompiler.js";
export {
  catalogGlbLibrary,
  ensureCatalogGlbLibrary,
  installCatalogGlbLibrary,
  isCatalogGlbLibraryReady,
} from "./world/catalogGlbLibrary.js";

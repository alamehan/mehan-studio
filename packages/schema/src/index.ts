export {
  type BrandConfig,
  BrandConfigSchema,
  type ChannelBrand,
  ChannelBrandSchema,
} from "./brand.schema.js";
export {
  type PhysicsBakeSpecV1,
  PhysicsBakeSpecV1Schema,
  PhysicsBodySpecSchema,
  PhysicsImpulseSpecSchema,
  Vec3TupleSchema,
} from "./physics-spec.schema.js";
export {
  type BakedTrackRef,
  BakedTrackRefSchema,
  BeatSchema,
  type CameraKeyframe,
  CameraKeyframeSchema,
  type SceneBeat,
  SceneDocumentBaseSchema,
  type SceneDocumentV1,
  SceneDocumentV1Schema,
  type SemanticPlacement,
  SemanticPlacementSchema,
} from "./scene.schema.js";
export {
  computeSceneSha256,
  LockedPathError,
  normalizeScenePath,
  type PatchSceneOptions,
  type PatchSceneResult,
  patchSceneDocument,
  SceneConflictError,
  type ScenePatchOperation,
  sha256Utf8Hex,
} from "./scene-patcher.js";
export {
  type ActiveContext,
  ActiveContextSchema,
  NormalizedPoint2DSchema,
  type SelectionDocument,
  SelectionDocumentSchema,
  SketchStrokeAnnotationSchema,
} from "./selection.schema.js";
export {
  type MaterialRole,
  MaterialRoleSchema,
  type StylePackManifest,
  StylePackManifestSchema,
  StylePackParamSchema,
} from "./style-pack.schema.js";
export {
  type DecodedTakeBuffer,
  decodeTakeBuffer,
  encodeTakeBuffer,
  type SampledTransform,
  sampleTakeEntityAt,
  type TakeBufferInput,
  type TakeEntityDescriptor,
  TakeEntityDescriptorSchema,
  type TakeEntityKind,
  TakeEntityKindSchema,
} from "./take-buffer.js";
export {
  type AnchorResolutionWarning,
  type ResolvedTimeAnchor,
  resolveTimeAnchor,
  SecTimeAnchorSchema,
  type TimeAnchor,
  TimeAnchorSchema,
  WordTimeAnchorSchema,
} from "./time-anchor.js";
export {
  type AlignedSpokenWord,
  type BeatWordMap,
  BeatWordMapSchema,
  type DualTokenSegment,
  type EpisodeWordMap,
  EpisodeWordMapSchema,
  formatWordDigest,
  mapSpokenToDisplaySegments,
  parseDualTokenScript,
  type WordTimingUnit,
  WordTimingUnitSchema,
} from "./word-map.schema.js";

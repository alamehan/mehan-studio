import {
  computeCaptionChunks,
  evaluateCameraAt,
  getCanvasSafeZoneSpec,
  getEnvironmentStageZones,
  getEnvironmentWallBoxes,
  rectsIntersectPx,
  solveActPlacements,
} from "@mehan-studio/engine";
import { findCatalogProp, findMotionClipById } from "@mehan-studio/assets-core";
import {
  type EpisodeWordMap,
  resolveActiveSceneActAtTime,
  resolveEffectiveSceneActs,
  resolveTimeAnchor,
  type SceneDocumentV1,
} from "@mehan-studio/schema";
import * as THREE from "three";

export interface MathSafeZoneDiagnostic {
  severity: "error" | "warn";
  code:
    | "FLOATING_OR_SINKING_PROP"
    | "PROP_INTERSECTION"
    | "CAMERA_FACE_OCCLUDED"
    | "SUBJECT_OUT_OF_FRUSTUM"
    | "CAPTION_SAFE_ZONE_OVERFLOW"
    | "ANCHOR_SYNC"
    | "ENVIRONMENT_ZONE_VIOLATION"
    | "BIOME_REALM_MISMATCH"
    | "BROKEN_SEATING_RELATION"
    | "NON_LOOP_CLIP_STARVATION"
    | "CAMERA_SCALP_OVERHEAD";
  message: string;
  targetId?: string;
}

export interface MathSafeZoneLintOptions {
  /**
   * Optional override used in tests to simulate un-clamped caption width against platform exclusion rails.
   */
  overrideMaxCaptionInnerWidthPx?: number;
}

export interface MathSafeZoneLintResult {
  ok: boolean;
  elapsedMs: number;
  diagnostics: MathSafeZoneDiagnostic[];
}

function buildFallbackWordMap(scene: SceneDocumentV1): EpisodeWordMap {
  let cursor = 0;
  const beats = scene.beats.map((b) => {
    const tokens = b.rawScript
      .trim()
      .split(/\s+/)
      .filter((w) => w.length > 0);
    const dur = Math.max(1.2, tokens.length * 0.34);
    const startSec = cursor;
    const endSec = cursor + dur;
    cursor = endSec;
    return {
      beatId: b.id,
      speaker: b.speaker,
      startSec,
      endSec,
      words: tokens.map((w, idx) => ({
        index: idx,
        display: w,
        spoken: w,
        spokenWordCount: 1,
        startSec: startSec + idx * 0.34,
        endSec: startSec + (idx + 1) * 0.34,
      })),
    };
  });
  return {
    schemaVersion: 1,
    episodeSlug: scene.episodeSlug,
    totalDurationSec: Math.max(cursor, 5),
    beats,
  };
}

function segmentIntersectsBox(p0: THREE.Vector3, p1: THREE.Vector3, box: THREE.Box3): boolean {
  const dir = p1.clone().sub(p0);
  const len = dir.length();
  if (len < 1e-4) return false;
  dir.divideScalar(len);
  const ray = new THREE.Ray(p0, dir);
  const hit = new THREE.Vector3();
  if (!ray.intersectBox(box, hit)) return false;
  const hitDist = p0.distanceTo(hit);
  return hitDist > 0.04 && hitDist < len - 0.04;
}

/**
 * Deterministic `<25ms` zero-token 3D spatial math, camera raycast occlusion, and pixel safe-zone linter (Gate 1).
 */
export function runMathSafeZoneLinter(
  scene: SceneDocumentV1,
  providedWordMap?: EpisodeWordMap,
  options: MathSafeZoneLintOptions = {},
): MathSafeZoneLintResult {
  const t0 = performance.now();
  const diagnostics: MathSafeZoneDiagnostic[] = [];
  const wordMap = providedWordMap ?? buildFallbackWordMap(scene);
  const acts = resolveEffectiveSceneActs(scene, wordMap);
  const isMultiScene = scene.scenes.length > 0;

  // 1 & 2. Per-Scene-Act 3D spatial grounding & AABB collision checks (`scenes[]` never collide across different acts!)
  for (const act of acts) {
    const layout = solveActPlacements(scene, act, 0);
    const actPrefix = isMultiScene ? `[${act.id}] ` : "";

    for (const propSpec of act.props) {
      const solved = layout.entities.get(propSpec.id);
      if (!solved) continue;

      if (solved.expectedSupportY !== null) {
        const deltaY = Math.abs(solved.worldBox.min.y - solved.expectedSupportY);
        if (deltaY > 0.025) {
          diagnostics.push({
            severity: "error",
            code: "FLOATING_OR_SINKING_PROP",
            targetId: propSpec.id,
            message: `${actPrefix}Prop '${propSpec.id}' bottom Y (${solved.worldBox.min.y.toFixed(2)}m) deviates from support surface (${solved.expectedSupportY.toFixed(2)}m).`,
          });
        }
      } else if (propSpec.placement.mode === "manual") {
        const minY = solved.worldBox.min.y;
        let supported = Math.abs(minY) <= 0.04;
        if (!supported && minY > 0) {
          for (const [otherId, other] of layout.entities) {
            if (otherId === propSpec.id || other.visible === false) continue;
            const xzOverlap =
              solved.worldBox.min.x < other.worldBox.max.x &&
              solved.worldBox.max.x > other.worldBox.min.x &&
              solved.worldBox.min.z < other.worldBox.max.z &&
              solved.worldBox.max.z > other.worldBox.min.z;
            if (xzOverlap && Math.abs(minY - other.worldBox.max.y) <= 0.05) {
              supported = true;
              break;
            }
          }
        }
        if (minY < -0.03 || !supported) {
          diagnostics.push({
            severity: "error",
            code: "FLOATING_OR_SINKING_PROP",
            targetId: propSpec.id,
            message:
              minY < -0.03
                ? `${actPrefix}Manual prop '${propSpec.id}' sinks below ground (minY=${minY.toFixed(2)}m).`
                : `${actPrefix}Manual prop '${propSpec.id}' floats unsupported in mid-air at y=${minY.toFixed(2)}m.`,
          });
        }
      }
    }

    const placedList = [...layout.entities.values()].filter(
      (e) => e.mode !== "hold" && e.visible !== false,
    );
    for (let i = 0; i < placedList.length; i += 1) {
      for (let j = i + 1; j < placedList.length; j += 1) {
        const a = placedList[i]!;
        const b = placedList[j]!;
        if (a.carrierId === b.id || b.carrierId === a.id) continue;
        const stackedVertically =
          Math.abs(a.worldBox.min.y - b.worldBox.max.y) <= 0.03 ||
          Math.abs(b.worldBox.min.y - a.worldBox.max.y) <= 0.03;
        if (stackedVertically) continue;

        const inter = a.worldBox.clone().intersect(b.worldBox);
        if (!inter.isEmpty()) {
          const size = new THREE.Vector3();
          inter.getSize(size);
          if (size.x > 0.03 && size.y > 0.03 && size.z > 0.03) {
            diagnostics.push({
              severity: "error",
              code: "PROP_INTERSECTION",
              targetId: `${a.id}<->${b.id}`,
              message: `${actPrefix}Spatial collision detected between '${a.id}' and '${b.id}' (overlap ${size.x.toFixed(2)}x${size.y.toFixed(2)}x${size.z.toFixed(2)}m).`,
            });
          }
        }
      }
    }

    // 2b. Semantic Environment Zone & Biome Realm Validation (blocks cafes on asphalt, boats on wooden piers, washing machines on grass islands!)
    const envBounds = getEnvironmentStageZones(act.environment.builder);
    const INDOOR_ONLY_ASSETS = new Set([
      "washing-machine",
      "kitchen-stove",
      "cozy-bed",
      "wooden-door",
      "tall-bookshelf",
      "desktop-monitor",
    ]);
    const isVehicleLike = (assetId: string): boolean =>
      /(sedan|car|truck|bus|tank|train|locomotive|bicycle|bike|scooter|motorcycle|cart)/i.test(assetId);
    const isWatercraftLike = (assetId: string): boolean =>
      /(sailboat|rowboat|boat|ship|canoe|kayak|yacht|ferry|raft)/i.test(assetId);

    for (const propSpec of act.props) {
      const solved = layout.entities.get(propSpec.id);
      if (!solved || solved.mode !== "ground" || solved.visible === false) continue;
      const assetKey =
        propSpec.source.type === "catalog"
          ? propSpec.source.assetId
          : propSpec.source.type === "sand3d"
            ? `${propSpec.source.query} ${propSpec.source.entryId ?? ""}`
            : propSpec.id;
      const [px, , pz] = solved.position;

      // Biome realm mismatch: indoor appliances/doors cannot sit outdoors on open terrain
      if (!envBounds.isIndoor && INDOOR_ONLY_ASSETS.has(assetKey)) {
        diagnostics.push({
          severity: "error",
          code: "BIOME_REALM_MISMATCH",
          targetId: propSpec.id,
          message: `${actPrefix}Indoor-only asset '${assetKey}' ('${propSpec.id}') cannot be placed outdoors in '${act.environment.builder}'.`,
        });
      }

      // Coastal pier vs watercraft check: boats must stay in open_water clear of wooden pier deck!
      if (act.environment.builder === "coastal_water" && isWatercraftLike(assetKey)) {
        const pier = envBounds.zones.find((z) => z.kind === "pier_deck");
        if (
          pier &&
          px >= pier.minX - 0.25 &&
          px <= pier.maxX + 0.25 &&
          pz >= pier.minZ - 0.35 &&
          pz <= pier.maxZ + 0.35
        ) {
          diagnostics.push({
            severity: "error",
            code: "ENVIRONMENT_ZONE_VIOLATION",
            targetId: propSpec.id,
            message: `${actPrefix}Watercraft '${propSpec.id}' overlaps the wooden pier deck (${px.toFixed(2)}, ${pz.toFixed(2)}). Move it into open water (z < -1.8 or x > 3.2).`,
          });
        }
      }

      // Diorama island platform overhang check
      if (act.environment.builder === "diorama_island") {
        if (
          px < envBounds.safeStageMinX ||
          px > envBounds.safeStageMaxX ||
          pz < envBounds.safeStageMinZ ||
          pz > envBounds.safeStageMaxZ
        ) {
          diagnostics.push({
            severity: "error",
            code: "ENVIRONMENT_ZONE_VIOLATION",
            targetId: propSpec.id,
            message: `${actPrefix}Prop '${propSpec.id}' at (${px.toFixed(2)}, ${pz.toFixed(2)}) overhangs the safe diorama_island turf bounds.`,
          });
        }
      }

      // Road lane obstruction check (warn on static furniture like cafe tables placed squarely in the middle of asphalt traffic)
      if (
        act.environment.builder === "exterior_road" &&
        !isVehicleLike(assetKey) &&
        /(table|desk|chair|bench|espresso|mug|sofa|lamp|bookshelf|pot)/i.test(assetKey) &&
        Math.abs(px) < 4.2
      ) {
        diagnostics.push({
          severity: "error",
          code: "ENVIRONMENT_ZONE_VIOLATION",
          targetId: propSpec.id,
          message: `${actPrefix}Non-vehicle furniture '${propSpec.id}' (${assetKey}) sits inside the asphalt traffic lane (x=${px.toFixed(2)}). Move it onto the sidewalk (|x| >= 5.2).`,
        });
      }
    }

    // 2c. Broken Seating / Held-Prop Choreography Check (e.g. typing on air 1.5m away from desk or holding mug while two-hand typing)
    const actBeatSet = new Set(act.beatIds);
    for (const beat of scene.beats) {
      if (isMultiScene && !actBeatSet.has(beat.id)) continue;
      const wb = wordMap.beats.find((b) => b.beatId === beat.id);
      const beatDur = wb ? Math.max(0.5, wb.endSec - wb.startSec) : 3.2;
      for (const action of beat.actions) {
        const actorEnt = layout.entities.get(action.actorId);
        if (action.clip === "sit_work" && actorEnt) {
          const nearbyDesk = [...layout.entities.values()].some(
            (e) =>
              e.kind === "prop" &&
              /(desk|table|workbench)/i.test(
                act.props.find((p) => p.id === e.id)?.source.type === "catalog"
                  ? (act.props.find((p) => p.id === e.id)?.source as { assetId: string }).assetId
                  : e.id,
              ) &&
              Math.hypot(e.position[0] - actorEnt.position[0], e.position[2] - actorEnt.position[2]) <=
                1.25,
          );
          if (!nearbyDesk) {
            diagnostics.push({
              severity: "warn",
              code: "BROKEN_SEATING_RELATION",
              targetId: action.actorId,
              message: `${actPrefix}Actor '${action.actorId}' performs 'sit_work' without a desk/table within 1.25m.`,
            });
          }
          const holdsProp = act.props.some(
            (p) => p.placement.mode === "hold" && p.placement.actorId === action.actorId,
          );
          if (holdsProp) {
            diagnostics.push({
              severity: "warn",
              code: "BROKEN_SEATING_RELATION",
              targetId: action.actorId,
              message: `${actPrefix}Actor '${action.actorId}' holds a prop while performing two-handed 'sit_work'. Place the mug on the desk instead.`,
            });
          }
        }
        const libClip = findMotionClipById(action.clip);
        if (libClip && !libClip.loop && libClip.durationSec + 0.5 < beatDur) {
          diagnostics.push({
            severity: "warn",
            code: "NON_LOOP_CLIP_STARVATION",
            targetId: action.actorId,
            message: `${actPrefix}Non-looping clip '${libClip.id}' (${libClip.durationSec}s) ends before beat '${beat.id}' (${beatDur.toFixed(1)}s); actor will auto-blend back to idle.`,
          });
        }
      }
    }
    void findCatalogProp;
  }

  // 3. Camera frustum & wall/prop face-occlusion raycast check across all cameraTrack keyframes
  const safeSpec = getCanvasSafeZoneSpec(scene.canvasFormat);
  const aspect = safeSpec.widthPx / safeSpec.heightPx;
  const testCam = new THREE.PerspectiveCamera(38, aspect, 0.1, 140);

  for (const kf of scene.cameraTrack) {
    const anchorRes = resolveTimeAnchor(kf.at, wordMap);
    if (anchorRes.warning === "MISSING_BEAT_FALLBACK" || anchorRes.warning === "WORD_INDEX_CLAMPED") {
      diagnostics.push({
        severity: "warn",
        code: "ANCHOR_SYNC",
        targetId: kf.id,
        message: `Camera keyframe '${kf.id}' resolved with anchor warning '${anchorRes.warning}'. Re-run 'mstudio align'.`,
      });
    }

    const { activeAct, actLocalSec } = resolveActiveSceneActAtTime(scene, wordMap, anchorRes.sec);
    const layout = solveActPlacements(scene, activeAct, actLocalSec);
    const wallBoxes = getEnvironmentWallBoxes(activeAct.environment.builder);

    const camPose = evaluateCameraAt({
      scene,
      wordMap,
      layout,
      timeSec: anchorRes.sec,
      wallBoxes,
    });

    testCam.position.copy(camPose.position);
    testCam.fov = camPose.fovDeg;
    testCam.aspect = aspect;
    testCam.updateProjectionMatrix();
    testCam.lookAt(camPose.target);
    testCam.updateMatrixWorld(true);

    // Determine primary subject to inspect (preset subjectId or active speaking actor)
    const activeBeat = wordMap.beats.find(
      (b) => anchorRes.sec >= b.startSec && anchorRes.sec <= b.endSec,
    );
    const subjectId =
      kf.framing.kind === "preset"
        ? kf.framing.subjectId
        : activeBeat?.speaker.startsWith("actor:")
          ? activeBeat.speaker.slice("actor:".length)
          : scene.cast[0]?.id;

    if (subjectId) {
      const subj = layout.entities.get(subjectId);
      if (subj && subj.visible !== false) {
        const headRatio = subj.kind === "actor" ? (subj.isSeated ? 0.84 : 0.91) : 0.6;
        const headPoint = new THREE.Vector3(
          subj.position[0],
          subj.position[1] + subj.dimensions[1] * subj.scale * headRatio,
          subj.position[2],
        );

        // Frustum visibility check
        const ndc = headPoint.clone().project(testCam);
        if (ndc.z < -1 || ndc.z > 1 || Math.abs(ndc.x) > 0.96 || Math.abs(ndc.y) > 0.96) {
          diagnostics.push({
            severity: "error",
            code: "SUBJECT_OUT_OF_FRUSTUM",
            targetId: kf.id,
            message: `Subject '${subjectId}' projects outside camera frustum in keyframe '${kf.id}' (NDC ${ndc.x.toFixed(2)}, ${ndc.y.toFixed(2)}).`,
          });
        }

        // Raycast line-of-sight against room walls & non-subject tall props (exempting subject's own surface carrier)
        const occludedByWall = wallBoxes.some((wb) =>
          segmentIntersectsBox(camPose.position, headPoint, wb),
        );
        let occludedByPropId: string | null = null;
        if (!occludedByWall) {
          for (const [entId, ent] of layout.entities) {
            if (
              entId === subjectId ||
              ent.mode === "hold" ||
              ent.visible === false ||
              entId === subj.carrierId ||
              ent.carrierId === subjectId
            ) {
              continue;
            }
            if (segmentIntersectsBox(camPose.position, headPoint, ent.worldBox)) {
              occludedByPropId = entId;
              break;
            }
          }
        }

        if (occludedByWall || occludedByPropId) {
          diagnostics.push({
            severity: "error",
            code: "CAMERA_FACE_OCCLUDED",
            targetId: kf.id,
            message: occludedByWall
              ? `Camera '${kf.id}' line of sight to '${subjectId}' is blocked by an environment wall.`
              : `Camera '${kf.id}' line of sight to '${subjectId}' is occluded by '${occludedByPropId}'.`,
          });
        }
      }
    }
  }

  // 4. Pixel-exact Safe-Zone Caption Overlap Check (across 9:16, 16:9, 1:1 & Indonesian long words)
  const chunks =
    scene.captionStyle === "none"
      ? []
      : computeCaptionChunks(wordMap, {
          canvasFormat: scene.canvasFormat,
          overrideMaxInnerWidthPx: options.overrideMaxCaptionInnerWidthPx,
        });

  for (const chunk of chunks) {
    const box = chunk.boundingBoxPx;
    if (box.x < 0 || box.x + box.width > safeSpec.widthPx || box.y < 0 || box.y + box.height > safeSpec.heightPx) {
      diagnostics.push({
        severity: "error",
        code: "CAPTION_SAFE_ZONE_OVERFLOW",
        targetId: box.id,
        message: `Caption pill '${box.id}' overflows ${scene.canvasFormat} viewport (${box.x}..${box.x + box.width}px).`,
      });
      continue;
    }

    for (const excl of safeSpec.exclusionBoxes) {
      if (rectsIntersectPx(box, excl)) {
        diagnostics.push({
          severity: "error",
          code: "CAPTION_SAFE_ZONE_OVERFLOW",
          targetId: box.id,
          message: `Caption pill '${box.id}' (${box.x}..${box.x + box.width}px) collides with '${excl.id}' exclusion zone.`,
        });
      }
    }
  }

  const hasError = diagnostics.some((d) => d.severity === "error");
  return {
    ok: !hasError,
    elapsedMs: Number((performance.now() - t0).toFixed(3)),
    diagnostics,
  };
}

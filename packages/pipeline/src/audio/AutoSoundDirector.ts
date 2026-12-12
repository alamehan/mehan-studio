import {
  findCharacterMotionPreset,
  resolveCharacterMotionClipId,
} from "@mehan-studio/assets-core";
import {
  type EpisodeWordMap,
  type ObjectActionMotion,
  resolveEffectiveSceneActs,
  resolveTimeAnchor,
  type SceneDocumentV1,
} from "@mehan-studio/schema";
import { type AmbientToneKind, pickSoundKitKind } from "./SoundKitSynth.js";

function mapObjectMotionToCueKind(
  motion: ObjectActionMotion,
): "impact" | "whoosh" | "tick" | "shimmer" | "riser" {
  switch (motion) {
    case "drop_bounce":
    case "shake_impact":
    case "tip_over":
    case "fall":
    case "bounce":
    case "shatter":
      return "impact";
    case "tilt_reveal":
      return "shimmer";
    case "rise_up":
      return "riser";
    case "wobble_alert":
    case "hop_attention":
      return "tick";
    case "pop_in":
    case "slide_in":
    case "spin_once":
    default:
      return "whoosh";
  }
}

export interface PlannedSoundCue {
  beatId: string;
  atSec: number;
  sfxId: string;
  gainDb: number;
  source: "manual" | "auto";
}

export interface EffectiveSoundPlan {
  ambientTone: AmbientToneKind;
  cues: PlannedSoundCue[];
}

export function resolveEffectiveAmbientTone(scene: SceneDocumentV1): AmbientToneKind {
  const explicit = scene.music.ambientTone;
  if (explicit && explicit !== "auto") {
    return explicit;
  }

  const primaryEnv = scene.scenes[0]?.environment ?? scene.environment;
  const mood = primaryEnv.lightMood;
  const builder = primaryEnv.builder;

  if (mood === "practical_night" || mood === "dusk" || builder === "planet_surface") {
    return "night";
  }
  if (
    builder === "coastal_water" ||
    builder === "open_horizon" ||
    builder === "diorama_island" ||
    builder === "forest_clearing" ||
    builder === "exterior_road" ||
    builder === "exterior_trench"
  ) {
    return "wind";
  }
  return "room";
}

/**
 * Automatically derives frame-accurate `sound_kit` hit-points from visual stage actions
 * (camera cuts, `clay_drop` landings, actor gestures, articulated `propActions`, `hudOverlays`,
 * and climax reveals) while preserving 100% manual creator authority (`beat.sfxCues`, `beat.sfxMode`,
 * `scene.music.autoSfx`).
 */
export function deriveEffectiveSoundPlan(
  scene: SceneDocumentV1,
  wordMap: EpisodeWordMap,
): EffectiveSoundPlan {
  const ambientTone = resolveEffectiveAmbientTone(scene);
  const globalAutoEnabled = scene.music.autoSfx !== false;
  const manualCues: PlannedSoundCue[] = [];

  for (const beat of scene.beats) {
    if (beat.sfxMode === "muted") continue;
    for (const cue of beat.sfxCues) {
      const atSec = resolveTimeAnchor(cue.at, wordMap).sec;
      manualCues.push({
        beatId: beat.id,
        atSec,
        sfxId: cue.sfxId,
        gainDb: cue.gainDb,
        source: "manual",
      });
    }
  }

  if (!globalAutoEnabled) {
    return {
      ambientTone,
      cues: manualCues.sort((a, b) => a.atSec - b.atSec),
    };
  }

  // Silence-drop windows suppress automatic risers/whooshes inside the dramatic pre-word hush
  const silenceWindows: Array<[number, number]> = [];
  for (const beat of scene.beats) {
    if (beat.silenceDropBeforeWordIndex === undefined) continue;
    const bm = wordMap.beats.find((b) => b.beatId === beat.id);
    const w = bm?.words[beat.silenceDropBeforeWordIndex];
    if (w && w.startSec >= 0.25) {
      silenceWindows.push([w.startSec - 0.28, w.startSec + 0.02]);
    }
  }
  const overlapsSilenceDrop = (
    sec: number,
    cueKind: "impact" | "whoosh" | "tick" | "shimmer" | "riser" | "splash" = "tick",
  ): boolean => {
    const preSec = cueKind === "riser" ? 1.32 : cueKind === "whoosh" ? 0.38 : 0.04;
    const tailSec = cueKind === "riser" ? 0.04 : cueKind === "shimmer" ? 0.75 : 0.36;
    const cueStart = sec - preSec;
    const cueEnd = sec + tailSec;
    return silenceWindows.some(([ws, we]) => cueEnd >= ws && cueStart <= we);
  };

  const autoCandidates: PlannedSoundCue[] = [];
  const firstBeatId = scene.beats[0]?.id ?? "b01";
  const beatModeMap = new Map(scene.beats.map((b) => [b.id, b.sfxMode ?? "auto"]));
  const findBeatIdAtSec = (sec: number): string => {
    for (const bm of wordMap.beats) {
      if (sec >= bm.startSec - 0.05 && sec <= bm.endSec + 0.35) {
        return bm.beatId;
      }
    }
    return firstBeatId;
  };
  const isBeatAutoAllowed = (beatId: string): boolean => {
    const mode = beatModeMap.get(beatId) ?? "auto";
    return mode === "auto";
  };

  // 1. Intro `clay_drop` landing thud (`0.26s` exact visual ground impact frame!)
  if (scene.introTransition === "clay_drop" && isBeatAutoAllowed(firstBeatId)) {
    const landingSec = 0.26;
    if (!overlapsSilenceDrop(landingSec, "impact")) {
      autoCandidates.push({
        beatId: firstBeatId,
        atSec: landingSec,
        sfxId: "impact",
        gainDb: -7.5,
        source: "auto",
      });
    }
  }

  // 2a. Multi-Scene Act transitions (`scenes[1..N]`): frame-aligned scene transition whoosh/splash/shimmer
  const acts = resolveEffectiveSceneActs(scene, wordMap);
  for (let aIdx = 1; aIdx < acts.length; aIdx += 1) {
    const act = acts[aIdx]!;
    const cutSec = act.startSec;
    if (cutSec <= 0.15 || cutSec >= wordMap.totalDurationSec - 0.15) continue;
    const ownerBeat = findBeatIdAtSec(cutSec);
    const actSfx =
      act.environment.builder === "coastal_water"
        ? "splash"
        : act.transition === "flash_cut"
          ? "shimmer"
          : "whoosh";
    if (!isBeatAutoAllowed(ownerBeat) || overlapsSilenceDrop(cutSec, actSfx)) continue;
    autoCandidates.push({
      beatId: ownerBeat,
      atSec: cutSec,
      sfxId: actSfx,
      gainDb: -7.2,
      source: "auto",
    });
  }

  // 2b. Camera cuts (`cameraTrack[1..N]`): peak-aligned `whoosh` landing right on the cut
  for (let c = 1; c < scene.cameraTrack.length; c += 1) {
    const kf = scene.cameraTrack[c]!;
    const cutSec = resolveTimeAnchor(kf.at, wordMap).sec;
    if (cutSec <= 0.15 || cutSec >= wordMap.totalDurationSec - 0.15) continue;
    const ownerBeat = findBeatIdAtSec(cutSec);
    const isWater = scene.environment.builder === "coastal_water" && c === 1;
    const cutSfx = isWater ? "splash" : "whoosh";
    if (!isBeatAutoAllowed(ownerBeat) || overlapsSilenceDrop(cutSec, cutSfx)) continue;

    autoCandidates.push({
      beatId: ownerBeat,
      atSec: cutSec,
      sfxId: cutSfx,
      gainDb: -7.5,
      source: "auto",
    });
  }

  // 3. Per-beat actor actions, articulated `propActions`, and `hudOverlays`
  for (const beat of scene.beats) {
    if ((beat.sfxMode ?? "auto") !== "auto") continue;
    let perBeatAutoCount = 0;

    for (const pa of beat.propActions) {
      if (perBeatAutoCount >= 2) break;
      const paSec = resolveTimeAnchor(pa.at, wordMap).sec;
      const sfxId = pa.motion
        ? mapObjectMotionToCueKind(pa.motion)
        : pa.clip
          ? /drop|bounce|slam|snap|pop|press|click|squat/i.test(pa.clip)
            ? "impact"
            : /slide|spin|open|wave|bow|point|walk|flip|swing|sweep|cheer/i.test(pa.clip)
              ? "whoosh"
              : /sparkle|float|pulse|breathe|reveal/i.test(pa.clip)
                ? "shimmer"
                : "tick"
          : pa.joint &&
              typeof pa.target === "number" &&
              /spin|open|lift|hinge|sail|pitch|extend|flap/i.test(pa.joint) &&
              Math.abs(pa.target) > 0.2
            ? "whoosh"
            : pa.part
              ? pa.rotateDeg &&
                Math.hypot(pa.rotateDeg[0], pa.rotateDeg[1], pa.rotateDeg[2]) >= 18
                ? "whoosh"
                : pa.visible === false
                  ? "shimmer"
                  : "tick"
              : "tick";
      // A falling object is heard when it lands (it drops FALL_HEIGHT_M = 2.6 m: sqrt(2h/g) s).
      const hitSec = pa.motion === "fall" ? paSec + Math.sqrt((2 * 2.6) / 9.81) : paSec;
      if (overlapsSilenceDrop(hitSec, sfxId)) continue;
      autoCandidates.push({
        beatId: beat.id,
        atSec: hitSec,
        sfxId,
        gainDb: -7.0,
        source: "auto",
      });
      perBeatAutoCount += 1;
    }

    for (const hud of beat.hudOverlays) {
      if (perBeatAutoCount >= 3) break;
      const hudSec = resolveTimeAnchor(hud.at, wordMap).sec;
      const hudSfx = hud.kind === "formula_card" ? "shimmer" : "tick";
      if (overlapsSilenceDrop(hudSec, hudSfx)) continue;
      autoCandidates.push({
        beatId: beat.id,
        atSec: hudSec,
        sfxId: hudSfx,
        gainDb: -8.0,
        source: "auto",
      });
      perBeatAutoCount += 1;
    }

    for (const act of beat.actions) {
      if (perBeatAutoCount >= 3) break;
      const canonicalClip = resolveCharacterMotionClipId(act.clip);
      const presetMeta = findCharacterMotionPreset(canonicalClip);
      const actSfx: "impact" | "shimmer" | "whoosh" | "tick" | null =
        canonicalClip === "react_shock" || canonicalClip === "jump_hop"
          ? "impact"
          : canonicalClip === "celebrate" || canonicalClip === "point_up_idea"
            ? "shimmer"
            : canonicalClip === "dramatic_turn" ||
                canonicalClip === "point_camera" ||
                canonicalClip === "run_sprint"
              ? "whoosh"
              : presetMeta?.defaultSfxId === "tick" && canonicalClip === "clap_applaud"
                ? "tick"
                : null;
      if (!actSfx) continue;
      const actSec = resolveTimeAnchor(act.at, wordMap).sec;
      if (actSec < 0.12 || overlapsSilenceDrop(actSec, actSfx)) continue;
      autoCandidates.push({
        beatId: beat.id,
        atSec: actSec,
        sfxId: actSfx,
        gainDb: -8.8,
        source: "auto",
      });
      perBeatAutoCount += 1;
    }
  }

  // 4. Climax / Reveal Riser + Shimmer (unless blocked by a Silence Drop window)
  const climaxSec = scene.music.climaxAt
    ? resolveTimeAnchor(scene.music.climaxAt, wordMap).sec
    : wordMap.beats.length >= 2
      ? wordMap.beats[wordMap.beats.length - 1]!.startSec
      : 0;
  if (climaxSec >= 1.35 && climaxSec <= wordMap.totalDurationSec - 0.25) {
    const climaxBeat = findBeatIdAtSec(climaxSec);
    if (isBeatAutoAllowed(climaxBeat) && !overlapsSilenceDrop(climaxSec, "riser")) {
      autoCandidates.push({
        beatId: climaxBeat,
        atSec: climaxSec,
        sfxId: "riser",
        gainDb: -8.5,
        source: "auto",
      });
      if (!overlapsSilenceDrop(climaxSec, "shimmer")) {
        autoCandidates.push({
          beatId: climaxBeat,
          atSec: climaxSec,
          sfxId: scene.storyGenre === "simulation_take" ? "impact" : "shimmer",
          gainDb: -8.0,
          source: "auto",
        });
      }
    }
  }

  // 5. Merge manual + deduplicated auto cues (manual cues always win within 180ms!)
  const merged: PlannedSoundCue[] = [...manualCues];
  for (const cand of autoCandidates) {
    const candFamily = pickSoundKitKind(cand.sfxId);
    const collides = merged.some((existing) => {
      const dist = Math.abs(existing.atSec - cand.atSec);
      if (existing.source === "manual" && dist < 0.22) return true;
      return pickSoundKitKind(existing.sfxId) === candFamily && dist < 0.28;
    });
    if (!collides) {
      merged.push(cand);
    }
  }

  merged.sort((a, b) => a.atSec - b.atSec);
  return { ambientTone, cues: merged };
}

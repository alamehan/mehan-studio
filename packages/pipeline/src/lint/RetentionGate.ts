import {
  type EpisodeWordMap,
  resolveEffectiveSceneActs,
  resolveTimeAnchor,
  type SceneDocumentV1,
} from "@mehan-studio/schema";

export interface RetentionDiagnostic {
  severity: "error" | "warn";
  code:
    | "FACTUAL_SOURCES_REQUIRED"
    | "DURATION_CAP_EXCEEDED"
    | "OPENING_HOOK_MISSING"
    | "STATIC_SHOT_SPAN"
    | "POST_CLIMAX_DEAD_TAIL";
  message: string;
  atSec?: number;
}

export interface RetentionGateResult {
  ok: boolean;
  resolvedDurationSec: number;
  elapsedMs: number;
  diagnostics: RetentionDiagnostic[];
}

function buildFallbackWordMap(scene: SceneDocumentV1): EpisodeWordMap {
  let cursorSec = 0;
  const beats = scene.beats.map((b) => {
    const plainWords = b.rawScript
      .trim()
      .split(/\s+/)
      .filter((w) => w.length > 0);
    const estDuration =
      b.fallbackDurationSec ??
      (plainWords.length > 0 ? Math.max(1.2, plainWords.length * 0.36) : 2.0);
    const startSec = cursorSec;
    const endSec = cursorSec + estDuration;
    cursorSec = endSec;
    const words = plainWords.map((w, idx) => ({
      index: idx,
      display: w,
      spoken: w,
      spokenWordCount: 1,
      startSec: startSec + idx * 0.36,
      endSec: startSec + (idx + 1) * 0.36,
    }));
    return {
      beatId: b.id,
      speaker: b.speaker,
      startSec,
      endSec,
      words,
    };
  });

  if (beats.length === 0) {
    // e.g. simulation_take driven by cameraTrack sec anchors
    let maxCamSec = 0;
    for (const cam of scene.cameraTrack) {
      if (cam.at.kind === "sec" && cam.at.sec > maxCamSec) {
        maxCamSec = cam.at.sec;
      }
    }
    cursorSec = Math.max(maxCamSec, 5);
  }

  return {
    schemaVersion: 1,
    episodeSlug: scene.episodeSlug,
    totalDurationSec: cursorSec,
    beats,
  };
}

/**
 * Deterministic `<5ms` zero-token pacing, citation, and duration budget gate (Gate 3).
 */
export function runRetentionGate(
  scene: SceneDocumentV1,
  providedWordMap?: EpisodeWordMap,
): RetentionGateResult {
  const t0 = performance.now();
  const diagnostics: RetentionDiagnostic[] = [];
  const wordMap = providedWordMap ?? buildFallbackWordMap(scene);
  const totalSec = wordMap.totalDurationSec;

  // 1. Citation requirement strictly for `factual` episodes (`fiction`, `promo`, `simulation_take` exempt)
  if (scene.storyGenre === "factual") {
    const validSources = scene.sources.filter(
      (s) =>
        s.claim.trim().length > 0 &&
        s.title.trim().length > 0 &&
        s.urlOrCitation.trim().length > 0,
    );
    if (validSources.length < 2) {
      diagnostics.push({
        severity: "error",
        code: "FACTUAL_SOURCES_REQUIRED",
        message: `Factual episodes require >= 2 verified citations in scene.sources (found ${validSources.length}).`,
      });
    }
  }

  // 2. Duration mode caps (`test8s`, `short15s`, `standard <= maxDurationSec <= 180s`)
  const hardCapSec =
    scene.durationMode === "test8s"
      ? 9.0
      : scene.durationMode === "short15s"
        ? 16.5
        : Math.min(180, scene.maxDurationSec);

  if (totalSec > hardCapSec) {
    diagnostics.push({
      severity: "error",
      code: "DURATION_CAP_EXCEEDED",
      message: `Episode duration (${totalSec.toFixed(2)}s) exceeds '${scene.durationMode}' mode budget (${hardCapSec.toFixed(2)}s).`,
      atSec: totalSec,
    });
  }

  // Collect all visual/kinetic change timestamps to evaluate 3s hook & >2.5s static shot spans
  const visualChangePoints: number[] = [0, totalSec];
  let openingEventsCount = scene.introTransition === "clay_drop" ? 1 : 0;

  // Multi-scene location cuts & walkTo locomotion striding across acts
  if (scene.scenes.length > 0) {
    const acts = resolveEffectiveSceneActs(scene, wordMap);
    for (const act of acts) {
      visualChangePoints.push(act.startSec);
      if (act.startSec > 0 && act.startSec <= 3.0) openingEventsCount += 1;
      const hasWalkTo = [...act.castBlocks.values()].some((cp) => Boolean(cp.walkTo));
      if (hasWalkTo) {
        for (let t = act.startSec; t <= act.endSec; t += 1.2) {
          visualChangePoints.push(t);
        }
        if (act.startSec <= 3.0) openingEventsCount += 1;
      }
    }
  }

  for (const cam of scene.cameraTrack) {
    const sec = resolveTimeAnchor(cam.at, wordMap).sec;
    visualChangePoints.push(sec);
    if (sec > 0 && sec <= 3.0) openingEventsCount += 1;
  }

  for (const track of scene.bakedTracks) {
    const sec = resolveTimeAnchor(track.startAt, wordMap).sec;
    visualChangePoints.push(sec);
    if (sec <= 3.0) openingEventsCount += 1;
  }

  for (const beat of scene.beats) {
    const beatTiming = wordMap.beats.find((b) => b.beatId === beat.id);
    if (beatTiming && beat.customBeatModule) {
      // Custom procedural beats animate continuously across their span (`<= 1.0s` step markers)
      for (let t = beatTiming.startSec; t <= beatTiming.endSec; t += 1.0) {
        visualChangePoints.push(t);
      }
      if (beatTiming.startSec <= 3.0) openingEventsCount += 1;
    }

    for (const act of beat.actions) {
      const sec = resolveTimeAnchor(act.at, wordMap).sec;
      visualChangePoints.push(sec);
      if (sec <= 3.0) openingEventsCount += 1;
    }
    for (const hud of beat.hudOverlays) {
      const sec = resolveTimeAnchor(hud.at, wordMap).sec;
      visualChangePoints.push(sec);
      visualChangePoints.push(Math.min(totalSec, sec + hud.durationSec));
      if (sec <= 3.0) openingEventsCount += 1;
    }
    for (const pa of beat.propActions) {
      const sec = resolveTimeAnchor(pa.at, wordMap).sec;
      visualChangePoints.push(sec);
      visualChangePoints.push(Math.min(totalSec, sec + (pa.durationSec ?? 0.8)));
      if (sec <= 3.0) openingEventsCount += 1;
    }
    for (const sfx of beat.sfxCues) {
      const sec = resolveTimeAnchor(sfx.at, wordMap).sec;
      if (sec <= 3.0) openingEventsCount += 1;
    }
  }

  // 3. Opening 3-second hook density check
  if (totalSec >= 3.0 && openingEventsCount === 0) {
    diagnostics.push({
      severity: "warn",
      code: "OPENING_HOOK_MISSING",
      message:
        "No camera cut, action, HUD callout, SFX cue, or clay_drop transition occurs in the opening 3.0s.",
      atSec: 0,
    });
  }

  // 4. Static shot span > 2.5s check (skip for pure simulation_take where bakedTracks drive continuous motion)
  if (scene.storyGenre !== "simulation_take") {
    const sorted = [...visualChangePoints]
      .filter((t) => t >= 0 && t <= totalSec)
      .sort((a, b) => a - b);

    for (let i = 1; i < sorted.length; i += 1) {
      const gap = sorted[i]! - sorted[i - 1]!;
      if (gap > 2.501) {
        diagnostics.push({
          severity: "warn",
          code: "STATIC_SHOT_SPAN",
          message: `Static visual span of ${gap.toFixed(2)}s detected between ${sorted[i - 1]!.toFixed(2)}s and ${sorted[i]!.toFixed(2)}s (max 2.50s).`,
          atSec: sorted[i - 1]!,
        });
      }
    }
  }

  // 5. Post-climax dead tail > 1.5s after final spoken word
  let lastWordEndSec = 0;
  let hasAnySpokenWords = false;
  for (const b of wordMap.beats) {
    for (const w of b.words) {
      hasAnySpokenWords = true;
      if (w.endSec > lastWordEndSec) lastWordEndSec = w.endSec;
    }
  }
  if (hasAnySpokenWords && totalSec - lastWordEndSec > 1.501) {
    diagnostics.push({
      severity: "warn",
      code: "POST_CLIMAX_DEAD_TAIL",
      message: `Post-climax tail lasts ${(totalSec - lastWordEndSec).toFixed(2)}s after final spoken word (max 1.50s).`,
      atSec: lastWordEndSec,
    });
  }

  const hasError = diagnostics.some((d) => d.severity === "error");
  return {
    ok: !hasError,
    resolvedDurationSec: totalSec,
    elapsedMs: Number((performance.now() - t0).toFixed(3)),
    diagnostics,
  };
}

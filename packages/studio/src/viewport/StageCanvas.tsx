import { getCanvasSafeZoneSpec, StageRuntime } from "@mehan-studio/engine";
import { Button, Segmented } from "@mehan-studio/ui";
import { useEffect, useRef, useState } from "react";
import { STUDIO_COPY } from "../i18n/copy.js";
import { useStudioStore } from "../store/studioStore.js";
import { AnnotationPad } from "./AnnotationPad.js";

function draftResolutionFor(format: "9:16" | "16:9" | "1:1"): [number, number] {
  if (format === "16:9") return [960, 540];
  if (format === "1:1") return [540, 540];
  return [540, 960];
}

function aspectRatioCss(format: "9:16" | "16:9" | "1:1"): string {
  if (format === "16:9") return "16 / 9";
  if (format === "1:1") return "1 / 1";
  return "9 / 16";
}

export function StageCanvas() {
  const locale = useStudioStore((s) => s.locale);
  const scene = useStudioStore((s) => s.scene);
  const wordMap = useStudioStore((s) => s.wordMap);
  const playheadSec = useStudioStore((s) => s.playheadSec);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const setPlayheadSec = useStudioStore((s) => s.setPlayheadSec);
  const setIsPlaying = useStudioStore((s) => s.setIsPlaying);
  const quality = useStudioStore((s) => s.quality);
  const setQuality = useStudioStore((s) => s.setQuality);
  const safeZoneVisible = useStudioStore((s) => s.safeZoneVisible);
  const setSafeZoneVisible = useStudioStore((s) => s.setSafeZoneVisible);
  const annotationMode = useStudioStore((s) => s.annotationMode);
  const setAnnotationMode = useStudioStore((s) => s.setAnnotationMode);
  const patchScene = useStudioStore((s) => s.patchScene);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<StageRuntime | null>(null);
  const [webglMountCount, setWebglMountCount] = useState(0);
  const [firstFrameMs, setFirstFrameMs] = useState<number | null>(null);
  const [isDraggingGizmo, setIsDraggingGizmo] = useState(false);

  const tStage = STUDIO_COPY[locale].stage;
  const tTop = STUDIO_COPY[locale].topbar;

  // 1. Mount StageRuntime STRICTLY ONCE on the persistent `<canvas>` (`0` WebGL reloads)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || stageRef.current) return;

    const runtime = new StageRuntime({
      canvas,
      quality: useStudioStore.getState().quality,
    });
    stageRef.current = runtime;
    setWebglMountCount((c) => c + 1);

    return () => {
      runtime.dispose();
      stageRef.current = null;
    };
  }, []);

  // 2. Hot-reload scene graph / style / quality without recreating WebGLRenderer
  useEffect(() => {
    const runtime = stageRef.current;
    if (!runtime || !scene || !wordMap) return;

    runtime.setQuality(quality);
    runtime.loadEpisode({ scene, wordMap });
    if (quality === "draft") {
      const [dw, dh] = draftResolutionFor(scene.canvasFormat);
      runtime.resize(dw, dh);
    }
    runtime.renderAt(useStudioStore.getState().playheadSec);
    setFirstFrameMs((prev) => prev ?? Math.round(performance.now()));
  }, [scene, wordMap, quality]);

  // 3. Deterministic seek on playhead updates
  useEffect(() => {
    const runtime = stageRef.current;
    if (!runtime || !scene || !wordMap) return;
    runtime.renderAt(playheadSec);
  }, [playheadSec, scene, wordMap]);

  // 4. 60fps RAF playback loop
  useEffect(() => {
    if (!isPlaying || !wordMap) return;
    let rafId = 0;
    let lastTs = performance.now();
    const duration = Math.max(1, wordMap.totalDurationSec);

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      const cur = useStudioStore.getState().playheadSec;
      const next = cur + dt;
      if (next >= duration) {
        setPlayheadSec(0);
        setIsPlaying(false);
        return;
      }
      setPlayheadSec(next);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, wordMap, setPlayheadSec, setIsPlaying]);

  const format = scene?.canvasFormat ?? "9:16";
  const safeSpec = getCanvasSafeZoneSpec(format);
  const camera0Locked = Boolean(
    scene?.userLockedPaths.some((p) => p.startsWith("cameraTrack.0.framing")),
  );

  // 5. Interactive 3D Camera Orbit Gizmo Pad: live 60fps preview -> atomic `baseSha256` + `lockPath: true` commit
  const handleGizmoPointerDown = (startEv: React.PointerEvent<HTMLButtonElement>) => {
    startEv.preventDefault();
    const runtime = stageRef.current;
    const currentScene = useStudioStore.getState().scene;
    const currentWordMap = useStudioStore.getState().wordMap;
    if (!runtime || !currentScene || !currentWordMap) return;

    const startX = startEv.clientX;
    const startY = startEv.clientY;

    const existingCam = currentScene.cameraTrack[0]!;
    const baseTarget: [number, number, number] =
      existingCam.framing.kind === "manual"
        ? [...existingCam.framing.target]
        : [0, 1.15, 0];
    const basePos: [number, number, number] =
      existingCam.framing.kind === "manual"
        ? [...existingCam.framing.position]
        : [
            Number(runtime.camera.position.x.toFixed(3)),
            Number(runtime.camera.position.y.toFixed(3)),
            Number(runtime.camera.position.z.toFixed(3)),
          ];
    const fovDeg =
      existingCam.framing.kind === "manual"
        ? existingCam.framing.fovDeg
        : existingCam.framing.fovDeg ?? 38;

    const relX = basePos[0] - baseTarget[0];
    const relZ = basePos[2] - baseTarget[2];
    const radius = Math.max(1.4, Math.hypot(relX, relZ));
    const baseAngle = Math.atan2(relX, relZ);

    let latestManualPos: [number, number, number] = basePos;
    let maxDragPx = 0;
    setIsDraggingGizmo(true);

    const computeOrbitedPos = (dx: number, dy: number): [number, number, number] => {
      const nextAngle = baseAngle + dx * 0.018;
      const nextY = Math.min(5.2, Math.max(0.55, basePos[1] + dy * 0.015));
      return [
        Number((baseTarget[0] + Math.sin(nextAngle) * radius).toFixed(3)),
        Number(nextY.toFixed(3)),
        Number((baseTarget[2] + Math.cos(nextAngle) * radius).toFixed(3)),
      ];
    };

    const onMove = (moveEv: PointerEvent) => {
      const dx = moveEv.clientX - startX;
      const dy = moveEv.clientY - startY;
      maxDragPx = Math.max(maxDragPx, Math.hypot(dx, dy));
      latestManualPos = computeOrbitedPos(dx, dy);

      // Live 60fps preview directly on the mounted StageRuntime without recreating WebGL
      const previewCameraTrack = currentScene.cameraTrack.map((kf, idx) =>
        idx === 0
          ? {
              ...kf,
              framing: {
                kind: "manual" as const,
                position: latestManualPos,
                target: baseTarget,
                fovDeg,
              },
            }
          : kf,
      );
      runtime.loadEpisode({
        scene: { ...currentScene, cameraTrack: previewCameraTrack },
        wordMap: currentWordMap,
      });
      if (useStudioStore.getState().quality === "draft") {
        const [dw, dh] = draftResolutionFor(currentScene.canvasFormat);
        runtime.resize(dw, dh);
      }
      runtime.renderAt(useStudioStore.getState().playheadSec);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setIsDraggingGizmo(false);

      if (maxDragPx >= 2) {
        void patchScene([
          {
            path: "cameraTrack.0.framing",
            value: {
              kind: "manual",
              position: latestManualPos,
              target: baseTarget,
              fovDeg,
            },
            lockPath: true,
          },
        ]);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleUnlockCamera = () => {
    if (!scene) return;
    const firstCastOrProp = scene.cast[0]?.id ?? scene.props[0]?.id ?? "narrator";
    void patchScene(
      [
        {
          path: "cameraTrack.0.framing",
          value: {
            kind: "preset",
            shot: "establishing_wide",
            subjectId: firstCastOrProp,
            orbitDeg: 0,
            fovDeg: 38,
          },
          lockPath: false,
        },
      ],
      { unlock: true },
    );
  };

  return (
    <div className="mh-stack" style={{ gap: 10 }}>
      <div className="mh-between">
        <div className="mh-row">
          <Segmented
            ariaLabel="Render Quality"
            value={quality}
            onChange={setQuality}
            testIdPrefix="quality"
            options={[
              { value: "draft", label: tTop.qualityDraft },
              { value: "ultra", label: tTop.qualityUltra },
            ]}
          />
          <Button
            variant={safeZoneVisible ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setSafeZoneVisible(!safeZoneVisible)}
            data-testid="toggle-safezone-btn"
          >
            {tStage.safeZone}
          </Button>
          <Button
            variant={annotationMode ? "primary" : "secondary"}
            size="sm"
            onClick={() => setAnnotationMode(!annotationMode)}
            data-testid="toggle-annotate-btn"
          >
            {tStage.annotate}
          </Button>
        </div>

        <div className="mh-row">
          {camera0Locked ? (
            <>
              <span className="mh-badge mh-badge-accent" data-testid="camera-locked-badge">
                {tStage.cameraLocked}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleUnlockCamera}
                data-testid="unlock-camera-btn"
              >
                {tStage.unlockCamera}
              </Button>
            </>
          ) : (
            <span className="mh-muted" style={{ fontSize: 12 }}>
              {tStage.gizmoHint}
            </span>
          )}
        </div>
      </div>

      <div
        className="mh-canvas-stage"
        style={{ padding: 10, minHeight: 240 }}
        data-testid="stage-container"
        data-webgl-mount-count={webglMountCount}
        data-first-frame-ms={firstFrameMs ?? ""}
      >
        <div
          style={{
            position: "relative",
            width: format === "16:9" ? "min(100%, 560px)" : "min(100%, 234px)",
            aspectRatio: aspectRatioCss(format),
            borderRadius: "var(--mh-r-md)",
            overflow: "hidden",
            boxShadow: "var(--mh-shadow-float)",
            background: "#0b101d",
          }}
        >
          <canvas
            ref={canvasRef}
            width={540}
            height={960}
            data-testid="stage-webgl-canvas"
            style={{
              width: "100%",
              height: "100%",
              display: "block",
            }}
          />

          {/* Platform Safe-Zone Exclusion Guide Overlay */}
          {safeZoneVisible ? (
            <div
              data-testid="safe-zone-overlay"
              style={{
                position: "absolute",
                inset: 0,
                pointerEvents: "none",
              }}
            >
              {safeSpec.exclusionBoxes.map((rect) => (
                <div
                  key={rect.id}
                  style={{
                    position: "absolute",
                    left: `${(rect.x / safeSpec.widthPx) * 100}%`,
                    top: `${(rect.y / safeSpec.heightPx) * 100}%`,
                    width: `${(rect.width / safeSpec.widthPx) * 100}%`,
                    height: `${(rect.height / safeSpec.heightPx) * 100}%`,
                    border: "1px dashed rgba(255, 196, 86, 0.62)",
                    background: "rgba(255, 180, 60, 0.08)",
                  }}
                />
              ))}
            </div>
          ) : null}

          <AnnotationPad />

          {/* Interactive 3D Camera Orbit Gizmo Handle */}
          <button
            type="button"
            aria-label={tStage.gizmoDragLabel}
            data-testid="camera-gizmo-handle"
            onPointerDown={handleGizmoPointerDown}
            className="mh-btn mh-btn-secondary mh-btn-sm"
            style={{
              position: "absolute",
              left: 10,
              bottom: 10,
              zIndex: 12,
              cursor: isDraggingGizmo ? "grabbing" : "grab",
              touchAction: "none",
              userSelect: "none",
            }}
          >
            <span>✥</span>
            <span>{tStage.gizmoDragLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

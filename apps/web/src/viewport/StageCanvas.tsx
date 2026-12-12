import {
  getCanvasSafeZoneSpec,
  isCatalogGlbLibraryReady,
  StageRuntime,
} from "@mehan-studio/engine";
import { resolveTimeAnchor } from "@mehan-studio/schema";
import { Button, Popover, Segmented } from "@mehan-studio/ui";
import { Camera, Orbit, PenTool, ShieldCheck, SlidersHorizontal, Unlock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { STUDIO_COPY } from "../i18n/copy.js";
import { useStudioStore } from "../store/studioStore.js";
import { AnnotationPad } from "./AnnotationPad.js";
import { PreviewResolutionGovernor, previewSize } from "./adaptivePreview.js";
import { ensureSceneSand3dAssetsHydrated, sceneHasSculpts } from "./sand3dClientHydrator.js";
import { ensureStageAssets, stageAssetsReady } from "./stageAssets.js";
import { a11y } from "../i18n/a11yCopy.js";
import { brandFontsReady, useBrandOverlay } from "../settings/studioSettings.js";


function aspectRatioNumber(format: "9:16" | "16:9" | "1:1"): number {
  if (format === "16:9") return 16 / 9;
  if (format === "1:1") return 1;
  return 9 / 16;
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
  const sand3dHydrationTick = useStudioStore((s) => s.sand3dHydrationTick);
  const isExportingMp4 = useStudioStore((s) => s.isExportingMp4);
  const showToast = useStudioStore((s) => s.showToast);
  const deviceProfile = useStudioStore((s) => s.deviceProfile);
  // Adaptive preview resolution, starting at the device profile's scale.
  const governorRef = useRef<PreviewResolutionGovernor | null>(null);
  const loopRenderedSecRef = useRef(-1);
  // Inputs (other than the film) of the last full stage load: a film-only change may take the
  // placement fast path.
  const loadedDepsRef = useRef("");
  const profileScale = deviceProfile?.preview.renderScale ?? 1;
  if (!governorRef.current || governorRef.current.scale > profileScale) {
    governorRef.current = new PreviewResolutionGovernor({ maxScale: profileScale });
  }
  const draftSize = (format: "9:16" | "16:9" | "1:1") =>
    previewSize(format, governorRef.current?.scale ?? profileScale);

  const wellRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<StageRuntime | null>(null);
  const [webglMountCount, setWebglMountCount] = useState(0);
  const [firstFrameMs, setFirstFrameMs] = useState<number | null>(null);
  // Bumped once the catalog library chunk has arrived (the film loads after it).
  const [libraryTick, setLibraryTick] = useState(() => (isCatalogGlbLibraryReady() ? 1 : 0));
  const [isDraggingGizmo, setIsDraggingGizmo] = useState(false);
  const [cameraMode, setCameraMode] = useState<"director" | "world_orbit">("director");
  const worldOrbitRef = useRef<{
    yaw: number;
    pitch: number;
    distance: number;
    target: [number, number, number];
  }>({
    yaw: 0.42,
    pitch: 0.44,
    distance: 14.5,
    target: [0, 1.0, -2.5],
  });
  const [wellBounds, setWellBounds] = useState<{ width: number; height: number }>({
    width: 520,
    height: 440,
  });

  const tStage = STUDIO_COPY[locale].stage;
  const tTop = STUDIO_COPY[locale].topbar;

  // Measure available stage well dimensions dynamically so 9:16 / 16:9 / 1:1 scale smoothly with 100dvh
  useEffect(() => {
    const el = wellRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setWellBounds({
          width: Math.floor(rect.width),
          height: Math.floor(rect.height),
        });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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
    // `?perf` exposes the stage to the performance probe (tests/e2e/perf-probe.spec.ts).
    if (new URLSearchParams(window.location.search).has("perf")) {
      (window as unknown as { __mehanStage?: StageRuntime; __mehanStore?: typeof useStudioStore }).__mehanStage = runtime;
      (window as unknown as { __mehanStore?: typeof useStudioStore }).__mehanStore = useStudioStore;
    }

    return () => {
      runtime.dispose();
      stageRef.current = null;
    };
  }, []);

  // Brand Kit (caption preset, watermark): the preview draws exactly what the MP4 will.
  const brandOverlay = useBrandOverlay(scene?.episodeSlug);
  useEffect(() => {
    let stale = false;
    void brandFontsReady(brandOverlay).then(() => {
      if (!stale) stageRef.current?.setBrandOverlay(brandOverlay);
    });
    return () => {
      stale = true;
    };
  }, [brandOverlay]);

  // 2. Hot-reload scene graph / style / quality without recreating WebGLRenderer (hibernated during MP4 export)
  useEffect(() => {
    const runtime = stageRef.current;
    if (!runtime || !scene || !wordMap || isExportingMp4) return;

    let cancelled = false;
    // Moving props (a drag) only re-solves the layout and draws at once; the full rebuild follows
    // when the edits settle. Anything else rebuilds after one frame (so the DOM paints first).
    const deps = `${quality}|${sand3dHydrationTick}|${profileScale}|${libraryTick}`;
    const sameInputs = loadedDepsRef.current === deps;
    loadedDepsRef.current = deps;
    const movedOnly = sameInputs && runtime.applyPlacementEdit(scene, wordMap);
    if (movedOnly) runtime.renderAt(useStudioStore.getState().playheadSec);
    const timer = setTimeout(() => {
      if (cancelled || !stageRef.current || useStudioStore.getState().isExportingMp4) return;
      if (!stageAssetsReady(scene)) {
        void ensureStageAssets(scene).then(() => {
          if (!cancelled) setLibraryTick((t) => t + 1);
        });
        return;
      }
      const rt = stageRef.current;
      rt.setQuality(quality);
      rt.loadEpisode({ scene, wordMap });
      if (quality === "draft") {
        const [dw, dh] = draftSize(scene.canvasFormat);
        rt.resize(dw, dh);
      }
      rt.renderAt(useStudioStore.getState().playheadSec);
      setFirstFrameMs((prev) => prev ?? Math.round(performance.now()));

      const st = useStudioStore.getState();
      const hasLocalVaultOrBank =
        (st.sand3dPackStats?.totalAssets ?? 0) > 0 || st.localAssetBank.length > 0;
      if (!hasLocalVaultOrBank && !sceneHasSculpts(scene)) return;

      void ensureSceneSand3dAssetsHydrated(scene).then((didHydrate) => {
        if (
          !cancelled &&
          didHydrate &&
          stageRef.current &&
          !useStudioStore.getState().isExportingMp4
        ) {
          stageRef.current.refreshHydratedAssets();
          if (useStudioStore.getState().quality === "draft") {
            const [dw, dh] = draftSize(scene.canvasFormat);
            stageRef.current.resize(dw, dh);
          }
          stageRef.current.renderAt(useStudioStore.getState().playheadSec);
        }
      });
    }, movedOnly ? 700 : 16);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [scene, wordMap, quality, sand3dHydrationTick, isExportingMp4, profileScale, libraryTick]);

  // 3. Deterministic seek on playhead updates (hibernated during MP4 export)
  useEffect(() => {
    const runtime = stageRef.current;
    if (!runtime || !scene || !wordMap || isExportingMp4) return;
    // The playback loop already drew this time; the store only follows it for the UI.
    if (isPlaying && Math.abs(playheadSec - loopRenderedSecRef.current) < 1e-6) return;
    runtime.renderAt(playheadSec);
  }, [playheadSec, scene, wordMap, isExportingMp4, isPlaying]);

  // 4. 60fps RAF playback loop
  useEffect(() => {
    if (!isPlaying || !wordMap) return;
    let rafId = 0;
    let lastTs = performance.now();
    const duration = Math.max(1, wordMap.totalDurationSec);

    governorRef.current?.reset();
    // The loop owns the playhead while playing: it draws every frame itself and tells the store
    // (and so the timeline and panels) about 15 times a second, so React does not re-render the
    // whole Studio on every frame. A scrub during playback is picked up from the store.
    let live = useStudioStore.getState().playheadSec;
    let published = live;
    let lastPublishTs = 0;
    const tick = (now: number) => {
      const frameMs = now - lastTs;
      const dt = Math.min(0.1, Math.max(0, frameMs / 1000));
      lastTs = now;
      // Draft preview adapts its resolution to hold a smooth frame rate on this device.
      const st = useStudioStore.getState();
      if (st.quality === "draft" && st.scene && governorRef.current?.record(frameMs)) {
        const [dw, dh] = previewSize(st.scene.canvasFormat, governorRef.current.scale);
        stageRef.current?.resize(dw, dh);
      }
      const stored = useStudioStore.getState().playheadSec;
      if (stored !== published) live = stored;
      const next = live + dt;
      if (next >= duration) {
        setPlayheadSec(0);
        setIsPlaying(false);
        return;
      }
      live = next;
      if (!useStudioStore.getState().isExportingMp4) stageRef.current?.renderAt(next);
      if (now - lastPublishTs >= 66) {
        lastPublishTs = now;
        published = next;
        loopRenderedSecRef.current = next;
        setPlayheadSec(next);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      // Leave the store on the exact frame shown, so a pause shows what was last drawn.
      if (live !== published) {
        loopRenderedSecRef.current = live;
        setPlayheadSec(live);
      }
    };
  }, [isPlaying, wordMap, setPlayheadSec, setIsPlaying]);

  const format = scene?.canvasFormat ?? "16:9";
  const safeSpec = getCanvasSafeZoneSpec(format);

  const activeCamIdx = (() => {
    if (!scene || !wordMap || scene.cameraTrack.length <= 1) return 0;
    let bestIdx = 0;
    let bestSec = -Infinity;
    for (let i = 0; i < scene.cameraTrack.length; i += 1) {
      const kfSec = resolveTimeAnchor(scene.cameraTrack[i]!.at, wordMap).sec;
      if (kfSec <= playheadSec + 0.05 && kfSec >= bestSec) {
        bestSec = kfSec;
        bestIdx = i;
      }
    }
    return bestIdx;
  })();

  const activeCamLocked = Boolean(
    scene?.userLockedPaths.some((p) => p.startsWith(`cameraTrack.${activeCamIdx}.framing`)),
  );

  // 5. Interactive 3D Camera Orbit Gizmo Pad: 60fps `updateCameraTrackOnly()` fast-path -> atomic lock commit
  const handleGizmoPointerDown = (startEv: React.PointerEvent<HTMLButtonElement>) => {
    startEv.preventDefault();
    const runtime = stageRef.current;
    const currentScene = useStudioStore.getState().scene;
    const currentWordMap = useStudioStore.getState().wordMap;
    if (!runtime || !currentScene || !currentWordMap) return;

    const targetCamIdx = activeCamIdx;
    const startX = startEv.clientX;
    const startY = startEv.clientY;

    const existingCam = currentScene.cameraTrack[targetCamIdx] ?? currentScene.cameraTrack[0]!;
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

      const previewCameraTrack = currentScene.cameraTrack.map((kf, idx) =>
        idx === targetCamIdx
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
      runtime.updateCameraTrackOnly(previewCameraTrack);
      runtime.renderAt(useStudioStore.getState().playheadSec);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setIsDraggingGizmo(false);

      if (maxDragPx >= 2) {
        void patchScene([
          {
            path: `cameraTrack.${targetCamIdx}.framing`,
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

  // Sync `Director Cam | World Orbit` camera override with StageRuntime
  const applyWorldOrbitToStage = () => {
    const runtime = stageRef.current;
    if (!runtime) return;
    if (cameraMode !== "world_orbit") {
      runtime.setWorldOrbitOverride(null);
      runtime.renderAt(useStudioStore.getState().playheadSec);
      return;
    }
    const { yaw, pitch, distance, target } = worldOrbitRef.current;
    const horiz = Math.cos(pitch) * distance;
    const pos: [number, number, number] = [
      target[0] + Math.sin(yaw) * horiz,
      Math.max(0.65, target[1] + Math.sin(pitch) * distance),
      target[2] + Math.cos(yaw) * horiz,
    ];
    runtime.setWorldOrbitOverride({
      position: pos,
      target: [...target],
      fovDeg: 42,
    });
    runtime.renderAt(useStudioStore.getState().playheadSec);
  };

  useEffect(() => {
    applyWorldOrbitToStage();
  }, [cameraMode]);

  const handleWorldCanvasPointerDown = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    if (cameraMode !== "world_orbit" || annotationMode) return;
    ev.preventDefault();
    const startX = ev.clientX;
    const startY = ev.clientY;
    const startOrbit = {
      yaw: worldOrbitRef.current.yaw,
      pitch: worldOrbitRef.current.pitch,
      distance: worldOrbitRef.current.distance,
      target: [...worldOrbitRef.current.target] as [number, number, number],
    };
    const isPan = ev.button === 2 || ev.shiftKey;

    const onMove = (moveEv: PointerEvent) => {
      const dx = moveEv.clientX - startX;
      const dy = moveEv.clientY - startY;
      if (isPan) {
        const panScale = startOrbit.distance * 0.0024;
        const rightX = Math.cos(startOrbit.yaw);
        const rightZ = -Math.sin(startOrbit.yaw);
        const fwdX = -Math.sin(startOrbit.yaw);
        const fwdZ = -Math.cos(startOrbit.yaw);
        worldOrbitRef.current.target = [
          startOrbit.target[0] - rightX * dx * panScale + fwdX * dy * panScale,
          startOrbit.target[1],
          startOrbit.target[2] - rightZ * dx * panScale + fwdZ * dy * panScale,
        ];
      } else {
        worldOrbitRef.current.yaw = startOrbit.yaw - dx * 0.007;
        worldOrbitRef.current.pitch = Math.max(
          0.12,
          Math.min(1.38, startOrbit.pitch + dy * 0.006),
        );
      }
      applyWorldOrbitToStage();
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleWorldCanvasWheel = (ev: React.WheelEvent<HTMLCanvasElement>) => {
    if (cameraMode !== "world_orbit") return;
    ev.preventDefault();
    const factor = ev.deltaY > 0 ? 1.12 : 0.89;
    worldOrbitRef.current.distance = Math.max(
      2.2,
      Math.min(68, worldOrbitRef.current.distance * factor),
    );
    applyWorldOrbitToStage();
  };

  const handleCaptureHdSnapshot = () => {
    const runtime = stageRef.current;
    if (!runtime || !scene || !wordMap) return;
    const wasDraft = quality === "draft";
    if (wasDraft) {
      runtime.setQuality("ultra");
      runtime.resizeToFormat(scene.canvasFormat);
    }
    // The still is a Final frame: the exact pixels the exported film has at this time.
    runtime.renderFinalFrame(playheadSec, 60, { subframes: 8 });
    const dataUrl = runtime.canvas.toDataURL("image/png");
    if (wasDraft) {
      runtime.setQuality("draft");
      const [dw, dh] = draftSize(scene.canvasFormat);
      runtime.resize(dw, dh);
      runtime.renderAt(playheadSec);
    }
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `${scene.episodeSlug}-hd-${playheadSec.toFixed(2)}s.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(
      locale === "id"
        ? "Frame Cinema HD 1080p berhasil disimpan (.png)."
        : "Saved 1080p Cinema HD frame snapshot (.png).",
    );
  };

  const handleUnlockCamera = () => {
    if (!scene) return;
    const firstScenePropId = scene.scenes.flatMap((s) => s.props)[0]?.id;
    const firstCastOrProp =
      scene.cast[0]?.id ?? scene.props[0]?.id ?? firstScenePropId ?? null;
    void patchScene(
      [
        {
          path: `cameraTrack.${activeCamIdx}.framing`,
          value: firstCastOrProp
            ? {
                kind: "preset",
                shot: "establishing_wide",
                subjectId: firstCastOrProp,
                orbitDeg: 0,
                fovDeg: 38,
              }
            : {
                kind: "manual",
                position: [0, 1.35, 3.4],
                target: [0, 0.55, -0.5],
                fovDeg: 38,
              },
          lockPath: false,
        },
      ],
      { unlock: true },
    );
  };

  const ar = aspectRatioNumber(format);
  const isMobileViewport = typeof window !== "undefined" && window.innerWidth <= 860;
  const availW = Math.max(180, wellBounds.width - 20);
  const availH = isMobileViewport
    ? Math.min(360, Math.max(240, wellBounds.height - 16))
    : Math.max(230, wellBounds.height - 16);
  const fittedStageWidthPx = Math.max(176, Math.min(availW, Math.floor(availH * ar)));

  return (
    <div className="ms-stage-canvas-root">
      <div
        style={{
          flex: "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <Segmented
            ariaLabel={a11y("Render Quality")}
            value={quality}
            onChange={setQuality}
            testIdPrefix="quality"
            options={[
              { value: "draft", label: tTop.qualityDraft },
              { value: "ultra", label: tTop.qualityUltra },
            ]}
          />
          <Popover
            triggerLabel={locale === "id" ? "Tampilan" : "View"}
            triggerIcon={<SlidersHorizontal size={13} aria-hidden="true" />}
            ariaLabel={locale === "id" ? "Opsi tampilan viewport" : "Viewport view options"}
            align="start"
            variant="ghost"
            testId="stage-view-menu"
          >
            <div className="mh-stack" style={{ gap: 10, minWidth: 220 }}>
              <Segmented<"director" | "world_orbit">
                ariaLabel={locale === "id" ? "Mode Kamera Viewport" : "Viewport Camera Mode"}
                value={cameraMode}
                onChange={setCameraMode}
                testIdPrefix="camera-mode"
                options={[
                  { value: "director", label: locale === "id" ? "Kamera Film" : "Director Cam" },
                  { value: "world_orbit", label: locale === "id" ? "Orbit Dunia" : "World Orbit" },
                ]}
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCaptureHdSnapshot}
                title={
                  locale === "id"
                    ? "Render & unduh 1 frame Cinema HD 1080p penuh"
                    : "Render & save 1 full 1080p Cinema HD frame"
                }
                data-testid="hd-snapshot-btn"
              >
                <Camera size={13} />
                <span>{locale === "id" ? "Foto HD" : "HD Frame"}</span>
              </Button>
              <Button
                variant={safeZoneVisible ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setSafeZoneVisible(!safeZoneVisible)}
                data-testid="toggle-safezone-btn"
              >
                <ShieldCheck size={13} />
                <span>{tStage.safeZone}</span>
              </Button>
              <Button
                variant={annotationMode ? "primary" : "secondary"}
                size="sm"
                onClick={() => setAnnotationMode(!annotationMode)}
                data-testid="toggle-annotate-btn"
              >
                <PenTool size={13} />
                <span>{tStage.annotate}</span>
              </Button>
            </div>
          </Popover>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {activeCamLocked ? (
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
                <Unlock size={12} />
                <span>{tStage.unlockCamera}</span>
              </Button>
            </>
          ) : (
            <span className="mh-muted ms-hide-mobile">{tStage.gizmoHint}</span>
          )}
        </div>
      </div>

      <div
        ref={wellRef}
        className="ms-stage-well"
        data-testid="stage-container"
        data-webgl-mount-count={webglMountCount}
        data-first-frame-ms={firstFrameMs ?? ""}
      >
        <div
          style={{
            position: "relative",
            width: `${fittedStageWidthPx}px`,
            maxWidth: "100%",
            aspectRatio: aspectRatioCss(format),
            borderRadius: "var(--mds-r-lg)",
            overflow: "hidden",
            boxShadow: "var(--mds-shadow-float)",
            background: "#0b101d",
            zIndex: 1,
          }}
        >
          <canvas
            ref={canvasRef}
            width={1080}
            height={1920}
            data-testid="stage-webgl-canvas"
            onPointerDown={handleWorldCanvasPointerDown}
            onWheel={handleWorldCanvasWheel}
            onContextMenu={(e) => {
              if (cameraMode === "world_orbit") e.preventDefault();
            }}
            style={{
              width: "100%",
              height: "100%",
              display: "block",
              cursor: cameraMode === "world_orbit" ? "grab" : "default",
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
                    boxShadow: "inset 0 0 0 1.5px rgba(251, 191, 36, 0.72)",
                    background: "rgba(245, 158, 11, 0.12)",
                  }}
                />
              ))}
            </div>
          ) : null}

          <AnnotationPad />

          {/* Interactive 3D Camera Orbit Gizmo Handle */}
          <button
            type="button"
            className="ms-gizmo-pill"
            aria-label={tStage.gizmoDragLabel}
            data-testid="camera-gizmo-handle"
            onPointerDown={handleGizmoPointerDown}
            style={{
              position: "absolute",
              left: 9,
              bottom: 9,
              zIndex: 12,
              cursor: isDraggingGizmo ? "grabbing" : "grab",
            }}
          >
            <Orbit size={13} />
            <span>{tStage.gizmoDragLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

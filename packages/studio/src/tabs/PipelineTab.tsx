import { getAllAvailableCatalogProps } from "@mehan-studio/assets-core";
import { ensureCatalogGlbLibrary, registerExternalGlbBytes, StageRuntime } from "@mehan-studio/engine";
import {
  buildContextualStagePrompt,
  buildStageRepairPrompt,
  classifyUniversalAiReply,
  type LocalAssetBankEntry,
} from "@mehan-studio/pipeline/browser";
import {
  type EpisodeWordMap,
  type PipelineStageId,
  resolveTimeAnchor,
  type SceneDocumentV1,
  type StoryBriefV1,
  type WorldKitV1,
} from "@mehan-studio/schema";
import { Button, Segmented, Textarea, TextField } from "@mehan-studio/ui";
import {
  AlertTriangle,
  Bot,
  Box,
  Camera,
  Check,
  CheckCircle2,
  Clapperboard,
  Copy,
  Download,
  FileText,
  Globe2,
  Mic,
  RefreshCw,
  Sparkles,
  Upload,
  Wrench,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { studioGetJson, studioPostJson } from "../security/studioRpcClient.js";
import { useStudioStore } from "../store/studioStore.js";
import { IdeaToFilmPanel } from "./IdeaToFilmPanel.js";

interface PipelineApiState {
  ok: boolean;
  slug: string;
  storyBrief: StoryBriefV1 | null;
  worldKit: WorldKitV1 | null;
  hasScene: boolean;
  voicedBeats: number;
  totalBeats: number;
  assetBankCount: number;
  stages: Record<PipelineStageId, "ready" | "inferred" | "partial" | "pending">;
}

interface ShotStillThumb {
  keyframeId: string;
  timeSec: number;
  label: string;
  dataUrl: string;
}

const STAGE_META: readonly {
  id: PipelineStageId;
  num: string;
  titleEn: string;
  titleId: string;
  subEn: string;
  subId: string;
  icon: ReactNode;
}[] = [
  {
    id: "story",
    num: "01",
    titleEn: "Story & Script",
    titleId: "Cerita & Naskah",
    subEn: "01-story-brief.json",
    subId: "01-story-brief.json",
    icon: <FileText size={15} />,
  },
  {
    id: "world",
    num: "02",
    titleEn: "World & Set",
    titleId: "Dunia & Set 3D",
    subEn: "02-world-kit.json",
    subId: "02-world-kit.json",
    icon: <Globe2 size={15} />,
  },
  {
    id: "assets",
    num: "03",
    titleEn: "Cast & 3D Assets",
    titleId: "Pemeran & Aset 3D",
    subEn: "Alamehan · Sculta · GLB",
    subId: "Alamehan · Sculta · GLB",
    icon: <Box size={15} />,
  },
  {
    id: "scene",
    num: "04",
    titleEn: "Blocking & HUD",
    titleId: "Adegan, Kamera & HUD",
    subEn: "scene.json",
    subId: "scene.json",
    icon: <Clapperboard size={15} />,
  },
  {
    id: "voice",
    num: "05",
    titleEn: "Voice & Audio",
    titleId: "Suara & Audio",
    subEn: "Kokoro 1.18× · Foley",
    subId: "Kokoro 1.18× · Foley",
    icon: <Mic size={15} />,
  },
  {
    id: "qa",
    num: "06",
    titleEn: "Shot Stills & Render",
    titleId: "Cek Stills & Render",
    subEn: "2s QA -> 1080p60 MP4",
    subId: "QA 2 dtk -> 1080p60 MP4",
    icon: <Camera size={15} />,
  },
];

function decodeBase64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function PipelineTab() {
  const locale = useStudioStore((s) => s.locale);
  const activeSlug = useStudioStore((s) => s.activeSlug);
  const scene = useStudioStore((s) => s.scene);
  const wordMap = useStudioStore((s) => s.wordMap);
  const lintSummary = useStudioStore((s) => s.lintSummary);
  const localAssetBank = useStudioStore((s) => s.localAssetBank);
  const isExportingMp4 = useStudioStore((s) => s.isExportingMp4);
  const exportProgressPct = useStudioStore((s) => s.exportProgressPct);
  const agyStatus = useStudioStore((s) => s.agyStatus);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const setPlayheadSec = useStudioStore((s) => s.setPlayheadSec);
  const loadState = useStudioStore((s) => s.loadState);
  const patchScene = useStudioStore((s) => s.patchScene);
  const synthesizeNeuralVoice = useStudioStore((s) => s.synthesizeNeuralVoice);
  const exportMp4InBrowser = useStudioStore((s) => s.exportMp4InBrowser);
  const showToast = useStudioStore((s) => s.showToast);

  const isId = locale === "id";
  const [selectedStage, setSelectedStage] = useState<PipelineStageId>("story");
  const [pipelineState, setPipelineState] = useState<PipelineApiState | null>(null);
  const [ideaDraft, setIdeaDraft] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [scultaAssetId, setScultaAssetId] = useState("");
  const [importing, setImporting] = useState(false);
  const [runningAgent, setRunningAgent] = useState(false);
  const [synthesizingVoice, setSynthesizingVoice] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [lastPreviewPng, setLastPreviewPng] = useState<string | null>(null);
  const [lastSuccessMsg, setLastSuccessMsg] = useState<string | null>(null);

  // Stage 6 — 2-Second Browser Shot Stills Strip
  const [shotStills, setShotStills] = useState<ShotStillThumb[]>([]);
  const [renderingStills, setRenderingStills] = useState(false);

  const fetchPipelineState = useCallback(async () => {
    if (!activeSlug) return;
    try {
      const res = await studioGetJson<PipelineApiState>(
        `/__studio/api/pipeline/state?slug=${encodeURIComponent(activeSlug)}`,
      );
      setPipelineState(res);
    } catch {
      setPipelineState(null);
    }
  }, [activeSlug]);

  useEffect(() => {
    void fetchPipelineState();
    setShotStills([]);
    setImportError(null);
    setLastSuccessMsg(null);
  }, [fetchPipelineState, activeSlug]);

  const detectedPaste = useMemo(
    () => (pasteText.trim() ? classifyUniversalAiReply(pasteText) : null),
    [pasteText],
  );

  const contextualPrompt = useMemo(() => {
    const props = getAllAvailableCatalogProps();
    return buildContextualStagePrompt(selectedStage, {
      episodeSlug: activeSlug || "my-cinema-short",
      locale,
      ideaPrompt: ideaDraft || scene?.title,
      storyBrief: pipelineState?.storyBrief,
      worldKit: pipelineState?.worldKit ?? scene?.environment.worldKit ?? null,
      scene,
      availableProps: props,
    });
  }, [selectedStage, activeSlug, locale, ideaDraft, pipelineState, scene]);

  const copyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast(label);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 2200);
    } catch {
      showToast(isId ? "Gagal menyalin ke clipboard." : "Failed to copy to clipboard.");
    }
  };

  const handleImportPaste = async () => {
    if (!activeSlug || !pasteText.trim()) return;
    setImporting(true);
    setImportError(null);
    setLastSuccessMsg(null);
    setLastPreviewPng(null);
    try {
      const resp = await studioPostJson<{
        ok: boolean;
        kind: string;
        summary: string;
        assetId?: string;
        glbBase64?: string;
        previewPngDataUri?: string;
        entries?: LocalAssetBankEntry[];
        scene?: SceneDocumentV1;
        wordMap?: EpisodeWordMap;
      }>("/__studio/api/pipeline/import-stage", {
        slug: activeSlug,
        expectedStage: selectedStage,
        rawText: pasteText,
        ...(scultaAssetId.trim() ? { assetId: scultaAssetId.trim(), titleEn: scultaAssetId.trim() } : {}),
      });
      if (resp.assetId && resp.glbBase64) {
        registerExternalGlbBytes(resp.assetId, decodeBase64ToBytes(resp.glbBase64));
      }
      if (resp.previewPngDataUri) {
        setLastPreviewPng(resp.previewPngDataUri);
      }
      setLastSuccessMsg(resp.summary);
      setPasteText("");
      await loadState(activeSlug);
      await fetchPipelineState();
      showToast(resp.summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setImportError(msg);
    } finally {
      setImporting(false);
    }
  };

  const handleRunWithAgent = async () => {
    if (!activeSlug) return;
    setRunningAgent(true);
    try {
      const promptToSend = ideaDraft.trim()
        ? `[Stage ${selectedStage}] ${ideaDraft.trim()}`
        : `Execute Stage '${selectedStage}' cleanly for episode '${activeSlug}' following SegmentZero visual quality and Alamehan cast family.`;
      const res = await studioPostJson<{ ok: boolean; mode?: string; cliCommandHint?: string }>(
        "/__studio/api/crew/build",
        {
          slug: activeSlug,
          prompt: promptToSend,
          pipelineStage: selectedStage,
          autopilot: true,
          castMode: "alamehan",
        },
      );
      await loadState(activeSlug);
      await fetchPipelineState();
      showToast(
        res.mode === "antigravity_live"
          ? isId
            ? `Tahap '${selectedStage}' dikirim ke AI Agent!`
            : `Stage '${selectedStage}' dispatched to AI Agent!`
          : isId
            ? `Tahap '${selectedStage}' dijadwalkan & disinkronkan.`
            : `Stage '${selectedStage}' queued & synced locally.`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    } finally {
      setRunningAgent(false);
    }
  };

  const handleRenderShotStills = async () => {
    if (!scene || !wordMap) return;
    setRenderingStills(true);
    setShotStills([]);
    // Yield 1 animation frame so the UI updates to "Rendering..." immediately and never blocks click events
    await new Promise((resolve) => window.setTimeout(resolve, 16));
    try {
      const isPortrait = scene.canvasFormat === "9:16";
      const w = isPortrait ? 320 : 512;
      const h = isPortrait ? 568 : 288;
      const offscreen = document.createElement("canvas");
      offscreen.width = w;
      offscreen.height = h;
      await ensureCatalogGlbLibrary();
      const runtime = new StageRuntime({ canvas: offscreen, quality: "draft" });
      try {
        runtime.loadEpisode({ scene, wordMap });
        runtime.resize(w, h);
        const captured: ShotStillThumb[] = [];
        for (const kf of scene.cameraTrack) {
          const tSec = Math.min(
            Math.max(0, wordMap.totalDurationSec - 0.1),
            resolveTimeAnchor(kf.at, wordMap).sec + 0.45,
          );
          runtime.renderAt(tSec);
          const dataUrl = offscreen.toDataURL("image/jpeg", 0.84);
          const shotLabel =
            kf.framing.kind === "preset"
              ? `${kf.framing.shot} -> ${kf.framing.subjectId}`
              : `manual (${kf.framing.fovDeg}°)`;
          captured.push({
            keyframeId: kf.id,
            timeSec: tSec,
            label: shotLabel,
            dataUrl,
          });
          setShotStills([...captured]);
          await new Promise((resolve) => window.setTimeout(resolve, 0));
        }
        showToast(
          isId
            ? `${captured.length} shot keyframe selesai dirender untuk review cepat!`
            : `Rendered ${captured.length} keyframe shot stills for instant review!`,
        );
      } finally {
        runtime.dispose();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    } finally {
      setRenderingStills(false);
    }
  };

  const activeMeta = STAGE_META.find((s) => s.id === selectedStage) ?? STAGE_META[0]!;
  const currentSpeed = scene?.speechSpeed ?? 1.18;

  return (
    <div
      data-testid="pipeline-dashboard"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 16,
        padding: "18px 22px 28px",
        maxWidth: 1320,
        margin: "0 auto",
        width: "100%",
        height: "100%",
        overflowY: "auto",
      }}
    >
      {/* Top Hero Header */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          padding: "14px 18px",
          borderRadius: 14,
          border: "1px solid var(--ms-border)",
          background: "var(--ms-surface-1)",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Sparkles size={16} style={{ color: "var(--ms-accent)" }} />
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "var(--ms-ink)" }}>
              {isId
                ? "Pipeline Produksi Terpadu (BYOAI <-> AI Agent)"
                : "Unified 6-Stage Production Pipeline (BYOAI <-> AI Agent)"}
            </h2>
          </div>
          <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--ms-ink-muted)" }}>
            {isId
              ? "Satu alur utuh dari Ide hingga MP4 1080p60. Tiap tahap bisa dikerjakan mandiri via Copy/Paste AI luar (ChatGPT/Claude/Gemini) maupun langsung dijalankan oleh AI Agent."
              : "One seamless flow from Idea to 1080p60 MP4. Every stage supports 100% BYOAI Copy/Paste handover OR direct AI Agent execution over the exact same files."}
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            style={{
              fontSize: 11.5,
              fontWeight: 600,
              padding: "4px 10px",
              borderRadius: 999,
              border: "1px solid var(--ms-border)",
              background: "var(--ms-surface-2)",
              color: agyStatus.connected ? "var(--ms-success, #16a34a)" : "var(--ms-ink-muted)",
            }}
          >
            {agyStatus.connected
              ? isId
                ? "● AI Agent Terhubung + BYOAI Siap"
                : "● AI Agent Live + BYOAI Ready"
              : isId
                ? "● Mode BYOAI & Antrean Agent Siap"
                : "● BYOAI & Local Queue Ready"}
          </span>
          <Button size="sm" variant="secondary" onClick={() => setActiveTab("studio")}>
            <Clapperboard size={13} />
            <span>{isId ? "Buka Stage 3D" : "Open 3D Stage"}</span>
          </Button>
        </div>
      </div>

      {/* Idea → Film: one Film Intent contract for every AI path */}
      <IdeaToFilmPanel />

      {/* 6-Stage Interactive Stepper Rail */}
      <div
        role="tablist"
        aria-label="Production Pipeline Stages"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
          gap: 10,
        }}
      >
        {STAGE_META.map((st) => {
          const status = pipelineState?.stages[st.id] ?? "pending";
          const isSelected = selectedStage === st.id;
          const isReady = status === "ready";
          return (
            <button
              key={st.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              data-testid={`pipeline-stage-card-${st.id}`}
              onClick={() => {
                setSelectedStage(st.id);
                setImportError(null);
                setLastSuccessMsg(null);
              }}
              style={{
                textAlign: "left",
                padding: "12px 13px",
                borderRadius: 12,
                cursor: "pointer",
                border: isSelected
                  ? "1.5px solid var(--ms-accent)"
                  : "1px solid var(--ms-border)",
                background: isSelected ? "var(--ms-accent-soft, rgba(37,99,235,0.08))" : "var(--ms-surface-1)",
                transition: "border-color 140ms ease, background 140ms ease",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    fontFamily: "var(--ms-font-mono, monospace)",
                    color: isSelected ? "var(--ms-accent)" : "var(--ms-ink-muted)",
                  }}
                >
                  {st.num}
                </span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    padding: "2px 7px",
                    borderRadius: 999,
                    background: isReady
                      ? "rgba(22, 163, 74, 0.14)"
                      : status === "inferred" || status === "partial"
                        ? "rgba(234, 179, 8, 0.16)"
                        : "var(--ms-surface-2)",
                    color: isReady
                      ? "#15803d"
                      : status === "inferred" || status === "partial"
                        ? "#a16207"
                        : "var(--ms-ink-muted)",
                  }}
                >
                  {isReady
                    ? isId
                      ? "✓ Siap"
                      : "✓ Ready"
                    : status === "inferred"
                      ? isId
                        ? "Aktif"
                        : "Synced"
                      : status === "partial"
                        ? isId
                          ? "Sebagian"
                          : "Partial"
                        : isId
                          ? "Belum"
                          : "Pending"}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--ms-ink)", fontWeight: 650, fontSize: 13 }}>
                {st.icon}
                <span>{isId ? st.titleId : st.titleEn}</span>
              </div>
              <span style={{ fontSize: 11, color: "var(--ms-ink-muted)", fontFamily: "var(--ms-font-mono, monospace)" }}>
                {isId ? st.subId : st.subEn}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Stage Workspace Panel */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: selectedStage === "qa" ? "1fr" : "minmax(320px, 1.05fr) minmax(340px, 1.25fr)",
          gap: 16,
          alignItems: "start",
        }}
      >
        {/* Left Card: Context & Prompt / Agent Dispatch (Stages 1-5) */}
        {selectedStage !== "qa" ? (
          <section
            style={{
              padding: 18,
              borderRadius: 14,
              border: "1px solid var(--ms-border)",
              background: "var(--ms-surface-1)",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ color: "var(--ms-accent)" }}>{activeMeta.icon}</span>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--ms-ink)" }}>
                  {activeMeta.num} · {isId ? activeMeta.titleId : activeMeta.titleEn}
                </h3>
              </div>
              {selectedStage === "assets" ? (
                <Button size="sm" variant="ghost" onClick={() => setActiveTab("assets")}>
                  <Box size={13} />
                  <span>{isId ? "Buka Pustaka Aset" : "Open Asset Library"}</span>
                </Button>
              ) : null}
            </div>

            {selectedStage === "story" ? (
              <TextField
                label={isId ? "Ide / Topik Film Baru (Opsional)" : "Film Idea / Topic (Optional)"}
                value={ideaDraft}
                onChange={(e) => setIdeaDraft(e.target.value)}
                placeholder={
                  isId
                    ? "Mis. Kenapa roti bisa mengembang di dapur yang hangat?"
                    : "e.g. Why does bread rise in a warm kitchen?"
                }
              />
            ) : null}

            {/* Live Stage Status Summary */}
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "var(--ms-surface-2)",
                fontSize: 12,
                color: "var(--ms-ink-muted)",
                lineHeight: 1.5,
              }}
            >
              {selectedStage === "story" ? (
                pipelineState?.storyBrief ? (
                  <>
                    <strong style={{ color: "var(--ms-ink)" }}>{pipelineState.storyBrief.title}</strong> —{" "}
                    {pipelineState.storyBrief.beats.length} beats · {pipelineState.storyBrief.canvasFormat} ·{" "}
                    {pipelineState.storyBrief.speechSpeed}×
                  </>
                ) : (
                  <span>
                    {isId
                      ? `Episode aktif: ${scene?.title || activeSlug} (${scene?.beats.length ?? 0} beat). Salin prompt BYOAI atau klik jalankan dengan AI Agent untuk menulis 01-story-brief.json.`
                      : `Active episode: ${scene?.title || activeSlug} (${scene?.beats.length ?? 0} beats). Copy the BYOAI prompt or click Run with AI Agent to author 01-story-brief.json.`}
                  </span>
                )
              ) : selectedStage === "world" ? (
                pipelineState?.worldKit ? (
                  <>
                    <strong style={{ color: "var(--ms-ink)" }}>{pipelineState.worldKit.title}</strong> —{" "}
                    {pipelineState.worldKit.gradeSplines.length} splines ·{" "}
                    {pipelineState.worldKit.signboards.length} 3D signboards ·{" "}
                    {pipelineState.worldKit.weather} · {pipelineState.worldKit.keyFillRatio}:1 lighting
                  </>
                ) : (
                  <span>
                    {isId
                      ? "Dunia bawaan aktif. Kamu bisa mendesain dunia S-curve, cuaca, pohon lukisan, interior wallpaper, & papan nama 3D lewat 02-world-kit.json."
                      : "Default world active. Author custom 3D S-curve splines, weather, painterly trees, interiors, & 3D signboards via 02-world-kit.json."}
                  </span>
                )
              ) : selectedStage === "assets" ? (
                <span>
                  {isId
                    ? `Built-in siap pakai: Alamehan (2.5D Inked Gouache), Alamehan NPC (Modular), 69 prop katalog bersih + ${localAssetBank.length} aset Bank Lokal. Paste skrip Sculta-Pipe atau Foundry JSON di kanan untuk memahat aset hero baru dalam ~1 detik!`
                    : `Built-in ready: Alamehan (2.5D Inked Gouache), Alamehan NPC (Modular), 69 clean catalog props + ${localAssetBank.length} Local Bank assets. Paste a Sculta-Pipe script or Foundry JSON on the right to sculpt a new watertight .glb in ~1s!`}
                </span>
              ) : selectedStage === "scene" ? (
                <span>
                  {isId
                    ? `Prompt Tahap 4 otomatis menyuntikkan naskah Tahap 1, spline Tahap 2, & daftar persis ID aset/socket/sendi Tahap 3 -> 0% risiko AI luar mengarang ID palsu.`
                    : `Stage 4 prompt automatically injects Stage 1 script, Stage 2 splines, & verified Stage 3 asset IDs/sockets/joints -> 0% hallucinated IDs.`}
                </span>
              ) : (
                <span>
                  {isId
                    ? `Audio tersintesis: ${pipelineState?.voicedBeats ?? 0}/${pipelineState?.totalBeats ?? scene?.beats.length ?? 0} beat · Tempo aktif: ${currentSpeed.toFixed(2)}× (rekomendasi SegmentZero: 1.18×).`
                    : `Synthesized voice beats: ${pipelineState?.voicedBeats ?? 0}/${pipelineState?.totalBeats ?? scene?.beats.length ?? 0} · Active pace: ${currentSpeed.toFixed(2)}× (SegmentZero sweet spot: 1.18×).`}
                </span>
              )}
            </div>

            {/* Dual Execution Buttons: BYOAI + AI Agent */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <Button
                variant="primary"
                size="md"
                data-testid="pipeline-copy-prompt-btn"
                onClick={() =>
                  void copyText(
                    `prompt-${selectedStage}`,
                    contextualPrompt,
                    isId
                      ? `Prompt BYOAI Tahap ${activeMeta.num} disalin! Paste ke ChatGPT / Claude / Gemini Web.`
                      : `Stage ${activeMeta.num} BYOAI prompt copied! Paste into ChatGPT / Claude / Gemini Web.`,
                  )
                }
              >
                {copiedKey === `prompt-${selectedStage}` ? <Check size={14} /> : <Copy size={14} />}
                <span>
                  {copiedKey === `prompt-${selectedStage}`
                    ? isId
                      ? "Prompt Disalin!"
                      : "Prompt Copied!"
                    : isId
                      ? "Salin Prompt BYOAI"
                      : "Copy BYOAI Prompt"}
                </span>
              </Button>

              <Button
                variant="secondary"
                size="md"
                data-testid="pipeline-run-agent-btn"
                disabled={runningAgent}
                onClick={() => void handleRunWithAgent()}
              >
                <Bot size={14} />
                <span>
                  {runningAgent
                    ? isId
                      ? "Menjalankan Agent..."
                      : "Running Agent..."
                    : isId
                      ? "Jalankan Tahap ini dengan AI Agent"
                      : "Run Stage with AI Agent"}
                </span>
              </Button>
            </div>

            {/* Collapsible Prompt Preview (Simple on surface, Powerful on demand!) */}
            <details style={{ fontSize: 12, color: "var(--ms-ink-muted)" }}>
              <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--ms-ink)" }}>
                {isId ? "Lihat isi prompt kontekstual" : "Inspect contextual prompt"}
              </summary>
              <pre
                style={{
                  marginTop: 8,
                  padding: 10,
                  borderRadius: 10,
                  background: "var(--ms-surface-2)",
                  maxHeight: 240,
                  overflow: "auto",
                  whiteSpace: "pre-wrap",
                  fontSize: 11,
                  fontFamily: "var(--ms-font-mono, monospace)",
                }}
              >
                {contextualPrompt}
              </pre>
            </details>
          </section>
        ) : null}

        {/* Right Card: Paste & Validate (Stages 1-4) OR Voice Controls (Stage 5) OR 2s Shot Stills QA (Stage 6) */}
        {selectedStage === "voice" ? (
          <section
            style={{
              padding: 18,
              borderRadius: 14,
              border: "1px solid var(--ms-border)",
              background: "var(--ms-surface-1)",
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--ms-ink)" }}>
              {isId ? "Kontrol Tempo Narasi & Sintesis Suara Neural" : "Narration Pace & Neural Voice Synthesis"}
            </h3>

            <div>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6, color: "var(--ms-ink-muted)" }}>
                {isId ? "Kecepatan Bicara (speechSpeed)" : "Narration Tempo (speechSpeed)"}
              </div>
              <Segmented
                ariaLabel={isId ? "Kecepatan bicara narasi" : "Narration tempo"}
                value={String(currentSpeed)}
                onChange={(val) => {
                  const spd = Number.parseFloat(val);
                  if (Number.isFinite(spd)) {
                    void patchScene([{ path: "speechSpeed", value: spd }]);
                  }
                }}
                options={[
                  { value: "1", label: "1.00× Calm" },
                  { value: "1.1", label: "1.10× Brisk" },
                  { value: "1.18", label: "1.18× SegmentZero" },
                  { value: "1.28", label: "1.28× Fast" },
                ]}
              />
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <Button
                variant="primary"
                disabled={synthesizingVoice}
                onClick={async () => {
                  setSynthesizingVoice(true);
                  try {
                    await synthesizeNeuralVoice();
                    await fetchPipelineState();
                  } finally {
                    setSynthesizingVoice(false);
                  }
                }}
              >
                <Mic size={14} />
                <span>
                  {synthesizingVoice
                    ? isId
                      ? "Menyintesis Kokoro-82M..."
                      : "Synthesizing Kokoro-82M..."
                    : isId
                      ? "Sintesis Semua Suara Neural"
                      : "Synthesize All Neural Voices"}
                </span>
              </Button>
              <Button variant="secondary" onClick={() => setSelectedStage("qa")}>
                <Camera size={14} />
                <span>{isId ? "Lanjut ke Tahap 6 (Shot Stills QA)" : "Continue to Stage 6 (Shot Stills QA)"}</span>
              </Button>
            </div>
          </section>
        ) : selectedStage === "qa" ? (
          <section
            style={{
              padding: 18,
              borderRadius: 14,
              border: "1px solid var(--ms-border)",
              background: "var(--ms-surface-1)",
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--ms-ink)" }}>
                  06 · {isId ? "Gate 'Stills First' (2 Detik) -> Render 1080p60" : "'Stills First' Gate (2s) -> 1080p60 Render"}
                </h3>
                <p style={{ margin: "3px 0 0", fontSize: 12, color: "var(--ms-ink-muted)" }}>
                  {isId
                    ? "Cek seluruh sudut kamera, ekspresi wajah, X-Ray, dan HUD dalam 2 detik sebelum render MP4 penuh. Jika ada 1 shot kurang pas, salin Repair Prompt khusus shot itu tanpa membongkar ulang tahap lain!"
                    : "Inspect every camera angle, facial expression, X-Ray box, and HUD in 2 seconds before rendering MP4. Fix any single shot via its isolated Shot Repair Prompt!"}
                </p>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Button
                  variant="secondary"
                  data-testid="pipeline-render-stills-btn"
                  disabled={renderingStills || !scene}
                  onClick={() => void handleRenderShotStills()}
                >
                  <RefreshCw size={14} />
                  <span>
                    {renderingStills
                      ? isId
                        ? "Merender Stills..."
                        : "Rendering Stills..."
                      : isId
                        ? "Render Shot Stills (2 dtk)"
                        : "Render Shot Stills (2s)"}
                  </span>
                </Button>
                <Button
                  variant="primary"
                  disabled={isExportingMp4 || !scene}
                  onClick={() => void exportMp4InBrowser()}
                >
                  <Download size={14} />
                  <span>
                    {isExportingMp4
                      ? `${exportProgressPct}%`
                      : isId
                        ? "Export MP4 1080p60"
                        : "Export 1080p60 MP4"}
                  </span>
                </Button>
              </div>
            </div>

            {/* Lint Status Strip */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 12px",
                borderRadius: 10,
                background: lintSummary.ok ? "rgba(22, 163, 74, 0.10)" : "rgba(234, 179, 8, 0.14)",
                color: lintSummary.ok ? "#15803d" : "#a16207",
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              {lintSummary.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
              <span>
                {lintSummary.ok
                  ? isId
                    ? `Safe-Zone & Retention Gate Lulus (0 error · ${scene?.cameraTrack.length ?? 0} shot · ${scene?.beats.length ?? 0} beat)`
                    : `Safe-Zone & Retention Gate Passed (0 errors · ${scene?.cameraTrack.length ?? 0} shots · ${scene?.beats.length ?? 0} beats)`
                  : `${lintSummary.errorCount} error(s), ${lintSummary.warnCount} warning(s)`}
              </span>
            </div>

            {/* Shot Stills Grid */}
            {shotStills.length > 0 ? (
              <div
                data-testid="pipeline-shot-stills-grid"
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                  gap: 12,
                }}
              >
                {shotStills.map((shot, idx) => (
                  <div
                    key={shot.keyframeId}
                    style={{
                      borderRadius: 12,
                      overflow: "hidden",
                      border: "1px solid var(--ms-border)",
                      background: "var(--ms-surface-2)",
                      display: "flex",
                      flexDirection: "column",
                    }}
                  >
                    <img
                      src={shot.dataUrl}
                      alt={`Shot ${idx + 1} (${shot.keyframeId})`}
                      style={{ width: "100%", display: "block", aspectRatio: scene?.canvasFormat === "9:16" ? "9 / 16" : "16 / 9", objectFit: "cover" }}
                    />
                    <div style={{ padding: "8px 10px", display: "flex", flexDirection: "column", gap: 6 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, fontWeight: 700, color: "var(--ms-ink)" }}>
                        <span>#{idx + 1} · {shot.keyframeId}</span>
                        <span style={{ fontFamily: "var(--ms-font-mono, monospace)", color: "var(--ms-ink-muted)" }}>
                          {shot.timeSec.toFixed(1)}s
                        </span>
                      </div>
                      <div style={{ fontSize: 11, color: "var(--ms-ink-muted)" }}>{shot.label}</div>
                      <div style={{ display: "flex", gap: 6, marginTop: 2 }}>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setPlayheadSec(shot.timeSec);
                            setActiveTab("studio");
                          }}
                        >
                          <span>{isId ? "Buka di Stage" : "Jump to Shot"}</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            const rep = buildContextualStagePrompt("qa", {
                              episodeSlug: activeSlug,
                              locale,
                              targetShotId: shot.keyframeId,
                              shotCritiqueNote: `Refine camera framing/expression on ${shot.keyframeId} (${shot.label}) at ${shot.timeSec.toFixed(1)}s`,
                            });
                            void copyText(
                              `shot-${shot.keyframeId}`,
                              rep,
                              isId ? `Prompt perbaikan ${shot.keyframeId} disalin!` : `Repair prompt for ${shot.keyframeId} copied!`,
                            );
                          }}
                        >
                          <Wrench size={12} />
                          <span>{isId ? "Perbaiki Shot" : "Repair Shot"}</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div
                style={{
                  padding: "32px 18px",
                  borderRadius: 12,
                  border: "1px dashed var(--ms-border)",
                  textAlign: "center",
                  color: "var(--ms-ink-muted)",
                  fontSize: 12.5,
                }}
              >
                {isId
                  ? 'Klik "Render Shot Stills (2 dtk)" di atas untuk melihat seluruh adegan kamera dalam 1 lembar kontak HD sebelum ekspor MP4.'
                  : 'Click "Render Shot Stills (2s)" above to preview every camera keyframe in one instant HD contact sheet before exporting MP4.'}
              </div>
            )}
          </section>
        ) : (
          <section
            style={{
              padding: 18,
              borderRadius: 14,
              border: "1px solid var(--ms-border)",
              background: "var(--ms-surface-1)",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--ms-ink)" }}>
                {isId ? "Bawa Balik Balasan AI (JSON / Sculta-Pipe)" : "Bring Back AI Reply (JSON / Sculta-Pipe)"}
              </h3>
              {detectedPaste ? (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background:
                      detectedPaste.kind === "unknown"
                        ? "rgba(239, 68, 68, 0.14)"
                        : "rgba(37, 99, 235, 0.12)",
                    color: detectedPaste.kind === "unknown" ? "#dc2626" : "var(--ms-accent)",
                  }}
                >
                  {detectedPaste.summary}
                </span>
              ) : null}
            </div>

            {selectedStage === "assets" ? (
              <TextField
                label={isId ? "ID Aset (Khusus Sculta-Pipe, opsional)" : "Asset ID (for Sculta-Pipe scripts, optional)"}
                value={scultaAssetId}
                onChange={(e) => setScultaAssetId(e.target.value)}
                placeholder="e.g. vintage-brass-compass"
              />
            ) : null}

            <Textarea
              label={
                isId
                  ? "Paste JSON tahap (01-story-brief / 02-world-kit / Foundry / scene.json) atau kode Sculta-Pipe di sini"
                  : "Paste stage JSON (StoryBrief / WorldKit / Foundry / SceneDocument) or Sculta-Pipe code here"
              }
              rows={8}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={
                selectedStage === "assets"
                  ? 'smooth(38)\n_body = box(1.2, 2.0, 0.8) | bevel(all, 0.03)\nhero_prop = _body | unwrap(angle=45) | mat("blue", color=(0.15, 0.36, 0.55))'
                  : '```json\n{\n  "schema": "mehan.story_brief/v1",\n  ...\n}\n```'
              }
            />

            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <Button
                variant="primary"
                data-testid="pipeline-import-reply-btn"
                disabled={importing || !pasteText.trim()}
                onClick={() => void handleImportPaste()}
              >
                <Upload size={14} />
                <span>
                  {importing
                    ? isId
                      ? "Memvalidasi & Menyimpan..."
                      : "Validating & Saving..."
                    : isId
                      ? "Validasi & Terapkan ke Pipeline"
                      : "Validate & Apply to Pipeline"}
                </span>
              </Button>
              {importError ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    void copyText(
                      "repair-prompt",
                      buildStageRepairPrompt(selectedStage, importError, pasteText),
                      isId ? "1-Click Repair Prompt disalin!" : "1-Click Repair Prompt copied!",
                    )
                  }
                >
                  <Wrench size={13} />
                  <span>{isId ? "Salin Prompt Perbaikan (1-Klik)" : "Copy 1-Click Repair Prompt"}</span>
                </Button>
              ) : null}
            </div>

            {importError ? (
              <div
                style={{
                  padding: "9px 12px",
                  borderRadius: 10,
                  background: "rgba(239, 68, 68, 0.12)",
                  color: "#dc2626",
                  fontSize: 12,
                  whiteSpace: "pre-wrap",
                }}
              >
                {importError}
              </div>
            ) : null}

            {lastSuccessMsg ? (
              <div
                style={{
                  padding: "9px 12px",
                  borderRadius: 10,
                  background: "rgba(22, 163, 74, 0.12)",
                  color: "#15803d",
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                ✓ {lastSuccessMsg}
              </div>
            ) : null}

            {lastPreviewPng ? (
              <img
                src={lastPreviewPng}
                alt="Sculta 4-view critique preview"
                style={{
                  width: 240,
                  borderRadius: 10,
                  border: "1px solid var(--ms-border)",
                }}
              />
            ) : null}
          </section>
        )}
      </div>
    </div>
  );
}

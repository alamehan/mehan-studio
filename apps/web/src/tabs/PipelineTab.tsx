import { getAllAvailableCatalogProps } from "@mehan-studio/assets-core";
import { registerExternalGlbBytes } from "@mehan-studio/engine";
import {
  applyVoiceReply,
  buildContextualStagePrompt,
  buildStageRepairPrompt,
  classifyUniversalAiReply,
  type LocalAssetBankEntry,
} from "@mehan-studio/pipeline/browser";
import {
  type EpisodeWordMap,
  type PipelineStageId,
  type SceneDocumentV1,
  type StoryBriefV1,
  type WorldKitV1,
} from "@mehan-studio/schema";
import { Button, Segmented, Textarea, TextField } from "@mehan-studio/ui";
import {
  Bot,
  Box,
  Camera,
  Check,
  Clapperboard,
  Copy,
  Download,
  FileText,
  Globe2,
  Mic,
  Upload,
  Wand2,
  Wrench,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { studioGetJson, studioPostJson } from "../security/studioRpcClient.js";
import { salvageByoaiResponse } from "../handoff/byoaiSalvage.js";
import { useStudioStore } from "../store/studioStore.js";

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

/**
 * The six stage files behind a film (story, world, cast, scene, voice, checks), for agents and
 * power users: one stage at a time, by agent or by pasting an AI answer. Shown under "Advanced"
 * on the Director's Desk; review and export are the Desk's steps 3 and 4.
 */
export function PipelineStagesPanel({
  onGoToStep,
  initialStage = "story",
}: { onGoToStep?: (step: "preproduction" | "production") => void; initialStage?: PipelineStageId } = {}) {
  const locale = useStudioStore((s) => s.locale);
  const activeSlug = useStudioStore((s) => s.activeSlug);
  const scene = useStudioStore((s) => s.scene);
  const localAssetBank = useStudioStore((s) => s.localAssetBank);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const loadState = useStudioStore((s) => s.loadState);
  const patchScene = useStudioStore((s) => s.patchScene);
  const synthesizeNeuralVoice = useStudioStore((s) => s.synthesizeNeuralVoice);
  const showToast = useStudioStore((s) => s.showToast);

  const isId = locale === "id";
  const [selectedStage, setSelectedStage] = useState<PipelineStageId>(initialStage);
  useEffect(() => setSelectedStage(initialStage), [initialStage]);
  const [pipelineState, setPipelineState] = useState<PipelineApiState | null>(null);
  const [ideaDraft, setIdeaDraft] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [voicePaste, setVoicePaste] = useState("");
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [scultaAssetId, setScultaAssetId] = useState("");
  const [importing, setImporting] = useState(false);
  const [runningAgent, setRunningAgent] = useState(false);
  const [synthesizingVoice, setSynthesizingVoice] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [lastPreviewPng, setLastPreviewPng] = useState<string | null>(null);
  const [lastSuccessMsg, setLastSuccessMsg] = useState<string | null>(null);
  const [lastSalvageLayers, setLastSalvageLayers] = useState<string[]>([]);

  // Stage 6 — 2-Second Browser Shot Stills Strip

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
    let rawText = pasteText;
    let salvageNote = "";
    // A scene reply, or anything unrecognised pasted on the scene stage (a partial patch, a
    // truncated or chatty reply), goes through the BYOAI salvage against the current film.
    const salvageAsScene =
      detectedPaste?.kind === "scene_document" || (selectedStage === "scene" && detectedPaste?.kind === "unknown");
    if (salvageAsScene && scene) {
      const report = salvageByoaiResponse(pasteText, scene);
      if (!report.ok || !report.salvagedScene) {
        setImportError(report.warnings.join(" ") || (isId ? "Scene JSON tidak bisa dipulihkan." : "The scene JSON could not be recovered."));
        setImporting(false);
        return;
      }
      rawText = JSON.stringify(report.salvagedScene);
      setLastSalvageLayers(report.appliedLayers);
      if (report.droppedBeatIds.length > 0) {
        salvageNote = isId
          ? ` · ${report.droppedBeatIds.length} beat tidak valid dilewati`
          : ` · ${report.droppedBeatIds.length} invalid beat(s) skipped`;
      }
    } else {
      setLastSalvageLayers([]);
    }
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
        rawText,
        ...(scultaAssetId.trim() ? { assetId: scultaAssetId.trim(), titleEn: scultaAssetId.trim() } : {}),
      });
      if (resp.assetId && resp.glbBase64) {
        registerExternalGlbBytes(resp.assetId, decodeBase64ToBytes(resp.glbBase64));
      }
      if (resp.previewPngDataUri) {
        setLastPreviewPng(resp.previewPngDataUri);
      }
      setLastSuccessMsg(resp.summary + salvageNote);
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
        : `Execute Stage '${selectedStage}' cleanly for episode '${activeSlug}' following gold-standard visual quality and Alamehan cast family.`;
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

  const activeMeta = STAGE_META.find((s) => s.id === selectedStage) ?? STAGE_META[0]!;
  const currentSpeed = scene?.speechSpeed ?? 1.18;

  return (
    <div data-testid="pipeline-dashboard" className="mh-field" style={{ gap: 14 }}>
      {/* 6-Stage Interactive Stepper Rail */}
      <div role="tablist" aria-label={isId ? "Tahap produksi" : "Production stages"} className="ms-desk-stage-rail">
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
                border: 0,
                boxShadow: isSelected ? "var(--mds-selected-ring), var(--mds-shadow-raised)" : "var(--mds-shadow-raised)",
                background: isSelected ? "var(--mds-primary-soft)" : "var(--mds-surface)",
                color: "var(--mds-ink)",
                font: "inherit",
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
                    fontFamily: "var(--mds-font-mono)",
                    color: isSelected ? "var(--mds-primary-text)" : "var(--mds-ink-2)",
                  }}
                >
                  {st.num}
                </span>
                <span className={`mh-badge ${isReady ? "mh-badge-success" : status === "inferred" || status === "partial" ? "mh-badge-warning" : ""}`}>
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
              <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--mds-ink)", fontWeight: 650, fontSize: 13 }}>
                {st.icon}
                <span>{isId ? st.titleId : st.titleEn}</span>
              </div>
              <span style={{ fontSize: 11, color: "var(--mds-ink-2)", fontFamily: "var(--mds-font-mono)" }}>
                {isId ? st.subId : st.subEn}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Stage Workspace Panel */}
      <div className="ms-desk-stage-grid">
        {/* Left Card: Context & Prompt / Agent Dispatch (Stages 1-5) */}
        {selectedStage !== "qa" ? (
          <section
            style={{
              padding: 18,
              borderRadius: 14,
              border: "1px solid var(--mds-line)",
              background: "var(--mds-surface)",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ color: "var(--mds-primary-text)" }}>{activeMeta.icon}</span>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--mds-ink)" }}>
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
                background: "var(--mds-surface-subtle)",
                fontSize: 12,
                color: "var(--mds-ink-2)",
                lineHeight: 1.5,
              }}
            >
              {selectedStage === "story" ? (
                pipelineState?.storyBrief ? (
                  <>
                    <strong style={{ color: "var(--mds-ink)" }}>{pipelineState.storyBrief.title}</strong> —{" "}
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
                    <strong style={{ color: "var(--mds-ink)" }}>{pipelineState.worldKit.title}</strong> —{" "}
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
                    ? `Audio tersintesis: ${pipelineState?.voicedBeats ?? 0}/${pipelineState?.totalBeats ?? scene?.beats.length ?? 0} beat · Tempo aktif: ${currentSpeed.toFixed(2)}× (rekomendasi: 1.18×).`
                    : `Synthesized voice beats: ${pipelineState?.voicedBeats ?? 0}/${pipelineState?.totalBeats ?? scene?.beats.length ?? 0} · Active pace: ${currentSpeed.toFixed(2)}× (sweet spot: 1.18×).`}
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
            <details style={{ fontSize: 12, color: "var(--mds-ink-2)" }}>
              <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--mds-ink)" }}>
                {isId ? "Lihat isi prompt kontekstual" : "Inspect contextual prompt"}
              </summary>
              <pre
                style={{
                  marginTop: 8,
                  padding: 10,
                  borderRadius: 10,
                  background: "var(--mds-surface-subtle)",
                  maxHeight: 240,
                  overflow: "auto",
                  whiteSpace: "pre-wrap",
                  fontSize: 11,
                  fontFamily: "var(--mds-font-mono)",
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
              border: "1px solid var(--mds-line)",
              background: "var(--mds-surface)",
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--mds-ink)" }}>
              {isId ? "Kontrol Tempo Narasi & Sintesis Suara Neural" : "Narration Pace & Neural Voice Synthesis"}
            </h3>

            <div>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6, color: "var(--mds-ink-2)" }}>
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
                  { value: "1.18", label: "1.18× Snappy" },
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
                      ? "Membuat suara..."
                      : "Making voices..."
                    : isId
                      ? "Buat suara semua baris"
                      : "Make voices for every line"}
                </span>
              </Button>
              <Button variant="secondary" onClick={() => setSelectedStage("qa")} data-testid="pipeline-voice-next">
                <Camera size={14} />
                <span>{isId ? "Lanjut ke Tahap 6 (Shot Stills QA)" : "Continue to Stage 6 (Shot Stills QA)"}</span>
              </Button>
            </div>
            <p className="mh-muted" style={{ margin: 0 }}>
              {isId
                ? "Suara dibuat dengan mesin yang dipilih di Pengaturan (Gemini dengan key-mu, atau suara browser; di PC: Kokoro). Mau baris lebih ringkas? Salin prompt tahap 5, kirim ke AI-mu, lalu tempel balasannya di sini."
                : "Voices use the engine chosen in Settings (Gemini with your key, or the browser voice; on the PC: Kokoro). Want tighter lines? Copy the Stage 5 prompt, send it to your AI, then paste its reply here."}
            </p>
            <Textarea
              label={isId ? "Balasan AI (baris yang dirapikan)" : "AI reply (tightened lines)"}
              placeholder='{ "beats": [ { "id": "b01", "rawScript": "..." } ] }'
              value={voicePaste}
              onChange={(e) => setVoicePaste(e.target.value)}
              rows={4}
              mono
              testId="pipeline-voice-paste"
            />
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <Button
                variant="secondary"
                disabled={!voicePaste.trim() || !scene || importing}
                data-testid="pipeline-voice-apply"
                onClick={async () => {
                  if (!scene || !activeSlug) return;
                  const res = applyVoiceReply(voicePaste, scene);
                  if (!res.ok || res.changed.length === 0) {
                    setVoiceNote(res.problems.join(" ") || (isId ? "Tidak ada baris yang berubah." : "No line changed."));
                    return;
                  }
                  setImporting(true);
                  try {
                    await studioPostJson("/__studio/api/pipeline/import-stage", {
                      slug: activeSlug,
                      expectedStage: "scene",
                      rawText: JSON.stringify(res.scene),
                    });
                    await loadState(activeSlug);
                    await fetchPipelineState();
                    setVoicePaste("");
                    setVoiceNote(
                      (isId ? `${res.changed.length} baris diganti; buat suaranya lagi.` : `${res.changed.length} line(s) changed; make their voices again.`) +
                        (res.problems.length > 0 ? ` ${res.problems.join(" ")}` : ""),
                    );
                  } catch (err) {
                    setVoiceNote(err instanceof Error ? err.message : String(err));
                  } finally {
                    setImporting(false);
                  }
                }}
              >
                <Wand2 size={14} />
                <span>{isId ? "Terapkan baris" : "Apply lines"}</span>
              </Button>
              {voiceNote ? (
                <span className="mh-muted ms-wrap-text" data-testid="pipeline-voice-note">
                  {voiceNote}
                </span>
              ) : null}
            </div>
          </section>
        ) : selectedStage === "qa" ? (
          <section className="ms-desk-card" data-testid="pipeline-qa-pointer">
            <h3 style={{ margin: 0, font: "750 15px/1.3 var(--mds-font-display)", color: "var(--mds-ink)" }}>
              {isId ? "06 · Tinjau dan ekspor" : "06 · Review and export"}
            </h3>
            <p className="ms-desk-text">
              {isId
                ? "Still setiap shot, perbaikan per shot, dan MP4 final ada di langkah 3 dan 4 Meja Sutradara."
                : "Shot stills, per-shot fixes and the final MP4 are steps 3 and 4 of the Director's Desk."}
            </p>
            <div className="ms-desk-actions">
              <Button variant="secondary" size="sm" onClick={() => onGoToStep?.("preproduction")}>
                <Camera size={13} aria-hidden="true" />
                <span>{isId ? "Ke Tinjau" : "Go to Review"}</span>
              </Button>
              <Button variant="secondary" size="sm" onClick={() => onGoToStep?.("production")}>
                <Download size={13} aria-hidden="true" />
                <span>{isId ? "Ke Ekspor" : "Go to Export"}</span>
              </Button>
            </div>
          </section>
        ) : (
          <section
            style={{
              padding: 18,
              borderRadius: 14,
              border: "1px solid var(--mds-line)",
              background: "var(--mds-surface)",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--mds-ink)" }}>
                {isId ? "Bawa Balik Balasan AI (JSON / Sculta-Pipe)" : "Bring Back AI Reply (JSON / Sculta-Pipe)"}
              </h3>
              {detectedPaste ? (
                detectedPaste.kind === "unknown" && selectedStage === "scene" ? (
                  <span className="mh-badge mh-badge-accent ms-wrap-text" data-testid="pipeline-paste-kind">
                    {isId
                      ? "Bukan scene lengkap: akan dipulihkan dan digabung ke film ini."
                      : "Not a full scene: it will be repaired and merged into this film."}
                  </span>
                ) : (
                  <span
                    className={`mh-badge ms-wrap-text ${detectedPaste.kind === "unknown" ? "mh-badge-danger" : "mh-badge-accent"}`}
                    data-testid="pipeline-paste-kind"
                  >
                    {detectedPaste.summary}
                  </span>
                )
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
              testId="pipeline-paste-textarea"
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
              <div role="alert" className="ms-desk-callout" style={{ whiteSpace: "pre-wrap" }}>
                {importError}
              </div>
            ) : null}

            {lastSuccessMsg ? (
              <div
                role="status"
                className="mh-badge mh-badge-success"
                style={{ alignSelf: "flex-start", whiteSpace: "normal", padding: "6px 10px" }}
                data-testid="pipeline-import-success"
                data-salvage-layers={lastSalvageLayers.join(" ")}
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
                  border: "1px solid var(--mds-line)",
                }}
              />
            ) : null}
          </section>
        )}
      </div>
    </div>
  );
}

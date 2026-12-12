import {
  buildPrefilledPromptText,
  PROMPT_KIT_CARDS,
  type PromptKitCardId,
} from "@mehan-studio/pipeline/browser";
import {
  Button,
  Collapsible,
  Dialog,
  Segmented,
  Textarea,
  TextField,
} from "@mehan-studio/ui";
import { Camera, Check, Copy, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { a11y } from "../i18n/a11yCopy.js";

export interface PromptKitDialogProps {
  open: boolean;
  isId: boolean;
  selectedAssetTitle: string | null;
  authoringJsonText: string | null;
  migrationTableJsonText: string | null;
  jointTableText: string | null;
  onCapture4ViewPng: () => void;
  onCopySuccess: (cardBadge: string) => void;
  onClose: () => void;
}

const PRIMARY_CARDS = PROMPT_KIT_CARDS.filter((c) => !c.secondaryAdvanced);
const SECONDARY_CARDS = PROMPT_KIT_CARDS.filter((c) => c.secondaryAdvanced);

export function PromptKitDialog(props: PromptKitDialogProps) {
  const {
    open,
    isId,
    selectedAssetTitle,
    authoringJsonText,
    migrationTableJsonText,
    jointTableText,
    onCapture4ViewPng,
    onCopySuccess,
    onClose,
  } = props;

  const [activeCardId, setActiveCardId] = useState<PromptKitCardId>("prompt_1a_prop");
  const [patchMode, setPatchMode] = useState<"delta_patch" | "rig_migration">("delta_patch");
  const [userRequestNote, setUserRequestNote] = useState("");
  const [copiedTick, setCopiedTick] = useState(false);

  const activeCard =
    PROMPT_KIT_CARDS.find((c) => c.id === activeCardId) ?? PROMPT_KIT_CARDS[0]!;

  const compiledPromptText = useMemo(
    () =>
      buildPrefilledPromptText({
        cardId: activeCardId,
        userRequestNote,
        selectedAssetTitle: selectedAssetTitle ?? undefined,
        authoringJsonText,
        migrationTableJsonText,
        jointTableText,
        patchMode,
      }),
    [
      activeCardId,
      userRequestNote,
      selectedAssetTitle,
      authoringJsonText,
      migrationTableJsonText,
      jointTableText,
      patchMode,
    ],
  );

  const prefillStatusLabel = useMemo(() => {
    if (activeCard.prefillKind === "none") return null;
    const title = selectedAssetTitle ?? (isId ? "Aset Terpilih" : "Selected Asset");
    if (activeCard.prefillKind === "joint_table") {
      return jointTableText
        ? isId
          ? `✓ Tabel Sendi '${title}' otomatis disisipkan`
          : `✓ Joint Table for '${title}' auto-attached`
        : isId
          ? "Pilih aset 3D untuk menyisipkan Tabel Sendi otomatis"
          : "Select a 3D asset to auto-attach its Joint Table";
    }
    if (activeCard.prefillKind === "authoring_or_migration" && patchMode === "rig_migration") {
      return migrationTableJsonText
        ? isId
          ? `✓ Tabel Migrasi '${title}' otomatis disisipkan`
          : `✓ Migration Table for '${title}' auto-attached`
        : isId
          ? "Tabel Migrasi tersedia untuk aset JSON yang diimpor ke Bank Lokal"
          : "Migration Table is available for JSON assets saved in Local Bank";
    }
    return authoringJsonText
      ? isId
        ? `✓ Authoring JSON '${title}' otomatis disisipkan`
        : `✓ Authoring JSON for '${title}' auto-attached`
      : isId
        ? "Pilih aset JSON simpanan agar kodenya terisi otomatis"
        : "Select an imported JSON asset to auto-attach its Authoring JSON";
  }, [
    activeCard.prefillKind,
    patchMode,
    selectedAssetTitle,
    authoringJsonText,
    migrationTableJsonText,
    jointTableText,
    isId,
  ]);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(compiledPromptText);
    } catch {
      // Fallback for restricted headless contexts
    }
    setCopiedTick(true);
    onCopySuccess(activeCard.badge);
    window.setTimeout(() => setCopiedTick(false), 1800);
  };

  return (
    <Dialog
      open={open}
      title={
        isId
          ? "Prompt Kit AI v5.0 — Pabrik Aset 3D & Gerak"
          : "AI Prompt Kit v5.0 — 3D Asset & Motion Factory"
      }
      closeLabel={isId ? "Tutup" : "Close"}
      onClose={onClose}
      testId="prompt-kit-dialog"
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {/* Primary 5-Step Workflow Selector */}
        <div className="ms-quick-chips" role="tablist" aria-label={a11y("Prompt Kit Cards")}>
          {PRIMARY_CARDS.map((card) => {
            const active = card.id === activeCardId;
            return (
              <button
                key={card.id}
                type="button"
                className={`mh-chip ${active ? "is-active" : ""}`}
                onClick={() => {
                  setActiveCardId(card.id);
                  setCopiedTick(false);
                }}
                data-testid={`prompt-kit-tab-${card.id}`}
              >
                <strong>{card.badge}</strong>
                <span>· {isId ? card.titleId : card.titleEn}</span>
              </button>
            );
          })}
        </div>

        {/* Selected Card Summary + Smart Prefill Status */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 6,
            padding: "8px 10px",
            borderRadius: "var(--mds-r-md)",
            background: "var(--mds-surface-subtle)",
            boxShadow: "var(--mds-shadow-tray)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <strong style={{ fontSize: 13 }}>
              {activeCard.badge} — {isId ? activeCard.titleId : activeCard.titleEn}
            </strong>

            {activeCard.requires4ViewPng ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={onCapture4ViewPng}
                data-testid="prompt-kit-4view-btn"
              >
                <Camera size={13} />
                <span>{isId ? "Unduh 4-View PNG" : "Download 4-View PNG"}</span>
              </Button>
            ) : null}
          </div>

          <span className="mh-muted" style={{ fontSize: 11.5 }}>
            {isId ? activeCard.summaryId : activeCard.summaryEn}
          </span>

          {activeCard.id === "prompt_3_patch" ? (
            <Segmented<"delta_patch" | "rig_migration">
              ariaLabel={a11y("Prompt 3 Mode")}
              value={patchMode}
              onChange={setPatchMode}
              testIdPrefix="prompt3-mode"
              options={[
                {
                  value: "delta_patch",
                  label: isId ? "Mode A · Patch Bedah Kecil" : "Mode A · Surgical Delta Patch",
                },
                {
                  value: "rig_migration",
                  label: isId ? "Mode B · Migrasi Rig Lama" : "Mode B · Legacy Rig Migration",
                },
              ]}
            />
          ) : null}

          {prefillStatusLabel ? (
            <span
              className={`mh-badge ${
                prefillStatusLabel.startsWith("✓") ? "is-success" : "is-primary"
              }`}
              style={{ fontSize: 11, alignSelf: "flex-start" }}
              data-testid="prompt-kit-prefill-badge"
            >
              {prefillStatusLabel}
            </span>
          ) : null}
        </div>

        {/* Optional User Request Appender */}
        <TextField
          compact
          label={
            isId
              ? "Tulis permintaanmu (opsional, otomatis ikut tersalin di bawah prompt)"
              : "Your request note (optional, automatically appended to copied prompt)"
          }
          value={userRequestNote}
          onChange={(e) => setUserRequestNote(e.target.value)}
          placeholder={
            activeCardId === "prompt_5_motion"
              ? isId
                ? "Mis. 3 gerak khas: tarik tuas seduh, putar uap susu, & buka tutup biji kopi"
                : "E.g. 3 signature motions: pull brew lever, swing steam wand, & open lid"
              : isId
                ? "Mis. Mesin espresso retro merah krom dengan tuas seduh & laci ampas"
                : "E.g. Retro red-and-chrome espresso machine with brew lever and drip tray"
          }
          testId="prompt-kit-request-input"
        />

        {/* Read-only Verbatim Prompt Preview */}
        <Textarea
          label={
            isId
              ? `Pratinjau Prompt Siap Tempel (${Math.round(compiledPromptText.length / 3.8).toLocaleString("id-ID")} est. token)`
              : `Ready-to-Paste Prompt Preview (~${Math.round(compiledPromptText.length / 3.8).toLocaleString()} tokens)`
          }
          rows={6}
          value={compiledPromptText}
          readOnly
          onChange={() => {}}
          testId="prompt-kit-preview-textarea"
        />

        {/* Advanced / Optional Cards (Prompt 0 Multi-Image Digest & Prompt 4 Offline Previewer) */}
        <Collapsible
          title={
            isId
              ? "Alat Tambahan (Prompt 0 Ringkas Banyak Gambar & Prompt 4 Previewer Offline)"
              : "Extra Utilities (Prompt 0 Multi-Image Digest & Prompt 4 Offline Previewer)"
          }
          testId="prompt-kit-extra-collapsible"
        >
          <div className="ms-quick-chips">
            {SECONDARY_CARDS.map((card) => {
              const active = card.id === activeCardId;
              return (
                <button
                  key={card.id}
                  type="button"
                  className={`mh-chip ${active ? "is-active" : ""}`}
                  onClick={() => {
                    setActiveCardId(card.id);
                    setCopiedTick(false);
                  }}
                  data-testid={`prompt-kit-tab-${card.id}`}
                >
                  <Sparkles size={11} />
                  <strong>{card.badge}</strong>
                  <span>· {isId ? card.titleId : card.titleEn}</span>
                </button>
              );
            })}
          </div>
        </Collapsible>

        {/* Footer Actions */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <span className="mh-muted" style={{ fontSize: 11 }}>
            {isId
              ? "Setelah AI selesai menjawab, tempel langsung seluruh jawabannya ke + Impor Aset AI."
              : "Once external AI replies, paste its entire response straight into + Import AI Asset."}
          </span>

          <div style={{ display: "flex", gap: 8 }}>
            <Button variant="ghost" size="sm" onClick={onClose}>
              <span>{isId ? "Tutup" : "Close"}</span>
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleCopyPrompt()}
              data-testid="copy-prompt-kit-btn"
            >
              {copiedTick ? <Check size={14} /> : <Copy size={14} />}
              <span>
                {copiedTick
                  ? isId
                    ? "Prompt Tersalin ✓"
                    : "Copied Prompt ✓"
                  : isId
                    ? `Salin ${activeCard.badge}`
                    : `Copy ${activeCard.badge}`}
              </span>
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

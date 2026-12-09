import {
  PROMPT_0_DIGEST,
  PROMPT_1A_PROP,
  PROMPT_1B_CHARACTER,
  PROMPT_2_AUDITOR,
  PROMPT_3_PATCH,
  PROMPT_4_PREVIEWER,
  PROMPT_5_MOTION,
} from "./PromptKitData.js";

export type PromptKitCardId =
  | "prompt_1a_prop"
  | "prompt_1b_character"
  | "prompt_0_digest"
  | "prompt_2_auditor"
  | "prompt_3_patch"
  | "prompt_5_motion"
  | "prompt_4_previewer";

export interface PromptKitCardDescriptor {
  id: PromptKitCardId;
  badge: string;
  titleEn: string;
  titleId: string;
  summaryEn: string;
  summaryId: string;
  prefillKind: "none" | "authoring_json" | "authoring_or_migration" | "joint_table";
  requires4ViewPng?: boolean;
  secondaryAdvanced?: boolean;
  basePrompt: string;
}

export const PROMPT_KIT_CARDS: readonly PromptKitCardDescriptor[] = [
  {
    id: "prompt_1a_prop",
    badge: "Prompt 1A",
    titleEn: "Create 3D Object / Mechanism",
    titleId: "Buat Objek 3D / Mekanisme",
    summaryEn:
      "Generate any furniture, prop, nature, street, vehicle, or articulated mechanism in 1 fast turn (#HEX, mirrorX, mehan-rig/v1).",
    summaryId:
      "Buat objek, furnitur, alam, jalanan, kendaraan, atau alat bersendi dalam 1 giliran cepat (#HEX, mirrorX, mehan-rig/v1).",
    prefillKind: "none",
    basePrompt: PROMPT_1A_PROP,
  },
  {
    id: "prompt_1b_character",
    badge: "Prompt 1B",
    titleEn: "Create Humanoid Character (3-Turn)",
    titleId: "Buat Karakter Humanoid (3 Giliran)",
    summaryEn:
      "Timeout-proof 3-turn modular character sculptor (Turn 1 Lower Body -> Turn 2 Torso & Arms -> Turn 3 Head & Hair) compatible with all 64 Studio presets.",
    summaryId:
      "Pembuat karakter modular 3 giliran anti-timeout (Kaki -> Badan & Tangan -> Kepala & Rambut) yang langsung cocok dengan 64 preset gerak Studio.",
    prefillKind: "none",
    basePrompt: PROMPT_1B_CHARACTER,
  },
  {
    id: "prompt_2_auditor",
    badge: "Prompt 2",
    titleEn: "360° Visual Rebuild & Polish",
    titleId: "Rombak & Poles Visual 360°",
    summaryEn:
      "Auto-fills the selected asset's Authoring JSON. Attach the 📸 4-View PNG from the Studio stage to overhaul silhouette, proportions, and materials.",
    summaryId:
      "Otomatis menyisipkan JSON aset terpilih. Lampirkan 📸 4-View PNG dari panggung Studio untuk merombak proporsi, siluet, dan material.",
    prefillKind: "authoring_json",
    requires4ViewPng: true,
    basePrompt: PROMPT_2_AUDITOR,
  },
  {
    id: "prompt_3_patch",
    badge: "Prompt 3",
    titleEn: "Surgical Delta Patch & Rig Migration",
    titleId: "Patch Bedah Kecil & Migrasi Rig",
    summaryEn:
      "Outputs a compact 15-35 line mehan.foundry-patch/v1 delta without touching frozen parts, or migrates legacy assets to mehan-rig/v1.",
    summaryId:
      "Menghasilkan patch kecil mehan.foundry-patch/v1 tanpa mengubah bagian lain yang sudah bagus, atau memigrasi aset lama ke mehan-rig/v1.",
    prefillKind: "authoring_or_migration",
    requires4ViewPng: true,
    basePrompt: PROMPT_3_PATCH,
  },
  {
    id: "prompt_5_motion",
    badge: "Prompt 5",
    titleEn: "Create Motion Preset JSON",
    titleId: "Buat Preset Gerak JSON",
    summaryEn:
      "Auto-fills the selected asset's exact Joint Table & rest height H so external AI authors reusable mehan.motion-library/v1 clips.",
    summaryId:
      "Otomatis menyisipkan Tabel Sendi & tinggi aset terpilih agar AI luar membuat preset gerak mehan.motion-library/v1 yang siap diimpor.",
    prefillKind: "joint_table",
    basePrompt: PROMPT_5_MOTION,
  },
  {
    id: "prompt_0_digest",
    badge: "Prompt 0",
    titleEn: "Multi-Image Reference Digest",
    titleId: "Ringkas Banyak Gambar Referensi",
    summaryEn:
      "Use first when you have 3-6 model sheet / turnaround images so subsequent turns never time out re-reading heavy attachments.",
    summaryId:
      "Pakai di awal jika punya 3-6 gambar referensi / model sheet agar giliran berikutnya ringan dan bebas timeout.",
    prefillKind: "none",
    secondaryAdvanced: true,
    basePrompt: PROMPT_0_DIGEST,
  },
  {
    id: "prompt_4_previewer",
    badge: "Prompt 4",
    titleEn: "Offline Single-HTML Previewer (Optional)",
    titleId: "Previewer HTML Mandiri (Opsional)",
    summaryEn:
      "Only needed when testing outside Mehan Studio — Studio's + Import AI Asset now compiles Authoring JSON, patches, and motions natively.",
    summaryId:
      "Hanya dipakai bila ingin cek di luar Mehan Studio — tombol + Impor Aset AI di Studio kini langsung mendukung Authoring JSON, patch, & gerak.",
    prefillKind: "none",
    secondaryAdvanced: true,
    basePrompt: PROMPT_4_PREVIEWER,
  },
] as const;

export interface BuildPrefilledPromptOptions {
  cardId: PromptKitCardId;
  userRequestNote?: string;
  selectedAssetTitle?: string;
  authoringJsonText?: string | null;
  migrationTableJsonText?: string | null;
  jointTableText?: string | null;
  patchMode?: "delta_patch" | "rig_migration";
}

export function buildPrefilledPromptText(options: BuildPrefilledPromptOptions): string {
  const card = PROMPT_KIT_CARDS.find((c) => c.id === options.cardId) ?? PROMPT_KIT_CARDS[0]!;
  const sections: string[] = [card.basePrompt];

  if (card.prefillKind === "authoring_json" && options.authoringJsonText) {
    sections.push(
      [
        "======================================================================",
        `CURRENT ASSET JSON (${options.selectedAssetTitle ?? "Selected Studio Asset"})`,
        "======================================================================",
        "```json",
        options.authoringJsonText.trim(),
        "```",
      ].join("\n"),
    );
  } else if (card.prefillKind === "authoring_or_migration") {
    if (options.patchMode === "rig_migration" && options.migrationTableJsonText) {
      sections.push(
        [
          "======================================================================",
          `MODE B — MIGRATION TABLE (${options.selectedAssetTitle ?? "Legacy Asset"})`,
          "======================================================================",
          "```json",
          options.migrationTableJsonText.trim(),
          "```",
        ].join("\n"),
      );
    } else if (options.authoringJsonText) {
      sections.push(
        [
          "======================================================================",
          `MODE A — FROZEN AUTHORING ASSET JSON (${options.selectedAssetTitle ?? "Selected Studio Asset"})`,
          "======================================================================",
          "```json",
          options.authoringJsonText.trim(),
          "```",
        ].join("\n"),
      );
    }
  } else if (card.prefillKind === "joint_table" && options.jointTableText) {
    sections.push(
      [
        "======================================================================",
        "INPUT JOINT TABLE (AUTO-FILLED FROM MEHAN STUDIO)",
        "======================================================================",
        options.jointTableText.trim(),
      ].join("\n"),
    );
  }

  const note = options.userRequestNote?.trim();
  if (note) {
    sections.push(
      [
        "======================================================================",
        "USER REQUEST",
        "======================================================================",
        note,
      ].join("\n"),
    );
  }

  return sections.join("\n\n");
}

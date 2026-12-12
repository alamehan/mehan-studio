import { useStudioStore } from "../store/studioStore.js";

/** Indonesian for accessible names (screen-reader labels) that have no visible text of their own. */
const A11Y_ID: Record<string, string> = {
  "Primary Workspaces": "Ruang kerja utama",
  "Studio Navigation": "Navigasi studio",
  Language: "Bahasa",
  Theme: "Tema",
  "Story Scope": "Cakupan cerita",
  "Asset Library Pillars": "Bagian pustaka aset",
  "Character Sources": "Sumber tokoh",
  "Motion Library Categories": "Kategori pustaka gerak",
  "Preview StylePack": "Gaya pratinjau",
  "Camera Angle Presets": "Preset sudut kamera",
  "Zoom and Stage Controls": "Kontrol zoom dan panggung",
  "Preview Accessory": "Aksesori pratinjau",
  "Target Beat": "Beat sasaran",
  "Prompt Kit Cards": "Kartu Prompt Kit",
  "Prompt 3 Mode": "Mode Prompt 3",
  "Beat Scene Filter": "Filter adegan beat",
  "Actor Rig Style": "Gaya rig aktor",
  "Actor Accessory": "Aksesori aktor",
  "Prop Idle Motion": "Gerak diam properti",
  "Surface Socket": "Soket permukaan",
  "Ambient Place Tone": "Suasana tempat",
  "Auto Hit-Point SFX": "SFX titik benturan otomatis",
  "Canvas Format": "Format kanvas",
  "Timeline Scrub": "Geser timeline",
  Reset: "Atur ulang",
  "Render Quality": "Kualitas render",
  "Auto-Snap Y=0": "Tempel otomatis ke Y=0",
};

/** The label in the UI language (English is the key). */
export function a11y(en: keyof typeof A11Y_ID): string {
  return useStudioStore.getState().locale === "id" ? A11Y_ID[en]! : en;
}

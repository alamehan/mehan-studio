import type { SceneDocumentV1 } from "@mehan-studio/schema";

export type KokoroVoiceId =
  | "af_heart"
  | "bf_emma"
  | "am_adam"
  | "am_michael"
  | "am_fenrir"
  | "bm_george";

export const KOKORO_VOICES: readonly {
  id: KokoroVoiceId;
  labelEn: string;
  labelId: string;
  role: "narrator" | "actor";
}[] = [
  {
    id: "af_heart",
    labelEn: "Heart (Warm Documentary Narrator)",
    labelId: "Heart (Narator Dokumenter Hangat)",
    role: "narrator",
  },
  {
    id: "bf_emma",
    labelEn: "Emma (Storybook British Narrator)",
    labelId: "Emma (Narator Buku Cerita)",
    role: "narrator",
  },
  {
    id: "bm_george",
    labelEn: "George (Scholarly Scientist)",
    labelId: "George (Ilmuwan Klasik)",
    role: "actor",
  },
  {
    id: "am_michael",
    labelEn: "Michael (Modern Creator Host)",
    labelId: "Michael (Host Kreator Modern)",
    role: "actor",
  },
  {
    id: "am_fenrir",
    labelEn: "Fenrir (Physics & Telemetry Host)",
    labelId: "Fenrir (Host Fisika & Teknik)",
    role: "actor",
  },
  {
    id: "am_adam",
    labelEn: "Adam (Deep Cinema Voice)",
    labelId: "Adam (Suara Sinema Dalam)",
    role: "actor",
  },
];

/**
 * Picks distinct, expressive character vs narrator voices automatically so multi-beat dialogues
 * sound like a real cast + documentary narrator rather than a single monotone voice.
 */
export function selectKokoroVoiceForBeat(
  scene: Pick<SceneDocumentV1, "styleId" | "cast">,
  beat: Pick<SceneDocumentV1["beats"][number], "speaker">,
  beatIndex = 0,
): KokoroVoiceId {
  if (beat.speaker === "narrator") {
    return scene.styleId === "ink-storybook" ? "bf_emma" : "af_heart";
  }

  const actorId = beat.speaker.startsWith("actor:")
    ? beat.speaker.slice("actor:".length)
    : undefined;
  const castIdx = actorId ? scene.cast.findIndex((c) => c.id === actorId) : 0;
  const actor = castIdx >= 0 ? scene.cast[castIdx] : scene.cast[0];

  const explicit = actor?.voiceProfileId;
  if (explicit === "kokoro-af-heart" || explicit === "af_heart") return "af_heart";
  if (explicit === "kokoro-bf-emma" || explicit === "bf_emma") return "bf_emma";
  if (explicit === "kokoro-am-adam" || explicit === "am_adam") return "am_adam";
  if (explicit === "kokoro-am-michael" || explicit === "am_michael") return "am_michael";
  if (explicit === "kokoro-am-fenrir" || explicit === "am_fenrir") return "am_fenrir";
  if (explicit === "kokoro-bm-george" || explicit === "bm_george") return "bm_george";

  const nameHint = `${actor?.id ?? ""} ${actor?.displayName ?? ""}`.toLowerCase();
  if (
    /\b(nora|sora|maya|sari|dina|putri|ayu|lara|emma|claire|sarah|elena|hana|rani|nina|lisa|tara|nadia|alya)\b/.test(
      nameHint,
    )
  ) {
    return "bf_emma";
  }

  const costume = actor?.costumeId ?? "";
  if (costume === "lab-coat-1940" || costume === "scholar-suit") return "bm_george";
  if (costume === "casual-hoodie") return "am_michael";
  if (
    costume === "crash-test-suit" ||
    costume === "tactical-jacket" ||
    costume === "street-driver"
  ) {
    return "am_fenrir";
  }
  return (castIdx > 0 ? castIdx : beatIndex) % 2 === 1 ? "am_adam" : "am_michael";
}

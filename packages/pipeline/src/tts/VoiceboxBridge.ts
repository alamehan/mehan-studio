export interface VoiceboxModelSpec {
  id: string;
  license: "Apache-2.0" | "MIT";
  supportsParalinguistics: boolean;
}

export const COMMERCIAL_VOICEBOX_MODELS: ReadonlyMap<string, VoiceboxModelSpec> = new Map([
  ["kokoro", { id: "kokoro", license: "Apache-2.0", supportsParalinguistics: false }],
  ["qwen3-tts", { id: "qwen3-tts", license: "Apache-2.0", supportsParalinguistics: true }],
  ["chatterbox", { id: "chatterbox", license: "MIT", supportsParalinguistics: true }],
]);

export function assertVoiceboxModelCommercialSafe(modelId: string): VoiceboxModelSpec {
  const normalized = modelId.trim().toLowerCase();
  if (normalized.includes("omnivoice") || normalized.includes("luxtts") || normalized.includes("tada")) {
    throw new Error(
      `Voicebox model '${modelId}' is blocked in commercial mode (CC-BY-NC or unverified upstream license). Allowed: kokoro, qwen3-tts, chatterbox.`,
    );
  }
  const spec = COMMERCIAL_VOICEBOX_MODELS.get(normalized);
  if (!spec) {
    throw new Error(
      `Unknown Voicebox model '${modelId}'. Commercial allowlist: ${[...COMMERCIAL_VOICEBOX_MODELS.keys()].join(", ")}.`,
    );
  }
  return spec;
}

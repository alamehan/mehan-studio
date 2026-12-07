export interface LocalVoiceProfile {
  id: string;
  engine: "phonon-webgpu" | "kokoro-onnx" | "piper-verified" | "os-draft";
  upstreamCheckpoint: string;
  lang: "en" | "id" | "multi";
  license: "Apache-2.0" | "MIT" | "CC0-1.0";
  basePitchHz: number;
}

/**
 * Strictly whitelisted commercial-safe (`Apache-2.0` / `MIT` / `CC0-1.0`) voice registry.
 * Zero `CC-BY-NC` (`phonon-40m-*`, `id_ID-news_tts-medium`, `OmniVoice`) checkpoints permitted.
 */
export const COMMERCIAL_SAFE_VOICES: readonly LocalVoiceProfile[] = [
  {
    id: "kokoro-af-heart",
    engine: "kokoro-onnx",
    upstreamCheckpoint: "hexgrad/Kokoro-82M",
    lang: "multi",
    license: "Apache-2.0",
    basePitchHz: 188,
  },
  {
    id: "kokoro-bf-emma",
    engine: "kokoro-onnx",
    upstreamCheckpoint: "hexgrad/Kokoro-82M",
    lang: "multi",
    license: "Apache-2.0",
    basePitchHz: 194,
  },
  {
    id: "kokoro-bm-george",
    engine: "kokoro-onnx",
    upstreamCheckpoint: "hexgrad/Kokoro-82M",
    lang: "multi",
    license: "Apache-2.0",
    basePitchHz: 124,
  },
  {
    id: "kokoro-am-michael",
    engine: "kokoro-onnx",
    upstreamCheckpoint: "hexgrad/Kokoro-82M",
    lang: "multi",
    license: "Apache-2.0",
    basePitchHz: 132,
  },
  {
    id: "kokoro-am-fenrir",
    engine: "kokoro-onnx",
    upstreamCheckpoint: "hexgrad/Kokoro-82M",
    lang: "multi",
    license: "Apache-2.0",
    basePitchHz: 118,
  },
  {
    id: "kokoro-am-adam",
    engine: "kokoro-onnx",
    upstreamCheckpoint: "hexgrad/Kokoro-82M",
    lang: "en",
    license: "Apache-2.0",
    basePitchHz: 122,
  },
  {
    id: "phonon-en-default",
    engine: "phonon-webgpu",
    upstreamCheckpoint: "gradium/phonon-31m-en",
    lang: "en",
    license: "Apache-2.0",
    basePitchHz: 142,
  },
  {
    id: "os-draft-id",
    engine: "os-draft",
    upstreamCheckpoint: "system-speech-synthesis",
    lang: "id",
    license: "MIT",
    basePitchHz: 148,
  },
];

const BLOCKED_VOICE_PATTERNS = [
  /phonon-40m/i,
  /omnivoice/i,
  /id_ID-news_tts/i,
  /cc-by-nc/i,
];

export function resolveCommercialVoiceProfile(voiceId?: string, lang = "en"): LocalVoiceProfile {
  if (voiceId && BLOCKED_VOICE_PATTERNS.some((rx) => rx.test(voiceId))) {
    throw new Error(
      `Voice '${voiceId}' uses a non-commercial (CC-BY-NC) checkpoint and is blocked by Mehan Studio's commercial license firewall.`,
    );
  }
  const exact = voiceId ? COMMERCIAL_SAFE_VOICES.find((v) => v.id === voiceId) : undefined;
  if (exact) return exact;

  if (lang.startsWith("id")) {
    return COMMERCIAL_SAFE_VOICES.find((v) => v.lang === "multi" || v.lang === "id")!;
  }
  return COMMERCIAL_SAFE_VOICES[0]!;
}

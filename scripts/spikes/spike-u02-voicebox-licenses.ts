import { isLicenseExpressionPermissive } from "../check-license-gate.ts";
import type { SpikeReceipt } from "./spike-types.ts";

interface CandidateVoiceModel {
  id: string;
  declaredLicense: string;
  expectCommercialAllowed: boolean;
}

const VOICE_MODEL_CARDS: readonly CandidateVoiceModel[] = [
  { id: "gradium/phonon-31m-en", declaredLicense: "Apache-2.0", expectCommercialAllowed: true },
  { id: "gradium/phonon-40m-en", declaredLicense: "CC-BY-NC-4.0", expectCommercialAllowed: false },
  { id: "hexgrad/Kokoro-82M", declaredLicense: "Apache-2.0", expectCommercialAllowed: true },
  { id: "Qwen/Qwen3-TTS-12Hz-0.6B", declaredLicense: "Apache-2.0", expectCommercialAllowed: true },
  { id: "ResembleAI/chatterbox", declaredLicense: "MIT", expectCommercialAllowed: true },
  { id: "Voicebox/OmniVoice", declaredLicense: "CC-BY-NC-4.0", expectCommercialAllowed: false },
  { id: "Voicebox/LuxTTS", declaredLicense: "UNVERIFIED_UPSTREAM", expectCommercialAllowed: false },
  { id: "HumeAI/TADA", declaredLicense: "UNVERIFIED_UPSTREAM", expectCommercialAllowed: false },
];

export async function runSpikeU02(): Promise<SpikeReceipt> {
  const t0 = performance.now();
  const allowedIds: string[] = [];
  const blockedIds: string[] = [];
  let policyMatches = true;

  for (const card of VOICE_MODEL_CARDS) {
    const allowed = isLicenseExpressionPermissive(card.declaredLicense, false);
    if (allowed !== card.expectCommercialAllowed) {
      policyMatches = false;
    }
    if (allowed) {
      allowedIds.push(card.id);
    } else {
      blockedIds.push(card.id);
    }
  }

  return {
    id: "U-02",
    title: "Voicebox & Local TTS Commercial Model-Card Firewall",
    status: policyMatches ? "PASS" : "FAIL",
    elapsedMs: Number((performance.now() - t0).toFixed(2)),
    metrics: {
      evaluatedModels: VOICE_MODEL_CARDS.length,
      commercialWhitelistedCount: allowedIds.length,
      blockedNonCommercialOrUnverifiedCount: blockedIds.length,
    },
    notes: [
      `Commercial mode whitelists strictly: ${allowedIds.join(", ")}.`,
      `Blocked automatically in commercial mode: ${blockedIds.join(", ")}.`,
    ],
  };
}

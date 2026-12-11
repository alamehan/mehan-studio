import type { IntentMoodSchema } from "@mehan-studio/schema";
import type { z } from "zod";

type Mood = z.infer<typeof IntentMoodSchema>;

/**
 * Music registry: the score a film's mood asks for. Data, not code, so the AI's prompt can list
 * it and a new stem pack only needs a row here.
 */
export const MUSIC_BY_MOOD: Readonly<Record<Mood, string>> = {
  warm: "storybook-warm-01",
  calm: "storybook-warm-01",
  playful: "storybook-warm-01",
  wonder: "storybook-warm-01",
  melancholy: "acoustic-tension-01",
  mysterious: "acoustic-tension-01",
  tense: "acoustic-tension-01",
  epic: "kinetic-pulse-01",
  clinical: "whitebox-telemetry-01",
};

export function musicForMood(mood: Mood): string {
  return MUSIC_BY_MOOD[mood];
}

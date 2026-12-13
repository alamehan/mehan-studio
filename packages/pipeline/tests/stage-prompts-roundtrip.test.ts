/**
 * Every stage prompt that asks an AI for json carries a shape that the studio accepts: the
 * examples parse against the live schemas, Stage 4 carries the film's own scene, Stage 5's reply
 * applies.
 */
import { readFileSync } from "node:fs";
import { SceneDocumentV1Schema, StoryBriefV1Schema, WorldKitV1Schema } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { applyVoiceReply, buildContextualStagePrompt } from "../src/pipeline/PipelineStageKit.js";

const ep = new URL("../../../templates/starter-workspace/episodes/alamehan-sand-locomotive/", import.meta.url);
const scene = SceneDocumentV1Schema.parse(JSON.parse(readFileSync(new URL("scene.json", ep), "utf8")));
const storyBrief = StoryBriefV1Schema.parse(JSON.parse(readFileSync(new URL("01-story-brief.json", ep), "utf8")));
const worldKit = WorldKitV1Schema.parse(JSON.parse(readFileSync(new URL("02-world-kit.json", ep), "utf8")));
const ctx = { slug: scene.episodeSlug, idea: "physics", scene, storyBrief, worldKit, availableProps: [] };
const jsonBlocks = (text: string) => [...text.matchAll(/```json\s*([\s\S]*?)```/g)].map((m) => m[1]!);

describe("stage prompts round-trip", () => {
  it("Stage 1 and 2 examples parse against their schemas", () => {
    for (const [stage, schema] of [["story", StoryBriefV1Schema], ["world", WorldKitV1Schema]] as const) {
      const blocks = jsonBlocks(buildContextualStagePrompt(stage, ctx as never));
      expect(blocks.length, stage).toBeGreaterThan(0);
      const res = schema.safeParse(JSON.parse(blocks[0]!));
      expect(res.success ? [] : res.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`), stage).toEqual([]);
    }
  });

  it("Stage 4 and 6 carry the exact shapes and the film's own scene, which validates", () => {
    for (const stage of ["scene", "qa"] as const) {
      const prompt = buildContextualStagePrompt(stage, ctx as never);
      expect(prompt).toContain('"placement": { "mode": "ground"');
      expect(prompt).toContain('"framing": { "kind": "manual"');
      const doc = jsonBlocks(prompt).find((b) => b.includes('"schemaVersion"'));
      expect(doc, stage).toBeTruthy();
      expect(SceneDocumentV1Schema.safeParse(JSON.parse(doc!)).success).toBe(true);
    }
  });

  it("Stage 5 asks for tightened lines and its reply applies", () => {
    const prompt = buildContextualStagePrompt("voice", ctx as never);
    expect(prompt).toContain(`- b01 (`);
    expect(prompt).toContain('"rawScript"');
    const reply = '```json\n{ "beats": [ { "id": "b01", "rawScript": "Fisika itu kode rahasia dunia." }, { "id": "b99", "rawScript": "x" } ] }\n```';
    const res = applyVoiceReply(reply, scene);
    expect(res.changed).toEqual(["b01"]);
    expect(res.problems.join(" ")).toContain("b99");
    expect(res.scene.beats[0]?.rawScript).toBe("Fisika itu kode rahasia dunia.");
    expect(res.scene.beats[0]?.recordedAudioPath).toBeUndefined();
    expect(SceneDocumentV1Schema.safeParse(res.scene).success).toBe(true);
    expect(applyVoiceReply("no json here", scene).ok).toBe(false);
  });
});

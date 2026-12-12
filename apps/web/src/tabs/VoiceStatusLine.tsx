import { EDGE_ID_VOICES, KOKORO_VOICES } from "@mehan-studio/pipeline/browser";
import type { SceneDocumentV1 } from "@mehan-studio/schema";
import { Button } from "@mehan-studio/ui";
import { RotateCcw } from "lucide-react";
import { useSyncExternalStore } from "react";
import { getVoiceStatus, subscribeVoiceStatus, type VoiceLineStatus } from "../audio/BeatVoiceStore.js";
import { loadVoiceKey } from "../ai/aiProviders.js";
import { DESK_COPY } from "../i18n/deskCopy.js";
import { useStudioStore } from "../store/studioStore.js";

let snapshotKey = "";
let snapshot: VoiceLineStatus[] = [];
function readStatus(slug: string): VoiceLineStatus[] {
  const next = getVoiceStatus(slug);
  const key = `${slug}|${next.map((s) => `${s.beatId}:${s.state}:${s.voiceId}`).join(",")}`;
  if (key !== snapshotKey) {
    snapshotKey = key;
    snapshot = next;
  }
  return snapshot;
}

const voiceName = (id: string, isId: boolean) => {
  if (id === "recorded") return isId ? "rekaman" : "recorded";
  const v = [...EDGE_ID_VOICES, ...KOKORO_VOICES].find((x) => x.id === id);
  return v ? (isId ? v.labelId : v.labelEn).replace(/\s*\(.*\)$/, "") : id;
};

/** The film's voices, line by line: ready, spoken by the web voice for now, or failed (with Retry). */
export function VoiceStatusLine({ slug, scene }: { slug: string; scene: SceneDocumentV1 }) {
  const locale = useStudioStore((s) => s.locale);
  const retryVoices = useStudioStore((s) => s.retryVoices);
  const status = useSyncExternalStore(subscribeVoiceStatus, () => readStatus(slug));
  const copy = DESK_COPY[locale].pre;
  const isId = locale === "id";
  const total = scene.beats.filter((b) => b.rawScript.trim()).length;
  const current = status.filter((s) => scene.beats.some((b) => b.id === s.beatId));
  const web = current.filter((s) => s.state === "web-voice");
  const failed = current.filter((s) => s.state === "failed");
  const ready = current.filter((s) => s.state === "ready");
  const names = [...new Set(ready.map((s) => `${voiceName(s.voiceId, isId)}${s.via === "gemini" ? " (Gemini)" : ""}`))].join(" · ");
  const hasVoiceKey = Boolean(loadVoiceKey());

  let text: string;
  if (failed.length > 0) text = copy.voiceFailed(failed.length, failed[0]!.error ?? "");
  else if (web.length > 0) text = hasVoiceKey ? copy.voiceGeminiFailed(web.length, web[0]!.error ?? "") : copy.voiceWeb(web.length);
  else if (current.length < total) text = copy.voiceMaking(current.length, total);
  else text = copy.voiceReady(names, ready.length);

  return (
    <div className="ms-desk-actions" data-testid="desk-voice-status" data-state={failed.length ? "failed" : web.length ? "web-voice" : current.length < total ? "making" : "ready"}>
      <span className="mh-muted" role="status">
        {text}
      </span>
      {failed.length > 0 || web.length > 0 ? (
        <Button variant="ghost" size="sm" onClick={() => retryVoices()} data-testid="desk-voice-retry">
          <RotateCcw size={12} aria-hidden="true" />
          <span>{copy.voiceRetry}</span>
        </Button>
      ) : null}
    </div>
  );
}

/// <reference lib="webworker" />
/** The film's audio mix (voices, music, sound, loudness) off the main thread. */
import { type OfflineMixOptions, renderOfflineMix } from "@mehan-studio/pipeline/mixer";

export interface MixWorkerRequest {
  id: number;
  options: OfflineMixOptions;
}
export type MixWorkerReply =
  | { id: number; ok: true; left: Float32Array; right: Float32Array }
  | { id: number; ok: false; error: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.onmessage = (ev: MessageEvent<MixWorkerRequest>) => {
  const { id, options } = ev.data;
  try {
    const mix = renderOfflineMix(options);
    const { left, right } = mix.master;
    scope.postMessage({ id, ok: true, left, right } satisfies MixWorkerReply, [left.buffer, right.buffer]);
  } catch (err) {
    scope.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) } satisfies MixWorkerReply);
  }
};

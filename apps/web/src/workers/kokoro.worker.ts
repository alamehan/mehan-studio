/// <reference lib="webworker" />
/**
 * Kokoro-82M off the main thread: playback and export never stall while a voice is made.
 * One request at a time (the ONNX session is single-threaded); each reply carries the PCM.
 */
import { synthesizeKokoroNeuralInBrowser } from "@mehan-studio/pipeline/kokoro";

export interface KokoroWorkerRequest {
  id: number;
  rawScript: string;
  lang: string;
  voiceId: string;
  speed: number;
}

export type KokoroWorkerReply =
  | { id: number; ok: true; sampleRate: number; pcm: Float32Array }
  | { id: number; ok: false; error: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
let queue: Promise<void> = Promise.resolve();

scope.onmessage = (ev: MessageEvent<KokoroWorkerRequest>) => {
  const req = ev.data;
  queue = queue.then(async () => {
    try {
      const out = await synthesizeKokoroNeuralInBrowser({
        rawScript: req.rawScript,
        lang: req.lang,
        voiceId: req.voiceId as Parameters<typeof synthesizeKokoroNeuralInBrowser>[0]["voiceId"],
        speed: req.speed,
      });
      const pcm = out.audio.left;
      scope.postMessage({ id: req.id, ok: true, sampleRate: out.audio.sampleRate, pcm } satisfies KokoroWorkerReply, [pcm.buffer]);
    } catch (err) {
      scope.postMessage({ id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) } satisfies KokoroWorkerReply);
    }
  });
};

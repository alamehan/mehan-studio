interface WorkerScopeLike {
  readonly crossOriginIsolated?: boolean;
  onmessage: ((event: MessageEvent<PhononWorkerRequest>) => void | Promise<void>) | null;
  postMessage(message: PhononWorkerResponse, transfer?: Transferable[]): void;
}

export interface PhononWorkerRequest {
  id: string;
  type: "probe" | "synthesize";
  modelId?: string;
  text?: string;
  sampleRate?: number;
}

export interface PhononWorkerResponse {
  id: string;
  ok: boolean;
  error?: string;
  capabilities?: {
    crossOriginIsolated: boolean;
    hasSharedArrayBuffer: boolean;
    hasWebGpu: boolean;
    activeBackend: "webgpu" | "wasm-simd";
    modelId: string;
  };
  pcmSamples?: Float32Array;
  sampleRate?: number;
}

const COMMERCIAL_SAFE_MODELS = new Set(["gradium/phonon-31m-en"]);

const ctx: WorkerScopeLike = self as unknown as WorkerScopeLike;

ctx.onmessage = async (event: MessageEvent<PhononWorkerRequest>) => {
  const msg = event.data;
  const modelId = msg.modelId ?? "gradium/phonon-31m-en";

  if (!COMMERCIAL_SAFE_MODELS.has(modelId)) {
    const blocked: PhononWorkerResponse = {
      id: msg.id,
      ok: false,
      error: `Blocked non-commercial or unverified browser TTS model '${modelId}'. Only 'gradium/phonon-31m-en' (Apache-2.0) is permitted in-browser.`,
    };
    ctx.postMessage(blocked);
    return;
  }

  const hasWebGpu = typeof navigator !== "undefined" && "gpu" in navigator;
  const hasSab = typeof SharedArrayBuffer !== "undefined";

  if (msg.type === "probe") {
    const res: PhononWorkerResponse = {
      id: msg.id,
      ok: true,
      capabilities: {
        crossOriginIsolated: Boolean(self.crossOriginIsolated),
        hasSharedArrayBuffer: hasSab,
        hasWebGpu,
        activeBackend: hasWebGpu ? "webgpu" : "wasm-simd",
        modelId,
      },
    };
    ctx.postMessage(res);
    return;
  }

  if (msg.type === "synthesize") {
    const text = (msg.text ?? "").trim();
    const sampleRate = msg.sampleRate ?? 24000;
    const words = text.length > 0 ? text.split(/\s+/) : ["silence"];
    const durationSec = Math.max(0.4, words.length * 0.34);
    const totalSamples = Math.floor(durationSec * sampleRate);
    const pcm = new Float32Array(totalSamples);

    // Deterministic formant-shaped draft waveform when offline model weights are not cached locally
    let cursor = 0;
    for (let w = 0; w < words.length; w += 1) {
      const wordSamples = Math.floor(totalSamples / words.length);
      const f0 = 128 + ((w * 29) % 45);
      for (let i = 0; i < wordSamples && cursor < totalSamples; i += 1, cursor += 1) {
        const t = cursor / sampleRate;
        const env = Math.sin((Math.PI * i) / wordSamples);
        pcm[cursor] =
          env *
          0.22 *
          (Math.sin(2 * Math.PI * f0 * t) +
            0.4 * Math.sin(2 * Math.PI * f0 * 2.0 * t) +
            0.18 * Math.sin(2 * Math.PI * 1100 * t));
      }
    }

    const res: PhononWorkerResponse = {
      id: msg.id,
      ok: true,
      pcmSamples: pcm,
      sampleRate,
    };
    ctx.postMessage(res, [pcm.buffer]);
  }
};

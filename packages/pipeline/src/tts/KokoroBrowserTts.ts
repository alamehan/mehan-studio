import { trimAndCushionSpeechMono } from "../audio/VoiceAudioAudit.js";
import { encodeWavMono16, type StereoAudioBuffer } from "../audio/WavCodec.js";
import { type KokoroVoiceId, phonemizeScriptForKokoro } from "./KokoroG2p.js";

const HF_KOKORO_BASE = "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main";
const KOKORO_SAMPLE_RATE = 24000;
const BROWSER_CACHE_NAME = "mehan-studio-kokoro-82m-v1";

async function fetchWithBrowserCache(url: string): Promise<ArrayBuffer> {
  if (typeof caches !== "undefined") {
    try {
      const cache = await caches.open(BROWSER_CACHE_NAME);
      const hit = await cache.match(url);
      if (hit) return await hit.arrayBuffer();
      const resp = await fetch(url, { mode: "cors" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status} fetching ${url}`);
      await cache.put(url, resp.clone());
      return await resp.arrayBuffer();
    } catch {
      // Fall back to direct fetch if Cache Storage is unavailable
    }
  }
  const resp = await fetch(url, { mode: "cors" });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} fetching ${url}`);
  return await resp.arrayBuffer();
}

let browserSessionPromise: Promise<{
  ort: typeof import("onnxruntime-web/wasm");
  session: import("onnxruntime-web/wasm").InferenceSession;
}> | null = null;

const browserVoiceCache = new Map<string, Float32Array>();

/**
 * In-Browser `Kokoro-82M` (`Apache-2.0`) WASM synthesizer for pure static GitHub Pages mode (`dist-web/`):
 * Lazily downloads & caches `model_quantized.onnx` in Browser Cache Storage on demand when the creator
 * clicks `[Re-Voice]` or creates a new film without a local Node server.
 */
export async function synthesizeKokoroNeuralInBrowser(options: {
  rawScript: string;
  lang?: string;
  voiceId?: KokoroVoiceId;
  speed?: number;
}): Promise<{
  audio: StereoAudioBuffer;
  wavBytes: Uint8Array;
  voiceId: KokoroVoiceId;
}> {
  const voiceId: KokoroVoiceId = options.voiceId ?? "af_heart";
  const lang = options.lang ?? "en";
  const speed = options.speed ?? (lang.startsWith("id") ? 0.96 : 1.0);

  if (!browserSessionPromise) {
    browserSessionPromise = (async () => {
      const [ort, modelBuf] = await Promise.all([
        import("onnxruntime-web/wasm"),
        fetchWithBrowserCache(`${HF_KOKORO_BASE}/onnx/model_quantized.onnx`),
      ]);
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
      const session = await ort.InferenceSession.create(new Uint8Array(modelBuf), {
        executionProviders: ["wasm"],
      });
      return { ort, session };
    })().catch((err) => {
      browserSessionPromise = null;
      throw err;
    });
  }

  let voiceTable = browserVoiceCache.get(voiceId);
  if (!voiceTable) {
    const vBuf = await fetchWithBrowserCache(`${HF_KOKORO_BASE}/voices/${voiceId}.bin`);
    voiceTable = new Float32Array(vBuf);
    browserVoiceCache.set(voiceId, voiceTable);
  }

  const [{ ort, session }, { chunks }] = await Promise.all([
    browserSessionPromise,
    phonemizeScriptForKokoro(options.rawScript, lang),
  ]);

  const renderedParts: Float32Array[] = [];
  const interClauseSilence = new Float32Array(Math.round(KOKORO_SAMPLE_RATE * 0.14));

  for (const chunk of chunks) {
    if (chunk.tokenIds.length === 0) continue;
    const paddedIds = new BigInt64Array(chunk.tokenIds.length + 2);
    paddedIds[0] = 0n;
    for (let i = 0; i < chunk.tokenIds.length; i += 1) {
      paddedIds[i + 1] = BigInt(chunk.tokenIds[i]!);
    }
    paddedIds[paddedIds.length - 1] = 0n;

    const row = Math.min(509, Math.max(0, chunk.tokenIds.length - 1));
    const styleVec = voiceTable.slice(row * 256, (row + 1) * 256);

    const out = await session.run({
      input_ids: new ort.Tensor("int64", paddedIds, [1, paddedIds.length]),
      style: new ort.Tensor("float32", styleVec, [1, 256]),
      speed: new ort.Tensor("float32", new Float32Array([speed]), [1]),
    });
    const waveTensor = out[session.outputNames[0]!]!;
    const trimmed = trimAndCushionSpeechMono(
      new Float32Array(waveTensor.data as Float32Array),
      KOKORO_SAMPLE_RATE,
    );
    if (renderedParts.length > 0) renderedParts.push(interClauseSilence);
    renderedParts.push(trimmed);
  }

  const totalSamples = renderedParts.reduce((acc, p) => acc + p.length, 0);
  const mergedMono = new Float32Array(Math.max(1, totalSamples));
  let offset = 0;
  for (const part of renderedParts) {
    mergedMono.set(part, offset);
    offset += part.length;
  }

  return {
    audio: {
      sampleRate: KOKORO_SAMPLE_RATE,
      left: mergedMono,
      right: new Float32Array(mergedMono),
    },
    wavBytes: encodeWavMono16(mergedMono, KOKORO_SAMPLE_RATE),
    voiceId,
  };
}

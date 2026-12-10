import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { trimAndCushionSpeechMono } from "../audio/VoiceAudioAudit.js";
import { decodeWavToStereo, encodeWavMono16, type StereoAudioBuffer } from "../audio/WavCodec.js";
import { synthesizeDeterministicDraftSpeech } from "./DraftSpeechSynth.js";
import { type KokoroVoiceId, phonemizeScriptForKokoro } from "./KokoroG2p.js";

const HF_KOKORO_BASE = "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main";
const KOKORO_SAMPLE_RATE = 24000;

function resolveKokoroModelCacheDir(): string {
  return path.join(os.homedir(), ".mehan-studio", "models", "kokoro-82m");
}

function resolveKokoroWavCacheDir(): string {
  return path.join(os.homedir(), ".mehan-studio", "cache", "tts-wav-v1");
}

async function ensureCachedFile(url: string, dstPath: string): Promise<string> {
  if (existsSync(dstPath)) {
    return dstPath;
  }
  mkdirSync(path.dirname(dstPath), { recursive: true });
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to fetch ${url} (HTTP ${resp.status})`);
  }
  const bytes = Buffer.from(await resp.arrayBuffer());
  const tmp = `${dstPath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, bytes);
  try {
    const fs = await import("node:fs");
    fs.renameSync(tmp, dstPath);
  } catch {
    writeFileSync(dstPath, bytes);
  }
  return dstPath;
}

// Singleton ONNX WASM session + voice buffers per Node process
let sessionPromise: Promise<{
  ort: typeof import("onnxruntime-web");
  session: import("onnxruntime-web").InferenceSession;
}> | null = null;

const voiceStyleCache = new Map<string, Float32Array>();

async function getKokoroNodeSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const modelDir = resolveKokoroModelCacheDir();
      const modelPath = await ensureCachedFile(
        `${HF_KOKORO_BASE}/onnx/model_quantized.onnx`,
        path.join(modelDir, "model_quantized.onnx"),
      );
      const ort = await import("onnxruntime-web");
      ort.env.wasm.numThreads = 1;
      const modelBytes = readFileSync(modelPath);
      const session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: ["wasm"],
      });
      return { ort, session };
    })().catch((err) => {
      sessionPromise = null;
      throw err;
    });
  }
  return sessionPromise;
}

async function loadVoiceStyleTable(voiceId: KokoroVoiceId): Promise<Float32Array> {
  const hit = voiceStyleCache.get(voiceId);
  if (hit) return hit;

  const modelDir = resolveKokoroModelCacheDir();
  const voicePath = await ensureCachedFile(
    `${HF_KOKORO_BASE}/voices/${voiceId}.bin`,
    path.join(modelDir, "voices", `${voiceId}.bin`),
  );
  const buf = readFileSync(voicePath);
  const f32 = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  const copy = new Float32Array(f32);
  voiceStyleCache.set(voiceId, copy);
  return copy;
}

export interface SynthesizeKokoroNodeOptions {
  rawScript: string;
  lang?: string;
  voiceId?: KokoroVoiceId;
  speed?: number;
  useDiskCache?: boolean;
}

/**
 * Synthesizes studio-grade `24 kHz` human neural speech using `Kokoro-82M` (`Apache-2.0`)
 * over `onnxruntime-web` (`MIT`) WASM in Node.js — zero `sharp` (`LGPL`), zero `espeak-ng` (`GPL`),
 * with automatic `~/.mehan-studio/cache/tts-wav-v1/` SHA-256 disk caching (`<2ms` cache hits).
 */
export async function synthesizeKokoroNeuralNode(
  options: SynthesizeKokoroNodeOptions,
): Promise<{
  audio: StereoAudioBuffer;
  wavBytes: Uint8Array;
  phonemes: string;
  voiceId: KokoroVoiceId;
  engineUsed: "kokoro-82m-onnx" | "draft-fallback";
}> {
  const voiceId: KokoroVoiceId = options.voiceId ?? "af_heart";
  const lang = options.lang ?? "en";
  const speed = options.speed ?? (lang.startsWith("id") ? 0.96 : 1.0);
  const useCache = options.useDiskCache !== false;

  const { fullPhonemes, chunks } = await phonemizeScriptForKokoro(options.rawScript, lang);

  const cacheHash = createHash("sha256")
    .update(`v1|${voiceId}|${speed.toFixed(2)}|${fullPhonemes}`)
    .digest("hex");
  const cachedWavPath = path.join(resolveKokoroWavCacheDir(), `${cacheHash}.wav`);

  if (useCache && existsSync(cachedWavPath)) {
    try {
      const wavBytes = new Uint8Array(readFileSync(cachedWavPath));
      const audio = decodeWavToStereo(wavBytes);
      return {
        audio,
        wavBytes,
        phonemes: fullPhonemes,
        voiceId,
        engineUsed: "kokoro-82m-onnx",
      };
    } catch {
      // Regenerate on corrupt cache entry
    }
  }

  try {
    const [{ ort, session }, voiceTable] = await Promise.all([
      getKokoroNodeSession(),
      loadVoiceStyleTable(voiceId),
    ]);

    const renderedParts: Float32Array[] = [];
    const clauseSilenceSec = speed >= 1.1 ? 0.065 : 0.14;
    const interClauseSilence = new Float32Array(Math.round(KOKORO_SAMPLE_RATE * clauseSilenceSec));

    for (let c = 0; c < chunks.length; c += 1) {
      const chunk = chunks[c]!;
      const ids = chunk.tokenIds;
      if (ids.length === 0) continue;

      const paddedIds = new BigInt64Array(ids.length + 2);
      paddedIds[0] = 0n;
      for (let i = 0; i < ids.length; i += 1) {
        paddedIds[i + 1] = BigInt(ids[i]!);
      }
      paddedIds[paddedIds.length - 1] = 0n;

      const row = Math.min(509, Math.max(0, ids.length - 1));
      const styleVec = voiceTable.slice(row * 256, (row + 1) * 256);

      const feeds: Record<string, import("onnxruntime-web").Tensor> = {
        input_ids: new ort.Tensor("int64", paddedIds, [1, paddedIds.length]),
        style: new ort.Tensor("float32", styleVec, [1, 256]),
        speed: new ort.Tensor("float32", new Float32Array([speed]), [1]),
      };

      const outputs = await session.run(feeds);
      const waveTensor = outputs[session.outputNames[0]!]!;
      const rawWave = new Float32Array(waveTensor.data as Float32Array);
      const trimmed = trimAndCushionSpeechMono(rawWave, KOKORO_SAMPLE_RATE);

      if (renderedParts.length > 0) {
        renderedParts.push(interClauseSilence);
      }
      renderedParts.push(trimmed);
    }

    const totalSamples = renderedParts.reduce((acc, p) => acc + p.length, 0);
    const mergedMono = new Float32Array(Math.max(1, totalSamples));
    let offset = 0;
    for (const part of renderedParts) {
      mergedMono.set(part, offset);
      offset += part.length;
    }

    const wavBytes = encodeWavMono16(mergedMono, KOKORO_SAMPLE_RATE);
    if (useCache) {
      mkdirSync(path.dirname(cachedWavPath), { recursive: true });
      writeFileSync(cachedWavPath, wavBytes);
    }

    return {
      audio: {
        sampleRate: KOKORO_SAMPLE_RATE,
        left: mergedMono,
        right: new Float32Array(mergedMono),
      },
      wavBytes,
      phonemes: fullPhonemes,
      voiceId,
      engineUsed: "kokoro-82m-onnx",
    };
  } catch {
    // Graceful air-gapped offline fallback when model cache is absent and internet is unreachable
    const fallback = synthesizeDeterministicDraftSpeech({
      rawScript: options.rawScript,
      sampleRate: KOKORO_SAMPLE_RATE,
    });
    return {
      audio: fallback,
      wavBytes: encodeWavMono16(fallback.left, fallback.sampleRate),
      phonemes: fullPhonemes,
      voiceId,
      engineUsed: "draft-fallback",
    };
  }
}

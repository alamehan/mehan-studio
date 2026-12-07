import { encodeWavMono16, trimAndCushionSpeechMono } from "@mehan-studio/pipeline/browser";
import { type MicDspMetrics, processMicBufferOffline } from "./MicDspProcessor.js";

export interface ActiveMicRecordingSession {
  stopAndProcess: () => Promise<{
    wavBase64: string;
    durationSec: number;
    metrics: MicDspMetrics;
  }>;
  cancel: () => void;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + chunk));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function downsampleLinear(src: Float32Array, srcRate: number, dstRate: number): Float32Array {
  if (srcRate === dstRate || src.length === 0) return src;
  const dstLen = Math.max(1, Math.round((src.length * dstRate) / srcRate));
  const out = new Float32Array(dstLen);
  const ratio = srcRate / dstRate;
  for (let i = 0; i < dstLen; i += 1) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(src.length - 1, i0 + 1);
    const frac = pos - i0;
    out[i] = src[i0]! + (src[i1]! - src[i0]!) * frac;
  }
  return out;
}

/**
 * Starts live microphone capture for a story beat, routing the finished take through
 * Mehan Studio's `$0` podcast vocal chain (`MicDspProcessor`: noise gate + 80Hz high-pass +
 * 6.5kHz sibilance de-esser + 4:1 compressor) and encoding a clean `24 kHz` 16-bit PCM `.wav`.
 */
export async function startBeatMicRecording(): Promise<ActiveMicRecordingSession> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone capture is not supported in this browser context.");
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
    },
  });

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  const sampleRate = ctx.sampleRate;
  const source = ctx.createMediaStreamSource(stream);
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const muteSink = ctx.createGain();
  muteSink.gain.value = 0;

  const chunks: Float32Array[] = [];
  processor.onaudioprocess = (ev) => {
    const input = ev.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(input));
  };

  source.connect(processor);
  processor.connect(muteSink);
  muteSink.connect(ctx.destination);

  const cleanup = () => {
    try {
      processor.disconnect();
      source.disconnect();
      muteSink.disconnect();
    } catch {
      // Ignore
    }
    for (const track of stream.getTracks()) {
      track.stop();
    }
    void ctx.close().catch(() => {});
  };

  return {
    cancel: cleanup,
    stopAndProcess: async () => {
      cleanup();
      const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
      const rawMono = new Float32Array(Math.max(1, totalLen));
      let offset = 0;
      for (const c of chunks) {
        rawMono.set(c, offset);
        offset += c.length;
      }

      const { processed, metrics } = await processMicBufferOffline(rawMono, sampleRate);
      const at24k = downsampleLinear(processed, sampleRate, 24000);
      const cushioned = trimAndCushionSpeechMono(at24k, 24000);
      const wavBytes = encodeWavMono16(cushioned, 24000);

      return {
        wavBase64: uint8ToBase64(wavBytes),
        durationSec: Number((cushioned.length / 24000).toFixed(2)),
        metrics,
      };
    },
  };
}

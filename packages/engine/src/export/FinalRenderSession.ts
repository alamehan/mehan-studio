import * as MB from "mediabunny";
import type { StageRuntime } from "../core/StageRuntime.js";
import type { RenderMeta, RenderPacketStore, StoredDecoderConfig, StoredPacket } from "./RenderPacketStore.js";
import { encodeWav16, StoreZipWriter } from "./StoreZipWriter.js";

/**
 * Final render: the same pixels on every device, only the time differs.
 *
 * 1. Render: each frame is a Final frame (`StageRuntime.renderFinalFrame`: sub-frame motion blur
 *    and supersampling), encoded with the first video codec this device can encode (H.264, VP9,
 *    HEVC, AV1). Encoded packets are stored one GOP (2 s) at a time, so a render interrupted by a
 *    crash, a reload or a closed laptop lid resumes at the first unfinished GOP.
 * 2. Mux: the stored packets and the audio go into one MP4, written to any Mediabunny target
 *    (a stream to disk, a file, or a buffer).
 *
 * A device with no video encoder at all gets a ZIP of PNG frames plus a WAV (no ffmpeg needed).
 * The screen is kept awake while rendering.
 */

export type FinalRenderFormat = "mp4" | "png-zip";

export interface FinalRenderAudio {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
}

export interface FinalRenderProgress {
  phase: "render" | "mux" | "done";
  frame: number;
  totalFrames: number;
  resumedFromFrame: number;
}

export interface FinalRenderOptions {
  stage: StageRuntime;
  canvas: HTMLCanvasElement | OffscreenCanvas;
  fps: number;
  totalFrames: number;
  /** Sub-frames per frame (motion blur + supersampling). 1 renders plain frames. */
  subframes: number;
  /** Shutter as a fraction of the frame interval (0.5 = 180° film shutter). */
  shutter?: number;
  audio?: FinalRenderAudio;
  /** Identity of this render; stored GOPs are reused only for the same key. */
  renderKey: string;
  store: RenderPacketStore;
  /** Where the finished MP4 is written. */
  createMp4Target: () => MB.Target;
  /** Receives the PNG-sequence ZIP, used only when this device cannot encode any video codec. */
  zipSink?: (bytes: Uint8Array) => Promise<void> | void;
  preferredCodecs?: MB.VideoCodec[];
  signal?: AbortSignal;
  onProgress?: (p: FinalRenderProgress) => void;
  /** Called after each frame is on the canvas (QA probes, thumbnails). */
  onFrame?: (frameIndex: number) => void | Promise<void>;
  /** Keep stored GOPs after a successful export (default: cleared). */
  keepStoreOnSuccess?: boolean;
}

export interface FinalRenderResult {
  format: FinalRenderFormat;
  videoCodec: MB.VideoCodec | null;
  audioCodec: MB.AudioCodec | null;
  totalFrames: number;
  /** First frame rendered in this run (0 for a fresh render). */
  resumedFromFrame: number;
}

export const DEFAULT_VIDEO_CODECS: MB.VideoCodec[] = ["avc", "vp9", "hevc", "av1"];
/** Key-frame spacing; also the resume granularity. */
export const GOP_SECONDS = 2;

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function bufferSourceBytes(src: AllowSharedBufferSource): Uint8Array {
  if (ArrayBuffer.isView(src)) return new Uint8Array(src.buffer, src.byteOffset, src.byteLength).slice();
  return new Uint8Array(src as ArrayBuffer).slice();
}

export function serializeDecoderConfig(c: VideoDecoderConfig): StoredDecoderConfig {
  return {
    codec: c.codec,
    ...(c.codedWidth ? { codedWidth: c.codedWidth } : {}),
    ...(c.codedHeight ? { codedHeight: c.codedHeight } : {}),
    ...(c.description ? { descriptionB64: toBase64(bufferSourceBytes(c.description)) } : {}),
    ...(c.colorSpace ? { colorSpace: { ...c.colorSpace } } : {}),
  };
}

export function deserializeDecoderConfig(c: StoredDecoderConfig): VideoDecoderConfig {
  return {
    codec: c.codec,
    ...(c.codedWidth ? { codedWidth: c.codedWidth } : {}),
    ...(c.codedHeight ? { codedHeight: c.codedHeight } : {}),
    ...(c.descriptionB64 ? { description: fromBase64(c.descriptionB64) } : {}),
    ...(c.colorSpace ? { colorSpace: c.colorSpace } : {}),
  };
}

/** Yields to the event loop without timer clamping (keeps rendering in background tabs). */
function yieldToEventLoop(): Promise<void> {
  if (typeof MessageChannel !== "undefined") {
    return new Promise((resolve) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => {
        ch.port1.close();
        resolve();
      };
      ch.port2.postMessage(0);
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Keeps the screen awake while rendering (re-acquired after the tab becomes visible again). */
class ScreenWakeLock {
  private sentinel: WakeLockSentinel | null = null;
  private readonly onVisibility = () => {
    if (document.visibilityState === "visible") void this.acquire();
  };

  async start(): Promise<void> {
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    await this.acquire();
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.onVisibility);
  }

  private async acquire(): Promise<void> {
    try {
      this.sentinel = await navigator.wakeLock.request("screen");
    } catch {
      // Not allowed (hidden tab, battery saver): rendering continues without it.
      this.sentinel = null;
    }
  }

  async stop(): Promise<void> {
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.onVisibility);
    try {
      await this.sentinel?.release();
    } catch {
      // Already released.
    }
    this.sentinel = null;
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new Error("Render cancelled.");
}

async function canvasPngBytes(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<Uint8Array> {
  const blob =
    "convertToBlob" in canvas
      ? await canvas.convertToBlob({ type: "image/png" })
      : await new Promise<Blob>((resolve, reject) =>
          (canvas as HTMLCanvasElement).toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encode failed."))), "image/png"),
        );
  return new Uint8Array(await blob.arrayBuffer());
}

async function renderPngZip(o: FinalRenderOptions): Promise<FinalRenderResult> {
  if (!o.zipSink) throw new Error("This device cannot encode video, and no image-sequence sink was given.");
  const zip = new StoreZipWriter(o.zipSink);
  for (let f = 0; f < o.totalFrames; f += 1) {
    throwIfAborted(o.signal);
    o.stage.renderFinalFrame(f / o.fps, o.fps, { subframes: o.subframes, shutter: o.shutter ?? 0.5 });
    await o.onFrame?.(f);
    await zip.addFile(`frames/frame-${String(f).padStart(6, "0")}.png`, await canvasPngBytes(o.canvas));
    o.onProgress?.({ phase: "render", frame: f + 1, totalFrames: o.totalFrames, resumedFromFrame: 0 });
    await yieldToEventLoop();
  }
  if (o.audio) await zip.addFile("audio.wav", encodeWav16(o.audio.left, o.audio.right, o.audio.sampleRate));
  await zip.addFile(
    "README.txt",
    new TextEncoder().encode(
      `Mehan Studio image-sequence export.\nThis device has no video encoder, so frames are PNG files.\n` +
        `Frame rate: ${o.fps} fps. Frames: ${o.totalFrames}. Audio: audio.wav (48 kHz stereo).\n` +
        `Open the folder in any editor that imports image sequences, or render the MP4 on another device.\n`,
    ),
  );
  await zip.finish();
  o.onProgress?.({ phase: "done", frame: o.totalFrames, totalFrames: o.totalFrames, resumedFromFrame: 0 });
  return { format: "png-zip", videoCodec: null, audioCodec: null, totalFrames: o.totalFrames, resumedFromFrame: 0 };
}

export async function runFinalRender(o: FinalRenderOptions): Promise<FinalRenderResult> {
  const width = o.canvas.width;
  const height = o.canvas.height;
  const wake = new ScreenWakeLock();
  await wake.start();
  try {
    const codec = await MB.getFirstEncodableVideoCodec(o.preferredCodecs ?? DEFAULT_VIDEO_CODECS, {
      width,
      height,
      frameRate: o.fps,
      quality: MB.QUALITY_HIGH,
    });
    if (!codec) return await renderPngZip(o);

    const gopFrames = Math.max(1, Math.round(o.fps * GOP_SECONDS));
    const gopCount = Math.ceil(o.totalFrames / gopFrames);
    const wanted: RenderMeta = {
      renderKey: o.renderKey,
      codec,
      width,
      height,
      fps: o.fps,
      totalFrames: o.totalFrames,
      gopFrames,
    };
    let meta = await o.store.loadMeta(o.renderKey);
    const sameRender =
      meta &&
      meta.codec === wanted.codec &&
      meta.width === width &&
      meta.height === height &&
      meta.fps === o.fps &&
      meta.totalFrames === o.totalFrames &&
      meta.gopFrames === gopFrames;
    if (!sameRender) {
      await o.store.clear(o.renderKey);
      meta = { ...wanted };
      await o.store.saveMeta(meta);
    }
    const stored = new Set(await o.store.listGops(o.renderKey));
    let doneGops = 0;
    while (doneGops < gopCount && stored.has(doneGops)) doneGops += 1;
    // A decoder config is needed to mux; without one, re-render from the start.
    if (doneGops > 0 && !meta!.decoderConfig) doneGops = 0;
    const startFrame = Math.min(o.totalFrames, doneGops * gopFrames);

    if (startFrame < o.totalFrames) {
      await renderGops(o, codec, meta!, gopFrames, startFrame);
    }

    // Mux.
    throwIfAborted(o.signal);
    o.onProgress?.({ phase: "mux", frame: o.totalFrames, totalFrames: o.totalFrames, resumedFromFrame: startFrame });
    const finalMeta = (await o.store.loadMeta(o.renderKey)) ?? meta!;
    if (!finalMeta.decoderConfig) throw new Error("The video encoder gave no decoder configuration.");
    const output = new MB.Output({ format: new MB.Mp4OutputFormat(), target: o.createMp4Target() });
    const videoSource = new MB.EncodedVideoPacketSource(codec);
    output.addVideoTrack(videoSource, { frameRate: o.fps });
    let audioCodec: MB.AudioCodec | null = null;
    let audioSource: MB.AudioBufferSource | null = null;
    if (o.audio && typeof AudioBuffer !== "undefined") {
      audioCodec = await MB.getFirstEncodableAudioCodec(["aac", "opus"], {
        numberOfChannels: 2,
        sampleRate: o.audio.sampleRate,
      });
      if (audioCodec) {
        audioSource = new MB.AudioBufferSource({ codec: audioCodec, quality: MB.QUALITY_HIGH });
        output.addAudioTrack(audioSource);
      }
    }
    await output.start();

    const feedVideo = async () => {
      const decoderConfig = deserializeDecoderConfig(finalMeta.decoderConfig!);
      let first = true;
      for (let g = 0; g < gopCount; g += 1) {
        throwIfAborted(o.signal);
        for (const p of await o.store.getGop(o.renderKey, g)) {
          await videoSource.add(
            new MB.EncodedPacket(p.data, p.type, p.timestamp, p.duration),
            first ? { decoderConfig } : undefined,
          );
          first = false;
        }
      }
    };
    const feedAudio = async () => {
      if (!audioSource || !o.audio) return;
      const { left, right, sampleRate } = o.audio;
      const total = Math.min(left.length, right.length, Math.round((o.totalFrames / o.fps) * sampleRate));
      for (let off = 0; off < total; off += sampleRate) {
        const len = Math.min(sampleRate, total - off);
        const buf = new AudioBuffer({ length: len, numberOfChannels: 2, sampleRate });
        buf.getChannelData(0).set(left.subarray(off, off + len));
        buf.getChannelData(1).set(right.subarray(off, off + len));
        await audioSource.add(buf);
      }
    };
    await Promise.all([feedVideo(), feedAudio()]);
    await output.finalize();
    if (!o.keepStoreOnSuccess) await o.store.clear(o.renderKey);
    o.onProgress?.({ phase: "done", frame: o.totalFrames, totalFrames: o.totalFrames, resumedFromFrame: startFrame });
    return { format: "mp4", videoCodec: codec, audioCodec, totalFrames: o.totalFrames, resumedFromFrame: startFrame };
  } finally {
    await wake.stop();
  }
}

async function renderGops(
  o: FinalRenderOptions,
  codec: MB.VideoCodec,
  meta: RenderMeta,
  gopFrames: number,
  startFrame: number,
): Promise<void> {
  const startSec = startFrame / o.fps;
  let pendingGop = Math.floor(startFrame / gopFrames);
  let pending: StoredPacket[] = [];
  let writes: Promise<void> = Promise.resolve();
  let writeError: unknown = null;
  const queue = (job: () => Promise<void>) => {
    writes = writes.then(job).catch((err) => {
      writeError ??= err;
    });
  };

  // The encoder sees timestamps relative to this run (a fresh encoder starts at 0); stored packets
  // carry the film's absolute time.
  const output = new MB.Output({ format: new MB.Mp4OutputFormat(), target: new MB.NullTarget() });
  const source = new MB.CanvasSource(o.canvas, {
    codec,
    quality: MB.QUALITY_HIGH,
    // Key frames are forced at GOP boundaries below; no others are needed.
    keyFrameInterval: 3600,
    onEncodedPacket: (packet, encMeta) => {
      if (encMeta?.decoderConfig && !meta.decoderConfig) {
        meta.decoderConfig = serializeDecoderConfig(encMeta.decoderConfig);
        const snapshot = { ...meta };
        queue(() => o.store.saveMeta(snapshot));
      }
      const timestamp = packet.timestamp + startSec;
      const gop = Math.floor(Math.round(timestamp * o.fps) / gopFrames);
      if (gop !== pendingGop && pending.length > 0) {
        const done = pending;
        const idx = pendingGop;
        queue(() => o.store.putGop(o.renderKey, idx, done));
        pending = [];
      }
      pendingGop = gop;
      pending.push({ type: packet.type, timestamp, duration: packet.duration, data: packet.data.slice() });
    },
  });
  output.addVideoTrack(source, { frameRate: o.fps });
  await output.start();
  try {
    for (let f = startFrame; f < o.totalFrames; f += 1) {
      throwIfAborted(o.signal);
      if (writeError) throw writeError;
      o.stage.renderFinalFrame(f / o.fps, o.fps, { subframes: o.subframes, shutter: o.shutter ?? 0.5 });
      await o.onFrame?.(f);
      await source.add((f - startFrame) / o.fps, 1 / o.fps, { keyFrame: f % gopFrames === 0 });
      o.onProgress?.({ phase: "render", frame: f + 1, totalFrames: o.totalFrames, resumedFromFrame: startFrame });
      if ((f - startFrame) % 4 === 3) await yieldToEventLoop();
    }
    await output.finalize();
  } catch (err) {
    // Keep the finished GOPs for a later resume; drop the partial one.
    await output.cancel().catch(() => undefined);
    await writes;
    throw err;
  }
  if (pending.length > 0) {
    const done = pending;
    const idx = pendingGop;
    queue(() => o.store.putGop(o.renderKey, idx, done));
  }
  await writes;
  if (writeError) throw writeError;
}

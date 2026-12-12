/**
 * Device Profiler — measures what this device can do so every heavy step adapts instead
 * of failing. Composition (cameras, framing, timing) never depends on the profile; only
 * preview fidelity and which encoder the final export uses do.
 */

export type DeviceTier = "low" | "medium" | "high";
export type VideoCodecId = "avc" | "hevc" | "vp9" | "av1";
export type AudioCodecId = "aac" | "opus";

export interface DeviceProbe {
  webgl2: boolean;
  webgpu: boolean;
  gpuRenderer: string;
  maxTextureSize: number;
  /** Fill-rate micro-benchmark: shaded megapixels per second (0 when unavailable). */
  gpuMegapixelsPerSec: number;
  softwareRenderer: boolean;
  deviceMemoryGb: number | null;
  cpuCores: number;
  coarsePointer: boolean;
  videoEncoders: VideoCodecId[];
  audioEncoders: AudioCodecId[];
  storageQuotaBytes: number | null;
}

export interface PreviewSettings {
  /** Viewport preview quality tier understood by the engine. */
  quality: "draft" | "ultra";
  /** Fraction of the native canvas resolution used for preview. */
  renderScale: number;
}

export interface FinalExportSettings {
  /** Best available hardware/software encoder, or null when WebCodecs cannot encode video. */
  videoCodec: VideoCodecId | null;
  audioCodec: AudioCodecId | null;
  /** When no video encoder exists the final export falls back to a PNG image sequence. */
  fallback: "none" | "png-sequence";
}

export interface DeviceProfile {
  tier: DeviceTier;
  probe: DeviceProbe;
  preview: PreviewSettings;
  finalExport: FinalExportSettings;
  /** Human-readable reasons behind the tier, for the Info panel and diagnostics. */
  reasons: string[];
  measuredAt: string;
  /** False while encoder support is still being probed (preview settings are already final). */
  encodersProbed: boolean;
}

const PROFILE_CACHE_KEY = "mehan-studio-device-profile-v1";
const VIDEO_CODEC_PREFERENCE: VideoCodecId[] = ["avc", "vp9", "hevc", "av1"];

/** Pure classification from probe results (unit-testable, no DOM). */
export function classifyDeviceProfile(
  probe: DeviceProbe,
  measuredAt = new Date().toISOString(),
  encodersProbed = true,
): DeviceProfile {
  const reasons: string[] = [];
  let score = 0;
  let gpuPoints = 0;
  if (!probe.webgl2) {
    reasons.push("WebGL2 unavailable: preview runs at the lowest settings.");
  } else if (probe.softwareRenderer) {
    reasons.push(`Software GPU (${probe.gpuRenderer}): preview kept light.`);
  } else {
    if (probe.gpuMegapixelsPerSec >= 1500) gpuPoints = 2;
    else if (probe.gpuMegapixelsPerSec >= 400) gpuPoints = 1;
    score += gpuPoints;
    reasons.push(`GPU fill-rate ${Math.round(probe.gpuMegapixelsPerSec)} MP/s (${probe.gpuRenderer || "unknown GPU"}).`);
  }
  if (probe.deviceMemoryGb !== null) {
    if (probe.deviceMemoryGb >= 8) score += 1;
    else if (probe.deviceMemoryGb <= 2) score -= 1;
    reasons.push(`${probe.deviceMemoryGb} GB memory reported.`);
  }
  if (probe.cpuCores >= 8) score += 1;
  if (probe.coarsePointer) {
    score -= 1;
    reasons.push("Touch device: thermal headroom assumed limited.");
  }

  let tier: DeviceTier = "low";
  if (probe.webgl2 && !probe.softwareRenderer) tier = score >= 3 && gpuPoints === 2 ? "high" : score >= 1 ? "medium" : "low";

  const preview: PreviewSettings =
    tier === "high"
      ? { quality: "ultra", renderScale: 1 }
      : tier === "medium"
        ? { quality: "draft", renderScale: 1 }
        : { quality: "draft", renderScale: 0.6 };

  const videoCodec = VIDEO_CODEC_PREFERENCE.find((c) => probe.videoEncoders.includes(c)) ?? null;
  const audioCodec = probe.audioEncoders.includes("aac") ? "aac" : probe.audioEncoders.includes("opus") ? "opus" : null;
  const noEncoder = encodersProbed && !videoCodec;
  if (noEncoder) reasons.push("No WebCodecs video encoder: final export will produce a PNG image sequence.");

  return {
    tier,
    probe,
    preview,
    finalExport: { videoCodec, audioCodec, fallback: noEncoder ? "png-sequence" : "none" },
    reasons,
    measuredAt,
    encodersProbed,
  };
}

function measureGpuFillRate(gl: WebGL2RenderingContext, size: number): number {
  const vs = `#version 300 es
    in vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
  // A moderately heavy per-pixel loop approximates shading cost of a lit stylised frame.
  const fs = `#version 300 es
    precision highp float; uniform float t; out vec4 o;
    void main(){ vec2 uv = gl_FragCoord.xy / ${size.toFixed(1)}; float a = t;
      for (int i = 0; i < 48; i++) { a = sin(a * 1.31 + uv.x * 3.7) * cos(a * 0.77 + uv.y * 2.9) + uv.x * 0.01; }
      o = vec4(vec3(a * 0.5 + 0.5), 1.0); }`;
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return 0;
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tLoc = gl.getUniformLocation(prog, "t");
  gl.viewport(0, 0, size, size);
  const pixel = new Uint8Array(4);
  // Warm-up (shader compilation and driver setup are excluded from the timing).
  gl.uniform1f(tLoc, 0.1);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  let frames = 0;
  const start = performance.now();
  while (performance.now() - start < 250) {
    for (let i = 0; i < 4; i += 1) {
      gl.uniform1f(tLoc, frames * 0.01 + i);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      frames += 1;
    }
    // Synchronise so the GPU work is actually measured.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  }
  const elapsedSec = (performance.now() - start) / 1000;
  return (frames * size * size) / 1e6 / Math.max(elapsedSec, 1e-3);
}

async function probeVideoEncoders(): Promise<VideoCodecId[]> {
  if (typeof VideoEncoder === "undefined") return [];
  const candidates: Array<[VideoCodecId, string]> = [
    ["avc", "avc1.640028"],
    ["hevc", "hvc1.1.6.L120.90"],
    ["vp9", "vp09.00.40.08"],
    ["av1", "av01.0.08M.08"],
  ];
  const out: VideoCodecId[] = [];
  for (const [id, codec] of candidates) {
    try {
      const res = await VideoEncoder.isConfigSupported({ codec, width: 1920, height: 1080, framerate: 60, bitrate: 12e6 });
      if (res.supported) out.push(id);
    } catch {
      // Unsupported codec string on this browser.
    }
  }
  return out;
}

async function probeAudioEncoders(): Promise<AudioCodecId[]> {
  if (typeof AudioEncoder === "undefined") return [];
  const out: AudioCodecId[] = [];
  for (const [id, codec] of [
    ["aac", "mp4a.40.2"],
    ["opus", "opus"],
  ] as Array<[AudioCodecId, string]>) {
    try {
      const res = await AudioEncoder.isConfigSupported({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 });
      if (res.supported) out.push(id);
    } catch {
      // Unsupported on this browser.
    }
  }
  return out;
}

type BaseProbe = Omit<DeviceProbe, "videoEncoders" | "audioEncoders">;

/** Run every probe in this browser (about 0.3 s of GPU work plus encoder queries). */
export async function probeDevice(): Promise<DeviceProbe> {
  const encoders = Promise.all([probeVideoEncoders(), probeAudioEncoders()]);
  const base = await probeGpuAndSystem();
  const [videoEncoders, audioEncoders] = await encoders;
  return { ...base, videoEncoders, audioEncoders };
}

/** GPU benchmark and system facts: everything the live preview needs. */
async function probeGpuAndSystem(): Promise<BaseProbe> {
  let webgl2 = false;
  let gpuRenderer = "";
  let maxTextureSize = 0;
  let gpuMegapixelsPerSec = 0;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const gl = canvas.getContext("webgl2", { antialias: false, preserveDrawingBuffer: false });
    if (gl) {
      webgl2 = true;
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      gpuRenderer = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0;
      gpuMegapixelsPerSec = measureGpuFillRate(gl, 512);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {
    // WebGL unavailable.
  }
  let webgpu = false;
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    webgpu = Boolean(gpu && (await gpu.requestAdapter()));
  } catch {
    webgpu = false;
  }
  let storageQuotaBytes: number | null = null;
  try {
    storageQuotaBytes = (await navigator.storage?.estimate?.())?.quota ?? null;
  } catch {
    storageQuotaBytes = null;
  }
  return {
    webgl2,
    webgpu,
    gpuRenderer,
    maxTextureSize,
    gpuMegapixelsPerSec: Math.round(gpuMegapixelsPerSec),
    softwareRenderer: /swiftshader|llvmpipe|software|basic render/i.test(gpuRenderer),
    deviceMemoryGb: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null,
    cpuCores: navigator.hardwareConcurrency || 1,
    coarsePointer: typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches,
    storageQuotaBytes,
  };
}

/** Cheap GPU identity check (no benchmark) used to validate a cached profile. */
function readGpuRenderer(): string {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return "";
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return name;
  } catch {
    return "";
  }
}

let inflight: Promise<DeviceProfile> | null = null;

/**
 * Profile this device once and cache the result (re-measured when the GPU changes or the
 * cache is older than 30 days).
 *
 * The first encoder query can take seconds while the browser starts its media stack, so it
 * runs in parallel with the GPU benchmark and `onPreviewReady` fires as soon as the preview
 * tier is known; the returned promise resolves with the complete profile.
 */
export function getDeviceProfile(
  options: { force?: boolean; onPreviewReady?: (partial: DeviceProfile) => void } = {},
): Promise<DeviceProfile> {
  if (inflight && !options.force) return inflight;
  inflight = (async () => {
    if (!options.force && typeof localStorage !== "undefined") {
      try {
        const cached = JSON.parse(localStorage.getItem(PROFILE_CACHE_KEY) ?? "null") as DeviceProfile | null;
        const fresh = cached && Date.now() - Date.parse(cached.measuredAt) < 30 * 24 * 3600 * 1000;
        if (fresh && cached && readGpuRenderer() === cached.probe.gpuRenderer) {
          // Re-classify so threshold updates apply without re-running the benchmark.
          return classifyDeviceProfile(cached.probe, cached.measuredAt);
        }
      } catch {
        // Re-measure on a corrupt cache.
      }
    }
    const encoders = Promise.all([probeVideoEncoders(), probeAudioEncoders()]);
    const base = await probeGpuAndSystem();
    options.onPreviewReady?.(classifyDeviceProfile({ ...base, videoEncoders: [], audioEncoders: [] }, undefined, false));
    const [videoEncoders, audioEncoders] = await encoders;
    const profile = classifyDeviceProfile({ ...base, videoEncoders, audioEncoders });
    try {
      localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile));
    } catch {
      // The cache is optional.
    }
    return profile;
  })();
  return inflight;
}

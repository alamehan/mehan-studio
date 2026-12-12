import { describe, expect, it } from "vitest";
import { classifyDeviceProfile, type DeviceProbe } from "../src/device/deviceProfiler.js";

const base: DeviceProbe = {
  webgl2: true,
  webgpu: false,
  gpuRenderer: "Test GPU",
  maxTextureSize: 8192,
  gpuMegapixelsPerSec: 800,
  softwareRenderer: false,
  deviceMemoryGb: 8,
  cpuCores: 8,
  coarsePointer: false,
  videoEncoders: ["avc", "vp9"],
  audioEncoders: ["aac", "opus"],
  storageQuotaBytes: 10e9,
};

describe("classifyDeviceProfile", () => {
  it("gives a strong desktop the high tier with ultra preview", () => {
    const p = classifyDeviceProfile({ ...base, gpuMegapixelsPerSec: 4000 });
    expect(p.tier).toBe("high");
    expect(p.preview).toEqual({ quality: "ultra", renderScale: 1 });
    expect(p.finalExport).toEqual({ videoCodec: "avc", audioCodec: "aac", fallback: "none" });
  });

  it("keeps an integrated laptop GPU on medium even with plenty of RAM and cores", () => {
    const p = classifyDeviceProfile({ ...base, gpuMegapixelsPerSec: 686, deviceMemoryGb: 8, cpuCores: 16 });
    expect(p.tier).toBe("medium");
    expect(p.preview.quality).toBe("draft");
  });

  it("keeps a mid-range phone on medium or low with draft preview", () => {
    const p = classifyDeviceProfile({ ...base, gpuMegapixelsPerSec: 500, deviceMemoryGb: 4, cpuCores: 8, coarsePointer: true });
    expect(["medium", "low"]).toContain(p.tier);
    expect(p.preview.quality).toBe("draft");
  });

  it("drops software renderers and missing WebGL2 to the low tier", () => {
    expect(classifyDeviceProfile({ ...base, softwareRenderer: true, gpuRenderer: "SwiftShader" }).tier).toBe("low");
    const noGl = classifyDeviceProfile({ ...base, webgl2: false });
    expect(noGl.tier).toBe("low");
    expect(noGl.preview.renderScale).toBeLessThan(1);
  });

  it("falls back to a PNG sequence when no video encoder exists, preferring AVC otherwise", () => {
    const none = classifyDeviceProfile({ ...base, videoEncoders: [], audioEncoders: [] });
    expect(none.finalExport).toEqual({ videoCodec: null, audioCodec: null, fallback: "png-sequence" });
    expect(classifyDeviceProfile({ ...base, videoEncoders: ["av1", "vp9"] }).finalExport.videoCodec).toBe("vp9");
  });

  it("does not announce a PNG fallback while encoders are still being probed", () => {
    const partial = classifyDeviceProfile({ ...base, videoEncoders: [], audioEncoders: [] }, undefined, false);
    expect(partial.encodersProbed).toBe(false);
    expect(partial.finalExport.fallback).toBe("none");
    expect(partial.reasons.join(" ")).not.toMatch(/PNG/);
    expect(partial.preview).toEqual(classifyDeviceProfile(base).preview);
  });
});

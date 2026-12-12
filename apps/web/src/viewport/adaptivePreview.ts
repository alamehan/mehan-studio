/**
 * Adaptive preview resolution: every device previews the same shots; only the pixel count
 * changes. The starting scale comes from the device profile; during playback the governor watches
 * frame intervals and steps the scale down when the preview cannot hold ~24 fps, and back up (to
 * the profile's ceiling) when it has headroom. Hysteresis keeps it from oscillating.
 */

export type PreviewFormat = "9:16" | "16:9" | "1:1";

/** Draft preview base size at scale 1 (540 px on the short side). */
export function previewBaseSize(format: PreviewFormat): [number, number] {
  if (format === "16:9") return [960, 540];
  if (format === "1:1") return [540, 540];
  return [540, 960];
}

export function previewSize(format: PreviewFormat, scale: number): [number, number] {
  const [w, h] = previewBaseSize(format);
  const even = (v: number) => Math.max(2, Math.round((v * scale) / 2) * 2);
  return [even(w), even(h)];
}

export interface GovernorOptions {
  /** Highest scale allowed (the device profile's preview scale). */
  maxScale: number;
  minScale?: number;
  /** Frame interval (ms) above which the preview is too slow (default 1000/24). */
  slowMs?: number;
  /** Frame interval (ms) below which there is headroom to step back up (default 1000/50). */
  fastMs?: number;
  /** Frames averaged before a decision. */
  window?: number;
}

export class PreviewResolutionGovernor {
  private readonly maxScale: number;
  private readonly minScale: number;
  private readonly slowMs: number;
  private readonly fastMs: number;
  private readonly window: number;
  private samples: number[] = [];
  private current: number;

  constructor(options: GovernorOptions) {
    this.maxScale = Math.max(0.25, Math.min(2, options.maxScale));
    this.minScale = Math.min(this.maxScale, options.minScale ?? 0.5);
    this.slowMs = options.slowMs ?? 1000 / 24;
    this.fastMs = options.fastMs ?? 1000 / 50;
    this.window = Math.max(5, options.window ?? 45);
    this.current = this.maxScale;
  }

  get scale(): number {
    return this.current;
  }

  /** Records one frame interval; returns true when the scale changed. */
  record(frameMs: number): boolean {
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 1000) return false;
    this.samples.push(frameMs);
    if (this.samples.length < this.window) return false;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)]!;
    this.samples = [];
    const prev = this.current;
    if (median > this.slowMs) {
      this.current = Math.max(this.minScale, Math.round(this.current * 0.8 * 100) / 100);
    } else if (median < this.fastMs) {
      this.current = Math.min(this.maxScale, Math.round(this.current * 1.15 * 100) / 100);
    }
    return this.current !== prev;
  }

  /** Clears the measurement window (after a seek, a pause or a resize). */
  reset(): void {
    this.samples = [];
  }
}

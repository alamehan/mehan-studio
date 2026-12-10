import type { WorldSpline } from "@mehan-studio/schema";
import * as THREE from "three";

export interface EvaluatedSplineSample {
  position: [number, number, number];
  tangent: [number, number, number];
  yawRad: number;
  pitchRad: number;
  arcDistanceM: number;
  totalLengthM: number;
}

function easeSplineU(
  uRaw: number,
  ease: "linear" | "easeInOut" | "easeOut" | "easeIn",
): number {
  const u = Math.max(0, Math.min(1, uRaw));
  switch (ease) {
    case "linear":
      return u;
    case "easeIn":
      return u * u * u;
    case "easeOut": {
      const inv = 1 - u;
      return 1 - inv * inv * inv;
    }
    case "easeInOut":
      return -(Math.cos(Math.PI * u) - 1) * 0.5;
  }
}

/**
 * Pure deterministic arc-length-parameterized spline sampler for World-First corridors
 * (roads, railway tracks, rivers, actor walks, and Long-Take camera rails).
 */
export function evaluateWorldSplineAt(
  spline: WorldSpline,
  rawU01: number,
  ease: "linear" | "easeInOut" | "easeOut" | "easeIn" = "linear",
): EvaluatedSplineSample {
  const pts = spline.points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  if (pts.length < 2) {
    const p = pts[0] ?? new THREE.Vector3();
    return {
      position: [p.x, p.y, p.z],
      tangent: [0, 0, 1],
      yawRad: 0,
      pitchRad: 0,
      arcDistanceM: 0,
      totalLengthM: 0,
    };
  }

  const u = easeSplineU(rawU01, ease);
  if (pts.length === 2) {
    const a = pts[0]!;
    const b = pts[1]!;
    const dir = b.clone().sub(a);
    const totalLengthM = dir.length();
    const pos = a.clone().lerp(b, u);
    const tang = totalLengthM > 1e-5 ? dir.clone().divideScalar(totalLengthM) : new THREE.Vector3(0, 0, 1);
    const yawRad = Math.atan2(tang.x, tang.z);
    const pitchRad = Math.atan2(tang.y, Math.max(1e-5, Math.hypot(tang.x, tang.z)));
    return {
      position: [pos.x, pos.y, pos.z],
      tangent: [tang.x, tang.y, tang.z],
      yawRad,
      pitchRad,
      arcDistanceM: totalLengthM * u,
      totalLengthM,
    };
  }

  const curve = new THREE.CatmullRomCurve3(pts, Boolean(spline.closed), "centripetal", 0.5);
  const totalLengthM = Math.max(1e-5, curve.getLength());
  const pos = curve.getPointAt(u);
  const tang = curve.getTangentAt(u).normalize();
  const yawRad = Math.atan2(tang.x, tang.z);
  const pitchRad = Math.atan2(tang.y, Math.max(1e-5, Math.hypot(tang.x, tang.z)));

  return {
    position: [pos.x, pos.y, pos.z],
    tangent: [tang.x, tang.y, tang.z],
    yawRad,
    pitchRad,
    arcDistanceM: totalLengthM * u,
    totalLengthM,
  };
}

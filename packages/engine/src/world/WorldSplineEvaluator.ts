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
  followOffsetM = 0,
  lateralOffsetM = 0,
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

  const uBase = easeSplineU(rawU01, ease);
  if (pts.length === 2) {
    const a = pts[0]!;
    const b = pts[1]!;
    const dir = b.clone().sub(a);
    const totalLengthM = Math.max(1e-5, dir.length());
    const uRawOffset = uBase + followOffsetM / totalLengthM;
    const tang = dir.clone().divideScalar(totalLengthM);
    const pos = a.clone().addScaledVector(tang, totalLengthM * uRawOffset);
    if (Math.abs(lateralOffsetM) > 1e-5) {
      const right = new THREE.Vector3(-tang.z, 0, tang.x).normalize();
      pos.addScaledVector(right, lateralOffsetM);
    }
    const yawRad = Math.atan2(tang.x, tang.z);
    const pitchRad = Math.atan2(tang.y, Math.max(1e-5, Math.hypot(tang.x, tang.z)));
    return {
      position: [pos.x, pos.y, pos.z],
      tangent: [tang.x, tang.y, tang.z],
      yawRad,
      pitchRad,
      arcDistanceM: totalLengthM * uRawOffset,
      totalLengthM,
    };
  }

  const curve = new THREE.CatmullRomCurve3(pts, Boolean(spline.closed), "catmullrom", 0.35);
  const totalLengthM = Math.max(1e-5, curve.getLength());
  const uRawOffset = uBase + followOffsetM / totalLengthM;
  const uClamped = Math.max(0, Math.min(1, uRawOffset));
  const pos = curve.getPointAt(uClamped);
  const tang = curve.getTangentAt(uClamped).normalize();
  // Smoothly extrapolate along the endpoint tangent when coupled trailing cars sit behind u=0 or ahead of u=1
  if (uRawOffset < 0 || uRawOffset > 1) {
    const extraMeters = (uRawOffset - uClamped) * totalLengthM;
    pos.addScaledVector(tang, extraMeters);
  }
  if (Math.abs(lateralOffsetM) > 1e-5) {
    const right = new THREE.Vector3(-tang.z, 0, tang.x).normalize();
    pos.addScaledVector(right, lateralOffsetM);
  }
  const yawRad = Math.atan2(tang.x, tang.z);
  const pitchRad = Math.atan2(tang.y, Math.max(1e-5, Math.hypot(tang.x, tang.z)));

  return {
    position: [pos.x, pos.y, pos.z],
    tangent: [tang.x, tang.y, tang.z],
    yawRad,
    pitchRad,
    arcDistanceM: totalLengthM * uRawOffset,
    totalLengthM,
  };
}

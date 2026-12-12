import type { LightPlan } from "@mehan-studio/schema";
import * as THREE from "three";
import type { SolvedSceneLayout } from "../placement/SocketSolver.js";

/**
 * Applies a derived light plan to any style pack's rig. Lights are recognised by role, not by
 * name: the shadow-casting directional is the key (sun, moon or window), other directionals are
 * rim (from behind) or fill (from the front), hemisphere/ambient is sky bounce, point/spot
 * lights are practicals. The pack keeps its palette; the plan decides how much light there is
 * and where the sun stands.
 */
export function applyLightPlanToRig(root: THREE.Object3D, plan: LightPlan): void {
  const elev = THREE.MathUtils.degToRad(plan.sunElevationDeg);
  const az = THREE.MathUtils.degToRad(plan.sunAzimuthDeg);
  const sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(elev), Math.sin(Math.max(elev, THREE.MathUtils.degToRad(4))), Math.cos(az) * Math.cos(elev));
  root.traverse((obj) => {
    const light = obj as THREE.Light;
    if (!light.isLight) return;
    if ((light as THREE.DirectionalLight).isDirectionalLight) {
      const d = light as THREE.DirectionalLight;
      if (d.castShadow) {
        d.intensity = plan.key;
        d.position.copy(sunDir).multiplyScalar(11);
        if (plan.keyColorHex) d.color.set(plan.keyColorHex);
      } else if (d.position.z < 0) {
        d.intensity = plan.rim;
      } else {
        d.intensity = plan.fill;
      }
      return;
    }
    if ((light as THREE.HemisphereLight).isHemisphereLight || (light as THREE.AmbientLight).isAmbientLight) {
      light.intensity = plan.hemi;
      return;
    }
    if ((light as THREE.PointLight).isPointLight || (light as THREE.SpotLight).isSpotLight) {
      light.intensity = plan.practical;
      if (plan.practicalColorHex) light.color.set(plan.practicalColorHex);
    }
  });
}

/**
 * Motivated practicals: a warm point light inside each prop that is a light source (the candle on
 * the table lights the table and the face beside it). The pack's fixed practical, which stands
 * nowhere in particular, is dimmed once real sources exist.
 */
export function addMotivatedPracticals(
  actGroup: THREE.Object3D,
  rigRoot: THREE.Object3D,
  plan: LightPlan,
  layout: SolvedSceneLayout,
): void {
  let added = 0;
  for (const id of plan.practicalEntityIds ?? []) {
    const e = layout.entities.get(id);
    if (!e) continue;
    const b = e.worldBox;
    // Small sources (a glow stick, a candle) give less light than a lamp; the light sits just
    // above the source so the surface it stands on gets a pool, not a blown-out hot spot.
    const height = b.max.y - b.min.y;
    const sizeScale = Math.max(0.45, Math.min(1, height / 0.6));
    // A tall source (street lamp, lighthouse) lights the ground far below it: with inverse-square
    // falloff it needs ~h² more output to leave the same pool a desk lamp leaves on its desk.
    const reach = Math.max(1, (height / 1.2) ** 2);
    const light = new THREE.PointLight(
      plan.practicalColorHex ?? "#ffcf8a",
      plan.practical * 0.8 * sizeScale * reach,
      Math.max(7, height * 3),
      2,
    );
    light.name = `practical-${id}`;
    light.position.set((b.min.x + b.max.x) / 2, b.max.y + 0.22, (b.min.z + b.max.z) / 2);
    actGroup.add(light);
    added += 1;
  }
  if (added === 0) return;
  rigRoot.traverse((obj) => {
    const l = obj as THREE.PointLight;
    if (l.isPointLight) l.intensity *= 0.35;
  });
}

/**
 * Tints the ground of an environment (snow cover, sand, ash): large horizontal surfaces near the
 * floor, found by shape rather than by builder-specific names.
 */
/** Wet ground after rain: darker, glossy, so it mirrors the sky and the set. Rocks stay dry-ish. */
export function applyWetGround(envRoot: THREE.Object3D): number {
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const seen = new Set<THREE.Material>();
  envRoot.updateMatrixWorld(true);
  envRoot.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    box.setFromObject(mesh);
    box.getSize(size);
    const flat = size.y < Math.max(size.x, size.z) * 0.6;
    if (size.x * size.z < 6 || !flat || box.max.y > 0.6) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std.isMeshStandardMaterial || seen.has(m) || std.transparent || std.userData.wet) continue;
      seen.add(m);
      std.userData.wet = true;
      std.roughness = Math.min(std.roughness, 0.24);
      std.color.multiplyScalar(0.72);
      std.envMapIntensity = Math.max(std.envMapIntensity ?? 1, 1.6);
      std.needsUpdate = true;
    }
  });
  return seen.size;
}

export function applyGroundTint(envRoot: THREE.Object3D, hex: string, strength = 0.85): void {
  const tint = new THREE.Color(hex);
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const seen = new Set<THREE.Material>();
  envRoot.updateMatrixWorld(true);
  envRoot.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    box.setFromObject(mesh);
    box.getSize(size);
    const footprint = size.x * size.z;
    const flat = size.y < Math.max(size.x, size.z) * 0.6;
    // Ground only: hills and rocks keep their colour so a snowfield still has dark accents.
    if (footprint < 24 || !flat || box.min.y > 0.5 || box.max.y > 0.6) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const c = (m as THREE.MeshStandardMaterial).color;
      if (!c || seen.has(m)) continue;
      seen.add(m);
      // A painted ground (grass) under snow or sand: the paint goes, or the tint only darkens
      // the grass; the surface detail pass gives the bare ground its own mottle afterwards.
      const std = m as THREE.MeshStandardMaterial;
      if (std.map) {
        std.map = null;
        std.needsUpdate = true;
      }
      c.lerp(tint, strength);
    }
    // Terrains painted per vertex (world kits) carry their colour in the geometry.
    const colors = mesh.geometry.getAttribute("color") as THREE.BufferAttribute | undefined;
    if (colors && mats.some((m) => (m as THREE.MeshStandardMaterial).vertexColors)) {
      for (let i = 0; i < colors.count; i += 1) {
        colors.setXYZ(
          i,
          colors.getX(i) + (tint.r - colors.getX(i)) * strength,
          colors.getY(i) + (tint.g - colors.getY(i)) * strength,
          colors.getZ(i) + (tint.b - colors.getZ(i)) * strength,
        );
      }
      colors.needsUpdate = true;
    }
  });
}

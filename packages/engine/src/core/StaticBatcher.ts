import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { DisposablePool } from "../math/DeterministicRng.js";

/**
 * Merges meshes that never move relative to each other into one mesh per material, so a set or
 * a character costs a handful of draw calls instead of hundreds (each mesh is drawn again in the
 * shadow pass). A mesh joins the batch of its nearest anchor: the nearest ancestor that moves on
 * its own (a joint, for a character) or the root. Groups stay in place, so lookups by node name
 * and joint transforms keep working; only plain, opaque, visible leaf meshes are merged.
 */
export function batchRigidMeshes(
  root: THREE.Object3D,
  options: { pool: DisposablePool; isAnchor?: (node: THREE.Object3D) => boolean },
): { before: number; after: number } {
  const isAnchor = options.isAnchor ?? (() => false);
  root.updateMatrixWorld(true);

  const candidates = new Set<THREE.Mesh>();
  let before = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    before += 1;
    if (isBatchable(mesh, root)) candidates.add(mesh);
  });

  const anchorOf = (mesh: THREE.Object3D): THREE.Object3D => {
    let node = mesh.parent;
    while (node && node !== root && !isAnchor(node)) node = node.parent;
    return node ?? root;
  };

  const groups = new Map<string, { anchor: THREE.Object3D; template: THREE.Mesh; members: THREE.Mesh[] }>();
  for (const mesh of candidates) {
    const anchor = anchorOf(mesh);
    const material = mesh.material as THREE.Material;
    const key = [
      anchor.uuid,
      material.uuid,
      mesh.castShadow ? 1 : 0,
      mesh.receiveShadow ? 1 : 0,
      mesh.renderOrder,
      mesh.frustumCulled ? 1 : 0,
      attributeSignature(mesh.geometry),
    ].join("|");
    const g = groups.get(key);
    if (g) g.members.push(mesh);
    else groups.set(key, { anchor, template: mesh, members: [mesh] });
  }

  const inverseAnchor = new THREE.Matrix4();
  const rel = new THREE.Matrix4();
  const merged: Array<{ anchor: THREE.Object3D; mesh: THREE.Mesh; members: THREE.Mesh[] }> = [];
  for (const g of groups.values()) {
    if (g.members.length < 2) continue;
    inverseAnchor.copy(g.anchor.matrixWorld).invert();
    const parts: THREE.BufferGeometry[] = [];
    for (const m of g.members) {
      const geo = m.geometry.clone();
      geo.clearGroups();
      rel.multiplyMatrices(inverseAnchor, m.matrixWorld);
      geo.applyMatrix4(rel);
      if (rel.determinant() < 0) flipWinding(geo);
      parts.push(geo);
    }
    const geometry = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    if (!geometry) continue;
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    options.pool.track(geometry);
    const t = g.template;
    const mesh = new THREE.Mesh(geometry, t.material);
    mesh.name = `batch:${g.anchor.name || "root"}`;
    mesh.castShadow = t.castShadow;
    mesh.receiveShadow = t.receiveShadow;
    mesh.renderOrder = t.renderOrder;
    mesh.frustumCulled = t.frustumCulled;
    merged.push({ anchor: g.anchor, mesh, members: g.members });
  }

  for (const { anchor, mesh, members } of merged) {
    for (const m of members) {
      // Anything else hanging off a merged mesh stays where it is in the world.
      for (const child of [...m.children]) {
        if (!candidates.has(child as THREE.Mesh) || !members.includes(child as THREE.Mesh)) {
          m.parent?.attach(child);
        }
      }
      m.removeFromParent();
    }
    anchor.add(mesh);
  }

  let after = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) after += 1;
  });
  return { before, after };
}

function isBatchable(mesh: THREE.Mesh, root: THREE.Object3D): boolean {
  const m = mesh as THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean };
  if (m.isInstancedMesh || m.isSkinnedMesh || m.isBatchedMesh) return false;
  if (mesh.userData.noBatch) return false;
  if (Array.isArray(mesh.material) || !mesh.material) return false;
  const mat = mesh.material as THREE.Material;
  if (mat.transparent) return false;
  if (mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
  const geo = mesh.geometry;
  // Groups only matter with a material array (a single material draws the whole geometry).
  if (!geo?.getAttribute("position")) return false;
  if (Object.keys(geo.morphAttributes).length > 0) return false;
  for (const attr of Object.values(geo.attributes)) {
    if ((attr as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) return false;
  }
  for (let node: THREE.Object3D | null = mesh; node; node = node.parent) {
    if (!node.visible) return false;
    if (node === root) break;
  }
  // Mirrored, non-indexed geometry would need its triangles reordered: leave it alone.
  if (!geo.index && mesh.matrixWorld.determinant() < 0) return false;
  return true;
}

function attributeSignature(geo: THREE.BufferGeometry): string {
  const names = Object.keys(geo.attributes).sort();
  const parts = names.map((n) => {
    const a = geo.attributes[n] as THREE.BufferAttribute;
    return `${n}:${a.itemSize}:${a.normalized ? 1 : 0}:${a.array.constructor.name}`;
  });
  return `${geo.index ? "i" : "n"}[${parts.join(",")}]`;
}

function flipWinding(geo: THREE.BufferGeometry): void {
  const index = geo.index;
  if (!index) return;
  const arr = index.array;
  for (let i = 0; i + 2 < arr.length; i += 3) {
    const t = arr[i + 1]!;
    arr[i + 1] = arr[i + 2]!;
    arr[i + 2] = t;
  }
  index.needsUpdate = true;
}

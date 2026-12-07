import {
  type BakedTrackRef,
  type DecodedTakeBuffer,
  type EpisodeWordMap,
  resolveTimeAnchor,
  sampleTakeEntityAt,
} from "@mehan-studio/schema";
import type { StylePackDefinition } from "@mehan-studio/styles";
import * as THREE from "three";
import type { DisposablePool } from "../math/DeterministicRng.js";

export interface LoadedTakeTrack {
  ref: BakedTrackRef;
  buffer: DecodedTakeBuffer;
  startSec: number;
  meshes: THREE.Mesh[];
}

export class TakePlayer {
  readonly root = new THREE.Group();
  private readonly tracks: LoadedTakeTrack[] = [];
  private readonly dynamicWorldPositions = new Map<string, THREE.Vector3>();

  constructor() {
    this.root.name = "take-player-root";
  }

  buildTracks(options: {
    trackRefs: readonly BakedTrackRef[];
    decodedBuffers: ReadonlyMap<string, DecodedTakeBuffer>;
    wordMap: EpisodeWordMap;
    stylePack: StylePackDefinition;
    styleParams?: Record<string, string | number | boolean>;
    pool: DisposablePool;
  }): void {
    this.clear();
    const { trackRefs, decodedBuffers, wordMap, stylePack, styleParams, pool } = options;

    for (const ref of trackRefs) {
      const buffer = decodedBuffers.get(ref.id) ?? decodedBuffers.get(ref.binPath);
      if (!buffer) continue;

      const startSec = resolveTimeAnchor(ref.startAt, wordMap).sec;
      const meshes: THREE.Mesh[] = [];

      for (const ent of buffer.entities) {
        const dims = ent.dimensions ?? [0.4, 0.4, 0.4];
        const role =
          ent.kind === "glass_shard"
            ? "glass"
            : ent.kind === "vehicle"
              ? "metal"
              : ent.kind === "ragdoll_bone"
                ? "fabric"
                : "wood";

        const mat = pool.track(
          stylePack.createMaterial(
            role,
            ent.colorHex !== undefined ? { tintHex: ent.colorHex } : undefined,
            styleParams,
          ),
        );
        const geo = pool.track(new THREE.BoxGeometry(dims[0], dims[1], dims[2]));
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = `take-ent-${ent.id}`;
        mesh.castShadow = ent.kind !== "glass_shard";
        mesh.receiveShadow = true;
        this.root.add(mesh);
        meshes.push(mesh);
      }

      this.tracks.push({ ref, buffer, startSec, meshes });
    }
  }

  evaluateAt(timeSec: number): ReadonlyMap<string, THREE.Vector3> {
    this.dynamicWorldPositions.clear();

    for (const track of this.tracks) {
      const localSec = timeSec - track.startSec;
      const visible = localSec >= -0.001;
      for (let i = 0; i < track.meshes.length; i += 1) {
        const mesh = track.meshes[i]!;
        mesh.visible = visible;
        if (!visible) continue;

        const sampled = sampleTakeEntityAt(track.buffer, i, Math.max(0, localSec));
        mesh.position.set(...sampled.position);
        mesh.quaternion.set(...sampled.quaternion);

        const ent = track.buffer.entities[i];
        if (ent) {
          this.dynamicWorldPositions.set(ent.id, mesh.position.clone());
        }
      }
    }

    return this.dynamicWorldPositions;
  }

  clear(): void {
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]!);
    }
    this.tracks.length = 0;
    this.dynamicWorldPositions.clear();
  }
}

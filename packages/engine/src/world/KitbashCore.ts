import { findCatalogProp } from "@mehan-studio/assets-core";
import type { SceneDocumentV1 } from "@mehan-studio/schema";
import type { StylePackDefinition } from "@mehan-studio/styles";
import * as THREE from "three";
import { Brush, Evaluator, SUBTRACTION } from "three-bvh-csg";
import { deterministicWave, type DisposablePool } from "../math/DeterministicRng.js";

export interface BuiltEnvironment {
  root: THREE.Group;
  wallBoxes: THREE.Box3[];
}

export interface BuiltCatalogProp {
  id: string;
  assetId: string;
  root: THREE.Group;
  updateAt?(timeSec: number): void;
}

/**
 * Returns deterministic analytical wall obstacle AABBs for a given `environment.builder`
 * so `CameraSolver` and headless `MathSafeZoneLinter` run in `<1ms` without building GPU meshes.
 */
export function getEnvironmentWallBoxes(
  builder: SceneDocumentV1["environment"]["builder"],
): THREE.Box3[] {
  if (builder === "interior_room") {
    return [
      // Back wall at z = -3.6
      new THREE.Box3(new THREE.Vector3(-4.6, 0, -3.85), new THREE.Vector3(4.6, 3.6, -3.55)),
      // Left wall at x = -4.5
      new THREE.Box3(new THREE.Vector3(-4.75, 0, -3.85), new THREE.Vector3(-4.45, 3.6, 4.5)),
      // Right wall at x = +4.5
      new THREE.Box3(new THREE.Vector3(4.45, 0, -3.85), new THREE.Vector3(4.75, 3.6, 4.5)),
    ];
  }
  return [];
}

function createWhiteboxGridFloorMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldPos;

      float gridLine(vec2 coord, float stepSize, float thickness) {
        vec2 g = abs(fract(coord / stepSize - 0.5) - 0.5) / fwidth(coord / stepSize);
        float line = min(g.x, g.y);
        return 1.0 - min(line / thickness, 1.0);
      }

      void main() {
        float minor = gridLine(vWorldPos.xz, 1.0, 1.15);
        float major = gridLine(vWorldPos.xz, 10.0, 1.85);
        float distFade = clamp(1.0 - length(vWorldPos.xz) / 48.0, 0.0, 1.0);

        vec3 base = vec3(0.957, 0.965, 0.976); // #f4f6f9
        vec3 col = mix(base, vec3(0.82, 0.855, 0.90), minor * 0.65 * distFade);
        col = mix(col, vec3(0.55, 0.62, 0.72), major * 0.85 * distFade);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function buildEnvironmentWorld(options: {
  environment: SceneDocumentV1["environment"];
  stylePack: StylePackDefinition;
  styleParams?: Record<string, string | number | boolean>;
  pool: DisposablePool;
}): BuiltEnvironment {
  const { environment, stylePack, styleParams, pool } = options;
  const root = new THREE.Group();
  root.name = `env-${environment.builder}`;
  const wallBoxes = getEnvironmentWallBoxes(environment.builder);

  switch (environment.builder) {
    case "interior_room": {
      const floorMat = pool.track(stylePack.createMaterial("wood", undefined, styleParams));
      const wallMat = pool.track(stylePack.createMaterial("stone", undefined, styleParams));
      const frameMat = pool.track(stylePack.createMaterial("metal", undefined, styleParams));

      const floor = new THREE.Mesh(pool.track(new THREE.BoxGeometry(9.2, 0.16, 8.4)), floorMat);
      floor.position.set(0, -0.08, 0.3);
      floor.receiveShadow = true;
      root.add(floor);

      // Boolean CSG window aperture cut into the back wall using three-bvh-csg
      const wallBaseGeo = new THREE.BoxGeometry(9.2, 3.6, 0.28);
      const windowCutGeo = new THREE.BoxGeometry(2.2, 1.5, 0.8);
      const wallBrush = new Brush(wallBaseGeo, wallMat);
      wallBrush.position.set(0, 1.8, -3.7);
      wallBrush.updateMatrixWorld(true);

      const cutBrush = new Brush(windowCutGeo, wallMat);
      cutBrush.position.set(1.6, 2.0, -3.7);
      cutBrush.updateMatrixWorld(true);

      const evaluator = new Evaluator();
      evaluator.useGroups = false;
      const carvedWall = evaluator.evaluate(wallBrush, cutBrush, SUBTRACTION);
      pool.track(carvedWall.geometry);
      carvedWall.receiveShadow = true;
      carvedWall.castShadow = true;
      root.add(carvedWall);

      wallBrush.disposeCacheData();
      cutBrush.disposeCacheData();
      wallBaseGeo.dispose();
      windowCutGeo.dispose();

      // Side walls
      const sideGeo = pool.track(new THREE.BoxGeometry(0.28, 3.6, 8.4));
      const leftWall = new THREE.Mesh(sideGeo, wallMat);
      leftWall.position.set(-4.6, 1.8, 0.3);
      leftWall.receiveShadow = true;
      const rightWall = new THREE.Mesh(sideGeo, wallMat);
      rightWall.position.set(4.6, 1.8, 0.3);
      rightWall.receiveShadow = true;
      root.add(leftWall, rightWall);

      // Window sill trim
      const sill = new THREE.Mesh(pool.track(new THREE.BoxGeometry(2.36, 0.08, 0.36)), frameMat);
      sill.position.set(1.6, 1.24, -3.7);
      root.add(sill);
      break;
    }

    case "exterior_trench": {
      const earthMat = pool.track(stylePack.createMaterial("stone", { tintHex: 0x57534e }, styleParams));
      const plankMat = pool.track(stylePack.createMaterial("wood", { tintHex: 0x78350f }, styleParams));

      const blockGeo = new THREE.BoxGeometry(16, 2.4, 16);
      const channelGeo = new THREE.BoxGeometry(3.2, 1.6, 16.4);
      const blockBrush = new Brush(blockGeo, earthMat);
      blockBrush.position.set(0, -0.4, 0);
      blockBrush.updateMatrixWorld(true);

      const channelBrush = new Brush(channelGeo, earthMat);
      channelBrush.position.set(0, 0.8, 0);
      channelBrush.updateMatrixWorld(true);

      const evaluator = new Evaluator();
      evaluator.useGroups = false;
      const trenchMesh = evaluator.evaluate(blockBrush, channelBrush, SUBTRACTION);
      pool.track(trenchMesh.geometry);
      trenchMesh.receiveShadow = true;
      root.add(trenchMesh);

      blockBrush.disposeCacheData();
      channelBrush.disposeCacheData();
      blockGeo.dispose();
      channelGeo.dispose();

      // Duckboard floor planks at y = 0
      const plankGeo = pool.track(new THREE.BoxGeometry(2.6, 0.06, 0.45));
      for (let z = -5; z <= 5; z += 1.0) {
        const p = new THREE.Mesh(plankGeo, plankMat);
        p.position.set(0, -0.03, z);
        p.receiveShadow = true;
        root.add(p);
      }
      break;
    }

    case "exterior_road": {
      const asphaltMat = pool.track(stylePack.createMaterial("stone", { tintHex: 0x1e293b }, styleParams));
      const curbMat = pool.track(stylePack.createMaterial("stone", { tintHex: 0x94a3b8 }, styleParams));
      const stripeMat = pool.track(stylePack.createMaterial("paper", { tintHex: 0xfacc15 }, styleParams));

      const road = new THREE.Mesh(pool.track(new THREE.BoxGeometry(10, 0.16, 36)), asphaltMat);
      road.position.set(0, -0.08, 0);
      road.receiveShadow = true;
      root.add(road);

      const sidewalkGeo = pool.track(new THREE.BoxGeometry(4, 0.28, 36));
      const swL = new THREE.Mesh(sidewalkGeo, curbMat);
      swL.position.set(-7, -0.02, 0);
      swL.receiveShadow = true;
      const swR = new THREE.Mesh(sidewalkGeo, curbMat);
      swR.position.set(7, -0.02, 0);
      swR.receiveShadow = true;
      root.add(swL, swR);

      const dashGeo = pool.track(new THREE.BoxGeometry(0.16, 0.01, 1.8));
      for (let z = -14; z <= 14; z += 3.6) {
        const dash = new THREE.Mesh(dashGeo, stripeMat);
        dash.position.set(0, 0.006, z);
        root.add(dash);
      }
      break;
    }

    case "diorama_island": {
      const topMat = pool.track(stylePack.createMaterial("fabric", { tintHex: 0x15803d }, styleParams));
      const crustMat = pool.track(stylePack.createMaterial("wood", { tintHex: 0x713f12 }, styleParams));
      const rimMat = pool.track(stylePack.createMaterial("metal", { tintHex: 0x334155 }, styleParams));

      const grass = new THREE.Mesh(pool.track(new THREE.BoxGeometry(7.6, 0.18, 7.6)), topMat);
      grass.position.set(0, -0.09, 0);
      grass.receiveShadow = true;
      const soil = new THREE.Mesh(pool.track(new THREE.BoxGeometry(7.3, 0.9, 7.3)), crustMat);
      soil.position.set(0, -0.63, 0);
      const basePlinth = new THREE.Mesh(pool.track(new THREE.BoxGeometry(7.8, 0.14, 7.8)), rimMat);
      basePlinth.position.set(0, -1.15, 0);
      root.add(grass, soil, basePlinth);
      break;
    }

    case "whitebox_arena":
    default: {
      const gridMat = pool.track(createWhiteboxGridFloorMaterial());
      const floor = new THREE.Mesh(pool.track(new THREE.PlaneGeometry(96, 96)), gridMat);
      floor.rotation.x = -Math.PI * 0.5;
      floor.receiveShadow = true;
      root.add(floor);

      // Clean architectural reference monoliths in background
      const blockMat = pool.track(stylePack.createMaterial("stone", { tintHex: 0xe2e8f0 }, styleParams));
      const accentMat = pool.track(stylePack.createMaterial("emissive", { tintHex: 0xff4d00 }, styleParams));
      const pillarGeo = pool.track(new THREE.BoxGeometry(1.2, 4.2, 1.2));
      for (const x of [-6.5, 6.5]) {
        const pillar = new THREE.Mesh(pillarGeo, blockMat);
        pillar.position.set(x, 2.1, -8.5);
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        const stripe = new THREE.Mesh(pool.track(new THREE.BoxGeometry(1.24, 0.18, 1.24)), accentMat);
        stripe.position.set(x, 3.6, -8.5);
        root.add(pillar, stripe);
      }
      break;
    }
  }

  return { root, wallBoxes };
}

export function buildCatalogPropObject(options: {
  propId: string;
  assetId: string;
  seed: number;
  stylePack: StylePackDefinition;
  styleParams?: Record<string, string | number | boolean>;
  pool: DisposablePool;
}): BuiltCatalogProp {
  const { propId, assetId, seed, stylePack, styleParams, pool } = options;
  const entry = findCatalogProp(assetId);
  const dims = entry?.dimensions ?? [0.4, 0.4, 0.4];

  const primaryMat = pool.track(
    stylePack.createMaterial(
      entry?.primaryRole ?? "wood",
      entry?.primaryTintHex !== undefined ? { tintHex: entry.primaryTintHex } : undefined,
      styleParams,
    ),
  );
  const secondaryMat = pool.track(
    stylePack.createMaterial(
      entry?.secondaryRole ?? "metal",
      entry?.secondaryTintHex !== undefined ? { tintHex: entry.secondaryTintHex } : undefined,
      styleParams,
    ),
  );

  const root = new THREE.Group();
  root.name = `prop-${propId}`;

  switch (assetId) {
    case "wooden-workbench": {
      const [w, h, d] = dims;
      const top = new THREE.Mesh(pool.track(new THREE.BoxGeometry(w, 0.08, d)), primaryMat);
      top.position.set(0, h - 0.04, 0);
      top.castShadow = true;
      top.receiveShadow = true;
      root.add(top);

      const legGeo = pool.track(new THREE.BoxGeometry(0.08, h - 0.08, 0.08));
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(legGeo, secondaryMat);
          leg.position.set(sx * (w * 0.5 - 0.08), (h - 0.08) * 0.5, sz * (d * 0.5 - 0.08));
          leg.castShadow = true;
          root.add(leg);
        }
      }
      return { id: propId, assetId, root };
    }

    case "aqua-regia-jar": {
      const radius = dims[0] * 0.5;
      const h = dims[1];
      const jar = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(radius, radius, h * 0.88, 20)),
        primaryMat,
      );
      jar.position.set(0, h * 0.44, 0);
      jar.castShadow = true;

      const liquid = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(radius * 0.86, radius * 0.86, h * 0.58, 18)),
        secondaryMat,
      );
      liquid.position.set(0, h * 0.31, 0);

      const lidMat = pool.track(stylePack.createMaterial("metal", undefined, styleParams));
      const lid = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(radius * 0.92, radius * 0.92, h * 0.12, 18)),
        lidMat,
      );
      lid.position.set(0, h * 0.94, 0);
      root.add(jar, liquid, lid);
      return { id: propId, assetId, root };
    }

    case "gold-medal": {
      const medal = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(dims[0] * 0.5, dims[0] * 0.5, dims[1], 24)),
        primaryMat,
      );
      medal.position.set(0, dims[1] * 0.5, 0);
      medal.castShadow = true;
      root.add(medal);
      return { id: propId, assetId, root };
    }

    case "oak-tree": {
      const trunk = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.16, 0.26, 1.9, 10)),
        primaryMat,
      );
      trunk.position.set(0, 0.95, 0);
      trunk.castShadow = true;
      root.add(trunk);

      const canopyPivot = new THREE.Group();
      canopyPivot.position.set(0, 1.8, 0);
      root.add(canopyPivot);

      const crownGeo = pool.track(new THREE.DodecahedronGeometry(1.15, 1));
      const mainCrown = new THREE.Mesh(crownGeo, secondaryMat);
      mainCrown.position.set(0, 0.95, 0);
      mainCrown.castShadow = true;
      const subCrown = new THREE.Mesh(
        pool.track(new THREE.DodecahedronGeometry(0.82, 1)),
        secondaryMat,
      );
      subCrown.position.set(0.55, 0.65, 0.35);
      subCrown.castShadow = true;
      canopyPivot.add(mainCrown, subCrown);

      return {
        id: propId,
        assetId,
        root,
        updateAt(timeSec: number) {
          const sway = deterministicWave(timeSec, seed, 0.42, 7);
          canopyPivot.rotation.z = sway * 0.06;
          canopyPivot.rotation.x = deterministicWave(timeSec, seed, 0.31, 8) * 0.04;
        },
      };
    }

    case "rage-sedan": {
      const [w, h, d] = dims;
      const chassis = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w, h * 0.46, d)),
        primaryMat,
      );
      chassis.position.set(0, h * 0.38, 0);
      chassis.castShadow = true;
      chassis.receiveShadow = true;

      const cabin = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w * 0.86, h * 0.4, d * 0.52)),
        secondaryMat,
      );
      cabin.position.set(0, h * 0.78, -d * 0.04);
      cabin.castShadow = true;

      const wheelMat = pool.track(stylePack.createMaterial("stone", { tintHex: 0x0f172a }, styleParams));
      const wheelGeo = pool.track(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 16));
      wheelGeo.rotateZ(Math.PI * 0.5);

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const wheel = new THREE.Mesh(wheelGeo, wheelMat);
          wheel.position.set(sx * (w * 0.48), 0.34, sz * (d * 0.32));
          wheel.castShadow = true;
          root.add(wheel);
        }
      }
      root.add(chassis, cabin);
      return { id: propId, assetId, root };
    }

    default: {
      const [w, h, d] = dims;
      const box = new THREE.Mesh(pool.track(new THREE.BoxGeometry(w, h, d)), primaryMat);
      box.position.set(0, h * 0.5, 0);
      box.castShadow = true;
      box.receiveShadow = true;
      root.add(box);
      return { id: propId, assetId, root };
    }
  }
}

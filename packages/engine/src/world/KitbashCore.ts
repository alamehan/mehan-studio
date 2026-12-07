import { findCatalogProp } from "@mehan-studio/assets-core";
import type { SceneDocumentV1 } from "@mehan-studio/schema";
import type { StylePackDefinition } from "@mehan-studio/styles";
import * as THREE from "three";
import { Brush, Evaluator, SUBTRACTION } from "three-bvh-csg";
import { deterministicWave, type DisposablePool } from "../math/DeterministicRng.js";
import {
  getOrParseCatalogGlbTemplate,
  instantiateArticulatedGlb,
  type PropCutawayConfig,
} from "./ArticulatedGlb.js";

export interface BuiltEnvironment {
  root: THREE.Group;
  wallBoxes: THREE.Box3[];
}

export interface BuiltCatalogProp {
  id: string;
  assetId: string;
  root: THREE.Group;
  jointIds?: readonly string[];
  getJointInitialValue?(jointId: string): number;
  resetJoints?(): void;
  setJointValue?(jointId: string, value: number): void;
  setExplode01?(explode01: number): void;
  setCutaway?(cutaway: PropCutawayConfig | undefined, centerHeightY: number): void;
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
        float sub = gridLine(vWorldPos.xz, 0.5, 0.85);
        float minor = gridLine(vWorldPos.xz, 1.0, 1.25);
        float major = gridLine(vWorldPos.xz, 5.0, 1.95);
        float dist = length(vWorldPos.xz);
        float distFade = clamp(1.0 - dist / 48.0, 0.0, 1.0);

        // RAGE Crash-Test Studio Porcelain Floor (#f4f6f9) + International Orange (#ff4d00) center cross & ring
        vec3 base = vec3(0.957, 0.965, 0.976);
        vec3 col = mix(base, vec3(0.88, 0.905, 0.94), sub * 0.42 * distFade);
        col = mix(col, vec3(0.76, 0.81, 0.88), minor * 0.72 * distFade);
        col = mix(col, vec3(0.47, 0.55, 0.66), major * 0.88 * distFade);

        float ring = 1.0 - smoothstep(0.0, 0.045, abs(dist - 2.4));
        float crossX = (1.0 - smoothstep(0.0, 0.03, abs(vWorldPos.x))) * step(abs(vWorldPos.z), 0.65);
        float crossZ = (1.0 - smoothstep(0.0, 0.03, abs(vWorldPos.z))) * step(abs(vWorldPos.x), 0.65);
        float orangeMark = clamp(ring * 0.65 + max(crossX, crossZ) * 0.9, 0.0, 1.0);
        col = mix(col, vec3(1.0, 0.302, 0.0), orangeMark * distFade);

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
      const floorMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x87562f }, styleParams),
      );
      const plankAltMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x9c673b }, styleParams),
      );
      const wallMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0xd9cfc1 }, styleParams),
      );
      const wainscotMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x4c3627 }, styleParams),
      );
      const frameMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0x1e293b }, styleParams),
      );
      const rugMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x8f3929 }, styleParams),
      );
      const rugTrimMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0xd9c8b0 }, styleParams),
      );
      const skyGlowMat = pool.track(
        stylePack.createMaterial(
          "emissive",
          { tintHex: 0x93c5fd, emissiveIntensity: 1.05 },
          styleParams,
        ),
      );
      const beamMat = pool.track(
        new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.09,
          depthWrite: false,
        }),
      );

      // Layered honey-oak floor + alternating plank strips + grounded woven studio rug
      const floor = new THREE.Mesh(pool.track(new THREE.BoxGeometry(9.2, 0.16, 8.4)), floorMat);
      floor.position.set(0, -0.08, 0.3);
      floor.receiveShadow = true;
      root.add(floor);

      const stripGeo = pool.track(new THREE.BoxGeometry(0.44, 0.008, 8.2));
      for (let x = -4.0; x <= 4.0; x += 0.92) {
        const strip = new THREE.Mesh(stripGeo, plankAltMat);
        strip.position.set(x, 0.004, 0.3);
        strip.receiveShadow = true;
        root.add(strip);
      }

      const rugOuter = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(1.92, 1.92, 0.012, 32)),
        rugTrimMat,
      );
      rugOuter.position.set(-0.05, 0.006, -0.45);
      rugOuter.receiveShadow = true;
      const rugInner = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(1.78, 1.78, 0.014, 32)),
        rugMat,
      );
      rugInner.position.set(-0.05, 0.008, -0.45);
      rugInner.receiveShadow = true;
      root.add(rugOuter, rugInner);

      // Boolean CSG window aperture cut into the back wall using three-bvh-csg
      const wallBaseGeo = new THREE.BoxGeometry(9.2, 3.6, 0.28);
      const windowCutGeo = new THREE.BoxGeometry(2.2, 1.55, 0.8);
      const wallBrush = new Brush(wallBaseGeo, wallMat);
      wallBrush.position.set(0, 1.8, -3.7);
      wallBrush.updateMatrixWorld(true);

      const cutBrush = new Brush(windowCutGeo, wallMat);
      cutBrush.position.set(1.65, 2.02, -3.7);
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

      // Wainscot lower wood paneling along back & side walls
      const backWainscot = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(9.1, 1.05, 0.05)),
        wainscotMat,
      );
      backWainscot.position.set(0, 0.525, -3.54);
      backWainscot.receiveShadow = true;
      root.add(backWainscot);

      // Side walls
      const sideGeo = pool.track(new THREE.BoxGeometry(0.28, 3.6, 8.4));
      const leftWall = new THREE.Mesh(sideGeo, wallMat);
      leftWall.position.set(-4.6, 1.8, 0.3);
      leftWall.receiveShadow = true;
      const rightWall = new THREE.Mesh(sideGeo, wallMat);
      rightWall.position.set(4.6, 1.8, 0.3);
      rightWall.receiveShadow = true;
      root.add(leftWall, rightWall);

      // Window sill, mullions, twilight sky pane & diagonal volumetric moonbeam shaft
      const sill = new THREE.Mesh(pool.track(new THREE.BoxGeometry(2.42, 0.09, 0.42)), frameMat);
      sill.position.set(1.65, 1.24, -3.66);
      root.add(sill);

      const mullionV = new THREE.Mesh(pool.track(new THREE.BoxGeometry(0.06, 1.55, 0.1)), frameMat);
      mullionV.position.set(1.65, 2.02, -3.68);
      const mullionH = new THREE.Mesh(pool.track(new THREE.BoxGeometry(2.2, 0.06, 0.1)), frameMat);
      mullionH.position.set(1.65, 2.06, -3.68);
      root.add(mullionV, mullionH);

      const skyBackdrop = new THREE.Mesh(
        pool.track(new THREE.PlaneGeometry(3.2, 2.4)),
        skyGlowMat,
      );
      skyBackdrop.position.set(1.65, 2.06, -4.55);
      root.add(skyBackdrop);

      // Far-plane twilight rooftop & cypress silhouettes visible outside the window (`cueDepth` plane 1)
      const distantSilMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x1e293b }, styleParams),
      );
      const moonOrbMat = pool.track(
        new THREE.MeshBasicMaterial({ color: 0xfef3c7, fog: false }),
      );
      const gable = new THREE.Mesh(
        pool.track(new THREE.ConeGeometry(0.55, 0.72, 4)),
        distantSilMat,
      );
      gable.rotation.y = Math.PI * 0.25;
      gable.position.set(1.18, 1.56, -4.18);
      const spire = new THREE.Mesh(
        pool.track(new THREE.ConeGeometry(0.24, 0.95, 7)),
        distantSilMat,
      );
      spire.position.set(2.12, 1.72, -4.22);
      const windowMoon = new THREE.Mesh(
        pool.track(new THREE.CircleGeometry(0.16, 20)),
        moonOrbMat,
      );
      windowMoon.position.set(1.92, 2.42, -4.42);
      root.add(gable, spire, windowMoon);

      const lightShaft = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.75, 1.35, 3.8, 16, 1, true)),
        beamMat,
      );
      lightShaft.position.set(0.95, 1.35, -1.95);
      lightShaft.rotation.set(0.68, -0.28, 0.22);
      root.add(lightShaft);

      // Set-Dressing on Left Back Wall: Chalkboard + Reagent Wall Rack with Glowing Flasks
      const boardFrame = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(1.75, 1.12, 0.06)),
        wainscotMat,
      );
      boardFrame.position.set(-1.35, 2.05, -3.53);
      root.add(boardFrame);

      const slateMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x1e293b }, styleParams),
      );
      const chalkMat = pool.track(
        stylePack.createMaterial("paper", { tintHex: 0xe2e8f0 }, styleParams),
      );
      const boardSlate = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(1.62, 0.98, 0.03)),
        slateMat,
      );
      boardSlate.position.set(-1.35, 2.05, -3.5);
      root.add(boardSlate);

      const chalkLineGeo = pool.track(new THREE.BoxGeometry(0.62, 0.03, 0.015));
      for (let row = 0; row < 3; row += 1) {
        const line = new THREE.Mesh(chalkLineGeo, chalkMat);
        line.position.set(-1.46 + row * 0.12, 2.26 - row * 0.19, -3.48);
        root.add(line);
      }

      // Hanging Warm Studio Pendant Lamp above center-right workbench area
      const cord = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.014, 0.014, 0.85, 8)),
        frameMat,
      );
      cord.position.set(0.35, 3.18, -1.05);
      const shade = new THREE.Mesh(
        pool.track(new THREE.ConeGeometry(0.28, 0.22, 18)),
        frameMat,
      );
      shade.position.set(0.35, 2.72, -1.05);
      const bulbMat = pool.track(
        stylePack.createMaterial(
          "emissive",
          { tintHex: 0xfef08a, emissiveIntensity: 2.2 },
          styleParams,
        ),
      );
      const bulb = new THREE.Mesh(pool.track(new THREE.SphereGeometry(0.08, 12, 10)), bulbMat);
      bulb.position.set(0.35, 2.61, -1.05);
      root.add(cord, shade, bulb);
      break;
    }

    case "exterior_trench": {
      const earthMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x6b5b4d }, styleParams),
      );
      const plankMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x854d0e }, styleParams),
      );
      const sandbagMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0xa89f81 }, styleParams),
      );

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

      // Duckboard floor planks at y = 0 + sandbag parapet rim
      const plankGeo = pool.track(new THREE.BoxGeometry(2.6, 0.06, 0.45));
      const bagGeo = pool.track(new THREE.CapsuleGeometry(0.14, 0.34, 6, 10));
      for (let z = -5; z <= 5; z += 1.0) {
        const p = new THREE.Mesh(plankGeo, plankMat);
        p.position.set(0, -0.03, z);
        p.receiveShadow = true;
        root.add(p);

        for (const sx of [-1.85, 1.85]) {
          const bag = new THREE.Mesh(bagGeo, sandbagMat);
          bag.rotation.x = Math.PI * 0.5;
          bag.position.set(sx, 0.92, z);
          bag.castShadow = true;
          root.add(bag);
        }
      }
      break;
    }

    case "exterior_road": {
      const asphaltMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x334155 }, styleParams),
      );
      const curbMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0xcbd5e1 }, styleParams),
      );
      const stripeMat = pool.track(
        stylePack.createMaterial("emissive", { tintHex: 0xfacc15, emissiveIntensity: 0.7 }, styleParams),
      );
      const poleMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0x475569 }, styleParams),
      );

      const road = new THREE.Mesh(pool.track(new THREE.BoxGeometry(10, 0.16, 36)), asphaltMat);
      road.position.set(0, -0.08, 0);
      road.receiveShadow = true;
      root.add(road);

      const sidewalkGeo = pool.track(new THREE.BoxGeometry(4, 0.24, 36));
      const swL = new THREE.Mesh(sidewalkGeo, curbMat);
      swL.position.set(-7, -0.02, 0);
      swL.receiveShadow = true;
      const swR = new THREE.Mesh(sidewalkGeo, curbMat);
      swR.position.set(7, -0.02, 0);
      swR.receiveShadow = true;
      root.add(swL, swR);

      const dashGeo = pool.track(new THREE.BoxGeometry(0.18, 0.012, 1.8));
      const poleGeo = pool.track(new THREE.CylinderGeometry(0.06, 0.08, 3.6, 10));
      for (let z = -12; z <= 12; z += 4.0) {
        const dash = new THREE.Mesh(dashGeo, stripeMat);
        dash.position.set(0, 0.008, z);
        root.add(dash);

        if (Math.abs(z) % 8 === 4) {
          const pole = new THREE.Mesh(poleGeo, poleMat);
          pole.position.set(-5.3, 1.8, z);
          pole.castShadow = true;
          root.add(pole);
        }
      }
      break;
    }

    case "diorama_island": {
      const topMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x459a58 }, styleParams),
      );
      const ridgeMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x357f47 }, styleParams),
      );
      const crustMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x92400e }, styleParams),
      );
      const stoneStrataMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x64748b }, styleParams),
      );
      const waterMat = pool.track(
        stylePack.createMaterial("glass", { tintHex: 0x38bdf8, opacity: 0.76 }, styleParams),
      );
      const rimMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x292524 }, styleParams),
      );
      const brassMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0xf59e0b }, styleParams),
      );

      // Cutaway tabletop turf + river stream + stepped strata + museum plinth
      const grass = new THREE.Mesh(pool.track(new THREE.BoxGeometry(7.6, 0.18, 7.6)), topMat);
      grass.position.set(0, -0.09, 0);
      grass.receiveShadow = true;

      const hillLedge = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(3.2, 0.34, 2.6)),
        ridgeMat,
      );
      hillLedge.position.set(-1.9, 0.15, -2.1);
      hillLedge.castShadow = true;
      hillLedge.receiveShadow = true;

      const stream = new THREE.Mesh(pool.track(new THREE.BoxGeometry(1.35, 0.14, 7.64)), waterMat);
      stream.position.set(2.15, -0.05, 0);

      const soil = new THREE.Mesh(pool.track(new THREE.BoxGeometry(7.36, 0.48, 7.36)), crustMat);
      soil.position.set(0, -0.42, 0);

      const bedrock = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(7.16, 0.46, 7.16)),
        stoneStrataMat,
      );
      bedrock.position.set(0, -0.89, 0);

      const basePlinth = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(7.9, 0.2, 7.9)),
        rimMat,
      );
      basePlinth.position.set(0, -1.22, 0);

      const nameplate = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(1.3, 0.1, 0.06)),
        brassMat,
      );
      nameplate.position.set(0, -1.22, 3.96);

      // Stylized low-poly boulders & glowing camp lantern post
      const rockGeo = pool.track(new THREE.DodecahedronGeometry(0.32, 0));
      const r1 = new THREE.Mesh(rockGeo, stoneStrataMat);
      r1.position.set(1.25, 0.14, -1.7);
      r1.castShadow = true;
      const r2 = new THREE.Mesh(rockGeo, stoneStrataMat);
      r2.scale.setScalar(0.68);
      r2.position.set(2.95, 0.1, -0.9);

      root.add(grass, hillLedge, stream, soil, bedrock, basePlinth, nameplate, r1, r2);
      break;
    }

    case "open_horizon": {
      const groundMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x3f6212 }, styleParams),
      );
      const pathMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0xd6d3d1 }, styleParams),
      );
      const ridgeNearMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x334155 }, styleParams),
      );
      const ridgeFarMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x64748b }, styleParams),
      );

      const meadow = new THREE.Mesh(pool.track(new THREE.CylinderGeometry(42, 42, 0.2, 32)), groundMat);
      meadow.position.set(0, -0.1, 0);
      meadow.receiveShadow = true;
      root.add(meadow);

      const gravelPath = new THREE.Mesh(pool.track(new THREE.CylinderGeometry(2.6, 2.8, 0.03, 24)), pathMat);
      gravelPath.position.set(0, 0.01, -0.4);
      gravelPath.receiveShadow = true;
      root.add(gravelPath);

      const hillGeo = pool.track(new THREE.SphereGeometry(12, 22, 12));
      for (let i = -2; i <= 2; i += 1) {
        const nearHill = new THREE.Mesh(hillGeo, ridgeNearMat);
        nearHill.scale.set(1.3, 0.26 + Math.abs(i) * 0.04, 0.55);
        nearHill.position.set(i * 9.5, -0.4, -18 - (i % 2) * 3);
        root.add(nearHill);

        const farHill = new THREE.Mesh(hillGeo, ridgeFarMat);
        farHill.scale.set(1.8, 0.42 + ((i + 3) % 2) * 0.08, 0.65);
        farHill.position.set(i * 13.0 + 4.0, -0.2, -32);
        root.add(farHill);
      }
      break;
    }

    case "coastal_water": {
      const pierWoodMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x6b4423 }, styleParams),
      );
      const headlandStoneMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x475569 }, styleParams),
      );
      const oceanMat = pool.track(
        stylePack.createMaterial("liquid", { tintHex: 0x0369a1 }, styleParams),
      );
      const distantCliffMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x334155 }, styleParams),
      );

      // Calm ocean bay at y = -0.18m + elevated stone/timber quay at y = 0.0m for actors & lighthouse
      const sea = new THREE.Mesh(pool.track(new THREE.PlaneGeometry(110, 110)), oceanMat);
      sea.rotation.x = -Math.PI * 0.5;
      sea.position.set(0, -0.18, -10);
      sea.receiveShadow = true;
      root.add(sea);

      const quayStone = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(4.2, 4.6, 0.36, 24)),
        headlandStoneMat,
      );
      quayStone.position.set(-0.3, -0.18, 0.4);
      quayStone.receiveShadow = true;
      root.add(quayStone);

      const plankGeo = pool.track(new THREE.BoxGeometry(3.4, 0.05, 0.28));
      for (let z = -1.6; z <= 1.8; z += 0.34) {
        const plank = new THREE.Mesh(plankGeo, pierWoodMat);
        plank.position.set(-0.2, -0.02, z);
        plank.receiveShadow = true;
        root.add(plank);
      }

      const cliffGeo = pool.track(new THREE.ConeGeometry(8.5, 5.5, 7));
      for (const [cx, cz, sy] of [
        [-16, -26, 1.1],
        [14, -29, 0.85],
        [26, -34, 1.25],
      ] as const) {
        const cliff = new THREE.Mesh(cliffGeo, distantCliffMat);
        cliff.position.set(cx, 1.8 * sy, cz);
        cliff.scale.set(1.4, sy, 0.9);
        root.add(cliff);
      }
      break;
    }

    case "planet_surface": {
      const regolithMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x9a3412 }, styleParams),
      );
      const craterRimMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x7c2d12 }, styleParams),
      );
      const horizonMesaMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x431407 }, styleParams),
      );

      const surface = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(46, 46, 0.2, 32)),
        regolithMat,
      );
      surface.position.set(0, -0.1, 0);
      surface.receiveShadow = true;
      root.add(surface);

      const craterRing = new THREE.Mesh(
        pool.track(new THREE.TorusGeometry(4.8, 0.24, 10, 32)),
        craterRimMat,
      );
      craterRing.rotation.x = Math.PI * 0.5;
      craterRing.position.set(0.5, -0.06, -1.6);
      craterRing.receiveShadow = true;
      root.add(craterRing);

      const mesaGeo = pool.track(new THREE.CylinderGeometry(4.2, 7.6, 4.8, 8));
      for (const [mx, mz, sc] of [
        [-14, -24, 1.0],
        [11, -27, 1.3],
        [-2, -35, 1.6],
      ] as const) {
        const mesa = new THREE.Mesh(mesaGeo, horizonMesaMat);
        mesa.position.set(mx, 2.1 * sc, mz);
        mesa.scale.setScalar(sc);
        root.add(mesa);
      }
      break;
    }

    case "forest_clearing": {
      const mossGroundMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x166534 }, styleParams),
      );
      const dirtPadMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x78350f }, styleParams),
      );
      const trunkMat = pool.track(
        stylePack.createMaterial("wood", { tintHex: 0x451a03 }, styleParams),
      );
      const canopyMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x14532d }, styleParams),
      );

      const floor = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(36, 36, 0.2, 28)),
        mossGroundMat,
      );
      floor.position.set(0, -0.1, 0);
      floor.receiveShadow = true;
      root.add(floor);

      const clearing = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(3.2, 3.5, 0.03, 24)),
        dirtPadMat,
      );
      clearing.position.set(0, 0.01, -0.5);
      clearing.receiveShadow = true;
      root.add(clearing);

      const trunkGeo = pool.track(new THREE.CylinderGeometry(0.18, 0.26, 3.6, 10));
      const crownGeo = pool.track(new THREE.ConeGeometry(1.45, 3.4, 10));
      for (let i = 0; i < 9; i += 1) {
        const ang = -Math.PI * 0.85 + (i / 8) * Math.PI * 0.85 * 2;
        const rad = 7.5 + (i % 3) * 2.8;
        const tx = Math.sin(ang) * rad;
        const tz = -Math.abs(Math.cos(ang) * rad) - 3.5;
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.set(tx, 1.8, tz);
        const crown = new THREE.Mesh(crownGeo, canopyMat);
        crown.position.set(tx, 4.1, tz);
        root.add(trunk, crown);
      }
      break;
    }

    case "editorial_cyclorama": {
      const cycMat = pool.track(
        stylePack.createMaterial("paper", { tintHex: 0xf8fafc }, styleParams),
      );
      const podiumMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0xe2e8f0 }, styleParams),
      );
      const trimMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0x94a3b8 }, styleParams),
      );

      const floor = new THREE.Mesh(pool.track(new THREE.PlaneGeometry(48, 48)), cycMat);
      floor.rotation.x = -Math.PI * 0.5;
      floor.receiveShadow = true;
      root.add(floor);

      // Seamless curved studio sweep backdrop at z = -7.5m
      const curveSweep = new THREE.Mesh(
        pool.track(
          new THREE.CylinderGeometry(4.5, 4.5, 22, 16, 1, true, 0, Math.PI * 0.5),
        ),
        cycMat,
      );
      curveSweep.rotation.z = Math.PI * 0.5;
      curveSweep.rotation.x = Math.PI;
      curveSweep.position.set(0, 4.5, -4.5);
      curveSweep.receiveShadow = true;
      root.add(curveSweep);

      const backWall = new THREE.Mesh(pool.track(new THREE.PlaneGeometry(22, 10)), cycMat);
      backWall.position.set(0, 9.0, -9.0);
      root.add(backWall);

      const stageDisc = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(2.6, 2.7, 0.03, 32)),
        podiumMat,
      );
      stageDisc.position.set(0, -0.01, -0.4);
      stageDisc.receiveShadow = true;
      const ring = new THREE.Mesh(
        pool.track(new THREE.TorusGeometry(2.65, 0.018, 8, 40)),
        trimMat,
      );
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(0, 0.008, -0.4);
      root.add(stageDisc, ring);
      break;
    }

    case "whitebox_arena":
    default: {
      const gridMat = pool.track(createWhiteboxGridFloorMaterial());
      const floor = new THREE.Mesh(pool.track(new THREE.PlaneGeometry(96, 96)), gridMat);
      floor.rotation.x = -Math.PI * 0.5;
      floor.receiveShadow = true;
      root.add(floor);

      // RAGE Crash-Test Studio architectural monoliths, International Orange chevrons & cyan blast glass
      const blockMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0xe2e8f0 }, styleParams),
      );
      const accentMat = pool.track(
        stylePack.createMaterial("emissive", { tintHex: 0xff4d00, emissiveIntensity: 1.35 }, styleParams),
      );
      const cyanGlassMat = pool.track(
        stylePack.createMaterial("glass", { tintHex: 0x38bdf8, opacity: 0.36 }, styleParams),
      );

      const pillarGeo = pool.track(new THREE.BoxGeometry(1.15, 4.0, 1.15));
      const stripeGeo = pool.track(new THREE.BoxGeometry(1.2, 0.2, 1.2));
      for (const x of [-4.2, 4.2]) {
        const pillar = new THREE.Mesh(pillarGeo, blockMat);
        pillar.position.set(x, 2.0, -5.8);
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        const stripe = new THREE.Mesh(stripeGeo, accentMat);
        stripe.position.set(x, 3.3, -5.8);
        root.add(pillar, stripe);
      }

      const glassWall = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(3.6, 2.2, 0.08)),
        cyanGlassMat,
      );
      glassWall.position.set(0, 1.1, -4.8);
      root.add(glassWall);
      break;
    }
  }

  // Universal 3-Layer Depth Staging (`cueDepth` + `cueLight`):
  // 1) Far atmospheric sky sun/moon orb + soft halo disc (`fog: false`) on exterior stages
  // 2) Outer-edge foreground framing silhouettes (`|x| >= 2.65m`, `z >= +2.55m`) that add rich parallax
  //    without ever occluding center-stage subjects or `MathSafeZoneLinter` sightlines.
  if (
    environment.builder !== "interior_room" &&
    environment.builder !== "editorial_cyclorama" &&
    environment.builder !== "whitebox_arena"
  ) {
    const isWarmMood =
      environment.lightMood === "golden_hour" ||
      environment.lightMood === "dusk" ||
      environment.lightMood === "ember" ||
      environment.lightMood === "daylight";
    const orbHex = isWarmMood ? 0xfff3c4 : 0xe0f2fe;
    const sunX = -11 + environment.timeOfDay01 * 22;
    const sunY =
      environment.lightMood === "golden_hour" || environment.lightMood === "dusk" ? 7.8 : 12.6;

    const orbMat = pool.track(new THREE.MeshBasicMaterial({ color: orbHex, fog: false }));
    const haloMat = pool.track(
      new THREE.MeshBasicMaterial({
        color: orbHex,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        fog: false,
      }),
    );
    const orb = new THREE.Mesh(pool.track(new THREE.CircleGeometry(1.75, 28)), orbMat);
    orb.position.set(sunX, sunY, -38);
    const halo = new THREE.Mesh(pool.track(new THREE.CircleGeometry(4.4, 28)), haloMat);
    halo.position.set(sunX, sunY, -38.2);
    root.add(halo, orb);

    // Far hazy horizon ridge layer (`z = -42m`) dissolving smoothly into horizon fog
    const farRidgeMat = pool.track(
      stylePack.createMaterial("stone", { tintHex: 0x64748b }, styleParams),
    );
    const farPeakGeo = pool.track(new THREE.ConeGeometry(11, 6.2, 6));
    for (const [rx, rz, sy] of [
      [-24, -42, 1.15],
      [-4, -45, 0.92],
      [19, -43, 1.28],
    ] as const) {
      const peak = new THREE.Mesh(farPeakGeo, farRidgeMat);
      peak.position.set(rx, 2.2 * sy, rz);
      peak.scale.set(1.65, sy, 0.7);
      root.add(peak);
    }
  }

  // Near-camera outer-corner foreground framing rocks / posts (`cueDepth` plane 3)
  if (environment.builder !== "whitebox_arena" && environment.builder !== "editorial_cyclorama") {
    const fgTint =
      environment.builder === "forest_clearing" || environment.builder === "open_horizon"
        ? 0x1e3a29
        : environment.builder === "interior_room"
          ? 0x2b1d14
          : 0x1e293b;
    const fgMat = pool.track(stylePack.createMaterial("stone", { tintHex: fgTint }, styleParams));
    const fgRockGeo = pool.track(new THREE.DodecahedronGeometry(0.46, 1));
    for (const [fx, fy, fz, sx, sy] of [
      [-2.85, -0.14, 2.85, 1.35, 0.78],
      [2.92, -0.18, 2.95, 1.45, 0.72],
    ] as const) {
      const fg = new THREE.Mesh(fgRockGeo, fgMat);
      fg.position.set(fx, fy, fz);
      fg.scale.set(sx, sy, 1.05);
      fg.castShadow = false;
      fg.receiveShadow = false;
      root.add(fg);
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

  // Prefer pre-parsed synchronous Khronos glTF 2.0 (.glb) articulated asset template when available
  const glbTemplate = getOrParseCatalogGlbTemplate(assetId);
  if (glbTemplate) {
    const inst = instantiateArticulatedGlb({
      propId,
      template: glbTemplate,
      stylePack,
      styleParams,
      pool,
    });
    return {
      id: propId,
      assetId,
      root: inst.root,
      jointIds: inst.jointIds,
      getJointInitialValue: (jointId) => inst.getJointInitialValue(jointId),
      resetJoints: () => inst.resetJoints(),
      setJointValue: (jointId, value) => inst.setJointValue(jointId, value),
      setExplode01: (explode01) => inst.setExplode01(explode01),
      setCutaway: (cutaway, centerHeightY) => inst.setCutaway(cutaway, centerHeightY),
      updateAt: (timeSec) => inst.updateAmbientAt(timeSec, seed),
    };
  }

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
      const [w, h, d] = dims; // h = 0.86m exact surface lock
      const brassMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0xd97706 }, styleParams),
      );
      const lampGlowMat = pool.track(
        stylePack.createMaterial(
          "emissive",
          { tintHex: 0xfef08a, emissiveIntensity: 2.0 },
          styleParams,
        ),
      );

      const top = new THREE.Mesh(pool.track(new THREE.BoxGeometry(w, 0.075, d)), primaryMat);
      top.position.set(0, h - 0.0375, 0);
      top.castShadow = true;
      top.receiveShadow = true;
      root.add(top);

      // Under-table drawer apron + brass drawer pulls
      const apron = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w - 0.16, 0.14, d - 0.14)),
        primaryMat,
      );
      apron.position.set(0, h - 0.145, 0);
      apron.castShadow = true;
      root.add(apron);

      const pullGeo = pool.track(new THREE.BoxGeometry(0.11, 0.022, 0.03));
      for (const px of [-w * 0.22, w * 0.22]) {
        const pull = new THREE.Mesh(pullGeo, brassMat);
        pull.position.set(px, h - 0.145, (d - 0.14) * 0.5 + 0.016);
        root.add(pull);
      }

      // Lower stretcher shelf + 4 iron/wood legs
      const stretcher = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w - 0.2, 0.04, d - 0.22)),
        secondaryMat,
      );
      stretcher.position.set(0, 0.18, 0);
      root.add(stretcher);

      const legGeo = pool.track(new THREE.BoxGeometry(0.075, h - 0.075, 0.075));
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(legGeo, secondaryMat);
          leg.position.set(sx * (w * 0.5 - 0.08), (h - 0.075) * 0.5, sz * (d * 0.5 - 0.08));
          leg.castShadow = true;
          root.add(leg);
        }
      }

      // Warm brass gooseneck laboratory desk lamp on back-left corner (keeps center/right sockets clear!)
      const lampBase = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.075, 0.09, 0.028, 16)),
        brassMat,
      );
      lampBase.position.set(-w * 0.38, h + 0.014, -d * 0.28);
      const lampStem = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.014, 0.014, 0.34, 10)),
        brassMat,
      );
      lampStem.position.set(-w * 0.36, h + 0.18, -d * 0.25);
      lampStem.rotation.z = -0.18;
      const lampHood = new THREE.Mesh(
        pool.track(new THREE.ConeGeometry(0.095, 0.14, 16)),
        brassMat,
      );
      lampHood.position.set(-w * 0.28, h + 0.32, -d * 0.2);
      lampHood.rotation.z = -0.65;
      const lampBulb = new THREE.Mesh(
        pool.track(new THREE.SphereGeometry(0.042, 10, 10)),
        lampGlowMat,
      );
      lampBulb.position.set(-w * 0.25, h + 0.28, -d * 0.2);
      root.add(lampBase, lampStem, lampHood, lampBulb);

      return { id: propId, assetId, root };
    }

    case "aqua-regia-jar": {
      const radius = dims[0] * 0.5;
      const h = dims[1];
      const goldMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0xfbbf24 }, styleParams),
      );
      const labelMat = pool.track(
        stylePack.createMaterial("paper", { tintHex: 0xfef3c7 }, styleParams),
      );
      const lidMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0x475569 }, styleParams),
      );

      //Glowing orange-amber aqua regia acid core + dissolving gold Nobel medallion inside
      const liquid = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(radius * 0.84, radius * 0.84, h * 0.62, 20)),
        secondaryMat,
      );
      liquid.position.set(0, h * 0.33, 0);

      const submergedMedal = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(radius * 0.46, radius * 0.46, 0.018, 20)),
        goldMat,
      );
      submergedMedal.rotation.set(0.45, 0.2, 0.82);
      submergedMedal.position.set(0, h * 0.22, 0);

      // Clear apothecary glass vessel + shoulder collar + stopper + parchment chemical tag
      const jar = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(radius, radius * 0.96, h * 0.82, 24)),
        primaryMat,
      );
      jar.position.set(0, h * 0.42, 0);
      jar.castShadow = true;

      const neckRim = new THREE.Mesh(
        pool.track(new THREE.TorusGeometry(radius * 0.78, 0.014, 10, 22)),
        primaryMat,
      );
      neckRim.rotation.x = Math.PI * 0.5;
      neckRim.position.set(0, h * 0.85, 0);

      const lid = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(radius * 0.74, radius * 0.68, h * 0.14, 20)),
        lidMat,
      );
      lid.position.set(0, h * 0.92, 0);

      const tag = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(radius * 1.15, h * 0.22, 0.012)),
        labelMat,
      );
      tag.position.set(0, h * 0.44, radius * 0.99);

      root.add(liquid, submergedMedal, jar, neckRim, lid, tag);
      return {
        id: propId,
        assetId,
        root,
        updateAt(timeSec: number) {
          submergedMedal.rotation.y = 0.2 + Math.sin(timeSec * 1.8) * 0.18;
        },
      };
    }

    case "gold-medal": {
      const standMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x1e1b4b }, styleParams),
      );
      const stand = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(dims[0] * 1.1, 0.04, dims[2] * 0.9)),
        standMat,
      );
      stand.position.set(0, 0.02, 0);

      const medal = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(dims[0] * 0.5, dims[0] * 0.5, dims[1], 28)),
        primaryMat,
      );
      medal.rotation.x = 0.95;
      medal.position.set(0, 0.075, 0.01);
      medal.castShadow = true;

      const rim = new THREE.Mesh(
        pool.track(new THREE.TorusGeometry(dims[0] * 0.48, 0.008, 10, 28)),
        primaryMat,
      );
      rim.rotation.x = 0.95 + Math.PI * 0.5;
      rim.position.set(0, 0.075, 0.01);

      root.add(stand, medal, rim);
      return { id: propId, assetId, root };
    }

    case "lab-shelf": {
      const [w, h, d] = dims;
      const amberMat = pool.track(
        stylePack.createMaterial("liquid", { tintHex: 0xf59e0b }, styleParams),
      );
      const cyanMat = pool.track(
        stylePack.createMaterial("liquid", { tintHex: 0x06b6d4 }, styleParams),
      );
      const sideGeo = pool.track(new THREE.BoxGeometry(0.06, h, d));
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(sideGeo, primaryMat);
        post.position.set(sx * (w * 0.5 - 0.03), h * 0.5, 0);
        post.castShadow = true;
        root.add(post);
      }
      const boardGeo = pool.track(new THREE.BoxGeometry(w - 0.06, 0.045, d));
      const flaskGeo = pool.track(new THREE.CylinderGeometry(0.055, 0.075, 0.22, 14));
      for (let tier = 0; tier < 4; tier += 1) {
        const y = 0.36 + tier * 0.48;
        const board = new THREE.Mesh(boardGeo, primaryMat);
        board.position.set(0, y, 0);
        root.add(board);

        if (tier < 3) {
          for (let b = -2; b <= 2; b += 1) {
            const flask = new THREE.Mesh(
              flaskGeo,
              (b + tier) % 2 === 0 ? amberMat : cyanMat,
            );
            flask.position.set(b * 0.22, y + 0.13, 0);
            root.add(flask);
          }
        }
      }
      return { id: propId, assetId, root };
    }

    case "microscope": {
      const darkMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0x0f172a }, styleParams),
      );
      const base = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.11, 0.13, 0.04, 18)),
        darkMat,
      );
      base.position.set(0, 0.02, 0);
      const arm = new THREE.Mesh(
        pool.track(new THREE.CapsuleGeometry(0.024, 0.22, 8, 12)),
        primaryMat,
      );
      arm.position.set(0, 0.18, -0.05);
      arm.rotation.x = 0.22;
      const stagePlate = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(0.13, 0.016, 0.13)),
        darkMat,
      );
      stagePlate.position.set(0, 0.16, 0.02);
      const tube = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.026, 0.032, 0.2, 14)),
        primaryMat,
      );
      tube.position.set(0, 0.31, 0.02);
      tube.rotation.x = -0.28;
      root.add(base, arm, stagePlate, tube);
      return { id: propId, assetId, root };
    }

    case "explosive-barrel": {
      const [w, h] = dims;
      const r = w * 0.5;
      const drum = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(r, r, h, 22)),
        primaryMat,
      );
      drum.position.set(0, h * 0.5, 0);
      drum.castShadow = true;
      const band = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(r * 1.02, r * 1.02, h * 0.22, 22)),
        secondaryMat,
      );
      band.position.set(0, h * 0.54, 0);
      const ribGeo = pool.track(new THREE.TorusGeometry(r * 1.01, 0.016, 8, 22));
      for (const ry of [h * 0.28, h * 0.76]) {
        const rib = new THREE.Mesh(ribGeo, primaryMat);
        rib.rotation.x = Math.PI * 0.5;
        rib.position.set(0, ry, 0);
        root.add(rib);
      }
      root.add(drum, band);
      return { id: propId, assetId, root };
    }

    case "street-barrier": {
      const [w, h, d] = dims;
      const lower = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w, h * 0.36, d)),
        primaryMat,
      );
      lower.position.set(0, h * 0.18, 0);
      lower.castShadow = true;
      const upper = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w, h * 0.64, d * 0.48)),
        primaryMat,
      );
      upper.position.set(0, h * 0.68, 0);
      upper.castShadow = true;
      const stripe = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w * 0.92, 0.14, d * 0.52)),
        secondaryMat,
      );
      stripe.position.set(0, h * 0.72, 0);
      root.add(lower, upper, stripe);
      return { id: propId, assetId, root };
    }

    case "oak-tree": {
      const leafLightMat = pool.track(
        stylePack.createMaterial("fabric", { tintHex: 0x22c55e }, styleParams),
      );
      const trunk = new THREE.Mesh(
        pool.track(new THREE.CylinderGeometry(0.15, 0.28, 1.95, 12)),
        primaryMat,
      );
      trunk.position.set(0, 0.975, 0);
      trunk.castShadow = true;
      root.add(trunk);

      const canopyPivot = new THREE.Group();
      canopyPivot.position.set(0, 1.82, 0);
      root.add(canopyPivot);

      const mainCrown = new THREE.Mesh(
        pool.track(new THREE.IcosahedronGeometry(1.18, 1)),
        secondaryMat,
      );
      mainCrown.position.set(0, 0.95, 0);
      mainCrown.castShadow = true;

      const topCrown = new THREE.Mesh(
        pool.track(new THREE.IcosahedronGeometry(0.86, 1)),
        leafLightMat,
      );
      topCrown.position.set(-0.35, 1.48, 0.22);
      topCrown.castShadow = true;

      const subCrown = new THREE.Mesh(
        pool.track(new THREE.IcosahedronGeometry(0.82, 1)),
        secondaryMat,
      );
      subCrown.position.set(0.58, 0.68, 0.36);
      subCrown.castShadow = true;
      canopyPivot.add(mainCrown, topCrown, subCrown);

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
      const tireMat = pool.track(
        stylePack.createMaterial("stone", { tintHex: 0x0f172a }, styleParams),
      );
      const rimMat = pool.track(
        stylePack.createMaterial("metal", { tintHex: 0xe2e8f0 }, styleParams),
      );
      const headlightMat = pool.track(
        stylePack.createMaterial("emissive", { tintHex: 0xe0f2fe, emissiveIntensity: 2.2 }, styleParams),
      );
      const taillightMat = pool.track(
        stylePack.createMaterial("emissive", { tintHex: 0xff4d00, emissiveIntensity: 2.0 }, styleParams),
      );

      // Sculpted lower sports coupe chassis + sloped aerodynamic hood + glass greenhouse cabin
      const chassis = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w, h * 0.38, d)),
        primaryMat,
      );
      chassis.position.set(0, h * 0.36, 0);
      chassis.castShadow = true;
      chassis.receiveShadow = true;

      const hoodSlope = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w * 0.94, h * 0.14, d * 0.34)),
        primaryMat,
      );
      hoodSlope.position.set(0, h * 0.56, d * 0.26);
      hoodSlope.rotation.x = 0.14;
      hoodSlope.castShadow = true;

      const roof = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w * 0.82, h * 0.07, d * 0.30)),
        primaryMat,
      );
      roof.position.set(0, h * 0.92, -d * 0.04);
      roof.castShadow = true;

      const cabinGlass = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w * 0.80, h * 0.33, d * 0.30)),
        secondaryMat,
      );
      cabinGlass.position.set(0, h * 0.73, -d * 0.04);

      const windshield = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w * 0.80, h * 0.38, 0.06)),
        secondaryMat,
      );
      windshield.position.set(0, h * 0.72, d * 0.15);
      windshield.rotation.x = -0.58;

      const rearGlass = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w * 0.78, h * 0.36, 0.06)),
        secondaryMat,
      );
      rearGlass.position.set(0, h * 0.72, -d * 0.23);
      rearGlass.rotation.x = 0.62;

      // LED headlights & wide RAGE tail-bar
      const hlGeo = pool.track(new THREE.BoxGeometry(0.32, 0.1, 0.06));
      for (const sx of [-1, 1]) {
        const hl = new THREE.Mesh(hlGeo, headlightMat);
        hl.position.set(sx * (w * 0.34), h * 0.42, d * 0.5 + 0.01);
        root.add(hl);
      }
      const tailBar = new THREE.Mesh(
        pool.track(new THREE.BoxGeometry(w * 0.84, 0.09, 0.06)),
        taillightMat,
      );
      tailBar.position.set(0, h * 0.46, -d * 0.5 - 0.01);
      root.add(chassis, hoodSlope, cabinGlass, windshield, rearGlass, roof, tailBar);

      const wheelGeo = pool.track(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 20));
      wheelGeo.rotateZ(Math.PI * 0.5);
      const hubGeo = pool.track(new THREE.CylinderGeometry(0.21, 0.21, 0.255, 16));
      hubGeo.rotateZ(Math.PI * 0.5);

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const wheel = new THREE.Mesh(wheelGeo, tireMat);
          wheel.position.set(sx * (w * 0.48), 0.34, sz * (d * 0.31));
          wheel.castShadow = true;
          const hub = new THREE.Mesh(hubGeo, rimMat);
          hub.position.copy(wheel.position);
          root.add(wheel, hub);
        }
      }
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

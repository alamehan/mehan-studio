import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { FoundryAssetSpec, FoundryNodeSpec } from "./glbBinaryWriter.ts";

/**
 * 15 Universal Multi-Scene Everyday Storytelling 3D `.glb` Builders (`Sand3D`-Grade Multi-Part Beveled & Articulated).
 * Covers Home/Bedroom, Cafe/Dining, Park/Playground, City/Bridge/Street, Workshop/Appliance, and Studio/Stage settings.
 */

export function buildCozyBedSpec(): FoundryAssetSpec {
  // Exact dimensions: [1.26, 0.86, 2.04], mattress top at y = 0.52m
  const frameGeo = new RoundedBoxGeometry(1.26, 0.22, 2.02, 2, 0.018);
  const headboardGeo = new RoundedBoxGeometry(1.26, 0.68, 0.09, 2, 0.02);
  const footboardGeo = new RoundedBoxGeometry(1.26, 0.34, 0.07, 2, 0.016);
  const legGeo = new THREE.CylinderGeometry(0.036, 0.028, 0.16, 12);
  const mattressGeo = new RoundedBoxGeometry(1.18, 0.18, 1.9, 2, 0.035);
  const quiltGeo = new RoundedBoxGeometry(1.2, 0.09, 1.32, 2, 0.03);
  const foldGeo = new RoundedBoxGeometry(1.21, 0.05, 0.22, 2, 0.02);
  const pillowGeo = new RoundedBoxGeometry(0.46, 0.11, 0.28, 2, 0.042);

  const legs: FoundryNodeSpec[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      legs.push({
        name: `bed_leg_${sx < 0 ? "l" : "r"}_${sz < 0 ? "b" : "f"}`,
        translation: [sx * 0.56, 0.08, sz * 0.93],
        geometry: legGeo,
        material: { role: "wood", tintHex: 0x5c371e },
        castShadow: true,
      });
    }
  }

  return {
    assetId: "cozy-bed",
    rootNodes: [
      ...legs,
      {
        name: "bed_frame",
        translation: [0, 0.25, 0],
        geometry: frameGeo,
        material: { role: "wood", tintHex: 0x6b4423 },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "headboard",
        translation: [0, 0.52, -0.97],
        geometry: headboardGeo,
        material: { role: "wood", tintHex: 0x5c371e },
        castShadow: true,
      },
      {
        name: "footboard",
        translation: [0, 0.33, 0.98],
        geometry: footboardGeo,
        material: { role: "wood", tintHex: 0x5c371e },
        castShadow: true,
      },
      {
        name: "mattress",
        translation: [0, 0.43, 0.02],
        geometry: mattressGeo,
        material: { role: "paper", tintHex: 0xf8fafc },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "quilt_blanket",
        translation: [0, 0.49, 0.3],
        geometry: quiltGeo,
        material: { role: "fabric", tintHex: 0x2563eb },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "sheet_fold",
        translation: [0, 0.525, -0.28],
        geometry: foldGeo,
        material: { role: "paper", tintHex: 0xe2e8f0 },
        castShadow: true,
      },
      {
        name: "pillow_left",
        translation: [-0.28, 0.555, -0.68],
        rotationEuler: [0.16, 0, 0],
        geometry: pillowGeo,
        material: { role: "paper", tintHex: 0xfef9c3 },
        castShadow: true,
      },
      {
        name: "pillow_right",
        translation: [0.28, 0.555, -0.68],
        rotationEuler: [0.16, 0, 0],
        geometry: pillowGeo,
        material: { role: "paper", tintHex: 0xfef9c3 },
        castShadow: true,
      },
    ],
  };
}

export function buildWoodenDoorSpec(): FoundryAssetSpec {
  // Exact dimensions: [1.04, 2.12, 0.16], articulated `door_hinge`
  const jambSideGeo = new RoundedBoxGeometry(0.08, 2.12, 0.15, 1, 0.008);
  const jambTopGeo = new RoundedBoxGeometry(1.04, 0.08, 0.15, 1, 0.008);
  const thresholdGeo = new RoundedBoxGeometry(1.04, 0.024, 0.18, 1, 0.004);
  const leafGeo = new RoundedBoxGeometry(0.88, 2.02, 0.052, 2, 0.008);
  const insetPanelGeo = new RoundedBoxGeometry(0.64, 0.72, 0.064, 1, 0.008);
  const handlePlateGeo = new RoundedBoxGeometry(0.04, 0.15, 0.07, 1, 0.006);
  const leverGeo = new RoundedBoxGeometry(0.12, 0.022, 0.022, 1, 0.006);

  return {
    assetId: "wooden-door",
    rootNodes: [
      {
        name: "door_threshold",
        translation: [0, 0.012, 0],
        geometry: thresholdGeo,
        material: { role: "stone", tintHex: 0x64748b },
        receiveShadow: true,
      },
      {
        name: "jamb_left",
        translation: [-0.48, 1.06, 0],
        geometry: jambSideGeo,
        material: { role: "wood", tintHex: 0x451a03 },
        castShadow: true,
      },
      {
        name: "jamb_right",
        translation: [0.48, 1.06, 0],
        geometry: jambSideGeo,
        material: { role: "wood", tintHex: 0x451a03 },
        castShadow: true,
      },
      {
        name: "jamb_header",
        translation: [0, 2.08, 0],
        geometry: jambTopGeo,
        material: { role: "wood", tintHex: 0x451a03 },
        castShadow: true,
      },
      {
        name: "door_hinge_pivot",
        translation: [-0.44, 0.024, 0],
        joint: {
          id: "door_hinge",
          type: "revolute",
          axis: [0, 1, 0],
          min: -1.65,
          max: 1.65,
          initial: 0,
        },
        children: [
          {
            name: "door_leaf",
            translation: [0.44, 1.01, 0],
            geometry: leafGeo,
            material: { role: "wood", tintHex: 0x7c4d2b },
            castShadow: true,
            receiveShadow: true,
          },
          {
            name: "upper_panel",
            translation: [0.44, 1.48, 0],
            geometry: insetPanelGeo,
            material: { role: "wood", tintHex: 0x6b4226 },
          },
          {
            name: "lower_panel",
            translation: [0.44, 0.58, 0],
            geometry: insetPanelGeo,
            material: { role: "wood", tintHex: 0x6b4226 },
          },
          {
            name: "latch_plate",
            translation: [0.8, 0.98, 0],
            geometry: handlePlateGeo,
            material: { role: "metal", tintHex: 0xd97706 },
          },
          {
            name: "brass_lever_front",
            translation: [0.76, 0.98, 0.048],
            geometry: leverGeo,
            material: { role: "metal", tintHex: 0xf59e0b },
          },
        ],
      },
    ],
  };
}

export function buildWashingMachineSpec(): FoundryAssetSpec {
  // Sand3D iconic 4-joint front-load washer: [0.64, 0.86, 0.62]
  const cabGeo = new RoundedBoxGeometry(0.64, 0.84, 0.6, 2, 0.018);
  const footGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.02, 12);
  const panelGeo = new RoundedBoxGeometry(0.62, 0.13, 0.03, 1, 0.008);
  const drawerGeo = new RoundedBoxGeometry(0.18, 0.09, 0.18, 1, 0.008);
  const dialGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.026, 18);
  dialGeo.rotateX(Math.PI * 0.5);
  const drumGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.34, 24);
  drumGeo.rotateX(Math.PI * 0.5);
  const ringGeo = new THREE.TorusGeometry(0.205, 0.034, 12, 28);
  const glassGeo = new THREE.SphereGeometry(0.185, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.42);
  glassGeo.rotateX(Math.PI * 0.5);
  const handleGeo = new RoundedBoxGeometry(0.032, 0.11, 0.036, 1, 0.008);

  const feet: FoundryNodeSpec[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      feet.push({
        name: `washer_foot_${sx < 0 ? "l" : "r"}_${sz < 0 ? "b" : "f"}`,
        translation: [sx * 0.25, 0.01, sz * 0.23],
        geometry: footGeo,
        material: { role: "metal", tintHex: 0x334155 },
      });
    }
  }

  return {
    assetId: "washing-machine",
    rootNodes: [
      ...feet,
      {
        name: "washer_cabinet",
        translation: [0, 0.44, 0],
        geometry: cabGeo,
        material: { role: "paper", tintHex: 0xf8fafc },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "control_fascia",
        translation: [0, 0.77, 0.3],
        geometry: panelGeo,
        material: { role: "stone", tintHex: 0xe2e8f0 },
      },
      {
        name: "detergent_drawer",
        translation: [-0.19, 0.77, 0.24],
        geometry: drawerGeo,
        material: { role: "paper", tintHex: 0xf1f5f9 },
        joint: {
          id: "drawer_slide",
          type: "prismatic",
          axis: [0, 0, 1],
          min: 0,
          max: 0.16,
          initial: 0,
        },
      },
      {
        name: "program_dial",
        translation: [0.06, 0.77, 0.32],
        geometry: dialGeo,
        material: { role: "metal", tintHex: 0x475569 },
        joint: {
          id: "dial_turn",
          type: "revolute",
          axis: [0, 0, 1],
          min: -3.14,
          max: 3.14,
          initial: 0,
        },
      },
      {
        name: "stainless_drum",
        translation: [0, 0.4, 0.02],
        geometry: drumGeo,
        material: { role: "metal", tintHex: 0x94a3b8 },
        joint: {
          id: "drum_spin",
          type: "revolute",
          axis: [0, 0, 1],
          min: -12.56,
          max: 12.56,
          initial: 0,
        },
      },
      {
        name: "porthole_door_hinge",
        translation: [-0.21, 0.4, 0.31],
        joint: {
          id: "door_hinge",
          type: "revolute",
          axis: [0, 1, 0],
          min: -2.2,
          max: 0,
          initial: 0,
        },
        children: [
          {
            name: "door_ring",
            translation: [0.21, 0, 0],
            geometry: ringGeo,
            material: { role: "metal", tintHex: 0x64748b },
            castShadow: true,
          },
          {
            name: "door_glass",
            translation: [0.21, 0, -0.02],
            geometry: glassGeo,
            material: { role: "glass", tintHex: 0xbae6fd, opacity: 0.42 },
          },
          {
            name: "door_handle",
            translation: [0.4, 0, 0.024],
            geometry: handleGeo,
            material: { role: "metal", tintHex: 0x334155 },
          },
        ],
      },
    ],
  };
}

export function buildCafeRoundTableSpec(): FoundryAssetSpec {
  // Bistro pedestal round table: [0.88, 0.75, 0.88]
  const topGeo = new THREE.CylinderGeometry(0.44, 0.43, 0.042, 28);
  const rimGeo = new THREE.TorusGeometry(0.435, 0.016, 10, 28);
  rimGeo.rotateX(Math.PI * 0.5);
  const colPts = [
    new THREE.Vector2(0.24, 0),
    new THREE.Vector2(0.22, 0.03),
    new THREE.Vector2(0.065, 0.09),
    new THREE.Vector2(0.045, 0.66),
    new THREE.Vector2(0.13, 0.71),
  ];
  const pedestalGeo = new THREE.LatheGeometry(colPts, 20);

  return {
    assetId: "cafe-round-table",
    rootNodes: [
      {
        name: "bistro_pedestal",
        translation: [0, 0, 0],
        geometry: pedestalGeo,
        material: { role: "metal", tintHex: 0x1e293b },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "bistro_top",
        translation: [0, 0.729, 0],
        geometry: topGeo,
        material: { role: "wood", tintHex: 0x8b5a2b },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "brass_rim",
        translation: [0, 0.73, 0],
        geometry: rimGeo,
        material: { role: "metal", tintHex: 0xd97706 },
      },
    ],
  };
}

export function buildParkBenchSpec(): FoundryAssetSpec {
  // Slatted park bench: [1.64, 0.84, 0.64], seat at y = 0.44m
  const slatGeo = new RoundedBoxGeometry(1.56, 0.028, 0.082, 1, 0.006);
  const legFrameGeo = new RoundedBoxGeometry(0.055, 0.43, 0.54, 1, 0.012);
  const backPostGeo = new RoundedBoxGeometry(0.052, 0.46, 0.055, 1, 0.01);
  const armGeo = new RoundedBoxGeometry(0.048, 0.04, 0.52, 1, 0.012);

  const slats: FoundryNodeSpec[] = [];
  for (let i = 0; i < 4; i += 1) {
    slats.push({
      name: `seat_slat_${i}`,
      translation: [0, 0.435, -0.14 + i * 0.105],
      geometry: slatGeo,
      material: { role: "wood", tintHex: 0x8b5a2b },
      castShadow: true,
      receiveShadow: true,
    });
  }
  for (let i = 0; i < 3; i += 1) {
    slats.push({
      name: `back_slat_${i}`,
      translation: [0, 0.56 + i * 0.11, -0.24 - i * 0.022],
      rotationEuler: [-0.18, 0, 0],
      geometry: slatGeo,
      material: { role: "wood", tintHex: 0x7c4d2b },
      castShadow: true,
    });
  }

  const sides: FoundryNodeSpec[] = [];
  for (const sx of [-1, 1]) {
    const x = sx * 0.72;
    sides.push(
      {
        name: `iron_leg_${sx < 0 ? "l" : "r"}`,
        translation: [x, 0.215, 0],
        geometry: legFrameGeo,
        material: { role: "metal", tintHex: 0x1e293b },
        castShadow: true,
      },
      {
        name: `iron_back_${sx < 0 ? "l" : "r"}`,
        translation: [x, 0.62, -0.25],
        rotationEuler: [-0.18, 0, 0],
        geometry: backPostGeo,
        material: { role: "metal", tintHex: 0x1e293b },
        castShadow: true,
      },
      {
        name: `iron_arm_${sx < 0 ? "l" : "r"}`,
        translation: [x, 0.59, 0.01],
        geometry: armGeo,
        material: { role: "metal", tintHex: 0x1e293b },
        castShadow: true,
      },
    );
  }

  return {
    assetId: "park-bench",
    rootNodes: [...sides, ...slats],
  };
}

export function buildPlaygroundSwingSpec(): FoundryAssetSpec {
  // Readability law: ALWAYS two A-frame ends + TWO ropes to a wide plank seat (`swing_pivot` revolute joint)!
  // Dimensions: [2.16, 2.24, 1.44]
  const legLen = 2.34;
  const aLegGeo = new THREE.CylinderGeometry(0.044, 0.052, legLen, 12);
  const topBeamGeo = new THREE.CylinderGeometry(0.052, 0.052, 2.16, 14);
  topBeamGeo.rotateZ(Math.PI * 0.5);
  const ropeGeo = new THREE.CylinderGeometry(0.011, 0.011, 1.62, 8);
  const seatPlankGeo = new RoundedBoxGeometry(0.58, 0.036, 0.24, 2, 0.01);
  const bracketGeo = new THREE.TorusGeometry(0.035, 0.01, 8, 14);

  const frameNodes: FoundryNodeSpec[] = [];
  for (const sx of [-1, 1]) {
    const x = sx * 0.98;
    for (const sz of [-1, 1]) {
      frameNodes.push({
        name: `aframe_leg_${sx < 0 ? "l" : "r"}_${sz < 0 ? "b" : "f"}`,
        translation: [x, 1.09, sz * 0.34],
        rotationEuler: [sz * -0.3, 0, 0],
        geometry: aLegGeo,
        material: { role: "wood", tintHex: 0x7c4d2b },
        castShadow: true,
      });
    }
  }

  return {
    assetId: "playground-swing",
    rootNodes: [
      ...frameNodes,
      {
        name: "cross_beam",
        translation: [0, 2.18, 0],
        geometry: topBeamGeo,
        material: { role: "metal", tintHex: 0xdc2626 },
        castShadow: true,
      },
      {
        name: "swing_pivot_group",
        translation: [0, 2.18, 0],
        joint: {
          id: "swing_arc",
          type: "revolute",
          axis: [1, 0, 0],
          min: -0.85,
          max: 0.85,
          initial: 0,
        },
        children: [
          {
            name: "hanger_left",
            translation: [-0.24, -0.02, 0],
            geometry: bracketGeo,
            material: { role: "metal", tintHex: 0x475569 },
          },
          {
            name: "hanger_right",
            translation: [0.24, -0.02, 0],
            geometry: bracketGeo,
            material: { role: "metal", tintHex: 0x475569 },
          },
          {
            name: "rope_left",
            translation: [-0.24, -0.83, 0],
            geometry: ropeGeo,
            material: { role: "fabric", tintHex: 0xd6c7a9 },
            castShadow: true,
          },
          {
            name: "rope_right",
            translation: [0.24, -0.83, 0],
            geometry: ropeGeo,
            material: { role: "fabric", tintHex: 0xd6c7a9 },
            castShadow: true,
          },
          {
            name: "swing_plank_seat",
            translation: [0, -1.64, 0],
            geometry: seatPlankGeo,
            material: { role: "wood", tintHex: 0xd97706 },
            castShadow: true,
            receiveShadow: true,
          },
        ],
      },
    ],
  };
}

export function buildStreetLampSpec(): FoundryAssetSpec {
  // Classic cast-iron street lamp: [0.52, 3.12, 0.52]
  const postPts = [
    new THREE.Vector2(0.22, 0),
    new THREE.Vector2(0.2, 0.14),
    new THREE.Vector2(0.11, 0.45),
    new THREE.Vector2(0.055, 0.55),
    new THREE.Vector2(0.042, 2.55),
    new THREE.Vector2(0.09, 2.62),
  ];
  const postGeo = new THREE.LatheGeometry(postPts, 16);
  const lanternCageGeo = new THREE.CylinderGeometry(0.16, 0.11, 0.34, 6);
  const bulbGeo = new THREE.SphereGeometry(0.085, 14, 12);
  const capGeo = new THREE.ConeGeometry(0.2, 0.15, 6);

  return {
    assetId: "street-lamp",
    rootNodes: [
      {
        name: "iron_post",
        translation: [0, 0, 0],
        geometry: postGeo,
        material: { role: "metal", tintHex: 0x1e293b },
        castShadow: true,
      },
      {
        name: "lantern_glass",
        translation: [0, 2.79, 0],
        geometry: lanternCageGeo,
        material: { role: "glass", tintHex: 0xfef3c7, opacity: 0.45 },
      },
      {
        name: "warm_bulb",
        translation: [0, 2.78, 0],
        geometry: bulbGeo,
        material: { role: "emissive", tintHex: 0xfbbf24, emissiveIntensity: 2.1 },
      },
      {
        name: "lantern_cap",
        translation: [0, 3.03, 0],
        geometry: capGeo,
        material: { role: "metal", tintHex: 0x1e293b },
        castShadow: true,
      },
    ],
  };
}

export function buildSuspensionBridgeSpec(): FoundryAssetSpec {
  // Iron & timber suspension bridge: [2.4, 2.18, 4.8] with `deck_bounce` prismatic joint!
  const pierGeo = new RoundedBoxGeometry(0.38, 2.16, 0.38, 1, 0.016);
  const crossArchGeo = new RoundedBoxGeometry(2.16, 0.18, 0.24, 1, 0.012);
  const deckBeamGeo = new RoundedBoxGeometry(1.88, 0.12, 4.76, 1, 0.012);
  const plankGeo = new RoundedBoxGeometry(1.82, 0.036, 0.28, 1, 0.006);
  const railGeo = new RoundedBoxGeometry(0.05, 0.05, 4.72, 1, 0.008);

  const cablePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i += 1) {
    const u = i / 16;
    const z = -2.2 + u * 4.4;
    const sag = 1.05 + 0.98 * Math.pow((u - 0.5) * 2, 2);
    cablePts.push(new THREE.Vector3(0, sag, z));
  }
  const cableGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cablePts), 20, 0.024, 8, false);

  const towers: FoundryNodeSpec[] = [];
  for (const sz of [-1, 1]) {
    const z = sz * 1.95;
    for (const sx of [-1, 1]) {
      towers.push({
        name: `stone_pier_${sx < 0 ? "l" : "r"}_${sz < 0 ? "n" : "s"}`,
        translation: [sx * 0.96, 1.08, z],
        geometry: pierGeo,
        material: { role: "stone", tintHex: 0x94a3b8 },
        castShadow: true,
        receiveShadow: true,
      });
    }
    towers.push({
      name: `tower_header_${sz < 0 ? "n" : "s"}`,
      translation: [0, 1.96, z],
      geometry: crossArchGeo,
      material: { role: "stone", tintHex: 0x64748b },
      castShadow: true,
    });
  }

  const cables: FoundryNodeSpec[] = [-0.94, 0.94].map((x, idx) => ({
    name: `main_chain_${idx}`,
    translation: [x, 0, 0],
    geometry: cableGeo,
    material: { role: "metal", tintHex: 0x334155 },
    castShadow: true,
  }));

  const planks: FoundryNodeSpec[] = [];
  for (let p = -6; p <= 6; p += 1) {
    planks.push({
      name: `timber_plank_${p + 6}`,
      translation: [0, 0.075, p * 0.34],
      geometry: plankGeo,
      material: { role: "wood", tintHex: p % 2 === 0 ? 0x8b5a2b : 0x7c4d2b },
      castShadow: true,
      receiveShadow: true,
    });
  }

  return {
    assetId: "suspension-bridge",
    rootNodes: [
      ...towers,
      ...cables,
      {
        name: "suspended_deck",
        translation: [0, 0.56, 0],
        joint: {
          id: "deck_bounce",
          type: "prismatic",
          axis: [0, 1, 0],
          min: -0.45,
          max: 0.35,
          initial: 0,
        },
        children: [
          {
            name: "deck_girder",
            translation: [0, 0, 0],
            geometry: deckBeamGeo,
            material: { role: "metal", tintHex: 0x1e293b },
            castShadow: true,
            receiveShadow: true,
          },
          ...planks,
          {
            name: "handrail_left",
            translation: [-0.9, 0.62, 0],
            geometry: railGeo,
            material: { role: "metal", tintHex: 0x334155 },
          },
          {
            name: "handrail_right",
            translation: [0.9, 0.62, 0],
            geometry: railGeo,
            material: { role: "metal", tintHex: 0x334155 },
          },
        ],
      },
    ],
  };
}

export function buildVintageBicycleSpec(): FoundryAssetSpec {
  // Classic diamond-frame bicycle: [0.48, 1.04, 1.74]
  const tireGeo = new THREE.TorusGeometry(0.32, 0.028, 10, 26);
  tireGeo.rotateY(Math.PI * 0.5);
  const hubGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.09, 12);
  hubGeo.rotateZ(Math.PI * 0.5);
  const tubeGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.62, 10);
  const saddleGeo = new RoundedBoxGeometry(0.14, 0.055, 0.25, 2, 0.02);
  const barGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.46, 10);
  barGeo.rotateZ(Math.PI * 0.5);

  return {
    assetId: "vintage-bicycle",
    rootNodes: [
      {
        name: "rear_wheel",
        translation: [0, 0.35, -0.52],
        joint: {
          id: "wheel_spin",
          type: "revolute",
          axis: [1, 0, 0],
          min: -25,
          max: 25,
          initial: 0,
        },
        children: [
          { name: "rear_tire", geometry: tireGeo, material: { role: "fabric", tintHex: 0x1e293b }, castShadow: true },
          { name: "rear_hub", geometry: hubGeo, material: { role: "metal", tintHex: 0x94a3b8 } },
        ],
      },
      {
        name: "front_wheel",
        translation: [0, 0.35, 0.52],
        children: [
          { name: "front_tire", geometry: tireGeo, material: { role: "fabric", tintHex: 0x1e293b }, castShadow: true },
          { name: "front_hub", geometry: hubGeo, material: { role: "metal", tintHex: 0x94a3b8 } },
        ],
      },
      {
        name: "top_tube",
        translation: [0, 0.74, 0],
        rotationEuler: [Math.PI * 0.5, 0, 0],
        geometry: tubeGeo,
        material: { role: "metal", tintHex: 0xdc2626 },
        castShadow: true,
      },
      {
        name: "down_tube",
        translation: [0, 0.55, 0.16],
        rotationEuler: [0.85, 0, 0],
        geometry: tubeGeo,
        material: { role: "metal", tintHex: 0xdc2626 },
        castShadow: true,
      },
      {
        name: "seat_tube",
        translation: [0, 0.62, -0.22],
        rotationEuler: [-0.22, 0, 0],
        geometry: tubeGeo,
        material: { role: "metal", tintHex: 0xdc2626 },
        castShadow: true,
      },
      {
        name: "leather_saddle",
        translation: [0, 0.91, -0.28],
        geometry: saddleGeo,
        material: { role: "wood", tintHex: 0x78350f },
        castShadow: true,
      },
      {
        name: "handlebar_stem",
        translation: [0, 0.98, 0.42],
        joint: {
          id: "handlebar_turn",
          type: "revolute",
          axis: [0, 1, 0],
          min: -0.65,
          max: 0.65,
          initial: 0,
        },
        children: [
          {
            name: "handlebars",
            geometry: barGeo,
            material: { role: "metal", tintHex: 0xcbd5e1 },
            castShadow: true,
          },
        ],
      },
    ],
  };
}

export function buildWoodenSignpostSpec(): FoundryAssetSpec {
  // Trail / rule signpost: [0.78, 1.78, 0.28]
  const postGeo = new RoundedBoxGeometry(0.11, 1.76, 0.11, 1, 0.014);
  const baseGeo = new RoundedBoxGeometry(0.32, 0.08, 0.32, 1, 0.012);
  const boardGeo = new RoundedBoxGeometry(0.72, 0.22, 0.04, 1, 0.008);

  return {
    assetId: "wooden-signpost",
    rootNodes: [
      {
        name: "sign_base",
        translation: [0, 0.04, 0],
        geometry: baseGeo,
        material: { role: "stone", tintHex: 0x64748b },
      },
      {
        name: "timber_post",
        translation: [0, 0.88, 0],
        geometry: postGeo,
        material: { role: "wood", tintHex: 0x5c371e },
        castShadow: true,
      },
      {
        name: "upper_sign_board",
        translation: [0.04, 1.48, 0.07],
        geometry: boardGeo,
        material: { role: "paper", tintHex: 0xfef3c7 },
        castShadow: true,
      },
      {
        name: "lower_sign_board",
        translation: [-0.03, 1.18, 0.07],
        rotationEuler: [0, 0, -0.04],
        geometry: boardGeo,
        material: { role: "wood", tintHex: 0xd97706 },
        castShadow: true,
      },
    ],
  };
}

export function buildStandingWhiteboardSpec(): FoundryAssetSpec {
  // Rolling studio/classroom whiteboard: [1.24, 1.72, 0.54]
  const legBarGeo = new RoundedBoxGeometry(0.045, 0.045, 0.54, 1, 0.008);
  const uprightGeo = new RoundedBoxGeometry(0.045, 1.66, 0.045, 1, 0.008);
  const frameGeo = new RoundedBoxGeometry(1.18, 0.84, 0.04, 1, 0.01);
  const boardGeo = new RoundedBoxGeometry(1.1, 0.76, 0.048, 1, 0.006);
  const trayGeo = new RoundedBoxGeometry(0.92, 0.03, 0.09, 1, 0.006);

  return {
    assetId: "standing-whiteboard",
    rootNodes: [
      {
        name: "foot_left",
        translation: [-0.58, 0.025, 0],
        geometry: legBarGeo,
        material: { role: "metal", tintHex: 0x475569 },
      },
      {
        name: "foot_right",
        translation: [0.58, 0.025, 0],
        geometry: legBarGeo,
        material: { role: "metal", tintHex: 0x475569 },
      },
      {
        name: "upright_left",
        translation: [-0.58, 0.85, 0],
        geometry: uprightGeo,
        material: { role: "metal", tintHex: 0x64748b },
        castShadow: true,
      },
      {
        name: "upright_right",
        translation: [0.58, 0.85, 0],
        geometry: uprightGeo,
        material: { role: "metal", tintHex: 0x64748b },
        castShadow: true,
      },
      {
        name: "board_frame",
        translation: [0, 1.26, 0],
        geometry: frameGeo,
        material: { role: "metal", tintHex: 0x94a3b8 },
        castShadow: true,
      },
      {
        name: "white_surface",
        translation: [0, 1.26, 0],
        geometry: boardGeo,
        material: { role: "paper", tintHex: 0xffffff },
        receiveShadow: true,
      },
      {
        name: "marker_tray",
        translation: [0, 0.84, 0.045],
        geometry: trayGeo,
        material: { role: "metal", tintHex: 0x475569 },
      },
    ],
  };
}

export function buildCameraTripodSpec(): FoundryAssetSpec {
  // Cinema camera on 3-legged tripod: [0.68, 1.48, 0.68]
  const legGeo = new THREE.CylinderGeometry(0.016, 0.012, 1.18, 10);
  const bodyGeo = new RoundedBoxGeometry(0.18, 0.16, 0.26, 1, 0.014);
  const lensGeo = new THREE.CylinderGeometry(0.055, 0.048, 0.14, 16);
  lensGeo.rotateX(Math.PI * 0.5);
  const glassGeo = new THREE.CylinderGeometry(0.046, 0.046, 0.02, 16);
  glassGeo.rotateX(Math.PI * 0.5);

  const legs: FoundryNodeSpec[] = [0, 1, 2].map((i) => {
    const a = (i * Math.PI * 2) / 3;
    return {
      name: `tripod_leg_${i}`,
      translation: [Math.cos(a) * 0.17, 0.56, Math.sin(a) * 0.17],
      rotationEuler: [Math.sin(a) * 0.28, 0, -Math.cos(a) * 0.28],
      geometry: legGeo,
      material: { role: "metal", tintHex: 0x1e293b },
      castShadow: true,
    };
  });

  return {
    assetId: "camera-tripod",
    rootNodes: [
      ...legs,
      {
        name: "pan_head_pivot",
        translation: [0, 1.14, 0],
        joint: {
          id: "pan_head",
          type: "revolute",
          axis: [0, 1, 0],
          min: -1.5,
          max: 1.5,
          initial: 0,
        },
        children: [
          {
            name: "camera_body",
            translation: [0, 0.12, 0],
            geometry: bodyGeo,
            material: { role: "metal", tintHex: 0x0f172a },
            castShadow: true,
          },
          {
            name: "prime_lens",
            translation: [0, 0.12, 0.19],
            geometry: lensGeo,
            material: { role: "metal", tintHex: 0x334155 },
          },
          {
            name: "lens_element",
            translation: [0, 0.12, 0.26],
            geometry: glassGeo,
            material: { role: "glass", tintHex: 0x38bdf8, opacity: 0.6 },
          },
        ],
      },
    ],
  };
}

export function buildAcousticGuitarSpec(): FoundryAssetSpec {
  // Acoustic guitar on A-frame stand: [0.42, 1.02, 0.24]
  const lowerBoutGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.095, 24);
  lowerBoutGeo.rotateX(Math.PI * 0.5);
  const upperBoutGeo = new THREE.CylinderGeometry(0.145, 0.145, 0.092, 22);
  upperBoutGeo.rotateX(Math.PI * 0.5);
  const holeGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.1, 18);
  holeGeo.rotateX(Math.PI * 0.5);
  const neckGeo = new RoundedBoxGeometry(0.052, 0.48, 0.026, 1, 0.006);
  const standGeo = new RoundedBoxGeometry(0.34, 0.08, 0.24, 1, 0.012);

  return {
    assetId: "acoustic-guitar",
    rootNodes: [
      {
        name: "guitar_stand",
        translation: [0, 0.04, 0],
        geometry: standGeo,
        material: { role: "metal", tintHex: 0x1e293b },
      },
      {
        name: "lower_bout",
        translation: [0, 0.25, 0],
        geometry: lowerBoutGeo,
        material: { role: "wood", tintHex: 0xd97706 },
        castShadow: true,
      },
      {
        name: "upper_bout",
        translation: [0, 0.44, 0],
        geometry: upperBoutGeo,
        material: { role: "wood", tintHex: 0xd97706 },
        castShadow: true,
      },
      {
        name: "soundhole",
        translation: [0, 0.39, 0.004],
        geometry: holeGeo,
        material: { role: "wood", tintHex: 0x292524 },
      },
      {
        name: "mahogany_neck",
        translation: [0, 0.76, 0.01],
        geometry: neckGeo,
        material: { role: "wood", tintHex: 0x5c371e },
        castShadow: true,
      },
    ],
  };
}

export function buildHouseCottageSpec(): FoundryAssetSpec {
  // Architectural cottage (`build.ts` muted cream/terracotta/plinth/cornice/chimney): [2.8, 2.95, 2.4]
  const plinthGeo = new RoundedBoxGeometry(2.76, 0.22, 2.36, 1, 0.016);
  const wallsGeo = new RoundedBoxGeometry(2.64, 1.82, 2.24, 1, 0.02);
  const roofGeo = new THREE.ConeGeometry(2.05, 1.05, 4);
  roofGeo.rotateY(Math.PI * 0.25);
  const chimneyGeo = new RoundedBoxGeometry(0.32, 0.78, 0.32, 1, 0.012);
  const doorGeo = new RoundedBoxGeometry(0.56, 1.18, 0.08, 1, 0.01);
  const winGeo = new RoundedBoxGeometry(0.46, 0.54, 0.08, 1, 0.01);

  return {
    assetId: "house-cottage",
    rootNodes: [
      {
        name: "stone_plinth",
        translation: [0, 0.11, 0],
        geometry: plinthGeo,
        material: { role: "stone", tintHex: 0x64748b },
        receiveShadow: true,
      },
      {
        name: "warm_plaster_walls",
        translation: [0, 1.12, 0],
        geometry: wallsGeo,
        material: { role: "paper", tintHex: 0xf5ebd6 },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "terracotta_roof",
        translation: [0, 2.48, 0],
        geometry: roofGeo,
        material: { role: "stone", tintHex: 0xb45309 },
        castShadow: true,
      },
      {
        name: "brick_chimney",
        translation: [0.74, 2.58, -0.42],
        geometry: chimneyGeo,
        material: { role: "stone", tintHex: 0x9a3412 },
        castShadow: true,
      },
      {
        name: "front_door",
        translation: [0, 0.81, 1.11],
        geometry: doorGeo,
        material: { role: "wood", tintHex: 0x5c371e },
      },
      {
        name: "lit_window_left",
        translation: [-0.76, 1.22, 1.11],
        geometry: winGeo,
        material: { role: "emissive", tintHex: 0xfde68a, emissiveIntensity: 1.3 },
      },
      {
        name: "lit_window_right",
        translation: [0.76, 1.22, 1.11],
        geometry: winGeo,
        material: { role: "emissive", tintHex: 0xfde68a, emissiveIntensity: 1.3 },
      },
    ],
  };
}

export function buildBusStopShelterSpec(): FoundryAssetSpec {
  // Transit shelter with glass back & bench: [2.24, 2.32, 1.22]
  const postGeo = new THREE.CylinderGeometry(0.038, 0.038, 2.22, 12);
  const canopyGeo = new RoundedBoxGeometry(2.24, 0.09, 1.22, 2, 0.02);
  const glassBackGeo = new RoundedBoxGeometry(2.04, 1.65, 0.03, 1, 0.004);
  const benchGeo = new RoundedBoxGeometry(1.56, 0.06, 0.38, 1, 0.012);

  return {
    assetId: "bus-stop-shelter",
    rootNodes: [
      {
        name: "shelter_post_left",
        translation: [-1.04, 1.11, -0.45],
        geometry: postGeo,
        material: { role: "metal", tintHex: 0x334155 },
        castShadow: true,
      },
      {
        name: "shelter_post_right",
        translation: [1.04, 1.11, -0.45],
        geometry: postGeo,
        material: { role: "metal", tintHex: 0x334155 },
        castShadow: true,
      },
      {
        name: "roof_canopy",
        translation: [0, 2.24, -0.02],
        rotationEuler: [0.06, 0, 0],
        geometry: canopyGeo,
        material: { role: "metal", tintHex: 0x1e293b },
        castShadow: true,
      },
      {
        name: "tempered_back_glass",
        translation: [0, 1.22, -0.45],
        geometry: glassBackGeo,
        material: { role: "glass", tintHex: 0xbae6fd, opacity: 0.35 },
      },
      {
        name: "waiting_bench",
        translation: [0, 0.45, -0.22],
        geometry: benchGeo,
        material: { role: "wood", tintHex: 0x8b5a2b },
        castShadow: true,
        receiveShadow: true,
      },
    ],
  };
}

export const UNIVERSAL_STORY_FOUNDRY_BUILDERS: ReadonlyArray<() => FoundryAssetSpec> = [
  buildCozyBedSpec,
  buildWoodenDoorSpec,
  buildWashingMachineSpec,
  buildCafeRoundTableSpec,
  buildParkBenchSpec,
  buildPlaygroundSwingSpec,
  buildStreetLampSpec,
  buildSuspensionBridgeSpec,
  buildVintageBicycleSpec,
  buildWoodenSignpostSpec,
  buildStandingWhiteboardSpec,
  buildCameraTripodSpec,
  buildAcousticGuitarSpec,
  buildHouseCottageSpec,
  buildBusStopShelterSpec,
];

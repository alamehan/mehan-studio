import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { FoundryAssetSpec, FoundryNodeSpec } from "./glbBinaryWriter.ts";

/**
 * 25 Iteration-V3 Local Asset Bank Expansion `.glb` Builders (`50 -> 75` Built-In Offline Assets).
 * Covers Living Room, Kitchen & Dining, Tech & Desk, School & Art, Stage/Podcast, Sports & Awards,
 * Health & Repair, Retail & Delivery, Outdoors/Travel, and Gardening.
 */

export function buildLivingSofaSpec(): FoundryAssetSpec {
  // Dimensions: [1.92, 0.84, 0.86], seat at y = 0.44m
  const baseGeo = new RoundedBoxGeometry(1.88, 0.16, 0.82, 2, 0.02);
  const backGeo = new RoundedBoxGeometry(1.88, 0.48, 0.18, 2, 0.032);
  const armGeo = new RoundedBoxGeometry(0.18, 0.42, 0.82, 2, 0.03);
  const cushionGeo = new RoundedBoxGeometry(0.74, 0.14, 0.64, 2, 0.032);
  const backPillowGeo = new RoundedBoxGeometry(0.72, 0.34, 0.14, 2, 0.034);
  const legGeo = new THREE.CylinderGeometry(0.032, 0.022, 0.16, 10);

  const legs: FoundryNodeSpec[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      legs.push({
        name: `sofa_leg_${sx < 0 ? "l" : "r"}_${sz < 0 ? "b" : "f"}`,
        translation: [sx * 0.82, 0.08, sz * 0.32],
        rotationEuler: [sz * 0.08, 0, -sx * 0.08],
        geometry: legGeo,
        material: { role: "wood", tintHex: 0x6b4423 },
        castShadow: true,
      });
    }
  }

  return {
    assetId: "living-sofa",
    rootNodes: [
      ...legs,
      {
        name: "sofa_deck",
        translation: [0, 0.24, 0],
        geometry: baseGeo,
        material: { role: "wood", tintHex: 0x7c4d2b },
        castShadow: true,
      },
      {
        name: "sofa_backrest",
        translation: [0, 0.56, -0.32],
        geometry: backGeo,
        material: { role: "fabric", tintHex: 0x334155 },
        castShadow: true,
      },
      {
        name: "armrest_left",
        translation: [-0.85, 0.46, 0],
        geometry: armGeo,
        material: { role: "fabric", tintHex: 0x334155 },
        castShadow: true,
      },
      {
        name: "armrest_right",
        translation: [0.85, 0.46, 0],
        geometry: armGeo,
        material: { role: "fabric", tintHex: 0x334155 },
        castShadow: true,
      },
      {
        name: "seat_cushion_left",
        translation: [-0.38, 0.38, 0.06],
        geometry: cushionGeo,
        material: { role: "fabric", tintHex: 0x475569 },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "seat_cushion_right",
        translation: [0.38, 0.38, 0.06],
        geometry: cushionGeo,
        material: { role: "fabric", tintHex: 0x475569 },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "back_pillow_left",
        translation: [-0.38, 0.6, -0.18],
        rotationEuler: [-0.12, 0, 0],
        geometry: backPillowGeo,
        material: { role: "fabric", tintHex: 0x64748b },
      },
      {
        name: "back_pillow_right",
        translation: [0.38, 0.6, -0.18],
        rotationEuler: [-0.12, 0, 0],
        geometry: backPillowGeo,
        material: { role: "fabric", tintHex: 0x64748b },
      },
    ],
  };
}

export function buildDiningPlateSpec(): FoundryAssetSpec {
  // Dimensions: [0.28, 0.06, 0.28]
  const plateProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.085, 0),
    new THREE.Vector2(0.11, 0.012),
    new THREE.Vector2(0.14, 0.028),
    new THREE.Vector2(0.136, 0.033),
    new THREE.Vector2(0.095, 0.016),
    new THREE.Vector2(0, 0.014),
  ];
  const plateGeo = new THREE.LatheGeometry(plateProfile, 22);
  const toastGeo = new RoundedBoxGeometry(0.11, 0.024, 0.09, 2, 0.008);
  const garnishGeo = new THREE.SphereGeometry(0.022, 10, 8);

  return {
    assetId: "dining-plate",
    rootNodes: [
      {
        name: "ceramic_plate",
        geometry: plateGeo,
        material: { role: "paper", tintHex: 0xf8fafc },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "warm_pastry",
        translation: [-0.015, 0.028, 0.01],
        rotationEuler: [0, 0.28, 0],
        geometry: toastGeo,
        material: { role: "wood", tintHex: 0xd97706 },
        castShadow: true,
      },
      {
        name: "herb_garnish",
        translation: [0.052, 0.03, -0.025],
        geometry: garnishGeo,
        material: { role: "fabric", tintHex: 0x16a34a },
      },
    ],
  };
}

export function buildKitchenStoveSpec(): FoundryAssetSpec {
  // Dimensions: [0.66, 0.90, 0.64], articulated `oven_door`
  const cabinetGeo = new RoundedBoxGeometry(0.66, 0.86, 0.6, 2, 0.014);
  const cooktopGeo = new RoundedBoxGeometry(0.66, 0.04, 0.62, 2, 0.008);
  const burnerGeo = new THREE.CylinderGeometry(0.075, 0.082, 0.016, 14);
  const knobGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.02, 10);
  knobGeo.rotateX(Math.PI * 0.5);
  const doorGeo = new RoundedBoxGeometry(0.58, 0.52, 0.036, 2, 0.008);
  const windowGeo = new RoundedBoxGeometry(0.42, 0.28, 0.042, 1, 0.006);
  const handleGeo = new RoundedBoxGeometry(0.46, 0.022, 0.035, 1, 0.006);

  const burners: FoundryNodeSpec[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      burners.push({
        name: `burner_${sx < 0 ? "l" : "r"}_${sz < 0 ? "b" : "f"}`,
        translation: [sx * 0.16, 0.905, sz * 0.15],
        geometry: burnerGeo,
        material: { role: "metal", tintHex: 0x1e293b },
      });
    }
  }

  return {
    assetId: "kitchen-stove",
    rootNodes: [
      {
        name: "stove_body",
        translation: [0, 0.43, -0.01],
        geometry: cabinetGeo,
        material: { role: "metal", tintHex: 0xe2e8f0 },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "cooktop_deck",
        translation: [0, 0.88, 0],
        geometry: cooktopGeo,
        material: { role: "metal", tintHex: 0x334155 },
      },
      ...burners,
      ...[-0.21, -0.07, 0.07, 0.21].map((kx, idx) => ({
        name: `control_knob_${idx}`,
        translation: [kx, 0.78, 0.3] as [number, number, number],
        geometry: knobGeo,
        material: { role: "metal" as const, tintHex: 0x0f172a },
      })),
      {
        name: "oven_door_hinge",
        translation: [0, 0.14, 0.295],
        joint: {
          id: "oven_door",
          type: "revolute",
          axis: [1, 0, 0],
          min: 0,
          max: 1.45,
          initial: 0,
        },
        children: [
          {
            name: "oven_door_panel",
            translation: [0, 0.26, 0.018],
            geometry: doorGeo,
            material: { role: "metal", tintHex: 0xcbd5e1 },
            castShadow: true,
          },
          {
            name: "oven_glass_window",
            translation: [0, 0.27, 0.02],
            geometry: windowGeo,
            material: { role: "glass", tintHex: 0x1e293b, opacity: 0.72 },
          },
          {
            name: "oven_handle_bar",
            translation: [0, 0.46, 0.052],
            geometry: handleGeo,
            material: { role: "metal", tintHex: 0x475569 },
          },
        ],
      },
    ],
  };
}

export function buildTravelBackpackSpec(): FoundryAssetSpec {
  // Dimensions: [0.34, 0.46, 0.22]
  const bodyGeo = new RoundedBoxGeometry(0.32, 0.42, 0.17, 2, 0.036);
  const pocketGeo = new RoundedBoxGeometry(0.25, 0.18, 0.06, 2, 0.02);
  const flapGeo = new RoundedBoxGeometry(0.3, 0.12, 0.18, 2, 0.026);
  const strapGeo = new RoundedBoxGeometry(0.048, 0.34, 0.024, 1, 0.008);
  const buckleGeo = new RoundedBoxGeometry(0.032, 0.042, 0.016, 1, 0.004);
  const loopGeo = new THREE.TorusGeometry(0.042, 0.01, 8, 14, Math.PI);

  return {
    assetId: "travel-backpack",
    rootNodes: [
      {
        name: "pack_main_body",
        translation: [0, 0.21, 0],
        geometry: bodyGeo,
        material: { role: "fabric", tintHex: 0xb45309 },
        castShadow: true,
      },
      {
        name: "front_utility_pocket",
        translation: [0, 0.13, 0.1],
        geometry: pocketGeo,
        material: { role: "fabric", tintHex: 0x92400e },
        castShadow: true,
      },
      {
        name: "top_storm_flap",
        translation: [0, 0.38, 0.005],
        geometry: flapGeo,
        material: { role: "fabric", tintHex: 0x78350f },
      },
      {
        name: "carry_handle_loop",
        translation: [0, 0.42, -0.03],
        geometry: loopGeo,
        material: { role: "fabric", tintHex: 0x451a03 },
      },
      {
        name: "strap_left",
        translation: [-0.085, 0.22, -0.095],
        geometry: strapGeo,
        material: { role: "fabric", tintHex: 0x451a03 },
      },
      {
        name: "strap_right",
        translation: [0.085, 0.22, -0.095],
        geometry: strapGeo,
        material: { role: "fabric", tintHex: 0x451a03 },
      },
      {
        name: "brass_buckle_l",
        translation: [-0.085, 0.31, 0.095],
        geometry: buckleGeo,
        material: { role: "metal", tintHex: 0xfbbf24 },
      },
      {
        name: "brass_buckle_r",
        translation: [0.085, 0.31, 0.095],
        geometry: buckleGeo,
        material: { role: "metal", tintHex: 0xfbbf24 },
      },
    ],
  };
}

export function buildDesktopMonitorSpec(): FoundryAssetSpec {
  // Dimensions: [0.58, 0.44, 0.18], articulated `screen_tilt`
  const baseGeo = new RoundedBoxGeometry(0.24, 0.016, 0.17, 2, 0.006);
  const neckGeo = new RoundedBoxGeometry(0.054, 0.22, 0.032, 1, 0.008);
  const bezelGeo = new RoundedBoxGeometry(0.58, 0.34, 0.028, 2, 0.01);
  const screenGeo = new RoundedBoxGeometry(0.545, 0.305, 0.008, 1, 0.004);

  return {
    assetId: "desktop-monitor",
    rootNodes: [
      {
        name: "stand_base",
        translation: [0, 0.008, 0],
        geometry: baseGeo,
        material: { role: "metal", tintHex: 0x334155 },
        castShadow: true,
      },
      {
        name: "stand_pillar",
        translation: [0, 0.12, -0.04],
        rotationEuler: [-0.08, 0, 0],
        geometry: neckGeo,
        material: { role: "metal", tintHex: 0x475569 },
        castShadow: true,
      },
      {
        name: "screen_tilt_gimbal",
        translation: [0, 0.25, -0.03],
        joint: {
          id: "screen_tilt",
          type: "revolute",
          axis: [1, 0, 0],
          min: -0.35,
          max: 0.35,
          initial: -0.04,
        },
        children: [
          {
            name: "monitor_bezel",
            translation: [0, 0.02, 0.02],
            geometry: bezelGeo,
            material: { role: "metal", tintHex: 0x0f172a },
            castShadow: true,
          },
          {
            name: "display_panel",
            translation: [0, 0.02, 0.034],
            geometry: screenGeo,
            material: { role: "emissive", tintHex: 0x38bdf8, emissiveIntensity: 1.25 },
          },
        ],
      },
    ],
  };
}

export function buildTallBookshelfSpec(): FoundryAssetSpec {
  // Dimensions: [1.12, 1.88, 0.36]
  const sideGeo = new RoundedBoxGeometry(0.045, 1.88, 0.35, 1, 0.008);
  const backGeo = new RoundedBoxGeometry(1.06, 1.84, 0.02, 1, 0.004);
  const shelfGeo = new RoundedBoxGeometry(1.04, 0.034, 0.33, 1, 0.006);
  const bookGeo = new RoundedBoxGeometry(0.048, 0.25, 0.21, 1, 0.005);

  const shelves: FoundryNodeSpec[] = [0.06, 0.46, 0.92, 1.38, 1.86].map((sy, idx) => ({
    name: `shelf_tier_${idx}`,
    translation: [0, sy, 0.005],
    geometry: shelfGeo,
    material: { role: "wood", tintHex: 0x6b4423 },
    castShadow: true,
    receiveShadow: true,
  }));

  const tints = [0x2563eb, 0xdc2626, 0xd97706, 0x16a34a, 0x7c3aed, 0x0284c7];
  const books: FoundryNodeSpec[] = [];
  for (const [tierIdx, baseY] of [0.477, 0.937, 1.397].entries()) {
    for (let b = 0; b < 6; b += 1) {
      books.push({
        name: `book_${tierIdx}_${b}`,
        translation: [-0.36 + b * 0.062 + tierIdx * 0.08, baseY + 0.125, 0.02],
        rotationEuler: [0, 0, b === 5 ? -0.14 : 0],
        geometry: bookGeo,
        material: { role: "fabric", tintHex: tints[(tierIdx * 2 + b) % tints.length]! },
        castShadow: true,
      });
    }
  }

  return {
    assetId: "tall-bookshelf",
    rootNodes: [
      {
        name: "gable_left",
        translation: [-0.535, 0.94, 0],
        geometry: sideGeo,
        material: { role: "wood", tintHex: 0x5c371e },
        castShadow: true,
      },
      {
        name: "gable_right",
        translation: [0.535, 0.94, 0],
        geometry: sideGeo,
        material: { role: "wood", tintHex: 0x5c371e },
        castShadow: true,
      },
      {
        name: "back_panel",
        translation: [0, 0.94, -0.165],
        geometry: backGeo,
        material: { role: "wood", tintHex: 0x451a03 },
      },
      ...shelves,
      ...books,
    ],
  };
}

export function buildStandingMicSpec(): FoundryAssetSpec {
  // Dimensions: [0.36, 1.46, 0.36], articulated `boom_tilt`
  const baseGeo = new THREE.CylinderGeometry(0.15, 0.17, 0.032, 18);
  const poleGeo = new THREE.CylinderGeometry(0.014, 0.016, 1.26, 12);
  const bodyGeo = new THREE.CylinderGeometry(0.02, 0.016, 0.15, 12);
  bodyGeo.rotateX(Math.PI * 0.35);
  const grilleGeo = new THREE.SphereGeometry(0.034, 14, 12);

  return {
    assetId: "standing-mic",
    rootNodes: [
      {
        name: "weighted_base",
        translation: [0, 0.016, 0],
        geometry: baseGeo,
        material: { role: "metal", tintHex: 0x1e293b },
        castShadow: true,
      },
      {
        name: "vertical_stand_pole",
        translation: [0, 0.65, 0],
        geometry: poleGeo,
        material: { role: "metal", tintHex: 0x475569 },
        castShadow: true,
      },
      {
        name: "mic_clip_pivot",
        translation: [0, 1.28, 0],
        joint: {
          id: "boom_tilt",
          type: "revolute",
          axis: [1, 0, 0],
          min: -0.65,
          max: 0.65,
          initial: 0,
        },
        children: [
          {
            name: "mic_handle",
            translation: [0, 0.06, 0.03],
            geometry: bodyGeo,
            material: { role: "metal", tintHex: 0x0f172a },
          },
          {
            name: "mic_mesh_capsule",
            translation: [0, 0.11, 0.09],
            geometry: grilleGeo,
            material: { role: "metal", tintHex: 0x94a3b8 },
            castShadow: true,
          },
        ],
      },
    ],
  };
}

export function buildArtEaselSpec(): FoundryAssetSpec {
  // Dimensions: [0.68, 1.56, 0.62]
  const legGeo = new RoundedBoxGeometry(0.042, 1.54, 0.042, 1, 0.008);
  const rearLegGeo = new RoundedBoxGeometry(0.042, 1.48, 0.042, 1, 0.008);
  const ledgeGeo = new RoundedBoxGeometry(0.66, 0.045, 0.08, 1, 0.008);
  const canvasGeo = new RoundedBoxGeometry(0.62, 0.74, 0.036, 2, 0.008);
  const sunAccentGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.008, 18);
  sunAccentGeo.rotateX(Math.PI * 0.5);

  return {
    assetId: "art-easel",
    rootNodes: [
      {
        name: "front_leg_l",
        translation: [-0.24, 0.76, 0.12],
        rotationEuler: [-0.14, 0, -0.09],
        geometry: legGeo,
        material: { role: "wood", tintHex: 0x9c673b },
        castShadow: true,
      },
      {
        name: "front_leg_r",
        translation: [0.24, 0.76, 0.12],
        rotationEuler: [-0.14, 0, 0.09],
        geometry: legGeo,
        material: { role: "wood", tintHex: 0x9c673b },
        castShadow: true,
      },
      {
        name: "rear_support_leg",
        translation: [0, 0.71, -0.22],
        rotationEuler: [0.26, 0, 0],
        geometry: rearLegGeo,
        material: { role: "wood", tintHex: 0x7c4d2b },
        castShadow: true,
      },
      {
        name: "canvas_tray_ledge",
        translation: [0, 0.62, 0.16],
        rotationEuler: [-0.14, 0, 0],
        geometry: ledgeGeo,
        material: { role: "wood", tintHex: 0x6b4423 },
        castShadow: true,
      },
      {
        name: "stretched_art_canvas",
        translation: [0, 1.01, 0.11],
        rotationEuler: [-0.14, 0, 0],
        geometry: canvasGeo,
        material: { role: "paper", tintHex: 0xfefce8 },
        castShadow: true,
        children: [
          {
            name: "painted_motif",
            translation: [0, 0.04, 0.019],
            geometry: sunAccentGeo,
            material: { role: "fabric", tintHex: 0xea580c },
          },
        ],
      },
    ],
  };
}

export function buildFirstAidKitSpec(): FoundryAssetSpec {
  // Dimensions: [0.32, 0.24, 0.14], articulated `lid_hinge`
  const boxGeo = new RoundedBoxGeometry(0.32, 0.21, 0.09, 2, 0.016);
  const lidGeo = new RoundedBoxGeometry(0.32, 0.21, 0.045, 2, 0.014);
  const crossHGeo = new RoundedBoxGeometry(0.11, 0.034, 0.01, 1, 0.004);
  const crossVGeo = new RoundedBoxGeometry(0.034, 0.11, 0.01, 1, 0.004);
  const handleGeo = new THREE.TorusGeometry(0.048, 0.011, 8, 14, Math.PI);

  return {
    assetId: "first-aid-kit",
    rootNodes: [
      {
        name: "case_bottom_shell",
        translation: [0, 0.105, -0.022],
        geometry: boxGeo,
        material: { role: "paper", tintHex: 0xf8fafc },
        castShadow: true,
      },
      {
        name: "carry_handle",
        translation: [0, 0.21, -0.02],
        geometry: handleGeo,
        material: { role: "metal", tintHex: 0xdc2626 },
      },
      {
        name: "case_lid_pivot",
        translation: [0, 0.015, 0.022],
        joint: {
          id: "lid_hinge",
          type: "revolute",
          axis: [1, 0, 0],
          min: 0,
          max: 1.6,
          initial: 0,
        },
        children: [
          {
            name: "case_front_lid",
            translation: [0, 0.09, 0.022],
            geometry: lidGeo,
            material: { role: "paper", tintHex: 0xffffff },
            castShadow: true,
          },
          {
            name: "cross_bar_h",
            translation: [0, 0.09, 0.046],
            geometry: crossHGeo,
            material: { role: "emissive", tintHex: 0xdc2626, emissiveIntensity: 0.6 },
          },
          {
            name: "cross_bar_v",
            translation: [0, 0.09, 0.046],
            geometry: crossVGeo,
            material: { role: "emissive", tintHex: 0xdc2626, emissiveIntensity: 0.6 },
          },
        ],
      },
    ],
  };
}

export function buildSoccerBallSpec(): FoundryAssetSpec {
  // Dimensions: [0.24, 0.24, 0.24]
  const coreGeo = new THREE.SphereGeometry(0.118, 20, 16);
  const patchGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.012, 5);

  const patchDirs: Array<[number, number, number]> = [
    [0, 1, 0],
    [0, -1, 0],
    [0.89, 0.45, 0],
    [-0.89, 0.45, 0],
    [0, 0.45, 0.89],
    [0, 0.45, -0.89],
  ];

  const patches: FoundryNodeSpec[] = patchDirs.map((dir, idx) => {
    const v = new THREE.Vector3(...dir).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
    const e = new THREE.Euler().setFromQuaternion(q);
    return {
      name: `pentagon_patch_${idx}`,
      translation: [v.x * 0.115, 0.12 + v.y * 0.115, v.z * 0.115],
      rotationEuler: [e.x, e.y, e.z],
      geometry: patchGeo,
      material: { role: "fabric", tintHex: 0x0f172a },
    };
  });

  return {
    assetId: "soccer-ball",
    rootNodes: [
      {
        name: "ball_leather_sphere",
        translation: [0, 0.12, 0],
        geometry: coreGeo,
        material: { role: "paper", tintHex: 0xf8fafc },
        castShadow: true,
      },
      ...patches,
    ],
  };
}

export function buildTrophyCupSpec(): FoundryAssetSpec {
  // Dimensions: [0.24, 0.38, 0.20]
  const plinthGeo = new RoundedBoxGeometry(0.15, 0.08, 0.15, 2, 0.01);
  const plaqueGeo = new RoundedBoxGeometry(0.1, 0.036, 0.008, 1, 0.002);
  const cupProfile = [
    new THREE.Vector2(0, 0.08),
    new THREE.Vector2(0.056, 0.08),
    new THREE.Vector2(0.026, 0.11),
    new THREE.Vector2(0.022, 0.175),
    new THREE.Vector2(0.068, 0.225),
    new THREE.Vector2(0.088, 0.35),
    new THREE.Vector2(0.095, 0.375),
    new THREE.Vector2(0.082, 0.375),
    new THREE.Vector2(0.064, 0.245),
    new THREE.Vector2(0, 0.21),
  ];
  const cupGeo = new THREE.LatheGeometry(cupProfile, 22);
  const earGeo = new THREE.TorusGeometry(0.048, 0.01, 8, 16, Math.PI * 1.15);

  return {
    assetId: "trophy-cup",
    rootNodes: [
      {
        name: "walnut_plinth",
        translation: [0, 0.04, 0],
        geometry: plinthGeo,
        material: { role: "wood", tintHex: 0x451a03 },
        castShadow: true,
      },
      {
        name: "engraved_plaque",
        translation: [0, 0.04, 0.076],
        geometry: plaqueGeo,
        material: { role: "metal", tintHex: 0xfbbf24 },
      },
      {
        name: "golden_chalice",
        geometry: cupGeo,
        material: { role: "metal", tintHex: 0xfbbf24 },
        castShadow: true,
      },
      {
        name: "handle_ear_left",
        translation: [-0.078, 0.295, 0],
        rotationEuler: [0, 0, Math.PI * 0.55],
        geometry: earGeo,
        material: { role: "metal", tintHex: 0xf59e0b },
      },
      {
        name: "handle_ear_right",
        translation: [0.078, 0.295, 0],
        rotationEuler: [0, 0, -Math.PI * 0.45],
        geometry: earGeo,
        material: { role: "metal", tintHex: 0xf59e0b },
      },
    ],
  };
}

export function buildPottedCactusSpec(): FoundryAssetSpec {
  // Dimensions: [0.28, 0.44, 0.28]
  const potGeo = new THREE.CylinderGeometry(0.115, 0.085, 0.16, 16);
  const rimGeo = new THREE.CylinderGeometry(0.125, 0.12, 0.028, 16);
  const soilGeo = new THREE.CylinderGeometry(0.108, 0.108, 0.02, 14);
  const trunkGeo = new THREE.CapsuleGeometry(0.048, 0.2, 8, 14);
  const armGeo = new THREE.CapsuleGeometry(0.032, 0.09, 6, 12);
  const bloomGeo = new THREE.SphereGeometry(0.024, 10, 8);

  return {
    assetId: "potted-cactus",
    rootNodes: [
      {
        name: "terracotta_pot",
        translation: [0, 0.08, 0],
        geometry: potGeo,
        material: { role: "stone", tintHex: 0xc2410c },
        castShadow: true,
      },
      {
        name: "pot_collar",
        translation: [0, 0.155, 0],
        geometry: rimGeo,
        material: { role: "stone", tintHex: 0xea580c },
      },
      {
        name: "desert_soil",
        translation: [0, 0.158, 0],
        geometry: soilGeo,
        material: { role: "wood", tintHex: 0x5c371e },
      },
      {
        name: "saguaro_trunk",
        translation: [0, 0.28, 0],
        geometry: trunkGeo,
        material: { role: "fabric", tintHex: 0x15803d },
        castShadow: true,
      },
      {
        name: "cactus_arm_left",
        translation: [-0.072, 0.29, 0],
        rotationEuler: [0, 0, 0.42],
        geometry: armGeo,
        material: { role: "fabric", tintHex: 0x16a34a },
      },
      {
        name: "cactus_arm_right",
        translation: [0.068, 0.25, 0],
        rotationEuler: [0, 0, -0.45],
        geometry: armGeo,
        material: { role: "fabric", tintHex: 0x16a34a },
      },
      {
        name: "crown_blossom",
        translation: [0, 0.425, 0],
        geometry: bloomGeo,
        material: { role: "emissive", tintHex: 0xf43f5e, emissiveIntensity: 0.7 },
      },
    ],
  };
}

export function buildWoodenCrateSpec(): FoundryAssetSpec {
  // Dimensions: [0.58, 0.58, 0.58]
  const coreGeo = new RoundedBoxGeometry(0.52, 0.52, 0.52, 2, 0.01);
  const frameBarGeo = new RoundedBoxGeometry(0.58, 0.055, 0.055, 1, 0.006);
  const braceGeo = new RoundedBoxGeometry(0.66, 0.048, 0.028, 1, 0.005);

  return {
    assetId: "wooden-crate",
    rootNodes: [
      {
        name: "slatted_crate_core",
        translation: [0, 0.29, 0],
        geometry: coreGeo,
        material: { role: "wood", tintHex: 0x8b5a2b },
        castShadow: true,
        receiveShadow: true,
      },
      ...[0.03, 0.55].flatMap((by, yi) =>
        [-0.26, 0.26].map((bz, zi) => ({
          name: `horizontal_rail_${yi}_${zi}`,
          translation: [0, by, bz] as [number, number, number],
          geometry: frameBarGeo,
          material: { role: "wood" as const, tintHex: 0x6b4423 },
          castShadow: true,
        })),
      ),
      {
        name: "front_diagonal_brace",
        translation: [0, 0.29, 0.27],
        rotationEuler: [0, 0, Math.PI * 0.25],
        geometry: braceGeo,
        material: { role: "wood", tintHex: 0x5c371e },
      },
      {
        name: "back_diagonal_brace",
        translation: [0, 0.29, -0.27],
        rotationEuler: [0, 0, -Math.PI * 0.25],
        geometry: braceGeo,
        material: { role: "wood", tintHex: 0x5c371e },
      },
    ],
  };
}

export function buildTrafficConeSpec(): FoundryAssetSpec {
  // Dimensions: [0.38, 0.68, 0.38]
  const baseGeo = new RoundedBoxGeometry(0.38, 0.038, 0.38, 2, 0.008);
  const coneGeo = new THREE.CylinderGeometry(0.038, 0.135, 0.64, 18);
  const bandTopGeo = new THREE.CylinderGeometry(0.06, 0.078, 0.1, 18);
  const bandLowGeo = new THREE.CylinderGeometry(0.092, 0.11, 0.1, 18);

  return {
    assetId: "traffic-cone",
    rootNodes: [
      {
        name: "rubber_square_base",
        translation: [0, 0.019, 0],
        geometry: baseGeo,
        material: { role: "stone", tintHex: 0x1e293b },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "safety_orange_cone",
        translation: [0, 0.355, 0],
        geometry: coneGeo,
        material: { role: "fabric", tintHex: 0xf97316 },
        castShadow: true,
      },
      {
        name: "reflective_collar_upper",
        translation: [0, 0.49, 0],
        geometry: bandTopGeo,
        material: { role: "paper", tintHex: 0xf8fafc },
      },
      {
        name: "reflective_collar_lower",
        translation: [0, 0.29, 0],
        geometry: bandLowGeo,
        material: { role: "paper", tintHex: 0xf8fafc },
      },
    ],
  };
}

export function buildCampingTentSpec(): FoundryAssetSpec {
  // Dimensions: [1.86, 1.32, 2.10]
  const tentShape = new THREE.Shape();
  tentShape.moveTo(-0.92, 0);
  tentShape.lineTo(0, 1.28);
  tentShape.lineTo(0.92, 0);
  tentShape.closePath();

  const canopyGeo = new THREE.ExtrudeGeometry(tentShape, {
    depth: 2.04,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  canopyGeo.translate(0, 0, -1.02);
  canopyGeo.computeVertexNormals();

  const doorShape = new THREE.Shape();
  doorShape.moveTo(-0.44, 0.04);
  doorShape.lineTo(0, 0.88);
  doorShape.lineTo(0.44, 0.04);
  doorShape.closePath();
  const doorGeo = new THREE.ExtrudeGeometry(doorShape, { depth: 0.03, bevelEnabled: false });
  doorGeo.translate(0, 0, -0.015);

  const ridgePoleGeo = new THREE.CylinderGeometry(0.022, 0.022, 2.18, 10);
  ridgePoleGeo.rotateX(Math.PI * 0.5);

  return {
    assetId: "camping-tent",
    rootNodes: [
      {
        name: "canvas_a_frame_canopy",
        geometry: canopyGeo,
        material: { role: "fabric", tintHex: 0xd97706 },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "timber_ridge_pole",
        translation: [0, 1.29, 0],
        geometry: ridgePoleGeo,
        material: { role: "wood", tintHex: 0x5c371e },
      },
      {
        name: "tent_entry_vestibule",
        translation: [0, 0, 1.035],
        geometry: doorGeo,
        material: { role: "fabric", tintHex: 0x1e293b },
      },
    ],
  };
}

export function buildWoodenRowboatSpec(): FoundryAssetSpec {
  // Dimensions: [1.06, 0.52, 2.36], seat at y = 0.32m
  const hullGeo = new RoundedBoxGeometry(0.98, 0.36, 1.85, 2, 0.14);
  const bowGeo = new THREE.ConeGeometry(0.48, 0.56, 12);
  bowGeo.rotateX(Math.PI * 0.5);
  bowGeo.scale(1, 0.65, 1);
  const benchGeo = new RoundedBoxGeometry(0.88, 0.045, 0.24, 1, 0.008);
  const oarGeo = new THREE.CylinderGeometry(0.016, 0.018, 1.48, 8);
  oarGeo.rotateX(Math.PI * 0.5);

  return {
    assetId: "wooden-rowboat",
    rootNodes: [
      {
        name: "skiff_mid_hull",
        translation: [0, 0.19, -0.1],
        geometry: hullGeo,
        material: { role: "wood", tintHex: 0x7c4d2b },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "pointed_bow_prow",
        translation: [0, 0.23, 0.96],
        geometry: bowGeo,
        material: { role: "wood", tintHex: 0x6b4423 },
        castShadow: true,
      },
      {
        name: "rower_thwart_bench",
        translation: [0, 0.31, 0],
        geometry: benchGeo,
        material: { role: "wood", tintHex: 0x9c673b },
      },
      {
        name: "stowed_oar_left",
        translation: [-0.42, 0.39, -0.05],
        rotationEuler: [0, 0.08, 0],
        geometry: oarGeo,
        material: { role: "wood", tintHex: 0xd97706 },
      },
      {
        name: "stowed_oar_right",
        translation: [0.42, 0.39, -0.05],
        rotationEuler: [0, -0.08, 0],
        geometry: oarGeo,
        material: { role: "wood", tintHex: 0xd97706 },
      },
    ],
  };
}

export function buildClassroomDeskSpec(): FoundryAssetSpec {
  // Dimensions: [0.76, 0.74, 0.56], top_surface at y = 0.74m
  const topGeo = new RoundedBoxGeometry(0.76, 0.036, 0.56, 2, 0.008);
  const trayGeo = new RoundedBoxGeometry(0.66, 0.11, 0.44, 1, 0.006);
  const legGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.72, 10);

  const legs: FoundryNodeSpec[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      legs.push({
        name: `desk_tube_leg_${sx < 0 ? "l" : "r"}_${sz < 0 ? "b" : "f"}`,
        translation: [sx * 0.32, 0.36, sz * 0.22],
        geometry: legGeo,
        material: { role: "metal", tintHex: 0x334155 },
        castShadow: true,
      });
    }
  }

  return {
    assetId: "classroom-desk",
    rootNodes: [
      ...legs,
      {
        name: "book_cubby_tray",
        translation: [0, 0.64, -0.02],
        geometry: trayGeo,
        material: { role: "metal", tintHex: 0x475569 },
      },
      {
        name: "laminate_desktop",
        translation: [0, 0.722, 0],
        geometry: topGeo,
        material: { role: "wood", tintHex: 0x9c673b },
        castShadow: true,
        receiveShadow: true,
      },
    ],
  };
}

export function buildEspressoMachineSpec(): FoundryAssetSpec {
  // Dimensions: [0.34, 0.40, 0.36]
  const baseGeo = new RoundedBoxGeometry(0.34, 0.045, 0.36, 2, 0.008);
  const towerGeo = new RoundedBoxGeometry(0.32, 0.35, 0.22, 2, 0.016);
  const headGeo = new RoundedBoxGeometry(0.33, 0.09, 0.33, 2, 0.014);
  const groupGeo = new THREE.CylinderGeometry(0.042, 0.038, 0.055, 14);
  const handleGeo = new RoundedBoxGeometry(0.022, 0.022, 0.13, 1, 0.006);
  const gaugeGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.012, 14);
  gaugeGeo.rotateX(Math.PI * 0.5);

  return {
    assetId: "espresso-machine",
    rootNodes: [
      {
        name: "drip_tray_base",
        translation: [0, 0.022, 0],
        geometry: baseGeo,
        material: { role: "metal", tintHex: 0x334155 },
        castShadow: true,
      },
      {
        name: "boiler_housing",
        translation: [0, 0.2, -0.06],
        geometry: towerGeo,
        material: { role: "metal", tintHex: 0xdc2626 },
        castShadow: true,
      },
      {
        name: "cup_warmer_crown",
        translation: [0, 0.355, -0.01],
        geometry: headGeo,
        material: { role: "metal", tintHex: 0xcbd5e1 },
        castShadow: true,
      },
      {
        name: "brew_group_head",
        translation: [0, 0.28, 0.08],
        geometry: groupGeo,
        material: { role: "metal", tintHex: 0x94a3b8 },
      },
      {
        name: "portafilter_handle",
        translation: [0, 0.26, 0.15],
        rotationEuler: [0.1, 0, 0],
        geometry: handleGeo,
        material: { role: "wood", tintHex: 0x451a03 },
      },
      {
        name: "pressure_gauge",
        translation: [0, 0.355, 0.158],
        geometry: gaugeGeo,
        material: { role: "paper", tintHex: 0xf8fafc },
      },
    ],
  };
}

export function buildFramedPictureSpec(): FoundryAssetSpec {
  // Dimensions: [0.56, 0.44, 0.06]
  const frameGeo = new RoundedBoxGeometry(0.56, 0.44, 0.042, 2, 0.008);
  const matGeo = new RoundedBoxGeometry(0.47, 0.35, 0.046, 1, 0.004);
  const artGeo = new RoundedBoxGeometry(0.36, 0.24, 0.05, 1, 0.002);

  return {
    assetId: "framed-picture",
    rootNodes: [
      {
        name: "oak_outer_frame",
        translation: [0, 0.22, 0],
        geometry: frameGeo,
        material: { role: "wood", tintHex: 0x5c371e },
        castShadow: true,
      },
      {
        name: "ivory_mat_board",
        translation: [0, 0.22, 0.002],
        geometry: matGeo,
        material: { role: "paper", tintHex: 0xf8fafc },
      },
      {
        name: "framed_landscape_print",
        translation: [0, 0.22, 0.004],
        geometry: artGeo,
        material: { role: "paper", tintHex: 0x38bdf8 },
      },
    ],
  };
}

export function buildShoppingCartSpec(): FoundryAssetSpec {
  // Dimensions: [0.58, 0.96, 0.88]
  const deckGeo = new RoundedBoxGeometry(0.5, 0.032, 0.78, 1, 0.006);
  const basketGeo = new RoundedBoxGeometry(0.54, 0.38, 0.72, 2, 0.016);
  const postGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.82, 8);
  const handleGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.56, 10);
  handleGeo.rotateZ(Math.PI * 0.5);
  const wheelGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.028, 12);
  wheelGeo.rotateZ(Math.PI * 0.5);

  const wheels: FoundryNodeSpec[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      wheels.push({
        name: `caster_wheel_${sx < 0 ? "l" : "r"}_${sz < 0 ? "b" : "f"}`,
        translation: [sx * 0.23, 0.055, sz * 0.34],
        geometry: wheelGeo,
        material: { role: "stone", tintHex: 0x1e293b },
      });
    }
  }

  return {
    assetId: "shopping-cart",
    rootNodes: [
      ...wheels,
      {
        name: "lower_chassis_rack",
        translation: [0, 0.14, 0],
        geometry: deckGeo,
        material: { role: "metal", tintHex: 0x64748b },
      },
      {
        name: "wire_basket_cage",
        translation: [0, 0.62, 0.05],
        geometry: basketGeo,
        material: { role: "glass", tintHex: 0x94a3b8, opacity: 0.72 },
        castShadow: true,
      },
      {
        name: "upright_post_l",
        translation: [-0.25, 0.52, -0.36],
        rotationEuler: [-0.08, 0, 0],
        geometry: postGeo,
        material: { role: "metal", tintHex: 0x64748b },
      },
      {
        name: "upright_post_r",
        translation: [0.25, 0.52, -0.36],
        rotationEuler: [-0.08, 0, 0],
        geometry: postGeo,
        material: { role: "metal", tintHex: 0x64748b },
      },
      {
        name: "push_handle_grip",
        translation: [0, 0.93, -0.4],
        geometry: handleGeo,
        material: { role: "emissive", tintHex: 0xdc2626, emissiveIntensity: 0.4 },
      },
    ],
  };
}

export function buildParcelBoxSpec(): FoundryAssetSpec {
  // Dimensions: [0.38, 0.32, 0.34], articulated `flap_open`
  const boxGeo = new RoundedBoxGeometry(0.38, 0.3, 0.34, 2, 0.008);
  const flapGeo = new RoundedBoxGeometry(0.188, 0.014, 0.336, 1, 0.003);
  const labelGeo = new RoundedBoxGeometry(0.14, 0.09, 0.006, 1, 0.002);

  return {
    assetId: "parcel-box",
    rootNodes: [
      {
        name: "kraft_carton_body",
        translation: [0, 0.15, 0],
        geometry: boxGeo,
        material: { role: "paper", tintHex: 0xc89d6c },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "shipping_barcode_label",
        translation: [0.06, 0.17, 0.172],
        geometry: labelGeo,
        material: { role: "paper", tintHex: 0xf8fafc },
      },
      {
        name: "flap_hinge_left",
        translation: [-0.19, 0.302, 0],
        joint: {
          id: "flap_open",
          type: "revolute",
          axis: [0, 0, 1],
          min: 0,
          max: 2.1,
          initial: 0,
        },
        children: [
          {
            name: "left_cardboard_flap",
            translation: [0.094, 0.007, 0],
            geometry: flapGeo,
            material: { role: "paper", tintHex: 0xb88b58 },
            castShadow: true,
          },
        ],
      },
      {
        name: "right_cardboard_flap",
        translation: [0.095, 0.309, 0],
        geometry: flapGeo,
        material: { role: "paper", tintHex: 0xb88b58 },
      },
    ],
  };
}

export function buildSteelToolboxSpec(): FoundryAssetSpec {
  // Dimensions: [0.46, 0.24, 0.22], articulated `lid_open`
  const trayGeo = new RoundedBoxGeometry(0.46, 0.16, 0.22, 2, 0.01);
  const lidGeo = new RoundedBoxGeometry(0.46, 0.065, 0.22, 2, 0.01);
  const latchGeo = new RoundedBoxGeometry(0.042, 0.052, 0.016, 1, 0.003);
  const handleGeo = new THREE.TorusGeometry(0.068, 0.011, 8, 14, Math.PI);

  return {
    assetId: "steel-toolbox",
    rootNodes: [
      {
        name: "toolbox_lower_chest",
        translation: [0, 0.08, 0],
        geometry: trayGeo,
        material: { role: "metal", tintHex: 0xdc2626 },
        castShadow: true,
      },
      {
        name: "front_chrome_latch",
        translation: [0, 0.15, 0.112],
        geometry: latchGeo,
        material: { role: "metal", tintHex: 0xe2e8f0 },
      },
      {
        name: "toolbox_lid_hinge",
        translation: [0, 0.16, -0.108],
        joint: {
          id: "lid_open",
          type: "revolute",
          axis: [1, 0, 0],
          min: -1.8,
          max: 0,
          initial: 0,
        },
        children: [
          {
            name: "toolbox_top_lid",
            translation: [0, 0.032, 0.108],
            geometry: lidGeo,
            material: { role: "metal", tintHex: 0xb91c1c },
            castShadow: true,
          },
          {
            name: "top_steel_handle",
            translation: [0, 0.064, 0.108],
            geometry: handleGeo,
            material: { role: "metal", tintHex: 0x94a3b8 },
          },
        ],
      },
    ],
  };
}

export function buildWateringCanSpec(): FoundryAssetSpec {
  // Dimensions: [0.38, 0.30, 0.20]
  const canGeo = new THREE.CylinderGeometry(0.088, 0.098, 0.22, 16);
  const spoutGeo = new THREE.CylinderGeometry(0.014, 0.024, 0.22, 10);
  spoutGeo.rotateZ(-0.78);
  const roseGeo = new THREE.ConeGeometry(0.038, 0.042, 12);
  roseGeo.rotateZ(Math.PI * 0.5 - 0.78);
  const handleGeo = new THREE.TorusGeometry(0.082, 0.012, 8, 16, Math.PI * 1.25);

  return {
    assetId: "watering-can",
    rootNodes: [
      {
        name: "reservoir_drum",
        translation: [-0.04, 0.11, 0],
        geometry: canGeo,
        material: { role: "metal", tintHex: 0x16a34a },
        castShadow: true,
      },
      {
        name: "pouring_spout",
        translation: [0.1, 0.15, 0],
        geometry: spoutGeo,
        material: { role: "metal", tintHex: 0x15803d },
        castShadow: true,
      },
      {
        name: "brass_sprinkler_rose",
        translation: [0.185, 0.235, 0],
        geometry: roseGeo,
        material: { role: "metal", tintHex: 0xd97706 },
      },
      {
        name: "arch_bail_handle",
        translation: [-0.06, 0.21, 0],
        rotationEuler: [0, 0, 0.35],
        geometry: handleGeo,
        material: { role: "metal", tintHex: 0x15803d },
      },
    ],
  };
}

export function buildLuggageSuitcaseSpec(): FoundryAssetSpec {
  // Dimensions: [0.44, 0.68, 0.26], articulated `handle_extend`
  const shellGeo = new RoundedBoxGeometry(0.42, 0.56, 0.24, 2, 0.036);
  const wheelGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.024, 10);
  wheelGeo.rotateZ(Math.PI * 0.5);
  const railGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.26, 8);
  const gripGeo = new RoundedBoxGeometry(0.18, 0.026, 0.03, 1, 0.008);

  const wheels: FoundryNodeSpec[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      wheels.push({
        name: `spinner_wheel_${sx < 0 ? "l" : "r"}_${sz < 0 ? "b" : "f"}`,
        translation: [sx * 0.15, 0.032, sz * 0.08],
        geometry: wheelGeo,
        material: { role: "stone", tintHex: 0x0f172a },
      });
    }
  }

  return {
    assetId: "luggage-suitcase",
    rootNodes: [
      ...wheels,
      {
        name: "polycarbonate_shell",
        translation: [0, 0.34, 0],
        geometry: shellGeo,
        material: { role: "metal", tintHex: 0x0284c7 },
        castShadow: true,
      },
      {
        name: "telescoping_handle_joint",
        translation: [0, 0.62, -0.06],
        joint: {
          id: "handle_extend",
          type: "prismatic",
          axis: [0, 1, 0],
          min: 0,
          max: 0.24,
          initial: 0.04,
        },
        children: [
          {
            name: "rail_left",
            translation: [-0.075, -0.07, 0],
            geometry: railGeo,
            material: { role: "metal", tintHex: 0x94a3b8 },
          },
          {
            name: "rail_right",
            translation: [0.075, -0.07, 0],
            geometry: railGeo,
            material: { role: "metal", tintHex: 0x94a3b8 },
          },
          {
            name: "ergo_pull_grip",
            translation: [0, 0.06, 0],
            geometry: gripGeo,
            material: { role: "fabric", tintHex: 0x1e293b },
          },
        ],
      },
    ],
  };
}

export function buildParkBenchLampSpec(): FoundryAssetSpec {
  // Dimensions: [1.68, 2.45, 0.68], seat at y = 0.45m
  const legGeo = new RoundedBoxGeometry(0.06, 0.45, 0.56, 1, 0.01);
  const slatGeo = new RoundedBoxGeometry(1.36, 0.036, 0.12, 1, 0.006);
  const backPostGeo = new RoundedBoxGeometry(0.05, 0.44, 0.05, 1, 0.008);
  const lampBaseGeo = new THREE.CylinderGeometry(0.09, 0.12, 0.24, 12);
  const lampPoleGeo = new THREE.CylinderGeometry(0.032, 0.044, 1.96, 12);
  const globeGeo = new THREE.SphereGeometry(0.14, 14, 12);

  return {
    assetId: "park-bench-lamp",
    rootNodes: [
      {
        name: "bench_frame_l",
        translation: [-0.58, 0.225, 0.05],
        geometry: legGeo,
        material: { role: "metal", tintHex: 0x1e293b },
        castShadow: true,
      },
      {
        name: "bench_frame_r",
        translation: [0.42, 0.225, 0.05],
        geometry: legGeo,
        material: { role: "metal", tintHex: 0x1e293b },
        castShadow: true,
      },
      ...[-0.14, 0.02, 0.18].map((sz, idx) => ({
        name: `seat_slat_${idx}`,
        translation: [-0.08, 0.45, sz + 0.04] as [number, number, number],
        geometry: slatGeo,
        material: { role: "wood" as const, tintHex: 0x8b5a2b },
        castShadow: true,
        receiveShadow: true,
      })),
      {
        name: "backrest_post_l",
        translation: [-0.58, 0.64, -0.2],
        rotationEuler: [-0.14, 0, 0],
        geometry: backPostGeo,
        material: { role: "metal", tintHex: 0x1e293b },
      },
      {
        name: "backrest_post_r",
        translation: [0.42, 0.64, -0.2],
        rotationEuler: [-0.14, 0, 0],
        geometry: backPostGeo,
        material: { role: "metal", tintHex: 0x1e293b },
      },
      ...[0.58, 0.74].map((by, idx) => ({
        name: `back_slat_${idx}`,
        translation: [-0.08, by, -0.21 - idx * 0.02] as [number, number, number],
        rotationEuler: [-0.14, 0, 0] as [number, number, number],
        geometry: slatGeo,
        material: { role: "wood" as const, tintHex: 0x7c4d2b },
        castShadow: true,
      })),
      {
        name: "lantern_plinth",
        translation: [0.72, 0.12, -0.12],
        geometry: lampBaseGeo,
        material: { role: "metal", tintHex: 0x1e293b },
        castShadow: true,
      },
      {
        name: "lantern_column",
        translation: [0.72, 1.2, -0.12],
        geometry: lampPoleGeo,
        material: { role: "metal", tintHex: 0x334155 },
        castShadow: true,
      },
      {
        name: "warm_lantern_globe",
        translation: [0.72, 2.31, -0.12],
        geometry: globeGeo,
        material: { role: "emissive", tintHex: 0xfbbf24, emissiveIntensity: 2.0 },
      },
    ],
  };
}

export const EVERYDAY_BANK_EXPANSION_FOUNDRY_BUILDERS: ReadonlyArray<() => FoundryAssetSpec> = [
  buildLivingSofaSpec,
  buildDiningPlateSpec,
  buildKitchenStoveSpec,
  buildTravelBackpackSpec,
  buildDesktopMonitorSpec,
  buildTallBookshelfSpec,
  buildStandingMicSpec,
  buildArtEaselSpec,
  buildFirstAidKitSpec,
  buildSoccerBallSpec,
  buildTrophyCupSpec,
  buildPottedCactusSpec,
  buildWoodenCrateSpec,
  buildTrafficConeSpec,
  buildCampingTentSpec,
  buildWoodenRowboatSpec,
  buildClassroomDeskSpec,
  buildEspressoMachineSpec,
  buildFramedPictureSpec,
  buildShoppingCartSpec,
  buildParcelBoxSpec,
  buildSteelToolboxSpec,
  buildWateringCanSpec,
  buildLuggageSuitcaseSpec,
  buildParkBenchLampSpec,
];

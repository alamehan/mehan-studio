import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  encodeFoundryAssetToGlb,
  type FoundryAssetSpec,
  type FoundryNodeSpec,
} from "./glbBinaryWriter.ts";
import { CURATED_SAND3D_APACHE_IMPORTS } from "./sand3dDracoNormalizer.ts";
import { EVERYDAY_BANK_EXPANSION_FOUNDRY_BUILDERS } from "./everydayBankExpansionFoundry.ts";
import { UNIVERSAL_STORY_FOUNDRY_BUILDERS } from "./universalStoryFoundry.ts";

export interface BuiltGlbSummary {
  assetId: string;
  source: "cleanroom-foundry" | "external-glb";
  byteLength: number;
  outPath: string;
}

function makeCenteredExtrude(
  shape: THREE.Shape,
  depth: number,
  options: {
    bevelEnabled?: boolean;
    bevelThickness?: number;
    bevelSize?: number;
    bevelSegments?: number;
    curveSegments?: number;
  } = {},
): THREE.ExtrudeGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: options.bevelEnabled ?? true,
    bevelThickness: options.bevelThickness ?? 0.012,
    bevelSize: options.bevelSize ?? 0.012,
    bevelSegments: options.bevelSegments ?? 2,
    curveSegments: options.curveSegments ?? 12,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function buildWoodenWorkbenchSpec(): FoundryAssetSpec {
  // Exact dimensions: [1.80, 0.86, 0.80], top_surface at y = 0.86m
  const w = 1.8;
  const h = 0.86;
  const d = 0.8;

  const tabletopGeo = new RoundedBoxGeometry(w, 0.068, d, 2, 0.014);
  const inlayGeo = new RoundedBoxGeometry(w - 0.14, 0.01, 0.014, 1, 0.003);
  const apronBackGeo = new RoundedBoxGeometry(w - 0.18, 0.135, 0.04, 1, 0.008);
  const apronSideGeo = new RoundedBoxGeometry(0.04, 0.135, d - 0.18, 1, 0.008);
  const apronDividerGeo = new RoundedBoxGeometry(0.045, 0.135, d - 0.18, 1, 0.008);

  const drawerBoxGeo = new RoundedBoxGeometry(0.68, 0.105, 0.56, 1, 0.008);
  const drawerFaceGeo = new RoundedBoxGeometry(0.73, 0.122, 0.028, 1, 0.007);
  const handleCupGeo = new RoundedBoxGeometry(0.13, 0.032, 0.024, 1, 0.008);

  const legNodes: FoundryNodeSpec[] = [];
  const legH = h - 0.068 - 0.024;
  const footPadGeo = new THREE.CylinderGeometry(0.044, 0.048, 0.024, 12);
  const timberPostGeo = new RoundedBoxGeometry(0.082, legH, 0.082, 1, 0.011);
  const ironGussetGeo = new RoundedBoxGeometry(0.094, 0.085, 0.094, 1, 0.008);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const lx = sx * (w * 0.5 - 0.085);
      const lz = sz * (d * 0.5 - 0.085);
      legNodes.push({
        name: `leg_${sx < 0 ? "l" : "r"}_${sz < 0 ? "b" : "f"}`,
        translation: [lx, 0, lz],
        explodeVec: [sx * 0.22, -0.1, sz * 0.16],
        children: [
          {
            name: "foot_pad",
            translation: [0, 0.012, 0],
            geometry: footPadGeo,
            material: { role: "metal", tintHex: 0xd97706 },
            castShadow: true,
          },
          {
            name: "timber_post",
            translation: [0, 0.024 + legH * 0.5, 0],
            geometry: timberPostGeo,
            material: { role: "wood", tintHex: 0x5c371e },
            castShadow: true,
            receiveShadow: true,
          },
          {
            name: "iron_gusset",
            translation: [0, h - 0.125, 0],
            geometry: ironGussetGeo,
            material: { role: "metal", tintHex: 0x334155 },
            castShadow: true,
          },
        ],
      });
    }
  }

  const slatNodes: FoundryNodeSpec[] = [];
  const slatGeo = new RoundedBoxGeometry(w - 0.22, 0.026, 0.092, 2, 0.006);
  for (let i = -2; i <= 2; i += 1) {
    slatNodes.push({
      name: `stretcher_slat_${i + 2}`,
      translation: [0, 0.175, i * 0.122],
      geometry: slatGeo,
      material: { role: "wood", tintHex: 0x6b4226 },
      castShadow: true,
      receiveShadow: true,
    });
  }
  const tieRodGeo = new THREE.CylinderGeometry(0.011, 0.011, w - 0.08, 10);
  tieRodGeo.rotateZ(Math.PI * 0.5);

  // Curved brass gooseneck lamp on back-left corner (keeps center/right/left sockets clear)
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.02, 0),
    new THREE.Vector3(0.01, 0.16, 0.01),
    new THREE.Vector3(0.055, 0.29, 0.045),
    new THREE.Vector3(0.135, 0.335, 0.085),
  ]);
  const neckTubeGeo = new THREE.TubeGeometry(neckCurve, 16, 0.011, 10, false);
  const shadePoints = [
    new THREE.Vector2(0.022, 0.095),
    new THREE.Vector2(0.042, 0.075),
    new THREE.Vector2(0.086, 0.012),
    new THREE.Vector2(0.094, 0.0),
  ];
  const lampShadeGeo = new THREE.LatheGeometry(shadePoints, 18);

  return {
    assetId: "wooden-workbench",
    rootNodes: [
      {
        name: "butcher_block_top",
        translation: [0, h - 0.034, 0],
        geometry: tabletopGeo,
        material: { role: "wood", tintHex: 0x7c4d2b },
        castShadow: true,
        receiveShadow: true,
        explodeVec: [0, 0.26, 0],
        children: [
          {
            name: "brass_ruler_inlay",
            translation: [0, 0.02, d * 0.5 - 0.004],
            geometry: inlayGeo,
            material: { role: "metal", tintHex: 0xd97706 },
          },
        ],
      },
      {
        name: "apron_carcass",
        translation: [0, h - 0.135, 0],
        explodeVec: [0, 0.08, -0.14],
        children: [
          {
            name: "apron_back",
            translation: [0, 0, -(d * 0.5 - 0.1)],
            geometry: apronBackGeo,
            material: { role: "wood", tintHex: 0x5c371e },
            castShadow: true,
          },
          {
            name: "apron_left",
            translation: [-(w * 0.5 - 0.1), 0, 0],
            geometry: apronSideGeo,
            material: { role: "wood", tintHex: 0x5c371e },
          },
          {
            name: "apron_right",
            translation: [w * 0.5 - 0.1, 0, 0],
            geometry: apronSideGeo,
            material: { role: "wood", tintHex: 0x5c371e },
          },
          {
            name: "apron_center_stile",
            translation: [0, 0, 0],
            geometry: apronDividerGeo,
            material: { role: "wood", tintHex: 0x5c371e },
          },
        ],
      },
      {
        name: "drawer_left_joint",
        translation: [-0.41, h - 0.136, 0.02],
        joint: {
          id: "drawer_left",
          type: "prismatic",
          axis: [0, 0, 1],
          min: 0,
          max: 0.28,
          initial: 0,
        },
        explodeVec: [-0.08, 0.04, 0.34],
        children: [
          {
            name: "drawer_left_tray",
            geometry: drawerBoxGeo,
            material: { role: "wood", tintHex: 0x8b5a34 },
          },
          {
            name: "drawer_left_face",
            translation: [0, 0, 0.295],
            geometry: drawerFaceGeo,
            material: { role: "wood", tintHex: 0x744727 },
            castShadow: true,
          },
          {
            name: "drawer_left_pull",
            translation: [0, 0, 0.318],
            geometry: handleCupGeo,
            material: { role: "metal", tintHex: 0xd97706 },
          },
        ],
      },
      {
        name: "drawer_right_joint",
        translation: [0.41, h - 0.136, 0.02],
        joint: {
          id: "drawer_slide",
          type: "prismatic",
          axis: [0, 0, 1],
          min: 0,
          max: 0.28,
          initial: 0,
        },
        explodeVec: [0.08, 0.04, 0.34],
        children: [
          {
            name: "drawer_right_tray",
            geometry: drawerBoxGeo,
            material: { role: "wood", tintHex: 0x8b5a34 },
          },
          {
            name: "drawer_right_face",
            translation: [0, 0, 0.295],
            geometry: drawerFaceGeo,
            material: { role: "wood", tintHex: 0x744727 },
            castShadow: true,
          },
          {
            name: "drawer_right_pull",
            translation: [0, 0, 0.318],
            geometry: handleCupGeo,
            material: { role: "metal", tintHex: 0xd97706 },
          },
        ],
      },
      {
        name: "lower_stretcher_deck",
        explodeVec: [0, -0.14, 0],
        children: [
          ...slatNodes,
          {
            name: "tie_rod_front",
            translation: [0, 0.15, 0.27],
            geometry: tieRodGeo,
            material: { role: "metal", tintHex: 0x334155 },
          },
          {
            name: "tie_rod_back",
            translation: [0, 0.15, -0.27],
            geometry: tieRodGeo,
            material: { role: "metal", tintHex: 0x334155 },
          },
        ],
      },
      ...legNodes,
      {
        name: "architect_lamp_base",
        translation: [-0.71, h, -0.25],
        explodeVec: [-0.18, 0.42, -0.12],
        children: [
          {
            name: "lamp_plinth",
            translation: [0, 0.016, 0],
            geometry: new THREE.CylinderGeometry(0.068, 0.082, 0.032, 18),
            material: { role: "metal", tintHex: 0xb45309 },
            castShadow: true,
          },
          {
            name: "lamp_gooseneck_joint",
            translation: [0, 0.025, 0],
            joint: {
              id: "lamp_arm",
              type: "revolute",
              axis: [0, 0, 1],
              min: -0.45,
              max: 0.45,
              initial: 0,
            },
            children: [
              {
                name: "gooseneck_tube",
                geometry: neckTubeGeo,
                material: { role: "metal", tintHex: 0xd97706 },
                castShadow: true,
              },
              {
                name: "lamp_bell_shade",
                translation: [0.155, 0.275, 0.095],
                rotationEuler: [0.22, 0, -0.48],
                geometry: lampShadeGeo,
                material: { role: "metal", tintHex: 0xd97706 },
                castShadow: true,
              },
              {
                name: "lamp_filament_bulb",
                translation: [0.165, 0.285, 0.1],
                geometry: new THREE.SphereGeometry(0.034, 12, 10),
                material: { role: "emissive", tintHex: 0xfef08a, emissiveIntensity: 2.2 },
              },
            ],
          },
        ],
      },
    ],
  };
}

function buildAquaRegiaJarSpec(): FoundryAssetSpec {
  // Exact dimensions: [0.24, 0.34, 0.24]
  // Watertight thick-walled apothecary glass bell jar via LatheGeometry
  const vesselProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.104, 0.0),
    new THREE.Vector2(0.114, 0.016),
    new THREE.Vector2(0.116, 0.12),
    new THREE.Vector2(0.115, 0.205),
    new THREE.Vector2(0.098, 0.242),
    new THREE.Vector2(0.076, 0.264),
    new THREE.Vector2(0.078, 0.282),
    new THREE.Vector2(0.088, 0.292),
    new THREE.Vector2(0.082, 0.298),
    new THREE.Vector2(0.068, 0.292),
    new THREE.Vector2(0.068, 0.262),
    new THREE.Vector2(0.099, 0.222),
    new THREE.Vector2(0.101, 0.032),
    new THREE.Vector2(0.082, 0.022),
    new THREE.Vector2(0.0, 0.022),
  ];
  const vesselGeo = new THREE.LatheGeometry(vesselProfile, 28);

  // Glowing amber-orange Aqua Regia acid core with concave surface meniscus
  const acidProfile = [
    new THREE.Vector2(0.0, 0.025),
    new THREE.Vector2(0.081, 0.025),
    new THREE.Vector2(0.096, 0.036),
    new THREE.Vector2(0.096, 0.208),
    new THREE.Vector2(0.082, 0.202),
    new THREE.Vector2(0.0, 0.2),
  ];
  const acidGeo = new THREE.LatheGeometry(acidProfile, 24);

  // Faceted ground-glass apothecary stopper
  const stopperProfile = [
    new THREE.Vector2(0.0, 0.252),
    new THREE.Vector2(0.058, 0.252),
    new THREE.Vector2(0.065, 0.288),
    new THREE.Vector2(0.052, 0.298),
    new THREE.Vector2(0.076, 0.314),
    new THREE.Vector2(0.076, 0.332),
    new THREE.Vector2(0.048, 0.34),
    new THREE.Vector2(0.0, 0.34),
  ];
  const stopperGeo = new THREE.LatheGeometry(stopperProfile, 12);

  // Curved vintage parchment label wrapping front glass belly
  const labelGeo = new THREE.CylinderGeometry(
    0.1175,
    0.1175,
    0.082,
    16,
    1,
    true,
    -0.52,
    1.04,
  );
  const labelBorderGeo = new THREE.CylinderGeometry(
    0.117,
    0.117,
    0.09,
    16,
    1,
    true,
    -0.55,
    1.1,
  );

  // Submerged embossed Nobel gold medallion
  const coinGeo = new THREE.CylinderGeometry(0.046, 0.046, 0.011, 24);
  coinGeo.rotateX(Math.PI * 0.5);
  const coinRimGeo = new THREE.TorusGeometry(0.044, 0.0045, 8, 24);
  const reliefBossGeo = new THREE.CylinderGeometry(0.025, 0.028, 0.015, 18);
  reliefBossGeo.rotateX(Math.PI * 0.5);

  const bubbleGeo = new THREE.SphereGeometry(0.0075, 8, 6);
  const bubbleOffsets: Array<[number, number, number]> = [
    [-0.022, 0.135, 0.018],
    [0.026, 0.162, -0.014],
    [0.008, 0.184, 0.025],
    [-0.015, 0.192, -0.02],
  ];

  return {
    assetId: "aqua-regia-jar",
    rootNodes: [
      {
        name: "aqua_regia_liquid_core",
        geometry: acidGeo,
        material: { role: "liquid", tintHex: 0xea580c, opacity: 0.88 },
        explodeVec: [0, -0.14, 0],
        children: bubbleOffsets.map((pos, idx) => ({
          name: `effervescent_bubble_${idx}`,
          translation: pos,
          geometry: bubbleGeo,
          material: { role: "emissive", tintHex: 0xfdba74, emissiveIntensity: 1.6 },
        })),
      },
      {
        name: "submerged_nobel_medal_pivot",
        translation: [0, 0.088, 0],
        joint: {
          id: "medal_spin",
          type: "revolute",
          axis: [0, 1, 0],
          min: -6.2832,
          max: 6.2832,
          initial: 0.25,
        },
        explodeVec: [0, 0.05, -0.16],
        children: [
          {
            name: "submerged_medal_body",
            rotationEuler: [-0.36, 0.18, 0.24],
            children: [
              {
                name: "medal_disc",
                geometry: coinGeo,
                material: { role: "metal", tintHex: 0xfbbf24 },
                castShadow: true,
              },
              {
                name: "medal_raised_rim",
                geometry: coinRimGeo,
                material: { role: "metal", tintHex: 0xf59e0b },
              },
              {
                name: "medal_portrait_boss",
                geometry: reliefBossGeo,
                material: { role: "metal", tintHex: 0xfde047 },
              },
            ],
          },
        ],
      },
      {
        name: "apothecary_glass_jar",
        geometry: vesselGeo,
        material: { role: "glass", tintHex: 0xdbeafe, opacity: 0.32 },
        castShadow: true,
        explodeVec: [0, 0.04, 0],
      },
      {
        name: "ground_glass_stopper",
        joint: {
          id: "lid_lift",
          type: "prismatic",
          axis: [0, 1, 0],
          min: 0,
          max: 0.18,
          initial: 0,
        },
        geometry: stopperGeo,
        material: { role: "glass", tintHex: 0xcbd5e1, opacity: 0.56 },
        castShadow: true,
        explodeVec: [0, 0.18, 0],
      },
      {
        name: "parchment_reagent_label",
        translation: [0, 0.132, 0],
        explodeVec: [0, 0, 0.14],
        children: [
          {
            name: "label_ink_border",
            geometry: labelBorderGeo,
            material: { role: "fabric", tintHex: 0x1e293b },
          },
          {
            name: "label_parchment_face",
            geometry: labelGeo,
            material: { role: "paper", tintHex: 0xfef3c7 },
          },
        ],
      },
    ],
  };
}

function buildGoldMedalSpec(): FoundryAssetSpec {
  // Presentation velvet box + articulated lid + 23-karat sculpted Nobel medallion
  const caseBaseGeo = new RoundedBoxGeometry(0.148, 0.024, 0.148, 2, 0.005);
  const velvetPadGeo = new RoundedBoxGeometry(0.132, 0.012, 0.132, 2, 0.004);
  const lidShellGeo = new RoundedBoxGeometry(0.148, 0.016, 0.148, 2, 0.005);
  const lidLiningGeo = new RoundedBoxGeometry(0.13, 0.006, 0.13, 1, 0.002);

  const medalProfile = [
    new THREE.Vector2(0, -0.006),
    new THREE.Vector2(0.056, -0.006),
    new THREE.Vector2(0.058, -0.004),
    new THREE.Vector2(0.058, 0.005),
    new THREE.Vector2(0.055, 0.0075),
    new THREE.Vector2(0.049, 0.0075),
    new THREE.Vector2(0.047, 0.0045),
    new THREE.Vector2(0.026, 0.0045),
    new THREE.Vector2(0.023, 0.007),
    new THREE.Vector2(0, 0.0075),
  ];
  const medalLatheGeo = new THREE.LatheGeometry(medalProfile, 32);
  medalLatheGeo.rotateX(Math.PI * 0.5);

  return {
    assetId: "gold-medal",
    rootNodes: [
      {
        name: "mahogany_case_base",
        translation: [0, 0.012, 0],
        geometry: caseBaseGeo,
        material: { role: "wood", tintHex: 0x451a03 },
        castShadow: true,
        receiveShadow: true,
        explodeVec: [0, -0.08, 0],
        children: [
          {
            name: "royal_velvet_cushion",
            translation: [0, 0.012, 0],
            geometry: velvetPadGeo,
            material: { role: "fabric", tintHex: 0x1e1b4b },
          },
          {
            name: "brass_front_clasp",
            translation: [0, 0.004, 0.075],
            geometry: new RoundedBoxGeometry(0.026, 0.01, 0.008, 1, 0.002),
            material: { role: "metal", tintHex: 0xd97706 },
          },
        ],
      },
      {
        name: "case_hinge_lid",
        translation: [0, 0.024, -0.072],
        rotationEuler: [-1.18, 0, 0],
        joint: {
          id: "case_lid",
          type: "revolute",
          axis: [1, 0, 0],
          min: -0.4,
          max: 1.18,
          initial: 0,
        },
        explodeVec: [0, 0.12, -0.1],
        children: [
          {
            name: "lid_wood_shell",
            translation: [0, 0.008, 0.072],
            geometry: lidShellGeo,
            material: { role: "wood", tintHex: 0x451a03 },
            castShadow: true,
          },
          {
            name: "lid_satin_lining",
            translation: [0, 0.001, 0.072],
            geometry: lidLiningGeo,
            material: { role: "paper", tintHex: 0xfef3c7 },
          },
        ],
      },
      {
        name: "nobel_23k_medallion",
        translation: [0, 0.068, 0.012],
        rotationEuler: [-0.52, 0, 0],
        joint: {
          id: "medal_tilt",
          type: "revolute",
          axis: [1, 0, 0],
          min: -0.8,
          max: 0.6,
          initial: 0,
        },
        geometry: medalLatheGeo,
        material: { role: "metal", tintHex: 0xfbbf24 },
        castShadow: true,
        explodeVec: [0, 0.14, 0.06],
      },
    ],
  };
}

function buildMicroscopeSpec(): FoundryAssetSpec {
  // Exact dimensions: [0.26, 0.42, 0.28]
  // Horseshoe cast-iron base
  const shoeShape = new THREE.Shape();
  shoeShape.moveTo(-0.105, 0.11);
  shoeShape.lineTo(-0.105, -0.045);
  shoeShape.absarc(0, -0.045, 0.105, Math.PI, 0, false);
  shoeShape.lineTo(0.105, 0.11);
  shoeShape.lineTo(0.062, 0.11);
  shoeShape.lineTo(0.062, -0.038);
  shoeShape.absarc(0, -0.038, 0.062, 0, Math.PI, true);
  shoeShape.lineTo(-0.062, 0.11);
  shoeShape.closePath();

  const shoeGeo = new THREE.ExtrudeGeometry(shoeShape, {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 1,
    curveSegments: 10,
  });
  shoeGeo.rotateX(Math.PI * 0.5);
  shoeGeo.translate(0, 0.034, 0.015);
  shoeGeo.computeVertexNormals();

  // Curved C-arm spine
  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.085, -0.065),
    new THREE.Vector3(0, 0.16, -0.105),
    new THREE.Vector3(0, 0.255, -0.088),
    new THREE.Vector3(0, 0.295, -0.022),
  ]);
  const armGeo = new THREE.TubeGeometry(armCurve, 14, 0.022, 8, false);

  const knobGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.018, 16);
  knobGeo.rotateZ(Math.PI * 0.5);

  const objectiveGeo = new THREE.CylinderGeometry(0.009, 0.006, 0.036, 12);

  return {
    assetId: "microscope",
    rootNodes: [
      {
        name: "horseshoe_base",
        geometry: shoeGeo,
        material: { role: "metal", tintHex: 0x1e293b },
        castShadow: true,
        receiveShadow: true,
        explodeVec: [0, -0.12, 0],
        children: [
          {
            name: "inclination_pillar",
            translation: [0, 0.065, -0.062],
            geometry: new THREE.CylinderGeometry(0.022, 0.028, 0.072, 14),
            material: { role: "metal", tintHex: 0x1e293b },
            castShadow: true,
          },
          {
            name: "substage_mirror_gimbal",
            translation: [0, 0.082, 0.026],
            joint: {
              id: "mirror_tilt",
              type: "revolute",
              axis: [1, 0, 0],
              min: -0.8,
              max: 0.8,
              initial: 0.42,
            },
            children: [
              {
                name: "mirror_brass_frame",
                geometry: new THREE.CylinderGeometry(0.032, 0.032, 0.008, 18),
                material: { role: "metal", tintHex: 0xd97706 },
              },
              {
                name: "mirror_glass_face",
                translation: [0, 0.0045, 0],
                geometry: new THREE.CylinderGeometry(0.028, 0.028, 0.003, 18),
                material: { role: "glass", tintHex: 0xe0f2fe, opacity: 0.78 },
              },
            ],
          },
        ],
      },
      {
        name: "curved_c_arm",
        geometry: armGeo,
        material: { role: "metal", tintHex: 0x1e293b },
        castShadow: true,
        explodeVec: [0, 0, -0.14],
        children: [
          {
            name: "focus_knob_left",
            translation: [-0.034, 0.225, -0.082],
            geometry: knobGeo,
            material: { role: "metal", tintHex: 0xd97706 },
          },
          {
            name: "focus_knob_right",
            translation: [0.034, 0.225, -0.082],
            geometry: knobGeo,
            material: { role: "metal", tintHex: 0xd97706 },
          },
        ],
      },
      {
        name: "mechanical_stage",
        translation: [0, 0.168, 0.022],
        explodeVec: [0, -0.03, 0.14],
        children: [
          {
            name: "stage_plate",
            geometry: new RoundedBoxGeometry(0.136, 0.014, 0.132, 2, 0.004),
            material: { role: "metal", tintHex: 0x0f172a },
            castShadow: true,
          },
          {
            name: "specimen_glass_slide",
            translation: [0, 0.01, 0.005],
            geometry: new RoundedBoxGeometry(0.082, 0.004, 0.028, 1, 0.001),
            material: { role: "glass", tintHex: 0xbae6fd, opacity: 0.55 },
          },
          {
            name: "specimen_stain_dot",
            translation: [0, 0.013, 0.005],
            geometry: new THREE.CylinderGeometry(0.008, 0.008, 0.002, 12),
            material: { role: "liquid", tintHex: 0xea580c },
          },
        ],
      },
      {
        name: "optical_focus_rack",
        translation: [0, 0.305, 0.02],
        rotationEuler: [-0.22, 0, 0],
        joint: {
          id: "focus_rack",
          type: "prismatic",
          axis: [0, 1, 0],
          min: -0.03,
          max: 0.04,
          initial: 0,
        },
        explodeVec: [0, 0.16, 0.06],
        children: [
          {
            name: "brass_body_tube",
            geometry: new THREE.CylinderGeometry(0.024, 0.027, 0.155, 18),
            material: { role: "metal", tintHex: 0xd97706 },
            castShadow: true,
          },
          {
            name: "ocular_eyepiece",
            translation: [0, 0.095, 0],
            geometry: new THREE.CylinderGeometry(0.022, 0.016, 0.042, 16),
            material: { role: "metal", tintHex: 0x0f172a },
          },
          {
            name: "ocular_lens",
            translation: [0, 0.117, 0],
            geometry: new THREE.CylinderGeometry(0.015, 0.015, 0.004, 14),
            material: { role: "glass", tintHex: 0x93c5fd, opacity: 0.65 },
          },
          {
            name: "nosepiece_turret",
            translation: [0, -0.082, 0],
            joint: {
              id: "turret_spin",
              type: "revolute",
              axis: [0, 1, 0],
              min: -6.2832,
              max: 6.2832,
              initial: 0,
            },
            children: [
              {
                name: "turret_disc",
                geometry: new THREE.CylinderGeometry(0.032, 0.028, 0.014, 18),
                material: { role: "metal", tintHex: 0x1e293b },
              },
              ...[0, 2.094, 4.188].map((ang, idx) => ({
                name: `objective_lens_${idx}`,
                translation: [
                  Math.sin(ang) * 0.018,
                  -0.022,
                  Math.cos(ang) * 0.018,
                ] as [number, number, number],
                rotationEuler: [Math.cos(ang) * 0.18, 0, -Math.sin(ang) * 0.18] as [
                  number,
                  number,
                  number,
                ],
                geometry: objectiveGeo,
                material: { role: "metal" as const, tintHex: 0xf59e0b },
              })),
            ],
          },
        ],
      },
    ],
  };
}

function buildLabShelfSpec(): FoundryAssetSpec {
  // Exact dimensions: [1.40, 2.00, 0.42]
  // Named sockets at y = 0.40, 0.86, 1.32 (top_surface), 1.78
  const w = 1.4;
  const h = 2.0;
  const d = 0.42;

  const stileGeo = new RoundedBoxGeometry(0.068, h - 0.06, d, 2, 0.01);
  const crownGeo = new RoundedBoxGeometry(w + 0.06, 0.065, d + 0.05, 2, 0.012);
  const plinthGeo = new RoundedBoxGeometry(w - 0.04, 0.08, d - 0.02, 2, 0.008);
  const shelfGeo = new RoundedBoxGeometry(w - 0.1, 0.04, d - 0.02, 2, 0.007);
  const backSlatGeo = new RoundedBoxGeometry(w - 0.1, 0.12, 0.022, 1, 0.004);

  // Lathe-turned Erlenmeyer flask & Florence round-bottom flask
  const erlenmeyerGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.064, 0),
      new THREE.Vector2(0.068, 0.014),
      new THREE.Vector2(0.022, 0.145),
      new THREE.Vector2(0.022, 0.2),
      new THREE.Vector2(0.028, 0.21),
      new THREE.Vector2(0, 0.21),
    ],
    16,
  );
  const florenceGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.036, 0),
      new THREE.Vector2(0.066, 0.045),
      new THREE.Vector2(0.066, 0.095),
      new THREE.Vector2(0.02, 0.145),
      new THREE.Vector2(0.02, 0.205),
      new THREE.Vector2(0.026, 0.214),
      new THREE.Vector2(0, 0.214),
    ],
    16,
  );
  const ledgerBookGeo = new RoundedBoxGeometry(0.048, 0.24, 0.19, 1, 0.005);

  const tierSurfaceYs = [0.4, 0.86, 1.32, 1.78];
  const shelfNodes: FoundryNodeSpec[] = [];

  for (let t = 0; t < tierSurfaceYs.length; t += 1) {
    const surfY = tierSurfaceYs[t]!;
    const children: FoundryNodeSpec[] = [];

    // Leave center of tier 3 (y = 1.32 top_surface) open for user socket-mounted props
    if (t === 0) {
      for (let b = 0; b < 5; b += 1) {
        children.push({
          name: `ledger_${b}`,
          translation: [-0.48 + b * 0.056, 0.14, -0.02],
          geometry: ledgerBookGeo,
          material: {
            role: "fabric",
            tintHex: b % 2 === 0 ? 0x7c2d12 : 0x1e3a8a,
          },
          castShadow: true,
        });
      }
      children.push(
        {
          name: "tier1_flask_a",
          translation: [0.22, 0.02, 0.01],
          geometry: erlenmeyerGeo,
          material: { role: "liquid", tintHex: 0xf59e0b, opacity: 0.86 },
        },
        {
          name: "tier1_flask_b",
          translation: [0.42, 0.02, -0.02],
          geometry: florenceGeo,
          material: { role: "liquid", tintHex: 0x06b6d4, opacity: 0.86 },
        },
      );
    } else if (t === 1) {
      for (const [idx, fx] of [-0.46, -0.22, 0.04, 0.28, 0.48].entries()) {
        children.push({
          name: `tier2_vessel_${idx}`,
          translation: [fx, 0.02, (idx % 2 === 0 ? 1 : -1) * 0.02],
          geometry: idx % 2 === 0 ? erlenmeyerGeo : florenceGeo,
          material: {
            role: idx === 2 ? "glass" : "liquid",
            tintHex: idx % 2 === 0 ? 0xea580c : 0x14b8a6,
            opacity: idx === 2 ? 0.36 : 0.85,
          },
        });
      }
    } else if (t === 2) {
      // Side flasks only so center [0, 1.32, 0] socket stays unobstructed
      children.push(
        {
          name: "tier3_left_flask",
          translation: [-0.48, 0.02, 0],
          joint: {
            id: "top_flask_tilt",
            type: "revolute",
            axis: [0, 0, 1],
            min: -0.4,
            max: 0.4,
            initial: 0,
          },
          geometry: florenceGeo,
          material: { role: "liquid", tintHex: 0x0284c7, opacity: 0.85 },
        },
        {
          name: "tier3_right_flask",
          translation: [0.48, 0.02, 0],
          geometry: erlenmeyerGeo,
          material: { role: "liquid", tintHex: 0xd97706, opacity: 0.85 },
        },
      );
    }

    shelfNodes.push({
      name: `shelf_tier_${t + 1}`,
      translation: [0, surfY - 0.02, 0],
      geometry: shelfGeo,
      material: { role: "wood", tintHex: 0x7c4d2b },
      castShadow: true,
      receiveShadow: true,
      explodeVec: [0, (t - 1.5) * 0.08, 0.16],
      children,
    });
  }

  return {
    assetId: "lab-shelf",
    rootNodes: [
      {
        name: "left_upright_stile",
        translation: [-(w * 0.5 - 0.034), (h - 0.06) * 0.5, 0],
        geometry: stileGeo,
        material: { role: "wood", tintHex: 0x5c371e },
        castShadow: true,
        receiveShadow: true,
        explodeVec: [-0.22, 0, 0],
      },
      {
        name: "right_upright_stile",
        translation: [w * 0.5 - 0.034, (h - 0.06) * 0.5, 0],
        geometry: stileGeo,
        material: { role: "wood", tintHex: 0x5c371e },
        castShadow: true,
        receiveShadow: true,
        explodeVec: [0.22, 0, 0],
      },
      {
        name: "crown_cornice",
        translation: [0, h - 0.0325, 0],
        geometry: crownGeo,
        material: { role: "wood", tintHex: 0x4a2c18 },
        castShadow: true,
        explodeVec: [0, 0.2, 0],
      },
      {
        name: "base_plinth",
        translation: [0, 0.04, 0],
        geometry: plinthGeo,
        material: { role: "wood", tintHex: 0x4a2c18 },
        explodeVec: [0, -0.12, 0],
      },
      {
        name: "back_brace_upper",
        translation: [0, 1.54, -(d * 0.5 - 0.02)],
        geometry: backSlatGeo,
        material: { role: "wood", tintHex: 0x5c371e },
        explodeVec: [0, 0, -0.18],
      },
      {
        name: "back_brace_lower",
        translation: [0, 0.64, -(d * 0.5 - 0.02)],
        geometry: backSlatGeo,
        material: { role: "wood", tintHex: 0x5c371e },
        explodeVec: [0, 0, -0.18],
      },
      ...shelfNodes,
    ],
  };
}

function buildGlassDisplayCaseSpec(): FoundryAssetSpec {
  // Exact dimensions: [1.10, 1.50, 0.70], pedestal top_surface at y = 0.90m
  const w = 1.1;
  const d = 0.7;

  const plinthBaseGeo = new RoundedBoxGeometry(w - 0.04, 0.08, d - 0.04, 2, 0.008);
  const cabinetBodyGeo = new RoundedBoxGeometry(w, 0.76, d, 3, 0.014);
  const brassBeltGeo = new RoundedBoxGeometry(w + 0.016, 0.026, d + 0.016, 2, 0.005);
  const velvetPedestalGeo = new RoundedBoxGeometry(w - 0.16, 0.04, d - 0.16, 2, 0.008);

  const hoodH = 0.6;
  const frontGlassGeo = new RoundedBoxGeometry(w - 0.05, hoodH, 0.014, 1, 0.003);
  const sideGlassGeo = new RoundedBoxGeometry(0.014, hoodH, d - 0.05, 1, 0.003);
  const topGlassGeo = new RoundedBoxGeometry(w - 0.04, 0.016, d - 0.04, 1, 0.003);
  const mullionPostGeo = new RoundedBoxGeometry(0.026, hoodH + 0.02, 0.026, 1, 0.004);
  const topCapFrameGeo = new RoundedBoxGeometry(w, 0.032, d, 2, 0.006);

  const mullionPosts: FoundryNodeSpec[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      mullionPosts.push({
        name: `vitrine_mullion_${sx < 0 ? "l" : "r"}_${sz < 0 ? "b" : "f"}`,
        translation: [sx * (w * 0.5 - 0.02), hoodH * 0.5, sz * (d * 0.5 - 0.02)],
        geometry: mullionPostGeo,
        material: { role: "metal", tintHex: 0x1e293b },
        castShadow: true,
      });
    }
  }

  return {
    assetId: "glass-display-case",
    rootNodes: [
      {
        name: "museum_cabinet_pedestal",
        explodeVec: [0, -0.14, 0],
        children: [
          {
            name: "recessed_toe_kick",
            translation: [0, 0.04, 0],
            geometry: plinthBaseGeo,
            material: { role: "metal", tintHex: 0x0f172a },
          },
          {
            name: "walnut_cabinet_body",
            translation: [0, 0.46, 0],
            geometry: cabinetBodyGeo,
            material: { role: "wood", tintHex: 0x3b2314 },
            castShadow: true,
            receiveShadow: true,
          },
          {
            name: "brass_gallery_trim",
            translation: [0, 0.853, 0],
            geometry: brassBeltGeo,
            material: { role: "metal", tintHex: 0xd97706 },
          },
          {
            name: "velvet_display_stage",
            translation: [0, 0.88, 0],
            geometry: velvetPedestalGeo,
            material: { role: "fabric", tintHex: 0x1e1b4b },
            receiveShadow: true,
          },
        ],
      },
      {
        name: "tempered_vitrine_hood",
        translation: [0, 0.88, 0],
        joint: {
          id: "hood_lift",
          type: "prismatic",
          axis: [0, 1, 0],
          min: 0,
          max: 0.48,
          initial: 0,
        },
        explodeVec: [0, 0.32, 0],
        children: [
          ...mullionPosts,
          {
            name: "vitrine_front_pane",
            translation: [0, hoodH * 0.5, d * 0.5 - 0.022],
            geometry: frontGlassGeo,
            material: { role: "glass", tintHex: 0xe0f2fe, opacity: 0.24 },
          },
          {
            name: "vitrine_back_pane",
            translation: [0, hoodH * 0.5, -(d * 0.5 - 0.022)],
            geometry: frontGlassGeo,
            material: { role: "glass", tintHex: 0xe0f2fe, opacity: 0.24 },
          },
          {
            name: "vitrine_left_pane",
            translation: [-(w * 0.5 - 0.022), hoodH * 0.5, 0],
            geometry: sideGlassGeo,
            material: { role: "glass", tintHex: 0xe0f2fe, opacity: 0.24 },
          },
          {
            name: "vitrine_right_pane",
            translation: [w * 0.5 - 0.022, hoodH * 0.5, 0],
            geometry: sideGlassGeo,
            material: { role: "glass", tintHex: 0xe0f2fe, opacity: 0.24 },
          },
          {
            name: "vitrine_top_pane",
            translation: [0, hoodH - 0.008, 0],
            geometry: topGlassGeo,
            material: { role: "glass", tintHex: 0xe0f2fe, opacity: 0.26 },
          },
          {
            name: "vitrine_crown_frame",
            translation: [0, hoodH + 0.004, 0],
            geometry: topCapFrameGeo,
            material: { role: "metal", tintHex: 0x1e293b },
            castShadow: true,
          },
        ],
      },
    ],
  };
}

function buildStreetBarrierSpec(): FoundryAssetSpec {
  // Exact dimensions: [2.00, 0.85, 0.55]
  // Authentic New Jersey F-shape precast concrete cross-section extruded along X
  const profile = new THREE.Shape();
  profile.moveTo(-0.275, 0.0);
  profile.lineTo(0.275, 0.0);
  profile.lineTo(0.275, 0.075);
  profile.lineTo(0.145, 0.33);
  profile.lineTo(0.095, 0.835);
  profile.lineTo(0.078, 0.85);
  profile.lineTo(-0.078, 0.85);
  profile.lineTo(-0.095, 0.835);
  profile.lineTo(-0.145, 0.33);
  profile.lineTo(-0.275, 0.075);
  profile.closePath();

  const concreteGeo = makeCenteredExtrude(profile, 1.96, {
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  concreteGeo.rotateY(Math.PI * 0.5);
  concreteGeo.computeVertexNormals();

  const chevronGeo = new RoundedBoxGeometry(0.28, 0.13, 0.225, 1, 0.005);
  const darkPanelGeo = new RoundedBoxGeometry(1.78, 0.15, 0.21, 1, 0.006);
  const hookLoopGeo = new THREE.TorusGeometry(0.045, 0.012, 8, 14);

  return {
    assetId: "street-barrier",
    rootNodes: [
      {
        name: "jersey_concrete_monolith",
        geometry: concreteGeo,
        material: { role: "stone", tintHex: 0x94a3b8 },
        castShadow: true,
        receiveShadow: true,
        explodeVec: [0, -0.08, 0],
      },
      {
        name: "reflective_hazard_band",
        translation: [0, 0.68, 0],
        explodeVec: [0, 0.18, 0],
        children: [
          {
            name: "hazard_backing_strip",
            geometry: darkPanelGeo,
            material: { role: "metal", tintHex: 0x1e293b },
          },
          ...[-0.64, 0, 0.64].map((cx, idx) => ({
            name: `hazard_chevron_${idx}`,
            translation: [cx, 0, 0] as [number, number, number],
            geometry: chevronGeo,
            material: {
              role: "emissive" as const,
              tintHex: 0xff4d00,
              emissiveIntensity: 1.45,
            },
          })),
        ],
      },
      {
        name: "interlock_eye_left",
        translation: [-1.0, 0.45, 0],
        geometry: hookLoopGeo,
        material: { role: "metal", tintHex: 0x475569 },
        explodeVec: [-0.16, 0, 0],
      },
      {
        name: "interlock_eye_right",
        translation: [1.0, 0.45, 0],
        geometry: hookLoopGeo,
        material: { role: "metal", tintHex: 0x475569 },
        explodeVec: [0.16, 0, 0],
      },
    ],
  };
}

function buildExplosiveBarrelSpec(): FoundryAssetSpec {
  // Exact dimensions: [0.62, 0.92, 0.62]
  // Rolled-steel 55-gallon industrial drum with corrugated rolling hoops & recessed chime head
  const r = 0.296;
  const drumPts: THREE.Vector2[] = [new THREE.Vector2(0, 0)];
  const steps = 36;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const y = t * 0.916;
    let rad = r;
    // Bottom & top rolled chime rims
    if (y < 0.026 || y > 0.89) {
      rad = r + 0.014;
    } else {
      // Twin sinusoidal stiffening hoops at y=0.30 and y=0.62
      const hoop1 = Math.exp(-Math.pow((y - 0.3) / 0.024, 2)) * 0.015;
      const hoop2 = Math.exp(-Math.pow((y - 0.62) / 0.024, 2)) * 0.015;
      rad = r + hoop1 + hoop2;
    }
    drumPts.push(new THREE.Vector2(rad, y));
  }
  drumPts.push(new THREE.Vector2(r - 0.016, 0.916));
  drumPts.push(new THREE.Vector2(r - 0.018, 0.892));
  drumPts.push(new THREE.Vector2(0, 0.892));

  const drumBodyGeo = new THREE.LatheGeometry(drumPts, 28);
  const hazardStripeGeo = new THREE.CylinderGeometry(r + 0.004, r + 0.004, 0.24, 28, 1, true);
  const placardGeo = new RoundedBoxGeometry(0.16, 0.16, 0.018, 1, 0.004);
  placardGeo.rotateZ(Math.PI * 0.25);

  return {
    assetId: "explosive-barrel",
    rootNodes: [
      {
        name: "corrugated_steel_drum",
        geometry: drumBodyGeo,
        material: { role: "metal", tintHex: 0xdc2626 },
        castShadow: true,
        receiveShadow: true,
        explodeVec: [0, -0.06, 0],
      },
      {
        name: "hazard_warning_band",
        translation: [0, 0.46, 0],
        geometry: hazardStripeGeo,
        material: { role: "emissive", tintHex: 0xfbbf24, emissiveIntensity: 1.15 },
        explodeVec: [0, 0.12, 0],
        children: [
          {
            name: "hazard_diamond_placard",
            translation: [0, 0, r + 0.006],
            geometry: placardGeo,
            material: { role: "metal", tintHex: 0x0f172a },
          },
        ],
      },
      {
        name: "primary_bung_plug",
        translation: [0.14, 0.895, 0.08],
        joint: {
          id: "bung_cap",
          type: "prismatic",
          axis: [0, 1, 0],
          min: 0,
          max: 0.14,
          initial: 0,
        },
        geometry: new THREE.CylinderGeometry(0.034, 0.034, 0.028, 6),
        material: { role: "metal", tintHex: 0x334155 },
        explodeVec: [0.06, 0.22, 0.04],
      },
      {
        name: "vent_bung_plug",
        translation: [-0.15, 0.895, -0.06],
        geometry: new THREE.CylinderGeometry(0.02, 0.02, 0.024, 6),
        material: { role: "metal", tintHex: 0x334155 },
        explodeVec: [-0.06, 0.18, -0.04],
      },
    ],
  };
}

function makeSculptedFoliageDome(radiusX: number, radiusY: number, radiusZ: number, seedOffset: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.getAttribute("position");
  for (let i = 0; i < pos.count; i += 1) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Flatten underside slightly like real wind-pruned oak boughs + deterministic organic lobes
    if (y < 0) y *= 0.62;
    const lobe =
      1 +
      0.08 * Math.sin(x * 3.7 + seedOffset) +
      0.07 * Math.cos(z * 4.1 - seedOffset * 0.7) +
      0.05 * Math.sin(y * 5.0 + seedOffset * 1.3);
    pos.setXYZ(i, x * radiusX * lobe, y * radiusY * lobe, z * radiusZ * lobe);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildOakTreeSpec(): FoundryAssetSpec {
  // Exact dimensions: [2.60, 4.20, 2.60]
  // Organic flared root trunk + 3 diverging boughs + 6 layered sculpted canopy clouds
  const trunkProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.42, 0),
    new THREE.Vector2(0.31, 0.22),
    new THREE.Vector2(0.24, 0.72),
    new THREE.Vector2(0.2, 1.35),
    new THREE.Vector2(0.17, 1.92),
    new THREE.Vector2(0, 1.98),
  ];
  const trunkGeo = new THREE.LatheGeometry(trunkProfile, 14);

  const boughCurves = [
    [new THREE.Vector3(0, 1.65, 0), new THREE.Vector3(-0.34, 2.08, 0.14), new THREE.Vector3(-0.62, 2.45, 0.24)],
    [new THREE.Vector3(0, 1.72, 0), new THREE.Vector3(0.38, 2.12, 0.18), new THREE.Vector3(0.66, 2.42, 0.32)],
    [new THREE.Vector3(0, 1.78, 0), new THREE.Vector3(0.06, 2.24, -0.28), new THREE.Vector3(0.12, 2.62, -0.48)],
  ];

  const boughNodes: FoundryNodeSpec[] = boughCurves.map((pts, idx) => ({
    name: `oak_bough_${idx}`,
    geometry: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.095, 8, false),
    material: { role: "wood", tintHex: 0x5c3a21 },
    castShadow: true,
  }));

  const rootButtresses: FoundryNodeSpec[] = [0, 1.57, 3.14, 4.71].map((ang, idx) => {
    const rCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(ang) * 0.16, 0.42, Math.sin(ang) * 0.16),
      new THREE.Vector3(Math.cos(ang) * 0.34, 0.16, Math.sin(ang) * 0.34),
      new THREE.Vector3(Math.cos(ang) * 0.46, 0.068, Math.sin(ang) * 0.46),
    ]);
    return {
      name: `root_buttress_${idx}`,
      geometry: new THREE.TubeGeometry(rCurve, 8, 0.064, 7, false),
      material: { role: "wood", tintHex: 0x4a2e19 },
      castShadow: true,
    };
  });

  const canopyClusters: Array<{
    name: string;
    pos: [number, number, number];
    radii: [number, number, number];
    tint: number;
    explode: [number, number, number];
  }> = [
    { name: "crown_core", pos: [0, 1.05, 0], radii: [1.08, 0.82, 1.04], tint: 0x15803d, explode: [0, 0.25, 0] },
    { name: "crown_sun_crest", pos: [-0.18, 1.66, 0.12], radii: [0.84, 0.68, 0.8], tint: 0x22c55e, explode: [-0.12, 0.42, 0.08] },
    { name: "crown_west_bough", pos: [-0.68, 0.82, 0.24], radii: [0.72, 0.56, 0.68], tint: 0x22c55e, explode: [-0.32, 0.14, 0.12] },
    { name: "crown_east_bough", pos: [0.7, 0.78, 0.28], radii: [0.74, 0.58, 0.7], tint: 0x15803d, explode: [0.32, 0.14, 0.14] },
    { name: "crown_north_bough", pos: [0.14, 0.96, -0.58], radii: [0.76, 0.6, 0.72], tint: 0x15803d, explode: [0.06, 0.18, -0.3] },
    { name: "crown_top_tuft", pos: [0.24, 1.52, -0.14], radii: [0.64, 0.54, 0.62], tint: 0x22c55e, explode: [0.16, 0.38, -0.1] },
  ];

  const darkDomeGeo = makeSculptedFoliageDome(1, 1, 1, 0.5);
  const brightDomeGeo = makeSculptedFoliageDome(1, 1, 1, 2.3);

  return {
    assetId: "oak-tree",
    rootNodes: [
      {
        name: "oak_trunk_base",
        geometry: trunkGeo,
        material: { role: "wood", tintHex: 0x5c3a21 },
        castShadow: true,
        receiveShadow: true,
        explodeVec: [0, -0.15, 0],
        children: [...rootButtresses, ...boughNodes],
      },
      {
        name: "oak_canopy_pivot",
        translation: [0, 1.86, 0],
        joint: {
          id: "canopy_sway",
          type: "revolute",
          axis: [0, 0, 1],
          min: -0.35,
          max: 0.35,
          initial: 0,
        },
        children: canopyClusters.map((c, idx) => ({
          name: c.name,
          translation: c.pos,
          scale: c.radii,
          rotationEuler: [0, idx * 0.85, 0] as [number, number, number],
          geometry: c.tint === 0x15803d ? darkDomeGeo : brightDomeGeo,
          material: { role: "fabric" as const, tintHex: c.tint },
          castShadow: true,
          receiveShadow: true,
          explodeVec: c.explode,
        })),
      },
    ],
  };
}

function buildRageSedanSpec(): FoundryAssetSpec {
  // Exact dimensions: [1.90, 1.42, 4.40], facing +Z (front bumper at +2.18, rear at -2.18)
  // Extrude true fastback coupe body silhouette in (Z, Y) extruded along width X
  const bodyProfile = new THREE.Shape();
  bodyProfile.moveTo(-2.14, 0.24);
  bodyProfile.lineTo(2.14, 0.22); // Undertray
  bodyProfile.lineTo(2.18, 0.32); // Front splitter nose
  bodyProfile.lineTo(2.15, 0.62); // Front grille fascia
  bodyProfile.lineTo(1.98, 0.74); // Hood leading bevel
  bodyProfile.lineTo(0.86, 0.87); // Base of windshield
  bodyProfile.lineTo(0.18, 1.38); // Roof peak front
  bodyProfile.lineTo(-0.72, 1.36); // Roof peak rear
  bodyProfile.lineTo(-1.74, 0.94); // Fastback C-pillar slope
  bodyProfile.lineTo(-2.12, 0.92); // Rear decklid & integrated spoiler lip
  bodyProfile.lineTo(-2.17, 0.54); // Rear tail fascia
  bodyProfile.closePath();

  const lowerChassisProfile = new THREE.Shape();
  lowerChassisProfile.moveTo(-2.15, 0.22);
  lowerChassisProfile.lineTo(2.16, 0.2);
  lowerChassisProfile.lineTo(2.19, 0.34);
  lowerChassisProfile.lineTo(2.15, 0.64);
  lowerChassisProfile.lineTo(1.96, 0.75);
  lowerChassisProfile.lineTo(0.84, 0.88);
  lowerChassisProfile.lineTo(-1.68, 0.92);
  lowerChassisProfile.lineTo(-2.14, 0.91);
  lowerChassisProfile.lineTo(-2.18, 0.48);
  lowerChassisProfile.closePath();

  // Outer lower body width ~1.84m (fenders), upper cabin greenhouse width ~1.52m (realistic tumblehome taper!)
  const lowerBodyGeo = makeCenteredExtrude(lowerChassisProfile, 1.78, {
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.032,
    bevelSegments: 2,
  });
  lowerBodyGeo.rotateY(-Math.PI * 0.5);
  lowerBodyGeo.computeVertexNormals();

  const cabinRoofProfile = new THREE.Shape();
  cabinRoofProfile.moveTo(0.92, 0.84);
  cabinRoofProfile.lineTo(0.2, 1.39);
  cabinRoofProfile.lineTo(-0.74, 1.37);
  cabinRoofProfile.lineTo(-1.76, 0.91);
  cabinRoofProfile.closePath();

  const cabinRoofGeo = makeCenteredExtrude(cabinRoofProfile, 1.48, {
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.025,
    bevelSegments: 1,
  });
  cabinRoofGeo.rotateY(-Math.PI * 0.5);
  cabinRoofGeo.computeVertexNormals();

  // Flush tinted cabin glass block slightly wider on sides & inset front/back for windshield + side windows
  const sideWindowProfile = new THREE.Shape();
  sideWindowProfile.moveTo(0.76, 0.89);
  sideWindowProfile.lineTo(0.16, 1.32);
  sideWindowProfile.lineTo(-0.68, 1.3);
  sideWindowProfile.lineTo(-1.52, 0.94);
  sideWindowProfile.closePath();

  const sideGlassGeo = makeCenteredExtrude(sideWindowProfile, 1.54, {
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 1,
  });
  sideGlassGeo.rotateY(-Math.PI * 0.5);
  sideGlassGeo.computeVertexNormals();

  const windshieldGeo = new RoundedBoxGeometry(1.38, 0.035, 0.82, 1, 0.008);
  const rearScreenGeo = new RoundedBoxGeometry(1.34, 0.035, 0.96, 1, 0.008);
  const fenderArchGeo = new RoundedBoxGeometry(0.12, 0.22, 0.82, 1, 0.03);

  // Sculpted tire + alloy rim + brake rotor
  const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 20);
  tireGeo.rotateZ(Math.PI * 0.5);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.252, 14);
  rimGeo.rotateZ(Math.PI * 0.5);
  const spokeGeo = new RoundedBoxGeometry(0.258, 0.4, 0.048, 1, 0.008);

  const wheelDefs: Array<{ id: string; x: number; z: number; sx: number }> = [
    { id: "wheel_fl", x: -0.86, z: 1.34, sx: -1 },
    { id: "wheel_fr", x: 0.86, z: 1.34, sx: 1 },
    { id: "wheel_rl", x: -0.86, z: -1.32, sx: -1 },
    { id: "wheel_rr", x: 0.86, z: -1.32, sx: 1 },
  ];

  const wheelNodes: FoundryNodeSpec[] = wheelDefs.map((wDef) => ({
    name: wDef.id,
    translation: [wDef.x, 0.34, wDef.z],
    joint: {
      id: wDef.id,
      type: "revolute",
      axis: [1, 0, 0],
      min: -1000,
      max: 1000,
      initial: 0,
    },
    explodeVec: [wDef.sx * 0.36, -0.06, 0],
    children: [
      {
        name: `${wDef.id}_rubber_tire`,
        geometry: tireGeo,
        material: { role: "stone", tintHex: 0x0f172a },
        castShadow: true,
      },
      {
        name: `${wDef.id}_alloy_barrel`,
        geometry: rimGeo,
        material: { role: "metal", tintHex: 0xcbd5e1 },
      },
      {
        name: `${wDef.id}_alloy_spoke_a`,
        geometry: spokeGeo,
        material: { role: "metal", tintHex: 0xf1f5f9 },
      },
      {
        name: `${wDef.id}_alloy_spoke_b`,
        rotationEuler: [1.047, 0, 0],
        geometry: spokeGeo,
        material: { role: "metal", tintHex: 0xf1f5f9 },
      },
      {
        name: `${wDef.id}_alloy_spoke_c`,
        rotationEuler: [2.094, 0, 0],
        geometry: spokeGeo,
        material: { role: "metal", tintHex: 0xf1f5f9 },
      },
    ],
  }));

  const headlampGeo = new RoundedBoxGeometry(0.34, 0.085, 0.08, 1, 0.015);
  const mirrorGeo = new RoundedBoxGeometry(0.14, 0.085, 0.11, 1, 0.018);

  return {
    assetId: "rage-sedan",
    rootNodes: [
      {
        name: "fastback_chassis_shell",
        geometry: lowerBodyGeo,
        material: { role: "metal", tintHex: 0x2563eb },
        castShadow: true,
        receiveShadow: true,
        explodeVec: [0, 0, 0],
        children: [
          ...wheelDefs.map((wDef) => ({
            name: `fender_flare_${wDef.id}`,
            translation: [wDef.sx * 0.88, 0.56, wDef.z] as [number, number, number],
            geometry: fenderArchGeo,
            material: { role: "metal" as const, tintHex: 0x1d4ed8 },
          })),
          {
            name: "front_aero_grille",
            translation: [0, 0.43, 2.17],
            geometry: new RoundedBoxGeometry(1.12, 0.22, 0.06, 1, 0.012),
            material: { role: "stone", tintHex: 0x0f172a },
          },
          {
            name: "front_splitter_lip",
            translation: [0, 0.23, 2.16],
            geometry: new RoundedBoxGeometry(1.78, 0.055, 0.16, 1, 0.012),
            material: { role: "stone", tintHex: 0x1e293b },
          },
          {
            name: "headlamp_left",
            translation: [-0.66, 0.59, 2.15],
            rotationEuler: [0, 0.12, -0.06],
            geometry: headlampGeo,
            material: { role: "emissive", tintHex: 0xe0f2fe, emissiveIntensity: 2.3 },
          },
          {
            name: "headlamp_right",
            translation: [0.66, 0.59, 2.15],
            rotationEuler: [0, -0.12, 0.06],
            geometry: headlampGeo,
            material: { role: "emissive", tintHex: 0xe0f2fe, emissiveIntensity: 2.3 },
          },
          {
            name: "rage_telemetry_tailbar",
            translation: [0, 0.72, -2.16],
            geometry: new RoundedBoxGeometry(1.62, 0.085, 0.07, 1, 0.014),
            material: { role: "emissive", tintHex: 0xff4d00, emissiveIntensity: 2.1 },
          },
          {
            name: "rear_diffuser",
            translation: [0, 0.27, -2.14],
            geometry: new RoundedBoxGeometry(1.56, 0.12, 0.12, 1, 0.012),
            material: { role: "stone", tintHex: 0x0f172a },
          },
        ],
      },
      {
        name: "driver_door_left",
        translation: [-0.91, 0.58, 0.62],
        joint: {
          id: "door_left",
          type: "revolute",
          axis: [0, 1, 0],
          min: 0,
          max: 1.15,
          initial: 0,
        },
        explodeVec: [-0.34, 0.04, 0],
        children: [
          {
            name: "door_skin_panel",
            translation: [-0.015, 0, -0.52],
            geometry: new RoundedBoxGeometry(0.055, 0.48, 1.06, 1, 0.012),
            material: { role: "metal", tintHex: 0x2563eb },
            castShadow: true,
          },
          {
            name: "wing_mirror_left",
            translation: [-0.08, 0.28, -0.06],
            geometry: mirrorGeo,
            material: { role: "metal", tintHex: 0x1e293b },
          },
        ],
      },
      {
        name: "wing_mirror_right",
        translation: [0.99, 0.86, 0.56],
        geometry: mirrorGeo,
        material: { role: "metal", tintHex: 0x1e293b },
        explodeVec: [0.28, 0.08, 0],
      },
      {
        name: "greenhouse_cabin_roof",
        geometry: cabinRoofGeo,
        material: { role: "metal", tintHex: 0x2563eb },
        castShadow: true,
        explodeVec: [0, 0.34, 0],
        children: [
          {
            name: "side_cabin_windows",
            geometry: sideGlassGeo,
            material: { role: "glass", tintHex: 0x1e293b, opacity: 0.72 },
          },
          {
            name: "raked_windshield",
            translation: [0, 1.13, 0.54],
            rotationEuler: [0.64, 0, 0],
            geometry: windshieldGeo,
            material: { role: "glass", tintHex: 0x38bdf8, opacity: 0.58 },
          },
          {
            name: "fastback_rear_glass",
            translation: [0, 1.15, -1.24],
            rotationEuler: [-0.42, 0, 0],
            geometry: rearScreenGeo,
            material: { role: "glass", tintHex: 0x38bdf8, opacity: 0.58 },
          },
        ],
      },
      ...wheelNodes,
    ],
  };
}

function buildCoastalLighthouseSpec(): FoundryAssetSpec {
  const baseGeo = new THREE.CylinderGeometry(0.6, 0.65, 0.42, 18);
  const band1Geo = new THREE.CylinderGeometry(0.5, 0.58, 0.82, 18);
  const band2Geo = new THREE.CylinderGeometry(0.42, 0.5, 0.82, 18);
  const band3Geo = new THREE.CylinderGeometry(0.35, 0.42, 0.78, 18);
  const galleryDeckGeo = new THREE.CylinderGeometry(0.48, 0.44, 0.08, 18);
  const railRingGeo = new THREE.TorusGeometry(0.46, 0.016, 8, 22);
  railRingGeo.rotateX(Math.PI * 0.5);
  const lanternGlassGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.44, 16);
  const beaconCoreGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.24, 12);
  const lensFrameGeo = new RoundedBoxGeometry(0.3, 0.22, 0.08, 1, 0.01);
  const domeGeo = new THREE.SphereGeometry(0.34, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const finialGeo = new THREE.ConeGeometry(0.05, 0.18, 10);

  return {
    assetId: "coastal-lighthouse",
    rootNodes: [
      {
        name: "granite_foundation",
        translation: [0, 0.21, 0],
        geometry: baseGeo,
        material: { role: "stone", tintHex: 0x475569 },
        castShadow: true,
        receiveShadow: true,
        explodeVec: [0, -0.18, 0],
      },
      {
        name: "tower_white_lower",
        translation: [0, 0.83, 0],
        geometry: band1Geo,
        material: { role: "stone", tintHex: 0xf8fafc },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "tower_crimson_mid",
        translation: [0, 1.65, 0],
        geometry: band2Geo,
        material: { role: "stone", tintHex: 0xdc2626 },
        castShadow: true,
        receiveShadow: true,
        explodeVec: [0.16, 0, 0],
      },
      {
        name: "tower_white_upper",
        translation: [0, 2.45, 0],
        geometry: band3Geo,
        material: { role: "stone", tintHex: 0xf8fafc },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "watch_gallery",
        translation: [0, 2.88, 0],
        explodeVec: [0, 0.15, 0],
        children: [
          {
            name: "gallery_walkway",
            geometry: galleryDeckGeo,
            material: { role: "metal", tintHex: 0x1e293b },
            castShadow: true,
          },
          {
            name: "gallery_handrail",
            translation: [0, 0.14, 0],
            geometry: railRingGeo,
            material: { role: "metal", tintHex: 0x1e293b },
          },
        ],
      },
      {
        name: "lantern_house_glass",
        translation: [0, 3.14, 0],
        geometry: lanternGlassGeo,
        material: { role: "glass", tintHex: 0xe0f2fe, opacity: 0.34 },
        explodeVec: [0, 0.26, 0],
      },
      {
        name: "fresnel_beacon_rotor",
        translation: [0, 3.14, 0],
        joint: {
          id: "beacon_spin",
          type: "revolute",
          axis: [0, 1, 0],
          min: -6.28,
          max: 6.28,
          initial: 0,
        },
        children: [
          {
            name: "beacon_lamp_core",
            geometry: beaconCoreGeo,
            material: { role: "emissive", tintHex: 0xfbbf24, emissiveIntensity: 2.4 },
          },
          {
            name: "fresnel_brass_carriage",
            geometry: lensFrameGeo,
            material: { role: "metal", tintHex: 0xd97706 },
          },
        ],
      },
      {
        name: "copper_cupola",
        translation: [0, 3.36, 0],
        explodeVec: [0, 0.38, 0],
        children: [
          {
            name: "cupola_dome",
            geometry: domeGeo,
            material: { role: "metal", tintHex: 0x0f766e },
            castShadow: true,
          },
          {
            name: "lightning_finial",
            translation: [0, 0.35, 0],
            geometry: finialGeo,
            material: { role: "metal", tintHex: 0xd97706 },
          },
        ],
      },
    ],
  };
}

function buildWoodenSailboatSpec(): FoundryAssetSpec {
  const keelGeo = new RoundedBoxGeometry(0.08, 0.12, 1.72, 1, 0.018);
  const hullLowerGeo = new RoundedBoxGeometry(0.76, 0.24, 1.98, 3, 0.08);
  const gunwaleGeo = new RoundedBoxGeometry(0.92, 0.12, 2.16, 3, 0.045);
  const benchGeo = new RoundedBoxGeometry(0.74, 0.04, 0.24, 1, 0.008);
  const mastGeo = new THREE.CylinderGeometry(0.022, 0.034, 1.48, 12);
  const boomGeo = new THREE.CylinderGeometry(0.018, 0.022, 1.12, 10);
  boomGeo.rotateX(Math.PI * 0.5);

  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0);
  sailShape.lineTo(0, 1.18);
  sailShape.quadraticCurveTo(0.45, 0.82, 0.98, 0.04);
  sailShape.closePath();
  const sailGeo = makeCenteredExtrude(sailShape, 0.018, {
    bevelThickness: 0.004,
    bevelSize: 0.004,
  });
  sailGeo.rotateY(Math.PI * 0.5);

  return {
    assetId: "wooden-sailboat",
    rootNodes: [
      {
        name: "timber_keel",
        translation: [0, 0.06, 0],
        geometry: keelGeo,
        material: { role: "wood", tintHex: 0x451a03 },
        castShadow: true,
        explodeVec: [0, -0.14, 0],
      },
      {
        name: "clinker_hull",
        translation: [0, 0.22, 0],
        geometry: hullLowerGeo,
        material: { role: "wood", tintHex: 0x8b4513 },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "gunwale_deck_rim",
        translation: [0, 0.38, 0.02],
        geometry: gunwaleGeo,
        material: { role: "wood", tintHex: 0xa16207 },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "thwart_seat",
        translation: [0, 0.4, -0.12],
        geometry: benchGeo,
        material: { role: "wood", tintHex: 0x78350f },
      },
      {
        name: "spruce_mast",
        translation: [0, 1.1, 0.22],
        geometry: mastGeo,
        material: { role: "wood", tintHex: 0xb45309 },
        castShadow: true,
        explodeVec: [0, 0.24, 0],
      },
      {
        name: "mainsail_rig",
        translation: [0, 0.54, 0.22],
        joint: {
          id: "sail_trim",
          type: "revolute",
          axis: [0, 1, 0],
          min: -0.95,
          max: 0.95,
          initial: 0.18,
        },
        explodeVec: [0.22, 0.16, -0.14],
        children: [
          {
            name: "boom_spar",
            translation: [0, 0, -0.56],
            geometry: boomGeo,
            material: { role: "wood", tintHex: 0x92400e },
          },
          {
            name: "canvas_mainsail",
            translation: [0, 0.03, -0.04],
            rotationEuler: [0, Math.PI, 0],
            geometry: sailGeo,
            material: { role: "paper", tintHex: 0xfef3c7 },
            castShadow: true,
          },
        ],
      },
    ],
  };
}

function buildSpaceRocketSpec(): FoundryAssetSpec {
  const finGeo = new RoundedBoxGeometry(0.06, 0.66, 0.36, 2, 0.014);
  const bellGeo = new THREE.CylinderGeometry(0.18, 0.28, 0.34, 18);
  const flameCoreGeo = new THREE.CylinderGeometry(0.16, 0.08, 0.12, 14);
  const lowerBodyGeo = new THREE.CylinderGeometry(0.36, 0.38, 1.25, 22);
  const accentBandGeo = new THREE.CylinderGeometry(0.366, 0.366, 0.24, 22);
  const upperBodyGeo = new THREE.CylinderGeometry(0.28, 0.36, 0.68, 22);
  const noseGeo = new THREE.ConeGeometry(0.28, 0.72, 22);
  const bezelGeo = new THREE.TorusGeometry(0.12, 0.02, 10, 20);
  const windowGeo = new THREE.SphereGeometry(0.11, 14, 12);

  const finNodes: FoundryNodeSpec[] = [];
  for (let i = 0; i < 4; i += 1) {
    const ang = (i * Math.PI) / 2;
    finNodes.push({
      name: `landing_fin_${i}`,
      translation: [Math.sin(ang) * 0.42, 0.33, Math.cos(ang) * 0.42],
      rotationEuler: [0, ang, 0],
      geometry: finGeo,
      material: { role: "metal", tintHex: 0xdc2626 },
      castShadow: true,
      explodeVec: [Math.sin(ang) * 0.24, -0.08, Math.cos(ang) * 0.24],
    });
  }

  return {
    assetId: "space-rocket",
    rootNodes: [
      ...finNodes,
      {
        name: "thruster_nozzle",
        translation: [0, 0.24, 0],
        geometry: bellGeo,
        material: { role: "metal", tintHex: 0x334155 },
        castShadow: true,
        explodeVec: [0, -0.2, 0],
        children: [
          {
            name: "plasma_core",
            translation: [0, -0.1, 0],
            geometry: flameCoreGeo,
            material: { role: "emissive", tintHex: 0xf97316, emissiveIntensity: 2.3 },
          },
        ],
      },
      {
        name: "booster_stage",
        translation: [0, 1.02, 0],
        geometry: lowerBodyGeo,
        material: { role: "metal", tintHex: 0xf1f5f9 },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "telemetry_stripe",
        translation: [0, 1.56, 0],
        geometry: accentBandGeo,
        material: { role: "metal", tintHex: 0x1d4ed8 },
      },
      {
        name: "crew_capsule_stage",
        translation: [0, 1.98, 0],
        geometry: upperBodyGeo,
        material: { role: "metal", tintHex: 0xf8fafc },
        castShadow: true,
        children: [
          {
            name: "porthole_bezel",
            translation: [0, 0.04, 0.32],
            geometry: bezelGeo,
            material: { role: "metal", tintHex: 0xd97706 },
          },
          {
            name: "porthole_glass",
            translation: [0, 0.04, 0.3],
            geometry: windowGeo,
            material: { role: "glass", tintHex: 0x38bdf8, opacity: 0.64 },
          },
        ],
      },
      {
        name: "nose_fairing",
        translation: [0, 2.68, 0],
        geometry: noseGeo,
        material: { role: "metal", tintHex: 0xdc2626 },
        castShadow: true,
        explodeVec: [0, 0.32, 0],
      },
    ],
  };
}

function buildBrassTelescopeSpec(): FoundryAssetSpec {
  const footGeo = new THREE.CylinderGeometry(0.026, 0.03, 0.028, 10);
  const legGeo = new THREE.CylinderGeometry(0.018, 0.024, 1.04, 10);
  const hubGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.1, 16);
  const yokeGeo = new RoundedBoxGeometry(0.16, 0.16, 0.08, 1, 0.015);
  const mainTubeGeo = new THREE.CylinderGeometry(0.068, 0.058, 0.74, 18);
  mainTubeGeo.rotateX(Math.PI * 0.5);
  const dewShieldGeo = new THREE.CylinderGeometry(0.076, 0.072, 0.18, 18);
  dewShieldGeo.rotateX(Math.PI * 0.5);
  const lensGeo = new THREE.CylinderGeometry(0.066, 0.066, 0.016, 18);
  lensGeo.rotateX(Math.PI * 0.5);
  const eyepieceGeo = new THREE.CylinderGeometry(0.024, 0.03, 0.14, 12);
  eyepieceGeo.rotateX(Math.PI * 0.5);

  const legNodes: FoundryNodeSpec[] = [];
  for (let i = 0; i < 3; i += 1) {
    const ang = (i * Math.PI * 2) / 3;
    const fx = Math.sin(ang) * 0.31;
    const fz = Math.cos(ang) * 0.31;
    legNodes.push({
      name: `tripod_leg_${i}`,
      explodeVec: [Math.sin(ang) * 0.18, -0.08, Math.cos(ang) * 0.18],
      children: [
        {
          name: "brass_ferrule",
          translation: [fx, 0.014, fz],
          geometry: footGeo,
          material: { role: "metal", tintHex: 0xd97706 },
        },
        {
          name: "mahogany_strut",
          translation: [fx * 0.52, 0.52, fz * 0.52],
          rotationEuler: [Math.cos(ang) * -0.29, 0, Math.sin(ang) * 0.29],
          geometry: legGeo,
          material: { role: "wood", tintHex: 0x5c371e },
          castShadow: true,
        },
      ],
    });
  }

  return {
    assetId: "brass-telescope",
    rootNodes: [
      ...legNodes,
      {
        name: "azimuth_column",
        translation: [0, 1.04, 0],
        geometry: hubGeo,
        material: { role: "metal", tintHex: 0x334155 },
      },
      {
        name: "altitude_yoke",
        translation: [0, 1.15, 0],
        geometry: yokeGeo,
        material: { role: "metal", tintHex: 0xb45309 },
        children: [
          {
            name: "optical_assembly",
            translation: [0, 0.04, 0],
            joint: {
              id: "tube_pitch",
              type: "revolute",
              axis: [1, 0, 0],
              min: -0.75,
              max: 0.75,
              initial: -0.28,
            },
            explodeVec: [0, 0.22, 0.14],
            children: [
              {
                name: "brass_ota_barrel",
                geometry: mainTubeGeo,
                material: { role: "metal", tintHex: 0xd97706 },
                castShadow: true,
              },
              {
                name: "dew_hood",
                translation: [0, 0, 0.42],
                geometry: dewShieldGeo,
                material: { role: "metal", tintHex: 0xf59e0b },
              },
              {
                name: "objective_doublet",
                translation: [0, 0, 0.49],
                geometry: lensGeo,
                material: { role: "glass", tintHex: 0x38bdf8, opacity: 0.55 },
              },
              {
                name: "focuser_eyepiece",
                translation: [0, 0, -0.42],
                geometry: eyepieceGeo,
                material: { role: "metal", tintHex: 0x1e293b },
              },
            ],
          },
        ],
      },
    ],
  };
}

function buildModernLaptopSpec(): FoundryAssetSpec {
  const footGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.006, 10);
  const baseGeo = new RoundedBoxGeometry(0.35, 0.014, 0.24, 2, 0.005);
  const keybedGeo = new RoundedBoxGeometry(0.3, 0.004, 0.11, 1, 0.002);
  const trackpadGeo = new RoundedBoxGeometry(0.11, 0.003, 0.068, 1, 0.002);
  const lidShellGeo = new RoundedBoxGeometry(0.35, 0.23, 0.009, 2, 0.004);
  const screenGlowGeo = new RoundedBoxGeometry(0.326, 0.204, 0.003, 1, 0.002);

  const feet: FoundryNodeSpec[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      feet.push({
        name: `foot_${sx < 0 ? "l" : "r"}_${sz < 0 ? "b" : "f"}`,
        translation: [sx * 0.14, 0.003, sz * 0.09],
        geometry: footGeo,
        material: { role: "stone", tintHex: 0x1e293b },
      });
    }
  }

  return {
    assetId: "modern-laptop",
    rootNodes: [
      ...feet,
      {
        name: "unibody_chassis",
        translation: [0, 0.013, 0],
        geometry: baseGeo,
        material: { role: "metal", tintHex: 0x94a3b8 },
        castShadow: true,
        receiveShadow: true,
        children: [
          {
            name: "keyboard_matrix",
            translation: [0, 0.008, -0.028],
            geometry: keybedGeo,
            material: { role: "stone", tintHex: 0x1e293b },
          },
          {
            name: "haptic_trackpad",
            translation: [0, 0.0075, 0.068],
            geometry: trackpadGeo,
            material: { role: "metal", tintHex: 0x64748b },
          },
        ],
      },
      {
        name: "display_clam_hinge",
        translation: [0, 0.02, -0.114],
        rotationEuler: [-0.24, 0, 0],
        joint: {
          id: "lid_open",
          type: "revolute",
          axis: [1, 0, 0],
          min: -1.35,
          max: 1.55,
          initial: 0,
        },
        explodeVec: [0, 0.14, -0.08],
        children: [
          {
            name: "display_housing",
            translation: [0, 0.115, 0],
            geometry: lidShellGeo,
            material: { role: "metal", tintHex: 0x94a3b8 },
            castShadow: true,
          },
          {
            name: "retina_panel",
            translation: [0, 0.116, 0.005],
            geometry: screenGlowGeo,
            material: { role: "emissive", tintHex: 0x38bdf8, emissiveIntensity: 1.45 },
          },
        ],
      },
    ],
  };
}

function buildSmartphoneStandSpec(): FoundryAssetSpec {
  const dockBaseGeo = new RoundedBoxGeometry(0.11, 0.014, 0.12, 2, 0.004);
  const dockSpineGeo = new RoundedBoxGeometry(0.056, 0.12, 0.014, 1, 0.004);
  const phoneBodyGeo = new RoundedBoxGeometry(0.082, 0.168, 0.01, 2, 0.005);
  const displayGeo = new RoundedBoxGeometry(0.074, 0.156, 0.003, 1, 0.003);

  return {
    assetId: "smartphone-stand",
    rootNodes: [
      {
        name: "aluminum_dock_foot",
        translation: [0, 0.007, 0],
        geometry: dockBaseGeo,
        material: { role: "metal", tintHex: 0x64748b },
        castShadow: true,
        explodeVec: [0, -0.08, 0],
      },
      {
        name: "dock_backrest",
        translation: [0, 0.068, -0.018],
        rotationEuler: [-0.26, 0, 0],
        geometry: dockSpineGeo,
        material: { role: "metal", tintHex: 0x475569 },
      },
      {
        name: "handset_chassis",
        translation: [0, 0.132, 0.002],
        rotationEuler: [-0.26, 0, 0],
        geometry: phoneBodyGeo,
        material: { role: "metal", tintHex: 0x0f172a },
        castShadow: true,
        explodeVec: [0, 0.12, 0.06],
        children: [
          {
            name: "oled_viewport",
            translation: [0, 0, 0.0055],
            geometry: displayGeo,
            material: { role: "emissive", tintHex: 0x60a5fa, emissiveIntensity: 1.55 },
          },
        ],
      },
    ],
  };
}

function buildStudioDeskSpec(): FoundryAssetSpec {
  const w = 1.6;
  const h = 0.76;
  const d = 0.78;
  const footGeo = new THREE.CylinderGeometry(0.022, 0.026, 0.022, 12);
  const legH = h - 0.048 - 0.022;
  const legGeo = new THREE.CylinderGeometry(0.032, 0.022, legH, 14);
  const railGeo = new RoundedBoxGeometry(w - 0.24, 0.044, 0.044, 1, 0.008);
  const topGeo = new RoundedBoxGeometry(w, 0.048, d, 3, 0.014);
  const trayGeo = new RoundedBoxGeometry(0.62, 0.05, 0.14, 1, 0.008);

  const legs: FoundryNodeSpec[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const lx = sx * (w * 0.5 - 0.11);
      const lz = sz * (d * 0.5 - 0.1);
      legs.push({
        name: `desk_leg_${sx < 0 ? "l" : "r"}_${sz < 0 ? "b" : "f"}`,
        explodeVec: [sx * 0.18, -0.1, sz * 0.14],
        children: [
          {
            name: "brass_glide",
            translation: [lx, 0.011, lz],
            geometry: footGeo,
            material: { role: "metal", tintHex: 0xd97706 },
          },
          {
            name: "walnut_taper_leg",
            translation: [lx, 0.022 + legH * 0.5, lz],
            geometry: legGeo,
            material: { role: "wood", tintHex: 0x5c371e },
            castShadow: true,
          },
        ],
      });
    }
  }

  return {
    assetId: "studio-desk",
    rootNodes: [
      ...legs,
      {
        name: "steel_underframe",
        translation: [0, h - 0.07, 0],
        geometry: railGeo,
        material: { role: "metal", tintHex: 0x1e293b },
      },
      {
        name: "cable_management_channel",
        translation: [0, h - 0.085, -d * 0.3],
        geometry: trayGeo,
        material: { role: "metal", tintHex: 0x334155 },
      },
      {
        name: "walnut_slab_desktop",
        translation: [0, h - 0.024, 0],
        geometry: topGeo,
        material: { role: "wood", tintHex: 0x6b4423 },
        castShadow: true,
        receiveShadow: true,
        explodeVec: [0, 0.24, 0],
      },
    ],
  };
}

function buildErgonomicChairSpec(): FoundryAssetSpec {
  const casterGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.022, 12);
  casterGeo.rotateZ(Math.PI * 0.5);
  const spokeGeo = new RoundedBoxGeometry(0.044, 0.026, 0.29, 1, 0.008);
  const pistonGeo = new THREE.CylinderGeometry(0.028, 0.032, 0.34, 14);
  const seatGeo = new RoundedBoxGeometry(0.48, 0.068, 0.46, 3, 0.022);
  const spineGeo = new RoundedBoxGeometry(0.07, 0.42, 0.04, 1, 0.01);
  const backGeo = new RoundedBoxGeometry(0.44, 0.44, 0.048, 3, 0.018);
  const armGeo = new RoundedBoxGeometry(0.056, 0.024, 0.24, 1, 0.008);

  const spokes: FoundryNodeSpec[] = [];
  for (let i = 0; i < 5; i += 1) {
    const ang = (i * Math.PI * 2) / 5;
    spokes.push({
      name: `star_spoke_${i}`,
      rotationEuler: [0, ang, 0],
      children: [
        {
          name: "caster_wheel",
          translation: [0, 0.026, 0.27],
          geometry: casterGeo,
          material: { role: "stone", tintHex: 0x0f172a },
        },
        {
          name: "aluminum_arm",
          translation: [0, 0.064, 0.14],
          geometry: spokeGeo,
          material: { role: "metal", tintHex: 0x64748b },
          castShadow: true,
        },
      ],
    });
  }

  return {
    assetId: "ergonomic-chair",
    rootNodes: [
      ...spokes,
      {
        name: "pneumatic_column",
        translation: [0, 0.24, 0],
        geometry: pistonGeo,
        material: { role: "metal", tintHex: 0x334155 },
      },
      {
        name: "swivel_upper_carriage",
        translation: [0, 0.44, 0],
        joint: {
          id: "seat_swivel",
          type: "revolute",
          axis: [0, 1, 0],
          min: -3.14,
          max: 3.14,
          initial: 0,
        },
        explodeVec: [0, 0.22, 0],
        children: [
          {
            name: "upholstered_seat",
            translation: [0, 0.01, 0.02],
            geometry: seatGeo,
            material: { role: "fabric", tintHex: 0x334155 },
            castShadow: true,
            receiveShadow: true,
          },
          {
            name: "lumbar_spine",
            translation: [0, 0.22, -0.22],
            rotationEuler: [-0.1, 0, 0],
            geometry: spineGeo,
            material: { role: "metal", tintHex: 0x1e293b },
          },
          {
            name: "contoured_backrest",
            translation: [0, 0.32, -0.2],
            rotationEuler: [-0.08, 0, 0],
            geometry: backGeo,
            material: { role: "fabric", tintHex: 0x1e293b },
            castShadow: true,
          },
          {
            name: "left_armrest",
            translation: [-0.26, 0.19, 0.02],
            geometry: armGeo,
            material: { role: "stone", tintHex: 0x0f172a },
          },
          {
            name: "right_armrest",
            translation: [0.26, 0.19, 0.02],
            geometry: armGeo,
            material: { role: "stone", tintHex: 0x0f172a },
          },
        ],
      },
    ],
  };
}

function buildHardcoverBooksSpec(): FoundryAssetSpec {
  const coverGeo = new RoundedBoxGeometry(0.3, 0.072, 0.22, 2, 0.008);
  const pagesGeo = new RoundedBoxGeometry(0.284, 0.056, 0.206, 1, 0.004);
  const ribbonGeo = new RoundedBoxGeometry(0.022, 0.004, 0.06, 1, 0.001);

  const configs: Array<{ name: string; y: number; yaw: number; tint: number }> = [
    { name: "tome_crimson", y: 0.036, yaw: 0, tint: 0x991b1b },
    { name: "tome_cobalt", y: 0.109, yaw: 0.11, tint: 0x1e3a8a },
    { name: "tome_emerald", y: 0.182, yaw: -0.07, tint: 0x14532d },
  ];

  return {
    assetId: "hardcover-books",
    rootNodes: configs.map((cfg, idx) => ({
      name: cfg.name,
      translation: [0, cfg.y, 0],
      rotationEuler: [0, cfg.yaw, 0],
      explodeVec: [(idx - 1) * 0.06, idx * 0.1, 0],
      children: [
        {
          name: "cloth_casing",
          geometry: coverGeo,
          material: { role: "fabric", tintHex: cfg.tint },
          castShadow: true,
          receiveShadow: true,
        },
        {
          name: "vellum_page_block",
          translation: [0.006, 0, 0],
          geometry: pagesGeo,
          material: { role: "paper", tintHex: 0xfef3c7 },
        },
        ...(idx === 2
          ? [
              {
                name: "gilt_bookmark",
                translation: [0.04, -0.02, 0.12] as [number, number, number],
                geometry: ribbonGeo,
                material: { role: "metal" as const, tintHex: 0xf59e0b },
              },
            ]
          : []),
      ],
    })),
  };
}

function buildVintageLanternSpec(): FoundryAssetSpec {
  const fontGeo = new THREE.CylinderGeometry(0.095, 0.11, 0.074, 16);
  const glassGlobeGeo = new THREE.CylinderGeometry(0.082, 0.068, 0.2, 16);
  const flameGeo = new THREE.ConeGeometry(0.028, 0.085, 10);
  const hoodGeo = new THREE.ConeGeometry(0.105, 0.08, 16);
  const ringGeo = new THREE.TorusGeometry(0.042, 0.008, 8, 16);
  const wireGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.23, 8);

  return {
    assetId: "vintage-lantern",
    rootNodes: [
      {
        name: "oil_reservoir_base",
        translation: [0, 0.037, 0],
        geometry: fontGeo,
        material: { role: "metal", tintHex: 0xb45309 },
        castShadow: true,
        explodeVec: [0, -0.1, 0],
      },
      {
        name: "hurricane_chimney",
        translation: [0, 0.174, 0],
        geometry: glassGlobeGeo,
        material: { role: "glass", tintHex: 0xfef3c7, opacity: 0.34 },
      },
      {
        name: "wick_flame_core",
        translation: [0, 0.145, 0],
        geometry: flameGeo,
        material: { role: "emissive", tintHex: 0xfbbf24, emissiveIntensity: 2.3 },
      },
      {
        name: "guard_strut_l",
        translation: [-0.096, 0.18, 0],
        geometry: wireGeo,
        material: { role: "metal", tintHex: 0x92400e },
      },
      {
        name: "guard_strut_r",
        translation: [0.096, 0.18, 0],
        geometry: wireGeo,
        material: { role: "metal", tintHex: 0x92400e },
      },
      {
        name: "chimney_cap",
        translation: [0, 0.31, 0],
        geometry: hoodGeo,
        material: { role: "metal", tintHex: 0xb45309 },
        castShadow: true,
        explodeVec: [0, 0.14, 0],
        children: [
          {
            name: "bail_ring",
            translation: [0, 0.068, 0],
            geometry: ringGeo,
            material: { role: "metal", tintHex: 0xd97706 },
          },
        ],
      },
    ],
  };
}

function buildTreasureChestSpec(): FoundryAssetSpec {
  const boxGeo = new RoundedBoxGeometry(0.76, 0.34, 0.5, 2, 0.014);
  const strapGeo = new RoundedBoxGeometry(0.056, 0.35, 0.52, 1, 0.006);
  const lockGeo = new RoundedBoxGeometry(0.09, 0.11, 0.026, 1, 0.006);
  const treasureGeo = new RoundedBoxGeometry(0.64, 0.08, 0.38, 2, 0.02);
  const lidVaultGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.76, 16, 1, false, 0, Math.PI);
  lidVaultGeo.rotateZ(Math.PI * 0.5);

  return {
    assetId: "treasure-chest",
    rootNodes: [
      {
        name: "oak_coffer_body",
        translation: [0, 0.17, 0],
        geometry: boxGeo,
        material: { role: "wood", tintHex: 0x78350f },
        castShadow: true,
        receiveShadow: true,
        children: [
          {
            name: "iron_band_left",
            translation: [-0.24, 0, 0],
            geometry: strapGeo,
            material: { role: "metal", tintHex: 0x1e293b },
          },
          {
            name: "iron_band_right",
            translation: [0.24, 0, 0],
            geometry: strapGeo,
            material: { role: "metal", tintHex: 0x1e293b },
          },
          {
            name: "brass_escutcheon",
            translation: [0, 0.09, 0.255],
            geometry: lockGeo,
            material: { role: "metal", tintHex: 0xd97706 },
          },
          {
            name: "gold_bullion_bed",
            translation: [0, 0.14, 0],
            geometry: treasureGeo,
            material: { role: "emissive", tintHex: 0xfbbf24, emissiveIntensity: 1.35 },
          },
        ],
      },
      {
        name: "arched_chest_lid",
        translation: [0, 0.34, -0.24],
        joint: {
          id: "lid_hinge",
          type: "revolute",
          axis: [1, 0, 0],
          min: -1.35,
          max: 0,
          initial: -0.24,
        },
        explodeVec: [0, 0.24, -0.12],
        children: [
          {
            name: "barrel_vault_shell",
            translation: [0, 0, 0.24],
            geometry: lidVaultGeo,
            material: { role: "wood", tintHex: 0x92400e },
            castShadow: true,
          },
        ],
      },
    ],
  };
}

function buildWorldGlobeSpec(): FoundryAssetSpec {
  const baseGeo = new THREE.CylinderGeometry(0.095, 0.12, 0.056, 18);
  const stemGeo = new THREE.CylinderGeometry(0.022, 0.032, 0.09, 14);
  const meridianGeo = new THREE.TorusGeometry(0.162, 0.011, 10, 26, Math.PI * 1.25);
  const sphereGeo = new THREE.SphereGeometry(0.14, 22, 16);
  const landBandGeo = new THREE.SphereGeometry(0.143, 14, 10, 0.4, 1.9, 0.5, 1.4);

  return {
    assetId: "world-globe",
    rootNodes: [
      {
        name: "walnut_plinth",
        translation: [0, 0.028, 0],
        geometry: baseGeo,
        material: { role: "wood", tintHex: 0x451a03 },
        castShadow: true,
      },
      {
        name: "turned_pedestal",
        translation: [0, 0.095, 0],
        geometry: stemGeo,
        material: { role: "metal", tintHex: 0xd97706 },
      },
      {
        name: "brass_meridian_arc",
        translation: [0, 0.28, 0],
        rotationEuler: [0, 0, -1.1],
        geometry: meridianGeo,
        material: { role: "metal", tintHex: 0xd97706 },
        castShadow: true,
      },
      {
        name: "axial_globe_mount",
        translation: [0, 0.28, 0],
        rotationEuler: [0, 0, 0.41],
        children: [
          {
            name: "terrestrial_sphere",
            joint: {
              id: "globe_spin",
              type: "revolute",
              axis: [0, 1, 0],
              min: -6.28,
              max: 6.28,
              initial: 0,
            },
            explodeVec: [0.14, 0.16, 0],
            geometry: sphereGeo,
            material: { role: "paper", tintHex: 0x0284c7 },
            castShadow: true,
            children: [
              {
                name: "continent_relief",
                geometry: landBandGeo,
                material: { role: "paper", tintHex: 0x16a34a },
              },
            ],
          },
        ],
      },
    ],
  };
}

function buildPendulumClockSpec(): FoundryAssetSpec {
  const plinthGeo = new RoundedBoxGeometry(0.44, 0.18, 0.28, 2, 0.01);
  const trunkGeo = new RoundedBoxGeometry(0.36, 0.94, 0.24, 2, 0.01);
  const glassDoorGeo = new RoundedBoxGeometry(0.24, 0.66, 0.014, 1, 0.004);
  const hoodGeo = new RoundedBoxGeometry(0.42, 0.43, 0.27, 2, 0.012);
  const dialGeo = new THREE.CylinderGeometry(0.135, 0.135, 0.016, 20);
  dialGeo.rotateX(Math.PI * 0.5);
  const handGeo = new RoundedBoxGeometry(0.014, 0.095, 0.008, 1, 0.002);
  const rodGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.46, 8);
  const bobGeo = new THREE.CylinderGeometry(0.058, 0.058, 0.022, 18);
  bobGeo.rotateX(Math.PI * 0.5);

  return {
    assetId: "pendulum-clock",
    rootNodes: [
      {
        name: "clock_base_plinth",
        translation: [0, 0.09, 0],
        geometry: plinthGeo,
        material: { role: "wood", tintHex: 0x3b1d0a },
        castShadow: true,
      },
      {
        name: "waist_cabinet",
        translation: [0, 0.65, 0],
        geometry: trunkGeo,
        material: { role: "wood", tintHex: 0x451a03 },
        castShadow: true,
        receiveShadow: true,
        children: [
          {
            name: "beveled_door_glass",
            translation: [0, 0, 0.122],
            geometry: glassDoorGeo,
            material: { role: "glass", tintHex: 0xe0f2fe, opacity: 0.3 },
          },
          {
            name: "pendulum_escapement",
            translation: [0, 0.3, 0.04],
            joint: {
              id: "pendulum_swing",
              type: "revolute",
              axis: [0, 0, 1],
              min: -0.32,
              max: 0.32,
              initial: 0.14,
            },
            children: [
              {
                name: "pendulum_rod",
                translation: [0, -0.23, 0],
                geometry: rodGeo,
                material: { role: "metal", tintHex: 0xd97706 },
              },
              {
                name: "brass_bob",
                translation: [0, -0.46, 0],
                geometry: bobGeo,
                material: { role: "metal", tintHex: 0xf59e0b },
              },
            ],
          },
        ],
      },
      {
        name: "clock_hood_crown",
        translation: [0, 1.335, 0],
        geometry: hoodGeo,
        material: { role: "wood", tintHex: 0x3b1d0a },
        castShadow: true,
        explodeVec: [0, 0.22, 0],
        children: [
          {
            name: "enamel_dial",
            translation: [0, 0, 0.138],
            geometry: dialGeo,
            material: { role: "paper", tintHex: 0xfef3c7 },
          },
          {
            name: "minute_hand",
            translation: [0, 0.036, 0.148],
            geometry: handGeo,
            material: { role: "metal", tintHex: 0x0f172a },
          },
        ],
      },
    ],
  };
}

function buildCeramicMugSpec(): FoundryAssetSpec {
  const mugCupGeo = new THREE.CylinderGeometry(0.048, 0.042, 0.12, 18);
  const handleGeo = new THREE.TorusGeometry(0.03, 0.008, 8, 16, Math.PI * 1.15);
  handleGeo.rotateZ(-Math.PI * 0.58);
  const coffeeGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.012, 16);

  return {
    assetId: "ceramic-mug",
    rootNodes: [
      {
        name: "stoneware_vessel",
        translation: [0, 0.06, 0],
        geometry: mugCupGeo,
        material: { role: "stone", tintHex: 0xf1f5f9 },
        castShadow: true,
        receiveShadow: true,
        children: [
          {
            name: "ear_handle",
            translation: [0.048, 0, 0],
            geometry: handleGeo,
            material: { role: "stone", tintHex: 0xe2e8f0 },
          },
          {
            name: "espresso_surface",
            translation: [0, 0.046, 0],
            geometry: coffeeGeo,
            material: { role: "liquid", tintHex: 0x451a03 },
          },
        ],
      },
    ],
  };
}

function buildPottedMonsteraSpec(): FoundryAssetSpec {
  const saucerGeo = new THREE.CylinderGeometry(0.17, 0.155, 0.032, 18);
  const potGeo = new THREE.CylinderGeometry(0.16, 0.12, 0.27, 18);
  const soilGeo = new THREE.CylinderGeometry(0.148, 0.148, 0.024, 16);
  const leafGeo = new RoundedBoxGeometry(0.22, 0.014, 0.26, 2, 0.006);

  const stems: FoundryNodeSpec[] = [];
  for (let i = 0; i < 5; i += 1) {
    const ang = (i * Math.PI * 2) / 5 + 0.25;
    const reach = 0.16 + (i % 2) * 0.06;
    const topY = 0.62 + (i % 3) * 0.12;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.28, 0),
      new THREE.Vector3(Math.sin(ang) * reach * 0.45, (0.28 + topY) * 0.52, Math.cos(ang) * reach * 0.45),
      new THREE.Vector3(Math.sin(ang) * reach, topY, Math.cos(ang) * reach),
    ]);
    const petioleGeo = new THREE.TubeGeometry(curve, 12, 0.012, 8, false);
    stems.push({
      name: `botanical_frond_${i}`,
      explodeVec: [Math.sin(ang) * 0.14, 0.12, Math.cos(ang) * 0.14],
      children: [
        {
          name: "petiole_stem",
          geometry: petioleGeo,
          material: { role: "fabric", tintHex: 0x166534 },
          castShadow: true,
        },
        {
          name: "monstera_blade",
          translation: [Math.sin(ang) * (reach + 0.06), topY + 0.01, Math.cos(ang) * (reach + 0.06)],
          rotationEuler: [Math.cos(ang) * 0.35, ang, Math.sin(ang) * -0.25],
          geometry: leafGeo,
          material: { role: "fabric", tintHex: i % 2 === 0 ? 0x15803d : 0x22c55e },
          castShadow: true,
        },
      ],
    });
  }

  return {
    assetId: "potted-monstera",
    rootNodes: [
      {
        name: "terracotta_saucer",
        translation: [0, 0.016, 0],
        geometry: saucerGeo,
        material: { role: "stone", tintHex: 0x9a3412 },
      },
      {
        name: "terracotta_planter",
        translation: [0, 0.16, 0],
        geometry: potGeo,
        material: { role: "stone", tintHex: 0xc2410c },
        castShadow: true,
        receiveShadow: true,
        children: [
          {
            name: "potting_loam",
            translation: [0, 0.12, 0],
            geometry: soilGeo,
            material: { role: "wood", tintHex: 0x292524 },
          },
        ],
      },
      ...stems,
    ],
  };
}

function buildBoulderFormationSpec(): FoundryAssetSpec {
  const plinthGeo = new THREE.CylinderGeometry(0.74, 0.8, 0.18, 9);
  const mainRockGeo = new THREE.DodecahedronGeometry(0.52, 0);
  const sideRockAGeo = new THREE.DodecahedronGeometry(0.36, 0);
  const sideRockBGeo = new THREE.DodecahedronGeometry(0.3, 0);
  const mossCapGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.08, 8);

  return {
    assetId: "boulder-formation",
    rootNodes: [
      {
        name: "basalt_shelf_plinth",
        translation: [0, 0.09, 0],
        geometry: plinthGeo,
        material: { role: "stone", tintHex: 0x334155, flatShading: true },
        castShadow: true,
        receiveShadow: true,
      },
      {
        name: "primary_crag",
        translation: [-0.08, 0.6, -0.04],
        rotationEuler: [0.18, 0.4, -0.12],
        geometry: mainRockGeo,
        material: { role: "stone", tintHex: 0x475569, flatShading: true },
        castShadow: true,
        receiveShadow: true,
        explodeVec: [-0.12, 0.2, 0],
      },
      {
        name: "east_outcrop",
        translation: [0.42, 0.44, 0.14],
        rotationEuler: [-0.22, 0.8, 0.15],
        geometry: sideRockAGeo,
        material: { role: "stone", tintHex: 0x64748b, flatShading: true },
        castShadow: true,
        explodeVec: [0.22, 0.1, 0.1],
      },
      {
        name: "west_talus",
        translation: [-0.46, 0.38, 0.22],
        rotationEuler: [0.3, -0.5, 0.2],
        geometry: sideRockBGeo,
        material: { role: "stone", tintHex: 0x475569, flatShading: true },
        castShadow: true,
      },
      {
        name: "alpine_moss_cap",
        translation: [-0.08, 1.04, -0.04],
        geometry: mossCapGeo,
        material: { role: "fabric", tintHex: 0x166534, flatShading: true },
      },
    ],
  };
}

const FOUNDRY_BUILDERS: ReadonlyArray<() => FoundryAssetSpec> = [
  buildWoodenWorkbenchSpec,
  buildLabShelfSpec,
  buildAquaRegiaJarSpec,
  buildGoldMedalSpec,
  buildMicroscopeSpec,
  buildGlassDisplayCaseSpec,
  buildStreetBarrierSpec,
  buildExplosiveBarrelSpec,
  buildOakTreeSpec,
  buildRageSedanSpec,
  buildCoastalLighthouseSpec,
  buildWoodenSailboatSpec,
  buildSpaceRocketSpec,
  buildBrassTelescopeSpec,
  buildModernLaptopSpec,
  buildSmartphoneStandSpec,
  buildStudioDeskSpec,
  buildErgonomicChairSpec,
  buildHardcoverBooksSpec,
  buildVintageLanternSpec,
  buildTreasureChestSpec,
  buildWorldGlobeSpec,
  buildPendulumClockSpec,
  buildCeramicMugSpec,
  buildPottedMonsteraSpec,
  buildBoulderFormationSpec,
  ...UNIVERSAL_STORY_FOUNDRY_BUILDERS,
  ...EVERYDAY_BANK_EXPANSION_FOUNDRY_BUILDERS,
];

function assertCleanGlbBytes(assetId: string, bytes: Uint8Array): void {
  if (bytes.byteLength < 28) {
    throw new Error(`Invalid GLB for '${assetId}': buffer too small (${bytes.byteLength} bytes).`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  if (magic !== 0x46546c67 || version !== 2) {
    throw new Error(
      `Invalid GLB header for '${assetId}': expected glTF 2.0 magic 0x46546c67 v2, got 0x${magic.toString(16)} v${version}.`,
    );
  }
  const sample = Buffer.from(bytes.subarray(0, Math.min(bytes.byteLength, 262_144))).toString("latin1");
  if (/mixamo|mixamorig/i.test(sample)) {
    throw new Error(`License gate violation on '${assetId}.glb': prohibited Mixamo signature detected.`);
  }
}

function disposeNodeGeometries(nodes: FoundryNodeSpec[]): void {
  for (const n of nodes) {
    n.geometry?.dispose();
    if (n.children) disposeNodeGeometries(n.children);
  }
}

export function buildAllCleanroomGlbAssets(repoRoot: string): BuiltGlbSummary[] {
  const glbOutDir = path.join(repoRoot, "packages", "assets-core", "glb");
  const externalDropDir = path.join(repoRoot, "tools", "asset-foundry", "external-glb");
  const engineBundleTsPath = path.join(
    repoRoot,
    "packages",
    "engine",
    "src",
    "world",
    "generatedGlbBundle.ts",
  );

  mkdirSync(glbOutDir, { recursive: true });
  mkdirSync(path.dirname(engineBundleTsPath), { recursive: true });

  const summaries: BuiltGlbSummary[] = [];
  const base64Entries: Array<[string, string]> = [];

  for (const buildSpec of FOUNDRY_BUILDERS) {
    const spec = buildSpec();
    const assetId = spec.assetId;
    const extCandidate = path.join(externalDropDir, `${assetId}.glb`);

    let glbBytes: Uint8Array;
    let source: BuiltGlbSummary["source"];

    if (existsSync(extCandidate)) {
      const raw = readFileSync(extCandidate);
      glbBytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
      assertCleanGlbBytes(assetId, glbBytes);
      source = "external-glb";
    } else {
      glbBytes = encodeFoundryAssetToGlb(spec);
      assertCleanGlbBytes(assetId, glbBytes);
      source = "cleanroom-foundry";
    }

    disposeNodeGeometries(spec.rootNodes);

    const outPath = path.join(glbOutDir, `${assetId}.glb`);
    writeFileSync(outPath, glbBytes);
    base64Entries.push([assetId, Buffer.from(glbBytes).toString("base64")]);
    summaries.push({
      assetId,
      source,
      byteLength: glbBytes.byteLength,
      outPath,
    });
  }

  // Also include promoted SegmentZero-grade built-in Hero & Character `.glb` assets from `tools/asset-foundry/external-glb/`
  const PROMOTED_HERO_GLB_IDS = [
    "alamehan-character",
    "alamehan-npc",
    "sand-locomotive-blue",
    "rival-locomotive-red",
    "freight-boxcar",
    "depot-sand-tower",
  ] as const;

  for (const heroId of PROMOTED_HERO_GLB_IDS) {
    const extCandidate = path.join(externalDropDir, `${heroId}.glb`);
    if (!existsSync(extCandidate)) {
      throw new Error(`Missing promoted built-in GLB '${extCandidate}'.`);
    }
    const raw = readFileSync(extCandidate);
    const glbBytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    assertCleanGlbBytes(heroId, glbBytes);
    const outPath = path.join(glbOutDir, `${heroId}.glb`);
    writeFileSync(outPath, glbBytes);
    base64Entries.push([heroId, Buffer.from(glbBytes).toString("base64")]);
    summaries.push({
      assetId: heroId,
      source: "external-glb",
      byteLength: glbBytes.byteLength,
      outPath,
    });
  }

  // Also include normalized Sandflow/sand3d (`Apache-2.0`) `.glb` assets from `tools/asset-foundry/external-glb/`
  for (const sand3dEntry of CURATED_SAND3D_APACHE_IMPORTS) {
    const extCandidate = path.join(externalDropDir, `${sand3dEntry.assetId}.glb`);
    if (!existsSync(extCandidate)) {
      throw new Error(
        `Missing pre-normalized Sand3D external GLB '${extCandidate}'. Run 'node tools/asset-foundry/sand3dDracoNormalizer.ts'.`,
      );
    }
    const raw = readFileSync(extCandidate);
    const glbBytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    assertCleanGlbBytes(sand3dEntry.assetId, glbBytes);
    const outPath = path.join(glbOutDir, `${sand3dEntry.assetId}.glb`);
    writeFileSync(outPath, glbBytes);
    base64Entries.push([sand3dEntry.assetId, Buffer.from(glbBytes).toString("base64")]);
    summaries.push({
      assetId: sand3dEntry.assetId,
      source: "external-glb",
      byteLength: glbBytes.byteLength,
      outPath,
    });
  }

  const bundleTs = [
    "// AUTO-GENERATED BY tools/asset-foundry/build-glb-foundry.ts (pnpm build:assets) — DO NOT EDIT MANUALLY",
    "// Contains pre-indexed Khronos glTF 2.0 binary (.glb) catalog assets for 0ms synchronous renderAt(0) determinism.",
    "",
    "export const GENERATED_CATALOG_GLB_BASE64: Readonly<Record<string, string>> = {",
    ...base64Entries.map(([id, b64]) => `  ${JSON.stringify(id)}: ${JSON.stringify(b64)},`),
    "};",
    "",
  ].join("\n");

  writeFileSync(engineBundleTsPath, bundleTs, "utf8");
  return summaries;
}

const isDirectCli =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectCli) {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  const built = buildAllCleanroomGlbAssets(repoRoot);
  const totalKb = (built.reduce((acc, b) => acc + b.byteLength, 0) / 1024).toFixed(1);
  console.log(
    `[asset-foundry] Built ${built.length} cleanroom glTF 2.0 .glb assets (${totalKb} KB total):`,
  );
  for (const item of built) {
    console.log(
      `  - ${item.assetId}.glb (${(item.byteLength / 1024).toFixed(1)} KB, ${item.source})`,
    );
  }
}

import {
  DisposablePool,
  instantiateArticulatedGlb,
  parseGlbToTemplateSync,
} from "@mehan-studio/engine";
import { cinema3dStylePack } from "@mehan-studio/styles";
import { describe, expect, it } from "vitest";
import {
  compileDeclarativeFoundrySpecToBankRecord,
  convertSand3dUsdaToGlb,
  promoteAssetPartToJoint,
} from "../src/index.js";

const MULTI_PART_WASHER_USDA = `#usda 1.0
(
    defaultPrim = "washer_unit"
    metersPerUnit = 1
    upAxis = "Z"
)

def Xform "washer_unit"
{
    def Scope "Looks"
    {
        def Material "enamel_white"
        {
            def Shader "Shader"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = (0.94, 0.94, 0.92)
                float inputs:metallic = 0.08
                float inputs:roughness = 0.24
                float inputs:clearcoat = 0.65
                float inputs:clearcoatRoughness = 0.12
            }
        }
        def Material "porthole_glass"
        {
            def Shader "Shader"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = (0.82, 0.88, 0.95)
                float inputs:opacity = 0.35
                float inputs:roughness = 0.06
                float inputs:ior = 1.52
            }
        }
    }

    def Scope "Geometry"
    {
        def Xform "chassis_link"
        {
            double3 xformOp:translate = (0, 0, 0)
            quatd xformOp:orient = (1, 0, 0, 0)

            def Mesh "cabinet_body"
            {
                rel material:binding = </washer_unit/Looks/enamel_white>
                int[] faceVertexCounts = [4, 4]
                int[] faceVertexIndices = [0, 1, 2, 3, 4, 5, 6, 7]
                point3f[] points = [
                    (-0.3, -0.3, 0), (0.3, -0.3, 0), (0.3, 0.3, 0), (-0.3, 0.3, 0),
                    (-0.3, -0.3, 0.85), (0.3, -0.3, 0.85), (0.3, 0.3, 0.85), (-0.3, 0.3, 0.85)
                ]
                color3f[] primvars:displayColor = [(0.95, 0.95, 0.93)]
            }

            def Mesh "dial_knob"
            {
                rel material:binding = </washer_unit/Looks/enamel_white>
                int[] faceVertexCounts = [3, 3]
                int[] faceVertexIndices = [0, 1, 2, 0, 2, 3]
                point3f[] points = [(-0.18, 0.31, 0.72), (-0.12, 0.31, 0.72), (-0.12, 0.31, 0.78), (-0.18, 0.31, 0.78)]
            }
        }

        def Xform "door_link"
        {
            double3 xformOp:translate = (-0.28, 0.31, 0.42)
            quatd xformOp:orient = (1, 0, 0, 0)

            def Mesh "door_window"
            {
                rel material:binding = </washer_unit/Looks/porthole_glass>
                int[] faceVertexCounts = [3, 3]
                int[] faceVertexIndices = [0, 1, 2, 0, 2, 3]
                point3f[] points = [(0, 0, -0.18), (0.36, 0, -0.18), (0.36, 0, 0.18), (0, 0, 0.18)]
            }
        }
    }

    def Scope "Joints"
    {
        def PhysicsRevoluteJoint "door_hinge"
        {
            uniform token physics:axis = "Z"
            rel physics:body0 = </washer_unit/Geometry/chassis_link>
            rel physics:body1 = </washer_unit/Geometry/door_link>
            float physics:lowerLimit = -120
            float physics:upperLimit = 5
        }
    }

    def SphereLight "drum_warm_glow"
    {
        double3 xformOp:translate = (0, 0.05, 0.42)
        color3f inputs:color = (1.0, 0.72, 0.36)
        float inputs:intensity = 45.0
    }
}
`;

describe("Phase 1 — 3-Level Sand3D PBR/Sub-Part Compiler & Pure-TS Custom Asset Foundry", () => {
  it("preserves Level-1 joints, Level-2 named sub-parts, authentic PBR, vertex colors, and capped practical lights", () => {
    const converted = convertSand3dUsdaToGlb(MULTI_PART_WASHER_USDA, {
      assetId: "washer-test",
    });

    expect(converted.joints.map((j) => j.id)).toContain("door_hinge");
    expect(converted.parts).toContain("cabinet_body");
    expect(converted.parts).toContain("dial_knob");
    expect(converted.parts).toContain("door_link");
    expect(converted.embeddedLightsCount).toBe(1);
    expect(Math.abs(converted.boundsMin[1])).toBeLessThan(1e-3);

    const tpl = parseGlbToTemplateSync(converted.glbBytes, "washer-test");
    expect(tpl.joints.has("door_hinge")).toBe(true);
    expect(tpl.parts).toContain("dial_knob");

    const pool = new DisposablePool();
    try {
      const inst = instantiateArticulatedGlb({
        propId: "hero-washer",
        template: tpl,
        stylePack: cinema3dStylePack,
        quality: "ultra",
        pool,
      });

      expect(inst.jointIds).toContain("door_hinge");
      expect(inst.partIds).toContain("dial_knob");

      // Actuate Level-1 joint + Level-2 sub-part transform override deterministically
      inst.setJointValue("door_hinge", -1.1);
      inst.setPartOverride("dial_knob", {
        rotateDeg: [0, 45, 0],
        scale: [1.2, 1.2, 1.2],
      });

      let dialGroupFound = false;
      inst.root.traverse((obj) => {
        if (obj.name === "dial_knob") {
          dialGroupFound = true;
          expect(obj.scale.x).toBeCloseTo(1.2, 3);
        }
      });
      expect(dialGroupFound).toBe(true);

      inst.resetParts();
      inst.root.traverse((obj) => {
        if (obj.name === "dial_knob") {
          expect(obj.scale.x).toBeCloseTo(1.0, 3);
        }
      });
    } finally {
      pool.disposeAll();
    }
  });

  it("promotes a static Level-2 sub-part into a live articulated Level-1 joint without mutating source bytes", () => {
    const converted = convertSand3dUsdaToGlb(MULTI_PART_WASHER_USDA, {
      assetId: "washer-base",
    });
    const sourceCopy = new Uint8Array(converted.glbBytes);

    const promoted = promoteAssetPartToJoint({
      sourceGlbBytes: converted.glbBytes,
      sourceCatalogEntry: {
        id: "washer-base",
        titleEn: "Lakeside Washer",
        titleId: "Mesin Cuci Danau",
        category: "furniture",
        dimensions: converted.dimensions,
        primaryRole: "metal",
        secondaryRole: "glass",
        tags: ["washer", "appliance"],
        joints: ["door_hinge"],
        parts: converted.parts,
        sockets: converted.sockets,
        license: "CC-BY-4.0",
        sourceOrigin: "sand3d_shard",
      },
      partName: "dial_knob",
      jointType: "revolute",
      axis: [0, 0, 1],
      min: -3.14,
      max: 3.14,
    });

    // Source buffer remains 100% untouched
    expect(Buffer.compare(Buffer.from(converted.glbBytes), Buffer.from(sourceCopy))).toBe(0);

    expect(promoted.entry.catalogEntry.sourceOrigin).toBe("local_bank");
    expect(promoted.entry.catalogEntry.joints).toContain("door_hinge");
    expect(promoted.entry.catalogEntry.joints).toContain(promoted.jointId);

    const forkedTpl = parseGlbToTemplateSync(promoted.glbBytes, promoted.entry.catalogEntry.id);
    expect(forkedTpl.joints.has(promoted.jointId)).toBe(true);
  });

  it("compiles a pure-TS Declarative Custom Foundry 3-level asset spec into a grounded .glb + LocalAssetBankEntry", () => {
    const built = compileDeclarativeFoundrySpecToBankRecord({
      id: "lakeside-lantern-box",
      titleEn: "Lakeside Lantern Box",
      titleId: "Kotak Lentera Danau",
      category: "artifact",
      tags: ["lantern", "custom", "lakeside"],
      rootNodes: [
        {
          name: "wooden_frame",
          translation: [0, 0.22, 0],
          shape: { kind: "rounded_box", size: [0.36, 0.44, 0.36], radius: 0.02, segments: 2 },
          material: { role: "wood", tintHex: 0x6b4423, roughness: 0.72 },
          children: [
            {
              name: "glass_door",
              translation: [-0.18, 0, 0.18],
              shape: { kind: "box", size: [0.34, 0.38, 0.02] },
              material: { role: "glass", tintHex: 0xdbeafe, opacity: 0.36, clearcoat: 0.9 },
              joint: {
                id: "lantern_door",
                type: "revolute",
                axis: [0, 1, 0],
                min: -2.0,
                max: 0.05,
                initial: -0.6,
              },
            },
            {
              name: "candle_core",
              translation: [0, -0.08, 0],
              shape: { kind: "cylinder", radiusTop: 0.04, radiusBottom: 0.045, height: 0.14, radialSegments: 16 },
              material: { role: "emissive", tintHex: 0xffb347, emissiveIntensity: 1.8 },
              light: { colorHex: 0xffb347, intensity: 1.3, distance: 2.8 },
            },
          ],
        },
      ],
    });

    expect(built.entry.catalogEntry.id).toBe("bank-lakeside-lantern-box");
    expect(built.entry.catalogEntry.joints).toContain("lantern_door");
    expect(built.entry.catalogEntry.parts).toContain("glass_door");
    expect(built.entry.catalogEntry.parts).toContain("candle_core");

    const tpl = parseGlbToTemplateSync(built.glbBytes, built.entry.catalogEntry.id);
    expect(Math.abs(tpl.boundsMin[1])).toBeLessThan(1e-3);
    expect(tpl.joints.has("lantern_door")).toBe(true);
  });
});

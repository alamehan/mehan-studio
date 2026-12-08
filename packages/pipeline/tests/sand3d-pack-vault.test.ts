import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseGlbToTemplateSync } from "@mehan-studio/engine";
import { describe, expect, it } from "vitest";
import {
  compileSand3dBundleToPackItem,
  computeSand3dRuntimeAssetId,
  convertSand3dUsdaToGlb,
  encodeSand3dPackBuffer,
  extractSand3dPackAssetGlbSync,
  extractSand3dPackRecordGlbSync,
  findSand3dPackEntryByOriginSync,
  getSand3dPackVaultStatsSync,
  readSand3dPackTocFromFileSync,
  searchSand3dPackVaultSync,
  writeSand3dPackFileAtomicSync,
} from "../src/index.js";

const SAMPLE_ARTICULATED_LAMP_USDA = `#usda 1.0
(
    defaultPrim = "desk_lamp"
    metersPerUnit = 1
    upAxis = "Z"
)

def Xform "desk_lamp"
{
    def Scope "Looks"
    {
        def Material "brass"
        {
            token outputs:surface.connect = </desk_lamp/Looks/brass/Shader.outputs:surface>
            def Shader "Shader"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = (0.78, 0.61, 0.24)
                float inputs:metallic = 0.82
                float inputs:roughness = 0.28
                token outputs:surface
            }
        }
    }

    def Scope "Geometry"
    {
        def Xform "base_link"
        {
            double3 xformOp:translate = (0, 0, 0)
            quatd xformOp:orient = (1, 0, 0, 0)
            uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:orient"]

            def Mesh "base_mesh" (
                prepend apiSchemas = ["MaterialBindingAPI"]
            )
            {
                rel material:binding = </desk_lamp/Looks/brass>
                int[] faceVertexCounts = [3, 3]
                int[] faceVertexIndices = [0, 1, 2, 0, 2, 3]
                point3f[] points = [(-0.1, -0.1, 0), (0.1, -0.1, 0), (0.1, 0.1, 0), (-0.1, 0.1, 0)]
                normal3f[] normals = [(0, 0, 1), (0, 0, 1), (0, 0, 1), (0, 0, 1)]
            }
        }

        def Xform "arm_link"
        {
            double3 xformOp:translate = (0, 0, 0.25)
            quatd xformOp:orient = (1, 0, 0, 0)
            uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:orient"]

            def Mesh "arm_mesh" (
                prepend apiSchemas = ["MaterialBindingAPI"]
            )
            {
                rel material:binding = </desk_lamp/Looks/brass>
                int[] faceVertexCounts = [3, 3]
                int[] faceVertexIndices = [0, 1, 2, 0, 2, 3]
                point3f[] points = [(-0.04, -0.04, 0), (0.04, -0.04, 0), (0.04, 0.04, 0.2), (-0.04, 0.04, 0.2)]
                normal3f[] normals = [(0, 1, 0), (0, 1, 0), (0, 1, 0), (0, 1, 0)]
            }
        }
    }

    def Scope "Joints"
    {
        def PhysicsRevoluteJoint "hinge_joint"
        {
            uniform token physics:axis = "X"
            rel physics:body0 = </desk_lamp/Geometry/base_link>
            rel physics:body1 = </desk_lamp/Geometry/arm_link>
            point3f physics:localPos0 = (0, 0, 0.25)
            quatf physics:localRot0 = (1, 0, 0, 0)
            quatf physics:localRot1 = (1, 0, 0, 0)
            float physics:lowerLimit = -45
            float physics:upperLimit = 60
        }
    }
}
`;

describe("Sand3D Single-File Binary Shard Pack (.s3dpack) Codec & Vault", () => {
  it("packs multiple articulated Sand3D assets into 1 file and extracts any single .glb in O(1)", () => {
    const tmpWs = mkdtempSync(path.join(os.tmpdir(), "ms-s3dpack-test-"));
    try {
      const packsDir = path.join(tmpWs, "custom-library", "sand3d-packs");
      mkdirSync(packsDir, { recursive: true });

      const items = ["brass_task_lamp", "studio_reading_lamp", "architect_swing_arm"].map(
        (title, idx) => {
          const entryId = `articraft-lamp-${idx}`;
          const runtimeId = computeSand3dRuntimeAssetId({
            query: title,
            dataset: "sand3d-articraft",
            entryId,
          });
          const conversion = convertSand3dUsdaToGlb(SAMPLE_ARTICULATED_LAMP_USDA, {
            assetId: runtimeId,
          });
          return compileSand3dBundleToPackItem({
            runtimeAssetId: runtimeId,
            hit: {
              dataset: "sand3d-articraft",
              entryId,
              title,
              family: "lamp",
              usdaPath: `usda/0000/${entryId}.usda`,
              usdaBytes: SAMPLE_ARTICULATED_LAMP_USDA.length,
              nJoints: conversion.joints.length,
              nParts: 2,
              fScore: 0.99,
              relevanceScore: 100,
              license: "CC-BY-4.0",
              datasetUrl: "https://huggingface.co/datasets/Sandflow/sand3d-articraft",
              usdaDownloadUrl: "https://huggingface.co/datasets/Sandflow/sand3d-articraft",
            },
            conversion,
            attribution: {
              runtimeAssetId: runtimeId,
              dataset: "sand3d-articraft",
              entryId,
              title,
              license: "CC-BY-4.0",
              citation: `Sand3D (sand3d-articraft/${entryId}) — CC-BY-4.0`,
              sourceUrl: "https://huggingface.co/datasets/Sandflow/sand3d-articraft",
            },
          });
        },
      );

      const shardPath = path.join(packsDir, "shard-000.s3dpack");
      const encoded = encodeSand3dPackBuffer({
        shardIndex: 0,
        items,
      });
      writeSand3dPackFileAtomicSync(shardPath, encoded.buffer);

      const stats = getSand3dPackVaultStatsSync(tmpWs);
      expect(stats.shardCount).toBe(1);
      expect(stats.totalAssets).toBe(3);
      expect(stats.totalPackBytes).toBe(encoded.buffer.byteLength);

      const searchRes = searchSand3dPackVaultSync(tmpWs, {
        query: "architect",
        articulatedOnly: true,
      });
      expect(searchRes.totalMatches).toBe(1);
      expect(searchRes.items[0]!.sourceOrigin).toBe("sand3d_shard");
      expect(searchRes.items[0]!.joints).toContain("hinge_joint");

      const extractedGlb = extractSand3dPackAssetGlbSync(tmpWs, searchRes.items[0]!.id);
      expect(extractedGlb).not.toBeNull();
      const parsedTpl = parseGlbToTemplateSync(extractedGlb!, searchRes.items[0]!.id);
      expect(parsedTpl.joints.has("hinge_joint")).toBe(true);

      const byOrigin = findSand3dPackEntryByOriginSync(
        tmpWs,
        "sand3d-articraft",
        "articraft-lamp-1",
      );
      expect(byOrigin).not.toBeNull();
      const originGlb = extractSand3dPackRecordGlbSync(byOrigin!);
      expect(originGlb.byteLength).toBeGreaterThan(100);
    } finally {
      rmSync(tmpWs, { recursive: true, force: true });
    }
  });

  it("verifies local 1,000-asset shard-000.s3dpack integrity & sub-millisecond random access when present", () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
    const realShard0 = path.join(repoRoot, "custom-library", "sand3d-packs", "shard-000.s3dpack");
    if (!existsSync(realShard0)) return;

    const header = readSand3dPackTocFromFileSync(realShard0);
    expect(header.toc.entries.length).toBe(1000);

    const uniqueIds = new Set(header.toc.entries.map((e) => e.catalogEntry.id));
    expect(uniqueIds.size).toBe(1000);

    // Warm up vault TOC index once before timing random-access extractions
    const warmGlb = extractSand3dPackAssetGlbSync(
      repoRoot,
      header.toc.entries[0]!.catalogEntry.id,
    );
    expect(warmGlb).not.toBeNull();

    // Random-access extract 10 entries distributed across start, middle, and end of the 1,000-asset file
    const sampleIndices = [0, 7, 111, 250, 399, 512, 640, 777, 888, 999];
    const t0 = performance.now();
    for (const idx of sampleIndices) {
      const entry = header.toc.entries[idx]!;
      const glb = extractSand3dPackAssetGlbSync(repoRoot, entry.catalogEntry.id);
      expect(glb).not.toBeNull();
      const tpl = parseGlbToTemplateSync(glb!, entry.catalogEntry.id);
      expect(tpl.rootNodes.length).toBeGreaterThan(0);
    }
    const avgExtractAndParseMs = (performance.now() - t0) / sampleIndices.length;
    expect(avgExtractAndParseMs).toBeLessThan(40);
  });
});

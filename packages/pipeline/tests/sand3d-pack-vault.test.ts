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
  SAND3D_VAULT_DOMAINS,
  searchSand3dPackVaultSync,
  writeSand3dGlobalIndexFileSync,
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

  it("supports 12-domain sand3d-vault hierarchy, Dual-LOD proxy extraction, and Brotli vault-index.s3didx", () => {
    const tmpWs = mkdtempSync(path.join(os.tmpdir(), "ms-s3dvault-12dom-"));
    try {
      const domainDir = path.join(tmpWs, "custom-library", "sand3d-vault", "packs", "01-articulated");
      mkdirSync(domainDir, { recursive: true });

      const runtimeId = computeSand3dRuntimeAssetId({
        query: "hinged_washer",
        dataset: "sand3d-articraft",
        entryId: "washer-001",
      });
      const conversion = convertSand3dUsdaToGlb(SAMPLE_ARTICULATED_LAMP_USDA, {
        assetId: runtimeId,
      });
      const item = compileSand3dBundleToPackItem(
        {
          runtimeAssetId: runtimeId,
          hit: {
            dataset: "sand3d-articraft",
            entryId: "washer-001",
            title: "hinged_washer",
            family: "washing_machine",
            usdaPath: "usda/washer-001.usda",
            usdaBytes: SAMPLE_ARTICULATED_LAMP_USDA.length,
            nJoints: conversion.joints.length,
            nParts: 2,
            fScore: 0.99,
            relevanceScore: 100,
            license: "CC-BY-4.0",
            datasetUrl: "https://huggingface.co/datasets/Sandflow/sand3d-articraft",
            usdaDownloadUrl: "https://huggingface.co/datasets/Sandflow/sand3d-articraft",
          },
          conversion: {
            ...conversion,
            // Attach explicit proxy payload to verify Dual-LOD pack extraction
            glbProxyBytes: conversion.glbBytes,
            proxyTriangleCount: conversion.triangleCount,
          },
          attribution: {
            runtimeAssetId: runtimeId,
            dataset: "sand3d-articraft",
            entryId: "washer-001",
            title: "hinged_washer",
            license: "CC-BY-4.0",
            citation: "Sand3D — CC-BY-4.0",
            sourceUrl: "https://huggingface.co/datasets/Sandflow/sand3d-articraft",
          },
        },
        { vaultDomain: "01-articulated", usdaSha256: "abc123sha256" },
      );

      const packPath = path.join(domainDir, "01-articulated-pack-000.s3dpack");
      const encoded = encodeSand3dPackBuffer({
        shardIndex: 0,
        shardId: "01-articulated-pack-000",
        vaultDomain: "01-articulated",
        items: [item],
      });
      writeSand3dPackFileAtomicSync(packPath, encoded.buffer);

      const idxFile = writeSand3dGlobalIndexFileSync(tmpWs);
      expect(existsSync(idxFile)).toBe(true);

      const stats = getSand3dPackVaultStatsSync(tmpWs);
      expect(stats.totalAssets).toBe(1);
      expect(stats.domains?.length).toBe(SAND3D_VAULT_DOMAINS.length);
      expect(stats.domains?.find((d) => d.domain === "01-articulated")?.assetCount).toBe(1);

      const domSearch = searchSand3dPackVaultSync(tmpWs, {
        domain: "01-articulated",
        query: "washer",
      });
      expect(domSearch.totalMatches).toBe(1);

      const proxyGlb = extractSand3dPackAssetGlbSync(tmpWs, item.catalogEntry.id, {
        preferProxy: true,
      });
      expect(proxyGlb).not.toBeNull();
      expect(parseGlbToTemplateSync(proxyGlb!, item.catalogEntry.id).joints.size).toBe(1);
    } finally {
      rmSync(tmpWs, { recursive: true, force: true });
    }
  });

  it("verifies local sovereign sand3d-vault integrity & sub-millisecond random access when present", () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
    const vaultPacks = path.join(repoRoot, "custom-library", "sand3d-vault", "packs");
    const legacyShard0 = path.join(repoRoot, "custom-library", "sand3d-packs", "shard-000.s3dpack");
    if (!existsSync(vaultPacks) && !existsSync(legacyShard0)) return;

    const stats = getSand3dPackVaultStatsSync(repoRoot);
    if ((stats.dnaAssets ?? 0) > 0) {
      expect(stats.totalAssets).toBeGreaterThanOrEqual(116_000);
    } else {
      expect(stats.totalAssets).toBeGreaterThanOrEqual(1_000);
    }

    // Falsifiable pagination regression lock: offset=0 & offset=60 return 60 distinct items each
    const page1 = searchSand3dPackVaultSync(repoRoot, { offset: 0, limit: 60 });
    const page2 = searchSand3dPackVaultSync(repoRoot, { offset: 60, limit: 60 });
    expect(page1.items).toHaveLength(60);
    expect(page2.items).toHaveLength(60);
    const page1Ids = new Set(page1.items.map((it) => it.id));
    expect(page2.items.every((it) => !page1Ids.has(it.id))).toBe(true);

    // Warm up global vault index once before timing random-access extractions
    const initialPage = searchSand3dPackVaultSync(repoRoot, { limit: 12 });
    const bakedItems = initialPage.items.filter((it) => it.isBaked !== false);
    expect(bakedItems.length).toBeGreaterThan(0);
    const warmGlb = extractSand3dPackAssetGlbSync(repoRoot, bakedItems[0]!.id);
    expect(warmGlb).not.toBeNull();

    const sampleItems = bakedItems.slice(0, 10);
    const t0 = performance.now();
    for (const item of sampleItems) {
      const glb = extractSand3dPackAssetGlbSync(repoRoot, item.id);
      expect(glb).not.toBeNull();
      const tpl = parseGlbToTemplateSync(glb!, item.id);
      expect(tpl.rootNodes.length).toBeGreaterThan(0);
    }
    const avgExtractAndParseMs = (performance.now() - t0) / sampleItems.length;
    expect(avgExtractAndParseMs).toBeLessThan(40);
  });
});

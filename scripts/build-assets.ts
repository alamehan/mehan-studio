import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCatalogIndex } from "@mehan-studio/assets-core";
import { buildAllCleanroomGlbAssets } from "../tools/asset-foundry/build-glb-foundry.ts";

const isDirectCli =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectCli) {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const outPath = path.join(repoRoot, "packages", "assets-core", "catalog-index.json");
  const index = buildCatalogIndex();
  writeFileSync(outPath, `${JSON.stringify(index, null, 2)}\n`, "utf8");

  const glbSummaries = buildAllCleanroomGlbAssets(repoRoot);
  const totalGlbKb = (
    glbSummaries.reduce((acc, item) => acc + item.byteLength, 0) / 1024
  ).toFixed(1);

  console.log(
    `[build:assets] Generated catalog-index.json (${index.props.length} props, ${index.costumes.length} costumes, ${index.stemPacks.length} stems, ${index.sfx.length} sfx) + ${glbSummaries.length} cleanroom .glb assets (${totalGlbKb} KB)`,
  );
}

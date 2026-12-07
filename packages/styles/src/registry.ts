import type { StylePackManifest } from "@mehan-studio/schema";
import type { StylePackDefinition } from "./defineStylePack.js";
import { cinema3dStylePack } from "./packs/cinema-3d/index.js";
import { illustrated2dStylePack } from "./packs/illustrated-2d/index.js";
import { inkStorybookStylePack } from "./packs/ink-storybook/index.js";
import { pixelDioramaStylePack } from "./packs/pixel-diorama/index.js";
import { whiteboxLabStylePack } from "./packs/whitebox-lab/index.js";

export const BUILTIN_STYLE_PACKS: readonly StylePackDefinition[] = [
  cinema3dStylePack,
  illustrated2dStylePack,
  inkStorybookStylePack,
  pixelDioramaStylePack,
  whiteboxLabStylePack,
];

export class StylePackRegistry {
  private readonly packs = new Map<string, StylePackDefinition>();

  constructor(initialPacks: readonly StylePackDefinition[] = BUILTIN_STYLE_PACKS) {
    for (const pack of initialPacks) {
      this.packs.set(pack.manifest.id, pack);
    }
  }

  register(pack: StylePackDefinition): void {
    this.packs.set(pack.manifest.id, pack);
  }

  has(styleId: string): boolean {
    return this.packs.has(styleId);
  }

  get(styleId: string): StylePackDefinition {
    const found = this.packs.get(styleId);
    if (!found) {
      throw new Error(
        `Unknown styleId '${styleId}'. Registered StylePacks: ${[...this.packs.keys()].join(", ")}`,
      );
    }
    return found;
  }

  listManifests(): StylePackManifest[] {
    return [...this.packs.values()].map((p) => p.manifest);
  }

  listIds(): string[] {
    return [...this.packs.keys()];
  }
}

export const defaultStyleRegistry = new StylePackRegistry();

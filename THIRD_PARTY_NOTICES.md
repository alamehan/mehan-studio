# Third-Party Notices

**Mehan Studio** (`@mehan-studio/*`) is commercial software distributed under the Mehan Studio Single-Seat Engine License and incorporates or adapts permissive open-source software, fonts, and open/public-domain (`CC0-1.0` / `CC-BY-4.0`) assets listed below. This ledger is maintained statically in source control and never mutated at runtime.

---

## 1. UI Foundation & Open Typefaces (`Mehan Design System`)
- **Mehan Design System (`@mehan/portable`, `@mehan/dna`, `@mehan/astryx`)** — Copyright (c) M. Raihan Rafiiful Allaam (`@alamehan`). Licensed under the MIT License.
- **Meta Astryx (`@astryxdesign/core` token & palette inspiration)** — Copyright (c) Meta Platforms, Inc. and affiliates. Licensed under the MIT License.
- **React & React DOM (`react`, `react-dom`)** — Copyright (c) Meta Platforms, Inc. and affiliates. Licensed under the MIT License.
- **Zustand (`zustand`)** — Copyright (c) Paul Henschel and contributors. Licensed under the MIT License.
- **Lucide (`lucide-react`)** — Copyright (c) Cole Bemis and Lucide Contributors. Licensed under the ISC License.
- **Bundled Typefaces (`packages/ui/vendor/fonts/`)** — Licensed under the SIL Open Font License 1.1 (`OFL-1.1`):
  - **Bricolage Grotesque** — Copyright (c) Mathieu Triay (`OFL-1.1`).
  - **Figtree** — Copyright (c) Erik Kennedy (`OFL-1.1`).
  - **Fraunces** — Copyright (c) Undercase Type (`OFL-1.1`).
  - **Geist Mono** — Copyright (c) Vercel, Inc. (`OFL-1.1`).

## 2. 3D Stage, Stylized Shaders & Deterministic Physics
- **Three.js (`three`)** — Copyright (c) Three.js Authors. Licensed under the MIT License.
- **Postprocessing (`postprocessing`)** — Copyright (c) Raoul van Rüschen and pmndrs contributors. Licensed under the MIT License.
- **Three-BVH-CSG (`three-bvh-csg` & `three-mesh-bvh`)** — Copyright (c) Garrett Johnson. Licensed under the MIT License.
- **EZ-Tree (`@dgreenheck/ez-tree`)** — Copyright (c) Dan Greenheck. Licensed under the MIT License.
- **Meshoptimizer (`meshoptimizer`)** — Copyright (c) Arseny Kapoulkine. Licensed under the MIT License.
- **Jolt Physics (`jolt-physics`)** — Copyright (c) Jorrit Rouwe. Licensed under the MIT License.
- **Adapted Stylized Shader & Procedural Rigging Patterns** — Clean-room adaptations inspired by `mromidev/claude-animated-shorts` (MIT License) and `thuann-vn/claude-3d-animated-shorts` procedural math patterns (MIT License; zero Adobe Mixamo `.glb`/`.fbx` assets included).

## 3. Schemas, Compiler, Media Streaming & Verification
- **Zod (`zod`)** — Copyright (c) Colin McDonnell. Licensed under the MIT License.
- **esbuild (`esbuild`)** — Copyright (c) Evan Wallace. Licensed under the MIT License.
- **TypeScript (`typescript`)** — Copyright (c) Microsoft Corporation. Licensed under the Apache License 2.0 (`Apache-2.0`).
- **Mediabunny (`mediabunny`)** — Copyright (c) Vanilagy and contributors. Licensed under the Mozilla Public License 2.0 (`MPL-2.0`, unmodified library consumption; zero `@mediabunny/aac-encoder` LGPL extensions used).
- **Playwright (`playwright`, `@playwright/test`)** — Copyright (c) Microsoft Corporation. Licensed under the Apache License 2.0 (`Apache-2.0`).
- **Vitest (`vitest`)** — Copyright (c) Anthony Fu, Matias Capeletto, and contributors. Licensed under the MIT License.

## 4. Optional Local Voice, Forced Alignment & Public-Domain Assets
- **ONNX Runtime Web (`onnxruntime-web`)** — Copyright (c) Microsoft Corporation. Licensed under the MIT License.
- **CMU Pronouncing Dictionary (`cmu-pronouncing-dictionary`)** — Copyright (c) Carnegie Mellon University & Titus Wormer (`words/cmu-pronouncing-dictionary`). Licensed under the ISC / BSD-style permissive license.
- **Kokoro Neural TTS (`hexgrad/Kokoro-82M` / `onnx-community/Kokoro-82M-v1.0-ONNX`)** — Licensed under the Apache License 2.0 (`Apache-2.0`; zero `espeak-ng` GPL or `sharp` LGPL dependencies).
- **Phonon (`@blixt/phonon` / `gradium/phonon-31m-en`)** — Licensed under the Apache License 2.0 (`Apache-2.0`). *(Note: `phonon-40m-*` CC-BY-NC checkpoints are strictly excluded).*
- **Pronunciation Scoring (`pronunciation-scoring`)** — Copyright (c) James Belanger. Licensed under the MIT License.
- **Sherpa-ONNX (`sherpa-onnx` WASM)** — Copyright (c) Next-gen Kaldi (`k2-fsa`) contributors. Licensed under the Apache License 2.0 (`Apache-2.0`).
- **Sand3D Modeling Engine & Bundled Example Meshes (`Sandflow/sand3d`)** — Copyright (c) Sand.ai (`Sandflow`). Licensed under the Apache License 2.0 (`Apache-2.0`); normalized offline `.glb` example meshes (`sand3d-*`) are pre-compiled into `@mehan-studio/assets-core`.
- **Sand3D Open 3D Asset Library (`Sandflow/sand3d-*` via sovereign local `sand3d-vault` & optional Hub delta-sync)** — Copyright (c) Sand.ai (`Sandflow`). Licensed under Creative Commons Attribution 4.0 International (`CC-BY-4.0`); vault sync and local hydration automatically maintain attribution metadata in `custom-library/sand3d-vault/attribution.json` (and `custom-library/sand3d/attribution.json`).
- **Curated Public-Domain Audio & 3D Packs** — Sourced exclusively from verified `CC0-1.0` collections (`Poly Haven`, `Quaternius`, `Kenney`, `KayKit`, `BigSoundBank`) and clean-room procedural geometry generators.

## 5. Optional Unshipped Local Workstation Vault Toolchain (`custom-library/sand3d-vault/toolchain/`)
- **Never Bundled or Distributed in `release/*.tgz`:** Creators who optionally bootstrap an isolated Python `.venv` inside git-ignored `custom-library/sand3d-vault/toolchain/.venv` to mirror Columnar Parquet DNA (`pyarrow` / `urllib3` / `zstandard`, `Apache-2.0` / `MIT` / `BSD-3-Clause`) or compile `Sandflow/sand3d-*` (`CC-BY-4.0`) Python programs (`sand3d`, `Apache-2.0`) into `.glb` assets via `scripts/sand3d-local-compiler.py` invoke their own locally installed `bpy` (Blender Python Module, `GPL-3.0-or-later`) strictly as a separate OS child process over `stdio` JSON-RPC IPC (`0` linking and `0` binary redistribution inside Mehan Studio packages or commercial release bundles).

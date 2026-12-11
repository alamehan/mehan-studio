<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme-header-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/readme-header-light.svg" />
    <img alt="Mehan Studio" src="./assets/readme-header-light.svg" width="100%" />
  </picture>

  <p>
    <strong>English</strong> · <a href="./README.id.md">Bahasa Indonesia →</a>
    &nbsp;&nbsp;·&nbsp;&nbsp;
    <a href="https://alamehan.github.io/mehan-studio/"><strong>Open the studio</strong></a> ·
    <a href="./docs/MASTER-PLAN.md">Master plan</a>
  </p>
</div>

> A personal 3D animated-film studio: write an idea, let any AI plan it, review the shots, export the MP4.

## What it is

Mehan Studio turns a story idea into a short 3D animated film in the browser. A chat AI (any one, pasted by hand, or an agent) writes a compact film plan; the studio stages it with characters, sets, cameras, voice, captions and music, shows a still of every shot for review, and exports an MP4 on the device.

- **Web first:** the whole studio runs on GitHub Pages; films live in the browser's storage, with an optional sync to a private GitHub repo.
- **Turbo on a PC:** `mstudio node` lets the Owner's PC render and use the local asset vault.
- **One flow:** the Director's Desk (Idea → Plan → Review → Export); the Studio and the Asset Library for detailed work.

The plan, decisions and phase status live in [docs/MASTER-PLAN.md](./docs/MASTER-PLAN.md).

## Develop

Requires Node.js 22 and pnpm 11.

```bash
pnpm install
pnpm build
pnpm dev          # local studio on http://127.0.0.1:4321
pnpm build:web    # static app in dist-web/ (GitHub Pages)

# gates
pnpm sync:ds --check
pnpm typecheck
pnpm test
pnpm check:licenses   # inventory of packages, models and runtime hosts
pnpm test:e2e         # Playwright; golden path: tests/e2e/golden-path.spec.ts
```

### Packages

| Package | Role |
| :--- | :--- |
| `@mehan-studio/schema` | Zod contracts for films, scenes, assets and settings; generated JSON Schemas |
| `@mehan-studio/engine` | three.js stage (`StageRuntime.renderAt(t)`), rigs, cameras, captions, world kit |
| `@mehan-studio/pipeline` | Film direction, voice and alignment, sound, Sand3D and asset compilers |
| `@mehan-studio/assets-core` | Built-in GLB props, motion presets and the asset catalog |
| `@mehan-studio/styles` | Visual style packs |
| `@mehan-studio/ui` | Vendored Mehan Design System and UI primitives |
| `@mehan-studio/studio` | The React studio (Desk, Studio, Asset Library) and both backends |
| `@mehan-studio/cli` | `mstudio` CLI, local server, MCP server, MP4 probe |
| `@mehan-studio/sdk-sandbox` | Typed sandbox API for custom props and beats |

## Licence

Personal project; all rights reserved by the author. See [LICENSE](./LICENSE) and [Third-Party Notices](./THIRD_PARTY_NOTICES.md).

Made by **[M. Raihan Rafiiful Allaam (@alamehan)](https://alamehan.github.io)**.

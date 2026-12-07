# Mehan Design System — AI Agent Contract (Mode B: Portable / `@mehan-studio/ui`)

This workspace vendors **Mehan Design System v1.1.1** into `packages/ui/vendor/` (`pnpm sync:ds`) and wraps its tactile 7-role Porcelain + Royal Blue physics inside `@mehan-studio/ui` (`ms-*` / `mh-*`).

## Non-Negotiable UI & UX Rules

1. **Zero Raw Unstyled HTML Controls:** Never render bare `<button>`, `<input>`, `<select>`, or `<textarea>` tags without `@mehan-studio/ui` primitives (`Button`, `IconButton`, `PanelToggleButton`, `SplitButton`, `Select`, `ChoiceTiles`, `VisualTile`, `Slider`, `ColorSwatch`, `EmptyState`) or official `ms-*` / `mh-*` control classes with `:focus-visible` ring support.
2. **Borderless 7-Role Material Physics ("No Outlines"):** Surfaces separate via background tone steps (`paper -> surface -> tray -> well -> socket`) and directional shadows (`--mds-shadow-panel`, `--mds-shadow-well`, `--mds-shadow-raised`, `--mds-shadow-primary`). Never draw `1px solid` or `dashed` wireframe boxes around cards or empty states.
3. **Calm Monochrome-to-Primary Visual Forms (`D-57`):** Closed `ChoiceTiles` / `VisualTile` schematics stay calm monochrome (`--mds-ink-2`) and shift to primary accent (`--mds-primary-text` + `--mds-selected-ring`) **only** when selected (`aria-checked="true"`). Focus ring (`--mds-focus-ring`) must stay distinct from selection ring (`--mds-selected-ring`).
4. **Pure Floating 2.5D Empty States & `<= 2` Actions (`D-58`):** Empty rooms and preview stages use floating `tfscene: 1` 2.5D kinetic SVG vignettes (`<EmptyState>`) with zero dashed dropzone borders (reserved strictly for actual file-upload zones) and at most 2 action controls (consolidating `3+` exports into `<SplitButton>`).
5. **Zero-Outer-Scroll `100dvh` Flex-Chain (`D-32` / `D-59`):** Desktop studio frames use pure `100dvh` flex chains with unbroken `min-height: 0` on scrollable rails (never brittle `calc(100dvh - 56px)` math) and release cleanly on `<861px` mobile width, `<=559px` height (`200%` zoom), and `@media print`.
6. **Automated Verification:** Run `pnpm sync:ds --check` and `node ../mehan-design-system/bin/mehan.mjs doctor packages` before shipping UI changes.

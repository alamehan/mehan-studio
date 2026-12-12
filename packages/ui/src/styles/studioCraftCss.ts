/**
 * Canonical `@alamehan` Flagship Studio Craft CSS (`portfolio-v5` D-32..D-58 Parity).
 *
 * Enforces:
 * - Borderless 7-Role Porcelain + Royal Blue material physics ("No Outlines")
 * - Focus != Selection (`--mds-focus-ring` high-contrast ink vs `--mds-selected-ring` primary blue)
 * - Adaptive Light/Dark `--tfe-*` tokens for `tfscene: 1` 2.5D kinetic empty-state vignettes
 * - `100dvh` Desktop Studio Flex-Chain (`0px` outer document scroll on >=861x560, clean release on mobile/zoom)
 * - Unrounded `.ms-scroll-body` inside elevated borderless panels, dialogs, and drawers
 * - Single-line controls, `36px` right-padded custom `<Select>` triggers, and 3D dome `<Slider>` rails
 */
export const STUDIO_CRAFT_CSS = /* css */ `
/* Every studio token is an alias of the vendored Mehan DS token (one source: design-system.css,
   which also switches light and dark). Never define a colour, shadow or font here. */
:root {
  --mds-font-ui: var(--mh-font-body), ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --mds-font-display: var(--mh-font-display), var(--mh-font-body), ui-sans-serif, system-ui, sans-serif;
  --mds-font-mono: var(--mh-font-mono), ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;

  --mds-paper: var(--mh-paper);
  --mds-surface: var(--mh-surface);
  --mds-surface-subtle: var(--mh-tray);
  --mds-surface-float: var(--mh-float);
  --mds-tray: var(--mh-tray);
  --mds-well: var(--mh-well);
  --mds-well-hover: var(--mh-well-hover);
  --mds-hover: var(--mh-well);
  --mds-socket: var(--mh-socket);
  --mds-line: var(--mh-line);
  --mds-line-strong: var(--mh-line-strong);

  --mds-ink: var(--mh-ink);
  --mds-ink-2: var(--mh-ink-2);
  --mds-ink-3: var(--mh-ink-3);
  --mds-ink-disabled: var(--mh-ink-disabled);
  --mds-inverse: var(--mh-inverted);
  --mds-on-inverse: var(--mh-on-inverted);

  --mds-primary: var(--mh-accent);
  --mds-primary-hover: var(--mh-accent);
  --mds-primary-pressed: var(--mh-accent);
  --mds-primary-soft: var(--mh-accent-soft);
  --mds-primary-soft-2: var(--mh-accent-muted);
  --mds-primary-line: var(--mh-accent);
  --mds-primary-text: var(--mh-accent-text);
  --mds-on-primary: var(--mh-on-accent);
  --mds-primary-fill: var(--mh-primary-grad);
  --mds-primary-fill-hover: var(--mh-primary-grad-hover);

  --mds-info: var(--mh-info);
  --mds-info-fill: var(--mh-info);
  --mds-info-soft: var(--mh-info-soft);
  --mds-success: var(--mh-success);
  --mds-success-fill: var(--mh-success);
  --mds-success-soft: var(--mh-success-soft);
  --mds-warning: var(--mh-warning);
  --mds-warning-fill: var(--mh-warning);
  --mds-warning-soft: var(--mh-warning-soft);
  --mds-danger: var(--mh-danger);
  --mds-danger-fill: var(--mh-danger-fill);
  --mds-danger-soft: var(--mh-danger-soft);

  --mds-raised: var(--mh-raised-grad);
  --mds-knob: var(--mh-knob-grad);

  --mds-shadow-well: var(--mh-shadow-well);
  --mds-shadow-socket: var(--mh-shadow-socket);
  --mds-shadow-raised: var(--mh-shadow-raised);
  --mds-shadow-raised-hover: var(--mh-shadow-raised-hover);
  --mds-shadow-pressed: var(--mh-shadow-pressed);
  --mds-shadow-panel: var(--mh-shadow-card);
  --mds-shadow-float: var(--mh-shadow-float);
  --mds-shadow-overlay: var(--mh-shadow-modal);
  --mds-shadow-knob: var(--mh-shadow-knob);
  --mds-shadow-primary: var(--mh-shadow-primary);
  --mds-shadow-primary-pressed: var(--mh-shadow-primary-pressed);
  --mds-shadow-tray: var(--mh-shadow-tray);

  --mds-focus-ring: var(--mh-focus-ring);
  --mds-selected-ring: var(--mh-selected-ring);

  --mds-r-xs: 5px;
  --mds-r-sm: var(--mh-r-sm);
  --mds-r-md: var(--mh-r-md);
  --mds-r-lg: var(--mh-r-lg);
  --mds-r-xl: var(--mh-r-lg);
  --mds-r-2xl: var(--mh-r-xl);
  --mds-r-pill: 999px;

  --mds-h-xs: 28px;
  --mds-h-sm: var(--mh-ctrl-sm);
  --mds-h: var(--mh-ctrl-md);
  --mds-h-lg: var(--mh-ctrl-lg);

  --tfe-shadow: var(--mh-scene-shadow);
  --tfe-card-bg: var(--mh-scene-card-bg);
  --tfe-card-sub: var(--mh-scene-card-sub);
  --tfe-glass-fill: var(--mh-scene-glass-fill);
  --tfe-glass-edge: var(--mh-scene-glass-edge);
  --tfe-ink: var(--mh-scene-ink);
  --tfe-line: var(--mh-scene-card-edge);
}

:root[data-theme="dark"] {
  color-scheme: dark;
}

*, *::before, *::after {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  background: var(--mds-paper);
  color: var(--mds-ink);
  font: 400 var(--mh-font-base, 14px)/1.5 var(--mds-font-ui);
  -webkit-font-smoothing: antialiased;
}

/* Neutralize legacy portable borders globally ("No Outlines") */
.mh-card, .mh-tray, .mh-empty, .mh-workspace, .mh-ws-pane, .mh-canvas-stage {
  border: 0 !important;
}

/* Pause ambient SVG animations whenever a modal/drawer scrim is open (D-54) */
body.ms-modal-open svg * {
  animation-play-state: paused !important;
}

/* =========================================================================
   1. 100dvh Flagship App Shell & Single-Line 52px TopBar (D-32, D-35)
   ========================================================================= */
.ms-app {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  background: var(--mds-paper);
  color: var(--mds-ink);
}

@media (min-width: 861px) and (min-height: 560px) {
  .ms-app {
    height: 100dvh;
    overflow: hidden;
  }
}

.ms-topbar {
  min-height: 52px;
  flex: none;
  padding: 0 14px;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  grid-template-areas: "brand nav actions";
  align-items: center;
  gap: 14px;
  background: var(--mds-surface);
  box-shadow: 0 1px 0 var(--mds-line);
  position: sticky;
  top: 0;
  z-index: 30;
  min-width: 0;
}

.ms-topbar-left {
  grid-area: brand;
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.ms-brand-link {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  border: 0;
  background: transparent;
  padding: 0;
  color: inherit;
  cursor: pointer;
}

.ms-brand-name {
  font: 800 15.5px/1 var(--mds-font-display);
  letter-spacing: -0.025em;
  color: var(--mds-ink);
  white-space: nowrap;
}

.ms-topbar-nav {
  grid-area: nav;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow-x: auto;
  scrollbar-width: none;
}
.ms-topbar-nav::-webkit-scrollbar {
  display: none;
}

.ms-topbar-right {
  grid-area: actions;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 7px;
  min-width: 0;
}

@media (max-width: 860px) {
  .ms-topbar {
    min-height: 0;
    padding: 6px 10px 0;
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-areas:
      "brand actions"
      "nav nav";
    row-gap: 4px;
    column-gap: 8px;
  }
  .ms-topbar-left {
    gap: 6px;
  }
  .ms-brand-name {
    font-size: 13px;
  }
  .ms-topbar-right {
    gap: 5px;
  }
  .ms-topbar-nav {
    justify-content: flex-start;
    margin: 0 -10px;
    padding: 0 10px;
    box-shadow: 0 -1px 0 var(--mds-line);
  }
  .ms-hide-mobile {
    display: none !important;
  }
}

/* =========================================================================
   2. Tabs, Buttons, Segmented, Switch, Kbd & Badges
   ========================================================================= */
.ms-mono {
  font-family: var(--mds-font-mono);
  font-variant-numeric: tabular-nums;
}

/* Focus != Selection: Focus is crisp neutral ink, Selection is primary blue */
.ms-reset-btn:focus-visible,
.ms-swatch-btn:focus-visible,
.ms-inline-edit-trigger:focus-visible,
.ms-gizmo-pill:focus-visible,
.ms-select-trigger:focus-visible,
.ms-option:focus-visible,
.ms-choice:focus-visible,
.ms-entity-row:focus-visible,
.ms-slider:focus-visible {
  outline: none;
  box-shadow: var(--mds-focus-ring) !important;
}

.ms-reset-btn {
  border: 0;
  border-radius: var(--mds-r-xs);
  background: transparent;
  color: var(--mds-ink-3);
  padding: 2px;
  cursor: pointer;
  display: inline-grid;
  place-items: center;
  transition: background 120ms ease, color 120ms ease;
}
.ms-reset-btn:hover {
  background: var(--mds-hover);
  color: var(--mds-ink);
}
.ms-swatch-btn {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 0;
  cursor: pointer;
  transition: transform 140ms cubic-bezier(.34,1.56,.64,1), box-shadow 140ms ease;
}
.ms-swatch-btn:hover {
  transform: scale(1.08);
}
.ms-inline-edit-trigger {
  border: 0;
  border-radius: var(--mds-r-xs);
  background: transparent;
  padding: 2px 4px;
  margin: -2px -4px;
  text-align: left;
  cursor: pointer;
  color: var(--mds-ink);
  font-size: 12.5px;
  line-height: 1.45;
  overflow-wrap: anywhere;
  transition: background 120ms ease;
}
.ms-inline-edit-trigger:hover {
  background: var(--mds-hover);
}
.ms-gizmo-pill {
  height: 28px;
  padding: 0 10px;
  border-radius: var(--mds-r-pill);
  border: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: 600 11.5px/1 var(--mds-font-ui);
  color: var(--mh-on-inverted);
  background: color-mix(in srgb, var(--mh-inverted) 76%, transparent);
  backdrop-filter: blur(8px);
  box-shadow: var(--mh-shadow-float);
  touch-action: none;
  user-select: none;
}

/* =========================================================================
   3. Visual Forms: TextField, Textarea, Custom Select, ChoiceTiles & Slider
   ========================================================================= */
.ms-eyebrow {
  font: 700 10.5px/1.2 var(--mds-font-ui);
  text-transform: uppercase;
  letter-spacing: 0.055em;
  color: var(--mds-ink-3);
}

/* Custom Portaled Select (36px reserved right chevron inset — zero text collision) */
.ms-select-trigger {
  position: relative;
  width: 100%;
  height: var(--mds-h);
  padding: 0 34px 0 11px;
  border: 0;
  border-radius: var(--mds-r-md);
  background: var(--mds-well);
  box-shadow: var(--mds-shadow-well);
  color: var(--mds-ink);
  font: 500 12.5px/1 var(--mds-font-ui);
  display: flex;
  align-items: center;
  text-align: left;
  cursor: pointer;
  min-width: 0;
  transition: background 140ms ease;
}
.ms-select-trigger.is-compact {
  height: var(--mds-h-sm);
  border-radius: var(--mds-r-sm);
  font-size: 12px;
}
.ms-select-trigger:hover:not(:disabled) {
  background: var(--mds-well-hover);
}
.ms-select-value {
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ms-select-chevron {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--mds-ink-3);
  pointer-events: none;
  transition: transform 140ms ease;
}
.ms-select-trigger[aria-expanded="true"] .ms-select-chevron {
  transform: translateY(-50%) rotate(180deg);
}

.ms-listbox-portal {
  position: fixed;
  z-index: 130;
  padding: 5px;
  border-radius: var(--mds-r-lg);
  background: var(--mds-surface-float);
  box-shadow: var(--mds-shadow-float);
  max-height: 248px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.ms-option {
  width: 100%;
  min-height: 32px;
  padding: 5px 9px;
  border: 0;
  border-radius: var(--mds-r-sm);
  background: transparent;
  color: var(--mds-ink-2);
  font: 500 12.5px/1.3 var(--mds-font-ui);
  display: grid;
  grid-template-columns: minmax(0, 1fr) 16px;
  align-items: center;
  gap: 8px;
  text-align: left;
  cursor: pointer;
}
.ms-option:hover,
.ms-option.is-highlighted {
  background: var(--mds-hover);
  color: var(--mds-ink);
}
.ms-option[aria-selected="true"] {
  background: var(--mds-primary-soft);
  color: var(--mds-primary-text);
  font-weight: 650;
}

/* Monochrome Schematic ChoiceTiles & Zero-Shift VisualTile (D-57) */
.ms-choice-grid {
  display: grid;
  gap: 6px;
  min-width: 0;
}
.ms-choice {
  position: relative;
  border: 0;
  border-radius: var(--mds-r-md);
  background: var(--mds-raised);
  box-shadow: var(--mds-shadow-raised);
  color: var(--mds-ink-2);
  padding: 7px 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  cursor: pointer;
  min-width: 0;
  text-align: center;
  transition: background 140ms ease, color 140ms ease, box-shadow 140ms ease;
}
.ms-choice.is-inline {
  flex-direction: row;
  padding: 5px 9px;
  height: var(--mds-h-sm);
  gap: 6px;
}
.ms-choice:hover {
  color: var(--mds-ink);
  box-shadow: var(--mds-shadow-raised-hover);
}
.ms-choice.is-selected {
  background: var(--mds-primary-soft);
  color: var(--mds-primary-text);
  box-shadow: inset 0 0 0 2px var(--mds-primary-line);
}
.ms-choice-label {
  font: 650 11px/1.2 var(--mds-font-ui);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

.ms-visual-tile {
  position: relative;
  width: 100%;
  border: 0;
  border-radius: var(--mds-r-xl);
  background: var(--mds-surface);
  box-shadow: var(--mds-shadow-panel);
  padding: 12px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 9px;
  text-align: left;
  cursor: pointer;
  color: var(--mds-ink);
  transition: box-shadow 150ms ease, background 150ms ease;
}
.ms-visual-tile:hover {
  box-shadow: var(--mds-shadow-float);
}
.ms-visual-tile.is-selected {
  background: color-mix(in srgb, var(--mds-primary-soft) 45%, var(--mds-surface));
  box-shadow: 0 0 0 2px var(--mds-primary-line), var(--mds-shadow-panel);
}
.ms-visual-tile-media {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 10;
  border-radius: var(--mds-r-md);
  overflow: hidden;
  background: var(--mds-well);
}
.ms-visual-tile-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.ms-visual-tile-check {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--mds-primary-fill);
  color: var(--mds-on-primary);
  box-shadow: var(--mds-shadow-primary);
  opacity: 0;
  transform: scale(0.82);
  transition: opacity 140ms ease, transform 140ms cubic-bezier(.34,1.56,.64,1);
}
.ms-visual-tile:not(.is-selected) .ms-visual-tile-check {
  opacity: 0;
  transform: scale(0.82);
  transition: none;
}
.ms-visual-tile.is-selected .ms-visual-tile-check {
  opacity: 1;
  transform: scale(1);
}

/* Precision Pointer-Captured 3D Ceramic Dome Slider */
.ms-slider {
  position: relative;
  height: 24px;
  width: 100%;
  cursor: pointer;
  touch-action: none;
  user-select: none;
}
.ms-slider-track {
  position: absolute;
  left: 0;
  right: 0;
  top: 9px;
  height: 6px;
  border-radius: var(--mds-r-pill);
  background: var(--mds-socket);
  box-shadow: var(--mds-shadow-socket);
}
.ms-slider-fill {
  position: absolute;
  left: 0;
  top: 9px;
  height: 6px;
  border-radius: var(--mds-r-pill);
  background: var(--mh-primary-grad);
  pointer-events: none;
}
.ms-slider-knob {
  position: absolute;
  top: 2px;
  width: 20px;
  height: 20px;
  margin-left: -10px;
  border-radius: 50%;
  background: var(--mds-knob);
  box-shadow: var(--mds-shadow-knob);
  pointer-events: none;
  transition: transform 120ms ease;
}
.ms-slider-knob::after {
  content: "";
  position: absolute;
  left: 9px;
  top: 6px;
  width: 2px;
  height: 8px;
  border-radius: var(--mds-r-pill);
  background: var(--mds-primary);
}
.ms-slider:hover .ms-slider-knob,
.ms-slider.is-dragging .ms-slider-knob {
  transform: scale(1.08);
}

/* =========================================================================
   4. 100dvh Studio Workspace Layout, Panels & Unrounded Scroll Bodies
   ========================================================================= */
.ms-studio-shell {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.ms-studio-toolbar {
  flex: none;
  min-height: 44px;
  padding: 5px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  background: color-mix(in srgb, var(--mds-surface) 82%, var(--mds-paper));
  box-shadow: 0 1px 0 var(--mds-line);
  min-width: 0;
}
.ms-studio-grid {
  flex: 1 1 0;
  min-height: 0;
  padding: 10px 12px 12px;
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr) 356px;
}
.ms-studio-grid.is-right-collapsed {
  grid-template-columns: minmax(0, 1fr);
}

.ms-panel {
  background: var(--mds-surface);
  border-radius: var(--mds-r-xl);
  box-shadow: var(--mds-shadow-panel);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-width: 0;
  min-height: 0;
}
.ms-panel-head {
  flex: none;
  padding: 10px 12px 9px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  box-shadow: 0 1px 0 var(--mds-line);
}
.ms-panel-title {
  font: 700 12.5px/1.3 var(--mds-font-ui);
  color: var(--mds-ink);
}

/* Unrounded Scroll Body — No rounded surface ever scrolls itself! (D-32) */
.ms-scroll-body {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  border-radius: 0;
  padding: 11px 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ms-section-divider {
  height: 1px;
  background: var(--mds-line);
  margin: 2px 0;
  flex: none;
}

.ms-tray-group {
  background: var(--mds-tray);
  box-shadow: var(--mds-shadow-tray);
  border-radius: var(--mds-r-lg);
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ms-entity-row {
  width: 100%;
  min-height: 34px;
  padding: 0 9px;
  border: 0;
  border-radius: var(--mds-r-sm);
  background: transparent;
  color: var(--mds-ink-2);
  font: 600 12.5px/1.2 var(--mds-font-ui);
  display: flex;
  align-items: center;
  gap: 8px;
  text-align: left;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.ms-entity-row:hover {
  background: var(--mds-hover);
  color: var(--mds-ink);
}
.ms-entity-row.is-active {
  background: var(--mds-primary-soft);
  color: var(--mds-primary-text);
}

.ms-stage-col {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  min-height: 0;
}

.ms-stage-card {
  flex: 1 1 0;
  min-height: 0;
  background: var(--mds-surface);
  border-radius: var(--mds-r-xl);
  box-shadow: var(--mds-shadow-panel);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  overflow: hidden;
}

.ms-stage-well {
  flex: 1 1 0;
  min-height: 240px;
  border-radius: var(--mds-r-lg);
  background: var(--mds-well);
  box-shadow: var(--mds-shadow-well);
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px;
  overflow: hidden;
}
.ms-stage-canvas-root {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ms-stage-well::before {
  content: "";
  position: absolute;
  inset: 0;
  background-image: radial-gradient(var(--mds-line-strong) 1px, transparent 1px);
  background-size: 18px 18px;
  opacity: 0.55;
  pointer-events: none;
}

@media (max-width: 860px), (max-height: 559px) {
  .ms-studio-toolbar {
    padding: 6px 10px;
    flex-wrap: wrap;
  }
  .ms-studio-shell,
  .ms-studio-grid,
  .ms-studio-grid.is-right-collapsed {
    flex: none;
    min-height: auto;
    display: flex;
    flex-direction: column;
  }
  .ms-studio-grid,
  .ms-studio-grid.is-right-collapsed {
    padding: 8px 10px 24px;
    gap: 12px;
  }
  .ms-stage-col {
    order: -1;
  }
  .ms-stage-card,
  .ms-stage-canvas-root {
    flex: none;
    min-height: auto;
    overflow: visible;
  }
  .ms-stage-well {
    flex: none;
    min-height: 330px;
  }
  .ms-panel {
    flex: none;
    min-height: auto;
    overflow: visible;
  }
  .ms-scroll-body {
    flex: none;
    min-height: auto;
    overflow: visible;
  }
}

/* Secondary Workspace Scroll Shell (Asset Library & Empty Hero) */
.ms-page-scroll {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  border-radius: 0;
  padding: 18px 20px 36px;
}
.ms-page-inner {
  max-width: 1240px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.ms-page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.ms-page-head h2 {
  font: 800 22px/1.2 var(--mds-font-display);
  letter-spacing: -0.025em;
  color: var(--mds-ink);
  margin: 0 0 4px;
}
.ms-page-head p {
  font: 400 13.5px/1.45 var(--mds-font-ui);
  color: var(--mds-ink-3);
  margin: 0;
}

.ms-assets-shell {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 10px 12px 12px;
  overflow: hidden;
}

.ms-assets-3zone {
  flex: 1 1 0;
  min-height: 0;
  display: grid;
  grid-template-columns: 254px minmax(0, 1fr) minmax(364px, 424px);
  gap: 12px;
  align-items: stretch;
}

.ms-pillar-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 3px;
  padding: 3px;
  border-radius: var(--mds-r-md);
  background: var(--mds-well);
  box-shadow: var(--mds-shadow-well);
}

.ms-pillar-tab {
  border: 0;
  border-radius: calc(var(--mds-r-md) - 2px);
  background: transparent;
  color: var(--mds-ink-2);
  padding: 6px 4px;
  font: 650 11.25px/1.2 var(--mds-font-ui);
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  cursor: pointer;
  min-width: 0;
  transition: background 120ms ease, color 120ms ease, box-shadow 120ms ease;
}
.ms-pillar-tab:hover {
  color: var(--mds-ink);
  background: var(--mds-hover);
}
.ms-pillar-tab.is-active {
  background: var(--mds-surface);
  color: var(--mds-primary-text);
  box-shadow: var(--mds-shadow-tray);
}
.ms-pillar-tab span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.ms-stage-viewport {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: var(--mds-shadow-well);
  cursor: grab;
  touch-action: none;
  user-select: none;
  background: var(--mds-well);
}
.ms-stage-viewport.is-dragging {
  cursor: grabbing;
}
.ms-stage-viewport.is-fullscreen {
  position: fixed;
  inset: 0;
  z-index: 950;
  width: 100vw;
  height: 100dvh;
  aspect-ratio: auto;
  border-radius: 0;
  box-shadow: none;
}

.ms-stage-hud-top {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 10px;
  z-index: 4;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  pointer-events: none;
}
.ms-stage-hud-top > * {
  pointer-events: auto;
}

.ms-stage-hud-bottom {
  position: absolute;
  bottom: 8px;
  left: 8px;
  right: 8px;
  z-index: 4;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
  pointer-events: none;
}
.ms-stage-hud-pill {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: var(--mds-r-pill);
  background: color-mix(in srgb, var(--mds-surface) 82%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: var(--mh-shadow-float);
}
.ms-stage-hud-btn {
  border: 0;
  background: transparent;
  color: var(--mds-ink-2);
  font: 650 10.5px/1 var(--mds-font-ui);
  padding: 5px 7px;
  border-radius: var(--mds-r-pill);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  cursor: pointer;
  transition: background 110ms ease, color 110ms ease;
}
.ms-stage-hud-btn:hover {
  background: var(--mds-hover);
  color: var(--mds-ink);
}
.ms-stage-hud-btn.is-active {
  background: var(--mds-primary-soft);
  color: var(--mds-primary-text);
}

.ms-surface-motion-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px 10px;
  border-radius: var(--mds-r-md);
  background: var(--mds-surface-subtle);
  box-shadow: var(--mds-shadow-tray);
}

.ms-assets-zone {
  min-width: 0;
  min-height: 0;
  background: var(--mds-surface);
  border-radius: var(--mds-r-xl);
  box-shadow: var(--mds-shadow-panel);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.ms-assets-zone-head {
  flex: none;
  padding: 11px 12px 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  box-shadow: 0 1px 0 var(--mds-line);
}

.ms-assets-zone-scroll {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  padding: 10px 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ms-domain-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.ms-domain-btn {
  width: 100%;
  min-height: 33px;
  padding: 5px 9px;
  border: 0;
  border-radius: var(--mds-r-sm);
  background: transparent;
  color: var(--mds-ink-2);
  font: 600 12.25px/1.25 var(--mds-font-ui);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  text-align: left;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}
.ms-domain-btn:hover {
  background: var(--mds-hover);
  color: var(--mds-ink);
}
.ms-domain-btn.is-active {
  background: var(--mds-primary-soft);
  color: var(--mds-primary-text);
  font-weight: 700;
}
.ms-domain-btn-label {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.ms-domain-btn-label span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ms-domain-count {
  flex: none;
  font: 600 10.5px/1 var(--mds-font-mono);
  color: var(--mds-ink-3);
  padding: 3px 6px;
  border-radius: var(--mds-r-pill);
  background: var(--mds-well);
}
.ms-domain-btn.is-active .ms-domain-count {
  background: color-mix(in srgb, var(--mds-primary-line) 20%, transparent);
  color: var(--mds-primary-text);
}

.ms-asset-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 204px), 1fr));
  gap: 9px;
  align-content: start;
}

.ms-asset-card {
  width: 100%;
  border: 0;
  border-radius: var(--mds-r-md);
  background: var(--mds-surface-subtle);
  box-shadow: var(--mds-shadow-tray);
  padding: 10px 11px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 9px;
  text-align: left;
  cursor: pointer;
  color: var(--mds-ink);
  transition: transform 130ms ease, background 130ms ease, box-shadow 130ms ease;
}
.ms-asset-card:hover {
  background: var(--mds-hover);
  transform: translateY(-1px);
}
.ms-asset-card.is-active {
  background: var(--mds-primary-soft);
  box-shadow: var(--mds-selected-ring);
}

.ms-asset-icon-tile {
  width: 28px;
  height: 28px;
  border-radius: var(--mds-r-sm);
  background: var(--mds-well);
  color: var(--mds-ink-2);
  display: inline-grid;
  place-items: center;
  flex: none;
}
.ms-asset-icon-tile.is-saved {
  background: var(--mds-success-soft);
  color: var(--mds-success);
}
.ms-asset-icon-tile.is-articulated {
  background: var(--mds-primary-soft);
  color: var(--mds-primary-text);
}

.ms-import-dropzone {
  border-radius: var(--mds-r-lg);
  background: var(--mds-well);
  box-shadow: var(--mds-shadow-well);
  padding: 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.ms-import-dropzone.is-dragging {
  background: var(--mds-primary-soft);
  box-shadow: var(--mds-selected-ring);
}

@media (max-width: 980px), (max-height: 559px) {
  .ms-assets-shell {
    flex: none;
    min-height: auto;
    overflow: visible;
    padding: 8px 10px 24px;
  }
  .ms-assets-3zone {
    flex: none;
    min-height: auto;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .ms-assets-zone {
    flex: none;
    min-height: auto;
    overflow: visible;
  }
  .ms-assets-zone-scroll {
    flex: none;
    min-height: auto;
    max-height: 360px;
    overflow-y: auto;
  }
  .ms-assets-stage-zone .ms-assets-zone-scroll {
    max-height: none;
    overflow: visible;
  }
}

.ms-assets-split-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(350px, 0.85fr);
  gap: 16px;
  align-items: start;
}
@media (max-width: 920px) {
  .ms-assets-split-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.ms-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  align-items: start;
}
.ms-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  align-items: start;
}
.ms-grid-4 {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  align-items: stretch;
}
@media (max-width: 1080px) {
  .ms-grid-4 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .ms-grid-3 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 680px) {
  .ms-page-scroll {
    padding: 14px 12px 28px;
  }
  .ms-grid-2,
  .ms-grid-3,
  .ms-grid-4 {
    grid-template-columns: minmax(0, 1fr);
  }
}

.ms-crew-steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.ms-crew-step {
  height: 20px;
  padding: 0 7px;
  border-radius: var(--mds-r-pill);
  background: var(--mds-well);
  color: var(--mds-ink-3);
  font: 600 10.5px/1 var(--mds-font-ui);
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.ms-crew-step.is-active {
  background: var(--mds-primary-soft);
  color: var(--mds-primary-text);
}
.ms-crew-step.is-done {
  background: var(--mds-success-soft);
  color: var(--mds-success);
}

.ms-quick-chips {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.ms-details {
  background: var(--mds-well);
  border-radius: var(--mds-r-md);
  padding: 7px 10px;
  font-size: 12px;
}
.ms-details summary {
  cursor: pointer;
  font-weight: 600;
  color: var(--mds-ink-2);
  user-select: none;
}
.ms-details[open] summary {
  margin-bottom: 6px;
  color: var(--mds-ink);
}

.ms-progress-bar {
  flex: none;
  height: 3px;
  width: 100%;
  background: var(--mds-well);
  overflow: hidden;
}
.ms-progress-fill {
  height: 100%;
  background: var(--mds-primary-fill);
  transition: width 120ms linear;
}

.ms-toast-stack {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 120;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: min(360px, calc(100vw - 32px));
}
.ms-toast {
  background: var(--mds-inverse);
  color: var(--mds-on-inverse);
  padding: 10px 14px;
  border-radius: var(--mds-r-lg);
  box-shadow: var(--mds-shadow-float);
  font: 550 12.5px/1.4 var(--mds-font-ui);
  animation: ms-pop-in 160ms cubic-bezier(.22,1,.36,1);
}

/* =========================================================================
   5. Overlays: Dialog & Drawer (D-54 Escape, Backdrop, X Close, ScrollBody)
   ========================================================================= */
.ms-scrim {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: rgba(15, 12, 10, 0.46);
  backdrop-filter: blur(3px);
  display: grid;
  place-items: center;
  padding: 16px;
  animation: ms-fade-in 160ms cubic-bezier(.22,1,.36,1);
}
.ms-dialog-surface {
  width: min(520px, 100%);
  max-height: min(88dvh, 720px);
  background: var(--mds-surface-float);
  color: var(--mds-ink);
  border-radius: var(--mds-r-2xl);
  box-shadow: var(--mds-shadow-overlay);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: ms-pop-in 180ms cubic-bezier(.22,1,.36,1);
}
.ms-drawer-scrim {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: rgba(15, 12, 10, 0.36);
  backdrop-filter: blur(2px);
  display: flex;
  justify-content: flex-end;
  animation: ms-fade-in 160ms cubic-bezier(.22,1,.36,1);
}
.ms-drawer-surface {
  width: min(460px, 100vw);
  height: 100dvh;
  background: var(--mds-surface-float);
  color: var(--mds-ink);
  border-radius: var(--mds-r-2xl) 0 0 var(--mds-r-2xl);
  box-shadow: var(--mds-shadow-overlay);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: ms-slide-in 200ms cubic-bezier(.22,1,.36,1);
}
@media (max-width: 520px) {
  .ms-drawer-surface {
    border-radius: 0;
  }
}
.ms-overlay-head {
  flex: none;
  padding: 14px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  box-shadow: 0 1px 0 var(--mds-line);
}
.ms-overlay-title {
  font: 800 16px/1.25 var(--mds-font-display);
  letter-spacing: -0.02em;
}
.ms-overlay-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  border-radius: 0;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* =========================================================================
   5b. Progressive Disclosure (Mehan DS v1.1 Ch.01 & Ch.02):
       Tier 2 Popover, Tier 3 Collapsible (>= 40px trigger), & Multi-Scene Strip
   ========================================================================= */
.ms-popover-anchor {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}
.ms-popover-panel {
  position: absolute;
  top: calc(100% + 6px);
  z-index: 65;
  min-width: 248px;
  max-width: min(340px, calc(100vw - 24px));
  padding: 12px;
  border-radius: var(--mds-r-lg);
  background: var(--mds-surface-float);
  box-shadow: var(--mds-shadow-overlay);
  display: flex;
  flex-direction: column;
  gap: 10px;
  animation: ms-pop-in 130ms ease-out;
}
.ms-popover-panel.is-align-end {
  right: 0;
}
.ms-popover-panel.is-align-start {
  left: 0;
}

.ms-collapsible {
  display: flex;
  flex-direction: column;
  border-radius: var(--mds-r-md);
  background: var(--mds-surface-subtle);
  box-shadow: var(--mds-shadow-tray);
}
.ms-collapsible-trigger {
  min-height: 40px;
  width: 100%;
  border: 0;
  border-radius: var(--mds-r-md);
  background: transparent;
  color: var(--mds-ink);
  padding: 6px 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  cursor: pointer;
  font: 650 12.5px/1.25 var(--mds-font-ui);
  text-align: left;
}
.ms-collapsible-trigger:hover {
  background: var(--mds-hover);
}
.ms-collapsible-trigger:focus-visible {
  outline: none;
  box-shadow: var(--mds-focus-ring);
}
.ms-collapsible-chevron {
  flex-shrink: 0;
  color: var(--mds-ink-3);
  transition: transform 150ms ease;
}
.ms-collapsible.is-open .ms-collapsible-chevron {
  transform: rotate(180deg);
}
.ms-collapsible-body {
  padding: 4px 10px 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* Anti-Card-Wall Divided Beat List (Mehan DS v1.1 Ch.01) */
.ms-divided-list {
  display: flex;
  flex-direction: column;
}
.ms-beat-row {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 10px 2px;
}
.ms-beat-row + .ms-beat-row {
  box-shadow: inset 0 1px 0 var(--mds-line);
}

/* Multi-Scene Act Strip (Adegan 1 -> Adegan 2 -> ...) */
.ms-scene-strip {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
  padding: 2px;
}
.ms-scene-strip::-webkit-scrollbar {
  display: none;
}
.ms-scene-pill {
  height: 30px;
  border: 0;
  border-radius: var(--mds-r-sm);
  padding: 0 10px;
  background: var(--mds-well);
  color: var(--mds-ink-2);
  box-shadow: var(--mds-shadow-well);
  font: 650 12px/1 var(--mds-font-ui);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  cursor: pointer;
  flex-shrink: 0;
}
.ms-scene-pill:hover {
  background: var(--mds-well-hover);
  color: var(--mds-ink);
}
.ms-scene-pill.is-active {
  background: var(--mds-primary-soft);
  color: var(--mds-primary-text);
  box-shadow: inset 0 0 0 1.5px var(--mds-primary-line);
}
.ms-scene-pill:focus-visible {
  outline: none;
  box-shadow: var(--mds-focus-ring);
}
.ms-scene-num {
  display: inline-grid;
  place-items: center;
  width: 17px;
  height: 17px;
  border-radius: 999px;
  font: 700 10.5px/1 var(--mds-font-mono);
  background: color-mix(in srgb, var(--mds-ink) 9%, transparent);
}
.ms-scene-pill.is-active .ms-scene-num {
  background: var(--mds-primary-line);
  color: var(--mds-on-primary);
}

/* =========================================================================
   6. tficon: 2 Hover-Only Emblem & tfscene: 1 2.5D Kinetic Empty State
   ========================================================================= */
.ms-mark-tile {
  flex: none;
  cursor: pointer;
}
.ms-mark-tile .ms-mark-clap,
.ms-mark-tile .ms-mark-lens,
.ms-mark-tile .ms-mark-ring {
  animation-play-state: paused;
}
.ms-brand-link:hover .ms-mark-clap,
.ms-brand-link:hover .ms-mark-lens,
.ms-brand-link:hover .ms-mark-ring,
.ms-mark-tile:hover .ms-mark-clap,
.ms-mark-tile:hover .ms-mark-lens,
.ms-mark-tile:hover .ms-mark-ring {
  animation-play-state: running;
}

.ms-empty-hero {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 36px 20px;
  gap: 10px;
}
.ms-empty-scene {
  width: min(336px, 100%);
  aspect-ratio: 2 / 1;
  margin-bottom: 4px;
}
.ms-empty-hero h3 {
  font: 800 21px/1.25 var(--mds-font-display);
  letter-spacing: -0.025em;
  color: var(--mds-ink);
  margin: 0;
}
.ms-empty-hero p {
  font: 400 13.5px/1.5 var(--mds-font-ui);
  color: var(--mds-ink-3);
  max-width: 390px;
  margin: 0 0 6px;
}

@media (min-width: 820px) {
  .ms-audition-sticky-pane {
    position: sticky;
    top: 12px;
  }
}

@keyframes ms-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes ms-pop-in {
  from { opacity: 0; transform: translateY(6px) scale(0.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes ms-slide-in {
  from { transform: translateX(24px); opacity: 0.6; }
  to { transform: translateX(0); opacity: 1; }
}

.ms-visually-hidden {
  position: absolute !important;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

/* ── Director's Desk: four human steps from an idea to a film ───────────────── */
.ms-desk {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  padding: 20px 22px 40px;
}
.ms-desk-inner {
  max-width: 760px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.ms-desk-head {
  margin-bottom: 2px;
}
.ms-desk-rail {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.ms-desk-rail-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 10px 12px;
  border: 0;
  border-radius: var(--mds-r-lg);
  background: var(--mds-surface);
  box-shadow: var(--mds-shadow-raised);
  color: var(--mds-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.ms-desk-rail-item:hover {
  background: var(--mds-hover);
}
.ms-desk-rail-item:focus-visible {
  outline: none;
  box-shadow: var(--mds-focus-ring);
}
.ms-desk-rail-item[aria-current="step"] {
  box-shadow: var(--mds-selected-ring), var(--mds-shadow-raised);
}
.ms-desk-num {
  flex: none;
  width: 26px;
  height: 26px;
  border-radius: var(--mds-r-pill);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font: 750 12.5px/1 var(--mds-font-ui);
  background: var(--mds-well);
  color: var(--mds-ink-2);
}
.ms-desk-rail-item[aria-current="step"] .ms-desk-num {
  background: var(--mds-primary-fill);
  color: var(--mds-on-primary);
}
.ms-desk-rail-item.is-done .ms-desk-num {
  background: var(--mds-success-soft);
  color: var(--mds-success);
}
.ms-desk-rail-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.ms-desk-rail-title {
  font: 700 13px/1.25 var(--mds-font-ui);
  color: var(--mds-ink);
}
.ms-desk-rail-hint {
  font: 400 11.5px/1.3 var(--mds-font-ui);
  color: var(--mds-ink-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ms-desk-card {
  background: var(--mds-surface);
  border-radius: var(--mds-r-xl);
  box-shadow: var(--mds-shadow-panel);
  padding: 18px 20px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  scroll-margin-top: 12px;
}
.ms-desk-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.ms-desk-card-head h3 {
  margin: 2px 0 0;
  font: 750 17px/1.3 var(--mds-font-display);
  letter-spacing: -0.015em;
  color: var(--mds-ink);
  display: flex;
  align-items: center;
  gap: 8px;
}
.ms-desk-card p,
.ms-desk-text {
  margin: 0;
  font: 400 13px/1.5 var(--mds-font-ui);
  color: var(--mds-ink-2);
}
.ms-desk-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: flex-end;
  min-width: 0;
}
.ms-desk-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  min-width: 0;
}
.ms-desk-callout {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  padding: 10px 12px;
  border-radius: var(--mds-r-md);
  background: var(--mh-tray);
  box-shadow: var(--mh-shadow-tray);
  color: var(--mds-ink);
  font: 400 12.5px/1.45 var(--mds-font-ui);
}
.ms-desk-callout[role="alert"] {
  background: var(--mh-danger-soft);
  box-shadow: none;
}
/* A segmented control keeps its own width inside a form column. */
.ms-desk-card .mh-field > .mh-seg,
.ms-desk-card .mh-field > [role="radiogroup"].mh-seg {
  align-self: flex-start;
}
.ms-desk-callout svg {
  flex: none;
  margin-top: 2px;
  color: var(--mds-danger);
}
.ms-desk-code {
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  white-space: nowrap;
  padding: 8px 10px;
  border-radius: var(--mds-r-md);
  background: var(--mds-well);
  color: var(--mds-ink);
  font: 400 12px/1.4 var(--mds-font-mono);
}
.ms-home-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
  gap: 12px;
  list-style: none;
  margin: 0;
  padding: 0;
}
.ms-home-film {
  background: var(--mds-surface);
  border-radius: var(--mds-r-lg);
  box-shadow: var(--mds-shadow-panel);
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
.ms-home-film h3 {
  font: 700 15px/1.3 var(--mds-font-ui);
  color: var(--mds-ink);
  margin: 0;
  overflow-wrap: anywhere;
}
.ms-home-film.is-active {
  outline: 2px solid var(--mds-primary-fill);
  outline-offset: -2px;
}
.ms-settings-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr));
  gap: 12px 16px;
  align-items: end;
}
.ms-wm-grid {
  display: grid;
  grid-template-columns: repeat(3, 36px);
  gap: 4px;
}
.ms-wm-cell {
  width: 36px;
  height: 28px;
  border-radius: var(--mds-r-sm);
  border: 0;
  box-shadow: var(--mh-shadow-well);
  background: var(--mds-well);
  cursor: pointer;
}
.ms-wm-cell[aria-checked="true"] {
  background: var(--mds-primary-fill);
  border-color: var(--mds-primary-fill);
}
.ms-wm-cell:focus-visible {
  outline: 2px solid var(--mds-primary-fill);
  outline-offset: 2px;
}
.ms-brand-preview {
  position: relative;
  border-radius: var(--mds-r-lg);
  overflow: hidden;
  background: var(--mds-well);
  max-width: 360px;
}
.ms-brand-preview canvas {
  display: block;
  width: 100%;
  height: auto;
}
.ms-desk-stills {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 104px), 1fr));
  gap: 10px;
}
.ms-desk-stills.is-wide {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 168px), 1fr));
}
.ms-desk-stills > li {
  min-width: 0;
  display: flex;
}
.ms-desk-still-open {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.ms-desk-still-open:focus-visible {
  outline: 2px solid var(--mh-ink);
  outline-offset: -2px;
}
.ms-desk-still-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ms-topbar-nav .mh-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
/* A badge that carries a sentence may wrap on a narrow screen. */
.ms-wrap-text {
  white-space: normal;
  max-width: 100%;
  border-radius: var(--mh-r-md);
}
/* The Desk's stepper: the DS stepper with every step a quiet button. */
.ms-desk-stepper {
  justify-content: space-between;
  padding: 10px 14px;
  border-radius: var(--mh-r-lg);
  background: var(--mh-tray);
  box-shadow: var(--mh-shadow-tray);
}
.ms-desk-stepper > li {
  display: flex;
  min-width: 0;
}
.ms-step-link {
  border: 0;
  background: transparent;
  padding: 4px 2px;
  min-height: 32px;
  cursor: pointer;
  font-family: inherit;
}
.ms-step-link:hover {
  color: var(--mh-ink);
}
.ms-step-link.is-done::before {
  background: var(--mh-success-soft);
  color: var(--mh-success);
}
.ms-step-link.is-active::before {
  background: var(--mh-accent);
  color: var(--mh-on-accent);
}
.ms-step-link:focus-visible {
  outline: 2px solid var(--mh-ink);
  outline-offset: 2px;
  border-radius: var(--mh-r-sm);
}
.ms-desk-pager {
  padding: 2px 2px 0;
}
@media (pointer: coarse) {
  .ms-step-link {
    min-height: 44px;
  }
}
@media (max-width: 620px) {
  .ms-desk-stills {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
  .ms-desk-stills.is-wide {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .ms-desk-still figcaption .mh-icon-btn {
    display: none;
  }
  .ms-desk-stepper .ms-step-link:not(.is-active) .ms-step-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
}
.ms-desk-still {
  margin: 0;
  border-radius: var(--mds-r-lg);
  overflow: hidden;
  background: var(--mds-surface-subtle);
  box-shadow: var(--mds-shadow-raised);
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.ms-desk-still img {
  width: 100%;
  display: block;
  object-fit: cover;
  background: var(--mds-well);
}
.ms-desk-still figcaption {
  padding: 4px 4px 4px 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  font: 600 11.5px/1.3 var(--mds-font-ui);
  color: var(--mds-ink);
}
.ms-desk-still-meta {
  font: 400 11.5px/1.35 var(--mds-font-ui);
  color: var(--mds-ink-2);
}
.ms-desk-empty {
  padding: 26px 16px;
  border-radius: var(--mds-r-lg);
  background: var(--mds-well);
  text-align: center;
  font: 400 13px/1.5 var(--mds-font-ui);
  color: var(--mds-ink-2);
}
.ms-desk-stage-rail {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr));
  gap: 8px;
}
.ms-desk-stage-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
  gap: 14px;
  align-items: start;
}
@media (max-width: 860px) {
  .ms-desk {
    flex: none;
    overflow: visible;
    padding: 14px 12px 32px;
  }
  .ms-desk-rail {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .ms-desk-rail-hint {
    white-space: normal;
  }
  .ms-desk-card {
    padding: 14px 14px 16px;
  }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
  }
}
`;

let craftCssInjected = false;

export function ensureStudioCraftCss(): void {
  if (craftCssInjected || typeof document === "undefined") return;
  if (document.getElementById("ms-studio-craft-css")) {
    craftCssInjected = true;
    return;
  }
  const style = document.createElement("style");
  style.id = "ms-studio-craft-css";
  style.textContent = STUDIO_CRAFT_CSS;
  document.head.appendChild(style);
  craftCssInjected = true;
}

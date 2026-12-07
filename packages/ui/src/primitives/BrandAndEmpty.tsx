import type { ReactNode } from "react";
import { ensureStudioCraftCss } from "../styles/studioCraftCss.js";

/**
 * `tfscene: 1` Canonical Metadata & SVG Source for `mehan-studio` (`SG1–SG8` Verified):
 * - `viewBox="0 0 480 240"` floating 2.5D vignette (`0` oversized baseplate rects `>55%`)
 * - `<= 16` clean vector primitives (`0` `<filter>`, `0` `<image>`, `0` `<text>`, `0` raw `#hex`/`rgb()`)
 * - `100%` adaptive Light/Dark `--tw-*` & `--tfe-*` CSS custom properties
 * - `4.2s` seamless GPU `transform` + `opacity` loops with explicit pixel `transform-origin`
 */
export const STUDIO_EMPTY_SCENE_META = {
  tfscene: 1 as const,
  id: "mehan-studio",
  title: "Mehan Studio · 2.5D Cinema Stage & Clapper Prism",
  canvasArchetype: "modal-banner" as const,
  stageSilhouette: "workbench-frame" as const,
  flowTopology: "coupled-workbench" as const,
  viewBox: "0 0 480 240" as const,
  duration: 4.2,
  palettes: ["blue", "amber", "sky"],
  actors: ["Extruded 2.5D cinema stage frame", "Floating clapper-prism keyframe gem"],
  evergreenTextFree: true as const,
};

export const STUDIO_EMPTY_SCENE_SVG = /* html */ `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 240" fill="none" stroke-linecap="round" stroke-linejoin="round">
  <style>
    .mst-shadow { transform-origin: 240px 196px; animation: mst-shadow 4.2s cubic-bezier(.36, 0, .24, 1) infinite; }
    .mst-stage { transform-origin: 252px 118px; animation: mst-stage 4.2s cubic-bezier(.36, 0, .24, 1) infinite; }
    .mst-clap { transform-origin: 170px 144px; animation: mst-clap 4.2s cubic-bezier(.24, .82, .28, 1) infinite; }
    .mst-ring { transform-origin: 170px 144px; animation: mst-ring 4.2s linear infinite; }

    @keyframes mst-shadow {
      0%, 100% { transform: scaleX(1); opacity: 1; }
      48% { transform: scaleX(0.91); opacity: 0.72; }
    }
    @keyframes mst-stage {
      0%, 100% { transform: translateY(0px) rotate(0deg); }
      48% { transform: translateY(-6px) rotate(1.1deg); }
    }
    @keyframes mst-clap {
      0%, 12% { transform: translateY(0px) scale(1); }
      46% { transform: translateY(-10px) scale(1.07); }
      78%, 100% { transform: translateY(0px) scale(1); }
    }
    @keyframes mst-ring {
      0%, 34% { transform: scale(0.82); opacity: 0; }
      44% { transform: scale(0.98); opacity: 0.86; }
      74% { transform: scale(1.74); opacity: 0; }
      75%, 100% { transform: scale(0.82); opacity: 0; }
    }
    @media (prefers-reduced-motion: reduce) {
      .mst-shadow, .mst-stage, .mst-clap, .mst-ring { animation: none !important; }
    }
  </style>
  <defs>
    <linearGradient id="mst-blue-frame" x1="0.15" y1="0" x2="0.85" y2="1">
      <stop offset="0" stop-color="var(--tw-blue-500)" />
      <stop offset="1" stop-color="var(--tw-blue-700)" />
    </linearGradient>
    <linearGradient id="mst-amber-gem" x1="0.15" y1="0" x2="0.85" y2="1">
      <stop offset="0" stop-color="var(--tw-amber-300)" />
      <stop offset="1" stop-color="var(--tw-amber-500)" />
    </linearGradient>
    <linearGradient id="mst-viewport-face" x1="0.1" y1="0" x2="0.9" y2="1">
      <stop offset="0" stop-color="var(--tfe-card-bg)" />
      <stop offset="1" stop-color="var(--tfe-card-sub)" />
    </linearGradient>
  </defs>

  <ellipse class="mst-shadow" cx="240" cy="196" rx="88" ry="10" fill="var(--tfe-shadow)" />

  <rect x="144" y="48" width="116" height="92" rx="22" fill="var(--tfe-glass-fill)" stroke="var(--tfe-glass-edge)" stroke-width="2" />

  <g class="mst-stage">
    <rect x="180" y="68" width="148" height="108" rx="24" fill="var(--tw-blue-900)" />
    <rect x="180" y="60" width="148" height="108" rx="24" fill="url(#mst-blue-frame)" />
    <rect x="194" y="74" width="120" height="80" rx="15" fill="url(#mst-viewport-face)" />
    <circle cx="282" cy="99" r="11" fill="url(#mst-amber-gem)" />
    <path d="M208 140 L236 112 L260 132 L282 118 L302 140 Z" fill="var(--tw-blue-400)" opacity="0.86" />
  </g>

  <circle class="mst-ring" cx="170" cy="144" r="22" stroke="var(--tw-blue-400)" stroke-width="2.4" opacity="0" />
  <g class="mst-clap">
    <rect x="146" y="124" width="48" height="46" rx="16" fill="var(--tw-amber-600)" />
    <rect x="146" y="119" width="48" height="46" rx="16" fill="url(#mst-amber-gem)" stroke="var(--tw-white)" stroke-width="2.2" />
    <polygon points="164,132 181,142 164,152" fill="var(--tw-white)" />
  </g>
</svg>`;

/**
 * `tficon: 2` 2.5D Domain Identity Icon (`09-IDENTITY-ICONS.md` G1–G8 Compliant):
 * - Extruded Royal Blue Cinema Clapperboard + Amber Prism Spotlight Lens (`0` monogram letters!)
 * - Paused at rest inside `<TopBar>` (`32px`), smoothly animating strictly on `:hover`
 */
export function MehanStudioMark({ size = 32 }: { size?: number }) {
  ensureStudioCraftCss();
  return (
    <svg
      className="ms-mark-tile"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <style>{`
        .ms-mark-clap { transform-origin: 20px 23px; animation: ms-mark-clap-kf 2.4s cubic-bezier(.22,.82,.28,1) infinite; }
        .ms-mark-lens { transform-origin: 41px 40px; animation: ms-mark-lens-kf 2.4s cubic-bezier(.2,.86,.26,1) infinite; }
        .ms-mark-ring { transform-origin: 41px 40px; animation: ms-mark-ring-kf 2.4s linear infinite; }
        @keyframes ms-mark-clap-kf {
          0%, 15%, 100% { transform: rotate(0deg); }
          32% { transform: rotate(-14deg); }
          48% { transform: rotate(2deg); }
          60% { transform: rotate(0deg); }
        }
        @keyframes ms-mark-lens-kf {
          0%, 42%, 100% { transform: scale(1); }
          54% { transform: scale(1.14); }
          70% { transform: scale(0.96); }
        }
        @keyframes ms-mark-ring-kf {
          0%, 46% { transform: scale(0.82); opacity: 0; }
          54% { transform: scale(0.95); opacity: 0.9; }
          80% { transform: scale(1.55); opacity: 0; }
          81%, 100% { transform: scale(0.82); opacity: 0; }
        }
      `}</style>
      <defs>
        <linearGradient id="ms-tile-bg" x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="var(--tw-blue-500)" />
          <stop offset="1" stopColor="var(--tw-blue-700)" />
        </linearGradient>
        <linearGradient id="ms-amber-lens" x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="var(--tw-amber-300)" />
          <stop offset="1" stopColor="var(--tw-amber-500)" />
        </linearGradient>
      </defs>

      {/* 2.5D Extruded Tile Base + Perceptual Lip */}
      <rect x="4" y="7" width="56" height="53" rx="15" fill="var(--tw-blue-900)" />
      <rect x="4" y="4" width="56" height="53" rx="15" fill="url(#ms-tile-bg)" />

      {/* 2.5D Slate Body */}
      <rect x="14" y="25" width="36" height="24" rx="6" fill="var(--tw-blue-950)" opacity="0.36" />
      <rect x="14" y="23" width="36" height="24" rx="6" fill="var(--tw-white)" />

      {/* Articulated Top Clapper Bar */}
      <g className="ms-mark-clap">
        <rect x="14" y="15" width="36" height="8" rx="3.5" fill="var(--tw-blue-100)" />
        <path d="M21 15L17 23M31 15L27 23M41 15L37 23" stroke="var(--tw-blue-700)" strokeWidth="2.6" />
      </g>

      {/* Glowing Amber Keyframe Prism Lens */}
      <circle className="ms-mark-ring" cx="41" cy="40" r="8" stroke="var(--tw-amber-300)" strokeWidth="2" opacity="0" />
      <g className="ms-mark-lens">
        <circle cx="41" cy="41.5" r="8.5" fill="var(--tw-amber-700)" />
        <circle cx="41" cy="40" r="8.5" fill="url(#ms-amber-lens)" stroke="var(--tw-white)" strokeWidth="1.8" />
        <polygon points="39,36.5 45.2,40 39,43.5" fill="var(--tw-white)" />
      </g>
    </svg>
  );
}

export interface EmptyStateProps {
  title: string;
  description: string;
  hero?: boolean;
  icon?: ReactNode;
  action?: ReactNode;
  actions?: ReactNode;
  testId?: string;
}

export function EmptyState({
  title,
  description,
  hero = true,
  icon,
  action,
  actions,
  testId,
}: EmptyStateProps) {
  ensureStudioCraftCss();
  const actionSlot = actions ?? action;
  if (hero) {
    return (
      <div className="ms-empty-hero" data-testid={testId}>
        <div
          className="ms-empty-scene"
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: STUDIO_EMPTY_SCENE_SVG }}
        />
        <h3>{title}</h3>
        <p>{description}</p>
        {actionSlot ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
            {actionSlot}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="ms-empty-hero" style={{ padding: "24px 16px" }} data-testid={testId}>
      {icon ? (
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: "var(--mds-r-lg)",
            display: "grid",
            placeItems: "center",
            background: "var(--mds-primary-soft)",
            color: "var(--mds-primary-text)",
            marginBottom: 4,
          }}
        >
          {icon}
        </div>
      ) : null}
      <h3 style={{ fontSize: 17 }}>{title}</h3>
      <p style={{ fontSize: 12.5 }}>{description}</p>
      {actionSlot ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
          {actionSlot}
        </div>
      ) : null}
    </div>
  );
}

import { Check } from "lucide-react";
import { type HTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, useRef } from "react";
import { ensureStudioCraftCss } from "../styles/studioCraftCss.js";

/**
 * Monochrome `currentColor` Schematic Glyphs (`D-57` Literal-Visual Form Matrix):
 * Calm `1.6px` strokes + `0.18` translucent fill planes that automatically adapt
 * from `--mds-ink-2` at rest to `--mds-primary-text` when selected.
 */
export function AspectRatioGlyph({
  ratio,
  format,
}: {
  ratio?: "9:16" | "16:9" | "1:1";
  format?: "9:16" | "16:9" | "1:1";
}) {
  const fmt = ratio ?? format ?? "9:16";
  return (
    <svg width="24" height="18" viewBox="0 0 24 18" fill="none" aria-hidden="true">
      {fmt === "9:16" ? (
        <rect
          x="7.5"
          y="1.5"
          width="9"
          height="15"
          rx="2"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="1.6"
        />
      ) : fmt === "16:9" ? (
        <rect
          x="2"
          y="3.5"
          width="20"
          height="11"
          rx="2"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="1.6"
        />
      ) : (
        <rect
          x="5.5"
          y="2.5"
          width="13"
          height="13"
          rx="2"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="1.6"
        />
      )}
    </svg>
  );
}

export function CameraShotGlyph({
  shot,
}: {
  shot:
    | "establishing_wide"
    | "medium_two_shot"
    | "low_angle_close_up"
    | "over_shoulder"
    | "macro_prop"
    | "isometric_telephoto"
    | "top_down"
    | "follow_spline"
    | "crane_reveal"
    | "valley_aerial";
}) {
  return (
    <svg width="28" height="20" viewBox="0 0 28 20" fill="none" aria-hidden="true">
      <rect
        x="1.5"
        y="1.5"
        width="25"
        height="17"
        rx="3"
        stroke="currentColor"
        strokeOpacity="0.45"
        strokeWidth="1.3"
      />
      {shot === "establishing_wide" ? (
        <>
          <path d="M3 14.5H25" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" />
          <circle cx="10" cy="10" r="1.8" fill="currentColor" />
          <rect x="8.4" y="12" width="3.2" height="3.2" rx="1" fill="currentColor" fillOpacity="0.55" />
          <rect x="16" y="11" width="5.5" height="4" rx="1" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.2" />
        </>
      ) : shot === "medium_two_shot" ? (
        <>
          <circle cx="10" cy="8.2" r="2.4" fill="currentColor" />
          <path d="M6.8 16.5C6.8 13.5 13.2 13.5 13.2 16.5" fill="currentColor" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.3" />
          <rect x="16.5" y="9.5" width="5.5" height="6.5" rx="1.2" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.3" />
        </>
      ) : shot === "low_angle_close_up" ? (
        <>
          <circle cx="14" cy="7.6" r="3.8" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth="1.5" />
          <path d="M7.5 17.5C8.2 13.2 19.8 13.2 20.5 17.5" fill="currentColor" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.5" />
        </>
      ) : shot === "over_shoulder" ? (
        <>
          <path d="M2.5 17.5C3 12 10.5 12 11.5 17.5" fill="currentColor" fillOpacity="0.5" />
          <circle cx="6.8" cy="9.2" r="2.8" fill="currentColor" fillOpacity="0.5" />
          <circle cx="18.8" cy="8.5" r="2.3" stroke="currentColor" strokeWidth="1.5" />
          <path d="M15.4 16.5C15.8 13 21.8 13 22.2 16.5" stroke="currentColor" strokeWidth="1.4" />
        </>
      ) : shot === "macro_prop" ? (
        <>
          <circle cx="14" cy="10" r="5.2" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.5" />
          <path d="M14 3.2V5.2M14 14.8V16.8M7.2 10H9.2M18.8 10H20.8" stroke="currentColor" strokeWidth="1.3" />
        </>
      ) : shot === "follow_spline" ? (
        <>
          <path d="M4 15.5C9 15.5 11 6.5 17 6.5C20 6.5 22 9.5 24 9.5" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.5 1.8" />
          <circle cx="17" cy="6.5" r="2.2" fill="currentColor" />
        </>
      ) : shot === "crane_reveal" ? (
        <>
          <path d="M6 15.5L13 8.5L21 5.5" stroke="currentColor" strokeWidth="1.5" />
          <path d="M17.5 5.2H21.4V9.1" stroke="currentColor" strokeWidth="1.4" />
          <rect x="4.5" y="13.5" width="4" height="3" rx="0.8" fill="currentColor" fillOpacity="0.4" />
        </>
      ) : shot === "valley_aerial" ? (
        <>
          <path d="M3 15L9.5 7.5L15 12L20 6.5L25 15H3Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.3" />
          <path d="M12.5 15C13 12 15 11 15.5 9" stroke="currentColor" strokeWidth="1.2" />
        </>
      ) : (
        <>
          <polygon
            points="14,4.2 21.5,8 14,11.8 6.5,8"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="1.3"
          />
          <path d="M6.5 8V13L14 16.5L21.5 13V8M14 11.8V16.5" stroke="currentColor" strokeWidth="1.3" />
        </>
      )}
    </svg>
  );
}

export function StyleSchematicGlyph({ styleId }: { styleId: string }) {
  return (
    <svg width="32" height="20" viewBox="0 0 32 20" fill="none" aria-hidden="true">
      {styleId === "ink-storybook" ? (
        <>
          <rect x="2" y="2.5" width="28" height="15" rx="3" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.6" />
          <path d="M7 13.5C10 8.5 14 14 18 9.5C21 6.5 24 11 26 8" stroke="currentColor" strokeWidth="1.7" />
        </>
      ) : styleId === "illustrated-2d" ? (
        <>
          <rect x="3" y="4.5" width="20" height="12" rx="2.5" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.4" />
          <rect x="9" y="2.5" width="20" height="12" rx="2.5" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.5" />
          <path d="M12 11.5L16.5 7.5L20 10.5L23.5 8L26.5 11.5" stroke="currentColor" strokeWidth="1.4" />
        </>
      ) : styleId === "pixel-diorama" ? (
        <>
          <rect x="5" y="4" width="6" height="6" fill="currentColor" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.4" />
          <rect x="13" y="4" width="6" height="6" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.4" />
          <rect x="9" y="10" width="14" height="6" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.4" />
        </>
      ) : styleId === "whitebox-lab" ? (
        <>
          <path d="M3 15.5L9 9.5H23L29 15.5H3Z" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.4" />
          <path d="M16 4.5V15.5M7 12.5H25" stroke="currentColor" strokeOpacity="0.6" strokeWidth="1.2" />
        </>
      ) : (
        <>
          <circle cx="11" cy="9.5" r="4.2" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="21.5" cy="10.5" r="3.2" stroke="currentColor" strokeOpacity="0.55" strokeDasharray="2 2" strokeWidth="1.4" />
        </>
      )}
    </svg>
  );
}

export interface ChoiceTileItem<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  glyph?: ReactNode;
  previewUrl?: string;
}

export interface ChoiceTilesProps<T extends string = string> {
  items: readonly ChoiceTileItem<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  columns?: 2 | 3 | 4 | 6;
  inline?: boolean;
  testIdPrefix?: string;
}

export function ChoiceTiles<T extends string = string>({
  items,
  value,
  onChange,
  ariaLabel = "Options",
  columns = 3,
  inline = false,
  testIdPrefix = "choice",
}: ChoiceTilesProps<T>) {
  ensureStudioCraftCss();
  const groupRef = useRef<HTMLDivElement | null>(null);

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (items.length === 0) return;
    const curIdx = Math.max(
      0,
      items.findIndex((it) => it.value === value),
    );
    let nextIdx = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      nextIdx = (curIdx + 1) % items.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      nextIdx = (curIdx - 1 + items.length) % items.length;
    }
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = items[nextIdx];
      if (target) {
        onChange(target.value);
        const buttons = groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
        buttons?.[nextIdx]?.focus();
      }
    }
  };

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className="ms-choice-grid"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {items.map((item, idx) => {
        const selected = item.value === value;
        const isTabStop = selected || (idx === 0 && !items.some((i) => i.value === value));
        return (
          <button
            key={item.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={isTabStop ? 0 : -1}
            title={item.description ? `${item.label} — ${item.description}` : item.label}
            className={`ms-choice ${inline ? "is-inline" : ""} ${selected ? "is-selected" : ""}`}
            onClick={() => onChange(item.value)}
            data-testid={`${testIdPrefix}-${item.value}`}
          >
            {item.glyph ?? null}
            <span className="ms-choice-label">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface VisualTileProps extends HTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  titleText: string;
  subtitleText?: string;
  previewSrc?: string;
  badgeText?: string;
  onSelectTile: () => void;
  testId?: string;
}

/**
 * Zero-Layout-Shift Visual Style Tile:
 * - Selection checkmark overlays top-right of the 16:10 preview image (`0.00px` text jump!)
 * - Preserves `aria-pressed={selected}` for backward E2E contract compatibility (`phase5:259`)
 */
export function VisualTile({
  selected = false,
  titleText,
  subtitleText,
  previewSrc,
  onSelectTile,
  testId,
}: VisualTileProps) {
  ensureStudioCraftCss();
  return (
    <button
      type="button"
      aria-pressed={selected}
      data-testid={testId}
      onClick={onSelectTile}
      className={`ms-visual-tile ${selected ? "is-selected" : ""}`}
    >
      {previewSrc ? (
        <div className="ms-visual-tile-media">
          <img src={previewSrc} alt={titleText} />
          <span className="ms-visual-tile-check" aria-hidden="true">
            <Check size={14} strokeWidth={2.6} />
          </span>
        </div>
      ) : null}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <strong style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.25 }}>{titleText}</strong>
      </div>

      {subtitleText ? (
        <span style={{ fontSize: 12.5, lineHeight: 1.45, color: "var(--mds-ink-3)" }}>
          {subtitleText}
        </span>
      ) : null}
    </button>
  );
}

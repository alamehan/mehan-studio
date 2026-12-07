import { Check, ChevronDown } from "lucide-react";
import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ensureStudioCraftCss } from "../styles/studioCraftCss.js";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
}

export interface SelectProps<T extends string = string> {
  options: readonly SelectOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  compact?: boolean;
  disabled?: boolean;
  testId?: string;
}

/**
 * Zero-dependency WAI-ARIA Portaled `<Select>` (`role="combobox"` + `role="listbox"`):
 * - Reserves `34px` right padding exclusively for `ChevronDown` (eliminating `"1940 Chemi:"` truncation)
 * - Auto-flips above trigger when near the bottom of the viewport
 * - Full `ArrowUp/Down/Home/End/Enter/Escape` keyboard navigation
 */
export function Select<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  compact = false,
  disabled = false,
  testId,
}: SelectProps<T>) {
  ensureStudioCraftCss();
  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 180,
  });

  const selectedIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const selectedOpt = options[selectedIdx] ?? options[0];

  const syncCoords = () => {
    const el = triggerRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const estHeight = Math.min(248, options.length * 34 + 12);
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipUp = spaceBelow < estHeight + 12 && rect.top > estHeight;
    setCoords({
      top: flipUp ? Math.max(8, rect.top - estHeight - 6) : rect.bottom + 6,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 190) - 8)),
      width: Math.max(rect.width, 190),
    });
  };

  useEffect(() => {
    if (!open) return undefined;
    syncCoords();
    const onPointerDown = (ev: MouseEvent) => {
      const target = ev.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onScrollOrResize = () => syncCoords();
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open, options.length]);

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled || options.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setHighlightIdx(selectedIdx);
        setOpen(true);
      } else {
        setHighlightIdx((prev) => (prev + 1) % options.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setHighlightIdx(selectedIdx);
        setOpen(true);
      } else {
        setHighlightIdx((prev) => (prev - 1 + options.length) % options.length);
      }
    } else if (e.key === "Home" && open) {
      e.preventDefault();
      setHighlightIdx(0);
    } else if (e.key === "End" && open) {
      e.preventDefault();
      setHighlightIdx(options.length - 1);
    } else if ((e.key === "Enter" || e.key === " ") && open) {
      e.preventDefault();
      const chosen = options[highlightIdx];
      if (chosen) {
        onChange(chosen.value);
      }
      setOpen(false);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        disabled={disabled}
        className={`ms-select-trigger ${compact ? "is-compact" : ""}`}
        onClick={() => {
          if (disabled) return;
          if (!open) {
            setHighlightIdx(selectedIdx);
            syncCoords();
          }
          setOpen((prev) => !prev);
        }}
        onKeyDown={handleKeyDown}
        data-testid={testId}
      >
        <span className="ms-select-value">{selectedOpt?.label ?? value}</span>
        <ChevronDown size={14} className="ms-select-chevron" aria-hidden="true" />
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={popupRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              className="ms-listbox-portal"
              style={{
                top: coords.top,
                left: coords.left,
                width: coords.width,
              }}
            >
              {options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightIdx;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`ms-option ${isHighlighted ? "is-highlighted" : ""}`}
                    onMouseEnter={() => setHighlightIdx(idx)}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    data-testid={testId ? `${testId}-opt-${opt.value}` : undefined}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {opt.label}
                    </span>
                    <Check
                      size={14}
                      style={{ opacity: isSelected ? 1 : 0, color: "var(--mds-primary-text)" }}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

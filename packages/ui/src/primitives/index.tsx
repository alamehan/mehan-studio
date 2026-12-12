import {
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  X,
} from "lucide-react";
import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type TextareaHTMLAttributes,
  useEffect,
  useRef,
  useState,
} from "react";
import { ensureStudioCraftCss } from "../styles/studioCraftCss.js";

export {
  EmptyState,
  type EmptyStateProps,
  MehanStudioMark,
  STUDIO_EMPTY_SCENE_META,
  STUDIO_EMPTY_SCENE_SVG,
} from "./BrandAndEmpty.js";
export {
  AspectRatioGlyph,
  CameraShotGlyph,
  type ChoiceTileItem,
  ChoiceTiles,
  type ChoiceTilesProps,
  StyleSchematicGlyph,
  VisualTile,
  type VisualTileProps,
} from "./ChoiceTiles.js";
export { Select, type SelectOption, type SelectProps } from "./Select.js";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
}

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  ensureStudioCraftCss();
  const variantCls =
    variant === "primary"
      ? "mh-btn-primary"
      : variant === "ghost"
        ? "mh-btn-ghost"
        : variant === "danger"
          ? "mh-btn-danger"
          : "mh-btn-secondary";
  const sizeCls = size === "sm" ? "mh-btn-sm" : size === "lg" ? "mh-btn-lg" : "";
  return (
    <button
      type={type}
      className={`mh-btn ${variantCls} ${sizeCls} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  ariaLabel: string;
  raised?: boolean;
}

export function IconButton({
  ariaLabel,
  raised = false,
  className = "",
  children,
  type = "button",
  ...rest
}: IconButtonProps) {
  ensureStudioCraftCss();
  return (
    <button
      type={type}
      aria-label={ariaLabel}
      title={rest.title ?? ariaLabel}
      className={`mh-icon-btn ${raised ? "" : "is-ghost"} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface PanelToggleButtonProps {
  side: "left" | "right";
  collapsed: boolean;
  onToggle: () => void;
  ariaLabel: string;
  testId?: string;
}

/**
 * Neutral quiet panel collapse button (`D-33`: never primary-blue so it never mimics an active filter).
 */
export function PanelToggleButton({
  side,
  collapsed,
  onToggle,
  ariaLabel,
  testId,
}: PanelToggleButtonProps) {
  const Icon =
    side === "left"
      ? collapsed
        ? PanelLeftOpen
        : PanelLeftClose
      : collapsed
        ? PanelRightOpen
        : PanelRightClose;
  return (
    <IconButton
      ariaLabel={ariaLabel}
      onClick={onToggle}
      data-testid={testId}
      className="ms-hide-mobile"
    >
      <Icon size={15} />
    </IconButton>
  );
}

export interface SplitButtonProps {
  primaryLabel: ReactNode;
  onPrimaryClick: () => void;
  secondaryLabel: ReactNode;
  secondaryAriaLabel: string;
  onSecondaryClick: () => void;
  disabled?: boolean;
  primaryTestId?: string;
  secondaryTestId?: string;
}

/**
 * Paired Primary + Calm Secondary Action Group (`02-COMPONENTS.md:28`:
 * never two competing primary blue blocks side-by-side).
 */
export function SplitButton({
  primaryLabel,
  onPrimaryClick,
  secondaryLabel,
  secondaryAriaLabel,
  onSecondaryClick,
  disabled = false,
  primaryTestId,
  secondaryTestId,
}: SplitButtonProps) {
  ensureStudioCraftCss();
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
      <Button
        variant="primary"
        size="sm"
        onClick={onPrimaryClick}
        disabled={disabled}
        data-testid={primaryTestId}
      >
        {primaryLabel}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        aria-label={secondaryAriaLabel}
        title={secondaryAriaLabel}
        onClick={onSecondaryClick}
        disabled={disabled}
        data-testid={secondaryTestId}
      >
        {secondaryLabel}
      </Button>
    </div>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  ariaLabel?: string;
}

export interface SegmentedProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  testIdPrefix?: string;
}

/**
 * Single-line WAI-ARIA `role="radiogroup"` Segmented Picker (`D-35`, `02-COMPONENTS.md:152`).
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  testIdPrefix,
}: SegmentedProps<T>) {
  ensureStudioCraftCss();
  const groupRef = useRef<HTMLDivElement | null>(null);

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (options.length === 0) return;
    const idx = Math.max(
      0,
      options.findIndex((o) => o.value === value),
    );
    let nextIdx = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      nextIdx = (idx + 1) % options.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      nextIdx = (idx - 1 + options.length) % options.length;
    }
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = options[nextIdx];
      if (target) {
        onChange(target.value);
        const btns = groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
        btns?.[nextIdx]?.focus();
      }
    }
  };

  return (
    <div
      ref={groupRef}
      className="mh-seg"
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
    >
      {options.map((opt, idx) => {
        const active = opt.value === value;
        const isTabStop = active || (idx === 0 && !options.some((o) => o.value === value));
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={opt.ariaLabel}
            title={opt.ariaLabel}
            tabIndex={isTabStop ? 0 : -1}
            className={active ? "is-active" : ""}
            onClick={() => onChange(opt.value)}
            data-testid={testIdPrefix ? `${testIdPrefix}-${opt.value}` : undefined}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
  testId?: string;
}

export function Switch({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
  testId,
}: SwitchProps) {
  ensureStudioCraftCss();
  return (
    <button
      type="button"
      role="switch"
      aria-label={ariaLabel}
      aria-checked={checked}
      disabled={disabled}
      className="mh-switch"
      onClick={() => onChange(!checked)}
      data-testid={testId}
    />
  );
}

export interface TabItem<T extends string = string> {
  id: T;
  label: ReactNode;
  icon?: ReactNode;
}

export interface TabsProps<T extends string = string> {
  tabs: readonly TabItem<T>[];
  activeId: T;
  onSelect: (id: T) => void;
  ariaLabel?: string;
  testIdPrefix?: string;
}

export function Tabs<T extends string = string>({
  tabs,
  activeId,
  onSelect,
  ariaLabel = "Navigation",
  testIdPrefix = "tab",
}: TabsProps<T>) {
  ensureStudioCraftCss();
  const listRef = useRef<HTMLDivElement | null>(null);

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (tabs.length === 0) return;
    const cur = Math.max(
      0,
      tabs.findIndex((t) => t.id === activeId),
    );
    let next = -1;
    if (e.key === "ArrowRight") next = (cur + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (cur - 1 + tabs.length) % tabs.length;
    if (next >= 0) {
      e.preventDefault();
      const target = tabs[next];
      if (target) {
        onSelect(target.id);
        const btns = listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
        btns?.[next]?.focus();
      }
    }
  };

  return (
    <div
      ref={listRef}
      className="mh-tabs"
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            className={`mh-tab ${active ? "is-active" : ""}`}
            onClick={() => onSelect(tab.id)}
            data-testid={`${testIdPrefix}-${tab.id}`}
          >
            {tab.icon ?? null}
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  label?: string;
  helpText?: string;
  compact?: boolean;
  testId?: string;
}

export function TextField({
  label,
  helpText,
  compact = false,
  testId,
  className = "",
  style,
  ...rest
}: TextFieldProps) {
  ensureStudioCraftCss();
  const inputEl = (
    <input
      type={rest.type ?? "text"}
      className={`mh-input ${className}`.trim()}
      style={compact ? { height: "var(--mh-ctrl-sm)", ...style } : style}
      data-testid={testId}
      {...rest}
    />
  );
  if (!label && !helpText) return inputEl;
  return (
    <label className="mh-field">
      {label ? <span className="mh-label">{label}</span> : null}
      {inputEl}
      {helpText ? <span className="mh-muted">{helpText}</span> : null}
    </label>
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  helpText?: string;
  mono?: boolean;
  testId?: string;
}

export function Textarea({
  label,
  helpText,
  mono = false,
  testId,
  className = "",
  ...rest
}: TextareaProps) {
  ensureStudioCraftCss();
  const areaEl = (
    <textarea
      className={`mh-textarea ${mono ? "mh-mono" : ""} ${className}`.trim()}
      data-testid={testId}
      {...rest}
    />
  );
  if (!label && !helpText) return areaEl;
  return (
    <label className="mh-field">
      {label ? <span className="mh-label">{label}</span> : null}
      {areaEl}
      {helpText ? <span className="mh-muted">{helpText}</span> : null}
    </label>
  );
}

export function Kbd({ children, className = "" }: { children: ReactNode; className?: string }) {
  ensureStudioCraftCss();
  return <kbd className={`mh-kbd ${className}`.trim()}>{children}</kbd>;
}

export interface SliderProps {
  label?: string;
  ariaLabel?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  defaultValue?: number;
  onChange: (val: number) => void;
  /**
   * Fires once on pointer-up or keyboard step so network/undo commits never spam during drags.
   */
  onCommit?: (val: number) => void;
  testId?: string;
}

export function Slider({
  label,
  ariaLabel,
  value,
  min,
  max,
  step = 0.01,
  unit = "",
  defaultValue,
  onChange,
  onCommit,
  testId,
}: SliderProps) {
  ensureStudioCraftCss();
  const railRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [draftVal, setDraftVal] = useState<number | null>(null);

  useEffect(() => {
    setDraftVal(null);
  }, [value]);

  const effectiveVal = draftVal ?? value;
  const span = Math.max(1e-6, max - min);
  const pct = Math.min(100, Math.max(0, ((effectiveVal - min) / span) * 100));

  const quantize = (raw: number): number => {
    const clamped = Math.min(max, Math.max(min, raw));
    if (step <= 0) return clamped;
    const stepped = Math.round((clamped - min) / step) * step + min;
    const decimals = step < 0.001 ? 4 : step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0;
    return Number(Math.min(max, Math.max(min, stepped)).toFixed(decimals));
  };

  const valueFromClientX = (clientX: number): number => {
    const rect = railRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return effectiveVal;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return quantize(min + ratio * (max - min));
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    const next = valueFromClientX(e.clientX);
    setDraftVal(next);
    onChange(next);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const next = valueFromClientX(e.clientX);
    setDraftVal(next);
    onChange(next);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalVal = valueFromClientX(e.clientX);
    setDragging(false);
    setDraftVal(onCommit ? finalVal : null);
    onChange(finalVal);
    onCommit?.(finalVal);
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const mult = e.shiftKey ? 5 : 1;
    let next: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") next = quantize(effectiveVal + step * mult);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = quantize(effectiveVal - step * mult);
    else if (e.key === "Home") next = min;
    else if (e.key === "End") next = max;
    if (next !== null) {
      e.preventDefault();
      onChange(next);
      onCommit?.(next);
    }
  };

  const rail = (
    <div
      ref={railRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel ?? label ?? "Slider"}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={effectiveVal}
      className={`ms-slider ${dragging ? "is-dragging" : ""}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={handleKeyDown}
      data-testid={testId}
    >
      <div className="ms-slider-track" />
      <div className="ms-slider-fill" style={{ width: `${pct}%` }} />
      <div className="ms-slider-knob" style={{ left: `${pct}%` }} />
    </div>
  );

  if (!label) return rail;

  const canReset = defaultValue !== undefined && Math.abs(effectiveVal - defaultValue) > 1e-4;

  return (
    <div className="mh-field">
      <div className="mh-label">
        <span>{label}</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <span className="ms-mono" style={{ fontSize: 11.5 }}>
            {effectiveVal}
            {unit}
          </span>
          {canReset ? (
            <button
              type="button"
              className="ms-reset-btn"
              aria-label={`Reset ${label}`}
              title={`Reset (${defaultValue}${unit})`}
              onClick={() => {
                onChange(defaultValue);
                onCommit?.(defaultValue);
              }}
            >
              <RotateCcw size={11} />
            </button>
          ) : null}
        </span>
      </div>
      {rail}
    </div>
  );
}

export interface ColorSwatchProps {
  color: string;
  label: string;
  selected?: boolean;
  onSelect: () => void;
  testId?: string;
}

export function ColorSwatch({
  color,
  label,
  selected = false,
  onSelect,
  testId,
}: ColorSwatchProps) {
  ensureStudioCraftCss();
  return (
    <button
      type="button"
      className="ms-swatch-btn"
      aria-label={label}
      title={label}
      aria-pressed={selected}
      style={{
        backgroundColor: color,
        boxShadow: selected ? "var(--mds-selected-ring)" : "var(--mds-shadow-raised)",
      }}
      onClick={onSelect}
      data-testid={testId}
    />
  );
}

export interface PropertyRowProps {
  label: string;
  children: ReactNode;
}

export function PropertyRow({ label, children }: PropertyRowProps) {
  ensureStudioCraftCss();
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "56px minmax(0, 1fr)",
        alignItems: "center",
        gap: 8,
        minHeight: 32,
      }}
    >
      <span className="mh-label" style={{ fontSize: 12 }}>
        {label}
      </span>
      <div style={{ minWidth: 0 }}>{children}</div>
    </div>
  );
}

function useModalLifecycle(open: boolean, onClose: () => void) {
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open || typeof document === "undefined") return undefined;
    openerRef.current = document.activeElement as HTMLElement | null;
    document.body.classList.add("ms-modal-open");

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.classList.remove("ms-modal-open");
      openerRef.current?.focus?.();
    };
  }, [open, onClose]);
}

export interface DrawerProps {
  open: boolean;
  title: string;
  closeLabel?: string;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
}

export function Drawer({
  open,
  title,
  closeLabel = "Close",
  onClose,
  children,
  testId,
}: DrawerProps) {
  ensureStudioCraftCss();
  useModalLifecycle(open, onClose);
  if (!open) return null;

  return (
    <div
      className="ms-drawer-scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId}
        className="ms-drawer-surface"
      >
        <div className="ms-overlay-head">
          <strong className="ms-overlay-title">{title}</strong>
          <IconButton ariaLabel={closeLabel} onClick={onClose} data-testid="drawer-close-btn">
            <X size={16} />
          </IconButton>
        </div>
        <div className="ms-overlay-body">{children}</div>
      </div>
    </div>
  );
}

export interface DialogProps {
  open: boolean;
  title: string;
  closeLabel?: string;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
}

export function Dialog({
  open,
  title,
  closeLabel = "Close",
  onClose,
  children,
  testId,
}: DialogProps) {
  ensureStudioCraftCss();
  useModalLifecycle(open, onClose);
  if (!open) return null;

  return (
    <div
      className="ms-scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId}
        className="ms-dialog-surface"
      >
        <div className="ms-overlay-head">
          <strong className="ms-overlay-title">{title}</strong>
          <IconButton ariaLabel={closeLabel} onClick={onClose} data-testid="dialog-close-btn">
            <X size={16} />
          </IconButton>
        </div>
        <div className="ms-overlay-body">{children}</div>
      </div>
    </div>
  );
}

export interface CollapsibleProps {
  title: ReactNode;
  icon?: ReactNode;
  badge?: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
  testId?: string;
}

/**
 * Tier-3 Progressive Disclosure Accordion (`mehan-design-system` v1.1 Ch.02:
 * `>= 40px` trigger touch target, calm surface well, zero double-nested card clutter).
 */
export function Collapsible({
  title,
  icon,
  badge,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  children,
  testId,
}: CollapsibleProps) {
  ensureStudioCraftCss();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isOpen = controlledOpen ?? uncontrolledOpen;

  const toggle = () => {
    const next = !isOpen;
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };

  return (
    <div className={`ms-collapsible ${isOpen ? "is-open" : ""}`} data-testid={testId}>
      <button
        type="button"
        className="ms-collapsible-trigger"
        aria-expanded={isOpen}
        onClick={toggle}
        data-testid={testId ? `${testId}-trigger` : undefined}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
          {icon ?? null}
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {title}
          </span>
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
          {badge ?? null}
          <ChevronDown size={14} className="ms-collapsible-chevron" />
        </span>
      </button>
      {isOpen ? <div className="ms-collapsible-body">{children}</div> : null}
    </div>
  );
}

export interface PopoverProps {
  triggerLabel: ReactNode;
  triggerIcon?: ReactNode;
  ariaLabel: string;
  align?: "start" | "end";
  variant?: "secondary" | "ghost";
  children: ReactNode;
  testId?: string;
}

/**
 * Tier-2 Progressive Disclosure Popover (`mehan-design-system` v1.1 Ch.02:
 * compact secondary trigger opening focused contextual options, auto-dismissing on Escape / outside click).
 */
export function Popover({
  triggerLabel,
  triggerIcon,
  ariaLabel,
  align = "end",
  variant = "secondary",
  children,
  testId,
}: PopoverProps) {
  ensureStudioCraftCss();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || typeof document === "undefined") return undefined;
    const onPointerDown = (ev: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={anchorRef} className="ms-popover-anchor">
      <Button
        variant={variant}
        size="sm"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        data-testid={testId ? `${testId}-trigger` : undefined}
      >
        {triggerIcon ?? null}
        <span>{triggerLabel}</span>
        <ChevronDown size={13} />
      </Button>
      {open ? (
        <div
          role="dialog"
          aria-label={ariaLabel}
          className={`ms-popover-panel ${align === "start" ? "is-align-start" : "is-align-end"}`}
          data-testid={testId ? `${testId}-panel` : undefined}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

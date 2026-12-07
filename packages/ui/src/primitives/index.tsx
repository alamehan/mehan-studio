import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
}

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  const variantCls = `mh-btn-${variant}`;
  const sizeCls = size === "sm" ? "mh-btn-sm" : size === "lg" ? "mh-btn-lg" : "";
  return (
    <button
      type={type}
      className={["mh-btn", variantCls, sizeCls, className].filter(Boolean).join(" ")}
      {...rest}
    >
      {children}
    </button>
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
  return (
    <div className="mh-split">
      <button
        type="button"
        className="mh-btn mh-btn-primary"
        onClick={onPrimaryClick}
        disabled={disabled}
        data-testid={primaryTestId}
      >
        {primaryLabel}
      </button>
      <button
        type="button"
        className="mh-btn mh-btn-primary"
        aria-label={secondaryAriaLabel}
        onClick={onSecondaryClick}
        disabled={disabled}
        data-testid={secondaryTestId}
      >
        {secondaryLabel}
      </button>
    </div>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
}

export interface SegmentedProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  testIdPrefix?: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  testIdPrefix,
}: SegmentedProps<T>) {
  return (
    <div className="mh-seg" role="tablist" aria-label={ariaLabel}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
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
  testId?: string;
}

export function Switch({ checked, onChange, ariaLabel, testId }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      className={`mh-switch ${checked ? "is-on" : ""}`}
      onClick={() => onChange(!checked)}
      data-testid={testId}
    />
  );
}

export interface TabItem<T extends string> {
  id: T;
  label: ReactNode;
}

export interface TabsProps<T extends string> {
  tabs: readonly TabItem<T>[];
  activeId: T;
  onSelect: (id: T) => void;
  ariaLabel: string;
}

export function Tabs<T extends string>({ tabs, activeId, onSelect, ariaLabel }: TabsProps<T>) {
  return (
    <div className="mh-tabs" role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`mh-tab ${active ? "is-active" : ""}`}
            onClick={() => onSelect(tab.id)}
            data-testid={`tab-${tab.id}`}
          >
            {tab.label}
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

export function VisualTile({
  selected = false,
  titleText,
  subtitleText,
  previewSrc,
  badgeText,
  onSelectTile,
  testId,
}: VisualTileProps) {
  return (
    <button
      type="button"
      onClick={onSelectTile}
      aria-pressed={selected}
      data-testid={testId}
      className="mh-card"
      style={{
        textAlign: "left",
        cursor: "pointer",
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        width: "100%",
        boxShadow: selected
          ? "0 0 0 2px var(--mh-accent), var(--mh-shadow-card)"
          : "var(--mh-shadow-card)",
      }}
    >
      {previewSrc ? (
        <img
          src={previewSrc}
          alt={titleText}
          style={{
            width: "100%",
            aspectRatio: "3 / 2",
            objectFit: "cover",
            borderRadius: "var(--mh-r-sm)",
            background: "var(--mh-well)",
          }}
        />
      ) : null}
      <div className="mh-between" style={{ width: "100%" }}>
        <strong style={{ fontSize: 14, color: "var(--mh-ink)" }}>{titleText}</strong>
        {badgeText ? <span className="mh-badge mh-badge-accent">{badgeText}</span> : null}
      </div>
      {subtitleText ? (
        <span style={{ fontSize: 12.5, color: "var(--mh-ink-2)", lineHeight: 1.4 }}>
          {subtitleText}
        </span>
      ) : null}
    </button>
  );
}

export interface ChoiceTileItem<T extends string> {
  value: T;
  title: string;
  description: string;
}

export interface ChoiceTilesProps<T extends string> {
  items: readonly ChoiceTileItem<T>[];
  value: T;
  onChange: (next: T) => void;
}

export function ChoiceTiles<T extends string>({ items, value, onChange }: ChoiceTilesProps<T>) {
  return (
    <div className="mh-grid-3">
      {items.map((item) => (
        <VisualTile
          key={item.value}
          selected={item.value === value}
          titleText={item.title}
          subtitleText={item.description}
          onSelectTile={() => onChange(item.value)}
        />
      ))}
    </div>
  );
}

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (val: number) => void;
}

export function Slider({ label, value, min, max, step = 0.01, unit = "", onChange }: SliderProps) {
  return (
    <label className="mh-field">
      <span className="mh-label">
        <span>{label}</span>
        <span className="mh-mono">
          {value}
          {unit}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ width: "100%", accentColor: "var(--mh-accent)" }}
      />
    </label>
  );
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
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid={testId}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        background: "rgba(15, 23, 42, 0.42)",
        display: "flex",
        justifyContent: "flex-end",
      }}
    >
      <div
        style={{
          width: "min(460px, 100vw)",
          height: "100dvh",
          overflowY: "auto",
          overscrollBehavior: "contain",
          background: "var(--mh-float)",
          color: "var(--mh-ink)",
          boxShadow: "var(--mh-shadow-modal)",
          padding: 20,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div className="mh-between">
          <strong style={{ fontSize: 16, fontFamily: "var(--mh-font-display), sans-serif" }}>
            {title}
          </strong>
          <Button variant="ghost" size="sm" onClick={onClose} data-testid="drawer-close-btn">
            {closeLabel}
          </Button>
        </div>
        {children}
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
}

export function Dialog({ open, title, closeLabel = "Close", onClose, children }: DialogProps) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 70,
        background: "rgba(15, 23, 42, 0.46)",
        display: "grid",
        placeItems: "center",
        padding: 16,
      }}
    >
      <div
        className="mh-card"
        style={{
          width: "min(480px, 100%)",
          maxHeight: "90dvh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div className="mh-between">
          <strong style={{ fontSize: 16 }}>{title}</strong>
          <Button variant="ghost" size="sm" onClick={onClose}>
            {closeLabel}
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}

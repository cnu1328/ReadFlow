"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

export function IconButton({
  label,
  active,
  className,
  children,
  ...rest
}: ButtonProps & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx("rf-icon-btn", active && "is-active", className)}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Button({
  variant = "secondary",
  size = "md",
  className,
  children,
  ...rest
}: ButtonProps & { variant?: "primary" | "secondary" | "ghost"; size?: "sm" | "md" }) {
  return (
    <button type="button" className={cx("rf-btn", `rf-btn--${variant}`, size === "sm" && "rf-btn--sm", className)} {...rest}>
      {children}
    </button>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  title?: string;
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: Array<SegmentedOption<T>>;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cx("rf-seg", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          title={option.title}
          className={cx("rf-seg-btn", option.value === value && "is-on")}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="rf-switch-row">
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{label}</span>
        {description ? <span className="mt-0.5 block text-xs leading-snug text-ink-3">{description}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className={cx("rf-switch", checked && "is-on")}
        onClick={() => onChange(!checked)}
      >
        <span className="rf-switch-knob" />
      </button>
    </label>
  );
}

export function Chip({
  on,
  className,
  children,
  ...rest
}: ButtonProps & { on?: boolean }) {
  return (
    <button type="button" aria-pressed={on} className={cx("rf-chip", on && "is-on", className)} {...rest}>
      {children}
    </button>
  );
}

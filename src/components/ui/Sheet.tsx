"use client";

import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { cx, IconButton } from "./controls";

/**
 * A small floating panel: anchored under the header (settings) or above the
 * player bar (speed, voice). On phones it becomes a bottom sheet.
 * Closes on Escape and on clicks outside (except on the button that opened it).
 */
export function Sheet({
  id,
  title,
  open,
  onClose,
  placement,
  children,
}: {
  id: string;
  title: string;
  open: boolean;
  onClose: () => void;
  placement: "top" | "bottom";
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const element = panel.current;
    if (!open || !element) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    element.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      closeRef.current();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target || element.contains(target)) return;
      if (target.closest(`[aria-controls="${id}"]`)) return;
      closeRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointerDown);
      // The panel may already be gone, leaving focus on <body>: hand focus back to the opener.
      const active = document.activeElement;
      if (previouslyFocused?.isConnected && (!active || active === document.body || element.contains(active))) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [open, id]);

  if (!open) return null;
  return (
    <div
      ref={panel}
      id={id}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      className={cx("rf-sheet", placement === "top" ? "rf-sheet--top" : "rf-sheet--bottom")}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold tracking-tight text-ink">{title}</h2>
        <IconButton label="Close" onClick={onClose} className="-mr-1.5">
          <X size={18} />
        </IconButton>
      </div>
      {children}
    </div>
  );
}

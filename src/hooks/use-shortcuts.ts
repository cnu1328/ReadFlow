"use client";

import { useEffect, useRef } from "react";

export interface ShortcutHandlers {
  toggle(): void;
  stop(): void;
  next(): void;
  previous(): void;
  faster(): void;
  slower(): void;
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** Reader keyboard shortcuts: Space play/pause, Esc stop, ←/→ sentence, −/+ speed. */
export function useShortcuts(enabled: boolean, handlers: ShortcutHandlers): void {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      if (event.target instanceof HTMLElement && event.target.closest("[role=dialog]")) return;
      const actions = latest.current;
      switch (event.key) {
        case " ":
        case "k":
          // Let Space activate a focused button instead.
          if (event.key === " " && event.target instanceof HTMLButtonElement) return;
          actions.toggle();
          break;
        case "Escape":
          actions.stop();
          break;
        case "ArrowRight":
          actions.next();
          break;
        case "ArrowLeft":
          actions.previous();
          break;
        case "+":
        case "=":
          actions.faster();
          break;
        case "-":
        case "_":
          actions.slower();
          break;
        default:
          return;
      }
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}

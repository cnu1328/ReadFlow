"use client";

import { Info, TriangleAlert, X } from "lucide-react";
import type { ReactNode } from "react";
import { cx, IconButton } from "@/components/ui/controls";

export function Notice({
  tone = "info",
  children,
  onDismiss,
}: {
  tone?: "info" | "warning";
  children: ReactNode;
  onDismiss?: () => void;
}) {
  const Icon = tone === "warning" ? TriangleAlert : Info;
  return (
    <div role="status" className={cx("rf-notice", tone === "warning" && "rf-notice--warning")}>
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm leading-relaxed">{children}</div>
      {onDismiss ? (
        <IconButton label="Dismiss" onClick={onDismiss} className="-my-1 -mr-1">
          <X size={16} />
        </IconButton>
      ) : null}
    </div>
  );
}

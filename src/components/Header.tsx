"use client";

import { BookOpen, Moon, PenLine, Settings2, Sun } from "lucide-react";
import { Button, IconButton } from "@/components/ui/controls";
import { useTheme } from "@/hooks/use-theme";
import { LogoMark } from "./Logo";

export function Header({
  view,
  title,
  canRead,
  settingsOpen,
  onEdit,
  onRead,
  onToggleSettings,
}: {
  view: "edit" | "read";
  title?: string;
  canRead: boolean;
  settingsOpen: boolean;
  onEdit: () => void;
  onRead: () => void;
  onToggleSettings: () => void;
}) {
  const { dark, toggle } = useTheme();

  return (
    <header id="rf-header" className="rf-header">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <LogoMark size={28} />
          <span className="text-[17px] font-semibold tracking-tight text-ink">ReadFlow</span>
          {view === "read" && title ? (
            <span className="hidden min-w-0 items-center gap-2.5 text-sm text-ink-3 md:flex">
              <span aria-hidden="true" className="text-line-strong">/</span>
              <span className="truncate">{title}</span>
            </span>
          ) : null}
        </div>

        <div className="ml-auto flex items-center gap-1">
          {view === "read" ? (
            <Button variant="ghost" size="sm" onClick={onEdit}>
              <PenLine size={16} aria-hidden="true" />
              <span>Edit text</span>
            </Button>
          ) : canRead ? (
            <Button variant="ghost" size="sm" onClick={onRead}>
              <BookOpen size={16} aria-hidden="true" />
              <span>Reader</span>
            </Button>
          ) : null}
          <IconButton label={dark ? "Switch to light mode" : "Switch to dark mode"} onClick={toggle}>
            {dark ? <Sun size={19} /> : <Moon size={19} />}
          </IconButton>
          <IconButton
            label="Settings"
            aria-controls="rf-settings"
            aria-expanded={settingsOpen}
            active={settingsOpen}
            onClick={onToggleSettings}
          >
            <Settings2 size={19} />
          </IconButton>
        </div>
      </div>
    </header>
  );
}

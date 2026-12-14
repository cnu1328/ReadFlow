"use client";

import { BookOpen, ClipboardPaste, Hash, MousePointerClick, Play, ScanEye, Sparkles, Trash2 } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { Button, Segmented } from "@/components/ui/controls";
import { countWords, normalizeInput, resolveFormat } from "@/lib/document/parse";
import type { InputFormat } from "@/lib/document/types";
import { SAMPLE_TEXT } from "@/lib/sample";

const HINTS = [
  { icon: MousePointerClick, title: "Click any word", text: "Reading continues from that word, even mid-sentence." },
  { icon: ScanEye, title: "Never lose your place", text: "The page follows the voice. Scroll away and a caption keeps up." },
  { icon: Hash, title: "Markdown aware", text: "Headings, lists, tables and code are formatted and read naturally." },
];

function listeningTime(words: number): string {
  const minutes = Math.max(1, Math.round(words / 150));
  return minutes < 60 ? `about ${minutes} min` : `about ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export function Editor({
  text,
  format,
  onTextChange,
  onFormatChange,
  onListen,
  onOpenReader,
}: {
  text: string;
  format: InputFormat;
  onTextChange: (text: string) => void;
  onFormatChange: (format: InputFormat) => void;
  onListen: () => void;
  onOpenReader: () => void;
}) {
  const deferred = useDeferredValue(text);
  const detected = useMemo(() => resolveFormat(normalizeInput(deferred), "auto"), [deferred]);
  const words = useMemo(() => countWords(deferred), [deferred]);
  const [pasteFailed, setPasteFailed] = useState(false);
  const hasText = text.trim().length > 0;
  const canPaste = typeof navigator !== "undefined" && typeof navigator.clipboard?.readText === "function";

  const paste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) onTextChange(clip);
      setPasteFailed(false);
    } catch {
      setPasteFailed(true);
    }
  };

  return (
    <section className="mx-auto w-full max-w-3xl px-4 pb-16 pt-10 sm:pt-16">
      <div className="mb-8 text-center sm:mb-10">
        <h1 className="font-serif text-[2.1rem] font-semibold leading-tight tracking-tight text-ink sm:text-5xl">
          Read anything. <span className="rf-gradient-text">Listen along.</span>
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-base text-ink-2 sm:text-lg">
          Paste an article, notes or Markdown. ReadFlow reads it aloud and highlights every word as it is spoken.
        </p>
      </div>

      <div className="rf-card">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
          <Segmented
            label="Text format"
            value={format}
            onChange={onFormatChange}
            options={[
              {
                value: "auto",
                label: format === "auto" && hasText ? `Auto · ${detected === "markdown" ? "Markdown" : "Plain"}` : "Auto",
                title: "Detect Markdown automatically",
              },
              { value: "markdown", label: "Markdown" },
              { value: "plain", label: "Plain text" },
            ]}
          />
          <div className="ml-auto flex items-center gap-1">
            {canPaste ? (
              <Button variant="ghost" size="sm" onClick={paste}>
                <ClipboardPaste size={16} aria-hidden="true" />
                <span>Paste</span>
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" onClick={() => onTextChange(SAMPLE_TEXT)}>
              <Sparkles size={16} aria-hidden="true" />
              <span>Sample</span>
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onTextChange("")} disabled={!text}>
              <Trash2 size={16} aria-hidden="true" />
              <span className="hidden sm:inline">Clear</span>
            </Button>
          </div>
        </div>

        <textarea
          className="rf-textarea"
          value={text}
          onChange={(event) => onTextChange(event.target.value)}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
              event.preventDefault();
              onListen();
            }
          }}
          placeholder="Paste an article, your notes or any Markdown here…"
          aria-label="Text to read aloud"
        />

        {pasteFailed ? (
          <p className="border-t border-line px-4 py-2 text-sm text-ink-2">
            The browser blocked clipboard access. Paste with Ctrl+V (or ⌘V) instead.
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 border-t border-line px-3 py-3 sm:px-4">
          <span className="text-sm text-ink-3">
            {words > 0 ? `${words.toLocaleString()} words · ${listeningTime(words)}` : "Nothing pasted yet"}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Button onClick={onOpenReader} disabled={!hasText}>
              <BookOpen size={17} aria-hidden="true" />
              <span>Read</span>
            </Button>
            <Button variant="primary" onClick={onListen} disabled={!hasText} title="Listen (Ctrl+Enter)">
              <Play size={17} fill="currentColor" aria-hidden="true" />
              <span>Listen</span>
            </Button>
          </div>
        </div>
      </div>

      <ul className="mt-8 grid gap-3 sm:grid-cols-3">
        {HINTS.map(({ icon: Icon, title, text: body }) => (
          <li key={title} className="rf-hint">
            <Icon size={18} className="text-accent" aria-hidden="true" />
            <div>
              <div className="text-sm font-semibold text-ink">{title}</div>
              <div className="mt-0.5 text-sm leading-snug text-ink-3">{body}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

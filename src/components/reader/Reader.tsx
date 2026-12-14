"use client";

import { type MouseEvent, useCallback, useEffect, useRef } from "react";
import type { ReadDoc } from "@/lib/document/types";
import { HighlightController, type HighlightOptions } from "@/lib/reader/highlight-controller";
import { getEngine } from "@/lib/speech/instance";
import type { Settings } from "@/lib/stores/app-state";
import { DocumentView } from "./DocumentView";

function formatMinutes(words: number): string {
  const minutes = Math.max(1, Math.round(words / 150));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export function Reader({
  doc,
  settings,
  onWordClick,
}: {
  doc: ReadDoc;
  settings: Settings;
  onWordClick: (index: number) => void;
}) {
  const root = useRef<HTMLElement>(null);
  const pointer = useRef<HTMLDivElement>(null);
  const controller = useRef<HighlightController | null>(null);
  const options = useRef<HighlightOptions>({ follow: settings.follow, sentence: settings.sentenceHighlight });
  const readCode = useRef(settings.readCode);

  useEffect(() => {
    options.current = { follow: settings.follow, sentence: settings.sentenceHighlight };
    readCode.current = settings.readCode;
    controller.current?.setOptions(options.current);
  }, [settings.follow, settings.sentenceHighlight, settings.readCode]);

  // One highlight controller per rendered document, fed directly by the engine.
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const instance = new HighlightController(element, pointer.current, options.current);
    controller.current = instance;
    const detach = getEngine().addHighlighter(instance);
    return () => {
      detach();
      instance.destroy();
      controller.current = null;
    };
  }, [doc]);

  const handleClick = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      if (event.detail > 1) return; // double-click selects text
      const target = event.target as HTMLElement;
      if (target.closest("a")) return;
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && selection.toString().trim()) return;
      const word = target.closest<HTMLElement>("[data-w]");
      if (!word) return;
      if (!readCode.current && word.closest("[data-code]")) return;
      onWordClick(Number(word.dataset.w));
    },
    [onWordClick],
  );

  return (
    <div className="mx-auto w-full max-w-[46rem] px-5 pb-[50vh] pt-8 sm:px-10 sm:pt-12">
      <p className="mb-6 flex flex-wrap items-center gap-x-2 whitespace-nowrap text-xs font-medium uppercase tracking-[0.12em] text-ink-3">
        <span>{doc.format === "markdown" ? "Markdown" : "Plain text"}</span>
        <span aria-hidden="true">·</span>
        <span>{doc.wordCount.toLocaleString()} words</span>
        <span aria-hidden="true">·</span>
        <span>{formatMinutes(doc.wordCount)} listen</span>
      </p>
      <article
        ref={root}
        className="rf-reader"
        data-font={settings.font}
        data-skip-code={settings.readCode ? undefined : ""}
        style={{ fontSize: `${settings.fontSize}px` }}
        onClick={handleClick}
        lang="en"
      >
        <div ref={pointer} className="rf-pointer" aria-hidden="true" />
        <DocumentView doc={doc} />
      </article>
    </div>
  );
}

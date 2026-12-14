"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { Fragment } from "react";
import { useEngineState, useFollowState } from "@/hooks/use-stores";
import type { ReadDoc } from "@/lib/document/types";
import { followStore } from "@/lib/reader/follow-store";

const MAX_TOKENS = 26;

/**
 * Appears when the spoken word is scrolled out of view: shows the sentence
 * being read, with the current word highlighted, and jumps back when tapped.
 */
export function NowReadingCaption({ doc }: { doc: ReadDoc }) {
  const { offscreen } = useFollowState();
  const { status, current, sentenceFrom, sentenceTo } = useEngineState();
  if (!offscreen || current < 0 || sentenceFrom < 0 || (status !== "playing" && status !== "paused")) return null;

  let from = sentenceFrom;
  let to = Math.min(sentenceTo, doc.tokens.length);
  if (to - from > MAX_TOKENS) {
    from = Math.max(sentenceFrom, current - 8);
    to = Math.min(sentenceTo, from + MAX_TOKENS);
  }
  const tokens = doc.tokens.slice(from, to);
  const Arrow = offscreen === "above" ? ArrowUp : ArrowDown;

  return (
    <button
      type="button"
      className="rf-caption"
      onClick={() => followStore.jump()}
      aria-label={`${status === "playing" ? "Now reading" : "Paused"}, ${offscreen === "above" ? "above" : "below"}. Jump back to the reading position.`}
    >
      <span className="rf-caption-arrow" aria-hidden="true">
        <Arrow size={16} strokeWidth={2.5} />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="rf-caption-label">
          {status === "playing" ? "Now reading" : "Paused here"} · tap to jump back
        </span>
        <span className="rf-caption-text">
          {from > sentenceFrom ? "… " : null}
          {tokens.map((token) => (
            <Fragment key={token.index}>
              <span className={token.index === current ? "is-current" : token.index < current ? "is-past" : undefined}>
                {token.text}
              </span>{" "}
            </Fragment>
          ))}
          {to < sentenceTo ? "…" : null}
        </span>
      </span>
    </button>
  );
}

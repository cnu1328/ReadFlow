/**
 * ReadFlow's document model.
 *
 * Pasted text (Markdown or plain) is turned into:
 *  - `blocks`:   a small render tree (headings, paragraphs, lists, tables, ...),
 *  - `segments`: the text-bearing units in reading order (one per paragraph,
 *                heading, table cell, code block...), each with its inline
 *                formatting,
 *  - `tokens`:   every whitespace-separated word of every segment, numbered
 *                globally in reading order. A token's index is how the reader,
 *                the speech engine and the highlighter refer to a word.
 */

/** What the user picked in the format control. */
export type InputFormat = "auto" | "markdown" | "plain";
/** What the text was actually parsed as. */
export type ResolvedFormat = "markdown" | "plain";

/** Inline formatting applied to a stretch of a segment's text. */
export interface Marks {
  strong?: true;
  em?: true;
  del?: true;
  code?: true;
  /** URL of the link this text belongs to. */
  link?: string;
}

/** A contiguous stretch `[start, end)` of segment text with one set of marks. */
export interface MarkRun {
  start: number;
  end: number;
  marks: Marks;
}

/** Zero-width inline items placed at a character offset of a segment. */
export type Atom =
  | { kind: "br"; at: number }
  | { kind: "image"; at: number; src: string; alt: string }
  | { kind: "linkOut"; at: number; href: string }
  | { kind: "footnoteRef"; at: number; label: string }
  | { kind: "task"; at: number; checked: boolean };

export interface Token {
  /** Global position in reading order (0-based). */
  index: number;
  /** Id of the segment the token belongs to. */
  segment: number;
  /** Character range inside the segment's text. */
  start: number;
  end: number;
  text: string;
  /** True when the token contains a letter or digit (false for "—", "•", "|"...). */
  isWord: boolean;
}

export interface Segment {
  id: number;
  text: string;
  /** Sorted, non-overlapping formatting runs (unformatted text has no run). */
  runs: MarkRun[];
  /** Sorted by `at`. */
  atoms: Atom[];
  /** Global index of the first token; equals `tokenEnd` when the segment has no words. */
  tokenStart: number;
  /** Global index one past the last token. */
  tokenEnd: number;
  /** Code block text: shown, but only spoken when "read code blocks" is on. */
  code: boolean;
  /** Segments sharing a group are spoken as one utterance (cells of a table row). */
  group?: number;
}

export type TableAlign = "left" | "right" | "center" | null;

export type Block =
  | { type: "heading"; depth: 1 | 2 | 3 | 4 | 5 | 6; segment: number }
  | { type: "paragraph"; segment: number }
  | { type: "code"; lang: string | null; segment: number }
  | { type: "blockquote"; children: Block[] }
  | { type: "list"; ordered: boolean; start: number; spread: boolean; items: ListItem[] }
  | { type: "table"; align: TableAlign[]; rows: number[][] }
  | { type: "thematicBreak" }
  | { type: "footnotes"; items: FootnoteItem[] };

export interface ListItem {
  children: Block[];
}

export interface FootnoteItem {
  label: string;
  children: Block[];
}

export interface ReadDoc {
  /** Identifies the source text and format, so a saved reading position only applies to the same text. */
  key: string;
  format: ResolvedFormat;
  blocks: Block[];
  segments: Segment[];
  tokens: Token[];
  /** Number of tokens that contain letters or digits. */
  wordCount: number;
  /** First heading, or the opening words of the text. */
  title: string;
}

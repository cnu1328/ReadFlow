import type { Atom, Block, MarkRun, ReadDoc, ResolvedFormat, Segment, Token } from "./types";

/** A document before `parseInput` gives it its key. */
export type DocBody = Omit<ReadDoc, "key">;

const HAS_WORD_CHAR = /[\p{L}\p{N}]/u;
const TOKEN_RE = /\S+/g;

export function isWordToken(text: string): boolean {
  return HAS_WORD_CHAR.test(text);
}

/**
 * Collects segments and assigns every whitespace-separated token a global
 * index, in the order segments are added (which is reading order).
 */
export class DocBuilder {
  readonly segments: Segment[] = [];
  readonly tokens: Token[] = [];
  private groups = 0;

  newGroup(): number {
    return this.groups++;
  }

  addSegment(
    text: string,
    runs: MarkRun[] = [],
    atoms: Atom[] = [],
    options: { code?: boolean; group?: number } = {},
  ): number {
    const id = this.segments.length;
    const tokenStart = this.tokens.length;
    for (const match of text.matchAll(TOKEN_RE)) {
      const start = match.index;
      const tokenText = match[0];
      this.tokens.push({
        index: this.tokens.length,
        segment: id,
        start,
        end: start + tokenText.length,
        text: tokenText,
        isWord: isWordToken(tokenText),
      });
    }
    const segment: Segment = {
      id,
      text,
      runs,
      atoms,
      tokenStart,
      tokenEnd: this.tokens.length,
      code: options.code ?? false,
    };
    if (options.group !== undefined) segment.group = options.group;
    this.segments.push(segment);
    return id;
  }

  finish(format: ResolvedFormat, blocks: Block[]): DocBody {
    let wordCount = 0;
    for (const token of this.tokens) if (token.isWord) wordCount++;
    return {
      format,
      blocks,
      segments: this.segments,
      tokens: this.tokens,
      wordCount,
      title: deriveTitle(blocks, this.segments),
    };
  }
}

function deriveTitle(blocks: Block[], segments: Segment[]): string {
  const heading = blocks.find((block) => block.type === "heading");
  if (heading?.type === "heading") {
    const text = segments[heading.segment].text.replace(/\s+/g, " ").trim();
    if (text) return clip(text, 80);
  }
  const first = segments.find((segment) => !segment.code && segment.text.trim());
  if (!first) return "Untitled";
  const words = first.text.replace(/\s+/g, " ").trim().split(" ");
  const opening = words.slice(0, 8).join(" ");
  return clip(words.length > 8 ? `${opening}…` : opening, 80);
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
